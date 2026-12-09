import type {
  GoogleSheetsColumnMapping,
  GoogleSheetsDiscoveredTab,
  GoogleSheetsSavedConfig,
  GoogleSheetsSyncResponse,
  GoogleSheetsTabSelection,
} from '../types/transport';
import { createDefaultSheetsConfig } from './sheetsReconciler';

const LOCAL_CONFIG_STORAGE_KEY = 'gosolid_sheets_nonsecret_config_v1';

export class SheetsApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function buildHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    Accept: 'application/json',
    'X-Requested-With': 'GoSolid-BI',
    ...(extra || {}),
  };
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new SheetsApiError(
        res.status,
        `Unexpected response from server (HTTP ${res.status}).`
      );
    }
  }
  if (!res.ok) {
    const msg =
      typeof data.error === 'string' && data.error
        ? data.error
        : `Request failed with HTTP ${res.status}.`;
    throw new SheetsApiError(res.status, msg);
  }
  return data as unknown as T;
}

export function loadLocalSavedSheetsConfig(): GoogleSheetsSavedConfig | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GoogleSheetsSavedConfig;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveLocalSheetsConfig(config: GoogleSheetsSavedConfig): void {
  try {
    // Only non-secret workbook ID, tab names, and column mappings are stored here.
    window.localStorage.setItem(LOCAL_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota / private mode errors
  }
}

export interface ServerEnvDiagnostics {
  isVercel: boolean;
  serviceAccountConfigured: boolean;
  serviceAccountSource?:
    | 'GOOGLE_SERVICE_ACCOUNT_JSON'
    | 'GOOGLE_SERVICE_ACCOUNT_EMAIL_AND_KEY'
    | 'none';
  serviceAccountEmail: string | null;
  jsonConfigured?: boolean;
  jsonValid?: boolean;
  jsonError?: string | null;
  defaultSpreadsheetConfigured: boolean;
  defaultSpreadsheetId: string | null;
  autoLiveModeEnv: boolean;
  missingEnvVars: string[];
}

export interface SheetsConnectionStatus {
  serviceAccountConfigured: boolean;
  serviceAccountSource?:
    | 'GOOGLE_SERVICE_ACCOUNT_JSON'
    | 'GOOGLE_SERVICE_ACCOUNT_EMAIL_AND_KEY'
    | 'none';
  serviceAccountEmail: string | null;
  jsonConfigured?: boolean;
  jsonValid?: boolean;
  jsonError?: string | null;
  defaultSpreadsheetConfigured: boolean;
  defaultSpreadsheetId: string | null;
  autoLiveModeEnv: boolean;
  liveModeActive: boolean;
  spreadsheetTitle: string | null;
  lastSyncedAt: string | null;
  envDiagnostics: ServerEnvDiagnostics;
  savedConfig: GoogleSheetsSavedConfig;
}

export async function fetchSheetsStatus(): Promise<SheetsConnectionStatus> {
  const cacheBust = `_ts=${Date.now()}`;
  const noCacheHeaders = buildHeaders({
    'Cache-Control': 'no-cache, no-store',
    Pragma: 'no-cache',
  });

  let statusErr: unknown = null;
  try {
    const res = await fetch(`/api/sheets/status?${cacheBust}`, {
      method: 'GET',
      cache: 'no-store',
      headers: noCacheHeaders,
    });
    const payload = await parseJsonResponse<SheetsConnectionStatus>(res);
    if (typeof payload.serviceAccountConfigured === 'boolean' && payload.envDiagnostics) {
      return payload;
    }
    statusErr = new SheetsApiError(res.status, 'Server status response was incomplete.');
  } catch (err) {
    statusErr = err;
  }

  // Fallback to /api/health so a failing /api/sheets/status route never falsely reports env vars as missing
  try {
    const healthRes = await fetch(`/api/health?${cacheBust}`, {
      method: 'GET',
      cache: 'no-store',
      headers: noCacheHeaders,
    });
    const health = await parseJsonResponse<{
      serviceAccountConfigured?: boolean;
      serviceAccountSource?:
        | 'GOOGLE_SERVICE_ACCOUNT_JSON'
        | 'GOOGLE_SERVICE_ACCOUNT_EMAIL_AND_KEY'
        | 'none';
      serviceAccountEmail?: string | null;
      jsonConfigured?: boolean;
      jsonValid?: boolean;
      jsonError?: string | null;
      defaultSpreadsheetConfigured?: boolean;
      defaultSpreadsheetId?: string | null;
      autoLiveModeEnv?: boolean;
      missingEnvVars?: string[];
      envDiagnostics?: ServerEnvDiagnostics;
    }>(healthRes);

    if (typeof health.serviceAccountConfigured === 'boolean') {
      const envDiagnostics: ServerEnvDiagnostics = health.envDiagnostics || {
        isVercel: false,
        serviceAccountConfigured: Boolean(health.serviceAccountConfigured),
        serviceAccountSource: health.serviceAccountSource || 'none',
        serviceAccountEmail: health.serviceAccountEmail || null,
        jsonConfigured: Boolean(health.jsonConfigured),
        jsonValid: Boolean(health.jsonValid),
        jsonError: health.jsonError || null,
        defaultSpreadsheetConfigured: Boolean(health.defaultSpreadsheetConfigured),
        defaultSpreadsheetId: health.defaultSpreadsheetId || null,
        autoLiveModeEnv: Boolean(health.autoLiveModeEnv),
        missingEnvVars: Array.isArray(health.missingEnvVars) ? health.missingEnvVars : [],
      };
      const localCfg = loadLocalSavedSheetsConfig();
      const defaultId = envDiagnostics.defaultSpreadsheetId || '';
      const baseDefaults = createDefaultSheetsConfig();
      const savedConfig: GoogleSheetsSavedConfig = localCfg
        ? {
            ...localCfg,
            spreadsheetInput: localCfg.spreadsheetInput || defaultId,
            spreadsheetId: localCfg.spreadsheetId || defaultId,
          }
        : {
            ...baseDefaults,
            spreadsheetInput: defaultId,
            spreadsheetId: defaultId,
          };
      return {
        serviceAccountConfigured: envDiagnostics.serviceAccountConfigured,
        serviceAccountSource: envDiagnostics.serviceAccountSource,
        serviceAccountEmail: envDiagnostics.serviceAccountEmail,
        jsonConfigured: envDiagnostics.jsonConfigured,
        jsonValid: envDiagnostics.jsonValid,
        jsonError: envDiagnostics.jsonError,
        defaultSpreadsheetConfigured: envDiagnostics.defaultSpreadsheetConfigured,
        defaultSpreadsheetId: envDiagnostics.defaultSpreadsheetId,
        autoLiveModeEnv: envDiagnostics.autoLiveModeEnv,
        liveModeActive: Boolean(
          envDiagnostics.autoLiveModeEnv && envDiagnostics.defaultSpreadsheetId
        ),
        spreadsheetTitle: savedConfig.spreadsheetTitle || null,
        lastSyncedAt: null,
        envDiagnostics,
        savedConfig,
      };
    }
  } catch {
    // Throw the original /api/sheets/status error below
  }

  if (statusErr instanceof Error) {
    throw statusErr;
  }
  throw new SheetsApiError(500, 'Unable to read Google Sheets server status.');
}

export async function fetchSavedSheetsConfig(): Promise<GoogleSheetsSavedConfig> {
  const res = await fetch(`/api/sheets/config?_ts=${Date.now()}`, {
    method: 'GET',
    cache: 'no-store',
    headers: buildHeaders({
      'Cache-Control': 'no-cache, no-store',
      Pragma: 'no-cache',
    }),
  });
  const payload = await parseJsonResponse<{ config: GoogleSheetsSavedConfig }>(res);
  return payload.config;
}

export async function saveSheetsConfig(
  config: GoogleSheetsSavedConfig
): Promise<GoogleSheetsSavedConfig> {
  saveLocalSheetsConfig(config);
  const res = await fetch('/api/sheets/config', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(config),
  });
  const payload = await parseJsonResponse<{ config: GoogleSheetsSavedConfig }>(res);
  saveLocalSheetsConfig(payload.config);
  return payload.config;
}

export interface SheetsTestConnectionResponse {
  spreadsheetId: string;
  spreadsheetTitle: string;
  tabs: GoogleSheetsDiscoveredTab[];
  suggestedTabs: GoogleSheetsTabSelection;
  suggestedMappings: GoogleSheetsColumnMapping;
  testedAt: string;
}

export async function testSheetsConnection(params: {
  spreadsheetInput: string;
  selectedTabs?: GoogleSheetsTabSelection;
  columnMappings?: GoogleSheetsColumnMapping;
}): Promise<SheetsTestConnectionResponse> {
  const res = await fetch('/api/sheets/test', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  return parseJsonResponse<SheetsTestConnectionResponse>(res);
}

export async function syncSheetsWorkbook(params: {
  spreadsheetInput: string;
  selectedTabs: GoogleSheetsTabSelection;
  columnMappings: GoogleSheetsColumnMapping;
  includeFormResponses: boolean;
  refreshActiveLive?: boolean;
}): Promise<GoogleSheetsSyncResponse> {
  const res = await fetch('/api/sheets/sync', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  return parseJsonResponse<GoogleSheetsSyncResponse>(res);
}

export interface PublicLiveWorkbookResponse {
  isLiveActive: boolean;
  mode: 'Live Data Mode' | 'Demo Mode';
  syncResult?: GoogleSheetsSyncResponse;
  lastSyncedAt?: string;
  stale?: boolean;
  liveLoadError?: string;
}

export async function fetchPublicLiveWorkbook(
  forceRefresh = false
): Promise<PublicLiveWorkbookResponse> {
  const url = forceRefresh
    ? `/api/sheets/live?refresh=1&_ts=${Date.now()}`
    : `/api/sheets/live?_ts=${Date.now()}`;
  const res = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
    headers: buildHeaders({
      'Cache-Control': 'no-cache, no-store',
      Pragma: 'no-cache',
    }),
  });
  return parseJsonResponse<PublicLiveWorkbookResponse>(res);
}

export async function activateLiveDataMode(params: {
  spreadsheetInput: string;
  selectedTabs: GoogleSheetsTabSelection;
  columnMappings: GoogleSheetsColumnMapping;
  includeFormResponses: boolean;
}): Promise<{
  isLiveActive: true;
  mode: 'Live Data Mode';
  syncResult: GoogleSheetsSyncResponse;
  savedConfig: GoogleSheetsSavedConfig;
  activatedAt: string;
}> {
  const res = await fetch('/api/sheets/live', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ action: 'activate', ...params }),
  });
  const payload = await parseJsonResponse<{
    isLiveActive: true;
    mode: 'Live Data Mode';
    syncResult: GoogleSheetsSyncResponse;
    savedConfig: GoogleSheetsSavedConfig;
    activatedAt: string;
  }>(res);
  saveLocalSheetsConfig(payload.savedConfig);
  return payload;
}

export async function deactivateLiveDataMode(): Promise<void> {
  const res = await fetch('/api/sheets/live', {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ action: 'deactivate' }),
  });
  await parseJsonResponse(res);
}
