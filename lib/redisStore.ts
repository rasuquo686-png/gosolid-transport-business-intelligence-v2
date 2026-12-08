import fs from 'node:fs/promises';
import path from 'node:path';
import type { EncryptedPayload } from './cryptoUtils.ts';
import { getUpstashCredentials } from './serverEnv.ts';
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

const KEY_PREFIX = 'gosolid:bi:v1:';
const KEY_OAUTH_TOKEN = `${KEY_PREFIX}oauth_token`;
const KEY_SHEETS_CONFIG = `${KEY_PREFIX}sheets_config`;
const KEY_LIVE_STATE = `${KEY_PREFIX}live_state`;
const KEY_OAUTH_STATE_PREFIX = `${KEY_PREFIX}oauth_state:`;

const ROOT_DIR = path.resolve(process.cwd());
const LOCAL_CONFIG_FILE = path.resolve(ROOT_DIR, '.gosolid-sheets-config.json');

export interface PersistedOAuthRecord {
  encryptedRefreshToken: EncryptedPayload;
  authorizedEmail: string;
  scope: string;
  connectedAt: string;
  updatedAt: string;
  status: 'connected' | 'reauth_required';
  lastError?: string;
}

export interface PersistedLiveState {
  isLiveActive: boolean;
  activatedAt?: string;
  activatedBy?: string;
  spreadsheetId?: string;
  spreadsheetTitle?: string;
  lastSyncedAt?: string;
  lastRefreshEpochMs?: number;
  cachedSync?: GoogleSheetsSyncResponse;
}

export interface PendingOAuthState {
  codeVerifier: string;
  adminEmail: string;
  returnOrigin: string;
  createdAtMs: number;
}

// Local dev-only in-memory state for OAuth handshake/live cache when Upstash is absent locally.
const localDevMemoryState = new Map<string, { value: string; expiresAtMs?: number }>();

async function upstashCommand<T = unknown>(command: (string | number)[]): Promise<T> {
  const creds = getUpstashCredentials();
  if (!creds) {
    throw new Error(
      'Upstash Redis is not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.'
    );
  }
  const resp = await fetch(creds.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${creds.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  });
  const payload = (await resp.json().catch(() => ({}))) as {
    result?: T;
    error?: string;
  };
  if (!resp.ok || payload.error) {
    throw new Error(payload.error || `Upstash Redis request failed (HTTP ${resp.status}).`);
  }
  return payload.result as T;
}

export function isPersistentStoreAvailable(): boolean {
  return Boolean(getUpstashCredentials());
}

function assertPersistenceAllowed(): void {
  if (process.env.VERCEL && !getUpstashCredentials()) {
    throw new Error(
      'Persistent storage (Upstash Redis) is not configured in Vercel. Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in Vercel Environment Variables.'
    );
  }
}

async function kvGetJson<T>(key: string): Promise<T | null> {
  if (getUpstashCredentials()) {
    const raw = await upstashCommand<string | null>(['GET', key]);
    if (!raw || typeof raw !== 'string') return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  assertPersistenceAllowed();
  const entry = localDevMemoryState.get(key);
  if (!entry) return null;
  if (entry.expiresAtMs && Date.now() > entry.expiresAtMs) {
    localDevMemoryState.delete(key);
    return null;
  }
  try {
    return JSON.parse(entry.value) as T;
  } catch {
    return null;
  }
}

async function kvSetJson(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
  const serialized = JSON.stringify(value);
  if (getUpstashCredentials()) {
    if (ttlSeconds && ttlSeconds > 0) {
      await upstashCommand(['SET', key, serialized, 'EX', Math.floor(ttlSeconds)]);
    } else {
      await upstashCommand(['SET', key, serialized]);
    }
    return;
  }
  assertPersistenceAllowed();
  localDevMemoryState.set(key, {
    value: serialized,
    expiresAtMs: ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined,
  });
}

async function kvDelete(key: string): Promise<void> {
  if (getUpstashCredentials()) {
    await upstashCommand(['DEL', key]);
    return;
  }
  localDevMemoryState.delete(key);
}

export async function savePendingOAuthState(
  stateId: string,
  stateData: PendingOAuthState
): Promise<void> {
  await kvSetJson(`${KEY_OAUTH_STATE_PREFIX}${stateId}`, stateData, 600);
}

export async function consumePendingOAuthState(stateId: string): Promise<PendingOAuthState | null> {
  const key = `${KEY_OAUTH_STATE_PREFIX}${stateId}`;
  const found = await kvGetJson<PendingOAuthState>(key);
  if (found) {
    await kvDelete(key);
  }
  return found;
}

export async function getPersistedOAuthRecord(): Promise<PersistedOAuthRecord | null> {
  return kvGetJson<PersistedOAuthRecord>(KEY_OAUTH_TOKEN);
}

export async function savePersistedOAuthRecord(record: PersistedOAuthRecord): Promise<void> {
  // Never persist refresh tokens outside Upstash Redis in production.
  if (!getUpstashCredentials()) {
    throw new Error(
      'Upstash Redis is required to persist OAuth refresh tokens securely. Configure UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.'
    );
  }
  await kvSetJson(KEY_OAUTH_TOKEN, record);
}

export async function deletePersistedOAuthRecord(): Promise<void> {
  await kvDelete(KEY_OAUTH_TOKEN);
}

function sanitizeConfig(raw: Partial<GoogleSheetsSavedConfig>): GoogleSheetsSavedConfig {
  const input = String(raw.spreadsheetInput || raw.spreadsheetId || '').trim();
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

export async function getPersistedSheetsConfig(): Promise<GoogleSheetsSavedConfig> {
  if (getUpstashCredentials()) {
    const stored = await kvGetJson<Partial<GoogleSheetsSavedConfig>>(KEY_SHEETS_CONFIG);
    if (stored) {
      return sanitizeConfig(stored);
    }
  }
  if (!process.env.VERCEL && LOCAL_CONFIG_FILE.startsWith(ROOT_DIR + path.sep)) {
    try {
      const raw = await fs.readFile(LOCAL_CONFIG_FILE, 'utf8');
      return sanitizeConfig(JSON.parse(raw) as Partial<GoogleSheetsSavedConfig>);
    } catch {
      // ignore missing local config file
    }
  }
  return createDefaultSheetsConfig();
}

export async function savePersistedSheetsConfig(
  config: Partial<GoogleSheetsSavedConfig>
): Promise<GoogleSheetsSavedConfig> {
  const sanitized = sanitizeConfig({
    ...config,
    updatedAt: new Date().toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
  });

  if (getUpstashCredentials()) {
    await kvSetJson(KEY_SHEETS_CONFIG, sanitized);
    return sanitized;
  }

  assertPersistenceAllowed();
  if (LOCAL_CONFIG_FILE.startsWith(ROOT_DIR + path.sep)) {
    await fs.writeFile(LOCAL_CONFIG_FILE, JSON.stringify(sanitized, null, 2), 'utf8');
  }
  return sanitized;
}

export async function getPersistedLiveState(): Promise<PersistedLiveState> {
  const stored = await kvGetJson<PersistedLiveState>(KEY_LIVE_STATE);
  if (stored && typeof stored.isLiveActive === 'boolean') {
    return stored;
  }
  return { isLiveActive: false };
}

export async function savePersistedLiveState(state: PersistedLiveState): Promise<void> {
  if (!getUpstashCredentials() && state.isLiveActive) {
    throw new Error(
      'Upstash Redis is required to persist Live Data Mode state across sessions. Configure UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.'
    );
  }
  await kvSetJson(KEY_LIVE_STATE, state);
}
