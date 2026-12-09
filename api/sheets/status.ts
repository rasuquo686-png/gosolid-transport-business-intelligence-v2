import { sendJson, type ApiRequest, type ApiResponse } from '../../lib/http.ts';
import { getServerEnvDiagnostics } from '../../lib/serverEnv.ts';
import { getSavedSheetsConfig, getServerLiveState } from '../../lib/sheetsConfigStore.ts';
import { createDefaultSheetsConfig } from '../../src/services/sheetsReconciler.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'GET').toUpperCase() !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const diag = getServerEnvDiagnostics();

  let savedConfig = createDefaultSheetsConfig();
  if (diag.defaultSpreadsheetId) {
    savedConfig.spreadsheetInput = diag.defaultSpreadsheetId;
    savedConfig.spreadsheetId = diag.defaultSpreadsheetId;
  }

  try {
    const loadedConfig = await getSavedSheetsConfig();
    savedConfig = {
      ...loadedConfig,
      spreadsheetInput: loadedConfig.spreadsheetInput || diag.defaultSpreadsheetId || '',
      spreadsheetId: loadedConfig.spreadsheetId || diag.defaultSpreadsheetId || '',
    };
  } catch {
    // Keep env-backed default config if local config file is unavailable
  }

  let liveState: {
    isLiveActive: boolean;
    spreadsheetTitle?: string;
    lastSyncedAt?: string;
  } = {
    isLiveActive: Boolean(diag.autoLiveModeEnv && diag.defaultSpreadsheetId),
  };

  try {
    liveState = getServerLiveState();
  } catch {
    // Keep env-derived live status on fallback
  }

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
    missingEnvVars: diag.missingEnvVars,
    envDiagnostics: diag,
    savedConfig,
  });
}
