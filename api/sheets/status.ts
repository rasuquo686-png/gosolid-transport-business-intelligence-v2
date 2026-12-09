import { sendJson, type ApiRequest, type ApiResponse } from '../../lib/http.ts';
import { getServerEnvDiagnostics } from '../../lib/serverEnv.ts';
import { getSavedSheetsConfig, getServerLiveState } from '../../lib/sheetsConfigStore.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'GET').toUpperCase() !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const diag = getServerEnvDiagnostics();
  const savedConfig = await getSavedSheetsConfig();
  const liveState = getServerLiveState();

  sendJson(res, 200, {
    serviceAccountConfigured: diag.serviceAccountConfigured,
    serviceAccountSource: diag.serviceAccountSource,
    serviceAccountEmail: diag.serviceAccountEmail,
    jsonConfigured: diag.jsonConfigured,
    jsonValid: diag.jsonValid,
    jsonError: diag.jsonError,
    defaultSpreadsheetConfigured: diag.defaultSpreadsheetConfigured,
    defaultSpreadsheetId: diag.defaultSpreadsheetId,
    autoLiveModeEnv: diag.autoLiveModeEnv,
    liveModeActive: Boolean(liveState.isLiveActive),
    spreadsheetTitle: liveState.spreadsheetTitle || savedConfig.spreadsheetTitle || null,
    lastSyncedAt: liveState.lastSyncedAt || null,
    envDiagnostics: diag,
    savedConfig,
  });
}
