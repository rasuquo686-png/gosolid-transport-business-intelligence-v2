import { completeGoogleOAuthCallback, SheetsHttpError } from '../../../lib/googleSheetsServer.ts';
import { getQueryParam, getRequestOrigin, sendRedirect, type ApiRequest, type ApiResponse } from '../../../lib/http.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'GET').toUpperCase() !== 'GET') {
    res.statusCode = 405;
    res.end('Method not allowed.');
    return;
  }

  const fallbackOrigin = (process.env.APP_BASE_URL || '').trim().replace(/\/+$/, '') || getRequestOrigin(req);
  const oauthError = getQueryParam(req, 'error');
  const code = getQueryParam(req, 'code');
  const state = getQueryParam(req, 'state');

  if (oauthError) {
    const msg =
      oauthError === 'access_denied'
        ? 'Google Sheets authorization was cancelled.'
        : `Google OAuth returned error: ${oauthError}`;
    sendRedirect(
      res,
      `${fallbackOrigin}/?section=data&oauth=error&message=${encodeURIComponent(msg)}`
    );
    return;
  }

  if (!code || !state) {
    sendRedirect(
      res,
      `${fallbackOrigin}/?section=data&oauth=error&message=${encodeURIComponent(
        'Missing Google OAuth authorization code or state parameter.'
      )}`
    );
    return;
  }

  try {
    const { returnOrigin } = await completeGoogleOAuthCallback(req, code, state);
    let safeOrigin = fallbackOrigin;
    try {
      const parsed = new URL(returnOrigin);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        safeOrigin = parsed.origin;
      }
    } catch {
      safeOrigin = fallbackOrigin;
    }
    sendRedirect(res, `${safeOrigin}/?section=data&oauth=connected`);
  } catch (err) {
    const msg =
      err instanceof SheetsHttpError || err instanceof Error
        ? err.message
        : 'Failed to complete Google Sheets authorization.';
    sendRedirect(
      res,
      `${fallbackOrigin}/?section=data&oauth=error&message=${encodeURIComponent(msg)}`
    );
  }
}
