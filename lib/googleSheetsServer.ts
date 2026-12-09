import crypto from 'node:crypto';
import { getServiceAccountCredentials, inspectServiceAccountEnv } from './serverEnv.ts';
import {
  DEFAULT_COLUMN_MAPPINGS,
  DEFAULT_TAB_SELECTION,
  parseSpreadsheetId,
  reconcileGoogleSheetsValues,
} from '../src/services/sheetsReconciler.ts';
import type {
  GoogleSheetsColumnMapping,
  GoogleSheetsDiscoveredTab,
  GoogleSheetsSyncResponse,
  GoogleSheetsTabSelection,
} from '../src/types/transport.ts';

const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const SHEETS_READONLY_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';

let warmAccessTokenCache: {
  clientEmail: string;
  accessToken: string;
  expiresAtMs: number;
} | null = null;

export class SheetsHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function createServiceAccountJwt(clientEmail: string, privateKey: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: SHEETS_READONLY_SCOPE,
      aud: GOOGLE_TOKEN_ENDPOINT,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );

  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(privateKey).toString('base64url');

  return `${signingInput}.${signature}`;
}

export async function getServiceAccountAccessToken(forceRefresh = false): Promise<string> {
  const inspected = inspectServiceAccountEnv();
  const creds = inspected.credentials;
  if (!creds) {
    throw new SheetsHttpError(
      503,
      inspected.jsonError ||
        'Google Cloud service account credentials are not configured on the server. Set GOOGLE_SERVICE_ACCOUNT_JSON (or GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) in Vercel Environment Variables.'
    );
  }

  if (
    !forceRefresh &&
    warmAccessTokenCache &&
    warmAccessTokenCache.clientEmail === creds.clientEmail &&
    Date.now() < warmAccessTokenCache.expiresAtMs
  ) {
    return warmAccessTokenCache.accessToken;
  }

  let assertion: string;
  try {
    assertion = createServiceAccountJwt(creds.clientEmail, creds.privateKey);
  } catch {
    throw new SheetsHttpError(
      500,
      'Unable to sign service account JWT. Verify that GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY is a valid RSA private key (with \\n newlines preserved).'
    );
  }

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const resp = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: body.toString(),
  });

  const tokenJson = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!resp.ok || !tokenJson.access_token) {
    throw new SheetsHttpError(
      resp.status >= 400 && resp.status < 500 ? 401 : 502,
      tokenJson.error_description ||
        tokenJson.error ||
        'Failed to obtain access token from Google for the configured service account.'
    );
  }

  warmAccessTokenCache = {
    clientEmail: creds.clientEmail,
    accessToken: tokenJson.access_token,
    expiresAtMs: Date.now() + Math.max(60, (tokenJson.expires_in || 3600) - 60) * 1000,
  };

  return tokenJson.access_token;
}

function quoteSheetRange(sheetTitle: string, range: string): string {
  const escaped = sheetTitle.replace(/'/g, "''");
  return `'${escaped}'!${range}`;
}

async function fetchGoogleSheetsJson<T>(url: string, accessToken: string): Promise<T> {
  if (!url.startsWith(`${SHEETS_API_BASE}/`)) {
    throw new Error('Blocked outbound request outside Google Sheets API host.');
  }
  const upstream = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  if (!upstream.ok) {
    let googleMessage = '';
    try {
      const errJson = (await upstream.json()) as {
        error?: { message?: string; status?: string };
      };
      googleMessage = errJson?.error?.message || '';
    } catch {
      // ignore non-JSON upstream body
    }

    if (upstream.status === 401) {
      warmAccessTokenCache = null;
      throw new SheetsHttpError(
        401,
        'Google service account access token was rejected. Please retry.'
      );
    }
    if (upstream.status === 403) {
      const creds = getServiceAccountCredentials();
      const shareHint = creds?.clientEmail
        ? ` Share the Google Sheet (Viewer access) with ${creds.clientEmail} and ensure Google Sheets API is enabled.`
        : '';
      throw new SheetsHttpError(
        403,
        `${googleMessage || 'Permission denied by Google Sheets API.'}${shareHint}`
      );
    }
    if (upstream.status === 404) {
      throw new SheetsHttpError(
        404,
        'Spreadsheet or selected worksheet tab was not found. Verify the Spreadsheet ID and sharing permissions.'
      );
    }
    throw new SheetsHttpError(
      upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502,
      googleMessage || `Google Sheets API error (HTTP ${upstream.status}).`
    );
  }

  return (await upstream.json()) as T;
}

interface SpreadsheetMetadataPayload {
  spreadsheetId: string;
  properties?: { title?: string };
  sheets?: {
    properties?: {
      sheetId?: number;
      title?: string;
      index?: number;
      gridProperties?: { rowCount?: number; columnCount?: number };
    };
  }[];
}

interface BatchGetPayload {
  spreadsheetId: string;
  valueRanges?: {
    range?: string;
    values?: string[][];
  }[];
}

export async function discoverSpreadsheetTabsServer(
  spreadsheetId: string,
  accessToken: string
): Promise<{ spreadsheetTitle: string; tabs: GoogleSheetsDiscoveredTab[] }> {
  const metaUrl = `${SHEETS_API_BASE}/${encodeURIComponent(
    spreadsheetId
  )}?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title,index,gridProperties)`;

  const meta = await fetchGoogleSheetsJson<SpreadsheetMetadataPayload>(metaUrl, accessToken);
  const spreadsheetTitle = meta.properties?.title || 'Untitled Spreadsheet';
  const rawSheets = meta.sheets || [];

  const tabs: GoogleSheetsDiscoveredTab[] = rawSheets.map((s, idx) => ({
    sheetId: s.properties?.sheetId ?? idx,
    title: s.properties?.title || `Sheet${idx + 1}`,
    index: s.properties?.index ?? idx,
    rowCount: s.properties?.gridProperties?.rowCount ?? 0,
    columnCount: s.properties?.gridProperties?.columnCount ?? 0,
    headers: [],
  }));

  if (tabs.length > 0) {
    const params = new URLSearchParams();
    params.set('majorDimension', 'ROWS');
    for (const tab of tabs) {
      params.append('ranges', quoteSheetRange(tab.title, '1:1'));
    }
    const headersUrl = `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${params.toString()}`;
    const headerResp = await fetchGoogleSheetsJson<BatchGetPayload>(headersUrl, accessToken);
    const valueRanges = headerResp.valueRanges || [];
    tabs.forEach((tab, idx) => {
      const row = valueRanges[idx]?.values?.[0] || [];
      tab.headers = row.map((h) => String(h ?? '').trim()).filter(Boolean);
    });
  }

  return { spreadsheetTitle, tabs };
}

export async function syncSpreadsheetServer(params: {
  spreadsheetInput: string;
  selectedTabs?: GoogleSheetsTabSelection;
  columnMappings?: GoogleSheetsColumnMapping;
  includeFormResponses?: boolean;
}): Promise<GoogleSheetsSyncResponse> {
  const spreadsheetId = parseSpreadsheetId(String(params.spreadsheetInput || ''));
  if (!spreadsheetId) {
    throw new SheetsHttpError(
      400,
      'Enter a valid Google Sheets workbook URL (https://docs.google.com/spreadsheets/d/...) or Spreadsheet ID.'
    );
  }

  const selectedTabs: GoogleSheetsTabSelection = {
    ...DEFAULT_TAB_SELECTION,
    ...(params.selectedTabs || {}),
  };

  if (
    !selectedTabs.rides ||
    !selectedTabs.customers ||
    !selectedTabs.drivers ||
    !selectedTabs.expenses ||
    !selectedTabs.feedback
  ) {
    throw new SheetsHttpError(
      400,
      'Select worksheet tabs for Rides, Customers, Drivers, Expenses, and Customer Feedback before syncing.'
    );
  }

  const includeFormResponses =
    Boolean(params.includeFormResponses) && Boolean(selectedTabs.formResponses);

  let accessToken = await getServiceAccountAccessToken();
  let discovery: { spreadsheetTitle: string; tabs: GoogleSheetsDiscoveredTab[] };
  try {
    discovery = await discoverSpreadsheetTabsServer(spreadsheetId, accessToken);
  } catch (err) {
    if (err instanceof SheetsHttpError && err.status === 401) {
      accessToken = await getServiceAccountAccessToken(true);
      discovery = await discoverSpreadsheetTabsServer(spreadsheetId, accessToken);
    } else {
      throw err;
    }
  }

  const { spreadsheetTitle, tabs } = discovery;
  const tabNames = new Set(tabs.map((t) => t.title));
  const requiredSelected = [
    selectedTabs.rides,
    selectedTabs.customers,
    selectedTabs.drivers,
    selectedTabs.expenses,
    selectedTabs.feedback,
  ];
  if (includeFormResponses) requiredSelected.push(selectedTabs.formResponses);

  const missingTabs = requiredSelected.filter((name) => !tabNames.has(name));
  if (missingTabs.length > 0) {
    throw new SheetsHttpError(
      400,
      `Selected worksheet tab(s) do not exist in "${spreadsheetTitle}": ${missingTabs.join(', ')}`
    );
  }

  const queryParams = new URLSearchParams();
  queryParams.set('majorDimension', 'ROWS');
  queryParams.set('valueRenderOption', 'FORMATTED_VALUE');

  const tabOrder: string[] = [
    selectedTabs.rides,
    selectedTabs.customers,
    selectedTabs.drivers,
    selectedTabs.expenses,
    selectedTabs.feedback,
  ];
  if (includeFormResponses) {
    tabOrder.push(selectedTabs.formResponses);
  }

  for (const tabName of tabOrder) {
    queryParams.append('ranges', quoteSheetRange(tabName, 'A1:ZZ5000'));
  }

  const batchUrl = `${SHEETS_API_BASE}/${encodeURIComponent(
    spreadsheetId
  )}/values:batchGet?${queryParams.toString()}`;
  const batchResp = await fetchGoogleSheetsJson<BatchGetPayload>(batchUrl, accessToken);
  const valueRanges = batchResp.valueRanges || [];

  const valuesByTab = {
    rides: valueRanges[0]?.values || [],
    customers: valueRanges[1]?.values || [],
    drivers: valueRanges[2]?.values || [],
    expenses: valueRanges[3]?.values || [],
    feedback: valueRanges[4]?.values || [],
    formResponses: includeFormResponses ? valueRanges[5]?.values || [] : undefined,
  };

  const columnMappings: GoogleSheetsColumnMapping = {
    rides: { ...DEFAULT_COLUMN_MAPPINGS.rides, ...(params.columnMappings?.rides || {}) },
    customers: {
      ...DEFAULT_COLUMN_MAPPINGS.customers,
      ...(params.columnMappings?.customers || {}),
    },
    drivers: { ...DEFAULT_COLUMN_MAPPINGS.drivers, ...(params.columnMappings?.drivers || {}) },
    expenses: { ...DEFAULT_COLUMN_MAPPINGS.expenses, ...(params.columnMappings?.expenses || {}) },
    feedback: { ...DEFAULT_COLUMN_MAPPINGS.feedback, ...(params.columnMappings?.feedback || {}) },
    formResponses: {
      ...DEFAULT_COLUMN_MAPPINGS.formResponses,
      ...(params.columnMappings?.formResponses || {}),
    },
  };

  const { workbook, validation, reconciliation } = reconcileGoogleSheetsValues({
    spreadsheetId,
    spreadsheetTitle,
    columnMappings,
    includeFormResponses,
    valuesByTab,
  });

  return {
    workbook,
    validation,
    reconciliation,
    discoveredTabs: tabs,
  };
}
