import { createPkcePair, decryptSecret, encryptSecret, randomTokenHex } from './cryptoUtils.ts';
import { getRequestOrigin, type ApiRequest } from './http.ts';
import {
  consumePendingOAuthState,
  deletePersistedOAuthRecord,
  getPersistedOAuthRecord,
  savePendingOAuthState,
  savePersistedOAuthRecord,
  type PersistedOAuthRecord,
} from './redisStore.ts';
import { getGoogleOAuthCredentials } from './serverEnv.ts';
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

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo';
const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

// Keep read-only Google Sheets permission + OpenID email so owner account can be audited.
export const GOOGLE_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'openid',
  'https://www.googleapis.com/auth/userinfo.email',
] as const;

// Short-lived in-memory cache of refreshed access tokens on the warm serverless/Express instance.
// Refresh tokens themselves are NEVER cached unencrypted and stay encrypted in Upstash Redis.
let warmAccessTokenCache: { accessToken: string; expiresAtMs: number } | null = null;

export class SheetsHttpError extends Error {
  status: number;
  needsReauth?: boolean;
  constructor(status: number, message: string, needsReauth = false) {
    super(message);
    this.status = status;
    this.needsReauth = needsReauth;
  }
}

export function getGoogleOAuthRedirectUri(req: ApiRequest): string {
  const configuredBase = (process.env.APP_BASE_URL || '').trim().replace(/\/+$/, '');
  const base = configuredBase || getRequestOrigin(req);
  return `${base}/api/oauth/google/callback`;
}

export async function createGoogleOAuthStartUrl(
  req: ApiRequest,
  adminEmail: string
): Promise<string> {
  const creds = getGoogleOAuthCredentials();
  if (!creds) {
    throw new SheetsHttpError(
      503,
      'Google OAuth is not configured. Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in Vercel Environment Variables.'
    );
  }

  const stateId = randomTokenHex(24);
  const { codeVerifier, codeChallenge } = createPkcePair();
  const returnOrigin = getRequestOrigin(req);

  await savePendingOAuthState(stateId, {
    codeVerifier,
    adminEmail,
    returnOrigin,
    createdAtMs: Date.now(),
  });

  const params = new URLSearchParams({
    client_id: creds.clientId,
    redirect_uri: getGoogleOAuthRedirectUri(req),
    response_type: 'code',
    scope: GOOGLE_OAUTH_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state: stateId,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
}

export async function completeGoogleOAuthCallback(
  req: ApiRequest,
  code: string,
  stateId: string
): Promise<{ returnOrigin: string; authorizedEmail: string }> {
  const pending = await consumePendingOAuthState(stateId);
  if (!pending || Date.now() - pending.createdAtMs > 10 * 60 * 1000) {
    throw new SheetsHttpError(
      400,
      'OAuth state is invalid or expired. Start the authorization from Data Management again.'
    );
  }

  const creds = getGoogleOAuthCredentials();
  if (!creds) {
    throw new SheetsHttpError(
      503,
      'Google OAuth credentials are missing on the server (GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET).'
    );
  }

  const body = new URLSearchParams({
    code,
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    redirect_uri: getGoogleOAuthRedirectUri(req),
    grant_type: 'authorization_code',
    code_verifier: pending.codeVerifier,
  });

  const tokenResp = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: body.toString(),
  });

  const tokenJson = (await tokenResp.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
    error_description?: string;
  };

  if (!tokenResp.ok || !tokenJson.access_token) {
    throw new SheetsHttpError(
      400,
      tokenJson.error_description || tokenJson.error || 'Failed to exchange Google authorization code.'
    );
  }

  let refreshToken = tokenJson.refresh_token;
  if (!refreshToken) {
    // If user already had an encrypted refresh token and Google omitted it, retain existing; otherwise fail clearly.
    const existing = await getPersistedOAuthRecord();
    if (existing?.encryptedRefreshToken) {
      try {
        refreshToken = decryptSecret(existing.encryptedRefreshToken);
      } catch {
        refreshToken = undefined;
      }
    }
  }

  if (!refreshToken) {
    throw new SheetsHttpError(
      400,
      'Google did not return an offline refresh token. Remove app access in your Google Account security settings and re-authorize once.'
    );
  }

  // Verify authorized Google email
  let authorizedEmail = pending.adminEmail;
  try {
    const userResp = await fetch(GOOGLE_USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${tokenJson.access_token}`, Accept: 'application/json' },
    });
    if (userResp.ok) {
      const userJson = (await userResp.json()) as { email?: string };
      if (userJson.email) authorizedEmail = userJson.email;
    }
  } catch {
    // Non-fatal fallback
  }

  const nowLabel = new Date().toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const encryptedRefreshToken = encryptSecret(refreshToken);
  const record: PersistedOAuthRecord = {
    encryptedRefreshToken,
    authorizedEmail,
    scope: tokenJson.scope || GOOGLE_OAUTH_SCOPES.join(' '),
    connectedAt: nowLabel,
    updatedAt: nowLabel,
    status: 'connected',
  };

  await savePersistedOAuthRecord(record);

  warmAccessTokenCache = {
    accessToken: tokenJson.access_token,
    expiresAtMs: Date.now() + Math.max(60, (tokenJson.expires_in || 3600) - 60) * 1000,
  };

  return {
    returnOrigin: pending.returnOrigin,
    authorizedEmail,
  };
}

export async function disconnectGoogleOAuth(): Promise<void> {
  warmAccessTokenCache = null;
  const existing = await getPersistedOAuthRecord();
  if (existing?.encryptedRefreshToken) {
    try {
      const refreshToken = decryptSecret(existing.encryptedRefreshToken);
      await fetch(`${GOOGLE_REVOKE_ENDPOINT}?token=${encodeURIComponent(refreshToken)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      });
    } catch {
      // Ignore upstream revoke failures and always remove local stored token
    }
  }
  await deletePersistedOAuthRecord();
}

export async function getFreshGoogleAccessToken(): Promise<string> {
  if (warmAccessTokenCache && Date.now() < warmAccessTokenCache.expiresAtMs) {
    return warmAccessTokenCache.accessToken;
  }

  const record = await getPersistedOAuthRecord();
  if (!record || !record.encryptedRefreshToken) {
    throw new SheetsHttpError(
      401,
      'Business Google account is not authorized yet. The GoSolid owner must authorize Google Sheets once in Data Management.',
      true
    );
  }
  if (record.status === 'reauth_required') {
    throw new SheetsHttpError(
      401,
      record.lastError ||
        'Google Sheets authorization was revoked or expired. The GoSolid owner must re-authorize once in Data Management.',
      true
    );
  }

  const creds = getGoogleOAuthCredentials();
  if (!creds) {
    throw new SheetsHttpError(
      503,
      'Google OAuth credentials are missing on the server (GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET).'
    );
  }

  let refreshToken: string;
  try {
    refreshToken = decryptSecret(record.encryptedRefreshToken);
  } catch {
    throw new SheetsHttpError(
      500,
      'Stored Google refresh token could not be decrypted. Check OAUTH_TOKEN_ENCRYPTION_KEY or re-authorize Google Sheets.',
      true
    );
  }

  const body = new URLSearchParams({
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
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
    const isRevoked =
      tokenJson.error === 'invalid_grant' || tokenJson.error === 'unauthorized_client';
    if (isRevoked) {
      warmAccessTokenCache = null;
      await savePersistedOAuthRecord({
        ...record,
        status: 'reauth_required',
        updatedAt: new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }),
        lastError:
          'Google revoked or expired the refresh token. Please authorize the GoSolid Google account again.',
      }).catch(() => {});
      throw new SheetsHttpError(
        401,
        'Google authorization expired or was revoked. The business owner needs to re-authorize once in Data Management.',
        true
      );
    }
    throw new SheetsHttpError(
      502,
      tokenJson.error_description || tokenJson.error || 'Failed to refresh Google access token.'
    );
  }

  warmAccessTokenCache = {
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
        'Google access token was rejected. Please retry or re-authorize if access was revoked.',
        true
      );
    }
    if (upstream.status === 403) {
      throw new SheetsHttpError(
        403,
        googleMessage ||
          'Permission denied by Google Sheets API. Ensure the authorized Google account has read access to this spreadsheet.'
      );
    }
    if (upstream.status === 404) {
      throw new SheetsHttpError(
        404,
        'Spreadsheet or selected worksheet tab was not found. Verify the Spreadsheet ID and tab names.'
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

  let accessToken = await getFreshGoogleAccessToken();
  let discovery: { spreadsheetTitle: string; tabs: GoogleSheetsDiscoveredTab[] };
  try {
    discovery = await discoverSpreadsheetTabsServer(spreadsheetId, accessToken);
  } catch (err) {
    // If cached warm token just expired early, clear cache and refresh once from stored refresh_token
    if (err instanceof SheetsHttpError && err.status === 401) {
      warmAccessTokenCache = null;
      accessToken = await getFreshGoogleAccessToken();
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
