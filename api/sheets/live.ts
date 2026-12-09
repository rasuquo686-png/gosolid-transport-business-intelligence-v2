import { SheetsHttpError, syncSpreadsheetServer } from '../../lib/googleSheetsServer.ts';
import {
  getQueryParam,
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
  saveSheetsConfigServer,
} from '../../lib/sheetsConfigStore.ts';
import type {
  GoogleSheetsColumnMapping,
  GoogleSheetsTabSelection,
} from '../../src/types/transport.ts';

const LIVE_CACHE_TTL_MS = 5 * 60 * 1000;
const MIN_FORCE_REFRESH_MS = 30 * 1000;

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    try {
      const liveState = getServerLiveState();
      if (!liveState.isLiveActive) {
        sendJson(res, 200, {
          isLiveActive: false,
          mode: 'Demo Mode',
        });
        return;
      }

      const forceRefresh = getQueryParam(req, 'refresh') === '1';
      const now = Date.now();
      const cacheAge = liveState.lastRefreshEpochMs
        ? now - liveState.lastRefreshEpochMs
        : Number.MAX_SAFE_INTEGER;
      const hasCached = Boolean(liveState.cachedSync);

      const shouldRefresh =
        !hasCached ||
        cacheAge > LIVE_CACHE_TTL_MS ||
        (forceRefresh && cacheAge > MIN_FORCE_REFRESH_MS);

      if (shouldRefresh) {
        try {
          const cfg = await getSavedSheetsConfig();
          const targetId =
            cfg.spreadsheetId ||
            cfg.spreadsheetInput ||
            liveState.spreadsheetId ||
            getDefaultSpreadsheetId() ||
            '';
          if (targetId) {
            const freshSync = await syncSpreadsheetServer({
              spreadsheetInput: targetId,
              selectedTabs: cfg.selectedTabs,
              columnMappings: cfg.columnMappings,
              includeFormResponses: cfg.includeFormResponses,
            });
            const updatedState = {
              ...liveState,
              isLiveActive: true,
              spreadsheetId: freshSync.reconciliation.spreadsheetId,
              spreadsheetTitle: freshSync.reconciliation.spreadsheetTitle,
              lastSyncedAt: freshSync.reconciliation.syncedAt,
              lastRefreshEpochMs: now,
              cachedSync: freshSync,
            };
            saveServerLiveState(updatedState);
            sendJson(res, 200, {
              isLiveActive: true,
              mode: 'Live Data Mode',
              syncResult: freshSync,
              lastSyncedAt: updatedState.lastSyncedAt,
            });
            return;
          }
        } catch (err) {
          if (hasCached && liveState.cachedSync) {
            sendJson(res, 200, {
              isLiveActive: true,
              mode: 'Live Data Mode',
              syncResult: liveState.cachedSync,
              lastSyncedAt: liveState.lastSyncedAt,
              stale: true,
            });
            return;
          }

          sendJson(res, 200, {
            isLiveActive: false,
            mode: 'Demo Mode',
            liveLoadError:
              err instanceof Error
                ? err.message
                : 'Live Google Sheets dataset temporarily unavailable.',
          });
          return;
        }
      }

      sendJson(res, 200, {
        isLiveActive: true,
        mode: 'Live Data Mode',
        syncResult: liveState.cachedSync,
        lastSyncedAt: liveState.lastSyncedAt,
      });
    } catch (err) {
      sendJson(res, 200, {
        isLiveActive: false,
        mode: 'Demo Mode',
        liveLoadError: err instanceof Error ? err.message : 'Unable to check live state.',
      });
    }
    return;
  }

  if (method === 'POST') {
    const originCheck = verifySameOriginMutation(req);
    if (!originCheck.ok) {
      sendJson(res, 403, { error: originCheck.reason || 'Forbidden request origin.' });
      return;
    }

    try {
      const body = await readJsonBody<{
        action?: 'activate' | 'deactivate';
        spreadsheetInput?: string;
        selectedTabs?: GoogleSheetsTabSelection;
        columnMappings?: GoogleSheetsColumnMapping;
        includeFormResponses?: boolean;
      }>(req);

      if (body?.action === 'deactivate') {
        saveServerLiveState({ isLiveActive: false });
        sendJson(res, 200, {
          isLiveActive: false,
          mode: 'Demo Mode',
        });
        return;
      }

      if (body?.action !== 'activate') {
        sendJson(res, 400, { error: 'Action must be "activate" or "deactivate".' });
        return;
      }

      const savedCfg = await getSavedSheetsConfig().catch(() => null);
      const spreadsheetInput = String(
        body.spreadsheetInput ||
          savedCfg?.spreadsheetInput ||
          savedCfg?.spreadsheetId ||
          getDefaultSpreadsheetId() ||
          ''
      );
      const selectedTabs = body.selectedTabs || savedCfg?.selectedTabs;
      const columnMappings = body.columnMappings || savedCfg?.columnMappings;
      const includeFormResponses =
        body.includeFormResponses !== undefined
          ? body.includeFormResponses
          : Boolean(savedCfg?.includeFormResponses);

      const syncResult = await syncSpreadsheetServer({
        spreadsheetInput,
        selectedTabs,
        columnMappings,
        includeFormResponses,
      });

      if (syncResult.reconciliation.missingRequiredMappings.length > 0) {
        sendJson(res, 400, {
          error: `Cannot activate Live Data Mode with missing required column mappings: ${syncResult.reconciliation.missingRequiredMappings.join(
            ', '
          )}`,
        });
        return;
      }

      if (syncResult.validation.errorCount > 0) {
        sendJson(res, 400, {
          error: `Cannot activate Live Data Mode while ${syncResult.validation.errorCount} blocking validation error(s) remain.`,
        });
        return;
      }

      const updatedCfg = await saveSheetsConfigServer({
        spreadsheetInput,
        spreadsheetId: syncResult.reconciliation.spreadsheetId,
        spreadsheetTitle: syncResult.reconciliation.spreadsheetTitle,
        selectedTabs,
        columnMappings,
        includeFormResponses,
      });

      const nowLabel = new Date().toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });

      saveServerLiveState({
        isLiveActive: true,
        activatedAt: nowLabel,
        spreadsheetId: syncResult.reconciliation.spreadsheetId,
        spreadsheetTitle: syncResult.reconciliation.spreadsheetTitle,
        lastSyncedAt: syncResult.reconciliation.syncedAt,
        lastRefreshEpochMs: Date.now(),
        cachedSync: syncResult,
      });

      sendJson(res, 200, {
        isLiveActive: true,
        mode: 'Live Data Mode',
        syncResult,
        savedConfig: updatedCfg,
        activatedAt: nowLabel,
      });
    } catch (err) {
      if (err instanceof SheetsHttpError) {
        sendJson(res, err.status, { error: err.message });
        return;
      }
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Failed to update Live Data Mode state.',
      });
    }
    return;
  }

  sendJson(res, 405, { error: 'Method not allowed.' });
}
