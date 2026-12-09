import crypto from 'node:crypto';
import { parseSpreadsheetId } from '../src/services/sheetsReconciler.ts';

export interface ServiceAccountCredentials {
  clientEmail: string;
  privateKey: string;
  source: 'GOOGLE_SERVICE_ACCOUNT_JSON' | 'GOOGLE_SERVICE_ACCOUNT_EMAIL_AND_KEY';
}

export interface ServerEnvDiagnostics {
  isVercel: boolean;
  serviceAccountConfigured: boolean;
  serviceAccountSource:
    | 'GOOGLE_SERVICE_ACCOUNT_JSON'
    | 'GOOGLE_SERVICE_ACCOUNT_EMAIL_AND_KEY'
    | 'none';
  serviceAccountEmail: string | null;
  jsonConfigured: boolean;
  jsonValid: boolean;
  jsonError: string | null;
  defaultSpreadsheetConfigured: boolean;
  defaultSpreadsheetId: string | null;
  autoLiveModeEnv: boolean;
  missingEnvVars: string[];
}

function stripOuterQuotes(value: string): string {
  let result = value.replace(/^\uFEFF/, '').trim();
  if (
    result.length >= 2 &&
    ((result.startsWith("'") && result.endsWith("'")) ||
      (result.startsWith('"') && result.endsWith('"') && !result.startsWith('"{')))
  ) {
    result = result.slice(1, -1).trim();
  }
  return result;
}

function normalizePemLineWrapping(rawKey: string): string {
  const match = rawKey.match(
    /-----BEGIN ([A-Z0-9 ]+?)-----([\s\S]*?)-----END \1-----/
  );
  if (!match) {
    return rawKey;
  }
  const label = match[1].trim();
  const base64Body = match[2].replace(/\s+/g, '');
  if (!base64Body) {
    return rawKey;
  }
  const lines = base64Body.match(/.{1,64}/g) || [base64Body];
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----`;
}

function normalizePrivateKey(raw: string): string {
  let key = stripOuterQuotes(raw);
  key = key.replace(/\\\\n/g, '\n').replace(/\\n/g, '\n').replace(/\r\n/g, '\n').trim();
  return normalizePemLineWrapping(key);
}

function isValidPrivateKeyPem(pem: string): boolean {
  if (!pem || !pem.includes('BEGIN') || !pem.includes('PRIVATE KEY')) {
    return false;
  }
  try {
    crypto.createPrivateKey({ key: pem, format: 'pem' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Escapes raw literal newlines/carriage-returns that appear inside JSON string literals
 * when a multi-line service account JSON key is pasted through env UIs or copy-paste buffers.
 */
function escapeUnescapedControlCharsInJsonStrings(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (escaped) {
      out += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      out += ch;
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      out += ch;
      continue;
    }
    if (inString) {
      if (ch === '\n') {
        out += '\\n';
        continue;
      }
      if (ch === '\r') {
        out += '\\r';
        continue;
      }
      if (ch === '\t') {
        out += '\\t';
        continue;
      }
    }
    out += ch;
  }

  return out;
}

function unwrapJsonObject(candidate: string): Record<string, unknown> | null {
  let current: unknown = candidate;
  for (let depth = 0; depth < 3; depth += 1) {
    if (typeof current === 'string') {
      const cleaned = stripOuterQuotes(current);
      const attempts = [cleaned, escapeUnescapedControlCharsInJsonStrings(cleaned)];
      let parsedSuccessfully = false;
      for (const attempt of attempts) {
        try {
          current = JSON.parse(attempt);
          parsedSuccessfully = true;
          break;
        } catch {
          // try next attempt
        }
      }
      if (!parsedSuccessfully) {
        return null;
      }
    } else {
      break;
    }
  }

  if (current && typeof current === 'object' && !Array.isArray(current)) {
    return current as Record<string, unknown>;
  }
  return null;
}

function parseServiceAccountJson(raw: string): {
  credentials: ServiceAccountCredentials | null;
  error: string | null;
} {
  const cleaned = stripOuterQuotes(raw);
  if (!cleaned) {
    return { credentials: null, error: null };
  }

  const candidates: string[] = [cleaned];
  if (!cleaned.startsWith('{') && !cleaned.startsWith('"')) {
    try {
      const decoded = Buffer.from(cleaned.replace(/\s+/g, ''), 'base64').toString('utf8').trim();
      if (decoded) {
        candidates.push(decoded);
      }
    } catch {
      // ignore invalid base64
    }
  }

  let parsedObj: Record<string, unknown> | null = null;
  for (const candidate of candidates) {
    parsedObj = unwrapJsonObject(candidate);
    if (parsedObj) break;
  }

  if (!parsedObj) {
    return {
      credentials: null,
      error:
        'GOOGLE_SERVICE_ACCOUNT_JSON is set, but could not be parsed as valid JSON (verify the full service account JSON file was pasted without truncation).',
    };
  }

  const clientEmail =
    typeof parsedObj.client_email === 'string' ? parsedObj.client_email.trim() : '';
  const rawPrivateKey =
    typeof parsedObj.private_key === 'string' ? parsedObj.private_key : '';

  if (!clientEmail) {
    return {
      credentials: null,
      error: 'GOOGLE_SERVICE_ACCOUNT_JSON is missing a valid "client_email" field.',
    };
  }

  const privateKey = normalizePrivateKey(rawPrivateKey);
  if (!isValidPrivateKeyPem(privateKey)) {
    return {
      credentials: null,
      error:
        'GOOGLE_SERVICE_ACCOUNT_JSON is missing a valid PEM "private_key" field (RSA PKCS#8 private key).',
    };
  }

  return {
    credentials: {
      clientEmail,
      privateKey,
      source: 'GOOGLE_SERVICE_ACCOUNT_JSON',
    },
    error: null,
  };
}

export function inspectServiceAccountEnv(): {
  credentials: ServiceAccountCredentials | null;
  jsonConfigured: boolean;
  jsonValid: boolean;
  jsonError: string | null;
  emailEnvPresent: boolean;
  privateKeyEnvPresent: boolean;
} {
  const rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '';
  const jsonConfigured = Boolean(rawJson.trim());
  const jsonResult = jsonConfigured
    ? parseServiceAccountJson(rawJson)
    : { credentials: null, error: null };

  if (jsonResult.credentials) {
    return {
      credentials: jsonResult.credentials,
      jsonConfigured: true,
      jsonValid: true,
      jsonError: null,
      emailEnvPresent: Boolean((process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '').trim()),
      privateKeyEnvPresent: Boolean((process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || '').trim()),
    };
  }

  const clientEmail = (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '').trim();
  const rawPrivateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || '';
  const normalizedPrivateKey = normalizePrivateKey(rawPrivateKey);
  const splitCredsValid = Boolean(clientEmail) && isValidPrivateKeyPem(normalizedPrivateKey);

  return {
    credentials: splitCredsValid
      ? {
          clientEmail,
          privateKey: normalizedPrivateKey,
          source: 'GOOGLE_SERVICE_ACCOUNT_EMAIL_AND_KEY',
        }
      : null,
    jsonConfigured,
    jsonValid: false,
    jsonError: jsonResult.error,
    emailEnvPresent: Boolean(clientEmail),
    privateKeyEnvPresent: Boolean(rawPrivateKey.trim()),
  };
}

export function getServiceAccountCredentials(): ServiceAccountCredentials | null {
  return inspectServiceAccountEnv().credentials;
}

export function getDefaultSpreadsheetInput(): string {
  return (
    process.env.GOOGLE_SHEETS_SPREADSHEET_ID ||
    process.env.GOOGLE_SPREADSHEET_ID ||
    ''
  ).trim();
}

export function getDefaultSpreadsheetId(): string | null {
  const raw = getDefaultSpreadsheetInput();
  if (!raw) return null;
  return parseSpreadsheetId(raw) || null;
}

export function isAutoLiveModeEnabled(): boolean {
  return (process.env.GOOGLE_SHEETS_LIVE_MODE || '').trim().toLowerCase() === 'true';
}

export function getServerEnvDiagnostics(): ServerEnvDiagnostics {
  const isVercel = Boolean(process.env.VERCEL);
  const inspected = inspectServiceAccountEnv();
  const creds = inspected.credentials;
  const defaultSpreadsheetId = getDefaultSpreadsheetId();
  const autoLiveModeEnv = isAutoLiveModeEnabled();

  const missingEnvVars: string[] = [];
  if (!creds && !inspected.jsonConfigured) {
    if (inspected.emailEnvPresent && !inspected.privateKeyEnvPresent) {
      missingEnvVars.push('GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY');
    } else if (!inspected.emailEnvPresent && inspected.privateKeyEnvPresent) {
      missingEnvVars.push('GOOGLE_SERVICE_ACCOUNT_EMAIL');
    } else {
      missingEnvVars.push('GOOGLE_SERVICE_ACCOUNT_JSON');
    }
  }

  return {
    isVercel,
    serviceAccountConfigured: Boolean(creds),
    serviceAccountSource: creds ? creds.source : 'none',
    serviceAccountEmail: creds?.clientEmail || null,
    jsonConfigured: inspected.jsonConfigured,
    jsonValid: inspected.jsonValid,
    jsonError: inspected.jsonError,
    defaultSpreadsheetConfigured: Boolean(defaultSpreadsheetId),
    defaultSpreadsheetId,
    autoLiveModeEnv,
    missingEnvVars,
  };
}
