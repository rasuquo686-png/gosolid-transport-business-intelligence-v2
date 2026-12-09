import {
  readJsonBody,
  sendJson,
  verifySameOriginMutation,
  type ApiRequest,
  type ApiResponse,
} from '../../lib/http.ts';
import { getSavedSheetsConfig, saveSheetsConfigServer } from '../../lib/sheetsConfigStore.ts';
import { parseSpreadsheetId } from '../../src/services/sheetsReconciler.ts';
import type {
  GoogleSheetsColumnMapping,
  GoogleSheetsSavedConfig,
  GoogleSheetsTabSelection,
} from '../../src/types/transport.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    try {
      const config = await getSavedSheetsConfig();
      sendJson(res, 200, { config });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Unable to read saved configuration.',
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

      const saved = await saveSheetsConfigServer({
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
