import { getAuthenticatedAdmin, requireAdminAccess } from '../../lib/adminAuth.ts';
import { SheetsHttpError, syncSpreadsheetServer } from '../../lib/googleSheetsServer.ts';
import {
  getQueryParam,
  readJsonBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from '../../lib/http.ts';
import {
  getPersistedLiveState,
  getPersistedOAuthRecord,
  getPersistedSheetsConfig,
  savePersistedLiveState,
  savePersistedSheetsConfig,
} from '../../lib/redisStore.ts';
import type {
  GoogleSheetsColumnMapping,
  GoogleSheetsTabSelection,
} from '../../src/types/transport.ts';

const LIVE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MIN_PUBLIC_FORCE_REFRESH_MS = 30 * 1000;

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  // Public dashboard viewers call GET /api/sheets/live without signing in to Google.
  if (method === 'GET') {
    try {
      const liveState = await getPersistedLiveState();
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
      const admin = await getAuthenticatedAdmin(req);

      const shouldRefresh =
        !hasCached ||
        cacheAge > LIVE_CACHE_TTL_MS ||
        (forceRefresh && (Boolean(admin) || cacheAge > MIN_PUBLIC_FORCE_REFRESH_MS));

      if (shouldRefresh) {
        try {
          const cfg = await getPersistedSheetsConfig();
          const targetId = cfg.spreadsheetId || cfg.spreadsheetInput || liveState.spreadsheetId || '';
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
            await savePersistedLiveState(updatedState).catch(() => {});
            sendJson(res, 200, {
              isLiveActive: true,
              mode: 'Live Data Mode',
              syncResult: freshSync,
              lastSyncedAt: updatedState.lastSyncedAt,
              needsReauth: false,
            });
            return;
          }
        } catch (err) {
          const oauthRec = await getPersistedOAuthRecord().catch(() => null);
          const needsReauth =
            (err instanceof SheetsHttpError && Boolean(err.needsReauth)) ||
            oauthRec?.status === 'reauth_required';

          if (hasCached && liveState.cachedSync) {
            sendJson(res, 200, {
              isLiveActive: true,
              mode: 'Live Data Mode',
              syncResult: liveState.cachedSync,
              lastSyncedAt: liveState.lastSyncedAt,
              stale: true,
              needsReauth,
            });
            return;
          }

          sendJson(res, 200, {
            isLiveActive: false,
            mode: 'Demo Mode',
            needsReauth,
            liveLoadError:
              err instanceof Error
                ? err.message
                : 'Live Google Sheets dataset temporarily unavailable.',
          });
          return;
        }
      }

      const oauthRec = await getPersistedOAuthRecord().catch(() => null);
      sendJson(res, 200, {
        isLiveActive: true,
        mode: 'Live Data Mode',
        syncResult: liveState.cachedSync,
        lastSyncedAt: liveState.lastSyncedAt,
        needsReauth: oauthRec?.status === 'reauth_required',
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

  // Only authorized owner/admin can activate or deactivate Live Data Mode.
  if (method === 'POST') {
    const admin = await requireAdminAccess(req, res);
    if (!admin) return;

    try {
      const body = await readJsonBody<{
        action?: 'activate' | 'deactivate';
        spreadsheetInput?: string;
        selectedTabs?: GoogleSheetsTabSelection;
        columnMappings?: GoogleSheetsColumnMapping;
        includeFormResponses?: boolean;
      }>(req);

      if (body?.action === 'deactivate') {
        await savePersistedLiveState({ isLiveActive: false });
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

      const savedCfg = await getPersistedSheetsConfig().catch(() => null);
      const spreadsheetInput = String(
        body.spreadsheetInput || savedCfg?.spreadsheetInput || savedCfg?.spreadsheetId || ''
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

      // Persist the active config alongside Live Data Mode state so public viewers stay synced cleanly.
      const updatedCfg = await savePersistedSheetsConfig({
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

      await savePersistedLiveState({
        isLiveActive: true,
        activatedAt: nowLabel,
        activatedBy: admin.email,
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
        sendJson(res, err.status, {
          error: err.message,
          needsReauth: Boolean(err.needsReauth),
        });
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
