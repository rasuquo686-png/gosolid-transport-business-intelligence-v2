import { requireAdminAccess } from '../../../lib/adminAuth.ts';
import { createGoogleOAuthStartUrl, SheetsHttpError } from '../../../lib/googleSheetsServer.ts';
import { sendJson, type ApiRequest, type ApiResponse } from '../../../lib/http.ts';
import { getServerEnvDiagnostics } from '../../../lib/serverEnv.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'GET').toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const admin = await requireAdminAccess(req, res);
  if (!admin) return;

  const diag = getServerEnvDiagnostics();
  if (!diag.upstashConfigured) {
    sendJson(res, 503, {
      error:
        'Upstash Redis persistence is not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN before authorizing Google Sheets so the refresh token can be stored persistently.',
      missingEnvVars: diag.missingEnvVars,
    });
    return;
  }
  if (!diag.googleOAuthConfigured || !diag.encryptionKeyConfigured) {
    sendJson(res, 503, {
      error:
        'Server-side Google OAuth or encryption environment variables are missing. Set GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, and OAUTH_TOKEN_ENCRYPTION_KEY.',
      missingEnvVars: diag.missingEnvVars,
    });
    return;
  }

  try {
    const authUrl = await createGoogleOAuthStartUrl(req, admin.email);
    sendJson(res, 200, { authUrl });
  } catch (err) {
    if (err instanceof SheetsHttpError) {
      sendJson(res, err.status, { error: err.message });
      return;
    }
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Failed to initiate Google OAuth authorization.',
    });
  }
}
