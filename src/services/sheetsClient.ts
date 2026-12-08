import type {
  GoogleSheetsColumnMapping,
  GoogleSheetsDiscoveredTab,
  GoogleSheetsSavedConfig,
  GoogleSheetsSyncResponse,
  GoogleSheetsTabSelection,
} from '../types/transport';

export class SheetsApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new SheetsApiError(
        res.status,
        `Unexpected response from server (HTTP ${res.status}).`
      );
    }
  }
  if (!res.ok) {
    const msg =
      typeof data.error === 'string' && data.error
        ? data.error
        : `Request failed with HTTP ${res.status}.`;
    throw new SheetsApiError(res.status, msg);
  }
  return data as unknown as T;
}

export async function fetchSavedSheetsConfig(): Promise<GoogleSheetsSavedConfig> {
  const res = await fetch('/api/sheets/config', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const payload = await parseJsonResponse<{ config: GoogleSheetsSavedConfig }>(res);
  return payload.config;
}

export async function saveSheetsConfig(
  config: GoogleSheetsSavedConfig
): Promise<GoogleSheetsSavedConfig> {
  const res = await fetch('/api/sheets/config', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(config),
  });
  const payload = await parseJsonResponse<{ config: GoogleSheetsSavedConfig }>(res);
  return payload.config;
}

export interface SheetsTestConnectionResponse {
  spreadsheetId: string;
  spreadsheetTitle: string;
  tabs: GoogleSheetsDiscoveredTab[];
  suggestedTabs: GoogleSheetsTabSelection;
  suggestedMappings: GoogleSheetsColumnMapping;
  testedAt: string;
}

export async function testSheetsConnection(
  params: {
    spreadsheetInput: string;
    selectedTabs?: GoogleSheetsTabSelection;
    columnMappings?: GoogleSheetsColumnMapping;
  },
  accessToken: string
): Promise<SheetsTestConnectionResponse> {
  const res = await fetch('/api/sheets/test', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(params),
  });
  return parseJsonResponse<SheetsTestConnectionResponse>(res);
}

export async function syncSheetsWorkbook(
  params: {
    spreadsheetInput: string;
    selectedTabs: GoogleSheetsTabSelection;
    columnMappings: GoogleSheetsColumnMapping;
    includeFormResponses: boolean;
  },
  accessToken: string
): Promise<GoogleSheetsSyncResponse> {
  const res = await fetch('/api/sheets/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(params),
  });
  return parseJsonResponse<GoogleSheetsSyncResponse>(res);
}
