// Pruebas automáticas de Despacho (sin dependencias): node tests/pruebas.js
// Extraen funciones puras de los scripts de la app y las prueban con textos reales de ATGO.
const fs = require('fs'), path = require('path'), vm = require('vm');
const raiz = path.join(__dirname, '..');
const leer = f => fs.readFileSync(path.join(raiz, f), 'utf8');

// Saca del código fuente una función o constante de nivel superior (hasta cerrar sus llaves/corchetes)
function extraer(src, cab) {
  const i = src.indexOf(cab); if (i < 0) throw new Error('No encuentro: ' + cab);
  let j = src.indexOf(cab.startsWith('function') ? '{' : '=', i), prof = 0, k = j, cad = null;
  if (!cab.startsWith('function')) { const m = /;\r?\n/.exec(src.slice(i)); return src.slice(i, i + m.index + 1); }
  for (; k < src.length; k++) {
    const c = src[k];
    if (cad) { if (c === '\\') { k++; continue; } if (c === cad) cad = null; continue; }
    if (c === '"' || c === "'" || c === '`') { cad = c; continue; }
    if (c === '/' && src[k + 1] === '/') { k = src.indexOf('\n', k); continue; }
    if (c === '{') prof++;
    if (c === '}' && --prof === 0) break;
  }
  return src.slice(i, k + 1);
}
const app = leer('app.js'), panel = leer('panel.js'), herr = leer('herramientas.js');
const codigo = [
  extraer(app, 'function norm('),
  extraer(panel, 'const DUR_CTX'), extraer(panel, 'const NUM_PAL'), extraer(panel, 'function minutosTexto('),
  extraer(herr, 'const MESES'), extraer(herr, 'const CAD_RE'), extraer(herr, 'function fechasEnTexto(')
].join('\n');
const ctx = {}; vm.createContext(ctx); vm.runInContext(codigo, ctx);

let ok = 0, ko = 0;
function igual(nombre, obtenido, esperado) {
  if (JSON.stringify(obtenido) === JSON.stringify(esperado)) ok++;
  else { ko++; console.error('✕ ' + nombre + '\n   esperado: ' + JSON.stringify(esperado) + '\n   obtenido: ' + JSON.stringify(obtenido)); }
}

// ---- Duración de la visita leída del hilo (minutos o null) ----
const dur = t => ctx.minutosTexto(t);
igual('franja de despliegue', dur('- Enviar a técnico presencial 8 equipos HP MAQUETADOS. - Horario de despliegue de 7 a 15 horas. - También actualizar inventario'), 480);
igual('franja con minutos', dur('Intervención de 9:00 a 11:30 en tienda'), 150);
igual('duración estimada', dur('Duración estimada de la intervención: 2 h'), 120);
igual('palabras', dur('El trabajo requiere unas tres horas'), 180);
igual('media hora', dur('Se prevé media hora de trabajo'), 30);
igual('jornada completa', dur('Montaje de jornada completa'), 480);
igual('hora del día no es duración', dur('Llegó a la instalación a las 10:00 horas y a las 10:40 cae masivamente la fibra'), null);
igual('a las 9 horas no es duración', dur('La instalación empieza a las 9 horas'), null);
igual('llamar en 15 minutos', dur('Llamamos al 600000000 y nos indica que llamemos en 15 minutos'), null);
igual('metros no son horas', dur('Solicitamos cable DVI a VGA de 3 a 5 metros'), null);
igual('caducidad no es duración', dur('CAMBIO CADUCIDAD: ANTES: 07/10/2026 23:59:59 AHORA: 13/10/2026 23:59:59 CAMBIO DE SEVERIDAD DE 7 A 3'), null);
igual('sin datos', dur('Revisamos.'), null);

// ---- Caducidad: formato real de ATGO ("de X a Y": manda la última fecha) ----
const ref = new Date(2026, 9, 6, 12, 35).getTime();
const f = ctx.fechasEnTexto('CAMBIO CADUCIDAD: ANTES: 07/10/2026 23:59:59 AHORA: 13/10/2026 23:59:59 CAMBIO DE SEVERIDAD DE 7 A 3', ref);
const ult = f[f.length - 1], d = new Date(ult.ts);
igual('caducidad real: última fecha', [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()], [2026, 10, 13, 23, 59]);
igual('caducidad real: detecta palabra clave', vm.runInContext('CAD_RE', ctx).test('CAMBIO CADUCIDAD: ANTES'), true);
const g = ctx.fechasEnTexto('Caduca el 15 de octubre a las 14:00', ref), dg = new Date(g[g.length - 1].ts);
igual('caducidad con mes en letra', [dg.getMonth() + 1, dg.getDate(), dg.getHours()], [10, 15, 14]);

// ---- Guardado en ATGO: la ficha se reenvía igual cambiando solo lo pedido ----
const sync = leer('atgo-sync.js');
const cs = {}; vm.createContext(cs);
vm.runInContext([extraer(sync, 'function urlGuardado('), extraer(sync, 'const CAMPOS_SISTEMA'), extraer(sync, 'function compararFichas(')].join('\n'), cs);
const ficha = { incidenciaId: { periodo: 2026, codSerie: '00', codInc: 97784 }, estado: 10, codArt: null, tieneGarantia: 'N', fechaGarantia: null, codElemento: '2003060', codOpe: 'AMRG',
  fechaVisita: '2026-10-08T00:00:00Z', horaInicioVisita: '20:50', horaFinVisita: null, codSeveridad: '3', codTipoEle: 'BT', codDivision: '01', suReferencia: 'Ref #12 & más', codCli: '430', desCli: 'CONSORCIO "PUNTOS" VUELA',
  domicilio: 'C/ Gijón 1', poblacion: 'ALMERIA', provincia: 'Almeria', cp: '04001', telefono: '600', email: 'a@b.es', cif: 'A1', idSede: 77, datosRecepcion: null, numProy: null, codAct: null };
const qs = u => Object.fromEntries(u.split('?')[1].split('&').map(p => { const i = p.indexOf('='); return [p.slice(0, i), decodeURIComponent(p.slice(i + 1))]; }));
const sinCambios = qs(cs.urlGuardado(ficha, {})), conCambios = qs(cs.urlGuardado(ficha, { codOpe: 'DSG', fechaVisita: '2026-10-13' }));
igual('guardado: ruta del ticket', cs.urlGuardado(ficha, {}).split('?')[0], '/api/v1/atgo/incidencias/2026/00/97784');
igual('guardado: caracteres especiales intactos', [sinCambios.suReferencia, sinCambios.desCli], ['Ref #12 & más', 'CONSORCIO "PUNTOS" VUELA']);
igual('guardado: cambia solo técnico y fecha', Object.keys(conCambios).filter(k => conCambios[k] !== sinCambios[k]).sort(), ['codOpe', 'fechaVisita']);
igual('guardado: valores nuevos', [conCambios.codOpe, conCambios.fechaVisita], ['DSG', '2026-10-13']);
igual('guardado: nulos como "null"', [sinCambios.finVisita, sinCambios.datosRecepcion, sinCambios.docCompra], ['null', 'null', 'null']);
igual('comprobación: ignora campos de sistema', Object.keys(cs.compararFichas({ ...ficha, usuario: 'X', virtualOrderAsc: 1 }, { ...ficha, usuario: 'Y', virtualOrderAsc: 2 })), []);
igual('comprobación: detecta un cambio inesperado', Object.keys(cs.compararFichas(ficha, { ...ficha, cp: '04002' })), ['cp']);

// ---- Técnico recomendado, misma sede, zonas de apoyo y conflictos ----
const dia = leer('dia.js');
const cr = { console }; vm.createContext(cr);
vm.runInContext([
  extraer(app, 'function norm('), extraer(app, 'function cleanInitials('), extraer(app, 'const ZONAS_BASE'),
  "const ZONAS = ZONAS_BASE; const ZONAS_TEC = ZONAS.filter(z => !z.dispatcher); const TECNICOS = ZONAS_TEC.flatMap(z => z.ops); const OPERARIOS = ZONAS.flatMap(z => z.ops); const TODOS_OPS = OPERARIOS; function perfilDeOp() { return 'OTROS'; }",
  extraer(app, 'function zonaOps('), extraer(app, 'function zonaDe('), extraer(app, 'function opIndex('), extraer(app, 'function esPresencial('), extraer(app, 'function horaMin('), extraer(app, 'function sortByHora('), extraer(app, 'function ddmmyyyy('),
  extraer(dia, 'function tkey('), extraer(dia, 'const ESTADOS_CIERRE'), extraer(dia, 'function esCierre('),
  extraer(herr, 'const PROV_ZONA'), extraer(herr, 'const PROV_RE'), extraer(herr, 'function zonaTicket('), extraer(herr, 'function poblacionDe('), extraer(herr, 'function sedeGenerica('), extraer(herr, 'const PUEBLOS'), extraer(herr, 'let pueblosIdx'), extraer(herr, 'function pueblosLista('), extraer(herr, 'function lugarHilo('), 'const HILO_SISTEMA = []; let hilos = {}, poolRows = [];',
  extraer(panel, 'const POOL_ZONA'), extraer(herr, 'function zonaDeTexto('), extraer(panel, 'function zonaComodin('), extraer(panel, 'function zonaPool('), extraer(panel, 'function sedeKey('), extraer(panel, 'function mismaSede('), extraer(dia, 'function parseEs('), extraer(panel, 'const CERCA_KM'), extraer(panel, 'function pobTexto('), extraer(panel, 'function coordsDe('), extraer(panel, 'function kmEntre('), extraer(panel, 'function cercaDe('), extraer(panel, 'function recomendar('), extraer(panel, 'function mismoSitio('), extraer(panel, 'function conflictosSede('), extraer(panel, 'function conflictos('), extraer(panel, 'function fmtMin('),
  "let geoCache = {}; function direccionMaps(r) { return r.domicilio || ''; } function habilidadOk() { return null; } function ausenciaParcial() { return null; } let rows = [], poolOpsDesc = {}, duracionFija = {}; const JORNADA_MIN = 480; const tecCfg = {}; function cargaMin() { return 0; } function estimarMin(r) { return duracionFija[r.key] || null; } let bajasPrueba = []; function enBaja(op) { return bajasPrueba.includes(op); } function noDisponible(op) { return enBaja(op); }"
].join('\n'), cr);
const T = (key, op, sede, extra) => ({ key, num: key.replace(/\//g, ''), operario: op, estado: 'PRESENCIAL', descSede: sede, descCliente: 'CARREFOUR', provincia: 'CEUTA', poblacion: 'CEUTA', fVisita: '', ...(extra || {}) });
vm.runInContext('rows = ' + JSON.stringify([T('1/00/1', 'EACL', '4416-Ceuta-Hiper'), T('1/00/2', 'JIFC', 'Otra sede')]), cr);
const pool = T('1/00/9', 'XXX-0CEUTA', '4416-Ceuta-Hiper');
igual('misma sede: detecta al técnico que ya va', JSON.stringify(cr.mismaSede(pool)), JSON.stringify({ EACL: 1 }));
const rec = cr.recomendar(pool, new Date(2026, 9, 13, 12));
igual('recomendado: el de la misma sede va primero', rec[0].op, 'EACL');
igual('Ceuta: admite apoyo de Cádiz', ['DSJ', 'AAR', 'EACL', 'JRHG'].every(op => rec.some(x => x.op === op && x.apoyo)), true);
igual('Ceuta: su técnico no es apoyo', rec.find(x => x.op === 'JIFC').apoyo, false);
const recMel = cr.recomendar(T('1/00/8', 'XXX-0MELILL', 'Melilla Centro', { provincia: 'MELILLA', poblacion: 'MELILLA' }), new Date(2026, 9, 13, 12));
igual('Melilla: PHEP primero y apoyo de Málaga', [recMel[0].op, ['JVR', 'ILG', 'FMNT', 'MMHG'].every(op => recMel.some(x => x.op === op))], ['PHEP', true]);
vm.runInContext('rows = ' + JSON.stringify([T('2/00/1', 'DSG', 'A', { fVisita: '13/10/2026', desdeHora: '09:00' }), T('2/00/2', 'DSG', 'B', { fVisita: '13/10/2026', desdeHora: '10:00' })]) + "; duracionFija = { '2/00/1': 120 };", cr);
igual('conflictos: solape por duración del hilo', cr.conflictos('13/10/2026').filter(c => c.tipo === 'solape').length, 1);
vm.runInContext("duracionFija = {};", cr);
igual('conflictos: sin duración no inventa solapes', cr.conflictos('13/10/2026').filter(c => c.tipo === 'solape').length, 0);
vm.runInContext('rows = ' + JSON.stringify([T('3/00/1', 'ADJC', 'CENTROS GUADALINFO VILCHES', { fVisita: '19/10/2026', desdeHora: '11:00' }), T('3/00/2', 'ADJC', 'CENTROS GUADALINFO VILCHES', { fVisita: '19/10/2026', desdeHora: '11:00' })]), cr);
igual('conflictos: misma hora y misma sede no es solape', cr.conflictos('19/10/2026').filter(c => c.tipo === 'solape').length, 0);
vm.runInContext('rows = ' + JSON.stringify([T('3/00/1', 'ADJC', 'GUADALINFO VILCHES', { fVisita: '19/10/2026', desdeHora: '11:00' }), T('3/00/2', 'ADJC', 'GUADALINFO LINARES', { fVisita: '19/10/2026', desdeHora: '11:00' })]), cr);
igual('conflictos: misma hora en sedes distintas sí es solape', cr.conflictos('19/10/2026').filter(c => c.tipo === 'solape').length, 1);
// Zonas por provincia (palabra completa) y recomendación en las zonas de DSP2–DSP5
const zt = (provincia, poblacion, domicilio) => cr.zonaTicket({ provincia, poblacion, domicilio, operario: 'XXX-PRUEBA' });
igual('provincia: zonas de DSP2–DSP5', [zt('Murcia'), zt('ALICANTE'), zt('Castellón'), zt('BARCELONA'), zt('Madrid'), zt('Ciudad Real'), zt('Valladolid'), zt('Zaragoza'), zt('A Coruña'), zt('Asturias'), zt('Navarra'), zt('Illes Balears'), zt('Portugal')],
  ['MURCIA', 'ALICANTE', 'VALENCIA/CASTELLÓN', 'CATALUÑA', 'MADRID', 'CIUDAD REAL', 'CASTILLA Y LEÓN', 'ARAGÓN', 'GALICIA', 'ASTURIAS/CANTABRIA', 'NORTE', 'BALEARES', 'PORTUGAL']);
igual('provincia: palabra completa ("asesoría" no es Soria)', zt('', '', 'C/ Asesoría Fiscal 3'), null);
igual('provincia: Andalucía sigue igual', [zt('SEVILLA'), zt('', 'Palma del Condado, HUELVA')], ['SEVILLA/HUELVA', 'SEVILLA/HUELVA']);
// Cercanía: EACL ya va a Algeciras pasado mañana; una de La Línea (≈ 10 km) se le propone a él y para ese día
{ const d = new Date(); d.setDate(d.getDate() + 2); const f = vm.runInContext(`ddmmyyyy(new Date(${d.getTime()}))`, cr), antes = vm.runInContext('JSON.stringify(rows)', cr);
  vm.runInContext(`geoCache = { [norm('ALGECIRAS, CADIZ')]: [36.1408, -5.4562], [norm('LA LINEA DE LA CONCEPCION, CADIZ')]: [36.1680, -5.3480] };
    rows = ${JSON.stringify([T('1/00/20', 'EACL', 'Sede Algeciras', { provincia: 'CADIZ', poblacion: 'ALGECIRAS', fVisita: 'FECHA' })]).replace('FECHA', f)};`, cr);
  const linea = T('1/00/21', 'XXX-CA', 'Sede La Línea', { provincia: 'CADIZ', poblacion: 'LA LINEA DE LA CONCEPCION' });
  const rc = cr.recomendar(linea, new Date());
  igual('cercanía: propone al que ya va cerca otro día', rc[0].op + ' ' + (rc[0].cerca && rc[0].cerca.km) + ' km ' + (rc[0].cerca && rc[0].cerca.f), 'EACL 10 km ' + f);
  vm.runInContext('geoCache = {}', cr);
  igual('cercanía: sin coordenadas no inventa nada', cr.recomendar(linea, new Date()).find(x => x.op === 'EACL').cerca, null);
  vm.runInContext('rows = ' + antes, cr); }
igual('recomendado: Murcia propone a sus técnicos', cr.recomendar(T('1/00/7', 'XXX-MU', 'Tienda Murcia', { provincia: 'MURCIA', poblacion: 'MURCIA' }), new Date(2026, 9, 13, 12)).map(x => x.op).sort(), ['GAS', 'RUFB']);
vm.runInContext("poolOpsDesc = { 'XXX-MU': 'PENDIENTE ASIGNAR MURCIA', 'XXX-RARO': 'PENDIENTE ASIGNAR' };", cr);
igual('comodines: zona por el nombre en ATGO', [cr.zonaPool({ operario: 'XXX-MU', provincia: '' }), cr.zonaComodin('XXX-RARO'), cr.zonaPool({ operario: 'XXX-SVQ' })], ['MURCIA', null, 'SEVILLA/HUELVA']);
vm.runInContext("poolOpsDesc = { 'XXX-0GALIC2': 'PENDIENTE ASIGNAR GALICIA-2', 'XXX-0GUIPUZ': 'PENDIENTE ASIGNAR GUIPUZKOA', 'XXX-0MURCIA': 'PENDIENTE ASIGNAR MURCIA_ALICANTE', 'XXX-0SANSEB': 'PENDIENTE ASIGNAR PAIS VASCO_RIOJA', 'XXX-0LEON': 'PENDIENTE ASIGNAR LEÓN', 'XXX-LP': 'PENDIENTE ASIGNAR LAS PALMAS' };", cr);
igual('comodines reales de ATGO', ['XXX-0GALIC2', 'XXX-0GUIPUZ', 'XXX-0MURCIA', 'XXX-0SANSEB', 'XXX-0LEON', 'XXX-LP'].map(op => cr.zonaComodin(op)), ['GALICIA', 'NORTE', 'MURCIA', 'NORTE', 'CASTILLA Y LEÓN', null]);
// Bolsa de Sevilla con tickets de otra provincia de DSP1, y sede genérica: el sitio real sale del hilo
igual('bolsa de Sevilla: manda la provincia si es otra zona del mismo DSP', [cr.zonaPool({ operario: 'XXX-SVQ', provincia: 'CORDOBA', poblacion: 'PUENTE GENIL' }), cr.zonaPool({ operario: 'XXX-SVQ', provincia: 'BADAJOZ', poblacion: 'VILLAN. DE LA SERENA' }), cr.zonaPool({ operario: 'XXX-SVQ', provincia: 'SEVILLA', poblacion: 'ECIJA' }), cr.zonaPool({ operario: 'XXX-SVQ', provincia: 'MADRID', poblacion: 'GETAFE' })],
  ['CÓRDOBA/JAÉN', 'EXTREMADURA', 'SEVILLA/HUELVA', 'SEVILLA/HUELVA']);
{ const gen = { key: '9/00/1', operario: 'XXX-SVQ', descSede: 'CENTROS COMERCIALES CARREFOUR, S.A.', descCliente: 'CENTROS COMERCIALES CARREFOUR, S.A.', provincia: 'MADRID', poblacion: 'SAN SEBAST. DE LOS REYES' };
  vm.runInContext(`hilos = { '9/00/1': { at: 1, items: [{ ts: 1, t: 'INSTALACIÓN RENOVE Avda. de Utrera s/n Los Palacios y Villafranca 01/07/2026' }] }, '9/00/2': { at: 1, items: [{ ts: 1, t: '[SM] Apertura de incidencia Cod. centro:0126 LUCENA' }, { ts: 2, t: 'Código centro/plataforma/sede: 00T4' }] } };
    rows = ${JSON.stringify([{ key: '9/00/5', operario: 'JCGM', descSede: '00T4-PUENTE GENIL-MiniHiper', descCliente: 'CARREFOUR', provincia: 'CORDOBA', poblacion: 'PUENTE GENIL' }])};`, cr);
  igual('sede genérica: pueblo del hilo, no la calle', [cr.sedeGenerica(gen), cr.zonaPool(gen), cr.poblacionDe(gen)], [true, 'SEVILLA/HUELVA', 'los palacios y villafranca']);
  const gen2 = { ...gen, key: '9/00/2', descSede: 'CARREFOUR', descCliente: 'CARREFOUR' };
  igual('sede genérica: el código de centro de otra incidencia manda sobre el pueblo', [cr.lugarHilo(gen2).pob, cr.zonaPool(gen2)], ['puente genil', 'CÓRDOBA/JAÉN']);
  igual('sede genérica: sin hilo no usa la provincia de la oficina central', [cr.zonaPool({ ...gen, key: '9/00/3' }), cr.sedeKey(gen) === cr.sedeKey({ ...gen, key: '9/00/3' })], ['SEVILLA/HUELVA', false]);
  vm.runInContext('hilos = {}; rows = [];', cr); }
igual('Extremadura: MLOR primero y apoyo de Sevilla', (r => [r[0].op, ['DSG', 'ACAB', 'CLH', 'JGAM'].every(op => r.some(x => x.op === op && x.apoyo))])(cr.recomendar({ key: '9/00/4', operario: 'XXX-SVQ', estado: 'PRESENCIAL', descSede: 'Carrefour Villanueva', descCliente: 'CARREFOUR', provincia: 'BADAJOZ', poblacion: 'VILLAN. DE LA SERENA' }, new Date(2026, 9, 13, 12))), ['MLOR', true]);
igual('cierre: estados que cuentan como terminada', ['CERRADO', 'Puesto operativo', 'PTO. OPERATIVO PTE. ACEPTACIÓN PRESUPUESTO', 'EN FABRICANTE', 'PRESENCIAL'].map(e => cr.esCierre(e)), [true, true, true, false, false]);

// ---- Progreso del día: solo cuenta el técnico asignado (el soporte remoto también "inicia" tickets) ----
const cp = {}; vm.createContext(cp);
vm.runInContext([extraer(app, 'function cleanInitials('), extraer(dia, 'function isoHoy('), extraer(dia, 'function progresoHilo('), 'let hilos = {};'].join('\n'), cp);
const ahora = Date.now(), hilo = items => vm.runInContext('hilos = ' + JSON.stringify({ k: { at: ahora, items } }), cp);
hilo([{ ts: ahora - 3600000, t: 'El usuario MAAP ha iniciado el ticket' }]);
igual('progreso: inicio del soporte remoto no cuenta', cp.progresoHilo('k', 'EACL'), null);
hilo([{ ts: ahora - 3600000, t: 'El usuario MAAP ha iniciado el ticket' }, { ts: ahora - 1800000, t: 'El usuario EACL ha iniciado el ticket' }]);
igual('progreso: inicio del técnico = en curso', cp.progresoHilo('k', 'EACL').k, 'c');
hilo([{ ts: ahora - 1800000, t: 'El usuario EACL ha iniciado el ticket' }, { ts: ahora - 600000, t: 'El usuario EACL ha finalizado el ticket' }]);
igual('progreso: finalizado por el técnico', cp.progresoHilo('k', 'EACL').k, 'd');
hilo([{ ts: ahora - 86400000 * 2, t: 'El usuario EACL ha finalizado el ticket' }]);
igual('progreso: lo de otros días no cuenta', cp.progresoHilo('k', 'EACL'), null);

// ---- Perfiles: lista matriz, migración, cambios del usuario y selector de técnicos ----
const bloquePerfiles = app.slice(app.indexOf('const PERFILES'), app.indexOf('const PERFIL = perfilCfg.activo;'));
function perfilesCon(guardado) {
  const almacen = guardado ? { dispatcher_perfiles_v1: JSON.stringify(guardado) } : {};
  const c = { lsGet: (k, d) => (almacen[k] ? JSON.parse(almacen[k]) : d), lsSet: (k, v) => { almacen[k] = JSON.stringify(v); return true; } }; vm.createContext(c);
  vm.runInContext(extraer(app, 'const ZONAS_BASE') + '\n' + bloquePerfiles + '\nthis.cfg = perfilCfg; this.def = perfilesPorDefecto(); this.zb = ZONAS_BASE;', c);
  return { cfg: c.cfg, def: c.def, zb: c.zb, guardado: almacen.dispatcher_perfiles_v1 && JSON.parse(almacen.dispatcher_perfiles_v1) };
}
const cuenta = t => Object.fromEntries(Object.entries(t).map(([p, l]) => [p, l.length]));
const nuevo = perfilesCon(null);
igual('perfiles: lista matriz en un equipo nuevo', cuenta(nuevo.cfg.tecs), { DSP1: 21, DSP2: 16, DSP3: 10, DSP4: 18, DSP5: 5, COORD: 70 });
igual('perfiles: DSP2 con Murcia y Cataluña', ['RUFB', 'GAS', 'JHT', 'OALC'].every(op => nuevo.cfg.tecs.DSP2.includes(op)) && !nuevo.cfg.tecs.DSP2.includes('DSG'), true);
const viejo = perfilesCon({ activo: 'DSP2', inicial1: true, tecs: { DSP1: ['AMRG', 'DSG', 'ZZZ1'], DSP2: ['RUFB'], DSP3: [], DSP4: [], DSP5: [], COORD: [] } });
igual('perfiles: los antiguos pasan una vez a la matriz', [cuenta(viejo.cfg.tecs).DSP2, viejo.cfg.tecs.DSP1.includes('ZZZ1'), viejo.cfg.activo, viejo.guardado.matriz1], [16, false, 'DSP2', true]);
const propio = { activo: 'DSP3', matriz1: true, tecs: { ...nuevo.def, DSP3: ['ADGG', 'NUEVO1'] } };
igual('perfiles: tras la migración se respetan tus cambios (quitar y añadir)', perfilesCon(propio).cfg.tecs.DSP3.slice().sort(), ['ADGG', 'NUEVO1']);
const conNuevo = perfilesCon({ ...propio, conocidos: nuevo.def.DSP1.filter(op => op !== 'DSG') });
igual('perfiles: un técnico nuevo en el código entra en su perfil y en COORD', [conNuevo.cfg.tecs.DSP1.filter(x => x === 'DSG').length, conNuevo.cfg.tecs.COORD.filter(x => x === 'DSG').length], [1, 1]);
igual('perfiles: restablecer = lista matriz', cuenta(perfilesCon(propio).def), { DSP1: 21, DSP2: 16, DSP3: 10, DSP4: 18, DSP5: 5, COORD: 70 });
const so = { esc: s => String(s), plural: (n, w) => n + ' ' + w + (n === 1 ? '' : 's') }; vm.createContext(so);
vm.runInContext(extraer(panel, 'function opcionesTecnico(') + `
  const PERFILES = ['DSP1','DSP2','COORD'], PERFIL = 'DSP1', TECNICOS = ['DSG','ACAB'], TODOS_OPS = ['AMRG','DSG','ACAB','RUFB','GAS'];
  const perfilCfg = { tecs: { DSP1: ['AMRG','DSG','ACAB'], DSP2: ['RUFB','GAS'], COORD: TODOS_OPS } };
  function recExtra() { return ''; } function dispatcherOps() { return ['AMRG']; } let bajasPrueba = []; function enBaja(op) { return bajasPrueba.includes(op); } function noDisponible(op) { return enBaja(op); }`, so);
const selHtml = so.opcionesTecnico([{ op: 'ACAB', carga: 0 }], 'RUFB', false);
const valores = [...selHtml.matchAll(/value="([^"]*)"/g)].map(m => m[1]);
igual('selector: todos los técnicos de todos los perfiles, una vez cada uno', valores.slice().sort(), ['ACAB', 'AMRG', 'DSG', 'GAS', 'RUFB']);
igual('selector: el recomendado primero y el elegido marcado', [valores[0], /value="RUFB" selected/.test(selHtml), /optgroup label="Técnicos de DSP2"/.test(selHtml)], ['ACAB', true, true]);

// ---- Nómina: altas, cambios de zona y bajas ----
const conAlta = perfilesCon({ ...propio, tecs: nuevo.def, conocidos: nuevo.def.COORD, nomina: { NUEVO9: { z: 'MURCIA', alta: true } } });
igual('nómina: un alta con zona entra en su zona, su DSP y COORD', [conAlta.zb.find(z => z.nombre === 'MURCIA').ops.includes('NUEVO9'), conAlta.cfg.tecs.DSP2.includes('NUEVO9'), conAlta.cfg.tecs.COORD.includes('NUEVO9'), conAlta.def.DSP2.includes('NUEVO9')], [true, true, true, true]);
const conMovido = perfilesCon({ ...propio, tecs: nuevo.def, conocidos: nuevo.def.COORD, nomina: { DSG: { z: '', dsp: 'DSP3' }, LGV: { z: 'MÁLAGA' } } });
igual('nómina: cambiar de zona o dejarlo sin zona cambia la lista matriz', [conMovido.def.DSP1.includes('DSG'), conMovido.def.DSP3.includes('DSG'), conMovido.zb.find(z => z.nombre === 'MÁLAGA').ops.includes('LGV'), conMovido.zb.find(z => z.nombre === 'GRANADA').ops.includes('LGV'), conMovido.def.COORD.length], [false, true, true, false, 70]);
vm.runInContext("bajasPrueba = ['EACL']", cr);
igual('nómina: un técnico de baja no se recomienda', cr.recomendar(pool, new Date(2026, 9, 13, 12)).some(x => x.op === 'EACL'), false);
vm.runInContext("bajasPrueba = []", cr);
vm.runInContext("bajasPrueba = ['GAS', 'RUFB']", so);
const selBaja = [...so.opcionesTecnico([], 'RUFB', false).matchAll(/value="([^"]*)"/g)].map(m => m[1]);
igual('nómina: el de baja no sale en el selector (salvo si ya es el elegido)', [selBaja.includes('GAS'), selBaja.includes('RUFB')], [false, true]);

// ---- Incidencias: orden por estado dentro de cada técnico ----
const coe = {}; vm.createContext(coe);
vm.runInContext([extraer(app, 'function norm('), extraer(app, 'const ESTADOS'), extraer(app, 'function ordenEstado(')].join('\n'), coe);
igual('orden por estado: PRESENCIAL antes que FUERA DE MANTENIMIENTO y ESCALADO; desconocidos al final', ['ESCALADO TIER1', 'OTRO', 'presencial', 'FUERA DE MANTENIMIENTO'].sort((a, b) => coe.ordenEstado(a) - coe.ordenEstado(b)), ['presencial', 'FUERA DE MANTENIMIENTO', 'ESCALADO TIER1', 'OTRO']);

// ---- Reincidencias: identificar el equipo ----
const ceq = {}; vm.createContext(ceq);
vm.runInContext([extraer(panel, 'const EQUIPO_PAL'), extraer(panel, 'function equipoDe(')].join('\n'), ceq);
const eqId = (t, el) => (ceq.equipoDe(t, el) || {}).id || null;
igual('equipo: IT de la balanza en el texto', eqId('No pesa la balanza IT40512 de charcutería'), 'IT40512');
igual('equipo: el IT del texto y el elemento de ATGO son el mismo equipo', [eqId('', '40512'), eqId('', 'IT40512')], ['IT40512', 'IT40512']);
igual('equipo: caja y aparato', [eqId('Falla la impresora de la caja 131'), eqId('Caja 12: no lee la pistola'), eqId('caja nº 7 bloqueada')], ['CAJA131|impresora', 'CAJA12|escáner', 'CAJA7']);
igual('equipo: sin datos no hay equipo', eqId('No funciona el wifi de la tienda'), null);

// ---- Errores de ATGO al guardar: solo un 401 es sesión caducada ----
const cer = {}; vm.createContext(cer);
vm.runInContext(extraer(leer('edicion.js'), 'function errorAtgo('), cer);
const tipoErr = s => { const t = cer.errorAtgo(s); return /sesión de ATGO ha caducado/.test(t) ? 'sesion' : /\(400\)/.test(t) ? '400' : /\(403\)/.test(t) ? '403' : 'otro'; };
igual('errores ATGO: 400 con «fechaCaducidad» en el detalle no es sesión caducada', tipoErr('ATGO respondió 400: Bad Request · Failed to convert fechaCaducidad'), '400');
igual('errores ATGO: 401, 403 y sin token', [tipoErr('ATGO respondió 401: Unauthorized'), tipoErr('ATGO respondió 403: Forbidden'), tipoErr('la sesión de ATGO ha caducado: vuelve a iniciar sesión')], ['sesion', '403', 'sesion']);

// ---- Vacaciones: no disponible solo dentro de sus fechas ----
const cvac = { perfilCfg: { nomina: { DSG: { vac: [{ d: '2026-10-20', h: '2026-10-24' }] }, ACAB: { baja: true } } } }; vm.createContext(cvac);
vm.runInContext([extraer(app, 'function cleanInitials('), extraer(dia, 'function isoHoy('), extraer(app, 'function enBaja('), extraer(app, 'function vacacionesDe('), extraer(app, 'function noDisponible(')].join('\n'), cvac);
igual('vacaciones: dentro, en los extremos y fuera de las fechas', [19, 20, 24, 25].map(d => cvac.noDisponible('DSG', new Date(2026, 9, d, 12))), [false, true, true, false]);
igual('vacaciones: la baja cuenta siempre', cvac.noDisponible('ACAB', new Date(2026, 9, 1, 12)), true);

// ---- COORD: FUERA DE MANTENIMIENTO no cuenta para caducadas ----
const csla = {}; vm.createContext(csla);
vm.runInContext([extraer(app, 'function norm('), extraer(leer('coord.js'), 'const ESTADOS_SIN_SLA'), extraer(leer('coord.js'), 'function sinSla(')].join(String.fromCharCode(10)), csla);
igual('COORD: fuera de mantenimiento sin SLA; presencial y escalado sí', ['FUERA DE MANTENIMIENTO', 'Fuera de mantenimiento', 'PRESENCIAL', 'ESCALADO TIER1'].map(e => csla.sinSla({ estado: e })), [true, true, false, false]);

// ---- Proyecto de cada incidencia (atgo-sync) ----
const cpr = {}; vm.createContext(cpr);
vm.runInContext(extraer(leer('atgo-sync.js'), 'function proyectoDe('), cpr);
igual('proyecto: numProy o codProyecto; vacío o NULL = sin proyecto', [cpr.proyectoDe({ numProy: 1234 }), cpr.proyectoDe({ codProyecto: ' P-7 ' }), cpr.proyectoDe({ numProy: 'NULL' }), cpr.proyectoDe({})], ['1234', 'P-7', null, null]);

// ---- Mi día: conflictos sede-técnicos ----
const csFila = (key, op, sede, f, extra) => T(key, op, sede, { fVisita: f, domicilio: 'Calle ' + sede, ...(extra || {}) });
vm.runInContext('rows = ' + JSON.stringify([
  csFila('9/00/1', 'DSG', 'SEDE A', '20/10/2026'), csFila('9/00/2', 'ACAB', 'SEDE A', '22/10/2026'),           // dos técnicos, días distintos
  csFila('9/00/3', 'LGV', 'SEDE B', '19/10/2026'), csFila('9/00/4', 'ADJC', 'OTRO NOMBRE', '19/10/2026', { domicilio: 'Calle SEDE B' }),   // misma dirección, mismo día
  csFila('9/00/5', 'JVR', 'SEDE C', '19/10/2026'), csFila('9/00/6', 'JVR', 'SEDE C', '20/10/2026'),            // mismo técnico: no es conflicto
  csFila('9/00/7', 'EACL', 'SEDE D', '19/10/2026'), csFila('9/00/8', 'AAR', 'SEDE D', '19/10/2026', { estado: 'EN FABRICANTE' }),          // el otro no está en PRESENCIAL
  csFila('9/00/9', 'AMRG', 'SEDE E', ''), csFila('9/00/10', 'DSJ', 'SEDE E', '19/10/2026')                     // el dispatcher no cuenta
]), cr);
igual('conflictos sede: solo dos técnicos en PRESENCIAL, el mismo día primero', JSON.parse(JSON.stringify(cr.conflictosSede().map(c => [c.ops.slice().sort().join(), c.mismoDia]))), [['ADJC,LGV', ['19/10/2026']], ['ACAB,DSG', []]]);

// ---- Incidencias: orden por fecha de visita dentro de cada estado ----
const cov = {}; vm.createContext(cov);
vm.runInContext([extraer(leer('dia.js'), 'function parseEs('), extraer(app, 'function horaMin('), extraer(app, 'function ordenVisita(')].join(String.fromCharCode(10)), cov);
const vis = (fVisita, desdeHora) => ({ fVisita, desdeHora: desdeHora || '' }), hoyOv = cov.parseEs('10/11/2026').getTime();
igual('orden visita: próximas primero; luego sin fecha; al final las pasadas',
  [vis('06/11/2026'), vis(''), vis('24/11/2026'), vis('19/10/2026'), vis('10/11/2026', '12:00'), vis('11/11/2026'), vis('10/11/2026', '08:00')].sort((a, b) => cov.ordenVisita(a, b, hoyOv)).map(x => (x.fVisita.slice(0, 5) || 'sin') + (x.desdeHora ? ' ' + x.desdeHora : '')),
  ['10/11 08:00', '10/11 12:00', '11/11', '24/11', 'sin', '06/11', '19/10']);

// ---- Despacho móvil ----
{
  const sinCr = s => s.replace(/\r\n/g, '\n'), cripto = require('crypto'), mov = sinCr(leer('movil.js')), f = JSON.parse(leer('movil.firma.json')), bg = leer('extension/background.js');
  const jwk = JSON.parse(/const CLAVE_SYNC = (\{[^}]+\})/.exec(bg)[1].replace(/(\w+):/g, '"$1":').replace(/'/g, '"'));
  igual('movil.js publicado tiene firma válida', cripto.verify('sha256', Buffer.from('despacho-movil|' + f.v + '|' + mov), { key: cripto.createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(f.firma, 'base64')), true);
  igual('la firma del móvil es de su versión', mov.includes("MOVIL_VERSION = '" + f.v + "'"), true);
  igual('el móvil solo tiene tres llamadas a ATGO (leer, guardar ficha y estado/comentario) y una al servidor (técnicos)', mov.split('fetch(').length - 1, 4);
  igual('la llamada al servidor solo pide /equipos con la clave del servidor, nunca el token de ATGO', (x => x.split('fetch(').length === 2 && x.includes("'/equipos'") && x.includes("'Bearer ' + sv.c") && !x.includes('token(') && !/method\s*:/.test(x))(extraer(mov, 'function cargarEquipos(')), true);
  igual('el móvil solo escribe con PUT (ficha y estado) y POST (comentario)', (mov.match(/method\s*:\s*'[A-Z]+'/g) || []).join(), "method: 'PUT',method: 'PUT',method: 'POST'");
  igual('el móvil no hace PATCH ni DELETE', /['"](PATCH|DELETE)['"]|XMLHttpRequest|sendBeacon/.test(mov), false);
  igual('el estado solo se cambia desde ponerEstado y el POST solo comenta el hilo', mov.split("'/api/v1/atgo/incidencias/cambiar-estado/'").length - 1 === 1 && extraer(mov, 'const ponerEstado =').includes("'/api/v1/atgo/incidencias/cambiar-estado/'") && extraer(mov, 'const comentarHilo =').includes("method: 'POST'") && (mov.match(/method: 'POST'/g) || []).length === 1, true);
  igual('estado y comentario solo van a sus dos destinos de ATGO', (x => x.includes('destino no permitido') && x.includes('cambiar-estado') && x.includes('hilo') && x.split('fetch(').length === 2)(extraer(mov, 'function escribirAtgo(')), true);
  igual('estado y comentario se comprueban leyendo ATGO después', (x => x.includes("leer('/incidencias/'") && x.includes('leerHilo(k)'))(extraer(mov, 'function estadoYComentario(')), true);
  igual('el móvil solo guarda fichas con la réplica del PC', (mov.match(/guardarFicha\([^)]/g) || []).every(x => x === 'guardarFicha(u') && mov.split('guardarFicha(urlGuardado(').length - 1 === 2, true);
  igual('el móvil solo guarda en una ficha de incidencia', (x => x.includes('atgo') && x.includes('incidencias') && x.includes('destino no permitido'))(extraer(mov, 'async function guardarFicha(')), true);
  igual('el móvil no envía el token a otro sitio', (mov.match(/https?:\/\/[^'"\s)]+/g) || []).every(u => /atgo\.tier1\.es|google\.com\/maps|wa\.me/.test(u) || /^https:\/\/…/.test(u)), true);
  igual('desde ATGO el servidor solo da /equipos', (x => x.indexOf("ruta === '/equipos'") > 0 && x.indexOf("ruta === '/equipos'") < x.indexOf("origen === 'https://atgo.tier1.es') return responder(403") && x.indexOf("origen === 'https://atgo.tier1.es') return responder(403") < x.indexOf("ruta === '/estado'"))(leer('servidor/motor.mjs')), true);
  const copias = [['f', 'atgo-sync.js', 'function urlGuardado('], ['l', 'atgo-sync.js', 'const CAMPOS_SISTEMA ='], ['f', 'atgo-sync.js', 'function compararFichas('], ['f', 'app.js', 'function norm('], ['f', 'app.js', 'function cleanInitials('], ['f', 'app.js', 'function horaMin('], ['f', 'app.js', 'function esPresencial('], ['f', 'app.js', 'function colorFor('], ['f', 'app.js', 'function ordenVisita('], ['f', 'app.js', 'function ordenEstado('], ['f', 'dia.js', 'function parseEs('], ['f', 'dia.js', 'function esCierre('], ['f', 'herramientas.js', 'function fechasEnTexto('], ['f', 'herramientas.js', 'function caducidadHiloCalc('], ['f', 'herramientas.js', 'function cadNivel('], ['f', 'herramientas.js', 'function zonaDeTexto('], ['f', 'atgo-sync.js', 'function proyectoDe('], ['f', 'atgo-sync.js', 'function mapTicket(']];
  copias.forEach(([, a, c]) => { const o = extraer(sinCr(leer(a)), c), m = extraer(mov, c); igual('móvil igual que ' + a + ': ' + c, m === o, true); });
  const bloque = (s, c) => { const i = s.indexOf(c), m = /[\]}];(?=[ \t]*(\/\/[^\n]*)?\n)/.exec(s.slice(i)); return s.slice(i, i + m.index + 2); };
  [['app.js', 'const ZONAS_BASE ='], ['app.js', 'const ESTADO_COLOR ='], ['app.js', 'const ESTADOS ='], ['app.js', 'const PALETTE ='], ['panel.js', 'const POOL_ZONA ='], ['dia.js', 'const HILO_SISTEMA ='], ['dia.js', 'const ESTADOS_CIERRE =']].forEach(([a, c]) => igual('móvil igual que ' + a + ': ' + c, bloque(mov, c) === bloque(sinCr(leer(a)), c), true));
  ['const PROV_ZONA =', 'const PROV_RE =', 'const CAD_RE =', 'const MESES ='].forEach(c => igual('móvil igual que herramientas.js: ' + c, extraer(mov, c) === extraer(sinCr(leer('herramientas.js')), c), true));
  igual('la app Android usa la misma clave pública', /CLAVE = \{[^}]+\}/.exec(leer('android/assets/cargador.js'))[0].replace(/^CLAVE = /, '').replace(/\s/g, '') === /CLAVE_SYNC = (\{[^}]+\})/.exec(bg)[1].replace(/\s/g, ''), true);
  igual('la app Android solo deja dentro ATGO', /"atgo\.tier1\.es"\.equals\(u\.getHost\(\)\)/.test(leer('android/java/es/despacho/movil/MainActivity.java')) && !/addJavascriptInterface/.test(leer('android/java/es/despacho/movil/MainActivity.java')), true);
  {
    const cx = vm.createContext({}); vm.runInContext(extraer(mov, 'const CAMBIO_RE =') + '\n' + extraer(mov, 'function cambioDe('), cx);
    const de = s => JSON.stringify(vm.runInContext('cambioDe(' + JSON.stringify(s) + ')', cx));
    igual('Actividad: lee el cambio de estado del hilo', de('El ticket ha cambiado del estado PRESENCIAL al estado CERRADO PTE. PRESUPUESTO'), JSON.stringify({ de: 'PRESENCIAL', a: 'CERRADO PTE. PRESUPUESTO' }));
    igual('Actividad: ignora los demás mensajes', de('El usuario ACAB ha finalizado el ticket'), 'null');
    igual('Actividad: la prueba temporal ya no está', /pruebaActividad|Probar Actividad/.test(mov), false);
  }
  igual('móvil excluye los cerrados en Incidencias', /esCerrado = e => \/cerrad\/i/.test(mov) && /!esCerrado\(r\.estado\)/.test(mov), true);
  igual('móvil usa los mismos estados que la sincronización', /const ESTADOS_ATGO = (\[[^\]]+\])/.exec(mov)[1], /const ESTADOS = (\[[^\]]+\])/.exec(sinCr(leer('atgo-sync.js')))[1]);
}

// ---- Primera visita resuelta ----
{
  const an = leer('analisis.js'), m = vm.createContext({ hilos: {}, reincidencias: () => ({}), isoHoy: d => d.toISOString().slice(0, 10) });
  vm.runInContext([extraer(an, 'function primeraVisitaOk('), extraer(an, 'function primeraVisitaResumen(')].join('\n'), m);
  const ok = (c, idx) => vm.runInContext('primeraVisitaOk(' + JSON.stringify(c) + ',' + JSON.stringify(idx || {}) + ')', m);
  igual('1ª visita: sin fecha de visita no cuenta', ok({ key: 'a' }), null);
  igual('1ª visita: cerrada sin más, resuelta', ok({ key: 'a', fVisita: '01/11/2026', reg: 1 }), true);
  igual('1ª visita: el mismo equipo volvió a abrirse', ok({ key: 'a', fVisita: '01/11/2026', reg: 10 }, { a: { otros: [{ ts: 20 }] } }), false);
  igual('1ª visita: una anterior del mismo equipo no le resta', ok({ key: 'a', fVisita: '01/11/2026', reg: 10 }, { a: { otros: [{ ts: 5 }] } }), true);
  m.hilos.a = { items: [{ ts: Date.UTC(2026, 10, 1, 10), t: 'El usuario X ha iniciado el ticket' }, { ts: Date.UTC(2026, 10, 3, 10), t: 'El usuario X ha iniciado el ticket' }] };
  igual('1ª visita: iniciado en dos días distintos', ok({ key: 'a', fVisita: '01/11/2026' }), false);
  igual('los informes de COORD están en el arranque de la caché', leer('sw.js').includes("./analisis.js") && leer('index.html').includes('analisis.js'), true);
}

// ---- Nueva incidencia ----
{
  const altaSrc = leer('alta.js'), sync = leer('atgo-sync.js');
  const ctxAlta = vm.createContext({});
  vm.runInContext([extraer(altaSrc, 'function altaFaltan('), extraer(altaSrc, 'function altaHorasError(')].join('\n'), ctxAlta);
  const base = { cliente: { v: 'C' }, sede: { v: 1 }, severidad: '2', ref: 'T1 · título', desde: '', hasta: '', fecha: '' };
  const faltan = o => ctxAlta.altaFaltan({ ...base, ...o }).map(x => x[0]).join();
  igual('Alta: con cliente, sede, severidad y referencia no falta nada', faltan({}), '');
  igual('Alta: exige cliente, sede, severidad y referencia', faltan({ cliente: null, sede: null, severidad: '', ref: '  ' }), 'al-cliente,al-sede,al-severidad,al-ref');
  igual('Alta: horas sin fecha dan error', !!ctxAlta.altaHorasError({ ...base, desde: '09:00' }), true);
  igual('Alta: hora de fin anterior da error', !!ctxAlta.altaHorasError({ ...base, fecha: '2026-11-20', desde: '11:00', hasta: '09:00' }), true);
  igual('Alta: horas correctas sin error', ctxAlta.altaHorasError({ ...base, fecha: '2026-11-20', desde: '09:00', hasta: '11:00' }), '');
  igual('Alta: el formulario no tiene Actuación', /al-act|codAct|>Actuaci/.test(altaSrc), false);
  igual('Alta: un mismo envío nunca crea dos tickets', /altasUsadas\.has\(m\.id\)\) return;/.test(sync), true);
  igual('Alta: una sola llamada de creación', sync.split("/incidencias/alta'").length - 1, 1);
  igual('Alta: Estado muestra todos los estados, no solo los iniciales', /rutaEstados = \(\) => '\/estados'/.test(sync), true);
  igual('Alta: cada consulta del cliente tiene tiempo máximo', /ctrl\.abort\(\), ALTA_DATOS_MS/.test(sync), true);
  igual('Alta: solo se aceptan filas que confirman su cliente', /const delCliente = x => x\.codCli != null \? altaIgual\(x\.codCli, cli\) : x\.desCli != null/.test(sync), true);
  igual('Alta: las sedes no salen de los elementos', /elemento\?size=/.test(sync), false);
  igual('Alta: sin consultas que ATGO no resuelve', /sede\?size=/.test(sync), false);
  {
    const sw = leer('sw.js'), nav = sw.slice(sw.indexOf("req.mode === 'navigate'"), sw.indexOf('Actualización completa'));
    igual('La página sale de la caché de su versión antes que de la red', nav.indexOf('cache.match') > -1 && nav.indexOf('cache.match') < nav.indexOf('fetch('), true);
    igual('El registro de errores se activa en el primer archivo', leer('dia.js').includes("window.addEventListener('error'") && !leer('ajustes.js').includes("window.addEventListener('error'"), true);
  }
  {
    const m = vm.createContext({ lsGet: () => ({}), lsSet: () => true });
    vm.runInContext([extraer(altaSrc, 'function altaRecordarEn('), extraer(altaSrc, 'function altaGuardarMemoria('), 'var ALTA_MEM_CLIENTES = 300, ALTA_MEM_KEY = "k", guardado = null; lsSet = function (k, v) { guardado = v; };', extraer(altaSrc, 'function altaAprender(')].join('\n'), m);
    m.lsGet = () => ({});
    vm.runInContext("altaAprender([{codCli:'C1',idSede:1,sedeTicket:'A',numProy:9,codProy:'P',desProy:'D'},{idSede:2,sedeTicket:'SIN CLIENTE'},{codCli:'C2',idSede:3,sedeTicket:'B'}])", m);
    igual('Alta: la memoria separa por cliente y descarta filas sin cliente', JSON.stringify([Object.keys(m.guardado).sort(), Object.keys(m.guardado.C1.sedes), Object.keys(m.guardado.C2.sedes), m.guardado.C1.proyectos['9'].l]), '[["C1","C2"],["1"],["3"],"9 - P - D"]');
  }
  igual('Alta: la sincronización anuncia la capacidad', /caps: \[[^\]]*'alta'/.test(sync), true);
}

// ---- Revisión de la mañana: qué hizo el técnico desde el día de la visita ----
const crv = { hilos: {}, tkey: r => r.key }; vm.createContext(crv);
vm.runInContext([extraer(leer('dia.js'), 'function parseEs('), extraer(app, 'function cleanInitials('), extraer(leer('ajustes.js'), 'function huellaVisita(')].join(String.fromCharCode(10)), crv);
const hiloRv = (...it) => { crv.hilos.k = { items: it.map(([d, t]) => ({ ts: new Date(2026, 10, d, 10).getTime(), t })) }; };
const rRv = { key: 'k', operario: 'DSG', fVisita: '05/11/2026' };
hiloRv([5, 'El usuario DSG ha iniciado el ticket']); igual('revisión: iniciada sin finalizar', crv.huellaVisita(rRv), 'c');
hiloRv([5, 'El usuario DSG ha iniciado el ticket'], [6, 'El usuario DSG ha finalizado el ticket']); igual('revisión: finalizada', crv.huellaVisita(rRv), 'd');
hiloRv([3, 'El usuario DSG ha iniciado el ticket'], [5, 'El usuario AMRG ha finalizado el ticket']); igual('revisión: ni lo anterior a la visita ni otro usuario cuentan', crv.huellaVisita(rRv), 'p');

// ---- Coherencia de configuración ----
const vSyncA = (leer('atgo-sync.js').match(/SYNC_VERSION = '([\d.]+)'/) || [])[1], vSyncP = (app.match(/SYNC_VERSION = '([\d.]+)'/) || [])[1];
igual('SYNC_VERSION igual en atgo-sync.js y app.js', vSyncA, vSyncP);
const opsSync = (leer('atgo-sync.js').match(/(?:const|let) OPERARIOS = \[([^\]]*)\]/) || [])[1].match(/'([A-Z]+)'/g).map(s => s.slice(1, -1)).sort();
const zb = app.slice(app.indexOf('const ZONAS_BASE'), app.indexOf('];', app.indexOf('const ZONAS_BASE')));
// atgo-sync.js lleva de respaldo solo los de DSP1 (zonas sin "dsp"); los demás perfiles los manda Despacho
const opsApp = [...new Set(zb.split(/\r?\n/).filter(l => /ops:\[/.test(l) && !/dsp:/.test(l)).flatMap(l => l.match(/ops:\[([^\]]*)\]/)[1].match(/'([A-Z]+)'/g).map(s => s.slice(1, -1))))].sort();
igual('DSP2–DSP5: zonas con su perfil', [...new Set((zb.match(/dsp:'(DSP\d)'/g) || []).map(x => x.slice(5, 9)))].sort(), ['DSP2', 'DSP3', 'DSP4', 'DSP5']);
igual('DSP1 en ZONAS_BASE (app.js) = OPERARIOS de respaldo (atgo-sync.js)', opsApp, opsSync);
const shell = leer('sw.js'), html = leer('index.html');
[...html.matchAll(/<script src="([a-z-]+\.js)"/g)].map(m => m[1]).forEach(js => igual('SHELL incluye ' + js, shell.includes("'./" + js + "'"), true));
const vSw = (shell.match(/despacho-v([\d.]+)/) || [])[1], vApp = (leer('ajustes.js').match(/APP_VERSION = '([\d.]+)'/) || [])[1];
igual('APP_VERSION (ajustes.js) = VERSION (sw.js)', vApp, vSw);
igual('sw.js guarda los archivos pidiéndolos al servidor (no a la caché del navegador)', /cache:\s*'reload'/.test(shell), true);

// ---- Coherencia del código ----
// Dos funciones globales con el mismo nombre se pisan sin avisar (pasó con fechaCorta): no puede haber ninguna
const scripts = [...html.matchAll(/<script src="([a-z-]+\.js)"/g)].map(m => m[1]), defs = {};
scripts.forEach(f => [...leer(f).matchAll(/^(?:async\s+)?function\s+([\w$]+)/gm)].forEach(m => { (defs[m[1]] = defs[m[1]] || []).push(f); }));
igual('sin funciones globales duplicadas', Object.entries(defs).filter(([, l]) => l.length > 1).map(([n, l]) => n + ': ' + l.join(', ')), []);
const nl = s => s.replace(/\r\n/g, '\n');
{
  const cripto = require('crypto'), web = nl(leer('atgo-sync.js')), bg = leer('extension/background.js'), f = JSON.parse(leer('atgo-sync.firma.json'));
  const vSync = c => (/const SYNC_VERSION = '([\d.]+)'/.exec(c) || [])[1], num = v => v.split('.').reduce((t, x) => t * 1000 + Number(x), 0);
  const jwk = JSON.parse(/const CLAVE_SYNC = (\{[^}]+\})/.exec(bg)[1].replace(/(\w+):/g, '"$1":').replace(/'/g, '"'));
  const clave = cripto.createPublicKey({ key: jwk, format: 'jwk' });
  const vale = codigo => cripto.verify('sha256', Buffer.from('despacho-sync|' + f.v + '|' + codigo), { key: clave, dsaEncoding: 'ieee-p1363' }, Buffer.from(f.firma, 'base64'));
  igual('atgo-sync.js publicado tiene firma válida', vale(web), true);
  igual('la firma es de la versión publicada', f.v, vSync(web));
  igual('una sincronización alterada no pasa la firma', vale(web + ' '), false);
  igual('la copia de la extensión no es más nueva que la web', num(vSync(nl(leer('extension/atgo-sync.js')))) <= num(vSync(web)), true);
  igual('la clave privada no está en el repositorio', /"d"\s*:/.test(leer('atgo-sync.firma.json')) || fs.existsSync(path.join(raiz, 'firma-atgo-sync.jwk')), false);
}
igual('los puentes de la extensión no descargan código', /\.src\s*=|importScripts|fetch\(/.test(leer('extension/puente-atgo.js') + leer('extension/puente-despacho.js')), false);
igual('el guardián solo descarga con su URL y comprueba la firma antes de usarlo', /\.src\s*=|importScripts/.test(leer('extension/background.js')) === false && /await firmaValida\(codigo, firma\)/.test(leer('extension/background.js')), true);
igual('los scripts no usan localStorage directamente salvo en lsGet/lsSet y el liberador de espacio', scripts.filter(f => !['dia.js', 'ajustes.js'].includes(f) && /localStorage\./.test(leer(f))), []);

// ---- Habilidades, ausencias parciales y visita después de caducar ----
const cn = { perfilCfg: { nomina: { TPV1: { hab: ['tpv'] }, MEDIO: { vac: [{ d: '2026-10-20', h: '2026-10-21', p: 'm' }] }, TODO: { vac: [{ d: '2026-10-20', h: '2026-10-21' }] } } } }; vm.createContext(cn);
vm.runInContext([extraer(app, 'function norm('), extraer(app, 'function cleanInitials('), extraer(leer('dia.js'), 'function isoHoy('), extraer(leer('dia.js'), 'function parseEs('), extraer(app, 'function enBaja('), extraer(app, 'function vacacionesDe('), extraer(app, 'function noDisponible('), extraer(app, 'function ausenciaParcial('), extraer(app, 'function habilidadesDe('), extraer(app, 'function habilidadOk('), extraer(leer('prioridades.js'), 'function visitaTrasCaducar('), 'let cadPrueba = null; function caducidad() { return cadPrueba; } function sinSla(r) { return !!r.sin; } this.setCad = v => { cadPrueba = v; };'].join('\n'), cn);
igual('habilidad: coincide con el tipo', cn.habilidadOk('TPV1', { tipo: 'TPV TÁCTIL' }), true);
igual('habilidad: no coincide', cn.habilidadOk('TPV1', { tipo: 'BALANZA' }), false);
igual('habilidad: sin anotar vale para todo', cn.habilidadOk('OTRO', { tipo: 'BALANZA' }), null);
const d20 = new Date(2026, 9, 20, 12);
igual('media jornada: sigue disponible', cn.noDisponible('MEDIO', d20), false);
igual('media jornada: se detecta', cn.ausenciaParcial('MEDIO', d20).p, 'm');
igual('día completo: no disponible', cn.noDisponible('TODO', d20), true);
cn.setCad({ ts: new Date(2026, 9, 20, 18).getTime() });
igual('visita al día siguiente de caducar', cn.visitaTrasCaducar({ fVisita: '21/10/2026' }), true);
igual('visita el mismo día que caduca', cn.visitaTrasCaducar({ fVisita: '20/10/2026' }), false);
igual('fecha que se va a poner', cn.visitaTrasCaducar({ fVisita: '' }, '2026-10-22'), true);
igual('fuera de mantenimiento no cuenta', cn.visitaTrasCaducar({ fVisita: '21/10/2026', sin: true }), false);

console.log(`${ok} correctas, ${ko} fallidas`);
process.exit(ko ? 1 : 0);
