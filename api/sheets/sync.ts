import { SheetsHttpError, syncSpreadsheetServer } from '../../lib/googleSheetsServer.ts';
import {
  readJsonBody,
  sendJson,
  verifySameOriginMutation,
  type ApiRequest,
  type ApiResponse,
} from '../../lib/http.ts';
import { getDefaultSpreadsheetId } from '../../lib/serverEnv.ts';
import {
  getSavedSheetsConfig,
  getServerLiveState,
  saveServerLiveState,
} from '../../lib/sheetsConfigStore.ts';
import type {
  GoogleSheetsColumnMapping,
  GoogleSheetsTabSelection,
} from '../../src/types/transport.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'GET').toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const originCheck = verifySameOriginMutation(req);
  if (!originCheck.ok) {
    sendJson(res, 403, { error: originCheck.reason || 'Forbidden request origin.' });
    return;
  }

  try {
    const body = await readJsonBody<{
      spreadsheetInput?: string;
      selectedTabs?: GoogleSheetsTabSelection;
      columnMappings?: GoogleSheetsColumnMapping;
      includeFormResponses?: boolean;
      refreshActiveLive?: boolean;
    }>(req);

    const savedCfg = await getSavedSheetsConfig().catch(() => null);
    const syncResult = await syncSpreadsheetServer({
      spreadsheetInput: String(
        body?.spreadsheetInput ||
          savedCfg?.spreadsheetInput ||
          savedCfg?.spreadsheetId ||
          getDefaultSpreadsheetId() ||
          ''
      ),
      selectedTabs: body?.selectedTabs || savedCfg?.selectedTabs,
      columnMappings: body?.columnMappings || savedCfg?.columnMappings,
      includeFormResponses:
        body?.includeFormResponses !== undefined
          ? body.includeFormResponses
          : savedCfg?.includeFormResponses,
    });

    if (body?.refreshActiveLive) {
      const liveState = getServerLiveState();
      if (
        liveState.isLiveActive &&
        syncResult.validation.errorCount === 0 &&
        syncResult.reconciliation.missingRequiredMappings.length === 0
      ) {
        saveServerLiveState({
          ...liveState,
          isLiveActive: true,
          spreadsheetId: syncResult.reconciliation.spreadsheetId,
          spreadsheetTitle: syncResult.reconciliation.spreadsheetTitle,
          lastSyncedAt: syncResult.reconciliation.syncedAt,
          lastRefreshEpochMs: Date.now(),
          cachedSync: syncResult,
        });
      }
    }

    sendJson(res, 200, syncResult);
  } catch (err) {
    if (err instanceof SheetsHttpError) {
      sendJson(res, err.status, { error: err.message });
      return;
    }
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Failed to sync workbook from Google Sheets.',
    });
  }
}
