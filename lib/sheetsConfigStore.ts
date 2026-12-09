import fs from 'node:fs/promises';
import path from 'node:path';
import {
  getDefaultSpreadsheetId,
  getDefaultSpreadsheetInput,
  isAutoLiveModeEnabled,
} from './serverEnv.ts';
import {
  DEFAULT_COLUMN_MAPPINGS,
  DEFAULT_TAB_SELECTION,
  createDefaultSheetsConfig,
  parseSpreadsheetId,
} from '../src/services/sheetsReconciler.ts';
import type {
  GoogleSheetsSavedConfig,
  GoogleSheetsSyncResponse,
} from '../src/types/transport.ts';

export interface ServerLiveState {
  isLiveActive: boolean;
  activatedAt?: string;
  spreadsheetId?: string;
  spreadsheetTitle?: string;
  lastSyncedAt?: string;
  lastRefreshEpochMs?: number;
  cachedSync?: GoogleSheetsSyncResponse;
}

const ROOT_DIR = path.resolve(process.cwd());
const LOCAL_CONFIG_FILE = path.resolve(ROOT_DIR, '.gosolid-sheets-config.json');

let memorySheetsConfig: GoogleSheetsSavedConfig | null = null;
let memoryLiveState: ServerLiveState | null = null;

function sanitizeConfig(raw: Partial<GoogleSheetsSavedConfig>): GoogleSheetsSavedConfig {
  const fallbackInput = getDefaultSpreadsheetInput();
  const input = String(raw.spreadsheetInput || raw.spreadsheetId || fallbackInput || '').trim();
  const parsedId = parseSpreadsheetId(input) || '';

  return {
    spreadsheetInput: input,
    spreadsheetId: parsedId,
    spreadsheetTitle: String(raw.spreadsheetTitle || '').trim(),
    selectedTabs: {
      ...DEFAULT_TAB_SELECTION,
      ...(raw.selectedTabs || {}),
    },
    columnMappings: {
      rides: { ...DEFAULT_COLUMN_MAPPINGS.rides, ...(raw.columnMappings?.rides || {}) },
      customers: {
        ...DEFAULT_COLUMN_MAPPINGS.customers,
        ...(raw.columnMappings?.customers || {}),
      },
      drivers: { ...DEFAULT_COLUMN_MAPPINGS.drivers, ...(raw.columnMappings?.drivers || {}) },
      expenses: { ...DEFAULT_COLUMN_MAPPINGS.expenses, ...(raw.columnMappings?.expenses || {}) },
      feedback: { ...DEFAULT_COLUMN_MAPPINGS.feedback, ...(raw.columnMappings?.feedback || {}) },
      formResponses: {
        ...DEFAULT_COLUMN_MAPPINGS.formResponses,
        ...(raw.columnMappings?.formResponses || {}),
      },
    },
    includeFormResponses: Boolean(raw.includeFormResponses),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
  };
}

export async function getSavedSheetsConfig(): Promise<GoogleSheetsSavedConfig> {
  if (memorySheetsConfig) {
    return memorySheetsConfig;
  }

  if (!process.env.VERCEL && LOCAL_CONFIG_FILE.startsWith(ROOT_DIR + path.sep)) {
    try {
      const raw = await fs.readFile(LOCAL_CONFIG_FILE, 'utf8');
      const loaded = sanitizeConfig(JSON.parse(raw) as Partial<GoogleSheetsSavedConfig>);
      memorySheetsConfig = loaded;
      return loaded;
    } catch {
      // ignore missing local config file
    }
  }

  const defaults = createDefaultSheetsConfig();
  const envInput = getDefaultSpreadsheetInput();
  const envId = getDefaultSpreadsheetId();
  if (envId) {
    defaults.spreadsheetInput = envInput;
    defaults.spreadsheetId = envId;
  }
  return defaults;
}

export async function saveSheetsConfigServer(
  config: Partial<GoogleSheetsSavedConfig>
): Promise<GoogleSheetsSavedConfig> {
  const sanitized = sanitizeConfig({
    ...config,
    updatedAt: new Date().toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
  });

  memorySheetsConfig = sanitized;

  if (!process.env.VERCEL && LOCAL_CONFIG_FILE.startsWith(ROOT_DIR + path.sep)) {
    try {
      await fs.writeFile(LOCAL_CONFIG_FILE, JSON.stringify(sanitized, null, 2), 'utf8');
    } catch {
      // non-fatal on read-only filesystems
    }
  }

  return sanitized;
}

export function getServerLiveState(): ServerLiveState {
  if (memoryLiveState) {
    return memoryLiveState;
  }

  // If GOOGLE_SHEETS_LIVE_MODE=true and GOOGLE_SHEETS_SPREADSHEET_ID are configured in Vercel env,
  // cold serverless instances automatically enter Live Data Mode without requiring Redis or user login.
  const defaultId = getDefaultSpreadsheetId();
  if (isAutoLiveModeEnabled() && defaultId) {
    return {
      isLiveActive: true,
      spreadsheetId: defaultId,
    };
  }

  return { isLiveActive: false };
}

export function saveServerLiveState(state: ServerLiveState): void {
  memoryLiveState = state;
}
