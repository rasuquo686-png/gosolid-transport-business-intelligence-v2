import { requireAdminAccess } from '../../lib/adminAuth.ts';
import { SheetsHttpError, syncSpreadsheetServer } from '../../lib/googleSheetsServer.ts';
import { readJsonBody, sendJson, type ApiRequest, type ApiResponse } from '../../lib/http.ts';
import {
  getPersistedLiveState,
  getPersistedSheetsConfig,
  savePersistedLiveState,
} from '../../lib/redisStore.ts';
import type {
  GoogleSheetsColumnMapping,
  GoogleSheetsTabSelection,
} from '../../src/types/transport.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'GET').toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const admin = await requireAdminAccess(req, res);
  if (!admin) return;

  try {
    const body = await readJsonBody<{
      spreadsheetInput?: string;
      selectedTabs?: GoogleSheetsTabSelection;
      columnMappings?: GoogleSheetsColumnMapping;
      includeFormResponses?: boolean;
      refreshActiveLive?: boolean;
    }>(req);

    const savedCfg = await getPersistedSheetsConfig().catch(() => null);
    const syncResult = await syncSpreadsheetServer({
      spreadsheetInput: String(
        body?.spreadsheetInput || savedCfg?.spreadsheetInput || savedCfg?.spreadsheetId || ''
      ),
      selectedTabs: body?.selectedTabs || savedCfg?.selectedTabs,
      columnMappings: body?.columnMappings || savedCfg?.columnMappings,
      includeFormResponses:
        body?.includeFormResponses !== undefined
          ? body.includeFormResponses
          : savedCfg?.includeFormResponses,
    });

    // If Live Data Mode is already active and owner clicked "Refresh Data" with 0 validation errors, update persisted live cache.
    if (body?.refreshActiveLive) {
      const liveState = await getPersistedLiveState();
      if (
        liveState.isLiveActive &&
        syncResult.validation.errorCount === 0 &&
        syncResult.reconciliation.missingRequiredMappings.length === 0
      ) {
        await savePersistedLiveState({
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
      sendJson(res, err.status, {
        error: err.message,
        needsReauth: Boolean(err.needsReauth),
      });
      return;
    }
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Failed to sync workbook from Google Sheets.',
    });
  }
}
