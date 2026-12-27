const {
  isSessionConfigured,
  sendJson,
  readJsonBody,
  signSessionToken,
  setSessionCookie,
  clearSessionCookie,
  getSession,
  verifyPortalSsoToken
} = require('../lib/fe-server');

module.exports = async function handler(req, res) {
  if (!isSessionConfigured()) {
    return sendJson(res, 503, { ok: false, error: 'FE_SESSION_SECRET no está configurado en Vercel.' });
  }

  if (req.method === 'GET') {
    const session = getSession(req);
    if (!session) {
      return sendJson(res, 200, { ok: true, authenticated: false });
    }
    return sendJson(res, 200, {
      ok: true,
      authenticated: true,
      email: session.email,
      nombre: session.nombre,
      role: session.role,
      vence: session.exp
    });
  }

  if (req.method === 'DELETE') {
    clearSessionCookie(req, res);
    return sendJson(res, 200, { ok: true, authenticated: false });
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Método no permitido.' });
  }

  try {
    const body = await readJsonBody(req);
    const ssoToken = String(body.ticket || body.token || body.sso_token || '').trim();
    if (!ssoToken) {
      return sendJson(res, 400, { ok: false, error: 'Falta el ticket SSO del Portal.' });
    }

    const user = await verifyPortalSsoToken(ssoToken);
    const { token, payload } = signSessionToken(user);
    setSessionCookie(req, res, token);

    return sendJson(res, 200, {
      ok: true,
      authenticated: true,
      email: payload.email,
      nombre: payload.nombre,
      role: payload.role,
      vence: payload.exp
    });
  } catch (err) {
    const status = err && err.status ? err.status : 500;
    console.error('[api/visitas-session] Error:', err && err.message);
    return sendJson(res, status, {
      ok: false,
      codigo: status === 401 ? 'sesion' : undefined,
      error: (err && err.message) || 'No se pudo confirmar el acceso con el Portal.'
    });
  }
};
