import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_COLUMN_MAPPINGS,
  DEFAULT_TAB_SELECTION,
  autoMatchColumnMappings,
  autoMatchTabSelection,
  createDefaultSheetsConfig,
  parseSpreadsheetId,
  reconcileGoogleSheetsValues,
} from './src/services/sheetsReconciler.ts';
import type {
  GoogleSheetsColumnMapping,
  GoogleSheetsDiscoveredTab,
  GoogleSheetsSavedConfig,
  GoogleSheetsTabSelection,
} from './src/types/transport.ts';

const ROOT_DIR = path.resolve(process.cwd());
const CONFIG_FILE_PATH = path.resolve(ROOT_DIR, '.gosolid-sheets-config.json');
const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

function quoteSheetRange(sheetTitle: string, range: string): string {
  const escaped = sheetTitle.replace(/'/g, "''");
  return `'${escaped}'!${range}`;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+([A-Za-z0-9\-._~+/]+=*)$/i);
  if (!match) return null;
  return match[1];
}

async function fetchGoogleSheetsJson<T>(url: string, accessToken: string): Promise<T> {
  if (!url.startsWith(`${SHEETS_API_BASE}/`)) {
    throw new Error('Blocked outbound request outside Google Sheets API host.');
  }
  const upstream = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  if (!upstream.ok) {
    let googleMessage = '';
    try {
      const errJson = (await upstream.json()) as {
        error?: { message?: string; status?: string };
      };
      googleMessage = errJson?.error?.message || '';
    } catch {
      // ignore non-JSON upstream error
    }

    if (upstream.status === 401) {
      throw new SheetsHttpError(
        401,
        'Google authorization token is invalid or expired. Please sign in with Google again.'
      );
    }
    if (upstream.status === 403) {
      throw new SheetsHttpError(
        403,
        googleMessage ||
          'Permission denied by Google Sheets API. Ensure your Google account has read access to this spreadsheet and the Sheets API is enabled in Google Cloud.'
      );
    }
    if (upstream.status === 404) {
      throw new SheetsHttpError(
        404,
        'Spreadsheet or selected worksheet tab was not found. Verify the Spreadsheet ID and tab names.'
      );
    }
    throw new SheetsHttpError(
      upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502,
      googleMessage || `Google Sheets API error (HTTP ${upstream.status}).`
    );
  }

  return (await upstream.json()) as T;
}

class SheetsHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface SpreadsheetMetadataPayload {
  spreadsheetId: string;
  properties?: { title?: string };
  sheets?: {
    properties?: {
      sheetId?: number;
      title?: string;
      index?: number;
      gridProperties?: { rowCount?: number; columnCount?: number };
    };
  }[];
}

interface BatchGetPayload {
  spreadsheetId: string;
  valueRanges?: {
    range?: string;
    values?: string[][];
  }[];
}

async function discoverSpreadsheetTabs(
  spreadsheetId: string,
  accessToken: string
): Promise<{ spreadsheetTitle: string; tabs: GoogleSheetsDiscoveredTab[] }> {
  const metaUrl = `${SHEETS_API_BASE}/${encodeURIComponent(
    spreadsheetId
  )}?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title,index,gridProperties)`;

  const meta = await fetchGoogleSheetsJson<SpreadsheetMetadataPayload>(metaUrl, accessToken);
  const spreadsheetTitle = meta.properties?.title || 'Untitled Spreadsheet';
  const rawSheets = meta.sheets || [];

  const tabs: GoogleSheetsDiscoveredTab[] = rawSheets.map((s, idx) => ({
    sheetId: s.properties?.sheetId ?? idx,
    title: s.properties?.title || `Sheet${idx + 1}`,
    index: s.properties?.index ?? idx,
    rowCount: s.properties?.gridProperties?.rowCount ?? 0,
    columnCount: s.properties?.gridProperties?.columnCount ?? 0,
    headers: [],
  }));

  if (tabs.length > 0) {
    const params = new URLSearchParams();
    params.set('majorDimension', 'ROWS');
    for (const tab of tabs) {
      params.append('ranges', quoteSheetRange(tab.title, '1:1'));
    }
    const headersUrl = `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${params.toString()}`;
    const headerResp = await fetchGoogleSheetsJson<BatchGetPayload>(headersUrl, accessToken);
    const valueRanges = headerResp.valueRanges || [];
    tabs.forEach((tab, idx) => {
      const row = valueRanges[idx]?.values?.[0] || [];
      tab.headers = row.map((h) => String(h ?? '').trim()).filter(Boolean);
    });
  }

  return { spreadsheetTitle, tabs };
}

async function readSavedConfig(): Promise<GoogleSheetsSavedConfig> {
  if (!CONFIG_FILE_PATH.startsWith(ROOT_DIR + path.sep)) {
    return createDefaultSheetsConfig();
  }
  try {
    const raw = await fs.readFile(CONFIG_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<GoogleSheetsSavedConfig>;
    const defaults = createDefaultSheetsConfig();
    return {
      spreadsheetInput: typeof parsed.spreadsheetInput === 'string' ? parsed.spreadsheetInput : '',
      spreadsheetId: typeof parsed.spreadsheetId === 'string' ? parsed.spreadsheetId : '',
      spreadsheetTitle: typeof parsed.spreadsheetTitle === 'string' ? parsed.spreadsheetTitle : '',
      selectedTabs: {
        ...DEFAULT_TAB_SELECTION,
        ...(parsed.selectedTabs || {}),
      },
      columnMappings: {
        rides: { ...DEFAULT_COLUMN_MAPPINGS.rides, ...(parsed.columnMappings?.rides || {}) },
        customers: {
          ...DEFAULT_COLUMN_MAPPINGS.customers,
          ...(parsed.columnMappings?.customers || {}),
        },
        drivers: { ...DEFAULT_COLUMN_MAPPINGS.drivers, ...(parsed.columnMappings?.drivers || {}) },
        expenses: {
          ...DEFAULT_COLUMN_MAPPINGS.expenses,
          ...(parsed.columnMappings?.expenses || {}),
        },
        feedback: {
          ...DEFAULT_COLUMN_MAPPINGS.feedback,
          ...(parsed.columnMappings?.feedback || {}),
        },
        formResponses: {
          ...DEFAULT_COLUMN_MAPPINGS.formResponses,
          ...(parsed.columnMappings?.formResponses || {}),
        },
      },
      includeFormResponses: Boolean(parsed.includeFormResponses),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
    };
  } catch {
    return createDefaultSheetsConfig();
  }
}

async function writeSavedConfig(config: GoogleSheetsSavedConfig): Promise<GoogleSheetsSavedConfig> {
  if (!CONFIG_FILE_PATH.startsWith(ROOT_DIR + path.sep)) {
    throw new Error('Invalid configuration storage path.');
  }
  const sanitized: GoogleSheetsSavedConfig = {
    spreadsheetInput: String(config.spreadsheetInput || '').trim(),
    spreadsheetId: parseSpreadsheetId(config.spreadsheetId || config.spreadsheetInput || '') || '',
    spreadsheetTitle: String(config.spreadsheetTitle || '').trim(),
    selectedTabs: {
      ...DEFAULT_TAB_SELECTION,
      ...(config.selectedTabs || {}),
    },
    columnMappings: {
      rides: { ...DEFAULT_COLUMN_MAPPINGS.rides, ...(config.columnMappings?.rides || {}) },
      customers: {
        ...DEFAULT_COLUMN_MAPPINGS.customers,
        ...(config.columnMappings?.customers || {}),
      },
      drivers: { ...DEFAULT_COLUMN_MAPPINGS.drivers, ...(config.columnMappings?.drivers || {}) },
      expenses: { ...DEFAULT_COLUMN_MAPPINGS.expenses, ...(config.columnMappings?.expenses || {}) },
      feedback: { ...DEFAULT_COLUMN_MAPPINGS.feedback, ...(config.columnMappings?.feedback || {}) },
      formResponses: {
        ...DEFAULT_COLUMN_MAPPINGS.formResponses,
        ...(config.columnMappings?.formResponses || {}),
      },
    },
    includeFormResponses: Boolean(config.includeFormResponses),
    updatedAt: new Date().toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
  };
  await fs.writeFile(CONFIG_FILE_PATH, JSON.stringify(sanitized, null, 2), 'utf8');
  return sanitized;
}

export async function createAppServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'GoSolid Transport BI API',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/sheets/config', async (_req: Request, res: Response) => {
    try {
      const config = await readSavedConfig();
      res.json({ config });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to read saved configuration.',
      });
    }
  });

  app.post('/api/sheets/config', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<GoogleSheetsSavedConfig>;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Invalid configuration payload.' });
        return;
      }
      const rawId = String(body.spreadsheetInput || body.spreadsheetId || '').trim();
      const parsedId = rawId ? parseSpreadsheetId(rawId) : '';
      if (rawId && !parsedId) {
        res.status(400).json({
          error:
            'Invalid Google Sheets URL or Spreadsheet ID. Paste a valid https://docs.google.com/spreadsheets/d/... link or Spreadsheet ID.',
        });
        return;
      }
      const saved = await writeSavedConfig({
        spreadsheetInput: rawId,
        spreadsheetId: parsedId || '',
        spreadsheetTitle: String(body.spreadsheetTitle || ''),
        selectedTabs: (body.selectedTabs || DEFAULT_TAB_SELECTION) as GoogleSheetsTabSelection,
        columnMappings: (body.columnMappings ||
          DEFAULT_COLUMN_MAPPINGS) as GoogleSheetsColumnMapping,
        includeFormResponses: Boolean(body.includeFormResponses),
      });
      res.json({ config: saved });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to save configuration.',
      });
    }
  });

  app.post('/api/sheets/test', async (req: Request, res: Response) => {
    const accessToken = extractBearerToken(req);
    if (!accessToken) {
      res.status(401).json({
        error: 'Google authorization is required. Sign in with Google before testing connection.',
      });
      return;
    }

    const body = req.body as {
      spreadsheetInput?: string;
      selectedTabs?: GoogleSheetsTabSelection;
      columnMappings?: GoogleSheetsColumnMapping;
    };
    const spreadsheetId = parseSpreadsheetId(String(body?.spreadsheetInput || ''));
    if (!spreadsheetId) {
      res.status(400).json({
        error:
          'Enter a valid Google Sheets workbook URL (https://docs.google.com/spreadsheets/d/...) or Spreadsheet ID.',
      });
      return;
    }

    try {
      const { spreadsheetTitle, tabs } = await discoverSpreadsheetTabs(spreadsheetId, accessToken);
      const suggestedTabs = autoMatchTabSelection(tabs, body?.selectedTabs);
      const suggestedMappings = autoMatchColumnMappings(
        tabs,
        suggestedTabs,
        body?.columnMappings || DEFAULT_COLUMN_MAPPINGS
      );

      res.json({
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
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to test Google Sheets connection.',
      });
    }
  });

  app.post('/api/sheets/sync', async (req: Request, res: Response) => {
    const accessToken = extractBearerToken(req);
    if (!accessToken) {
      res.status(401).json({
        error: 'Google authorization is required. Sign in with Google before syncing.',
      });
      return;
    }

    const body = req.body as {
      spreadsheetInput?: string;
      selectedTabs?: GoogleSheetsTabSelection;
      columnMappings?: GoogleSheetsColumnMapping;
      includeFormResponses?: boolean;
    };

    const spreadsheetId = parseSpreadsheetId(String(body?.spreadsheetInput || ''));
    if (!spreadsheetId) {
      res.status(400).json({
        error:
          'Enter a valid Google Sheets workbook URL (https://docs.google.com/spreadsheets/d/...) or Spreadsheet ID.',
      });
      return;
    }

    const selectedTabs: GoogleSheetsTabSelection = {
      ...DEFAULT_TAB_SELECTION,
      ...(body?.selectedTabs || {}),
    };
    if (
      !selectedTabs.rides ||
      !selectedTabs.customers ||
      !selectedTabs.drivers ||
      !selectedTabs.expenses ||
      !selectedTabs.feedback
    ) {
      res.status(400).json({
        error:
          'Select worksheet tabs for Rides, Customers, Drivers, Expenses, and Customer Feedback before syncing.',
      });
      return;
    }

    const includeFormResponses =
      Boolean(body?.includeFormResponses) && Boolean(selectedTabs.formResponses);

    try {
      const { spreadsheetTitle, tabs } = await discoverSpreadsheetTabs(spreadsheetId, accessToken);
      const tabNames = new Set(tabs.map((t) => t.title));
      const requiredSelected = [
        selectedTabs.rides,
        selectedTabs.customers,
        selectedTabs.drivers,
        selectedTabs.expenses,
        selectedTabs.feedback,
      ];
      if (includeFormResponses) requiredSelected.push(selectedTabs.formResponses);

      const missingTabs = requiredSelected.filter((name) => !tabNames.has(name));
      if (missingTabs.length > 0) {
        res.status(400).json({
          error: `Selected worksheet tab(s) do not exist in "${spreadsheetTitle}": ${missingTabs.join(
            ', '
          )}`,
        });
        return;
      }

      const params = new URLSearchParams();
      params.set('majorDimension', 'ROWS');
      params.set('valueRenderOption', 'FORMATTED_VALUE');

      const tabOrder: string[] = [
        selectedTabs.rides,
        selectedTabs.customers,
        selectedTabs.drivers,
        selectedTabs.expenses,
        selectedTabs.feedback,
      ];
      if (includeFormResponses) {
        tabOrder.push(selectedTabs.formResponses);
      }

      for (const tabName of tabOrder) {
        params.append('ranges', quoteSheetRange(tabName, 'A1:ZZ5000'));
      }

      const batchUrl = `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values:batchGet?${params.toString()}`;
      const batchResp = await fetchGoogleSheetsJson<BatchGetPayload>(batchUrl, accessToken);
      const valueRanges = batchResp.valueRanges || [];

      const valuesByTab = {
        rides: valueRanges[0]?.values || [],
        customers: valueRanges[1]?.values || [],
        drivers: valueRanges[2]?.values || [],
        expenses: valueRanges[3]?.values || [],
        feedback: valueRanges[4]?.values || [],
        formResponses: includeFormResponses ? valueRanges[5]?.values || [] : undefined,
      };

      const columnMappings: GoogleSheetsColumnMapping = {
        rides: { ...DEFAULT_COLUMN_MAPPINGS.rides, ...(body?.columnMappings?.rides || {}) },
        customers: {
          ...DEFAULT_COLUMN_MAPPINGS.customers,
          ...(body?.columnMappings?.customers || {}),
        },
        drivers: { ...DEFAULT_COLUMN_MAPPINGS.drivers, ...(body?.columnMappings?.drivers || {}) },
        expenses: { ...DEFAULT_COLUMN_MAPPINGS.expenses, ...(body?.columnMappings?.expenses || {}) },
        feedback: { ...DEFAULT_COLUMN_MAPPINGS.feedback, ...(body?.columnMappings?.feedback || {}) },
        formResponses: {
          ...DEFAULT_COLUMN_MAPPINGS.formResponses,
          ...(body?.columnMappings?.formResponses || {}),
        },
      };

      const { workbook, validation, reconciliation } = reconcileGoogleSheetsValues({
        spreadsheetId,
        spreadsheetTitle,
        columnMappings,
        includeFormResponses,
        valuesByTab,
      });

      res.json({
        workbook,
        validation,
        reconciliation,
        discoveredTabs: tabs,
      });
    } catch (err) {
      if (err instanceof SheetsHttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to sync workbook from Google Sheets.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  return app;
}

const isMainEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isMainEntry) {
  const port = Number(process.env.PORT || 3000);
  createAppServer()
    .then((app) => {
      app.listen(port, '0.0.0.0', () => {
        console.log(`GoSolid Transport BI server listening on http://0.0.0.0:${port}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start GoSolid server:', err);
      process.exit(1);
    });
}
