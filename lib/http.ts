import type { IncomingMessage, ServerResponse } from 'node:http';

export interface ApiRequest extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
  cookies?: Record<string, string>;
}

export interface ApiResponse extends ServerResponse {
  status?: (code: number) => ApiResponse;
  json?: (body: unknown) => void;
  redirect?: (statusOrUrl: number | string, url?: string) => void;
}

export function getHeader(req: ApiRequest, name: string): string {
  const val = req.headers[name.toLowerCase()];
  if (Array.isArray(val)) return val[0] || '';
  return typeof val === 'string' ? val : '';
}

export function getRequestOrigin(req: ApiRequest): string {
  const configured = process.env.APP_BASE_URL?.trim().replace(/\/+$/, '');
  const rawForwardedHost = getHeader(req, 'x-forwarded-host').split(',')[0].trim();
  const host = rawForwardedHost || getHeader(req, 'host').trim();
  const protoHeader = getHeader(req, 'x-forwarded-proto');
  const proto = protoHeader ? protoHeader.split(',')[0].trim() : host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https';

  if (host) {
    return `${proto}://${host}`;
  }
  if (configured) {
    return configured;
  }
  return 'http://localhost:3000';
}

export function isHttpsRequest(req: ApiRequest): boolean {
  const proto = getHeader(req, 'x-forwarded-proto').split(',')[0].trim().toLowerCase();
  if (proto) return proto === 'https';
  const host = getHeader(req, 'host').toLowerCase();
  return !host.startsWith('localhost') && !host.startsWith('127.0.0.1');
}

export function parseCookies(req: ApiRequest): Record<string, string> {
  if (req.cookies && typeof req.cookies === 'object') {
    return req.cookies;
  }
  const header = getHeader(req, 'cookie');
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function appendSetCookie(res: ApiResponse, cookieValue: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieValue);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing.map(String), cookieValue]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieValue]);
  }
}

export function formatCookie(
  name: string,
  value: string,
  options: {
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: 'Lax' | 'Strict' | 'None';
    partitioned?: boolean;
    path?: string;
    maxAge?: number;
  } = {}
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${options.path || '/'}`);
  if (options.maxAge !== undefined) {
    parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAge))}`);
  }
  if (options.httpOnly !== false) parts.push('HttpOnly');
  if (options.secure) parts.push('Secure');
  if (options.sameSite) parts.push(`SameSite=${options.sameSite}`);
  if (options.partitioned && options.secure) parts.push('Partitioned');
  return parts.join('; ');
}

export function sendJson(res: ApiResponse, statusCode: number, data: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.end(JSON.stringify(data));
}

export function sendRedirect(res: ApiResponse, location: string, statusCode = 302): void {
  res.statusCode = statusCode;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store, private');
  res.end();
}

export function getQueryParam(req: ApiRequest, key: string): string {
  if (req.query && req.query[key] !== undefined) {
    const val = req.query[key];
    return Array.isArray(val) ? String(val[0] || '') : String(val || '');
  }
  const urlStr = req.url || '/';
  const qIdx = urlStr.indexOf('?');
  if (qIdx === -1) return '';
  const params = new URLSearchParams(urlStr.slice(qIdx + 1));
  return params.get(key) || '';
}

export async function readJsonBody<T = Record<string, unknown>>(req: ApiRequest): Promise<T> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return (req.body ? JSON.parse(req.body) : {}) as T;
    }
    return req.body as T;
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  const maxBytes = 2 * 1024 * 1024;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new Error('Request payload exceeds 2MB limit.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {} as T;
  return JSON.parse(raw) as T;
}

export function verifySameOriginMutation(req: ApiRequest): { ok: boolean; reason?: string } {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { ok: true };
  }

  const origin = getHeader(req, 'origin');
  const rawForwardedHost = getHeader(req, 'x-forwarded-host').split(',')[0].trim();
  const host = rawForwardedHost || getHeader(req, 'host').trim();
  const customHeader = getHeader(req, 'x-requested-with');

  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (host && originHost !== host) {
        return { ok: false, reason: 'Cross-origin request rejected.' };
      }
    } catch {
      return { ok: false, reason: 'Invalid Origin header.' };
    }
  } else if (!customHeader) {
    return { ok: false, reason: 'Missing Origin or X-Requested-With header.' };
  }

  return { ok: true };
}
