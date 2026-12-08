import { getOwnerIdToken } from './googleAuth';
import type {
  GoogleSheetsColumnMapping,
  GoogleSheetsDiscoveredTab,
  GoogleSheetsSavedConfig,
  GoogleSheetsSyncResponse,
  GoogleSheetsTabSelection,
} from '../types/transport';

export class SheetsApiError extends Error {
  status: number;
  needsReauth?: boolean;
  missingEnvVars?: string[];
  constructor(
    status: number,
    message: string,
    extra?: { needsReauth?: boolean; missingEnvVars?: string[] }
  ) {
    super(message);
    this.status = status;
    this.needsReauth = extra?.needsReauth;
    this.missingEnvVars = extra?.missingEnvVars;
  }
}

async function buildHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'GoSolid-Admin',
    ...(extra || {}),
  };
  const ownerIdToken = await getOwnerIdToken();
  if (ownerIdToken) {
    headers.Authorization = `Bearer ${ownerIdToken}`;
  }
  return headers;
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
    throw new SheetsApiError(res.status, msg, {
      needsReauth: Boolean(data.needsReauth),
      missingEnvVars: Array.isArray(data.missingEnvVars)
        ? data.missingEnvVars.map(String)
        : undefined,
    });
  }
  return data as unknown as T;
}

export interface AdminSessionStatus {
  authenticated: boolean;
  isAdmin: boolean;
  email: string | null;
  adminConfigured: boolean;
}

export async function fetchAdminSession(): Promise<AdminSessionStatus> {
  const res = await fetch('/api/auth/session', {
    method: 'GET',
    credentials: 'include',
    headers: await buildHeaders(),
  });
  return parseJsonResponse<AdminSessionStatus>(res);
}

export async function createAdminSession(idToken: string): Promise<AdminSessionStatus> {
  const res = await fetch('/api/auth/session', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Requested-With': 'GoSolid-Admin',
    },
    body: JSON.stringify({ idToken }),
  });
  return parseJsonResponse<AdminSessionStatus>(res);
}

export async function deleteAdminSession(): Promise<void> {
  const res = await fetch('/api/auth/session', {
    method: 'DELETE',
    credentials: 'include',
    headers: await buildHeaders(),
  });
  await parseJsonResponse(res);
}

export interface ServerEnvDiagnostics {
  isVercel: boolean;
  upstashConfigured: boolean;
  googleOAuthConfigured: boolean;
  encryptionKeyConfigured: boolean;
  adminConfigured: boolean;
  sessionSecretConfigured: boolean;
  appBaseUrlConfigured: boolean;
  firebaseProjectIdConfigured: boolean;
  missingEnvVars: string[];
}

export interface SheetsConnectionStatus {
  isAdmin: boolean;
  adminEmail: string | null;
  persistenceConfigured: boolean;
  googleConnected: boolean;
  needsReauth: boolean;
  liveModeActive: boolean;
  spreadsheetTitle: string | null;
  lastSyncedAt: string | null;
  adminConfigured: boolean;
  authorizedGoogleEmail?: string | null;
  connectedAt?: string | null;
  oauthStatus?: 'connected' | 'reauth_required' | 'disconnected';
  oauthLastError?: string | null;
  storageError?: string | null;
  envDiagnostics?: ServerEnvDiagnostics;
  savedConfig?: GoogleSheetsSavedConfig | null;
  activatedAt?: string | null;
  activatedBy?: string | null;
}

export async function fetchSheetsStatus(): Promise<SheetsConnectionStatus> {
  const res = await fetch('/api/sheets/status', {
    method: 'GET',
    credentials: 'include',
    headers: await buildHeaders(),
  });
  return parseJsonResponse<SheetsConnectionStatus>(res);
}

export async function startGoogleSheetsOAuth(): Promise<string> {
  const res = await fetch('/api/oauth/google/start', {
    method: 'POST',
    credentials: 'include',
    headers: await buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
  });
  const payload = await parseJsonResponse<{ authUrl: string }>(res);
  return payload.authUrl;
}

export async function disconnectGoogleSheetsOAuth(): Promise<void> {
  const res = await fetch('/api/oauth/google/disconnect', {
    method: 'POST',
    credentials: 'include',
    headers: await buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
  });
  await parseJsonResponse(res);
}

export async function fetchSavedSheetsConfig(): Promise<GoogleSheetsSavedConfig> {
  const res = await fetch('/api/sheets/config', {
    method: 'GET',
    credentials: 'include',
    headers: await buildHeaders(),
  });
  const payload = await parseJsonResponse<{ config: GoogleSheetsSavedConfig }>(res);
  return payload.config;
}

export async function saveSheetsConfig(
  config: GoogleSheetsSavedConfig
): Promise<GoogleSheetsSavedConfig> {
  const res = await fetch('/api/sheets/config', {
    method: 'POST',
    credentials: 'include',
    headers: await buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(config),
  });
  const payload = await parseJsonResponse<{ config: GoogleSheetsSavedConfig }>(res);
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
    credentials: 'include',
    headers: await buildHeaders({ 'Content-Type': 'application/json' }),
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
    credentials: 'include',
    headers: await buildHeaders({ 'Content-Type': 'application/json' }),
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
  needsReauth?: boolean;
  liveLoadError?: string;
}

export async function fetchPublicLiveWorkbook(
  forceRefresh = false
): Promise<PublicLiveWorkbookResponse> {
  const url = forceRefresh ? '/api/sheets/live?refresh=1' : '/api/sheets/live';
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    headers: await buildHeaders(),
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
    credentials: 'include',
    headers: await buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ action: 'activate', ...params }),
  });
  return parseJsonResponse(res);
}

export async function deactivateLiveDataMode(): Promise<void> {
  const res = await fetch('/api/sheets/live', {
    method: 'POST',
    credentials: 'include',
    headers: await buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ action: 'deactivate' }),
  });
  await parseJsonResponse(res);
}
