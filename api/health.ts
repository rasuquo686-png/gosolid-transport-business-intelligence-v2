import { sendJson, type ApiRequest, type ApiResponse } from '../lib/http.ts';
import { getServerEnvDiagnostics } from '../lib/serverEnv.ts';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'GET').toUpperCase() !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const diag = getServerEnvDiagnostics();
  sendJson(res, 200, {
    status: 'ok',
    service: 'GoSolid Transport BI API',
    timestamp: new Date().toISOString(),
    serviceAccountConfigured: diag.serviceAccountConfigured,
    serviceAccountSource: diag.serviceAccountSource,
    jsonConfigured: diag.jsonConfigured,
    jsonValid: diag.jsonValid,
    defaultSpreadsheetConfigured: diag.defaultSpreadsheetConfigured,
    autoLiveModeEnv: diag.autoLiveModeEnv,
  });
}
