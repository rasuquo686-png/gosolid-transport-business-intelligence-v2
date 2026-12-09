import {
  discoverSpreadsheetTabsServer,
  getServiceAccountAccessToken,
  SheetsHttpError,
} from '../../lib/googleSheetsServer.ts';
import {
  readJsonBody,
  sendJson,
  verifySameOriginMutation,
  type ApiRequest,
  type ApiResponse,
} from '../../lib/http.ts';
import { getDefaultSpreadsheetId } from '../../lib/serverEnv.ts';
import {
  autoMatchColumnMappings,
  autoMatchTabSelection,
  DEFAULT_COLUMN_MAPPINGS,
  parseSpreadsheetId,
} from '../../src/services/sheetsReconciler.ts';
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
    }>(req);

    const spreadsheetId = parseSpreadsheetId(
      String(body?.spreadsheetInput || getDefaultSpreadsheetId() || '')
    );
    if (!spreadsheetId) {
      sendJson(res, 400, {
        error:
          'Enter a valid Google Sheets workbook URL (https://docs.google.com/spreadsheets/d/...) or Spreadsheet ID.',
      });
      return;
    }

    const accessToken = await getServiceAccountAccessToken();
    const { spreadsheetTitle, tabs } = await discoverSpreadsheetTabsServer(
      spreadsheetId,
      accessToken
    );
    const suggestedTabs = autoMatchTabSelection(tabs, body?.selectedTabs);
    const suggestedMappings = autoMatchColumnMappings(
      tabs,
      suggestedTabs,
      body?.columnMappings || DEFAULT_COLUMN_MAPPINGS
    );

    sendJson(res, 200, {
      spreadsheetId,
      spreadsheetTitle,
      tabs,
      suggestedTabs,
      suggestedMappings,
      testedAt: new Date().toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
    });
  } catch (err) {
    if (err instanceof SheetsHttpError) {
      sendJson(res, err.status, { error: err.message });
      return;
    }
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Failed to test Google Sheets connection.',
    });
  }
}
