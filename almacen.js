// ===== Almacén: stock en positivo de los almacenes de ATGO (solo consulta) y cruce con las incidencias =====
// Los datos los lee atgo-sync.js (enviarAlmacen) en la pestaña de ATGO o el servidor, y llegan con 'atgo-almacen'.
// Se guardan en IndexedDB (IDB, herramientas.js). Nada de esto escribe en ATGO.
// Usa utilidades de app.js, dia.js, panel.js y herramientas.js solo en tiempo de llamada.

const ALM_EDAD_MAX = 3 * 3600000;   // más antiguo: se pide de nuevo al abrir Almacén (el servidor lo refresca solo cada 3 h)
let ALM = null;                     // { at, alms: {cod: info}, lineas: [...], porArt: {codArt: [i]}, porOp: {op: [cod]} }
let almProg = null, almError = '', almPedidoAt = 0;
let almVer = { q: '', sel: '', todos: false, tipo: 'todo', cat: '', tec: '', orden: 'cat', asc: true, vista: '', rol: '', mm: '', piden: false, tkTodas: false, cbTodos: false };   // estado de la pantalla (no se guarda)

// ---- Categorías por el código del artículo (como se trabaja en la compañía) ----
const ALM_CATS = [['herra', 'Herramientas y vestuario'], ['crf', 'Onsite Carrefour'], ['bal', 'Balanzas'], ['vuela', 'Vuela · Guadalinfo'], ['vei', 'VEIASA · ITV'], ['amaya', 'Amaya'], ['otros', 'Otros']];
const ALM_CAT_LAB = Object.fromEntries(ALM_CATS);
const ALM_REP_TIT = 'Artículos con stock mínimo en ATGO que están por debajo: hay que reponerlos (hasta el máximo, si lo tiene)';
const ALM_CAT_TIT = { herra: 'HERRA…: van kit básico del técnico, pesas de calibración (PSA…) y ropa de trabajo (RL-…)', crf: 'CRF…: proyecto ONSITE Carrefour', bal: 'B…, E… y D…: balanzas Bizerba, Epelsa y Dibal', vuela: 'VUELA…: Puntos Vuela y Guadalinfo (técnicos de Andalucía, DSP1)', vei: 'VEI…: VEIASA, ITV de Andalucía (técnicos de Andalucía, DSP1)', amaya: 'AMAYA…: cliente Amaya, TPV y periféricos (técnicos de Andalucía, DSP1)', otros: 'El resto de códigos' };
const almAndalucia = () => typeof PERFIL === 'undefined' || PERFIL === 'DSP1';
function almCat(cod) {
  const c = String(cod || '').trim().toUpperCase();
  if (/^HERRA|^PSA\d|^RL-/.test(c)) return 'herra';
  if (/^CRF/.test(c)) return 'crf';
  // Puntos Vuela (y Guadalinfo), VEIASA y Amaya son clientes solo de Andalucía: su categoría solo la ve DSP1, que gestiona Andalucía
  if (/^VUELA/.test(c)) return almAndalucia() ? 'vuela' : 'otros';
  if (/^VEI/.test(c)) return almAndalucia() ? 'vei' : 'otros';
  if (/^AMAYA/.test(c)) return almAndalucia() ? 'amaya' : 'otros';
  // Bizerba (B + cifras), Epelsa (E + cifras) y Dibal (D…); ENG, EW o BP son licencias y cuotas, no balanzas
  if (/^[BE]\d|^D/.test(c)) return 'bal';
  return 'otros';
}

// ---- Familias de artículos (también sirven para el equipo averiado del ticket) ----
const ALM_FAMILIAS = [
  ['cables', 'Cables y alimentación', /\bCABLE|\bFUENTE|\bF\.?\s?A\.|ALIMENT|CARGADOR|TRANSFORMADOR|BATER|ADAPTADOR DE CORRIENTE/],
  ['impresion', 'Impresión', /IMPRESOR|CABEZAL|RODILLO|\bTM-?T?\d|\bZD\d|PAPEL|ETIQUET|TICKET|PLATEN/],
  ['lectura', 'Lectores y escáneres', /LECTOR|ESC[AÁ]NER|SCANNER|PISTOLA|MAGELLAN|GRYPHON|DATALOGIC|SYMBOL|\bDS\d|HONEYWELL|QUICKSCAN|\bCUNA/],
  ['pesaje', 'Balanzas', /BALANZA|B[AÁ]SCULA|C[EÉ]LULA|PESAD|\bPLATO/],
  ['cajon', 'Cajones', /CAJ[OÓ]N|BOMB[IÍ]N|LLAVE|MUELLE APERTURA|PORTAMONEDAS/],
  ['equipos', 'Equipos y pantallas', /\bPC\b|\bMINI\b|INTEL|\bI[3579]-|ORDENADOR|LAPTOP|PORT[AÁ]TIL|MONITOR|PANTALLA|\bTPV|TERMINAL|TABLET|\bPDA|CAPTURADOR|\bTC\d|\bMC\d|TECLADO|RAT[OÓ]N|PRODESK|ELITEDESK/],
  ['red', 'Red y comunicaciones', /SWITCH|ROUTER|\bAP-?\d|PUNTO DE ACCESO|WIFI|WI-FI|LATIGUILLO|RJ-?45|TEL[EÉ]FONO|YEALINK/],
  ['pago', 'Pago', /PIN ?PAD|DAT[AÁ]FONO|\bLANE|INGENICO|VERIFONE/],
];
const ALM_FAM_LAB = Object.fromEntries([...ALM_FAMILIAS.map(([k, l]) => [k, l]), ['otros', 'Otros']]);
function almFamilia(txt) { const t = String(txt || '').toUpperCase(); const f = ALM_FAMILIAS.find(([, , re]) => re.test(t)); return f ? f[0] : 'otros'; }
// Equipo averiado del ticket: el título y el motivo hablan de «pistola», «impresora de caja»… (otro vocabulario)
const TICKET_FAMILIAS = [
  ['pesaje', /BALANZA|B[AÁ]SCULA|NO PESA/], ['lectura', /PISTOLA|ESC[AÁ]NER|SCANNER|LECTOR|MAGELLAN|GRYPHON/], ['cajon', /CAJ[OÓ]N|PORTAMONEDAS/],
  ['pago', /PIN ?PAD|DAT[AÁ]FONO/], ['impresion', /IMPRESOR|NO IMPRIME|CABEZAL|RODILLO/],
  ['equipos', /\bPC\b|ORDENADOR|MONITOR|PANTALLA|\bTPV|CAPTURADOR|\bPDA|TERMINAL|TABLET|TECLADO/], ['red', /SWITCH|ROUTER|\bAP\b|PUNTO DE ACCESO|WIFI|SIN RED|TEL[EÉ]FONO/],
];
const ALM_MARCAS = ['DATALOGIC', 'MAGELLAN', 'GRYPHON', 'SYMBOL', 'ZEBRA', 'HONEYWELL', 'TOSHIBA', 'IBM', 'EPSON', 'BIZERBA', 'DIBAL', 'HP', 'LENOVO', 'DELL', 'WINCOR', 'NIXDORF', 'DIEBOLD', 'APG', 'STAR', 'METAPACE', 'NEWLAND', 'YEALINK', 'ARUBA', 'CISCO', 'TP-LINK', 'POSIFLEX', 'ELO', 'METTLER', 'EPELSA', 'SUNMI', 'INGENICO', 'VERIFONE', 'CITIZEN', 'BIXOLON', 'SAMSUNG', 'ZKTECO', 'APPROX', 'LOGITECH', 'EWENT'];
// Recambios que apunta la avería descrita (se marcan «por la avería» y van primero)
const ALM_PIEZAS = [[/NO IMPRIME|IMPRIME MAL|CABEZAL|LATERAL|BORROS|DESVA/, /CABEZAL/], [/RODILLO|ATASC|NO SACA|NO AVANZA|PAPEL/, /RODILLO|MUELLE ARRASTRE|RECOGEDOR/],
  [/CABLE|HOLGURA|SE SALE|PELADO/, /CABLE/], [/NO ENCIENDE|NO CARGA|ALIMENTA|FUENTE/, /FUENTE|F\.?\s?A\.|ALIMENT|CARGADOR|BATER/], [/CUNA|BASE/, /CUNA|BASE/],
  [/CERRADURA|LLAVE|NO ABRE|CERRADO/, /BOMB[IÍ]N|LLAVE|MUELLE/], [/PESA|C[EÉ]LULA/, /C[EÉ]LULA/]];
// Magellan también como se escribe a veces: Megallan, Maguellan…
const ALM_MAGELLAN = /\bM[AE]G[UA]?[AE]LL?AN\b/g;
const almPl = n => n + (n === 1 ? ' almacén' : ' almacenes');
const almNorm = s => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const almAlnum = s => almNorm(s).replace(/[^A-Z0-9]/g, '');

// ---- Almacenes: técnico, operaciones u otros (consumido, destruido, averías, nulo…) ----
function almInfo(cod, des) {
  const d = String(des || '').replace(/\s+/g, ' ').trim(), D = almNorm(d);
  const ciudadDe = () => { const m = D.match(/(?:OPERACIONES|GENERICO(?:\s+\d+)?)\s+([A-Z ]+?)(?:\s*\(.*)?$/); return m ? m[1].trim() : ''; };
  const ciudad = ciudadDe();
  const grupoDe = (op) => { const z = op && (ZONAS_BASE.find(x => x.ops.includes(op)) || {}).nombre; return z && z !== 'DISPATCHER' ? z : (ciudad && zonaDeTexto(ciudad)) || (ciudad ? ciudad : 'OTROS'); };
  // Enlaza no pertenece a ningún DSP: como los consumidos o destruidos, no cuenta
  if (!d || /NULO|DESTRUID|CONSUMID|AVERIA|LLEGADAS|ENLAZA/.test(D)) return { cod, des: d || cod, tipo: 'otro', ops: [], clase: 'Otros', ciudad, grupo: ciudad ? (zonaDeTexto(ciudad) || ciudad) : 'OTROS' };
  const m = d.match(/^([A-ZÑ]{2,6}(?:\s*\/\s*[A-ZÑ]{2,6})*)\s*,\s*(.+)$/);
  if (m) {
    const ops = m[1].split('/').map(s => cleanInitials(s)).filter(Boolean), r = almNorm(m[2]);
    const clase = /VANKIT\s*(\d+)?/.test(r) ? 'Vankit' + (r.match(/VANKIT\s*(\d+)/) ? ' ' + r.match(/VANKIT\s*(\d+)/)[1] : '') : /GENERICO/.test(r) ? 'Genérico' + (r.match(/GENERICO\s*(\d+)/) ? ' ' + r.match(/GENERICO\s*(\d+)/)[1] : '') : /ASSDA/.test(r) ? 'ASSDA' : 'Almacén';
    return { cod, des: d, tipo: 'tec', ops, clase, ciudad, grupo: grupoDe(ops[0]) };
  }
  const clase = /CENTRAL/.test(D) ? 'Central' : /LOCAL/.test(D) ? 'Local' : /PRINCIPAL/.test(D) ? 'Principal' : /GENERICO/.test(D) ? 'Genérico' : /OPERACIONES/.test(D) ? 'Operaciones' : 'Almacén';
  return { cod, des: d, tipo: 'ope', ops: [], clase, ciudad, grupo: grupoDe('') };
}
const almTitulo = a => a.tipo === 'tec' ? a.ops.join(' / ') : a.des.replace(/^ALMAC[EÉ]N\s+/i, '').replace(/^OPERACIONES\s+/i, 'Operaciones ').toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
function almNombreOp(op) { const n = (perfilCfg.nomina[op] || {}).n; if (n) return n; const r = rows.find(x => cleanInitials(x.operario) === op && x.desOperario); return r ? nombreTecnico(r) : ''; }

// ---- Datos ----
// Técnicos que no están en ningún perfil (DSP) ni en la nómina: su almacén no cuenta, como los consumidos o destruidos
function almSinDsp(a) { return a.tipo === 'tec' && !a.ops.some(op => TODOS_OPS.includes(op)) ? { ...a, tipo: 'otro', clase: 'Sin DSP' } : a; }
function almPoner(d) {
  const alms = {}, porOp = {};
  Object.entries(d.almacenes || {}).forEach(([c, des]) => { alms[c] = almSinDsp(almInfo(c, des)); });
  const lineas = [], porArt = {}, reponer = [];
  (d.filas || []).forEach(f => {
    const [a, c, desArt, n, r, s, min, max] = f;
    if (!alms[a]) alms[a] = almInfo(a, '');
    // Por debajo del mínimo (también lo que está a 0): reponer hasta el máximo, o hasta el mínimo si no hay máximo
    if (min > 0 && !(n >= min)) reponer.push({ a, c, d: desArt, n: n > 0 ? n : 0, min, max: max || 0, falta: Math.max(max || 0, min) - (n > 0 ? n : 0), g: almCat(c) });
    if (!(n > 0)) return;
    const i = lineas.push({ a, c, d: desArt, n, r, s, f: almFamilia(desArt), g: almCat(c), k: almNorm(c + ' ' + desArt), ka: almAlnum(c + desArt) }) - 1;
    (porArt[c] = porArt[c] || []).push(i);
  });
  Object.values(alms).forEach(x => {
    x.n = 0; x.uds = 0;
    x.ops.forEach(op => { (porOp[op] = porOp[op] || []).push(x.cod); });
  });
  lineas.forEach(l => { const x = alms[l.a]; x.n++; x.uds += l.n; });
  ALM = { at: d.at, segundos: d.segundos, fallos: d.fallos || [], alms, lineas, porArt, porOp, cat: almCatalogo(d, porArt, lineas), conCatalogo: Array.isArray(d.articulos) && d.articulos.length > 0, reponer, conMinimos: !!d.minimos };
  almMemo = {};
}
// Al arrancar: lo guardado en este equipo
// (y las fotos por día para ver los cambios; la lectura guardada cuenta como foto de su día si aún no la hay)
Promise.all([IDB.get('almacen').catch(() => null), IDB.get('almFotos').catch(() => null)]).then(([d, f]) => {
  almFotos = f && typeof f === 'object' ? f : {};
  if (d && d.at && !ALM) { almPoner(d); if (!almFotos[isoHoy(new Date(d.at))]) almFotoGuardar(d); almRepintar(); }
}).catch(() => { almFotos = almFotos || {}; });
function recibirAlmacen(m) {
  almProg = null;
  if (m.error || !Array.isArray(m.filas)) { almError = m.error || 'No se pudo leer el almacén'; almRepintar(); return; }
  if (ALM && ALM.at >= m.at) { almRepintar(); return; }
  almError = '';
  almPoner(m);
  IDB.set('almacen', { at: m.at, segundos: m.segundos, almacenes: m.almacenes, filas: m.filas, fallos: m.fallos, articulos: m.articulos, minimos: m.minimos }).catch(e => diagLog('Almacén sin guardar: ' + e.message));
  almFotoGuardar(m);
  almRepintar(true);
}
function almProgreso(m) { almProg = { fin: m.fin, total: m.total }; almPintarEstado(); }
function almPedir(forzar) {
  const src = hiloFuente();
  if (!src) { almError = 'Abre ATGO (o conecta el servidor en ⚙ › Servidor) para leer el almacén.'; almRepintar(); return; }
  if (!forzar && almProg && Date.now() - almPedidoAt < 5 * 60000) return;
  almPedidoAt = Date.now(); almProg = { fin: 0, total: 0 }; almError = '';
  try { src.postMessage({ type: 'despacho-almacen', codigos: ALM ? Object.keys(ALM.alms) : [] }, ATGO_ORIGIN); } catch (e) { almProg = null; almError = 'No se pudo pedir el almacén a ATGO'; }
  setTimeout(() => { if (almProg && Date.now() - almPedidoAt >= 5 * 60000) { almProg = null; almError = 'ATGO no ha respondido: prueba de nuevo'; almRepintar(); } }, 5 * 60000 + 500);
  almPintarEstado();
}
// Tras cada carga de ATGO: si no hay almacén o es de más de 6 h, se pide (laborables de 7 a 20 h, una vez cada 30 min como mucho)
function almAuto() {
  const h = new Date().getHours(), d = new Date().getDay();
  if (d === 0 || d === 6 || h < 7 || h >= 20 || almProg || Date.now() - almPedidoAt < 30 * 60000) return;
  if (!ALM || Date.now() - ALM.at > 6 * 3600000) almPedir();
}
function almRepintar(datosNuevos) {
  if (document.getElementById('viewAlm') && document.getElementById('viewAlm').style.display !== 'none') renderAlmacen();
  if (datosNuevos) {
    if (document.getElementById('viewSin').style.display !== 'none' && !ocupado()) renderSin();
    if (fichaKey && !document.getElementById('drawer').hidden) renderFicha();
  }
}

// ---- Material del ticket: equipo, marca y modelo del motivo de apertura, cruzados con el stock ----
let almMemo = {};
function almTextoTicket(r) {
  const k = tkey(r), u = hiloUtil(k);
  // La apertura primero y después los comentarios del hilo (el modelo suele llegar en uno: «Balizadora Zebra, modelo ZD620»)
  const ap = u && (u.utiles.find(i => /Apertura de incidencia/i.test(i.tn)) || u.utiles[0]);
  const com = u ? u.utiles.filter(i => i !== ap).map(i => i.tn) : [];
  return [r.referencia, ap && ap.tn, ...com, r.tipo].filter(Boolean).join(' · ').slice(0, 4000);
}
function almModelos(txt) {
  let t = ' ' + almNorm(txt).replace(ALM_MAGELLAN, 'MAGELLAN') + ' ';
  t = t.replace(/\S+@\S+/g, ' ').replace(/HTTPS?:\S+/g, ' ')
    .replace(/(N[UÚ]MERO DE SERIE|N[º°.]?\s*DE\s*SERIE|N\.?\s?SERIE|S\/N|SERIAL|\bSN|\bIT|\bIP|\bMAC)\s*[:.]?\s*[A-Z0-9.:/-]+/g, ' ')
    .replace(/\b(IM|TKT|INC|REQ|RITM)\s?\d+/g, ' ').replace(/\bCAJAS?\s*(N-)?\d+/g, ' ').replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, ' ').replace(/\b\d{7,}\b/g, ' ');
  const out = new Map();   // normalizado → como se escribió
  out.explicitos = new Set();   // los que el ticket presenta como modelo («modelo: X», «Datalogic X»)
  const marcaCerca = i => /(MOD(ELO)?\.?|MODEL|MARCA|DATALOGIC|MAGELLAN|MAGUELLAN|GRYPHON|SYMBOL|ZEBRA|HONEYWELL|TOSHIBA|IBM|EPSON|BIZERBA|DIBAL|HP|LENOVO|DELL|WINCOR|APG|YEALINK|ARUBA)\W{0,4}$/.test(t.slice(Math.max(0, i - 16), i));
  for (const m of t.matchAll(/[A-Z0-9][A-Z0-9-]{1,15}/g)) {
    const raw = m[0].replace(/-+$/, ''), a = raw.replace(/-/g, '');
    if (a.length < 3 || !/\d/.test(a) || /^20\d\d$/.test(a)) continue;
    if (/^\d+$/.test(a) && !(a.length <= 6 && marcaCerca(m.index))) continue;
    if (/^\d+(V|W|MB|GB|TB|MM|CM|KG|H)$/.test(a)) continue;
    // No son modelos: horas de ATGO (2026-12-03T18), usuarios de red (P1687632), códigos de tienda (005P, SU9332) y números largos
    if (/\d{7,}|^\d{8}T\d+$|^[A-Z]\d{6,}$|^0\d|^SU\d{4}$/.test(a)) continue;
    if (!out.has(a)) out.set(a, raw);
    if (marcaCerca(m.index)) out.explicitos.add(a);
  }
  return out;
}
// ---- Kit de un modelo: qué papel tiene cada artículo del catálogo (equipo completo, recambio o cable) ----
const ALM_ROL_CABLE = /^(CABLE|CAB\b|LATIGUILLO|F\.?\s?A\.|FUENTE|ALIMENTADOR|CARGADOR|TRANSFORMADOR|ADAPTADOR|CONVERSOR|ALARGADOR)/;
const ALM_ROL_PIEZA = /^(CABEZAL|CRISTAL|CARCASA|TAPA|RODILLO|PLACA|INTERFA|BATER|CUNA|BASE|MUELLE|BOMB[IÍ]N|LLAVE|DISPLAY|SOPORTE|MOTOR|SENSOR|CUCHILLA|CORTADOR|CUTTER|FLEX|BISAGRA|PLATO|C[EÉ]LULA|VENTANA|TECLADO|PLANTILLA|CONTROLADORA|PANTALLA|TARJETA|MEMORIA|DISCO|KIT|JUEGO|REPUESTO|RECAMBIO|PALANCA|ENGRANAJE|PUERTA|BANDEJA|CORREA|EJE|M[OÓ]DULO|VENTILADOR|BOT[OÓ]N|PULSADOR|CONECTOR|LENTE|ESPEJO|CABLEADO|GUIA|GUÍA|MARCO|PIE|PEANA|BRAZO|CAJ[OÓ]N INTERIOR|BANDEJA)/;
const ALM_PIEZA_EN = /\b(CABEZ|CABEZAL|CBZL|INYECTOR|CRISTAL|CARCASA|TAPA|RODILLO|PLACA|TONER|T[OÓ]NER|CARTUCHO|TAMBOR|BATER[IÍ]A|RECAMBIO|REPUESTO|CUCHILLA|CORTADOR|FLEX)\b/;
const ALM_ES_EQUIPO = /IMPRESORA|ESC[AÁ]NER|SCANNER|LECTOR|PISTOLA|BALANZA|B[AÁ]SCULA|PIN ?PAD|DAT[AÁ]FONO|MONITOR|\bTPV\b|ORDENADOR|PORT[AÁ]TIL|SWITCH|ROUTER/;
// Lo que no es un modelo dentro de una descripción: conectores, medidas, potencias y el número ARIBA
const ALM_NO_MODELO = /^(RJ\d+|USB\d*|DB\d+|PS2|HDMI\d*|VGA\d*|DVI\d*|\d+(V|W|M|MM|CM|MT|PIN|PINES|P|MB|GB|TB|HZ|K|A|MAH|X\d+)|OM\d|CAT\d[A-Z]?|C\d{1,2}|V\d(\.\d)?|\d{1,2}|\d{5})$/;
function almRol(d) {
  const t = almNorm(d).replace(/^[\s*\-=.]+/, '');
  if (ALM_ROL_CABLE.test(t) || (/\bCABLE\b/.test(t) && !/\+\s*CABLE/.test(t) && !ALM_ES_EQUIPO.test(t))) return 'cable';
  if (ALM_ROL_PIEZA.test(t) || (ALM_PIEZA_EN.test(t) && !ALM_ES_EQUIPO.test(t.slice(0, 12)))) return 'pieza';
  return 'equipo';
}
// Modelos que nombra un artículo (sin guiones): «CABEZAL TÉRMICO IBM 4610-1NR (ARIBA 83941)» → 46101NR
function almTokens(d) {
  const t = almNorm(d).replace(/\(?ARIBA\s*\d+\)?/g, ' ').replace(/P\/N\s*[\w.-]+/g, ' ');
  const out = new Set();
  for (const m of t.matchAll(/[A-Z0-9][A-Z0-9-]*/g)) {
    const a = m[0].replace(/-/g, '');
    if (a.length >= 3 && /\d/.test(a) && /[A-Z]|^\d{3,4}$|^\d{6}$/.test(a) && !ALM_NO_MODELO.test(a)) out.add(a);
    // «DS43/DS77», «4610-1NR»: también cada trozo con número
    m[0].split('-').forEach(p => { if (p.length >= 4 && p !== a && /\d/.test(p) && /[A-Z]/.test(p) && !ALM_NO_MODELO.test(p)) out.add(p); });
  }
  return [...out];
}
// Familia del equipo (sin contar «cables»: un cable de impresora es de impresión)
function almFamEquipo(txt) { const t = almNorm(txt), f = ALM_FAMILIAS.find(([k, , re]) => k !== 'cables' && re.test(t)); return f ? f[0] : ''; }
// Catálogo maestro de ATGO (todos los artículos dados de alta) + lo que hay en stock, con su papel y sus modelos
function almCatalogo(d, porArt, lineas) {
  const cat = {};
  const pon = (c, des) => { c = String(c || '').trim(); if (!c || cat[c]) return; cat[c] = { c, d: String(des || '').trim(), rol: almRol(des), f: almFamilia(des), fe: almFamEquipo(des), toks: almTokens(des), k: almNorm(c + ' ' + des), ka: almAlnum(c + des) }; };
  (d.articulos || []).forEach(([c, des]) => pon(c, des));
  Object.keys(porArt).forEach(c => pon(c, lineas[porArt[c][0]].d));
  return cat;
}
// Unidades en stock útil (técnicos y operaciones; no consumido, destruido ni averías)
function almUds(c) { return (ALM.porArt[c] || []).reduce((s, i) => { const l = ALM.lineas[i]; return s + (ALM.alms[l.a].tipo !== 'otro' ? l.n : 0); }, 0); }
// Cómo encaja el modelo del ticket (m) con un modelo del artículo (tk)
//   exacto: iguales · base: el ticket afina el modelo del artículo (GD4590KK → GD4590, DS4308 → DS43)
//   variante: el ticket es más corto y hay varias versiones (TM-T88 → TM-T88V, TM-T88VI…): hay que comprobarlo
function almEncaje(m, tk, num) {
  if (tk === m) return 3;
  // (no si corta una versión: TM-T88V no es la base de TM-T88VI)
  if (tk.length >= 4 && m.startsWith(tk) && m.length - tk.length <= 4 && /\d/.test(tk) && !/^\d+$/.test(tk) && !(/[A-Z]$/.test(tk) && /^[A-Z]/.test(m.slice(tk.length)))) return 2;
  if ((m.length >= 4 || /[A-Z]\d|\d[A-Z]/.test(m)) && tk.startsWith(m) && tk.length - m.length <= 3 && (!num || /[A-Z]/.test(tk))) return 1;
  // Números de pieza del fabricante de la misma serie (939404 y 939401 son versiones del 9300i)
  if (/^\d{6}$/.test(m) && /^\d{6}$/.test(tk) && m.slice(0, 4) === tk.slice(0, 4)) return 1;
  return 0;
}
const ALM_ENCAJE = { 3: 'exacto', 2: 'base', 1: 'variante' };
function almKit(m, verM, marcasTicket, piezas, famTicket) {
  const C = ALM.cat, items = {}, num = /^\d+$/.test(m);
  // Mismo tipo de equipo (lector y balanza van juntos: los escáneres de mesa pesan)
  const famOk = f => !famTicket || !f || f === famTicket || (['lectura', 'pesaje'].includes(f) && ['lectura', 'pesaje'].includes(famTicket));
  Object.values(C).forEach(a => {
    let e = 0; a.toks.forEach(tk => { e = Math.max(e, almEncaje(m, tk, num)); });
    // Un número solo («4610») puede ser cualquier cosa: sus versiones solo valen si son del tipo de equipo del ticket
    if (e === 1 && num && !(famTicket && a.fe && famOk(a.fe))) e = 0;
    if (e) items[a.c] = { a, e };
  });
  if (!Object.keys(items).length) return null;
  // Otros nombres del mismo equipo: «ESCANER MAGELLAN 9300I (939401)» → con el 939404 del ticket también vale lo del 9300I (comprobar)
  const alias = new Set(); Object.values(items).forEach(x => { if (x.a.rol === 'equipo') x.a.toks.forEach(tk => { if (tk !== m && tk.length >= 4 && /[A-Z]/.test(tk) && /\d/.test(tk) && !m.startsWith(tk)) alias.add(tk); }); });
  if (alias.size) Object.values(C).forEach(a => { if (!items[a.c] && a.toks.some(tk => alias.has(tk))) items[a.c] = { a, e: 1 }; });
  // Por papel, manda el mejor encaje: otras versiones solo se enseñan (como alternativa) si de lo exacto no hay stock
  const mejor = {}, mejorCon = {};
  Object.values(items).forEach(x => { const r = x.a.rol; mejor[r] = Math.max(mejor[r] || 0, x.e); if (almUds(x.a.c) > 0) mejorCon[r] = Math.max(mejorCon[r] || 0, x.e); });
  Object.keys(items).forEach(c => { const x = items[c], r = x.a.rol; if (x.e < mejor[r] && (mejorCon[r] || 0) >= mejor[r]) delete items[c]; else if (x.e < mejor[r]) x.alt = true; });
  const codigos = new Set(Object.keys(items));
  // Artículos que nombran por su código a uno del kit («CABLE USB PARA CRF00054», «… =CRF00045»)
  Object.values(C).forEach(a => {
    if (items[a.c]) return;
    const ref = (a.k.match(/\b[A-Z]{2,5}\d{4,}\b/g) || []).find(r => r !== a.c && codigos.has(r));
    if (ref) items[a.c] = { a, e: items[ref].e, por: ref };
  });
  const lista = Object.values(items);
  const fam = (lista.find(x => x.a.rol === 'equipo' && x.a.fe) || lista.find(x => x.a.fe) || {}).a;
  const kfam = fam ? fam.fe : '';
  // Marcas del propio material (si no dice ninguna, las del ticket)
  const delKit = ALM_MARCAS.filter(mc => lista.some(x => new RegExp('\\b' + mc + '\\b').test(x.a.k)));
  const marcas = delKit.length ? delKit : marcasTicket;
  // Cables genéricos de la marca para ese tipo de equipo (sin modelo propio): posibles, hay que comprobarlos
  const reFam = kfam && (ALM_FAMILIAS.find(([k]) => k === kfam) || [])[2];
  if (reFam && marcas.length) Object.values(C).forEach(a => {
    if (items[a.c] || a.rol !== 'cable' || a.toks.length || !marcas.some(mc => new RegExp('\\b' + mc + '\\b').test(a.k)) || !reFam.test(a.k)) return;
    if (almUds(a.c) > 0) items[a.c] = { a, e: 0, gen: true };
  });
  const it = Object.values(items).map(x => ({ c: x.a.c, d: x.a.d, rol: x.gen ? 'gen' : x.a.rol, f: x.a.f, n: almUds(x.a.c), encaje: x.gen ? 'marca' : ALM_ENCAJE[x.e], posible: x.gen || x.e < 2 || !!x.alt, alt: !!x.alt, por: x.por || '', sug: x.a.rol !== 'equipo' && piezas.some(re => re.test(x.a.k)) }))
    .sort((a, b) => a.alt - b.alt || b.sug - a.sug || (b.n > 0) - (a.n > 0) || (b.encaje === 'exacto') - (a.encaje === 'exacto') || b.n - a.n || a.d.localeCompare(b.d));
  const de = r => it.filter(x => x.rol === r);
  const k = { modelo: verM, norm: m, fam: kfam, marcas, equipo: de('equipo'), pieza: de('pieza'), cable: de('cable'), gen: de('gen') };
  // Con stock: lo que de verdad es de ese modelo (no las otras versiones ni los genéricos)
  k.conStock = it.some(x => x.n > 0 && x.rol !== 'gen' && !x.alt);
  k.equipoSin = k.equipo.length > 0 && !k.equipo.some(x => x.n > 0 && !x.alt);
  k.variante = it.some(x => x.encaje === 'variante' && !x.alt);
  return k;
}
// Material del ticket: un kit por cada modelo que nombra el motivo de apertura (el del tipo de equipo averiado, primero)
function almMaterial(r) {
  if (!ALM || !r) return null;
  const k = tkey(r), h = hilos[k], memoK = k + '|' + ALM.at + '|' + (h ? h.at : 0);
  if (almMemo[memoK] === undefined) almMemo[memoK] = almCruce(almTextoTicket(r));
  return almMemo[memoK];
}
// El cruce en sí, solo con el texto del ticket y el ALM cargado (Despacho móvil usa esta misma función, copiada tal cual)
function almCruce(txt) {
  const T = almNorm(txt).replace(ALM_MAGELLAN, 'MAGELLAN');
  const mods = almModelos(txt), marcas = ALM_MARCAS.filter(m => new RegExp('\\b' + m + '\\b').test(T));
  const fam = (TICKET_FAMILIAS.find(([, re]) => re.test(T)) || [])[0] || '';
  const piezas = ALM_PIEZAS.filter(([p]) => p.test(T)).map(([, a]) => a);
  const res = { modelos: [...mods.keys()], ver: [], marcas, fam, kits: [], sinCatalogo: [], arts: [], posibles: [] };
  mods.forEach((ver, m) => { const kit = almKit(m, ver, marcas, piezas, fam); if (kit) res.kits.push(kit); else if (mods.explicitos.has(m)) res.sinCatalogo.push(ver); });
  // Un modelo que es trozo de otro ya encontrado (GD4590 dentro de GD4590KK) no repite kit
  res.kits = res.kits.filter(a => !res.kits.some(b => b !== a && b.norm.length > a.norm.length && b.norm.startsWith(a.norm) && b.equipo.concat(b.pieza).length));
  res.kits.sort((a, b) => (fam && (b.fam === fam) - (a.fam === fam)) || (b.equipo.length > 0) - (a.equipo.length > 0) || b.conStock - a.conStock).splice(3);
  res.ver = res.kits.map(x => x.modelo).concat(res.sinCatalogo);
  res.arts = res.kits.flatMap(x => [...x.equipo, ...x.pieza, ...x.cable]);
  // Sin modelo en el ticket: equipos de la misma marca y tipo, solo como «posible»
  if (!res.kits.length && marcas.length && fam) {
    res.posibles = Object.values(ALM.cat).filter(a => a.rol === 'equipo' && a.fe === fam && marcas.some(mc => new RegExp('\\b' + mc + '\\b').test(a.k)))
      .map(a => ({ c: a.c, d: a.d, rol: 'equipo', n: almUds(a.c), encaje: 'marca', posible: true })).filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 4);
  }
  // Para avisar: hay modelo y nada en stock (no impide atender: se va a diagnosticar o a reparar sin cambiar el equipo)
  res.sinMaterial = res.kits.length > 0 && !res.kits.some(x => x.conStock);
  return res;
}
// Quién tiene un artículo: almacenes con stock, del más cercano al ticket al más lejano (o por zona si no hay coordenadas)
const almCoords = a => { const c = a.ciudad && geoCache[norm(a.ciudad + ', España')]; return c || null; };
function almQuien(codArt, r) {
  const zona = r ? (/^XXX/i.test(r.operario || '') ? zonaPool(r) : zonaTicket(r)) : '', c = r ? coordsDe(r) : null, zonas = ZONAS_TEC.map(z => z.nombre);
  return (ALM.porArt[codArt] || []).map(i => ALM.lineas[i]).filter(l => ALM.alms[l.a].tipo !== 'otro').map(l => {
    const a = ALM.alms[l.a], ca = almCoords(a);
    return { a, n: l.n, km: c && ca ? Math.round(kmEntre(c, ca)) : null, mismaZona: !!zona && a.grupo === zona, mio: a.ops.some(op => TECNICOS.includes(op)), enPerfil: zonas.includes(a.grupo) };
  }).sort((x, y) => (x.km != null && y.km != null ? x.km - y.km : 0) || (y.mismaZona - x.mismaZona) || (y.mio - x.mio) || (y.enPerfil - x.enPerfil) || (x.a.tipo === 'tec' ? -1 : 1));
}
// Ciudades de los almacenes que hacen falta para ordenar por distancia (Nominatim, se guardan para siempre)
let almGeoPend = false;
function almGeoPrecargar(alms) {
  const faltan = [...new Set(alms.map(a => a.ciudad).filter(Boolean))].filter(c => !(norm(c + ', España') in geoCache)).slice(0, 12);
  if (!faltan.length || almGeoPend) return;
  almGeoPend = true;
  Promise.all(faltan.map(c => geocodificar(c + ', España'))).finally(() => { almGeoPend = false; almMemo = {}; almRepintar(true); });
}
// Técnicos (siglas) que tienen en su almacén el equipo o un recambio del modelo del ticket (no cuentan los genéricos)
function almOpsCon(r) {
  const m = almMaterial(r); if (!m) return new Set();
  const s = new Set(); m.arts.filter(x => !x.posible && x.n > 0 && x.rol !== 'cable').forEach(x => (ALM.porArt[x.c] || []).forEach(i => ALM.alms[ALM.lineas[i].a].ops.forEach(op => s.add(op))));
  return s;
}
const almQuienTxt = q => (q.a.tipo === 'tec' ? q.a.ops.join('/') : almTitulo(q.a)) + (q.km != null ? ' · ' + q.km + ' km' : '') + (q.n > 1 ? ' · ' + q.n + ' uds' : '');
// Lo principal del kit: el equipo completo con stock; si no hay, el recambio
const almPrincipal = kit => kit.equipo.find(x => x.n > 0 && !x.posible) || kit.pieza.find(x => x.n > 0 && !x.posible) || kit.equipo.find(x => x.n > 0) || kit.pieza.find(x => x.n > 0) || null;
// Línea discreta para Sin asignar: modelo, y quién tiene el equipo más cerca; en rojo si no hay material
function almSinHtml(r) {
  const m = almMaterial(r); if (!m) return '';
  const kit = m.kits[0];
  if (!kit) return '';
  const p = almPrincipal(kit), q = p ? almQuien(p.c, r) : [];
  if (p) almGeoPrecargar(q.map(x => x.a));
  const tec = q.find(x => x.a.tipo === 'tec'), ope = q.find(x => x.a.tipo === 'ope');
  let quien, cls = '';
  if (m.sinMaterial) { quien = 'Sin material'; cls = ' sin'; }
  else { quien = [kit.equipoSin ? 'solo recambios' : '', tec && almQuienTxt(tec), ope && almQuienTxt(ope)].filter(Boolean).join(' · ') || 'fuera de tus almacenes'; if (kit.equipoSin || (p && p.posible)) cls = ' posible'; }
  const tit = m.sinMaterial ? `${kit.modelo}: no hay material en stock en ningún almacén. Se puede atender igual (diagnosticar o reparar sin cambiar el equipo).`
    : `${kit.modelo}: ${p.rol === 'equipo' ? 'equipo completo' : 'recambio'} ${p.d}${kit.equipoSin ? '. Sin equipo completo en stock.' : ''} Pulsa para ver el material en la ficha.`;
  return `<button class="alm-sin${cls}" onclick="event.stopPropagation();openTicket('${jsq(tkey(r))}','res')" title="${esc(tit)}">${ico(m.sinMaterial ? 'alerta' : 'caja')}<span>${esc(kit.modelo)}</span><span class="q">${esc(quien)}</span></button>`;
}
// Bloque de la ficha (Resumen): por cada modelo, equipo completo, recambios, cables y genéricos de la marca, con stock y quién lo tiene
const ALM_ROLES = [['equipo', 'Equipo completo'], ['pieza', 'Recambios'], ['cable', 'Cables y alimentación'], ['gen', 'Genéricos de la marca · comprobar']];
function almFilaHtml(a, r) {
  const q = a.n > 0 ? almQuien(a.c, r) : [];
  const nota = (a.sug ? '<i class="sug" title="Encaja con la avería descrita en el ticket">por la avería</i>' : '') + (a.alt ? '<i title="Del modelo exacto no hay stock: comprueba si esta versión sirve">alternativa</i>' : a.encaje === 'variante' ? '<i title="El ticket no concreta la versión: compruébalo">otra versión</i>' : a.encaje === 'base' ? '<i title="El ticket da un modelo más concreto">mismo modelo base</i>' : a.por ? `<i title="Su descripción cita ${esc(a.por)}">para ${esc(a.por)}</i>` : '');
  return `<div class="alm-fi${a.n > 0 ? '' : ' cero'}"><div class="alm-fi-a"><b>${esc(a.d)}</b><span class="mono">${esc(a.c)}</span>${nota}<span class="alm-fi-n">${a.n > 0 ? a.n + ' uds' : 'Sin stock'}</span></div>
    ${q.length ? `<div class="alm-fi-q">${q.slice(0, 5).map(x => `<span class="alm-q ${x.a.tipo}${x.mio ? ' mio' : ''}" title="${esc(x.a.des)}">${esc(almQuienTxt(x))}</span>`).join('')}${q.length > 5 ? `<span class="alm-q mas">+${q.length - 5}</span>` : ''}</div>` : ''}</div>`;
}
function almFichaHtml(key, r) {
  if (!r || !ALM) return '';
  const m = almMaterial(r); if (!m) return '';
  if (!m.kits.length) {
    if (m.sinCatalogo.length) return `<div class="dw-sec alm-ficha"><div class="dw-h">Material</div><div class="alm-aviso">${ico('alerta')}<span>El modelo ${esc(m.sinCatalogo.join(', '))} no aparece en el catálogo de ATGO. Revisa el material a mano.</span></div></div>`;
    if (!m.posibles.length) return '';
    almGeoPrecargar(m.posibles.flatMap(a => almQuien(a.c, r).map(x => x.a)));
    return `<div class="dw-sec alm-ficha"><div class="dw-h">Material <small>${esc(m.marcas.join(' · '))} · sin modelo en el ticket</small></div>
      <div class="alm-rol">Equipos posibles de la marca · comprobar</div>${m.posibles.map(a => almFilaHtml(a, r)).join('')}</div>`;
  }
  almGeoPrecargar(m.arts.filter(a => a.n > 0).flatMap(a => almQuien(a.c, r).map(x => x.a)));
  const kits = m.kits.map(kit => {
    const av = !kit.conStock ? `<div class="alm-aviso sin">${ico('alerta')}<span><b>No hay material de ${esc(kit.modelo)} en stock</b> en ningún almacén. La incidencia se atiende igual: el técnico va sin material a diagnosticar o a reparar sin cambiar el equipo.</span></div>`
      : kit.equipoSin ? `<div class="alm-aviso">${ico('alerta')}<span><b>Sin equipo completo de ${esc(kit.modelo)} en stock.</b> Hay recambios o cables: mira abajo quién los tiene.</span></div>`
      : !kit.equipo.length ? `<div class="alm-aviso">${ico('alerta')}<span>No hay equipo completo de ${esc(kit.modelo)} dado de alta en ATGO: solo recambios o cables.</span></div>` : '';
    const var_ = kit.variante ? `<div class="alm-aviso">${ico('alerta')}<span>El ticket no concreta la versión de ${esc(kit.modelo)}: comprueba cuál es antes de llevar material.</span></div>` : '';
    return `<div class="alm-kit"><div class="alm-kit-h"><b>${esc(kit.modelo)}</b>${kit.marcas.length ? `<small>${esc(kit.marcas.map(x => x.charAt(0) + x.slice(1).toLowerCase()).join(' · '))}</small>` : ''}${kit.fam ? `<small>${esc(ALM_FAM_LAB[kit.fam])}</small>` : ''}</div>${av}${var_}
      ${ALM_ROLES.filter(([k]) => kit[k].length).map(([k, l]) => `<div class="alm-rol">${l}</div>${kit[k].map(a => almFilaHtml(a, r)).join('')}`).join('')}</div>`;
  }).join('');
  const otros = m.sinCatalogo.length ? `<div class="alm-aviso">${ico('alerta')}<span>También cita ${esc(m.sinCatalogo.join(', '))}, que no aparece en el catálogo de ATGO.</span></div>` : '';
  return `<div class="dw-sec alm-ficha"><div class="dw-h">Material${m.sinMaterial ? ' <span class="alm-tag-sin">SIN MATERIAL</span>' : ''}</div>${kits}${otros}
    <button class="btn sm ghost" onclick="almBuscar('${jsq(m.kits[0].modelo)}')">${ico('caja')} Ver en Almacén</button></div>`;
}
function almBuscar(q) { almVer = { ...almVer, q, sel: '', todos: true, cat: '', tec: '', vista: '', rep: false }; if (fichaKey) closeTicket(); showTab('alm'); }

// ---- Pantalla Almacén ----
// Almacenes que se ven: los del perfil (o todos); los «otros» (consumido, destruido, averías, nulo) no son stock útil
function almVisibles(tipo) {
  const zonas = new Set(ZONAS_TEC.map(z => z.nombre)), t = tipo || almVer.tipo;
  return Object.values(ALM.alms).filter(a => a.n && a.tipo !== 'otro' && (t === 'todo' || a.tipo === t)
    && (almVer.todos || esCoord() || zonas.has(a.grupo) || a.ops.some(op => TECNICOS.includes(op))));
}
// Cada palabra buscada está en el artículo (también sin guiones ni espacios: «46101nr» encuentra «4610-1NR»)
function almCoincide(l, q) { return !q || q.every(w => l.k.includes(w) || (w.length >= 3 && l.ka.includes(w.replace(/[^A-Z0-9]/g, '')))); }
function almPintarEstado() {
  const e = document.getElementById('almEstado'); if (!e) return;
  e.innerHTML = almEstadoHtml();
}
function almEstadoHtml() {
  const p = almProg ? `<span class="alm-prog"><i style="width:${almProg.total ? Math.round(almProg.fin / almProg.total * 100) : 4}%"></i></span>Leyendo almacenes${almProg.total ? ' ' + almProg.fin + '/' + almProg.total : '…'}` : '';
  return p || (ALM ? `Stock de las ${esc(hhmm(ALM.at))}${isoHoy(new Date(ALM.at)) === isoHoy() ? '' : ' del ' + esc(new Date(ALM.at).toLocaleDateString('es-ES'))}${ALM.fallos.length ? ` · ${almPl(ALM.fallos.length)} sin leer` : ''}` : '');
}
function almOrden(k) { if (almVer.orden === k) almVer.asc = !almVer.asc; else { almVer.orden = k; almVer.asc = k !== 'n'; } renderAlmacen(); }

// ---- Incidencias con modelo reconocido: las abiertas de los técnicos y las de Sin asignar (del perfil, o todas con «Todos») ----
function almTk() {
  const pool = poolRows.filter(r => almVer.todos || esCoord() || esMiZonaPool(r));
  return [...rows.filter(r => r.operario && !/^XXX/i.test(r.operario) && !esCierre(r.estado)).map(r => ({ r, pool: false })), ...pool.map(r => ({ r, pool: true }))]
    .map(x => ({ ...x, m: almMaterial(x.r) })).filter(x => x.m && x.m.kits.length);
}
// Artículos que piden esas incidencias (equipo y recambios de sus modelos)
function almPiden() { const s = new Set(); almTk().forEach(x => x.m.arts.forEach(a => { if (a.rol !== 'cable') s.add(a.c); })); return s; }
const almZonaOp = op => (ZONAS_BASE.find(z => z.ops.includes(op)) || {}).nombre || '';
const almNumCorto = r => String(r.num || tkey(r)).slice(-6);
// Incidencias que tocan a un técnico (las suyas y las sin asignar de su zona) o a un almacén de operaciones (las de su zona),
// y si el material del modelo está en sus almacenes
function almTkDe(e) {
  const cs = new Set(e.alms.map(a => a.cod));
  const tiene = x => x.m.arts.some(a => a.n > 0 && a.rol !== 'cable' && !a.posible && (ALM.porArt[a.c] || []).some(i => cs.has(ALM.lineas[i].a)));
  return almTk().map(x => {
    const suya = !x.pool && !!e.op && cleanInitials(x.r.operario) === e.op;
    const zona = x.pool ? zonaPool(x.r) === e.grupo : almZonaOp(cleanInitials(x.r.operario)) === e.grupo;
    return { ...x, suya, zona, tiene: tiene(x) };
  }).filter(x => x.suya || (x.zona && x.tiene)).sort((a, b) => b.suya - a.suya || a.tiene - b.tiene || b.pool - a.pool);
}
function almTkHtml(e) {
  const l = almTkDe(e), propias = l.filter(x => x.suya), falta = propias.filter(x => !x.tiene).length, puede = l.filter(x => !x.suya).length;
  const res = e.op ? [propias.length ? `${propias.length} suya${propias.length === 1 ? '' : 's'}` : '', falta ? `<b class="mal">a ${falta} le falta material</b>` : '', puede ? `${puede} de su zona con material suyo` : ''].filter(Boolean).join(' · ')
    : puede ? `${puede} de su zona con material de este almacén` : '';
  const fila = x => { const kit = x.m.kits[0]; return `<button class="alm-tk${x.tiene ? '' : ' mal'}" onclick="openTicket('${jsq(tkey(x.r))}','res')" title="${esc((x.r.descSede || '') + ' · ' + (x.r.referencia || ''))}">
    <span class="mono">${esc(almNumCorto(x.r))}</span><b>${esc(kit.modelo)}</b><span class="s">${esc(clienteCorto(x.r.descCliente).t)} · ${esc(x.r.descSede || '')}</span><i>${x.pool ? 'sin asignar' : x.suya ? (x.tiene ? 'lo lleva' : 'le falta') : esc(cleanInitials(x.r.operario))}</i></button>`; };
  return `<div class="alm-box"><div class="alm-box-h">Incidencias <small>${res || 'ninguna con modelo reconocido'}</small></div>
    ${l.length ? l.slice(0, almVer.tkTodas ? 60 : 6).map(fila).join('') + (l.length > 6 ? `<button class="lnk alm-mas" onclick="almVer.tkTodas=!almVer.tkTodas;renderAlmacen()">${almVer.tkTodas ? 'Ver menos' : 'Ver las ' + l.length}</button>` : '') : ''}</div>`;
}

// ---- Cambios entre lecturas: una foto por día (la última lectura del día) en IndexedDB, los últimos 4 días ----
let almFotos = null;   // { 'AAAA-MM-DD': { at, m: { 'almacén|artículo': uds } } }
const ALM_FOTOS_DIAS = 4;
function almFotoGuardar(d) {
  if (!almFotos || !d || !d.at) return;
  const m = {}; (d.filas || []).forEach(([a, c, , n]) => { if (n > 0) m[a + '|' + c] = n; });
  const f = { ...almFotos, [isoHoy(new Date(d.at))]: { at: d.at, m } };
  Object.keys(f).sort().slice(0, -ALM_FOTOS_DIAS).forEach(k => delete f[k]);
  almFotos = f; IDB.set('almFotos', f).catch(e => diagLog('Fotos del almacén sin guardar: ' + e.message));
}
// La foto anterior: la del último día con lectura antes del día de los datos actuales
function almFotoAntes() {
  if (!almFotos || !ALM) return null;
  const dia = isoHoy(new Date(ALM.at)), k = Object.keys(almFotos).filter(x => x < dia).sort().pop();
  return k ? { dia: k, ...almFotos[k] } : null;
}
function almCambios(e) {
  const f = almFotoAntes(); if (!f) return null;
  const cs = new Set(e.alms.map(a => a.cod)), ahora = {}, antes = {};
  ALM.lineas.forEach(l => { if (cs.has(l.a)) ahora[l.c] = (ahora[l.c] || 0) + l.n; });
  Object.entries(f.m).forEach(([k, n]) => { const i = k.indexOf('|'); if (cs.has(k.slice(0, i))) { const c = k.slice(i + 1); antes[c] = (antes[c] || 0) + n; } });
  const l = [...new Set([...Object.keys(ahora), ...Object.keys(antes)])].map(c => ({ c, d: (ALM.cat[c] || {}).d || c, antes: antes[c] || 0, ahora: ahora[c] || 0 }))
    .filter(x => x.antes !== x.ahora).sort((a, b) => (a.ahora - a.antes) - (b.ahora - b.antes) || a.d.localeCompare(b.d));
  return { dia: f.dia, l };
}
const almDiaCorto = iso => { const d = new Date(iso + 'T12:00'); return DIAS[d.getDay()].slice(0, 3) + ' ' + d.getDate() + '/' + (d.getMonth() + 1); };
function almCambiosHtml(e) {
  const c = almCambios(e);
  if (!c) return `<div class="alm-box"><div class="alm-box-h">Cambios <small>se ven a partir de la lectura de mañana</small></div></div>`;
  const ent = c.l.filter(x => x.ahora > x.antes), sal = c.l.filter(x => x.ahora < x.antes);
  const fila = x => { const d = x.ahora - x.antes; return `<div class="alm-cb${d > 0 ? ' mas' : ''}" title="${esc(x.c)}"><b>${d > 0 ? '+' : '−'}${Math.abs(d)}</b><span>${esc(x.d)}</span><small>${x.antes} → ${x.ahora}</small></div>`; };
  return `<div class="alm-box"><div class="alm-box-h">Cambios desde el ${esc(almDiaCorto(c.dia))} <small>${c.l.length ? [sal.length ? `<b class="mal">${sal.length} salida${sal.length === 1 ? '' : 's'}</b>` : '', ent.length ? `${ent.length} entrada${ent.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ') : 'sin cambios'}</small></div>
    ${c.l.slice(0, almVer.cbTodos ? 200 : 6).map(fila).join('')}${c.l.length > 6 ? `<button class="lnk alm-mas" onclick="almVer.cbTodos=!almVer.cbTodos;renderAlmacen()">${almVer.cbTodos ? 'Ver menos' : 'Ver los ' + c.l.length}</button>` : ''}</div>`;
}

// ---- Vista «Material de Sin asignar»: cada incidencia sin asignar con su modelo y quién lo tiene; sin material, arriba ----
function almVistaSin() {
  const total = poolRows.filter(r => almVer.todos || esCoord() || esMiZonaPool(r)).length;
  const l = almTk().filter(x => x.pool).map(x => { const kit = x.m.kits[0], p = almPrincipal(kit), q = p ? almQuien(p.c, x.r) : []; return { ...x, kit, p, q, est: x.m.sinMaterial ? 0 : kit.equipoSin ? 1 : 2 }; })
    .sort((a, b) => a.est - b.est || String(a.r.fRegistroISO || '').localeCompare(String(b.r.fRegistroISO || '')));
  almGeoPrecargar(l.flatMap(x => x.q.slice(0, 4).map(y => y.a)));
  const n0 = l.filter(x => x.est === 0).length, n1 = l.filter(x => x.est === 1).length;
  const est = x => x.est === 0 ? '<span class="alm-est-t sin">Sin material</span>' : x.est === 1 ? '<span class="alm-est-t pos">Solo recambios</span>' : `<span class="alm-est-t ok">${x.p && x.p.rol === 'equipo' ? 'Equipo' : 'Recambio'}</span>`;
  const quien = x => { if (!x.p) return '—'; const t = x.q.find(y => y.a.tipo === 'tec'), o = x.q.find(y => y.a.tipo === 'ope'); return esc([t && almQuienTxt(t), o && almQuienTxt(o)].filter(Boolean).join(' · ') || '—'); };
  return `<div class="alm-vista-h"><h2>Material de Sin asignar</h2><span>${plural(l.length, 'incidencia')} con modelo reconocido de ${total}${almVer.todos ? '' : ' en tu perfil'}${n0 ? ` · <b class="mal">${n0} sin material</b>` : ''}${n1 ? ` · ${n1} solo con recambios` : ''}</span></div>
    ${l.length ? `<table class="alm-tabla alm-densa"><thead><tr><th>Nº</th><th>Zona</th><th>Cliente · sede</th><th>Modelo</th><th>Material</th><th>Quién lo tiene más cerca</th></tr></thead><tbody>
    ${l.map(x => `<tr onclick="openTicket('${jsq(tkey(x.r))}','res')" title="${esc(x.r.referencia || '')}"><td class="mono">${esc(almNumCorto(x.r))}</td><td class="nw">${esc(zonaPool(x.r))}</td><td class="cort"><b class="alm-cli">${esc(clienteCorto(x.r.descCliente).t)}</b> ${esc(x.r.descSede || '')}</td><td class="mono b">${esc(x.kit.modelo)}</td><td>${est(x)}</td><td class="cort">${quien(x)}</td></tr>`).join('')}</tbody></table>`
      : '<div class="alm-nada">Ninguna incidencia sin asignar con un modelo reconocido.</div>'}
    <div class="dnote">El modelo sale del motivo de apertura y de los comentarios del hilo. Pulsa una fila para abrir la ficha con todo el material.</div>`;
}

// ---- Vista «Sin cobertura»: modelos de las incidencias abiertas de los que nadie de tu perfil tiene equipo ni recambios ----
function almSinCobertura() {
  const vis = new Set(almVisibles('todo').map(a => a.cod)), mods = {};
  almTk().forEach(x => x.m.kits.forEach(kit => {
    const arts = [...kit.equipo, ...kit.pieza].filter(a => !a.posible);
    // Sin equipo ni recambios en el catálogo (solo cables) no hay nada que pedir; con algo en el perfil, está cubierto
    if (!arts.length || arts.some(a => (ALM.porArt[a.c] || []).some(i => vis.has(ALM.lineas[i].a)))) return;
    const g = mods[kit.modelo] = mods[kit.modelo] || { modelo: kit.modelo, tks: [], arts };
    if (!g.tks.includes(x)) g.tks.push(x);
  }));
  return Object.values(mods).map(g => {
    const fuera = g.arts.flatMap(a => (ALM.porArt[a.c] || []).map(i => ALM.lineas[i]).filter(l => !vis.has(l.a) && ALM.alms[l.a].tipo !== 'otro'));
    const q = {}; fuera.forEach(l => { const a = ALM.alms[l.a], k = a.tipo === 'tec' ? a.ops.join('/') : almTitulo(a); q[k] = (q[k] || 0) + l.n; });
    return { ...g, fuera: Object.entries(q).sort((a, b) => b[1] - a[1]) };
  }).sort((a, b) => b.tks.length - a.tks.length || a.modelo.localeCompare(b.modelo));
}
function almVistaCob(l) {
  return `<div class="alm-vista-h"><h2>Sin cobertura</h2><span>${l.length ? plural(l.length, 'modelo') + ' de incidencias abiertas o sin asignar del que nadie' + (almVer.todos ? '' : ' de tu perfil') + ' tiene el equipo ni recambios' : 'Todos los modelos de las incidencias tienen material' + (almVer.todos ? '' : ' en tu perfil')}</span></div>
    ${l.length ? `<table class="alm-tabla alm-densa"><thead><tr><th>Modelo</th><th>Incidencias</th><th>En el catálogo de ATGO</th><th>${almVer.todos ? 'Stock' : 'Fuera de tu perfil'}</th></tr></thead><tbody>
    ${l.map(g => `<tr class="sin-clic"><td class="mono b">${esc(g.modelo)}</td><td>${g.tks.slice(0, 6).map(x => `<button class="alm-tkn${x.pool ? ' pool' : ''}" onclick="openTicket('${jsq(tkey(x.r))}','res')" title="${esc((x.pool ? 'Sin asignar · ' : cleanInitials(x.r.operario) + ' · ') + (x.r.descSede || ''))}">${esc(almNumCorto(x.r))}</button>`).join('')}${g.tks.length > 6 ? `<small> +${g.tks.length - 6}</small>` : ''}</td>
      <td class="cort">${g.arts.slice(0, 2).map(a => `<span title="${esc(a.d)}">${esc(a.d)} <span class="mono">${esc(a.c)}</span></span>`).join('<br>') || '—'}${g.arts.length > 2 ? `<small> y ${g.arts.length - 2} más</small>` : ''}</td>
      <td class="cort">${g.fuera.length ? esc(g.fuera.slice(0, 3).map(([k, n]) => k + (n > 1 ? ' (' + n + ')' : '')).join(' · ')) : '<b class="mal">Nadie en España</b>'}</td></tr>`).join('')}</tbody></table>` : ''}
    <div class="dnote">Lo que habría que pedir o mover. Cuenta el equipo completo y los recambios del modelo; los cables no.</div>`;
}

// ---- Filtros de la tabla y de la búsqueda: tipo (equipo, recambio, cable), marca o modelo, y lo que piden las incidencias ----
const ALM_TIPOS = [['', 'Todo'], ['equipo', 'Equipos'], ['pieza', 'Recambios'], ['cable', 'Cables']];
const almTipoDe = l => l.g === 'herra' ? '' : (ALM.cat[l.c] || {}).rol || '';
function almMarcasDe(l) { if (!l.mm) l.mm = ALM_MARCAS.filter(m => new RegExp('\\b' + m + '\\b').test(l.k)); return l.mm; }
function almPasaFiltros(l, piden) {
  if (almVer.rol && almTipoDe(l) !== almVer.rol) return false;
  if (piden && !piden.has(l.c)) return false;
  if (almVer.mm) { const [t, v] = [almVer.mm.slice(0, 1), almVer.mm.slice(2)]; if (t === 'm' ? !almMarcasDe(l).includes(v) : !((ALM.cat[l.c] || {}).toks || []).includes(v)) return false; }
  return true;
}
// Modelos que merecen chip: letras y cifras (ZD620, 4610-1NR) o cuatro cifras (8300); no resoluciones (203DPI) ni referencias largas
const almTokChip = t => (/^\d{4}$/.test(t) || (/[A-Z]/.test(t) && /\d/.test(t))) && !/DPI$|^\d+[A-Z]?$|^[A-Z]?\d{6,}/.test(t);
function almFiltrosHtml(lineas, conMarcas) {
  const piden = almPiden(), nP = lineas.filter(l => piden.has(l.c)).length;
  let mm = '';
  if (conMarcas) {
    const cm = {}, ct = {}; lineas.forEach(l => { almMarcasDe(l).forEach(m => { cm[m] = (cm[m] || 0) + 1; }); ((ALM.cat[l.c] || {}).toks || []).filter(almTokChip).forEach(t => { ct[t] = (ct[t] || 0) + 1; }); });
    const top = (o, n, min) => Object.entries(o).filter(([, v]) => v >= min).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
    const chips = [...top(cm, 8, 1).map(([k, v]) => ['m:' + k, k.charAt(0) + k.slice(1).toLowerCase(), v]), ...top(ct, 10, 2).map(([k, v]) => ['t:' + k, k, v])];
    if (almVer.mm && !chips.some(c => c[0] === almVer.mm)) chips.unshift([almVer.mm, almVer.mm.slice(2), 0]);
    if (chips.length) mm = `<div class="alm-mm" role="group" aria-label="Marca o modelo">${chips.map(([k, t, v]) => `<button class="alm-mmb${almVer.mm === k ? ' on' : ''}${k[0] === 't' ? ' mono' : ''}" onclick="almVer.mm=almVer.mm==='${jsq(k)}'?'':'${jsq(k)}';renderAlmacen()">${esc(t)}${v ? `<small>${v}</small>` : ''}</button>`).join('')}</div>`;
  }
  return `<div class="alm-filtros"><span class="seg mini" role="group" aria-label="Tipo">${ALM_TIPOS.map(([v, t]) => `<button class="segb${almVer.rol === v ? ' on' : ''}" onclick="almVer.rol='${v}';renderAlmacen()">${t}</button>`).join('')}</span>
    <label class="alm-piden${almVer.piden ? ' on' : ''}" title="Solo el equipo y los recambios de los modelos de las incidencias abiertas y sin asignar${almVer.todos ? '' : ' de tu perfil'}"><input type="checkbox" ${almVer.piden ? 'checked' : ''} onchange="almVer.piden=this.checked;renderAlmacen()"> Lo que piden las incidencias <small>${nP}</small></label>
    ${almVer.rol || almVer.piden || almVer.mm ? '<button class="lnk" onclick="almVer.rol=\'\';almVer.piden=false;almVer.mm=\'\';renderAlmacen()">Quitar filtros</button>' : ''}</div>${mm}`;
}

function renderAlmacen() {
  const root = document.getElementById('viewAlm'); if (!root) return;
  if (ALM && Date.now() - ALM.at > ALM_EDAD_MAX && !almProg && Date.now() - almPedidoAt > 10 * 60000 && hiloFuente()) almPedir();
  if (!ALM) {
    if (!almProg && !almError && hiloFuente()) almPedir();
    root.innerHTML = `<div class="dia-top"><h1>Almacén</h1></div><div class="empty alm-vacio">${ico('caja')}<h2>${almProg ? 'Leyendo los almacenes de ATGO…' : 'Sin datos del almacén'}</h2>
      <div>${almProg ? 'La primera lectura tarda alrededor de un minuto. Puedes seguir trabajando.' : esc(almError || 'Despacho lee el stock en positivo de los almacenes de técnicos y de operaciones. Solo consulta: no cambia nada en ATGO.')}</div>
      <div id="almEstado" class="alm-est">${almEstadoHtml()}</div>${almProg ? '' : `<div class="acts" style="justify-content:center"><button class="btn pri" onclick="almPedir(true)">Leer el almacén</button></div>`}</div>`;
    return;
  }
  const ae = document.activeElement, focoId = ae && (ae.id === 'almQ' || ae.id === 'almTec') ? ae.id : '', foco = focoId ? ae.selectionStart : null;
  const q = almNorm(almVer.q).split(/\s+/).filter(Boolean);
  const vis = almVisibles(), visSet = new Set(vis.map(a => a.cod));
  // Por técnico (todos sus almacenes juntos) y por almacén de operaciones; agrupados por zona o ciudad
  const ent = {};
  vis.forEach(a => {
    const id = a.tipo === 'tec' ? 'op:' + a.ops[0] : 'al:' + a.cod;
    const e = ent[id] = ent[id] || { id, tipo: a.tipo, titulo: almTitulo(a), alms: [], grupo: a.grupo, op: a.tipo === 'tec' ? a.ops[0] : '' };
    e.alms.push(a);
  });
  const lineasDe = e => { const s = new Set(e.alms.map(a => a.cod)); return ALM.lineas.filter(l => s.has(l.a)); };
  Object.values(ent).forEach(e => { const l = lineasDe(e), cs = new Set(e.alms.map(a => a.cod)); e.n = l.length; e.hits = q.length ? l.filter(x => almCoincide(x, q)).length : e.n; e.rep = (ALM.reponer || []).filter(r => cs.has(r.a)); });
  // Filtro por siglas (o nombre) del técnico; los almacenes de operaciones se filtran por su nombre
  const tq = almNorm(almVer.tec).trim();
  const pasaTec = e => !tq || (e.op ? e.alms.some(a => a.ops.some(op => op.startsWith(tq))) || almNorm(almNombreOp(e.op)).includes(tq) : almNorm(e.titulo).includes(tq));
  const lista = Object.values(ent).filter(e => (!q.length || e.hits) && pasaTec(e));
  const zonasPerfil = ZONAS_TEC.map(z => z.nombre);
  const grupos = {}; lista.forEach(e => { (grupos[e.grupo] = grupos[e.grupo] || []).push(e); });
  const ordenG = Object.keys(grupos).sort((a, b) => ((zonasPerfil.indexOf(a) + 1 || 99) - (zonasPerfil.indexOf(b) + 1 || 99)) || a.localeCompare(b));
  if (almVer.sel && !ent[almVer.sel]) almVer.sel = '';
  const sel = almVer.sel ? ent[almVer.sel] : null;
  // Por provincia: primero sus almacenes de operaciones (central, local, operaciones, genérico) y debajo sus técnicos
  const ordenOpe = e => ['Central', 'Local', 'Principal', 'Operaciones', 'Almacén', 'Genérico'].indexOf(e.alms[0].clase);
  const izq = ordenG.length ? ordenG.map(g => { const conOpe = grupos[g].some(e => e.tipo !== 'tec'); return `<div class="alm-g">${esc(g)}<span>${grupos[g].length}</span></div>` + grupos[g].sort((a, b) => (a.tipo === 'tec' ? 1 : 0) - (b.tipo === 'tec' ? 1 : 0) || (a.tipo !== 'tec' && ordenOpe(a) - ordenOpe(b)) || a.titulo.localeCompare(b.titulo)).map(e => `<button class="alm-it${almVer.sel === e.id ? ' on' : ''}${e.tipo === 'ope' ? ' ope' : conOpe ? ' bajo' : ''}${e.op && TECNICOS.includes(e.op) ? ' mio' : ''}" onclick="almVer.sel='${jsq(e.id)}';almVer.cat='';almVer.mm='';almVer.vista='';almVer.tkTodas=false;almVer.cbTodos=false;renderAlmacen()">
      <span class="alm-it-t"><b>${esc(e.titulo)}</b><small>${esc(e.op ? (almNombreOp(e.op) || e.alms.map(a => a.clase).join(' · ')) : e.alms[0].clase + ' · ' + e.alms[0].cod)}</small></span>${e.rep.length ? `<i class="alm-rep" title="${e.rep.length} ${e.rep.length === 1 ? 'artículo' : 'artículos'} por debajo del mínimo: reponer">${e.rep.length}</i>` : ''}<em>${q.length ? e.hits + '<small>/' + e.n + '</small>' : e.n}</em></button>`).join(''); }).join('')
    : `<div class="alm-nada">${tq && !Object.values(ent).some(pasaTec) ? 'Ningún técnico con «' + esc(almVer.tec) + '»' + (almVer.todos ? '' : ' en tu perfil') + '.' : q.length ? 'Nadie tiene «' + esc(almVer.q) + '»' + (almVer.todos ? '' : ' en tu perfil') + '.' : 'Sin almacenes con stock.'}</div>`;
  // Cifras de las vistas de incidencias (para los botones de arriba)
  const tk = almTk(), sinMat = tk.filter(x => x.pool && x.m.sinMaterial).length, nSin = tk.filter(x => x.pool).length, cob = almSinCobertura();
  let der;
  // Reponer: técnicos y almacenes (de lo que ves) con artículos por debajo del stock mínimo de ATGO
  const conRep = Object.values(ent).filter(e => e.rep.length && pasaTec(e));
  if (almVer.vista === 'sin') der = almVistaSin();
  else if (almVer.vista === 'cob') der = almVistaCob(cob);
  else if (almVer.rep && !sel) {
    const orden = conRep.sort((a, b) => ((zonasPerfil.indexOf(a.grupo) + 1 || 99) - (zonasPerfil.indexOf(b.grupo) + 1 || 99)) || (a.tipo === 'tec' ? 0 : 1) - (b.tipo === 'tec' ? 0 : 1) || b.rep.length - a.rep.length);
    const uds = orden.reduce((t, e) => t + e.rep.reduce((x, r) => x + r.falta, 0), 0);
    der = `<div class="alm-vista-h"><h2>Reponer</h2><span>${orden.length} ${orden.length === 1 ? 'técnico o almacén' : 'técnicos o almacenes'} por debajo del stock mínimo de ATGO${almVer.todos ? '' : ' en tu perfil'} · faltan ${uds} uds</span></div>
      ${orden.length ? orden.map(e => { const rs = e.rep.slice().sort((a, b) => b.falta - a.falta || a.d.localeCompare(b.d)); return `<div class="alm-rep-b"><button class="alm-rep-h" onclick="almVer.sel='${jsq(e.id)}';almVer.cat='reponer';renderAlmacen()"><b>${esc(e.titulo)}</b><small>${esc(e.op ? almNombreOp(e.op) : e.alms[0].clase)} · ${esc(e.grupo)}</small><span>${rs.length} ${rs.length === 1 ? 'artículo' : 'artículos'} ›</span></button>
        ${rs.slice(0, 5).map(r => `<div class="alm-rep-l"><span>${esc(r.d)} <span class="mono">${esc(r.c)}</span></span><span class="${r.n ? '' : 'cero'}">${r.n}/${r.min}</span><b>+${r.falta}</b></div>`).join('')}${rs.length > 5 ? `<div class="alm-rep-l mas">y ${rs.length - 5} más</div>` : ''}</div>`; }).join('') : '<div class="alm-nada">Nadie está por debajo del mínimo.</div>'}`;
  } else if (sel) {
    const todas = lineasDe(sel), piden = almVer.piden ? almPiden() : null;
    const l = todas.filter(x => almCoincide(x, q) && almPasaFiltros(x, piden)), cats = {}; l.forEach(x => { cats[x.g] = (cats[x.g] || 0) + 1; });
    const enRep = almVer.cat === 'reponer' && sel.rep.length > 0;
    const cat = enRep ? 'reponer' : cats[almVer.cat] ? almVer.cat : '', vl = enRep ? sel.rep.slice() : l.filter(x => !cat || x.g === cat);
    // Orden por columna (clic en la cabecera; otro clic invierte). Por defecto, por categoría y artículo
    const ord = almVer.orden, dir = almVer.asc ? 1 : -1, cl = x => ALM.alms[x.a].clase;
    const cmp = { cat: (a, b) => ALM_CATS.findIndex(c => c[0] === a.g) - ALM_CATS.findIndex(c => c[0] === b.g) || a.d.localeCompare(b.d), d: (a, b) => a.d.localeCompare(b.d), c: (a, b) => a.c.localeCompare(b.c, 'es', { numeric: true }), a: (a, b) => cl(a).localeCompare(cl(b)) || a.d.localeCompare(b.d), n: (a, b) => a.n - b.n || a.d.localeCompare(b.d), f: (a, b) => a.falta - b.falta || a.d.localeCompare(b.d), m: (a, b) => a.min - b.min || a.d.localeCompare(b.d) }[ord] || ((a, b) => a.d.localeCompare(b.d));
    vl.sort((a, b) => dir * cmp(a, b));
    const th = (k, t, c) => `<th class="${c || ''}${ord === k ? ' on' : ''}"><button onclick="almOrden('${k}')" title="Ordenar por ${t.toLowerCase()}">${t}${ord === k ? (almVer.asc ? ' ▲' : ' ▼') : ''}</button></th>`;
    const tipoTxt = { equipo: 'equipo', pieza: 'recambio', cable: 'cable' };
    const pidenSet = almPiden();
    const filaRep = x => `<tr onclick="almVer.q='${jsq(x.c)}';almVer.sel='';almVer.cat='';renderAlmacen()" title="Ver quién lo tiene para reponerlo">
        <td>${esc(x.d)}</td><td class="mono">${esc(x.c)}</td><td>${esc(cl(x))}</td><td class="num${x.n ? '' : ' cero'}"><b>${x.n}</b></td><td class="num">${x.min}${x.max > x.min ? ` <small>máx. ${x.max}</small>` : ''}</td><td class="num falta"><b>+${x.falta}</b></td></tr>`;
    const fila = x => `<tr onclick="almVer.q='${jsq(x.c)}';almVer.sel='';renderAlmacen()" title="Ver quién más tiene este artículo">
        <td>${esc(x.d)}${x.s ? ' <i class="alm-serie" title="Con número de serie">S/N</i>' : ''}${pidenSet.has(x.c) ? ' <i class="alm-pide" title="Lo pide alguna incidencia abierta o sin asignar">incidencia</i>' : ''}</td><td class="tipo">${esc(tipoTxt[almTipoDe(x)] || '')}</td><td class="mono">${esc(x.c)}</td><td>${esc(cl(x))}</td><td class="num"><b>${x.n}</b>${x.r !== x.n ? ` <small title="Disponible">${x.r} disp.</small>` : ''}</td></tr>`;
    let cuerpo;
    if (enRep) { if (ord === 'cat') vl.sort((a, b) => b.falta - a.falta || a.d.localeCompare(b.d)); cuerpo = vl.map(filaRep).join(''); }
    else if (ord === 'cat' && !cat) { let g = ''; cuerpo = vl.map(x => { const h = x.g !== g ? `<tr class="alm-cat-f"><td colspan="5">${esc(ALM_CAT_LAB[x.g])}<small>${cats[x.g]}</small></td></tr>` : ''; g = x.g; return h + fila(x); }).join(''); }
    else cuerpo = vl.map(fila).join('');
    const uds = todas.reduce((s, x) => s + x.n, 0), filtrado = l.length !== todas.length;
    der = `<div class="alm-det-h"><div class="alm-det-t"><h2>${esc(sel.titulo)}${sel.op ? ` <small>${esc(almNombreOp(sel.op))}</small>` : ''}</h2>
        <div class="alm-det-s">${esc(sel.grupo)} · ${sel.alms.map(a => `<span title="${esc(a.des)}">${esc(a.clase)} <span class="mono">${esc(a.cod)}</span></span>`).join(' · ')}</div></div>
        <div class="alm-kpis"><span><b>${todas.length}</b>artículos</span><span><b>${uds}</b>uds</span>${sel.rep.length ? `<span class="rep"><b>${sel.rep.length}</b>reponer</span>` : ''}</div></div>
      <div class="alm-info">${almTkHtml(sel)}${almCambiosHtml(sel)}</div>
      <div class="alm-fams"><button class="chip sm${cat ? '' : ' active'}" onclick="almVer.cat='';renderAlmacen()">Todo · ${l.length}</button>${ALM_CATS.filter(([k]) => cats[k]).map(([k, t]) => `<button class="chip sm${cat === k ? ' active' : ''}" title="${esc(ALM_CAT_TIT[k])}" onclick="almVer.cat='${k}';renderAlmacen()">${esc(t)} · ${cats[k]}</button>`).join('')}${sel.rep.length ? `<button class="chip sm alm-chip-rep${enRep ? ' active' : ''}" title="${esc(ALM_REP_TIT)}" onclick="almVer.cat='reponer';renderAlmacen()">Reponer · ${sel.rep.length}</button>` : ''}</div>
      ${enRep ? '' : almFiltrosHtml(todas, true)}
      ${vl.length ? `<table class="alm-tabla alm-densa"><thead><tr>${th('d', 'Artículo')}${enRep ? '' : '<th class="tipo">Tipo</th>'}${th('c', 'Código')}${th('a', 'Almacén')}${th('n', 'Uds', 'num')}${enRep ? th('m', 'Mín', 'num') + th('f', 'Falta', 'num') : ''}</tr></thead><tbody>${cuerpo}</tbody></table>` : `<div class="alm-nada">Nada con ${filtrado ? 'estos filtros' : 'este filtro'}.</div>`}`;
  } else if (q.length) {
    // Quién tiene lo buscado: por artículo, los almacenes (visibles) que lo tienen
    const piden = almVer.piden ? almPiden() : null;
    const tecOk = l => { if (!tq) return true; const a = ALM.alms[l.a]; return a.tipo === 'tec' ? a.ops.some(op => op.startsWith(tq)) || a.ops.some(op => almNorm(almNombreOp(op)).includes(tq)) : almNorm(almTitulo(a)).includes(tq); };
    const base = ALM.lineas.filter(l => visSet.has(l.a) && tecOk(l) && almCoincide(l, q));
    const arts = {}; base.forEach(l => { if (almPasaFiltros(l, piden)) (arts[l.c] = arts[l.c] || { c: l.c, d: l.d, f: l.f, l: [] }).l.push(l); });
    const al = Object.values(arts).sort((a, b) => b.l.length - a.l.length || a.d.localeCompare(b.d));
    // Lo que existe en el catálogo de ATGO pero no tiene stock (aquí o en ningún sitio): también se enseña, en rojo
    const sinSt = Object.values(ALM.cat || {}).filter(a => !arts[a.c] && almCoincide(a, q) && (!almVer.rol || a.rol === almVer.rol) && (!piden || piden.has(a.c)) && !base.some(l => l.c === a.c)).sort((a, b) => a.d.localeCompare(b.d));
    const nQ = new Set(al.flatMap(a => a.l.map(l => l.a))).size;
    der = `<div class="alm-vista-h"><h2>«${esc(almVer.q)}»</h2><span>${plural(al.length, 'artículo')} · ${nQ} ${nQ === 1 ? 'almacén lo tiene' : 'almacenes lo tienen'}${almVer.todos ? '' : ' en tu perfil'}</span></div>
      ${almFiltrosHtml(base, false)}
      ${al.slice(0, 60).map(a => `<div class="alm-res"><div class="alm-res-a"><b>${esc(a.d)}</b><span class="mono">${esc(a.c)}</span><small title="${esc(ALM_CAT_TIT[almCat(a.c)])}">${esc(ALM_CAT_LAB[almCat(a.c)])}</small><span class="alm-res-n">${a.l.reduce((s, l) => s + l.n, 0)} uds</span></div>
        <div class="alm-fi-q">${a.l.map(l => ({ l, a: ALM.alms[l.a] })).sort((x, y) => ((zonasPerfil.indexOf(x.a.grupo) + 1 || 99) - (zonasPerfil.indexOf(y.a.grupo) + 1 || 99)) || (x.a.tipo === 'tec' ? -1 : 1)).map(({ l, a: x }) => `<button class="alm-q ${x.tipo}${x.ops.some(op => TECNICOS.includes(op)) ? ' mio' : ''}" onclick="almVer.sel='${jsq(x.tipo === 'tec' ? 'op:' + x.ops[0] : 'al:' + x.cod)}';renderAlmacen()" title="${esc(x.des)}">${esc(x.tipo === 'tec' ? x.ops.join('/') : almTitulo(x))}<small>${esc(x.grupo)}${l.n > 1 ? ' · ' + l.n + ' uds' : ''}</small></button>`).join('')}</div></div>`).join('')}
      ${al.length > 60 ? `<div class="alm-nada">Y ${al.length - 60} artículos más: afina la búsqueda.</div>` : ''}
      ${sinSt.length ? `<div class="alm-rol">Dados de alta en ATGO sin stock${almVer.todos ? '' : ' en tu perfil'} · ${sinSt.length}</div>${sinSt.slice(0, 30).map(a => `<div class="alm-fi cero"><div class="alm-fi-a"><b>${esc(a.d)}</b><span class="mono">${esc(a.c)}</span><span class="alm-fi-n">Sin stock</span></div></div>`).join('')}` : ''}`;
  } else {
    // Sin nada elegido: resumen con accesos a las vistas
    const tot = vis.reduce((s, a) => s + a.n, 0), tecs = Object.values(ent).filter(e => e.tipo === 'tec').length, opes = Object.values(ent).filter(e => e.tipo !== 'tec').length;
    const tarjeta = (v, n, t, s, mal) => `<button class="alm-card${mal ? ' mal' : ''}" onclick="${v}"><b>${n}</b><span>${t}</span><small>${s}</small></button>`;
    der = `<div class="alm-vista-h"><h2>Resumen</h2><span>${plural(tecs, 'técnico')} y ${almPl(opes)} de operaciones con ${tot.toLocaleString('es-ES')} artículos en stock${almVer.todos ? '' : ' en tu perfil'}</span></div>
      <div class="alm-cards">${tarjeta("almVer.vista='sin';renderAlmacen()", sinMat, 'Sin asignar sin material', `de ${plural(nSin, 'incidencia')} con modelo reconocido`, sinMat > 0)}
        ${tarjeta("almVer.vista='cob';renderAlmacen()", cob.length, cob.length === 1 ? 'Modelo sin cobertura' : 'Modelos sin cobertura', 'nadie' + (almVer.todos ? '' : ' de tu perfil') + ' tiene equipo ni recambios', cob.length > 0)}
        ${ALM.conMinimos ? tarjeta("almVer.rep=true;almVer.vista='';renderAlmacen()", conRep.length, 'Por reponer', 'técnicos o almacenes bajo el stock mínimo', false) : ''}</div>
      <p class="alm-ayuda">Elige un técnico o un almacén a la izquierda, o busca un artículo, un código o un modelo (p. ej. <button class="lnk" onclick="almVer.q='4610';renderAlmacen()">4610</button>, <button class="lnk" onclick="almVer.q='cabezal';renderAlmacen()">cabezal</button>, <button class="lnk" onclick="almVer.q='ZD620';renderAlmacen()">ZD620</button>).</p>`;
  }
  const vistas = [['', 'Stock'], ['sin', `Sin asignar${sinMat ? ' · ' + sinMat : ''}`], ['cob', `Sin cobertura${cob.length ? ' · ' + cob.length : ''}`]];
  const completa = almVer.vista === 'sin' || almVer.vista === 'cob';
  root.innerHTML = `<div class="dia-top"><h1>Almacén</h1>
      <div class="acts"><span class="seg mini" role="group" aria-label="Vista">${vistas.map(([v, l]) => `<button class="segb${(almVer.vista || '') === v && !(v === '' && almVer.rep && !sel) ? ' on' : ''}" onclick="almVer.vista='${v}';almVer.rep=false;renderAlmacen()" title="${v === 'sin' ? 'Material de cada incidencia sin asignar' : v === 'cob' ? 'Modelos de las incidencias de los que nadie tiene material' : 'Stock por técnico y almacén'}">${l}</button>`).join('')}</span>
        ${ALM.conMinimos ? `<button class="btn sm ${almVer.rep && !sel && !completa ? 'pri' : 'ghost'}" onclick="almVer.rep=!(almVer.rep&&!almVer.sel&&!almVer.vista);almVer.vista='';almVer.sel='';almVer.q='';renderAlmacen()" title="${esc(ALM_REP_TIT)}">${ico('alerta')} Reponer${conRep.length ? ' · ' + conRep.length : ''}</button>` : ''}
        <span class="seg mini">${[[false, 'Mi perfil'], [true, 'Todos']].map(([v, l]) => `<button class="segb${almVer.todos === v ? ' on' : ''}" onclick="almVer.todos=${v};renderAlmacen()">${l}</button>`).join('')}</span>
        <button class="btn sm ghost" onclick="almPedir(true)"${almProg ? ' disabled' : ''} title="Volver a leer el stock de ATGO (tarda alrededor de un minuto)">${ico('repetir')} Actualizar</button></div></div>
    <div class="alm-barra"><label class="alm-busca">${ico('buscar')}<input id="almQ" type="search" placeholder="Buscar artículo, código o modelo…" value="${esc(almVer.q)}" oninput="almVer.q=this.value;almVer.sel='';almVer.rep=false;almVer.vista='';clearTimeout(window.__almT);window.__almT=setTimeout(renderAlmacen,180)" autocomplete="off"></label>
      <span id="almEstado" class="alm-est">${almEstadoHtml()}</span>${almError ? `<span class="alm-err">${esc(almError)}</span>` : ''}</div>
    <div class="alm-cols${completa ? ' completa' : ''}">${completa ? '' : `<nav class="alm-lista" aria-label="Técnicos y almacenes"><div class="alm-lista-f"><label class="alm-tec">${ico('buscar')}<input id="almTec" type="search" placeholder="Siglas del técnico" value="${esc(almVer.tec)}" maxlength="20" oninput="almVer.tec=this.value;clearTimeout(window.__almT);window.__almT=setTimeout(renderAlmacen,150)" autocomplete="off" spellcheck="false"></label>
      <span class="seg mini">${[['todo', 'Todo'], ['tec', 'Técnicos'], ['ope', 'Operaciones']].map(([v, l]) => `<button class="segb${almVer.tipo === v ? ' on' : ''}" onclick="almVer.tipo='${v}';renderAlmacen()">${l}</button>`).join('')}</span></div>${izq}</nav>`}<section class="alm-det">${der}</section></div>
    <div class="dnote">Solo lo que tiene stock en positivo. Consulta: Despacho no cambia nada en el almacén de ATGO.</div>`;
  if (foco != null) { const i = document.getElementById(focoId); if (i) { i.focus(); try { i.setSelectionRange(foco, foco); } catch (e) {} } }
}
