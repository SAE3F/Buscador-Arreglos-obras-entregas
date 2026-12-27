const {
  AREAS,
  PRIORIDADES,
  ESTADOS,
  isSupabaseConfigured,
  isSessionConfigured,
  sendJson,
  readJsonBody,
  getSession,
  supabaseRest,
  validateVisitaInput,
  rowToItem,
  cleanStr
} = require('../lib/fe-server');

const SELECT_COLS = 'id,cuando,institucion,area,categoria,tipo,detalle,prioridad,relevador,contacto,estado,created_by,updated_by,created_at,updated_at';

function getQueryParam(req, name) {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    return url.searchParams.get(name) || '';
  } catch {
    return '';
  }
}

module.exports = async function handler(req, res) {
  if (!isSessionConfigured() || !isSupabaseConfigured()) {
    return sendJson(res, 503, {
      ok: false,
      error: 'Faltan variables de entorno de sesión o Supabase en Vercel.'
    });
  }

  const session = getSession(req);
  if (!session) {
    return sendJson(res, 401, {
      ok: false,
      codigo: 'sesion',
      error: 'Falta confirmar el acceso con el Portal.'
    });
  }

  if (req.method === 'GET') {
    try {
      const params = new URLSearchParams();
      params.set('select', SELECT_COLS);
      params.set('order', 'cuando.desc');

      const limitRaw = Number(getQueryParam(req, 'limit') || 1000);
      const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 2000) : 1000;
      params.set('limit', String(limit));

      const inst = cleanStr(getQueryParam(req, 'inst'), 160);
      const area = cleanStr(getQueryParam(req, 'area'), 80);
      const estado = cleanStr(getQueryParam(req, 'estado'), 40);

      if (inst) params.set('institucion', `eq.${inst}`);
      if (area && AREAS.includes(area)) params.set('area', `eq.${area}`);
      if (estado && ESTADOS.includes(estado)) params.set('estado', `eq.${estado}`);

      const rows = await supabaseRest(`fe_reclamos_visitas?${params.toString()}`);
      const items = Array.isArray(rows) ? rows.map(rowToItem) : [];
      return sendJson(res, 200, { ok: true, items });
    } catch (err) {
      console.error('[api/visitas] GET Error:', err && err.message);
      return sendJson(res, 502, { ok: false, error: 'No se pudieron leer los reclamos desde Supabase.' });
    }
  }

  if (req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const raw = body && typeof body.reclamo === 'object' ? body.reclamo : body;
      const { data, error } = validateVisitaInput(raw || {});
      if (error) {
        return sendJson(res, 400, { ok: false, error });
      }

      const payload = Object.assign({}, data, {
        created_by: session.email,
        updated_by: session.email
      });

      let rows = await supabaseRest('fe_reclamos_visitas?on_conflict=id', {
        method: 'POST',
        headers: {
          Prefer: 'resolution=ignore-duplicates,return=representation'
        },
        body: payload
      });

      // Si el ID ya existía (reintento idempotente), devolver el registro existente
      if (!Array.isArray(rows) || rows.length === 0) {
        const existingParams = new URLSearchParams({
          select: SELECT_COLS,
          id: `eq.${payload.id}`,
          limit: '1'
        });
        rows = await supabaseRest(`fe_reclamos_visitas?${existingParams.toString()}`);
      }

      const visita = Array.isArray(rows) && rows[0] ? rowToItem(rows[0]) : null;
      if (!visita) {
        return sendJson(res, 502, { ok: false, error: 'Supabase no devolvió el reclamo guardado.' });
      }
      return sendJson(res, 201, { ok: true, visita });
    } catch (err) {
      console.error('[api/visitas] POST Error:', err && err.message);
      return sendJson(res, 502, { ok: false, error: (err && err.message) || 'No se pudo guardar el reclamo.' });
    }
  }

  if (req.method === 'PATCH') {
    try {
      const body = await readJsonBody(req);
      const id = cleanStr(body && body.id, 120);
      if (!id || !/^[a-zA-Z0-9_-]{6,120}$/.test(id)) {
        return sendJson(res, 400, { ok: false, error: 'ID de reclamo inválido.' });
      }

      const patch = { updated_by: session.email };
      if (body.estado !== undefined) {
        const estado = cleanStr(body.estado, 40);
        if (!ESTADOS.includes(estado)) {
          return sendJson(res, 400, { ok: false, error: 'Estado inválido.' });
        }
        patch.estado = estado;
      }
      if (body.prioridad !== undefined) {
        const prioridad = cleanStr(body.prioridad, 40);
        if (!PRIORIDADES.includes(prioridad)) {
          return sendJson(res, 400, { ok: false, error: 'Prioridad inválida.' });
        }
        patch.prioridad = prioridad;
      }
      if (body.area !== undefined) {
        const area = cleanStr(body.area, 80);
        if (!AREAS.includes(area)) {
          return sendJson(res, 400, { ok: false, error: 'Área inválida.' });
        }
        patch.area = area;
      }
      if (body.detalle !== undefined) {
        const detalle = cleanStr(body.detalle, 2000);
        if (!detalle) {
          return sendJson(res, 400, { ok: false, error: 'La descripción no puede estar vacía.' });
        }
        patch.detalle = detalle;
      }

      if (Object.keys(patch).length === 1) {
        return sendJson(res, 400, { ok: false, error: 'No hay cambios válidos para aplicar.' });
      }

      const params = new URLSearchParams({
        id: `eq.${id}`,
        select: SELECT_COLS
      });
      const rows = await supabaseRest(`fe_reclamos_visitas?${params.toString()}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: patch
      });

      if (!Array.isArray(rows) || rows.length === 0) {
        return sendJson(res, 404, { ok: false, error: 'Reclamo no encontrado.' });
      }
      return sendJson(res, 200, { ok: true, visita: rowToItem(rows[0]) });
    } catch (err) {
      console.error('[api/visitas] PATCH Error:', err && err.message);
      return sendJson(res, 502, { ok: false, error: (err && err.message) || 'No se pudo actualizar el reclamo.' });
    }
  }

  return sendJson(res, 405, { ok: false, error: 'Método no permitido.' });
};
