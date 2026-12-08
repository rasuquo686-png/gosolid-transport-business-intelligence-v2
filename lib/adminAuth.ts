import crypto from 'node:crypto';
import {
  appendSetCookie,
  formatCookie,
  getHeader,
  isHttpsRequest,
  parseCookies,
  verifySameOriginMutation,
  type ApiRequest,
  type ApiResponse,
} from './http.ts';
import { signPayload, verifySignedPayload } from './cryptoUtils.ts';
import { getAdminOwnerEmails, getFirebaseProjectId } from './serverEnv.ts';

export const ADMIN_COOKIE_NAME = 'gosolid_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { certs: Record<string, string>; expiresAtMs: number } | null = null;

async function fetchGoogleFirebaseCerts(): Promise<Record<string, string>> {
  if (cachedCerts && Date.now() < cachedCerts.expiresAtMs) {
    return cachedCerts.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!resp.ok) {
    throw new Error(`Failed to fetch Google verification certificates (HTTP ${resp.status}).`);
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const certs = (await resp.json()) as Record<string, string>;
  cachedCerts = {
    certs,
    expiresAtMs: Date.now() + Math.max(60, maxAgeSec) * 1000,
  };
  return certs;
}

interface FirebaseIdTokenPayload {
  aud: string;
  iss: string;
  sub: string;
  exp: number;
  iat: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ email: string; uid: string; name?: string }> {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    throw new Error('FIREBASE_PROJECT_ID is not configured on the server.');
  }

  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }
  const [rawHeader, rawPayload, rawSig] = parts;

  let header: { alg?: string; kid?: string };
  let payload: FirebaseIdTokenPayload;
  try {
    header = JSON.parse(Buffer.from(rawHeader, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(rawPayload, 'base64url').toString('utf8'));
  } catch {
    throw new Error('Unable to decode Firebase ID token.');
  }

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Firebase ID token signature algorithm.');
  }

  const certs = await fetchGoogleFirebaseCerts();
  let certPem = certs[header.kid];
  if (!certPem) {
    // Force refresh once in case keys rotated
    cachedCerts = null;
    const freshCerts = await fetchGoogleFirebaseCerts();
    certPem = freshCerts[header.kid];
  }
  if (!certPem) {
    throw new Error('Firebase ID token signing key could not be verified.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${rawHeader}.${rawPayload}`);
  const isValidSig = verifier.verify(certPem, Buffer.from(rawSig, 'base64url'));
  if (!isValidSig) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) {
    throw new Error('Firebase ID token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Firebase ID token issuer mismatch.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Firebase ID token missing subject.');
  }
  if (!Number.isFinite(payload.exp) || payload.exp <= nowSec) {
    throw new Error('Firebase ID token has expired. Please sign in again.');
  }
  if (!Number.isFinite(payload.iat) || payload.iat > nowSec + 300) {
    throw new Error('Firebase ID token issued-at timestamp is invalid.');
  }
  if (!payload.email || payload.email_verified !== true) {
    throw new Error('A verified Google email address is required for owner access.');
  }

  return {
    email: payload.email.toLowerCase(),
    uid: payload.sub,
    name: payload.name,
  };
}

export function isAuthorizedOwnerEmail(email: string): boolean {
  const allowlist = getAdminOwnerEmails();
  if (allowlist.length === 0) return false;
  return allowlist.includes(email.trim().toLowerCase());
}

export interface AdminSessionClaims {
  email: string;
  uid: string;
  exp: number;
}

export function setAdminSessionCookie(
  req: ApiRequest,
  res: ApiResponse,
  claims: { email: string; uid: string }
): void {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const signed = signPayload<AdminSessionClaims>({
    email: claims.email.toLowerCase(),
    uid: claims.uid,
    exp,
  });
  const secure = isHttpsRequest(req);
  appendSetCookie(
    res,
    formatCookie(ADMIN_COOKIE_NAME, signed, {
      httpOnly: true,
      secure,
      sameSite: secure ? 'None' : 'Lax',
      partitioned: secure,
      path: '/',
      maxAge: SESSION_TTL_SECONDS,
    })
  );
}

export function clearAdminSessionCookie(req: ApiRequest, res: ApiResponse): void {
  const secure = isHttpsRequest(req);
  appendSetCookie(
    res,
    formatCookie(ADMIN_COOKIE_NAME, '', {
      httpOnly: true,
      secure,
      sameSite: secure ? 'None' : 'Lax',
      partitioned: secure,
      path: '/',
      maxAge: 0,
    })
  );
}

export async function getAuthenticatedAdmin(
  req: ApiRequest
): Promise<{ email: string; uid: string } | null> {
  const allowlist = getAdminOwnerEmails();
  if (allowlist.length === 0) {
    return null;
  }

  const cookies = parseCookies(req);
  const rawCookie = cookies[ADMIN_COOKIE_NAME];
  if (rawCookie) {
    const verified = verifySignedPayload<AdminSessionClaims>(rawCookie);
    if (
      verified &&
      verified.exp > Math.floor(Date.now() / 1000) &&
      verified.email &&
      isAuthorizedOwnerEmail(verified.email)
    ) {
      return { email: verified.email.toLowerCase(), uid: verified.uid };
    }
  }

  // Also allow Bearer Firebase ID token for cross-origin preview iframes where cookies may be restricted
  const authHeader = getHeader(req, 'authorization');
  const bearerMatch = authHeader.match(/^Bearer\s+([^\s]+)$/i);
  if (bearerMatch) {
    try {
      const verified = await verifyFirebaseIdToken(bearerMatch[1]);
      if (isAuthorizedOwnerEmail(verified.email)) {
        return { email: verified.email, uid: verified.uid };
      }
    } catch {
      return null;
    }
  }

  return null;
}

export async function requireAdminAccess(
  req: ApiRequest,
  res: ApiResponse
): Promise<{ email: string; uid: string } | null> {
  const csrfCheck = verifySameOriginMutation(req);
  if (!csrfCheck.ok) {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: csrfCheck.reason || 'Forbidden request origin.' }));
    return null;
  }

  const allowlist = getAdminOwnerEmails();
  if (allowlist.length === 0) {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error:
          'ADMIN_OWNER_EMAIL is not configured on the server. Set ADMIN_OWNER_EMAIL in Vercel Environment Variables to restrict connection management to the business owner.',
      })
    );
    return null;
  }

  const admin = await getAuthenticatedAdmin(req);
  if (!admin) {
    res.statusCode = 401;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error:
          'Owner authentication required. Sign in with the authorized GoSolid business owner account to manage Google Sheets connections.',
      })
    );
    return null;
  }

  return admin;
}
