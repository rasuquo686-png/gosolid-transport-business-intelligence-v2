import {
  clearAdminSessionCookie,
  getAuthenticatedAdmin,
  isAuthorizedOwnerEmail,
  setAdminSessionCookie,
  verifyFirebaseIdToken,
} from '../../lib/adminAuth.ts';
import {
  readJsonBody,
  sendJson,
  verifySameOriginMutation,
  type ApiRequest,
  type ApiResponse,
} from '../../lib/http.ts';
import { getAdminOwnerEmails } from '../../lib/serverEnv.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  const adminConfigured = getAdminOwnerEmails().length > 0;

  if (method === 'GET') {
    const admin = await getAuthenticatedAdmin(req);
    sendJson(res, 200, {
      authenticated: Boolean(admin),
      isAdmin: Boolean(admin),
      email: admin?.email || null,
      adminConfigured,
    });
    return;
  }

  const csrf = verifySameOriginMutation(req);
  if (!csrf.ok) {
    sendJson(res, 403, { error: csrf.reason || 'Forbidden request origin.' });
    return;
  }

  if (method === 'DELETE') {
    clearAdminSessionCookie(req, res);
    sendJson(res, 200, { authenticated: false, isAdmin: false });
    return;
  }

  if (method === 'POST') {
    if (!adminConfigured) {
      sendJson(res, 503, {
        error:
          'ADMIN_OWNER_EMAIL is not configured on the server. Add ADMIN_OWNER_EMAIL in Vercel Environment Variables to enable owner authentication.',
      });
      return;
    }

    try {
      const body = await readJsonBody<{ idToken?: string }>(req);
      const idToken = typeof body?.idToken === 'string' ? body.idToken.trim() : '';
      if (!idToken) {
        sendJson(res, 400, { error: 'Firebase ID token is required.' });
        return;
      }

      const verified = await verifyFirebaseIdToken(idToken);
      if (!isAuthorizedOwnerEmail(verified.email)) {
        clearAdminSessionCookie(req, res);
        sendJson(res, 403, {
          error: `Account "${verified.email}" is not authorized as a GoSolid business owner/administrator.`,
        });
        return;
      }

      setAdminSessionCookie(req, res, { email: verified.email, uid: verified.uid });
      sendJson(res, 200, {
        authenticated: true,
        isAdmin: true,
        email: verified.email,
        adminConfigured: true,
      });
    } catch (err) {
      sendJson(res, 401, {
        error: err instanceof Error ? err.message : 'Unable to verify owner credentials.',
      });
    }
    return;
  }

  sendJson(res, 405, { error: 'Method not allowed.' });
}
