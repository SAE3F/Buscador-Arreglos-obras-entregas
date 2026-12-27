// Ficha Escuelas · Reclamos de visitas (v0.11.0): formulario, apartado de la ficha y vista "Reclamos".
// Se guardan en Supabase (public.fe_reclamos_visitas) vía /api/visitas con cookie HttpOnly de 12 h emitida por /api/visitas-session
// al verificar el ticket del Portal (FE_TICKET / sso_token). Los reclamos y las claves no se guardan en localStorage.
(function () {
  var $ = U.$, $$ = U.$$, esc = U.esc, n = U.n;
  var CLAVE_VUELTA = 'fe-visitas-vuelta';
  var PORTAL = 'https://portaleducacion-3f.vercel.app/?returnTo=ficha-escuelas';
  var POR_AREA = 5, POR_TANDA = 50, VIGENCIA_MS = 3 * 60000;
  var SESSION_URL = '/api/visitas-session', VISITAS_URL = '/api/visitas';

  // Las mismas opciones están en lib/fe-server.js (AREAS, PRIORIDADES, ESTADOS).
  var AREAS = [['S.A.E', '🍽️'], ['Infraestructura', '🏗️'], ['Primera Infancia', '👶'], ['Desarrollo Educativo', '🏛️']];
  var PRIORIDADES = ['Crítica', 'Alta', 'Media', 'Baja'];
  var ESTADOS = ['Abierto', 'En curso', 'Resuelto', 'Descartado'];
  var CATEGORIAS = {
    'Mantenimiento': ['Refrigeración', 'Gas', 'Plomería', 'Atmosférico', 'Electricidad', 'Mantenimiento edilicio'],
    'Ambiente': ['Poda', 'Corte de pasto', 'Basura', 'Escombros / materiales de obra'],
    'Seguridad': ['Patrullaje', 'Denuncia', 'Corte de calle', 'Uso espacio público'],
    'Salud': ['Derivación de turnos'],
    'S.A.E': ['Reclamos de alimentos', 'Pedido utensilios', 'Cambio de cupos', 'Avisos'],
    'Servicios Urbanos': ['Luminaria'],
    'Cultura': ['Orquesta'],
    'Equipamiento': ['Heladera', 'Cocina', 'Freezer', 'Termotanque', 'Pava', 'Anafe', 'Multiprocesadora', 'Banderas', 'Ventiladores', 'Calefactores', 'Sillas', 'Bancos'],
    'Infraestructura': ['Modificaciones edilicias'],
    'Desarrollo Territorial': ['Cartelería', 'Señalización'],
    'Desarrollo Educativo': ['Actos escolares (sonido / escenario / sillas)', 'Micros', 'CEDEM', 'Espacios municipales (EMAC, Paramount)', 'Grupo de baile, artístico o bandas musicales (EMMU)']
  };

  var Visitas = { OPCIONES: { areas: AREAS, prioridades: PRIORIDADES, estados: ESTADOS, categorias: CATEGORIAS } };
  var lista = null, leida = 0, pidiendo = null, conectando = null, errorAcceso = '', sesionActiva = null;
  var S = null, abrirForm = null;                       // estado de app.js · formulario a abrir al volver del Portal
  var F = filtrosNuevos(), verMas = POR_TANDA, verEscuelas = 'con', areasAbiertas = new Set(), borradores = {};
  function filtrosNuevos() { return { q: '', area: '', cat: '', pri: '', inst: '', desde: '', hasta: '' }; }

  // ───────────────────────── acceso
  function usuario() { return window.PORTAL_3F_USER || {}; }
  function mail() { return String(usuario().email || '').toLowerCase(); }
  function sesion() {
    if (sesionActiva && sesionActiva.vence > Date.now() + 60000 && (!mail() || sesionActiva.email === mail())) return sesionActiva;
    return null;
  }
  function guardarSesionMemoria(j) {
    if (j && j.authenticated && j.email && j.vence) {
      sesionActiva = { email: String(j.email).toLowerCase(), nombre: j.nombre || '', role: j.role || '', vence: j.vence };
    } else {
      sesionActiva = null;
    }
  }
  function olvidarSesion() { sesionActiva = null; lista = null; }
  function irAlPortal(vuelta) {
    try { localStorage.setItem(CLAVE_VUELTA, JSON.stringify(Object.assign({ t: Date.now() }, vuelta))); } catch (e) {}
    location.href = PORTAL;
  }
  function llamarApi(url, opciones) {
    var ctrl = window.AbortController ? new AbortController() : null, tope = setTimeout(function () { if (ctrl) ctrl.abort(); }, 20000);
    var opts = Object.assign({ credentials: 'same-origin', signal: ctrl && ctrl.signal }, opciones || {});
    if (opts.body && typeof opts.body !== 'string') {
      opts.body = JSON.stringify(opts.body);
      opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    }
    return fetch(url, opts)
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (r.ok && j && j.ok) return j;
          var e = new Error((j && j.error) || ('HTTP ' + r.status));
          e.status = r.status;
          e.codigo = (j && j.codigo) || (r.status === 401 ? 'sesion' : undefined);
          if (e.codigo === 'sesion') olvidarSesion();
          throw e;
        });
      })
      .catch(function (e) {
        if (e && e.status) throw e;
        throw new Error(navigator.onLine === false ? 'No hay internet' : 'No se pudo conectar con el servidor');
      })
      .finally(function () { clearTimeout(tope); });
  }
  /** Se llama una vez al abrir la página (app.js): intercambia FE_TICKET por cookie HttpOnly o verifica si ya hay cookie vigente */
  Visitas.iniciar = function (estado) {
    S = estado;
    var v = null; try { v = JSON.parse(localStorage.getItem(CLAVE_VUELTA) || 'null'); } catch (e) {}
    var ticket = window.FE_TICKET; window.FE_TICKET = null;
    if (ticket) {
      try { localStorage.removeItem(CLAVE_VUELTA); } catch (e) {}
      if (v && Date.now() - v.t < 10 * 60000) {
        if (v.vista) S.vista = v.vista;
        if (v.inst) S.inst = v.inst;
        if (v.form) abrirForm = { inst: v.inst || '' };
      }
      conectando = llamarApi(SESSION_URL, { method: 'POST', body: { ticket: ticket } }).then(function (j) {
        guardarSesionMemoria(j);
        errorAcceso = '';
      }).catch(function (e) {
        errorAcceso = e.message;
        abrirForm = null;
      }).then(function () {
        conectando = null; repintar();
        if (abrirForm) { var f = abrirForm; abrirForm = null; alTenerDatos(function () { Visitas.formulario(f.inst); }); }
      });
      return;
    }
    conectando = llamarApi(SESSION_URL, { method: 'GET' }).then(function (j) {
      guardarSesionMemoria(j);
      errorAcceso = '';
    }).catch(function () {
      olvidarSesion();
    }).then(function () {
      conectando = null; repintar();
    });
  };
  function alTenerDatos(f) { if (Datos.listo) return f(); var hecho = false; Datos.alCambiar(function () { if (!hecho) { hecho = true; f(); } }); }
  function repintar() {
    if (!S || !Datos.listo) return;
    if (S.vista === 'visitas') Visitas.pintarVista();
    else if (S.vista === 'buscador' && S.inst && Datos.inst.get(S.inst)) Visitas.pintarFicha(Datos.inst.get(S.inst));
  }

  // ───────────────────────── datos
  function leer(forzar) {
    if (!forzar && lista && Date.now() - leida < VIGENCIA_MS) return Promise.resolve(lista);
    if (pidiendo) return pidiendo;
    if (!sesion()) { var e = new Error('Falta confirmar el acceso'); e.codigo = 'sesion'; return Promise.reject(e); }
    pidiendo = llamarApi(VISITAS_URL, { method: 'GET' }).then(function (j) {
      lista = (j.items || []).map(item); leida = Date.now(); return lista;
    }).finally(function () { pidiendo = null; });
    return pidiendo;
  }
  function item(x) {
    if (Array.isArray(x)) {
      return { id: x[0], cuando: x[1], fecha: String(x[1] || '').slice(0, 10), inst: x[2], area: x[3], cat: x[4], tipo: x[5], det: x[6], pri: x[7], rel: x[8], con: x[9], estado: x[10] || 'Abierto' };
    }
    var cuando = String(x.cuando || '');
    return {
      id: x.id, cuando: cuando, fecha: x.fecha || cuando.slice(0, 10),
      inst: x.inst, area: x.area, cat: x.cat, tipo: x.tipo, det: x.det,
      pri: x.pri, rel: x.rel, con: x.con, estado: x.estado || 'Abierto'
    };
  }
  Visitas.refrescar = function () { leida = 0; };
  Visitas.actualizarEstado = function (id, estado) {
    return llamarApi(VISITAS_URL, { method: 'PATCH', body: { id: id, estado: estado } }).then(function (j) {
      var r = item(j.visita);
      if (lista) lista = lista.map(function (x) { return x.id === r.id ? r : x; });
      repintar();
      return r;
    });
  };

  // ───────────────────────── piezas
  function iconoArea(a) { var x = AREAS.filter(function (y) { return y[0] === a; })[0]; return x ? x[1] : '📌'; }
  function clasePri(p) { p = U.norm(p); return /^(critica|alta|media|baja)$/.test(p) ? p : 'baja'; }
  function plural(k, uno) { return n(k) + ' ' + uno + (k === 1 ? '' : 's'); }
  function botonCargar(inst) { return '<button type="button" class="btn btn-primary btn-sm" data-visita-nueva="' + esc(inst) + '">➕ Cargar reclamo</button>'; }
  function html(r, conInst) {
    return '<div class="reclamo visita pri-' + clasePri(r.pri) + '" data-rec="vis|' + esc(r.id) + '"><div class="rec-cab"><span class="estado-pill">' + esc(r.pri) + '</span>' +
      (r.estado && r.estado !== 'Abierto' ? '<span class="estado-pill">' + esc(r.estado) + '</span>' : '') +
      '<b class="num">' + U.fecha(r.fecha) + '</b>' + (conInst ? '<a href="#" class="vis-inst" data-inst="' + esc(r.inst) + '">' + esc(r.inst) + '</a>' : '') +
      '<span>' + esc(r.cat) + ' › ' + esc(r.tipo) + '</span></div>' +
      '<div class="rec-det">' + esc(r.det) + '</div>' +
      '<div class="rec-res chico muted">Relevó: ' + esc(r.rel) + ' · Contacto: ' + esc(r.con) + '</div></div>';
  }
  function porArea(items, conInst, tope, todas) {       // todas: lista completa, para que el número del área no dependa de la tanda
    var conocidas = AREAS.map(function (a) { return a[0]; });
    var grupos = conocidas.concat(items.map(function (r) { return r.area; }).filter(function (a, i, t) { return conocidas.indexOf(a) < 0 && t.indexOf(a) === i; }));
    return grupos.map(function (a) {
      var de = items.filter(function (r) { return r.area === a; }); if (!de.length) return '';
      var todos = !tope || areasAbiertas.has(a) || de.length <= tope;
      return '<section class="vis-area"><h3>' + iconoArea(a) + ' ' + esc(a || 'Sin área') + ' <span class="cuenta">' + n((todas || items).filter(function (r) { return r.area === a; }).length) + '</span></h3><div class="lista-reclamos">' +
        (todos ? de : de.slice(0, tope)).map(function (r) { return html(r, conInst); }).join('') + '</div>' +
        (todos ? '' : '<button type="button" class="btn btn-secondary btn-sm vis-todos" data-area-toda="' + esc(a) + '">Ver los ' + n(de.length) + '</button>') + '</section>';
    }).join('');
  }
  /** Lo que se muestra cuando todavía no se pueden leer: conectando, sin acceso o error */
  function pendiente(err, vuelta) {
    if (conectando) return '<div class="vacio"><span class="grande">⏳</span>Confirmando el acceso con el Portal…</div>';
    if (err.codigo === 'sesion') return '<div class="vacio vis-acceso"><span class="grande">🔐</span><p>Para ver y cargar reclamos hay que confirmar tu acceso con el Portal. Dura 12 horas y volvés a esta misma pantalla.</p>' +
      (errorAcceso ? '<p class="vis-error">' + esc(errorAcceso) + '. Probá de nuevo.</p>' : '') +
      '<button type="button" class="btn btn-primary" data-visita-acceso="' + esc(JSON.stringify(vuelta)) + '">Confirmar acceso</button></div>';
    return '<div class="aviso naranja">No se pudieron leer los reclamos de visitas (' + esc(err.message) + '). <button type="button" class="btn btn-secondary btn-sm" data-visita-reintentar>Reintentar</button></div>';
  }

  // ───────────────────────── apartado de la ficha
  Visitas.htmlFicha = function (i) {
    return '<article class="card" id="fVisitas"><div class="card-header"><div><h2>📝 Reclamos de visitas</h2><p class="card-subtitle" id="fVisSub">Cargando…</p></div>' +
      '<div class="fila no-print">' + botonCargar(i.id) + '</div></div><div class="card-body"><div id="fVisLista"><div class="esqueleto" style="height:60px"></div></div></div></article>';
  };
  Visitas.pintarFicha = function (i) {
    if (!$('#fVisLista')) return;
    if (Visitas.fichaDe !== i.id) { Visitas.fichaDe = i.id; areasAbiertas.clear(); }
    function poner(sub, cuerpo) { if (S.inst !== i.id || !$('#fVisLista')) return; $('#fVisSub').textContent = sub; $('#fVisLista').innerHTML = cuerpo; }
    if (conectando) return poner('Confirmando acceso…', pendiente({}));
    leer().then(function (t) {
      var de = t.filter(function (r) { return r.inst === i.id; });
      poner(de.length ? plural(de.length, 'reclamo') + ' · último: ' + U.fechaLarga(de[0].fecha) : 'Esta institución no tiene reclamos de visitas',
        de.length ? porArea(de, false, POR_AREA) : '<div class="vacio"><span class="grande">📝</span>Todavía no se cargó ningún reclamo</div>');
    }).catch(function (e) { poner(e.codigo === 'sesion' ? 'Falta confirmar el acceso' : 'No disponible', pendiente(e, { vista: 'buscador', inst: i.id })); });
  };

  // ───────────────────────── vista Reclamos
  function escuelas() { return Array.from(Datos.inst.values()).filter(function (i) { return i.enBase || i.E + i.O + i.A; }); }
  function filtrar(sinArea) {
    var q = U.norm(F.q), inst = U.norm(F.inst);
    return lista.filter(function (r) {
      return (sinArea || !F.area || r.area === F.area) && (!F.cat || r.cat === F.cat) && (!F.pri || r.pri === F.pri) && (!inst || U.norm(r.inst).indexOf(inst) >= 0) &&
        (!F.desde || r.fecha >= F.desde) && (!F.hasta || r.fecha <= F.hasta) &&
        (!q || U.norm([r.inst, r.area, r.cat, r.tipo, r.det, r.rel, r.con, r.estado].join(' ')).indexOf(q) >= 0);
    });
  }
  function opciones(arr, todos, actual) {
    return '<option value="">' + todos + '</option>' + arr.map(function (x) { return '<option' + (x === actual ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('');
  }
  Visitas.pintarVista = function () {
    var c = $('#visitas'); if (!c) return;
    if (conectando) { c.innerHTML = '<article class="card"><div class="card-body">' + pendiente({}) + '</div></article>'; return; }
    if (!lista) c.innerHTML = '<article class="card"><div class="card-body"><div class="esqueleto" style="height:120px"></div></div></article>';
    leer().then(function () {
      if (S.vista !== 'visitas') return;
      if (!$('#vResultados')) armarVista(c);
      pintarResultados();
    }).catch(function (e) {
      if (S.vista === 'visitas') c.innerHTML = '<article class="card"><div class="card-header"><h2>📝 Reclamos de <span class="highlight">visitas</span></h2></div><div class="card-body">' + pendiente(e, { vista: 'visitas' }) + '</div></article>';
    });
  };
  function armarVista(c) {
    c.innerHTML = '<div class="kpis vis-kpis" id="vKpis"></div>' +
      '<article class="card"><div class="card-header"><div><h2>📝 Reclamos de <span class="highlight">visitas</span></h2><p class="card-subtitle" id="vSub"></p></div><div class="fila">' + botonCargar('') +
      '<button type="button" class="btn btn-secondary btn-sm" id="vActualizar">🔄 Actualizar</button><button type="button" class="btn btn-secondary btn-sm solo-pc" id="vExcelVis">⬇️ Excel</button></div></div><div class="card-body">' +
      '<div class="filtros"><div class="campo ancho"><label for="vQ">Buscar</label><input type="search" id="vQ" data-f="q" placeholder="ej. termotanque, poda, EP 12" value="' + esc(F.q) + '"></div></div>' +
      '<details class="mas-filtros vis-filtros"' + (window.matchMedia && matchMedia('(max-width: 640px)').matches ? '' : ' open') + '><summary>⚙️ Filtros</summary><div class="filtros" style="margin-top:.6rem">' +
      '<div class="campo"><label for="vCat">Categoría</label><select id="vCat" data-f="cat">' + opciones(Object.keys(CATEGORIAS), 'Todas', F.cat) + '</select></div>' +
      '<div class="campo"><label for="vPri">Prioridad</label><select id="vPri" data-f="pri">' + opciones(PRIORIDADES, 'Todas', F.pri) + '</select></div>' +
      '<div class="campo"><label for="vInst">Institución</label><input type="search" id="vInst" data-f="inst" list="dlInst" placeholder="EP 12, JI 921…" value="' + esc(F.inst) + '"></div>' +
      '<div class="campo"><label for="vDesdeV">Desde</label><input type="date" id="vDesdeV" data-f="desde" value="' + esc(F.desde) + '"></div>' +
      '<div class="campo"><label for="vHastaV">Hasta</label><input type="date" id="vHastaV" data-f="hasta" value="' + esc(F.hasta) + '"></div>' +
      '<button type="button" class="btn btn-secondary btn-sm" id="vLimpiar">✖ Limpiar filtros</button></div></details><div id="vResultados"></div></div></article>' +
      '<article class="card"><div class="card-header"><div><h2>🏫 Escuelas</h2><p class="card-subtitle">Según si tienen reclamos de visitas cargados (sin contar los filtros)</p></div>' +
      '<div class="pestanas chicas" id="vEscTabs" role="tablist"></div></div><div class="card-body"><div class="chips" id="vEscuelas"></div></div></article>';
    $$('[data-f]', c).forEach(function (el) {
      el.addEventListener(el.type === 'search' ? 'input' : 'change', U.debounce(function () { F[el.dataset.f] = el.value.trim(); verMas = POR_TANDA; if (lista) pintarResultados(); }, 150));
    });
    $('#vLimpiar').onclick = function () { F = filtrosNuevos(); verMas = POR_TANDA; $$('[data-f]', c).forEach(function (el) { el.value = ''; }); pintarResultados(); };
    $('#vActualizar').onclick = function () {
      var b = this; b.disabled = true;
      leer(true).then(function () { pintarResultados(); U.toast('✅ Reclamos actualizados'); }).catch(function (e) { if (e.codigo === 'sesion') Visitas.pintarVista(); else U.toast('⚠️ ' + e.message); }).then(function () { b.disabled = false; });
    };
    $('#vExcelVis').onclick = function () {
      var rs = filtrar();
      exportarExcel('Ficha Escuelas - reclamos de visitas', [{ nombre: 'Reclamos', titulo: 'Reclamos de visitas', subtitulo: plural(rs.length, 'reclamo') + ' · descargado el ' + new Date().toLocaleDateString('es-AR'),
        columnas: [{ t: 'Fecha', ancho: 16 }, { t: 'Institución', ancho: 16 }, { t: 'Área', ancho: 20 }, { t: 'Categoría', ancho: 20 }, { t: 'Tipo', ancho: 28 }, { t: 'Descripción', ancho: 60 }, { t: 'Prioridad', ancho: 11 }, { t: 'Estado', ancho: 12 }, { t: 'Relevador', ancho: 22 }, { t: 'Contacto', ancho: 24 }],
        filas: rs.map(function (r) { return [U.fechaLarga(r.fecha) + r.cuando.slice(10), r.inst, r.area, r.cat, r.tipo, r.det, r.pri, r.estado || 'Abierto', r.rel, r.con]; }) }]);
    };
  }
  function pintarResultados() {
    if (!$('#vResultados')) return;
    var base = filtrar(true), rs = filtrar(), ver = rs.slice(0, verMas);
    $('#vKpis').innerHTML = [['', 'Todas las áreas', '📝', base.length]].concat(AREAS.map(function (a) { return [a[0], a[0], a[1], base.filter(function (r) { return r.area === a[0]; }).length]; })).map(function (k) {
      return '<button type="button" class="kpi click" data-area="' + esc(k[0]) + '" aria-pressed="' + (F.area === k[0]) + '"><span class="et">' + k[2] + ' ' + esc(k[1]) + '</span><span class="val">' + n(k[3]) + '</span></button>';
    }).join('');
    $('#vSub').textContent = rs.length === lista.length ? plural(rs.length, 'reclamo') : n(rs.length) + ' de ' + plural(lista.length, 'reclamo');
    $('#vResultados').innerHTML = (rs.length ? porArea(ver, true, 0, rs) : '<div class="vacio"><span class="grande">📝</span>' + (lista.length ? 'Ningún reclamo coincide con los filtros' : 'Todavía no se cargó ningún reclamo') + '</div>') +
      (rs.length > ver.length ? '<button type="button" class="btn btn-secondary vis-todos" data-visita-mas>Ver más (quedan ' + n(rs.length - ver.length) + ')</button>' : '');
    var cu = U.contar(lista, function (r) { return r.inst; }), todas = escuelas().map(function (i) { return i.id; });
    var con = Array.from(cu.keys()), sin = todas.filter(function (id) { return !cu.has(id); });
    $('#vEscTabs').innerHTML = [['con', 'Con reclamos', con.length], ['sin', 'Sin reclamos', sin.length]].map(function (t) {
      return '<button role="tab" data-esc="' + t[0] + '" aria-selected="' + (verEscuelas === t[0]) + '">' + t[1] + ' <span class="cuenta">' + n(t[2]) + '</span></button>'; }).join('');
    var l = (verEscuelas === 'con' ? con.sort(function (a, b) { return cu.get(b) - cu.get(a) || U.ordenTexto(a, b); }) : sin.sort(U.ordenTexto));
    $('#vEscuelas').innerHTML = l.length ? l.map(function (id) { return '<button type="button" class="chip" data-inst="' + esc(id) + '">' + esc(id) + (cu.has(id) ? ' <span class="n">' + n(cu.get(id)) + '</span>' : '') + '</button>'; }).join('') : '<span class="muted">Ninguna</span>';
  }

  // ───────────────────────── formulario
  function nuevoId() { return 'v' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6); }
  function radios(nombre, lista, actual) {
    return '<div class="vis-radios">' + lista.map(function (x) { return '<label><input type="radio" name="' + nombre + '" value="' + esc(x) + '"' + (x === actual ? ' checked' : '') + '><span>' + esc(x) + '</span></label>'; }).join('') + '</div>';
  }
  /** inst vacío = se elige la institución en el formulario (vista Reclamos) */
  Visitas.formulario = function (inst) {
    if (conectando) { U.toast('⏳ Confirmando el acceso…'); return; }
    if (!sesion()) { irAlPortal({ vista: S.vista, inst: inst || '', form: true }); return; }
    var m = $('#visitaNueva'), antes = document.activeElement, k = inst || '_', b = borradores[k] || {}, enviando = false;
    var nombre = String(usuario().nombre || '').split(' · Vista:')[0];
    if (!b.id) b.id = nuevoId();
    m.innerHTML = '<form class="modal card" novalidate><div class="card-header"><div><h2 id="visNuevaTit">📝 Cargar reclamo' + (inst ? ' · ' + esc(inst) : '') + '</h2><p class="card-subtitle">' +
      esc(inst ? (Datos.inst.get(inst) || {}).completo || 'Todos los campos son obligatorios' : 'Todos los campos son obligatorios') + '</p></div><button type="button" class="btn btn-secondary btn-sm" data-cerrar aria-label="Cerrar">✕</button></div>' +
      '<div class="card-body modal-cuerpo vis-form">' +
      (inst ? '' : '<div class="campo" data-c="inst"><label for="nInst">Institución</label><input id="nInst" list="dlInst" autocomplete="off" placeholder="EP 12, JI 921…" value="' + esc(b.inst) + '"></div>') +
      '<div class="vis-dos"><div class="campo" data-c="relevador"><label for="nRel">Nombre del relevador</label><input id="nRel" maxlength="120" value="' + esc(b.relevador == null ? nombre : b.relevador) + '"></div>' +
      '<div class="campo" data-c="contacto"><label for="nCon">Contacto de la institución</label><input id="nCon" maxlength="200" value="' + esc(b.contacto) + '"></div></div>' +
      '<fieldset data-c="area"><legend>Área</legend>' + radios('nArea', AREAS.map(function (a) { return a[0]; }), b.area) + '</fieldset>' +
      '<div class="vis-dos"><div class="campo" data-c="cat"><label for="nCat">Categoría de reclamo</label><select id="nCat">' + opciones(Object.keys(CATEGORIAS), 'Elegir…', b.cat) + '</select></div>' +
      '<div class="campo" data-c="tipo"><label for="nTipo">Tipo de reclamo</label><select id="nTipo"></select></div></div>' +
      '<div class="campo" data-c="otro" id="nOtroCaja" hidden><label for="nOtro">¿Cuál?</label><input id="nOtro" maxlength="150" value="' + esc(b.otro) + '"></div>' +
      '<div class="campo" data-c="det"><label for="nDet">Descripción del problema</label><textarea id="nDet" rows="4" maxlength="2000">' + esc(b.det) + '</textarea></div>' +
      '<fieldset data-c="prioridad"><legend>Prioridad / Gravedad</legend>' + radios('nPri', PRIORIDADES.slice().reverse(), b.prioridad) + '</fieldset></div>' +
      '<div class="modal-pie"><span class="chico" id="nEstado" role="status"></span><button type="button" class="btn btn-secondary btn-sm" data-cerrar>Cancelar</button><button type="submit" class="btn btn-primary btn-sm" id="nGuardar">Guardar reclamo</button></div></form>';
    m.classList.remove('oculto'); document.body.classList.add('con-modal');
    function tipos(actual) {
      var c = $('#nCat').value, s = $('#nTipo');
      s.innerHTML = c ? opciones(CATEGORIAS[c].concat(['Otro']), 'Elegir…', actual) : '<option value="">Primero elegí la categoría</option>';
      s.disabled = !c; otro();
    }
    function otro() { $('#nOtroCaja').hidden = $('#nTipo').value !== 'Otro'; }
    function marcado(x) { var r = $('input[name=' + x + ']:checked', m); return r ? r.value : ''; }
    function datos() {
      return { id: b.id, inst: inst || $('#nInst').value.trim(), relevador: $('#nRel').value.trim(), contacto: $('#nCon').value.trim(), area: marcado('nArea'), cat: $('#nCat').value,
        tipo: $('#nTipo').value, otro: $('#nTipo').value === 'Otro' ? $('#nOtro').value.trim() : '', det: $('#nDet').value.trim(), prioridad: marcado('nPri') };
    }
    function cerrar(guardado) {
      if (enviando) return;
      if (guardado) delete borradores[k]; else borradores[k] = datos();       // si se cierra sin querer, al volver a abrirlo sigue lo escrito
      m.classList.add('oculto'); m.innerHTML = ''; m.onclick = m.onkeydown = null; document.body.classList.remove('con-modal');
      if (antes && document.contains(antes)) antes.focus();
    }
    function decir(t, mal) { var e = $('#nEstado'); e.textContent = t; e.classList.toggle('vis-error', !!mal); }
    tipos(b.tipo);
    $('#nCat').onchange = function () { tipos(''); };
    $('#nTipo').onchange = function () { otro(); if (this.value === 'Otro') $('#nOtro').focus(); };
    m.onclick = function (e) { if (e.target.closest('[data-cerrar]')) cerrar(); };
    m.onkeydown = function (e) {
      if (e.key === 'Escape') { cerrar(); return; }
      if (e.key !== 'Tab') return;                                            // el foco no sale de la ventana
      var f = $$('button, input, select, textarea', m).filter(function (x) { return !x.disabled && x.offsetParent; }), a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    $('form', m).onsubmit = function (e) {
      e.preventDefault(); if (enviando) return;
      var d = datos();
      if (!inst) { var t = U.norm(d.inst); d.inst = (escuelas().filter(function (i) { return U.norm(i.id) === t; })[0] || {}).id || ''; }
      var faltan = ['inst', 'relevador', 'contacto', 'area', 'cat', 'tipo', 'otro', 'det', 'prioridad'].filter(function (x) { return !d[x] && (x !== 'otro' || d.tipo === 'Otro'); });
      $$('[data-c]', m).forEach(function (x) { x.classList.toggle('falta', faltan.indexOf(x.dataset.c) >= 0); });
      if (faltan.length) {
        decir(faltan[0] === 'inst' ? 'Elegí la institución de la lista.' : 'Completá los campos marcados.', true);
        var p = $('[data-c="' + faltan[0] + '"]', m); p.scrollIntoView({ block: 'nearest' }); var foco = $('input, select, textarea', p); if (foco) foco.focus(); return;
      }
      if (!sesion()) { decir('Venció el acceso: cerrá esta ventana (lo escrito queda) y tocá de nuevo “Cargar reclamo”.', true); return; }
      enviando = true; $$('button', m).forEach(function (x) { x.disabled = true; }); decir('Guardando…');
      llamarApi(VISITAS_URL, { method: 'POST', body: { reclamo: d } }).then(function (j) {
        enviando = false;
        var r = item(j.visita); if (lista) lista = [r].concat(lista.filter(function (x) { return x.id !== r.id; }));
        areasAbiertas.delete(r.area); cerrar(true); repintar();
        U.toast('✅ Reclamo guardado en ' + r.inst);
      }).catch(function (err) {
        enviando = false; $$('button', m).forEach(function (x) { x.disabled = false; });
        decir('No se guardó: ' + err.message + '. Lo escrito sigue acá, probá de nuevo.', true);
      });
    };
    setTimeout(function () { var f = $(inst ? '#nCon' : '#nInst'); if (f) f.focus(); }, 30);
  };

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-visita-nueva],[data-visita-acceso],[data-visita-reintentar],[data-area-toda],[data-visita-mas],#vKpis [data-area],#vEscTabs [data-esc]'); if (!t) return;
    var d = t.dataset;
    if ('visitaNueva' in d) Visitas.formulario(d.visitaNueva);
    else if ('visitaAcceso' in d) irAlPortal(JSON.parse(d.visitaAcceso));
    else if ('visitaReintentar' in d) repintar();
    else if ('areaToda' in d) { areasAbiertas.add(d.areaToda); repintar(); }
    else if ('visitaMas' in d) { verMas += POR_TANDA; pintarResultados(); }
    else if ('esc' in d) { verEscuelas = d.esc; pintarResultados(); }
    else { F.area = F.area === d.area ? '' : d.area; verMas = POR_TANDA; pintarResultados(); }
  });
  window.Visitas = Visitas;
})();
