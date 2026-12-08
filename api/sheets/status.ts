import { getAuthenticatedAdmin } from '../../lib/adminAuth.ts';
import { sendJson, type ApiRequest, type ApiResponse } from '../../lib/http.ts';
import {
  getPersistedLiveState,
  getPersistedOAuthRecord,
  getPersistedSheetsConfig,
} from '../../lib/redisStore.ts';
import { getServerEnvDiagnostics } from '../../lib/serverEnv.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'GET').toUpperCase() !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const admin = await getAuthenticatedAdmin(req);
  const diag = getServerEnvDiagnostics();

  let oauthRecord = null;
  let liveState = { isLiveActive: false } as Awaited<ReturnType<typeof getPersistedLiveState>>;
  let storageError: string | null = null;

  try {
    [oauthRecord, liveState] = await Promise.all([
      getPersistedOAuthRecord(),
      getPersistedLiveState(),
    ]);
  } catch (err) {
    storageError = err instanceof Error ? err.message : 'Unable to read persistent storage.';
  }

  const googleConnected = Boolean(oauthRecord && oauthRecord.status === 'connected');
  const needsReauth = Boolean(oauthRecord && oauthRecord.status === 'reauth_required');

  // Public-safe payload: never expose tokens, secrets, internal env var names, or owner email to public viewers.
  const publicPayload = {
    isAdmin: Boolean(admin),
    adminEmail: admin?.email || null,
    persistenceConfigured: diag.upstashConfigured,
    googleConnected,
    needsReauth,
    liveModeActive: Boolean(liveState.isLiveActive),
    spreadsheetTitle: liveState.spreadsheetTitle || null,
    lastSyncedAt: liveState.lastSyncedAt || null,
    adminConfigured: diag.adminConfigured,
  };

  if (!admin) {
    sendJson(res, 200, publicPayload);
    return;
  }

  let savedConfig = null;
  try {
    savedConfig = await getPersistedSheetsConfig();
  } catch {
    savedConfig = null;
  }

  sendJson(res, 200, {
    ...publicPayload,
    authorizedGoogleEmail: oauthRecord?.authorizedEmail || null,
    connectedAt: oauthRecord?.connectedAt || null,
    oauthStatus: oauthRecord?.status || 'disconnected',
    oauthLastError: oauthRecord?.lastError || null,
    storageError,
    envDiagnostics: diag,
    savedConfig,
    activatedAt: liveState.activatedAt || null,
    activatedBy: liveState.activatedBy || null,
  });
}
