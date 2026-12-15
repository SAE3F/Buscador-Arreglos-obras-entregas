/**
 * SAE Entregas · Apps Script de SOLO LECTURA
 * Municipalidad de Tres de Febrero · equipo SAE
 *
 * Qué hace: abre las 3 planillas, junta entregas, obras y arreglos de cada institución,
 * corrige los nombres que vienen escritos distinto y devuelve todo en JSON para la página.
 * NO escribe, NO borra y NO modifica ninguna planilla.
 *
 * Cómo se publica (una sola vez): ver apps-script/PUBLICAR.md
 * Si cambiás este archivo: subí VERSION_SCRIPT y volvé a publicar
 * (Implementar → Administrar implementaciones → editar → Nueva versión).
 */

var VERSION_SCRIPT = '1.5.0';

// ─────────────────────────────── Planillas ───────────────────────────────
var PLANILLAS = {
  baseDatos:   '1HHI99Y8T2MAII1cFBRV8sJ1rhSOwoel42qt_KeDAFuw', // BASE DE DATOS
  tablero:     '1P57PeQ8WeLJbEovcGNKsT-4K_2AmCXpWF1W-MrwYShQ', // SAE | Tablero Gestión
  facturacion: '1mku6iQQSy2Vjfa51QhXJ_WUMphHIlT3yYvMdB3baiIc', // Facturación SAE 2026
  desarrollo:  '1ib2y4tASwI0NTUQSyH9bK0lsdY-UHvK0XpFx4ctGukE', // Pedidos Desarrollo Educativo | 2026
  suministros: '1eMMZxRP6KbX1M0x9H9BhAmrk6tTskGVsby4oJBV-6E4'  // 2026 - SUMINISTROS
};

// cod: código corto que viaja en cada registro para poder abrir la planilla justo en esa celda
var HOJAS = {
  establecimientos: { planilla: 'baseDatos',   hoja: 'ESTABLECIMIENTOS',      cod: 'ES' },
  entregas:         { planilla: 'baseDatos',   hoja: 'ENTREGAS',              cod: 'EN' },
  obras:            { planilla: 'baseDatos',   hoja: 'OBRAS-INFRAESTRUCTURA', cod: 'OB' },
  historico:        { planilla: 'tablero',     hoja: 'HISTORICOENTREGAS',     cod: 'HI' },
  items:            { planilla: 'facturacion', hoja: 'FACTURACION ITEMS',     cod: 'IT' },
  unidades:         { planilla: 'facturacion', hoja: 'FACTURACION UNIDADES',  cod: 'UN' }
};

var SUMINISTROS_HOJAS = {
  libreria1: { hoja: '45 - LIBRERIA',    cod: 'L1', fuente: 'SUM 45/26 - LIBRERIA' },
  libreria2: { hoja: '492 - LIBRERIA 2', cod: 'L2', fuente: 'SUM 492/26 - LIBRERIA 2' }
};

// Reclamos (SAE | Tablero Gestión → Reclamos). SOLO LECTURA. No viajan con el resto: la página los pide por escuela
// (?accion=reclamos&inst=EP 12) cuando se abre una ficha. Se guardan los últimos MAX_RECLAMOS de cada escuela.
var RECLAMOS = { planilla: 'tablero', hoja: 'Reclamos', cod: 'RE' };
var MAX_RECLAMOS = 20;

// Pedidos Desarrollo Educativo | 2026. SOLO LECTURA (?accion=pedidos&inst=...).
var PEDIDOS_HOJAS = {
  micros:    { hoja: 'Reporte Micros ',                cod: 'PM' },
  eventos:   { hoja: 'Reporte Eventos ',               cod: 'PE' },
  cedem:     { hoja: 'Reporte CEDEM jornada',          cod: 'PC' },
  cedemAnio: { hoja: 'CEDEM anual',                    cod: 'PCA' },
  paramount: { hoja: 'Reporte EMAC - Paramount ',      cod: 'PP' },
  ambiente:  { hoja: 'Reporte Ambiente ',              cod: 'PA' },
  otros:     { hoja: 'Reporte otros ',                 cod: 'PO' },
  placas:    { hoja: 'Placas aniversarios ',           cod: 'PL' },
  uniEst:    { hoja: 'UNIFICADO PBA - ESTATAL',        cod: 'PU' },
  uniPriv:   { hoja: 'UNIFICADO PBA - DIEGEP (PRIVADA', cod: 'PD' },
  uniMun:    { hoja: 'MUNICIPALES',                    cod: 'PMU' }
};
var MAX_PEDIDOS = 50;

// Montos y N° de factura: se dejan preparados pero APAGADOS. Cuando el equipo decida
// mostrarlos, se pone en true y se vuelve a publicar (la página ya sabe leerlos).
var INCLUIR_MONTOS = false;

// Minutos que se guarda la respuesta armada (para que abra rápido). ?actualizar=1 la rehace.
// Con la actualización automática prendida (ver activarActualizacionAutomatica) se guarda 6 h (lo máximo de Google)
// y se rehace sola cada hora, así la página siempre abre rápido y los datos tienen como mucho 1 hora.
var MINUTOS_CACHE = 10;
var MINUTOS_CACHE_AUTO = 360;
function autoPrendida_() { try { return PropertiesService.getScriptProperties().getProperty('auto_hora') === '1'; } catch (e) { return false; } }
function minutosCache_() { return autoPrendida_() ? MINUTOS_CACHE_AUTO : MINUTOS_CACHE; }

// Nombres escritos distinto en las planillas → nombre correcto. Se puede ampliar sin miedo.
// Los que no coinciden con ESTABLECIMIENTOS aparecen en la página, pestaña "Calidad de datos".
var ALIAS = {
  'EEE 501': 'EE 501',
  'ESS 15': 'EES 15',
  'ES 3': 'EES 03',
  'ES 19': 'EES 19',
  'EEA 1': 'ESTETICA',
  'EEA 01': 'ESTETICA',
  'JM ARDILLITAS TRAVIESAS': 'JM ARDILLITAS',
  'EPI ESTRELLA DEL BELEN': 'EPI ESTRELLA DE BELEN',
  'ALADINO': 'JM ALADINO', 'ANTEOJITO': 'JM ANTEOJITO', 'ARDILLITAS': 'JM ARDILLITAS',
  'ARDILLITAS TRAVIESAS': 'JM ARDILLITAS', 'ARENALES': 'JM ARENALES', 'BAMBI': 'JM BAMBI',
  'BICHITO DE LUZ': 'JM BICHITO DE LUZ', 'CAMINITO': 'JM CAMINITO', 'CEBOLLITAS': 'JM CEBOLLITAS',
  'DESPERTAR': 'JM DESPERTAR', 'DUMBO': 'JM DUMBO', 'EL GAUCHITO': 'JM EL GAUCHITO',
  'EL LIBERTADOR': 'JM EL LIBERTADOR', 'EVITA': 'JM EVITA', 'HORMIGUITA VIAJERA': 'JM HORMIGUITA VIAJERA',
  'HORMIGUITA V.': 'JM HORMIGUITA VIAJERA', 'JILGUERILLO': 'JM JILGUERILLO',
  'JOSE HERNANDEZ': 'JM JOSE HERNANDEZ', 'J. HERNANDEZ': 'JM JOSE HERNANDEZ',
  'JOSE MANUEL ESTRADA': 'JM JOSE MANUEL ESTRADA', 'J M. ESTRADA': 'JM JOSE MANUEL ESTRADA',
  'LA RONDA': 'JM LA RONDA', 'LEONCITO': 'JM LEONCITO', 'MISIA PEPA': 'JM MISIA PEPA',
  'NUBECITA': 'JM NUBECITA', 'OSITO MIMOSO': 'JM OSITO MIMOSO', 'PEPINO 88': 'JM PEPINO 88',
  'PIETRO TESTA': 'JM PIETRO TESTA', 'QUINQUELA MARTIN': 'JM QUINQUELA MARTIN',
  'QUINQUELA M': 'JM QUINQUELA MARTIN', 'REMEDIOS DE ESCALADA': 'JM REMEDIOS DE ESCALADA',
  'R.DE ESCALADA': 'JM REMEDIOS DE ESCALADA', 'TERNURITAS': 'JM TERNURITAS',
  'UDI MM': 'UDI MI MAMITA', 'UDI MNE': 'UDI MI NUEVA ESPERANZA', 'UDI MR': 'UDI MI REFUGIO',
  'ENVION EJERCITO DE LOS ANDES': 'ENVION EJERCITO',
  'CENTRO ESPERANZA': 'CENTRO EDUCATIVO ESPERANZA'
};

// FACTURACION UNIDADES: qué hacer con cada servicio (se compara el principio del nombre).
// tipo E = entrega · A = arreglo/servicio · null = no va (servicio alimentario, viandas, etc.)
var SERVICIOS_UNIDADES = [
  { empieza: 'UTENSILIOS',   tipo: 'E', categoria: 'Utensilios' },
  { empieza: 'EQUIPAMIENTO', tipo: 'E', categoria: 'Equipamiento' },
  { empieza: 'ATMOSFERICO',  tipo: 'A', categoria: 'Atmosférico' },
  { empieza: 'CANALETAS',    tipo: 'A', categoria: 'Canaletas' }
];

// ─────────────────────────────── Web app ───────────────────────────────
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.accion === 'version') return json_({ ok: true, version: VERSION_SCRIPT });
  if (p.accion === 'reclamos') {
    try { return json_(reclamosDe_(p.inst || '', p.actualizar === '1')); }
    catch (err) { return json_({ ok: false, version: VERSION_SCRIPT, error: String(err && err.message || err) }); }
  }
  if (p.accion === 'pedidos') {
    try { return json_(pedidosDe_(p.inst || '', p.actualizar === '1')); }
    catch (err) { return json_({ ok: false, version: VERSION_SCRIPT, error: String(err && err.message || err) }); }
  }
  try {
    var datos = null;
    if (p.actualizar !== '1') datos = leerCache_();
    if (!datos) {
      datos = JSON.stringify(construirDatos(leerHojas_()));
      guardarCache_(datos);
    }
    return ContentService.createTextOutput(datos).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return json_({ ok: false, version: VERSION_SCRIPT, error: String(err && err.message || err) });
  }
}

// ─────────────────────────────── Actualización automática ───────────────────────────────
/**
 * EJECUTAR UNA SOLA VEZ desde el editor (elegí la función arriba y tocá ▶ Ejecutar; Google pide permiso la primera vez).
 * Crea un activador que rehace los datos y los reclamos cada hora (también de noche).
 */
function activarActualizacionAutomatica() {
  desactivarActualizacionAutomatica();
  ScriptApp.newTrigger('actualizarAutomatico').timeBased().everyHours(1).create();
  PropertiesService.getScriptProperties().setProperty('auto_hora', '1');
  actualizarAutomatico();
  Logger.log('Listo: los datos se van a rehacer solos cada hora.');
}
/** Para apagarla (vuelve a la copia de 10 minutos). */
function desactivarActualizacionAutomatica() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'actualizarAutomatico') ScriptApp.deleteTrigger(t); });
  PropertiesService.getScriptProperties().deleteProperty('auto_hora');
}
/** Lo corre el activador: arma los datos y los reclamos y los deja guardados. */
function actualizarAutomatico() {
  guardarCache_(JSON.stringify(construirDatos(leerHojas_())));
  try { reclamosDe_('_', true); } catch (e) { Logger.log('Reclamos: ' + e); }
  try { pedidosDe_('_', true); } catch (e) { Logger.log('Pedidos: ' + e); }
}

/** Para probar desde el editor: Ejecutar → probar. Mirá el resultado en "Registro de ejecución". */
function probar() {
  var d = construirDatos(leerHojas_());
  Logger.log('Versión %s · %s registros · %s instituciones · %s avisos',
    d.version, d.registros.length, d.instituciones.length, d.avisos.length);
  Logger.log(JSON.stringify(d.resumen));
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function leerHojas_() {
  var abiertas = {}, out = { meta: {} };
  Object.keys(HOJAS).forEach(function (k) {
    var h = HOJAS[k];
    var ss = abiertas[h.planilla] || (abiertas[h.planilla] = SpreadsheetApp.openById(PLANILLAS[h.planilla]));
    var sh = ss.getSheetByName(h.hoja);
    out[k] = sh ? sh.getDataRange().getValues() : null;
    out.meta[h.cod] = { id: PLANILLAS[h.planilla], gid: sh ? sh.getSheetId() : null, hoja: h.hoja, planilla: ss.getName() };
  });
  try {
    var ssr = abiertas[RECLAMOS.planilla] || SpreadsheetApp.openById(PLANILLAS[RECLAMOS.planilla]);
    var shr = ssr.getSheetByName(RECLAMOS.hoja);
    if (shr) out.meta[RECLAMOS.cod] = { id: PLANILLAS[RECLAMOS.planilla], gid: shr.getSheetId(), hoja: RECLAMOS.hoja, planilla: ssr.getName() };
  } catch (e) {}
  try {
    var ssd = SpreadsheetApp.openById(PLANILLAS.desarrollo);
    var nomD = ssd.getName();
    Object.keys(PEDIDOS_HOJAS).forEach(function (k) {
      var ph = PEDIDOS_HOJAS[k], shd = ssd.getSheetByName(ph.hoja);
      if (shd) out.meta[ph.cod] = { id: PLANILLAS.desarrollo, gid: shd.getSheetId(), hoja: ph.hoja, planilla: nomD };
    });
    var shDir = ssd.getSheetByName('Direcciones');
    var shBase = ssd.getSheetByName('Lista base');
    var shPriv = ssd.getSheetByName('UNIFICADO PBA - DIEGEP (PRIVADA');
    out.desDirecciones = shDir ? shDir.getDataRange().getValues() : null;
    out.desBase = shBase ? shBase.getDataRange().getValues() : null;
    out.desPriv = shPriv ? shPriv.getDataRange().getValues() : null;
  } catch (e) {}
  try {
    var sss = SpreadsheetApp.openById(PLANILLAS.suministros);
    var nomS = sss.getName();
    Object.keys(SUMINISTROS_HOJAS).forEach(function (k) {
      var shInfo = SUMINISTROS_HOJAS[k], shs = sss.getSheetByName(shInfo.hoja);
      out[k] = shs ? shs.getDataRange().getValues() : null;
      out.meta[shInfo.cod] = { id: PLANILLAS.suministros, gid: shs ? shs.getSheetId() : null, hoja: shInfo.hoja, planilla: nomS };
    });
  } catch (e) {}
  out.zona = Session.getScriptTimeZone() || 'America/Argentina/Buenos_Aires';
  return out;
}

// Cache en trozos (Google limita cada valor a ~100 KB)
function guardarCache_(texto) {
  try {
    var c = CacheService.getScriptCache(), trozos = [], T = 90000;
    for (var i = 0; i < texto.length; i += T) trozos.push(texto.substring(i, i + T));
    var o = { 'sae_n': String(trozos.length), 'sae_v': VERSION_SCRIPT };
    trozos.forEach(function (t, i) { o['sae_' + i] = t; });
    c.putAll(o, minutosCache_() * 60);
  } catch (e) {}
}
function leerCache_() {
  try {
    var c = CacheService.getScriptCache(), n = Number(c.get('sae_n'));
    if (!n || c.get('sae_v') !== VERSION_SCRIPT) return null;
    var keys = []; for (var i = 0; i < n; i++) keys.push('sae_' + i);
    var all = c.getAll(keys), s = '';
    for (var j = 0; j < n; j++) { if (all['sae_' + j] == null) return null; s += all['sae_' + j]; }
    return s;
  } catch (e) { return null; }
}

// ─────────────────────────────── Reclamos por escuela ───────────────────────────────
function reclamosDe_(nombre, rehacer) {
  var id = idInst_(nombre);
  if (!id) return { ok: false, version: VERSION_SCRIPT, error: 'Falta la institución' };
  var c = CacheService.getScriptCache();
  if (!rehacer && c.get('rec_listo') === VERSION_SCRIPT) {
    var t = c.get('rec_' + id);
    return { ok: true, version: VERSION_SCRIPT, inst: id, reclamos: t ? JSON.parse(t) : { total: 0, abiertos: 0, items: [] } };
  }
  var sh = SpreadsheetApp.openById(PLANILLAS[RECLAMOS.planilla]).getSheetByName(RECLAMOS.hoja);
  if (!sh) return { ok: false, version: VERSION_SCRIPT, error: 'No encontré la hoja ' + RECLAMOS.hoja };
  var porInst = construirReclamos(sh.getDataRange().getValues(), Session.getScriptTimeZone());
  // Se guarda cada escuela por separado (Google limita el tamaño de cada valor)
  var claves = Object.keys(porInst);
  try {
    for (var i = 0; i < claves.length; i += 50) {
      var o = {}; claves.slice(i, i + 50).forEach(function (k) { o['rec_' + k] = JSON.stringify(porInst[k]); });
      c.putAll(o, minutosCache_() * 60);
    }
    c.put('rec_listo', VERSION_SCRIPT, minutosCache_() * 60);
  } catch (e) {}
  return { ok: true, version: VERSION_SCRIPT, inst: id, reclamos: porInst[id] || { total: 0, abiertos: 0, items: [] } };
}

/**
 * Tabla de la hoja Reclamos → { idInstitucion: { total, abiertos, abiertoMasViejo, items:[…] } }
 * item: [0 fecha AAAA-MM-DD, 1 estado, 2 tipo, 3 categoría, 4 subcategoría, 5 detalle, 6 producto, 7 servicio, 8 proveedor,
 *        9 responsable, 10 fecha resolución, 11 acciones, 12 problema, 13 fila]
 * (no se mandan patologías, cupos ni horarios)
 */
function construirReclamos(t, zona) {
  zona = zona || 'America/Argentina/Buenos_Aires';
  var out = {};
  if (!t || !t.length) return out;
  var c = t[0];
  var C = { fecha: cols_(c, ['FECHA'], 0), esc: cols_(c, ['ESCUELA'], 1), prov: cols_(c, ['PROVEEDOR SAE', 'PROVEEDOR'], 2), serv: cols_(c, ['SERVICIO'], 3),
    tipo: cols_(c, ['TIPO'], 4), cat: cols_(c, ['CATEGORIA'], 5), sub: cols_(c, ['Subcategoria'], 6), det: cols_(c, ['DETALLE'], 7), prod: cols_(c, ['PRODUCTO'], 8),
    est: cols_(c, ['ESTADO'], 11), resp: cols_(c, ['Responsable'], 12), fres: cols_(c, ['Fecha resolución', 'Fecha resolucion'], 13),
    acc: cols_(c, ['ACCIONES'], 14), prob: cols_(c, ['PROBLEMA'], 15) };
  function corto(v, n) { v = txt_(v); return v.length > n ? v.slice(0, n - 1) + '…' : v; }
  for (var f = 1; f < t.length; f++) {
    var row = t[f];
    var id = idInst_(row[C.esc]);
    if (!id) continue;
    var fecha = fecha_(row[C.fecha], zona);
    var est = titulo_(row[C.est]) || 'Sin estado';
    var o = out[id] || (out[id] = { total: 0, abiertos: 0, abiertoMasViejo: '', items: [] });
    o.total++;
    var abierto = !/resuel/i.test(est) && est !== 'Sin estado';
    if (abierto) { o.abiertos++; if (fecha && (!o.abiertoMasViejo || fecha < o.abiertoMasViejo)) o.abiertoMasViejo = fecha; }
    o.items.push([fecha, est, titulo_(row[C.tipo]), txt_(row[C.cat]), txt_(row[C.sub]), corto(row[C.det], 400), txt_(row[C.prod]),
      txt_(row[C.serv]), txt_(row[C.prov]), txt_(row[C.resp]), fecha_(row[C.fres], zona), corto(row[C.acc], 300), txt_(row[C.prob]), f + 1]);
  }
  Object.keys(out).forEach(function (id) {
    out[id].items.sort(function (a, b) { return a[0] === b[0] ? b[13] - a[13] : (a[0] < b[0] ? 1 : -1); });
    out[id].items = out[id].items.slice(0, MAX_RECLAMOS);
  });
  return out;
}

// ─────────────────────────────── Armado de datos ───────────────────────────────
// Todo lo de abajo es "puro": recibe las tablas y devuelve el JSON. Así se puede probar fuera de Google.

/**
 * Registro (array, para que pese poco):
 * [0 tipo 'E'|'O'|'A', 1 año, 2 fecha 'AAAA-MM-DD' o '', 3 id institución, 4 categoría, 5 detalle,
 *  6 cantidad, 7 proveedor, 8 fuente, 9 servicio/OC, 10 estado, 11 monto (null si apagado), 12 factura (null),
 *  13 hoja (ES/EN/OB/HI/IT/UN), 14 fila, 15 columna]  ← celda de origen, para el botón ↗ de la página
 */
function construirDatos(h) {
  var zona = h.zona || 'America/Argentina/Buenos_Aires';
  var ctx = { inst: {}, avisos: [], zona: zona, registros: [], h: '' };

  ctx.h = 'ES'; cargarEstablecimientos_(h.establecimientos, ctx);
  [['entregas', 'EN', leerEntregas_], ['historico', 'HI', leerHistorico_], ['unidades', 'UN', leerUnidades_],
   ['obras', 'OB', leerObras_], ['items', 'IT', leerItems_]].forEach(function (x) {
    ctx.h = x[1];
    if (h[x[0]]) x[2](h[x[0]], ctx); else aviso_(ctx, 'hoja', 0, 0, 'No se pudo leer la hoja');
  });
  cargarDesarrolloInst_(h, ctx);
  Object.keys(SUMINISTROS_HOJAS).forEach(function (k) {
    var info = SUMINISTROS_HOJAS[k];
    if (h[k]) { ctx.h = info.cod; leerMatrizLibreria_(h[k], ctx, info.fuente); }
  });

  // Instituciones con movimientos (más las de la base aunque no tengan nada, para poder buscarlas)
  var lista = Object.keys(ctx.inst).map(function (id) {
    var i = ctx.inst[id];
    return { id: id, nombre: i.nombre, completo: i.completo || '', gestion: i.gestion || '', tipo: i.tipo || '',
      nivel: i.nivel || '', cue: i.cue || '', matricula: i.matricula || 0, servicio: i.servicio || '',
      localidad: i.localidad || '', direccion: i.direccion || '', enBase: !!i.enBase, ref: i.ref || null,
      alias: i.alias ? Object.keys(i.alias) : [], aliasRef: i.alias || {} };
  }).sort(function (a, b) { return a.id < b.id ? -1 : 1; });

  var res = { E: 0, O: 0, A: 0 };
  ctx.registros.forEach(function (r) { res[r[0]]++; });

  return {
    ok: true,
    version: VERSION_SCRIPT,
    generado: new Date().toISOString(),
    auto: autoPrendida_(),
    montos: INCLUIR_MONTOS,
    resumen: { entregas: res.E, obras: res.O, arreglos: res.A, instituciones: lista.length },
    hojas: h.meta || {},
    instituciones: lista,
    registros: ctx.registros,
    avisos: ctx.avisos.slice(0, 1500)
  };
}

// ── utilidades
function txt_(v) { return v == null ? '' : String(v).replace(/\s+/g, ' ').trim(); }
function sinAcentos_(s) { return s.normalize ? s.normalize('NFD').replace(/[̀-ͯ]/g, '') : s; }
function clave_(v) { return sinAcentos_(txt_(v)).toUpperCase(); }
function num_(v) {
  if (typeof v === 'number') return v;
  var s = txt_(v).replace(/\$/g, '').replace(/\./g, '').replace(',', '.');
  var n = parseFloat(s);
  return isNaN(n) ? null : n;
}
function titulo_(s) {
  s = txt_(s).toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
/** Aviso para la pestaña Calidad de datos. tipo: sin_inst | sin_tipo | otra_inst | repetida | sin_datos | hoja */
function aviso_(ctx, tipo, fila, col, texto) {
  var nom = ''; for (var k in HOJAS) if (HOJAS[k].cod === ctx.h) nom = HOJAS[k].hoja;
  ctx.avisos.push({ tipo: tipo, h: ctx.h, hoja: nom, fila: fila, col: col, texto: texto });
}

function pad2_(n) { n = String(Number(n)); return n.length < 2 ? '0' + n : n; }

/** Fecha → 'AAAA-MM-DD'. Acepta Date de Sheets o texto d/m/aaaa. */
function fecha_(v, zona) {
  if (v instanceof Date && !isNaN(v)) {
    if (typeof Utilities !== 'undefined') return Utilities.formatDate(v, zona, 'yyyy-MM-dd');
    return v.getFullYear() + '-' + pad2_(v.getMonth() + 1) + '-' + pad2_(v.getDate());
  }
  var m = txt_(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    var a = m[3].length === 2 ? '20' + m[3] : m[3];
    return a + '-' + pad2_(m[2]) + '-' + pad2_(m[1]);
  }
  return '';
}
function anio_(v, fecha) {
  var n = num_(v);
  if (n && n > 1990 && n < 2100) return Math.round(n);
  if (fecha) return Number(fecha.slice(0, 4));
  var m = txt_(v).match(/(20\d\d)/);
  return m ? Number(m[1]) : null;
}

/** Nombre de institución → id normalizado ("ep 8" → "EP 08", "SEC 2 (EES 02)" → "EES 02"). */
function idInst_(v) {
  var s = clave_(v);
  if (!s) return '';
  var par = s.match(/\(([^)]+)\)\s*$/);           // "SEC 2 (EES 02)" → "EES 02" (pero no "(ANEXO)")
  if (par && /\d/.test(par[1])) s = par[1].trim();
  s = s.replace(/\s*\(\s*ANEXO\s*\)/, ' (ANEXO)');
  if (ALIAS[s]) s = ALIAS[s];
  var m = s.match(/^(EP|EES|EE|JI|TEC|CFI|CEC|CENS|EEST|EST|EMMU|EMAC)\s*N?°?\s*0*(\d+)(.*)$/);
  if (m) {
    var num = (m[1] === 'EP' || m[1] === 'EES') ? pad2_(m[2]) : String(Number(m[2]));
    s = m[1] + ' ' + num + (m[3] ? ' ' + m[3].trim() : '');
    s = s.trim();
  }
  if (ALIAS[s]) s = ALIAS[s];
  return s;
}

/** fila y col (desde 1) = celda donde aparece el nombre, para poder ir a revisarla */
function inst_(ctx, nombre, fila, col) {
  var id = idInst_(nombre);
  if (!id) return '';
  var ref = [ctx.h, fila || 0, col || 0];
  var i = ctx.inst[id];
  if (!i) i = ctx.inst[id] = { nombre: txt_(nombre), alias: {} };
  if (!i.ref) i.ref = ref;
  var crudo = txt_(nombre);
  if (clave_(crudo) !== id && !i.alias[crudo]) i.alias[crudo] = ref;
  return id;
}

function cols_(cab, nombres, porDefecto) {
  var k = cab.map(clave_);
  for (var i = 0; i < nombres.length; i++) {
    var j = k.indexOf(clave_(nombres[i]));
    if (j >= 0) return j;
  }
  for (var x = 0; x < nombres.length; x++) {          // coincidencia parcial
    for (var y = 0; y < k.length; y++) if (k[y] && k[y].indexOf(clave_(nombres[x])) === 0) return y;
  }
  return porDefecto == null ? -1 : porDefecto;
}

/** [13] hoja, [14] fila, [15] columna: celda a la que lleva el botón ↗ de la página */
function reg_(ctx, r, fila, col) {
  if (!INCLUIR_MONTOS) { r[11] = null; r[12] = null; }
  r[13] = ctx.h; r[14] = fila; r[15] = col;
  ctx.registros.push(r);
}

// ── ESTABLECIMIENTOS (BASE DE DATOS)
function cargarEstablecimientos_(t, ctx) {
  if (!t || !t.length) { aviso_(ctx, 'hoja', 0, 0, 'No se pudo leer la hoja'); return; }
  var c = t[0];
  var C = {
    inst: cols_(c, ['INSTITUCION'], 0), comp: cols_(c, ['NOMBRE COMPLETO INSTITUCION'], 1),
    gest: cols_(c, ['GESTION'], 2), tipo: cols_(c, ['TIPO'], 3), nivel: cols_(c, ['NIVEL'], 4), cue: cols_(c, ['CUE'], 5),
    mat: cols_(c, ['MATRICULA / CUPO S.A.E', 'MATRICULA'], 9), serv: cols_(c, ['SERVICIO SAE'], 10),
    loc: cols_(c, ['LOCALIDAD'], 15)
  };
  for (var f = 1; f < t.length; f++) {
    var row = t[f];
    var nombre = txt_(row[C.inst]);
    if (!nombre) continue;
    var id = idInst_(nombre);
    var i = ctx.inst[id];
    if (i && i.enBase) { aviso_(ctx, 'repetida', f + 1, C.inst + 1, 'Institución repetida: ' + nombre); continue; }
    i = ctx.inst[id] = i || { alias: {} };
    i.nombre = nombre; i.enBase = true; i.ref = ['ES', f + 1, C.inst + 1];
    i.completo = txt_(row[C.comp]); i.gestion = txt_(row[C.gest]); i.tipo = txt_(row[C.tipo]);
    i.nivel = txt_(row[C.nivel]); i.cue = txt_(row[C.cue]); i.matricula = num_(row[C.mat]) || 0;
    i.servicio = txt_(row[C.serv]); i.localidad = txt_(row[C.loc]);
  }
}

// ── ENTREGAS (BASE DE DATOS)
var CAT_ENTREGAS = {
  'EQUIPO ELECTRICO': 'Equipos eléctricos', 'EQUIPO ELECTRONICO': 'Equipos eléctricos', 'EQUIPOS ELECTRICOS': 'Equipos eléctricos',
  'UTENSILLO': 'Utensilios', 'UTENSILIO': 'Utensilios', 'UTENSILIOS': 'Utensilios',
  'TEXTILES Y ORNEMENTOS': 'Textiles y ornamentos', 'TEXTILES Y ORNAMENTOS': 'Textiles y ornamentos',
  'MOBILIARIO': 'Mobiliario', 'MATERIAL ESCOLAR': 'Material escolar', 'MATERIAL DEPORTIVO': 'Material deportivo',
  'EQUIPAMIENTO': 'Equipamiento'
};
function catEntrega_(v) { var k = clave_(v); return CAT_ENTREGAS[k] || (k ? titulo_(v) : 'Sin categoría'); }

function leerEntregas_(t, ctx) {
  var c = t[0];
  var C = { fecha: cols_(c, ['Fecha_Entrega', 'FECHA'], 0), anio: cols_(c, ['AÑO', 'ANIO'], 1), inst: cols_(c, ['INSTITUCION'], 2),
    cat: cols_(c, ['Categoria'], 3), det: cols_(c, ['Descripcion_material', 'DESCRIPCION'], 4), cant: cols_(c, ['Cantidad'], 5),
    estado: cols_(c, ['Estado(entregado/planificado)', 'ESTADO'], 7) };
  for (var f = 1; f < t.length; f++) {
    var row = t[f];
    if (!txt_(row[C.inst]) && !txt_(row[C.det])) continue;
    var fecha = fecha_(row[C.fecha], ctx.zona);
    var id = inst_(ctx, row[C.inst], f + 1, C.inst + 1);
    if (!id) { aviso_(ctx, 'sin_inst', f + 1, C.inst + 1, 'Entrega sin institución: ' + txt_(row[C.det])); continue; }
    var est = titulo_(row[C.estado]) || 'Entregado';
    reg_(ctx, ['E', anio_(row[C.anio], fecha), fecha, id, catEntrega_(row[C.cat]), txt_(row[C.det]),
      num_(row[C.cant]) || 0, '', 'ENTREGAS', '', est], f + 1, C.det + 1);
  }
}

// ── HISTORICOENTREGAS (Tablero): matriz AÑO | TIPO | DETALLE | una columna por institución
function leerHistorico_(t, ctx) {
  var c = t[0];
  var ids = [];
  for (var j = 3; j < c.length; j++) ids[j] = txt_(c[j]) ? inst_(ctx, c[j], 1, j + 1) : '';
  for (var f = 1; f < t.length; f++) {
    var row = t[f];
    var anio = anio_(row[0]); var det = txt_(row[2]);
    if (!anio || !det) continue;
    var cat = catEntrega_(row[1]);
    for (var k = 3; k < row.length; k++) {
      if (!ids[k]) continue;
      var v = row[k];
      if (v === '' || v == null) continue;
      var n = num_(v);
      if (n === 0) continue;
      var detalle = det;
      if (n == null) { detalle = det + ' · ' + txt_(v); n = 1; }   // texto en vez de número
      reg_(ctx, ['E', anio, '', ids[k], cat, titulo_(detalle), n, '', 'HISTORICOENTREGAS', '', 'Entregado'], f + 1, k + 1);
    }
  }
}

// ── FACTURACION UNIDADES: utensilios y equipamiento (entregas) + atmosférico y canaletas (servicios)
function leerUnidades_(t, ctx) {
  var c = t[0];
  var C = { fecha: cols_(c, ['FECHA'], 0), serv: cols_(c, ['SERVICIO'], 1), det: cols_(c, ['DETALLE'], 2), prov: cols_(c, ['PROVEEDOR'], 3),
    oc: cols_(c, ['OC'], 5), cant: cols_(c, ['UNIDADES A FACTURAR'], 8), monto: cols_(c, ['MONTO'], 9),
    fact: cols_(c, ['N° FACTURA', 'N FACTURA'], 10), obs: cols_(c, ['OBSERVACIONES'], 12) };
  for (var f = 1; f < t.length; f++) {
    var row = t[f];
    var serv = clave_(row[C.serv]);
    if (!serv) continue;
    var regla = null;
    for (var s = 0; s < SERVICIOS_UNIDADES.length; s++) if (serv.indexOf(SERVICIOS_UNIDADES[s].empieza) === 0) { regla = SERVICIOS_UNIDADES[s]; break; }
    if (!regla) continue;                                    // servicio alimentario: no es entrega ni arreglo
    var cant = num_(row[C.cant]);
    if (!cant) continue;                                     // filas en 0 o vacías (ajustes)
    var destino = txt_(row[C.obs]);
    if (!destino) { aviso_(ctx, 'sin_inst', f + 1, C.obs + 1, 'Sin institución en OBSERVACIONES: ' + txt_(row[C.det])); continue; }
    var fecha = fecha_(row[C.fecha], ctx.zona);
    reg_(ctx, [regla.tipo, anio_(null, fecha) || anio_(row[C.serv]), fecha, inst_(ctx, destino, f + 1, C.obs + 1), regla.categoria,
      txt_(row[C.det]), cant, limpiarProv_(row[C.prov]), 'FACTURACION UNIDADES', txt_(row[C.serv]), 'Entregado',
      num_(row[C.monto]), txt_(row[C.fact])], f + 1, C.det + 1);
  }
}

// ── FACTURACION ITEMS: arreglos (gas, electricidad, plomería, refrigeración…)
function rubro_(serv) {
  var s = clave_(serv).replace(/^\d+\s*-\s*/, '').replace(/\b20\d\d\b/g, '').trim();
  var mapa = { 'GAS': 'Gas', 'ELECTRICIDAD': 'Electricidad', 'PLOMERIA': 'Plomería', 'REFRIGERACION': 'Refrigeración' };
  return mapa[s] || titulo_(s) || 'Sin rubro';
}
function limpiarProv_(v) { return txt_(v).replace(/^\d+\s*-\s*/, ''); }

function leerItems_(t, ctx) {
  var c = t[0];
  var C = { fecha: cols_(c, ['FECHA', 'Columna 1'], 0), serv: cols_(c, ['SERVICIO'], 1), prov: cols_(c, ['PROVEEDOR'], 2),
    oc: cols_(c, ['OC'], 4), item: cols_(c, ['N°ITEM', 'N° ITEM'], 5), det: cols_(c, ['DETALLE'], 6), cant: cols_(c, ['UNIDADES'], 7),
    monto: cols_(c, ['MONTO'], 8), fact: cols_(c, ['N° FACTURA'], 9), esc: cols_(c, ['ESCUELA'], 11) };
  for (var f = 1; f < t.length; f++) {
    var row = t[f];
    var esc = txt_(row[C.esc]), det = txt_(row[C.det]);
    if (!esc && !det) continue;
    if (!esc) { aviso_(ctx, 'sin_inst', f + 1, C.esc + 1, 'Arreglo sin escuela: ' + det); continue; }
    var fecha = fecha_(row[C.fecha], ctx.zona);
    reg_(ctx, ['A', anio_(null, fecha) || anio_(row[C.serv]), fecha, inst_(ctx, esc, f + 1, C.esc + 1), rubro_(row[C.serv]), det,
      num_(row[C.cant]) || 1, limpiarProv_(row[C.prov]), 'FACTURACION ITEMS', 'OC ' + txt_(row[C.oc]) + ' · ítem ' + txt_(row[C.item]),
      'Facturado', num_(row[C.monto]), txt_(row[C.fact])], f + 1, C.det + 1);
  }
}

// ── OBRAS-INFRAESTRUCTURA
function leerObras_(t, ctx) {
  var c = t[0];
  var C = { anio: cols_(c, ['Año'], 0), inst: cols_(c, ['INSTITUCION'], 1), tipo: cols_(c, ['Tipo de Obra'], 2),
    det: cols_(c, ['Detalle _obra', 'Detalle obra', 'DETALLE'], 3), cant: cols_(c, ['Cantidad'], 4) };
  for (var f = 1; f < t.length; f++) {
    var row = t[f];
    var nombre = txt_(row[C.inst]);
    if (!nombre) { if (txt_(row[C.det])) aviso_(ctx, 'sin_inst', f + 1, C.inst + 1, 'Obra sin institución: ' + txt_(row[C.det])); continue; }
    var anio = anio_(row[C.anio]);
    var id = inst_(ctx, nombre, f + 1, C.inst + 1);
    if (id === 'SIN DATOS') { aviso_(ctx, 'sin_datos', f + 1, C.inst + 1, 'Obra cargada con institución "SIN DATOS" (' + (anio || 's/a') + ')'); }
    var tipo = txt_(row[C.tipo]) ? titulo_(row[C.tipo]) : 'Sin tipo';
    if (tipo === 'Sin tipo') aviso_(ctx, 'sin_tipo', f + 1, C.tipo + 1, 'Obra sin tipo: ' + nombre + ' (' + (anio || 's/a') + ')');
    // "EP 07 | REFACCION DE COCINAS" → "Refacción de cocinas" (se saca el nombre de la escuela)
    var partes = txt_(row[C.det]).split('|').map(txt_).filter(String);
    var resto = [];
    partes.forEach(function (p) {
      var pid = idInst_(p);
      if (pid === id) return;
      if (/^(EP|EES|EE|JI|TEC|CFI|JM)\s*\d+$/.test(pid) && pid !== id) aviso_(ctx, 'otra_inst', f + 1, C.det + 1,
        'El detalle nombra otra institución (' + p + ') en una obra de ' + nombre);
      resto.push(p);
    });
    var det = resto.join(' · ');
    if (det && det === det.toUpperCase()) det = titulo_(det);
    reg_(ctx, ['O', anio, '', id, tipo, det || tipo, num_(row[C.cant]) || 1, '', 'OBRAS-INFRAESTRUCTURA', '', 'Realizada'], f + 1, C.det + 1);
  }
}

// ── SUMINISTROS: matrices de Librería (45 - LIBRERIA / 492 - LIBRERIA 2)
var EPIS_ORDEN = ['EPI CASERITOS', 'EPI ESTRELLA DE BELEN', 'EPI MI CASITA'];
var ADMIN_COLS_LIB = {
  'SECRETARIA': 1, 'DESARROLLO EDUCATIVO': 1, 'DIRECCION NINEZ': 1, 'NINEZ HOGAR': 1,
  'APOYOS ESCOLARES': 1, 'CULTURA': 1, 'DEPORTE': 1
};
function leerMatrizLibreria_(t, ctx, fuente) {
  if (!t || t.length < 2) return;
  var hIdx = -1;
  for (var r = 0; r < Math.min(5, t.length); r++) {
    var rk = t[r].map(clave_);
    if (rk.indexOf('DETALLE') >= 0 && (rk.indexOf('RENGLON') >= 0 || rk.indexOf('UNIDAD DE MEDIDA') >= 0)) { hIdx = r; break; }
  }
  if (hIdx < 0) return;
  var cab = t[hIdx];
  var colRen = cols_(cab, ['RENGLON'], 0);
  var colUni = cols_(cab, ['UNIDAD DE MEDIDA'], 1);
  var colDet = cols_(cab, ['DETALLE'], 2);
  var escCols = [], epiIdx = 0;
  for (var j = colDet + 1; j < cab.length; j++) {
    var k = clave_(cab[j]);
    if (!k) continue;
    if (k.indexOf('CANT TOTAL') === 0 || k.indexOf('PRECIO') === 0 || k.indexOf('MONTO') === 0) break;
    if (ADMIN_COLS_LIB[k]) continue;
    var nomInst = k === 'EPI' ? (EPIS_ORDEN[epiIdx++] || '') : txt_(cab[j]);
    if (nomInst) escCols.push({ col: j, nom: nomInst });
  }
  var maxRen = 0;
  for (var f = hIdx + 1; f < t.length; f++) {
    var row = t[f];
    var renTxt = clave_(row[colRen]), det = txt_(row[colDet]);
    if (renTxt === 'RENGLON' || clave_(det) === 'DETALLE') break;
    var renNum = num_(row[colRen]);
    if (renNum === 1 && maxRen > 5) break;
    if (renNum && renNum > maxRen) maxRen = renNum;
    if (!det) continue;
    var uni = txt_(row[colUni]);
    var detFull = uni && !/^unidad$/i.test(uni) ? det + ' (' + uni.toLowerCase() + ')' : det;
    for (var c = 0; c < escCols.length; c++) {
      var cant = num_(row[escCols[c].col]);
      if (!cant || cant <= 0) continue;
      var id = inst_(ctx, escCols[c].nom, hIdx + 1, escCols[c].col + 1);
      if (!id) continue;
      reg_(ctx, ['E', 2026, '', id, 'Material escolar', detFull, cant, '', fuente, '', 'Entregado'], f + 1, escCols[c].col + 1);
    }
  }
}

// ─────────────────────────────── Pedidos Desarrollo Educativo 2026 ───────────────────────────────
function esEntidadNoEscolar_(v) {
  var s = clave_(v);
  if (!s) return true;
  if (/^(INSPECTOR|TALLERES EN MOVIMIENTO|CENTRO DE JUBILADOS|MERENDERO|COMEDOR|CLUB |SOCIEDAD DE FOMENTO|PARROQUIA|SIN DATOS)/.test(s)) return true;
  return false;
}

function cargarDesarrolloInst_(h, ctx) {
  var dirMap = {};
  if (h.desDirecciones && h.desDirecciones.length > 1) {
    var cd = h.desDirecciones[0];
    var CD = { nom: cols_(cd, ['Establecimiento'], 0), dir: cols_(cd, ['Direccion', 'Dirección'], 1), loc: cols_(cd, ['Localidad'], 2), gest: cols_(cd, ['Gestion', 'Gestión'], 3) };
    for (var f = 1; f < h.desDirecciones.length; f++) {
      var r = h.desDirecciones[f], nom = txt_(r[CD.nom]);
      if (!nom || esEntidadNoEscolar_(nom)) continue;
      var id = idInst_(nom);
      dirMap[id] = { nom: nom, dir: txt_(r[CD.dir]), loc: txt_(r[CD.loc]), gest: txt_(r[CD.gest]) };
      if (/privad/i.test(dirMap[id].gest) && !ctx.inst[id]) {
        ctx.inst[id] = { nombre: nom, enBase: true, gestion: 'Privada', direccion: dirMap[id].dir, localidad: dirMap[id].loc, alias: {} };
      }
    }
  }
  function agregarPrivada(nom, nivel, loc, dir) {
    nom = txt_(nom);
    if (!nom || esEntidadNoEscolar_(nom)) return;
    var id = idInst_(nom);
    if (!id) return;
    var dm = dirMap[id] || {};
    var i = ctx.inst[id];
    if (!i) {
      ctx.inst[id] = { nombre: nom, enBase: true, gestion: 'Privada', nivel: txt_(nivel), localidad: txt_(loc) || dm.loc || '', direccion: txt_(dir) || dm.dir || '', alias: {} };
    } else {
      if (!i.direccion && (dir || dm.dir)) i.direccion = txt_(dir) || dm.dir || '';
      if (!i.localidad && (loc || dm.loc)) i.localidad = txt_(loc) || dm.loc || '';
      if (!i.nivel && nivel) i.nivel = txt_(nivel);
    }
  }
  if (h.desBase && h.desBase.length > 1) {
    var cb = h.desBase[0], colPriv = cols_(cb, ['Privada'], 2);
    for (var fb = 1; fb < h.desBase.length; fb++) agregarPrivada(h.desBase[fb][colPriv]);
  }
  if (h.desPriv && h.desPriv.length > 3) {
    var cp = h.desPriv[2];
    var CP = { niv: cols_(cp, ['NIVEL'], 1), inst: cols_(cp, ['INSTITUCION', 'INSTITUCIÓN'], 2), dir: cols_(cp, ['DIRECCION', 'DIRECCIÓN'], 3), loc: cols_(cp, ['LOCALIDAD'], 4) };
    for (var fp = 3; fp < h.desPriv.length; fp++) {
      var rp = h.desPriv[fp];
      agregarPrivada(rp[CP.inst], rp[CP.niv], rp[CP.loc], rp[CP.dir]);
    }
  }
}

function pedidosDe_(nombre, rehacer) {
  var id = idInst_(nombre);
  if (!id) return { ok: false, version: VERSION_SCRIPT, error: 'Falta la institución' };
  var c = CacheService.getScriptCache();
  if (!rehacer && c.get('ped_listo') === VERSION_SCRIPT) {
    var t = c.get('ped_' + id);
    return { ok: true, version: VERSION_SCRIPT, inst: id, pedidos: t ? JSON.parse(t) : { total: 0, pendientes: 0, items: [] } };
  }
  var ssd = SpreadsheetApp.openById(PLANILLAS.desarrollo);
  var tablas = {};
  Object.keys(PEDIDOS_HOJAS).forEach(function (k) {
    var sh = ssd.getSheetByName(PEDIDOS_HOJAS[k].hoja);
    tablas[k] = sh ? sh.getDataRange().getValues() : null;
  });
  var porInst = construirPedidos(tablas, Session.getScriptTimeZone());
  var claves = Object.keys(porInst);
  try {
    for (var i = 0; i < claves.length; i += 50) {
      var o = {}; claves.slice(i, i + 50).forEach(function (k) { o['ped_' + k] = JSON.stringify(porInst[k]); });
      c.putAll(o, minutosCache_() * 60);
    }
    c.put('ped_listo', VERSION_SCRIPT, minutosCache_() * 60);
  } catch (e) {}
  return { ok: true, version: VERSION_SCRIPT, inst: id, pedidos: porInst[id] || { total: 0, pendientes: 0, items: [] } };
}

function construirPedidos(tablas, zona) {
  zona = zona || 'America/Argentina/Buenos_Aires';
  var out = {}, vistos = {};
  function filaCab(t, candidatos) {
    if (!t || !t.length) return -1;
    for (var r = 0; r < Math.min(5, t.length); r++) {
      var k = t[r].map(clave_);
      for (var i = 0; i < candidatos.length; i++) {
        if (k.indexOf(clave_(candidatos[i])) >= 0) return r;
      }
    }
    return 0;
  }
  function agregar(instRaw, fecha, cat, est, titulo, det, fechaServ, extra, cod, fila) {
    var nom = txt_(instRaw);
    if (!nom || esEntidadNoEscolar_(nom)) return;
    var id = idInst_(nom);
    if (!id) return;
    var o = out[id] || (out[id] = { total: 0, pendientes: 0, items: [] });
    est = titulo_(est) || 'Sin estado';
    var catN = clave_(cat);
    vistos[id] = vistos[id] || [];
    if (fecha) vistos[id].push({ cat: catN, f: fecha });
    if (fechaServ && fechaServ !== fecha) vistos[id].push({ cat: catN, f: fechaServ });
    o.total++;
    if (/pend|vencid/i.test(est)) o.pendientes++;
    o.items.push([fecha || '', cat, est, txt_(titulo), txt_(det), fechaServ || '', txt_(extra), cod, fila]);
  }
  function yaVisto(id, cat, f1, f2) {
    var L = vistos[id]; if (!L || !L.length) return false;
    var catN = clave_(cat);
    function cerca(a, b) {
      if (!a || !b) return false;
      var da = Date.parse(a), db = Date.parse(b);
      return !isNaN(da) && !isNaN(db) && Math.abs(da - db) <= 5 * 86400000;
    }
    for (var i = 0; i < L.length; i++) {
      if (L[i].cat === catN && (cerca(L[i].f, f1) || cerca(L[i].f, f2))) return true;
    }
    return false;
  }
  function leerTabla(t, fn) {
    if (!t || t.length < 2) return;
    var hIdx = filaCab(t, ['INSTITUCIÓN', 'INSTITUCION', 'NOMBRE DE LA INSTITUCION', 'ESCUELA']);
    if (hIdx < 0) return;
    fn(t[hIdx], hIdx, t);
  }
  // 1. Reporte Micros
  leerTabla(tablas.micros, function (c, hIdx, t) {
    var C = { fSol: cols_(c, ['FECHA DE SOLICITUD'], 1), inst: cols_(c, ['INSTITUCIÓN'], 2), fServ: cols_(c, ['FECHA DE SERVICIO'], 6),
      cantM: cols_(c, ['CANT DE MICROS'], 7), cantP: cols_(c, ['CANT DE PERSONAS'], 8), hSal: cols_(c, ['HORA SALIDA'], 10),
      dest: cols_(c, ['DESTINO'], 13), est: cols_(c, ['ESTADO'], 14) };
    for (var f = hIdx + 1; f < t.length; f++) {
      var r = t[f]; if (!txt_(r[C.inst])) continue;
      var cm = num_(r[C.cantM]), cp = num_(r[C.cantP]);
      var ex = [cm ? cm + (cm === 1 ? ' micro' : ' micros') : '', cp ? cp + ' pers.' : '', txt_(r[C.hSal]) ? 'Salida ' + txt_(r[C.hSal]).slice(0, 5) : ''].filter(Boolean).join(' · ');
      agregar(r[C.inst], fecha_(r[C.fSol], zona), 'Micros', r[C.est], 'Micros escolares', txt_(r[C.dest]), fecha_(r[C.fServ], zona), ex, 'PM', f + 1);
    }
  });
  // 2. Reporte Eventos
  leerTabla(tablas.eventos, function (c, hIdx, t) {
    var C = { fSol: cols_(c, ['FECHA DE SOLICITUD'], 1), inst: cols_(c, ['INSTITUCIÓN'], 2), tipo: cols_(c, ['TIPO DE SERVICIO'], 5),
      mot: cols_(c, ['MOTIVO'], 7), fServ: cols_(c, ['FECHA DE SERVICIO'], 8), hor: cols_(c, ['Horario'], 9), est: cols_(c, ['ESTADO'], 10), acc: cols_(c, ['LINEAS DE ACCIÓN'], 13) };
    for (var f = hIdx + 1; f < t.length; f++) {
      var r = t[f]; if (!txt_(r[C.inst])) continue;
      var ex = [txt_(r[C.hor]) !== '-' ? txt_(r[C.hor]) : '', txt_(r[C.acc])].filter(Boolean).join(' · ');
      agregar(r[C.inst], fecha_(r[C.fSol], zona), 'Eventos', r[C.est], txt_(r[C.tipo]) || 'Evento', txt_(r[C.mot]), fecha_(r[C.fServ], zona), ex, 'PE', f + 1);
    }
  });
  // 3. Reporte CEDEM jornada
  leerTabla(tablas.cedem, function (c, hIdx, t) {
    var C = { fSol: cols_(c, ['FECHA DE SOLICITUD'], 1), inst: cols_(c, ['INSTITUCIÓN'], 2), ced: cols_(c, ['CEDEM N°'], 4),
      esp: cols_(c, ['ESPACIO'], 6), mot: cols_(c, ['MOTIVO'], 7), fServ: cols_(c, ['FECHA DE SERVICIO'], 8), est: cols_(c, ['ESTADO'], 9) };
    for (var f = hIdx + 1; f < t.length; f++) {
      var r = t[f]; if (!txt_(r[C.inst])) continue;
      var tit = [txt_(r[C.ced]), txt_(r[C.esp])].filter(Boolean).join(' · ') || 'CEDEM';
      agregar(r[C.inst], fecha_(r[C.fSol], zona), 'CEDEM', r[C.est], tit, txt_(r[C.mot]), fecha_(r[C.fServ], zona), '', 'PC', f + 1);
    }
  });
  // 4. CEDEM anual (tabla derecha)
  if (tablas.cedemAnio && tablas.cedemAnio.length > 1) {
    var ca = tablas.cedemAnio[0];
    var colEsc = -1; for (var j = 0; j < ca.length; j++) if (clave_(ca[j]) === 'ESCUELA') { colEsc = j; break; }
    if (colEsc >= 0) {
      for (var fa = 1; fa < tablas.cedemAnio.length; fa++) {
        var ra = tablas.cedemAnio[fa], escA = txt_(ra[colEsc]);
        if (!escA) continue;
        var anios = [];
        for (var k = colEsc + 1; k < Math.min(ca.length, colEsc + 5); k++) {
          if (txt_(ra[k])) anios.push(String(Math.round(num_(ca[k]) || 0) || txt_(ca[k])) + ': ' + txt_(ra[k]));
        }
        if (anios.length) agregar(escA, '2026-01-01', 'CEDEM', 'Asignado', 'Uso anual CEDEM', anios.join(' · '), '', '', 'PCA', fa + 1);
      }
    }
  }
  // 5. Reporte EMAC - Paramount
  leerTabla(tablas.paramount, function (c, hIdx, t) {
    var C = { fSol: cols_(c, ['FECHA DE SOLICITUD'], 1), inst: cols_(c, ['INSTITUCIÓN'], 2), tipo: cols_(c, ['TIPO DE SERVICIO'], 5),
      mot: cols_(c, ['MOTIVO'], 7), fServ: cols_(c, ['FECHA DE SERVICIO'], 8), hor: cols_(c, ['Horario'], 9), cant: cols_(c, ['Cantidad de personas'], 10), est: cols_(c, ['ESTADO'], 11) };
    for (var f = hIdx + 1; f < t.length; f++) {
      var r = t[f]; if (!txt_(r[C.inst])) continue;
      var ex = [txt_(r[C.hor]), txt_(r[C.cant])].filter(Boolean).join(' · ');
      agregar(r[C.inst], fecha_(r[C.fSol], zona), 'EMAC / Paramount', r[C.est], txt_(r[C.tipo]) || 'Paramount / EMAC', txt_(r[C.mot]), fecha_(r[C.fServ], zona), ex, 'PP', f + 1);
    }
  });
  // 6. Reporte Ambiente
  leerTabla(tablas.ambiente, function (c, hIdx, t) {
    var C = { inst: cols_(c, ['INSTITUCIÓN'], 1), fSol: cols_(c, ['FECHA DE SOLICITUD'], 6), est: cols_(c, ['ESTADO'], 8),
      obs: cols_(c, ['OBSERVACIONES'], 9), tipo: cols_(c, ['Tipo de pedido'], 10), rep: cols_(c, ['N° REPORTE'], 12), acc: cols_(c, ['ACCIONES'], 13) };
    for (var f = hIdx + 1; f < t.length; f++) {
      var r = t[f]; if (!txt_(r[C.inst])) continue;
      var rep = txt_(r[C.rep]); if (/sin n/i.test(rep)) rep = '';
      var ex = [rep ? 'Reporte ' + rep : '', txt_(r[C.acc])].filter(Boolean).join(' · ');
      agregar(r[C.inst], fecha_(r[C.fSol], zona), 'Ambiente', r[C.est], txt_(r[C.tipo]) || 'Pedido de Ambiente', txt_(r[C.obs]), '', ex, 'PA', f + 1);
    }
  });
  // 7. Reporte otros
  leerTabla(tablas.otros, function (c, hIdx, t) {
    var C = { fSol: cols_(c, ['FECHA DE SOLICITUD'], 1), inst: cols_(c, ['INSTITUCIÓN'], 2), mot: cols_(c, ['MOTIVO'], 5), est: cols_(c, ['ESTADO'], 6), acc: cols_(c, ['LINEAS DE ACCIÓN'], 7) };
    for (var f = hIdx + 1; f < t.length; f++) {
      var r = t[f]; if (!txt_(r[C.inst])) continue;
      agregar(r[C.inst], fecha_(r[C.fSol], zona), 'Otros', r[C.est], 'Pedido varios', txt_(r[C.mot]), '', txt_(r[C.acc]), 'PO', f + 1);
    }
  });
  // 8. Placas aniversarios
  leerTabla(tablas.placas, function (c, hIdx, t) {
    var C = { inst: cols_(c, ['NOMBRE DE LA INSTITUCION'], 0), aniv: cols_(c, ['N° ANIVERSARIO'], 1), fund: cols_(c, ['AÑO FUNDACION'], 3), det: cols_(c, ['DETALLE'], 4), est: cols_(c, ['Placa'], 5) };
    for (var f = hIdx + 1; f < t.length; f++) {
      var r = t[f]; if (!txt_(r[C.inst])) continue;
      var tit = 'Placa aniversario' + (txt_(r[C.aniv]) ? ' (' + txt_(r[C.aniv]) + ')' : '');
      agregar(r[C.inst], '2026-01-01', 'Placas aniversario', txt_(r[C.est]) || 'Pendiente', tit, txt_(r[C.det]), '', '', 'PL', f + 1);
    }
  });
  // 9. Complemento desde UNIFICADO PBA / DIEGEP / MUNICIPALES (solo si no está ya en un Reporte)
  var CAT_UNI = { 'AMBIENTE': 'Ambiente', 'CEDEM': 'CEDEM', 'EVENTOS': 'Eventos', 'MICROS': 'Micros' };
  [['uniEst', 'PU'], ['uniPriv', 'PD'], ['uniMun', 'PMU']].forEach(function (u) {
    leerTabla(tablas[u[0]], function (c, hIdx, t) {
      var C = { inst: cols_(c, ['INSTITUCIÓN', 'INSTITUCION'], 1), fSol: cols_(c, ['FECHA DE SOLICITUD'], 6), fRes: cols_(c, ['FECHA RESOLUCIÓN'], 8),
        sec: cols_(c, ['SECRETARÍA'], 9), cat: cols_(c, ['CATEGORIA'], 10), est: cols_(c, ['ESTADO'], 11), obs: cols_(c, ['OBSERVACIONES'], 12), fEv: cols_(c, ['FECHA EVENTO'], 17) };
      for (var f = hIdx + 1; f < t.length; f++) {
        var r = t[f], nom = txt_(r[C.inst]);
        if (!nom || esEntidadNoEscolar_(nom)) continue;
        var id = idInst_(nom), fSol = fecha_(r[C.fSol], zona), fEv = C.fEv >= 0 ? fecha_(r[C.fEv], zona) : '';
        var catRaw = clave_(r[C.cat]), cat = CAT_UNI[catRaw] || (catRaw ? titulo_(r[C.cat]) : 'Otros');
        if (yaVisto(id, cat, fSol, fEv)) continue;
        var det = [txt_(r[C.sec]) ? 'Área: ' + titulo_(r[C.sec]) : '', txt_(r[C.obs])].filter(Boolean).join(' · ');
        agregar(nom, fSol, cat, r[C.est], 'Pedido ' + cat.toLowerCase(), det, fEv, '', u[1], f + 1);
      }
    });
  });

  Object.keys(out).forEach(function (id) {
    out[id].items.sort(function (a, b) {
      var fa = a[5] || a[0] || '', fb = b[5] || b[0] || '';
      return fa === fb ? b[8] - a[8] : (fa < fb ? 1 : -1);
    });
    out[id].items = out[id].items.slice(0, MAX_PEDIDOS);
  });
  return out;
}

// Para poder probarlo fuera de Google (node)
if (typeof module !== 'undefined') module.exports = { construirDatos: construirDatos, construirReclamos: construirReclamos, construirPedidos: construirPedidos, idInst_: idInst_, VERSION_SCRIPT: VERSION_SCRIPT };
