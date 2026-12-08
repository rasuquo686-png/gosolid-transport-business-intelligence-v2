import fs from 'node:fs';
import path from 'node:path';

let cachedFirebaseProjectId: string | null = null;

export function getFirebaseProjectId(): string {
  const envId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (envId) return envId;

  if (cachedFirebaseProjectId !== null) {
    return cachedFirebaseProjectId;
  }

  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    cachedFirebaseProjectId = typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
  } catch {
    cachedFirebaseProjectId = '';
  }
  return cachedFirebaseProjectId;
}

export interface ServerEnvDiagnostics {
  isVercel: boolean;
  upstashConfigured: boolean;
  googleOAuthConfigured: boolean;
  encryptionKeyConfigured: boolean;
  adminConfigured: boolean;
  sessionSecretConfigured: boolean;
  appBaseUrlConfigured: boolean;
  firebaseProjectIdConfigured: boolean;
  missingEnvVars: string[];
}

export function getUpstashCredentials(): { url: string; token: string } | null {
  const url = (
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const token = (
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    ''
  ).trim();

  if (!url || !token || !url.startsWith('https://')) {
    return null;
  }
  return { url, token };
}

export function getGoogleOAuthCredentials(): {
  clientId: string;
  clientSecret: string;
} | null {
  const clientId = (process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function getAdminOwnerEmails(): string[] {
  const raw = (process.env.ADMIN_OWNER_EMAIL || '').trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function getServerEnvDiagnostics(): ServerEnvDiagnostics {
  const isVercel = Boolean(process.env.VERCEL);
  const upstashConfigured = Boolean(getUpstashCredentials());
  const googleOAuthConfigured = Boolean(getGoogleOAuthCredentials());
  const encryptionKeyConfigured = Boolean((process.env.OAUTH_TOKEN_ENCRYPTION_KEY || '').trim());
  const adminConfigured = getAdminOwnerEmails().length > 0;
  const sessionSecretConfigured = Boolean((process.env.ADMIN_SESSION_SECRET || '').trim());
  const appBaseUrlConfigured = Boolean((process.env.APP_BASE_URL || '').trim());
  const firebaseProjectIdConfigured = Boolean(getFirebaseProjectId());

  const missingEnvVars: string[] = [];
  if (!upstashConfigured) {
    missingEnvVars.push('UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN');
  }
  if (!googleOAuthConfigured) {
    missingEnvVars.push('GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET');
  }
  if (!encryptionKeyConfigured) {
    missingEnvVars.push('OAUTH_TOKEN_ENCRYPTION_KEY');
  }
  if (!adminConfigured) {
    missingEnvVars.push('ADMIN_OWNER_EMAIL');
  }
  if (!sessionSecretConfigured) {
    missingEnvVars.push('ADMIN_SESSION_SECRET');
  }
  if (isVercel && !appBaseUrlConfigured) {
    missingEnvVars.push('APP_BASE_URL');
  }

  return {
    isVercel,
    upstashConfigured,
    googleOAuthConfigured,
    encryptionKeyConfigured,
    adminConfigured,
    sessionSecretConfigured,
    appBaseUrlConfigured,
    firebaseProjectIdConfigured,
    missingEnvVars,
  };
}
