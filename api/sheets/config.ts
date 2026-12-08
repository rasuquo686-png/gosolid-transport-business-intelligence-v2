import { requireAdminAccess } from '../../lib/adminAuth.ts';
import { readJsonBody, sendJson, type ApiRequest, type ApiResponse } from '../../lib/http.ts';
import { getPersistedSheetsConfig, savePersistedSheetsConfig } from '../../lib/redisStore.ts';
import { parseSpreadsheetId } from '../../src/services/sheetsReconciler.ts';
import type {
  GoogleSheetsColumnMapping,
  GoogleSheetsSavedConfig,
  GoogleSheetsTabSelection,
} from '../../src/types/transport.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  const admin = await requireAdminAccess(req, res);
  if (!admin) return;

  if (method === 'GET') {
    try {
      const config = await getPersistedSheetsConfig();
      sendJson(res, 200, { config });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Unable to read saved configuration.',
      });
    }
    return;
  }

  if (method === 'POST') {
    try {
      const body = await readJsonBody<Partial<GoogleSheetsSavedConfig>>(req);
      if (!body || typeof body !== 'object') {
        sendJson(res, 400, { error: 'Invalid configuration payload.' });
        return;
      }
      const rawId = String(body.spreadsheetInput || body.spreadsheetId || '').trim();
      const parsedId = rawId ? parseSpreadsheetId(rawId) : '';
      if (rawId && !parsedId) {
        sendJson(res, 400, {
          error:
            'Invalid Google Sheets URL or Spreadsheet ID. Paste a valid https://docs.google.com/spreadsheets/d/... link or Spreadsheet ID.',
        });
        return;
      }

      const saved = await savePersistedSheetsConfig({
        spreadsheetInput: rawId,
        spreadsheetId: parsedId || '',
        spreadsheetTitle: String(body.spreadsheetTitle || ''),
        selectedTabs: body.selectedTabs as GoogleSheetsTabSelection | undefined,
        columnMappings: body.columnMappings as GoogleSheetsColumnMapping | undefined,
        includeFormResponses: Boolean(body.includeFormResponses),
      });

      sendJson(res, 200, { config: saved });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Failed to save configuration.',
      });
    }
    return;
  }

  sendJson(res, 405, { error: 'Method not allowed.' });
}
