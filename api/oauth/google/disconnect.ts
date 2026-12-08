import { requireAdminAccess } from '../../../lib/adminAuth.ts';
import { disconnectGoogleOAuth } from '../../../lib/googleSheetsServer.ts';
import { sendJson, type ApiRequest, type ApiResponse } from '../../../lib/http.ts';
import { getPersistedLiveState, savePersistedLiveState } from '../../../lib/redisStore.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'GET').toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const admin = await requireAdminAccess(req, res);
  if (!admin) return;

  try {
    await disconnectGoogleOAuth();
    const liveState = await getPersistedLiveState().catch(() => ({ isLiveActive: false }));
    if (liveState.isLiveActive) {
      await savePersistedLiveState({ isLiveActive: false }).catch(() => {});
    }
    sendJson(res, 200, { disconnected: true });
  } catch (err) {
    sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Failed to disconnect Google Sheets authorization.',
    });
  }
}
