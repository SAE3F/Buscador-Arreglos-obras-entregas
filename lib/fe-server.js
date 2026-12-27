const crypto = require('crypto');

const COOKIE_NAME = 'fe_visitas_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas
const PORTAL_SSO_VERIFY_URL = 'https://portaleducacion-3f.vercel.app/api/sso-verify';
const APP_ID = 'ficha-escuelas';
const SSO_TIMEOUT_MS = 15000; // Estándar SSO 3F: 15s

const AREAS = ['S.A.E', 'Infraestructura', 'Primera Infancia', 'Desarrollo Educativo'];
const PRIORIDADES = ['Crítica', 'Alta', 'Media', 'Baja'];
const ESTADOS = ['Abierto', 'En curso', 'Resuelto', 'Descartado'];

function getSupabaseUrl() {
  return String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
}

function getSupabaseServiceKey() {
  return String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

function getSessionSecret() {
  return String(process.env.FE_SESSION_SECRET || '').trim();
}

function isSupabaseConfigured() {
  return Boolean(getSupabaseUrl() && getSupabaseServiceKey());
}

function isSessionConfigured() {
  return Boolean(getSessionSecret().length >= 16);
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function readJsonBody(req, maxBytes = 64 * 1024) {
  if (req.body && typeof req.body === 'object') {
    return Promise.resolve(req.body);
  }
  if (typeof req.body === 'string') {
    try {
      return Promise.resolve(req.body ? JSON.parse(req.body) : {});
    } catch {
      return Promise.reject(new Error('JSON inválido.'));
    }
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload demasiado grande.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON inválido.'));
      }
    });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const header = String((req.headers && req.headers.cookie) || '');
  const out = {};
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

function base64UrlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input) {
  return Buffer.from(String(input || ''), 'base64url').toString('utf8');
}

function hmacSign(payloadB64, secret) {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

function signSessionToken(user) {
  const secret = getSessionSecret();
  if (!secret) throw new Error('FE_SESSION_SECRET no está configurado.');
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = {
    email: String(user.email || '').trim().toLowerCase(),
    nombre: String(user.nombre || '').trim().slice(0, 160),
    role: String(user.role || '').trim().slice(0, 60),
    globalRole: String(user.globalRole || '').trim().slice(0, 60),
    appId: String(user.appId || APP_ID).trim(),
    exp
  };
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const sig = hmacSign(payloadB64, secret);
  return { token: `${payloadB64}.${sig}`, payload };
}

function verifySessionToken(token) {
  const secret = getSessionSecret();
  if (!secret || !token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return null;
  const expectedSig = hmacSign(payloadB64, secret);
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(base64UrlDecode(payloadB64));
    if (!payload || !payload.email || !payload.exp || Number(payload.exp) <= Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function isSecureRequest(req) {
  const proto = String((req.headers && req.headers['x-forwarded-proto']) || '').toLowerCase();
  if (proto === 'https') return true;
  const host = String((req.headers && req.headers.host) || '').toLowerCase();
  if (host.startsWith('localhost') || host.startsWith('127.0.0.1')) return false;
  return true;
}

function setSessionCookie(req, res, token) {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`
  ];
  if (isSecureRequest(req)) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req, res) {
  const attrs = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isSecureRequest(req)) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function getSession(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  return verifySessionToken(token);
}

async function verifyPortalSsoToken(ssoToken) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SSO_TIMEOUT_MS);
  try {
    const headers = { 'Content-Type': 'application/json' };
    const verifyKey = String(process.env.PORTAL_SSO_VERIFY_KEY || '').trim();
    if (verifyKey) headers['X-Portal-Verify-Key'] = verifyKey;

    const resp = await fetch(PORTAL_SSO_VERIFY_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({ token: ssoToken, appId: APP_ID }),
      signal: ctrl.signal
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data || !data.valid || !data.user || !data.user.email) {
      const err = new Error((data && data.error) || 'Token SSO inválido o vencido.');
      err.status = resp.status === 429 ? 429 : 401;
      throw err;
    }
    return data.user;
  } catch (err) {
    if (err && err.name === 'AbortError') {
      const e = new Error('El Portal tardó demasiado en responder.');
      e.status = 504;
      throw e;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function supabaseRest(path, options = {}) {
  const baseUrl = getSupabaseUrl();
  const serviceKey = getSupabaseServiceKey();
  if (!baseUrl || !serviceKey) {
    const err = new Error('Supabase no está configurado en el servidor.');
    err.status = 503;
    throw err;
  }
  const url = `${baseUrl}/rest/v1/${path.replace(/^\/+/, '')}`;
  const headers = Object.assign(
    {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json'
    },
    options.headers || {}
  );
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const resp = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: ctrl.signal
    });
    const text = await resp.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!resp.ok) {
      const err = new Error(
        (data && (data.message || data.error || data.hint)) || `Error de Supabase (HTTP ${resp.status})`
      );
      err.status = resp.status;
      err.details = data;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function cleanStr(val, maxLen) {
  return String(val == null ? '' : val).trim().slice(0, maxLen);
}

function validateVisitaInput(raw) {
  const id = cleanStr(raw.id, 120);
  const institucion = cleanStr(raw.inst || raw.institucion, 160);
  const area = cleanStr(raw.area, 80);
  const categoria = cleanStr(raw.cat || raw.categoria, 120);
  const rawTipo = cleanStr(raw.tipo, 160);
  const otro = cleanStr(raw.otro, 150);
  const tipo = rawTipo === 'Otro' ? otro : rawTipo;
  const detalle = cleanStr(raw.det || raw.detalle, 2000);
  const prioridad = cleanStr(raw.prioridad || raw.pri, 40);
  const relevador = cleanStr(raw.relevador || raw.rel, 120);
  const contacto = cleanStr(raw.contacto || raw.con, 200);

  if (!id || !/^[a-zA-Z0-9_-]{6,120}$/.test(id)) {
    return { error: 'ID de reclamo inválido.' };
  }
  if (!institucion) return { error: 'Falta la institución.' };
  if (!AREAS.includes(area)) return { error: 'Área inválida.' };
  if (!categoria) return { error: 'Falta la categoría.' };
  if (!tipo) return { error: rawTipo === 'Otro' ? 'Especificá el tipo de reclamo.' : 'Falta el tipo de reclamo.' };
  if (!detalle) return { error: 'Falta la descripción del problema.' };
  if (!PRIORIDADES.includes(prioridad)) return { error: 'Prioridad inválida.' };
  if (!relevador) return { error: 'Falta el nombre del relevador.' };
  if (!contacto) return { error: 'Falta el contacto de la institución.' };

  return {
    data: {
      id,
      institucion,
      area,
      categoria,
      tipo,
      detalle,
      prioridad,
      relevador,
      contacto,
      estado: 'Abierto'
    }
  };
}

function rowToItem(row) {
  if (!row) return null;
  const cuando = String(row.cuando || row.created_at || '');
  return {
    id: row.id,
    cuando,
    fecha: cuando.slice(0, 10),
    inst: row.institucion,
    area: row.area,
    cat: row.categoria,
    tipo: row.tipo,
    det: row.detalle,
    pri: row.prioridad,
    rel: row.relevador,
    con: row.contacto,
    estado: row.estado || 'Abierto',
    createdBy: row.created_by || '',
    updatedBy: row.updated_by || '',
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || ''
  };
}

module.exports = {
  COOKIE_NAME,
  SESSION_TTL_MS,
  AREAS,
  PRIORIDADES,
  ESTADOS,
  isSupabaseConfigured,
  isSessionConfigured,
  sendJson,
  readJsonBody,
  signSessionToken,
  verifySessionToken,
  setSessionCookie,
  clearSessionCookie,
  getSession,
  verifyPortalSsoToken,
  supabaseRest,
  validateVisitaInput,
  rowToItem,
  cleanStr
};
