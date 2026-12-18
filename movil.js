// ===== Despacho móvil: vista de consulta dentro de la página de ATGO (Android, sin PC ni servidor) =====
// Lee con leer() (siempre GET). La única escritura es guardarFicha(): asignar técnico y fecha de visita, con la misma
// réplica del guardado de ATGO que usa el PC, confirmación previa y comprobación posterior (lo comprueba tests/pruebas.js).
// El token no sale de esta página. Lo guardado (última carga) se borra solo tras 7 días sin uso.
// El bloque «Copias» viene de la PWA y de atgo-sync.js: las pruebas exigen que siga idéntico a su original.
(function () {
'use strict';
{
  // Ya abierta en esta pestaña: se enseña. Si su ventana desapareció de la página (ATGO la rehízo), se cierra lo anterior y se abre de nuevo
  const prev = window.__despachoMovil, viva = document.getElementById('despacho-movil');
  if (prev && viva) { viva.style.display = ''; return; }
  if (prev) { try { if (typeof prev.salir === 'function') prev.salir(); } catch (e) { /* versión anterior: se sustituye igualmente */ } delete window.__despachoMovil; }
}
const MOVIL_VERSION = '1.17.0';
const EN_APP = /DespachoApp\//.test(navigator.userAgent);   // dentro de la app Android «Despacho»
const CLAVE = 'despachoMovil_v1', PARALELO = 6, TIEMPO_MS = 40000, CADUCA_MS = 7 * 86400000, REFRESCO_MS = 10 * 60000, AL_VOLVER_MS = 2 * 60000;
const ESTADOS_ATGO = [10, 20, 30, 40, 80, 100, 110];
const ESTADOS_SIN_SLA = ['FUERA DE MANTENIMIENTO'];
// Incidencias de los técnicos: solo estos estados (con o sin fecha). Pedir menos estados acelera la carga: ATGO tarda por ticket devuelto
const ESTADOS_INC = ['PRESENCIAL', 'FUERA DE MANTENIMIENTO', 'PTE. MOVER MATERIAL', 'MATERIAL PTE. FABRICANTE', 'EN FABRICANTE', 'PUESTO OPERATIVO'];
const enInc = r => ESTADOS_INC.some(e => norm(e) === norm(r.estado));
// El hilo de cada incidencia solo se vuelve a leer si hace falta: visita de hoy en PRESENCIAL (progreso), cambió el estado o el técnico, o tiene más de 6 h
const HILO_MAX_MS = 6 * 3600000;
const hiloAlDia = (r, hoy, ahora) => { const d = E.der[r.key]; return !!d && 'com' in d && d.e === r.estado && d.o === r.operario && !(r.fVisita === hoy && esPresencial(r)) && ahora - (d.at || 0) < HILO_MAX_MS; };
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// ---- Copias (no editar aquí) ----
const ZONAS_BASE = [
  { nombre:'DISPATCHER',     ops:['AMRG'], dispatcher:true },
  { nombre:'SEVILLA/HUELVA', ops:['DSG','ACAB','CLH','JGAM'] },
  { nombre:'CÓRDOBA/JAÉN',   ops:['JCGM'] },
  { nombre:'GRANADA',        ops:['LGV','ADJC'] },
  { nombre:'ALMERÍA',        ops:['LEOC','IFF'] },
  { nombre:'MÁLAGA',         ops:['JVR','ILG','MMHG','FMNT'] },
  { nombre:'CÁDIZ',          ops:['EACL','AAR','DSJ','JRHG'] },
  { nombre:'CEUTA',          ops:['JIFC'], apoyo:['DSJ','AAR','EACL','JRHG'] },
  { nombre:'MELILLA',        ops:['PHEP'], apoyo:['JVR','ILG','FMNT','MMHG'] },
  { nombre:'EXTREMADURA',    ops:['MLOR'], apoyo:['DSG','ACAB','CLH','JGAM'] },
  // DSP2 · Cataluña y Levante
  { nombre:'MURCIA',            ops:['RUFB','GAS'], dsp:'DSP2' },
  { nombre:'ALICANTE',          ops:['JLAR','DOB','FMDT'], dsp:'DSP2' },
  { nombre:'VALENCIA/CASTELLÓN', ops:['AHC','EMPC','JPV'], dsp:'DSP2' },
  { nombre:'CATALUÑA',          ops:['JHT','MRME','JMLZ','JGIM','ALA','AGR','JJCH','OALC'], dsp:'DSP2' },
  // DSP3 · Madrid-Centro
  { nombre:'MADRID',            ops:['ADGG','AGUR','JCY','ASAR','ALV','IRP','JMIO','LOM'], dsp:'DSP3' },
  { nombre:'CIUDAD REAL',       ops:['JICN','ANAR'], dsp:'DSP3' },
  // DSP4 · Norte
  { nombre:'CASTILLA Y LEÓN',   ops:['JCCT','MREE','AGOR','JLMG','CVA','ZETA'], dsp:'DSP4' },
  { nombre:'ARAGÓN',            ops:['JRAM'], dsp:'DSP4' },
  { nombre:'GALICIA',           ops:['JMPL','JSF','PRG'], dsp:'DSP4' },
  { nombre:'ASTURIAS/CANTABRIA', ops:['CMDF','MACR','LABEL','ABEC'], dsp:'DSP4' },
  { nombre:'NORTE',             ops:['CBUP','OAM','JRMO','JAIS'], dsp:'DSP4' },
  // DSP5 · Baleares-Portugal
  { nombre:'BALEARES',          ops:['GOMILA','FASG','JMV','TIKKA'], dsp:'DSP5' },
  { nombre:'PORTUGAL',          ops:['TICASGEST'], dsp:'DSP5' }
];
const ESTADO_COLOR = { 'presencial':'#2f8f87', 'puesto operativo':'#4f9a5b', 'fuera de mantenimiento':'#7d8790', 'material pte. fabricante':'#8e6cc4', 'pte. mover material':'#c9862b', 'en fabricante':'#4a7fcf', 'escalado tier1':'#d0544a', 'cerrado':'#5f8f6a' };
const ESTADOS = ['PRESENCIAL','PUESTO OPERATIVO','FUERA DE MANTENIMIENTO','MATERIAL PTE. FABRICANTE','PTE. MOVER MATERIAL','EN FABRICANTE','ESCALADO TIER1'];
const PALETTE = ['#2f8f87','#c9862b','#5b8dd9','#a97fd1','#c9527a','#5ea86f','#d9614f','#8b98a3'];
const POOL_ZONA = { 'XXX-SVQ': 'SEVILLA/HUELVA', 'XXX-CA': 'CÁDIZ', 'XXX-MA': 'MÁLAGA', 'XXX-G': 'GRANADA', 'XXX-AL': 'ALMERÍA', 'XXX-J': 'CÓRDOBA/JAÉN', 'XXX-0EXTREM': 'EXTREMADURA', 'XXX-0CEUTA': 'CEUTA', 'XXX-0MELILL': 'MELILLA' };
const HILO_SISTEMA = [/^el usuario \S+ ha (iniciado|finalizado|pausado|reanudado|cerrado|reabierto)/i, /^incidencia asignada a/i, /^se ha (cambiado|modificado) el estado/i,
  /^el ticket ha cambiado del estado/i, /^cambio caducidad:/i, /^\S+ ha firmado el parte de trabajo/i, /^\[SM\][^-]*- Service Manager - Actualizaci/i];
const ESTADOS_CIERRE = ['CERRADO', 'CERRADO PTE. PRESUPUESTO', 'PUESTO OPERATIVO', 'PTO. OPERATIVO PTE. ENVÍO PRESUPUESTO', 'PTO. OPERATIVO PTE. ACEPTACIÓN PRESUPUESTO'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const CAD_RE = /caduc|vencimiento|\bvence\b|fecha\s+l[ií]mite|\bsla\b/i;
const PROV_ZONA = { sevilla: 'SEVILLA/HUELVA', huelva: 'SEVILLA/HUELVA', cordoba: 'CÓRDOBA/JAÉN', jaen: 'CÓRDOBA/JAÉN', granada: 'GRANADA', almeria: 'ALMERÍA', malaga: 'MÁLAGA', cadiz: 'CÁDIZ', ceuta: 'CEUTA', melilla: 'MELILLA', badajoz: 'EXTREMADURA', caceres: 'EXTREMADURA',
  murcia: 'MURCIA', cartagena: 'MURCIA', alicante: 'ALICANTE', alacant: 'ALICANTE', valencia: 'VALENCIA/CASTELLÓN', castellon: 'VALENCIA/CASTELLÓN', castello: 'VALENCIA/CASTELLÓN',
  barcelona: 'CATALUÑA', girona: 'CATALUÑA', gerona: 'CATALUÑA', lleida: 'CATALUÑA', lerida: 'CATALUÑA', tarragona: 'CATALUÑA',
  madrid: 'MADRID', 'ciudad real': 'CIUDAD REAL',
  leon: 'CASTILLA Y LEÓN', valladolid: 'CASTILLA Y LEÓN', burgos: 'CASTILLA Y LEÓN', salamanca: 'CASTILLA Y LEÓN', zamora: 'CASTILLA Y LEÓN', palencia: 'CASTILLA Y LEÓN', segovia: 'CASTILLA Y LEÓN', soria: 'CASTILLA Y LEÓN', avila: 'CASTILLA Y LEÓN',
  zaragoza: 'ARAGÓN', huesca: 'ARAGÓN', teruel: 'ARAGÓN',
  galicia: 'GALICIA', coruna: 'GALICIA', 'a coruna': 'GALICIA', lugo: 'GALICIA', ourense: 'GALICIA', orense: 'GALICIA', pontevedra: 'GALICIA', vigo: 'GALICIA',
  asturias: 'ASTURIAS/CANTABRIA', oviedo: 'ASTURIAS/CANTABRIA', gijon: 'ASTURIAS/CANTABRIA', cantabria: 'ASTURIAS/CANTABRIA', santander: 'ASTURIAS/CANTABRIA',
  'pais vasco': 'NORTE', euskadi: 'NORTE', guipuzkoa: 'NORTE', vizcaya: 'NORTE', bizkaia: 'NORTE', bilbao: 'NORTE', guipuzcoa: 'NORTE', gipuzkoa: 'NORTE', alava: 'NORTE', araba: 'NORTE', vitoria: 'NORTE', navarra: 'NORTE', pamplona: 'NORTE', rioja: 'NORTE', logrono: 'NORTE', donostia: 'NORTE', 'san sebastian': 'NORTE',
  baleares: 'BALEARES', balears: 'BALEARES', mallorca: 'BALEARES', menorca: 'BALEARES', ibiza: 'BALEARES', eivissa: 'BALEARES',
  portugal: 'PORTUGAL', lisboa: 'PORTUGAL', porto: 'PORTUGAL', faro: 'PORTUGAL', braga: 'PORTUGAL', coimbra: 'PORTUGAL' };
const PROV_RE = Object.entries(PROV_ZONA).map(([k, z]) => [new RegExp('(^|[^a-z0-9])' + k + '([^a-z0-9]|$)'), z]);
function norm(s){ return String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').trim(); }
function cleanInitials(s){ return String(s||'').toUpperCase().replace(/[.\s]/g,'').trim(); }
function horaMin(h){ const m = /^(\d{1,2}):(\d{2})/.exec(h || ''); return m ? (+m[1])*60 + (+m[2]) : 9999; }
function esPresencial(r){ return norm(r.estado).includes('presencial'); }
function colorFor(s){
  const str = String(s||'—');
  let h = 0; for (let i=0;i<str.length;i++) h = (h*31 + str.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function ordenVisita(a, b, hoyT){
  const clave = r => { const d = parseEs(r.fVisita); if (!d) return [1, 0]; const t = d.getTime(); return t >= hoyT ? [0, t] : [2, -t]; };
  const x = clave(a), y = clave(b);
  return x[0] - y[0] || x[1] - y[1] || horaMin(a.desdeHora) - horaMin(b.desdeHora);
}
function ordenEstado(e){ const i = ESTADOS.findIndex(x => norm(x) === norm(e)); return i < 0 ? 99 : i; }
function parseEs(s) { const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s || ''); return m ? new Date(+m[3], +m[2] - 1, +m[1], 12) : null; }
function esCierre(estado) { const n = norm(estado); return ESTADOS_CIERRE.some(c => norm(c) === n); }
function fechasEnTexto(t, refTs) {
  const out = [], ref = new Date(refTs || Date.now());
  const add = (idx, y, mo, d, hh, mm, conAnio) => {
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || hh > 23 || mm > 59) return;
    const dt = new Date(y, mo - 1, d, hh, mm);
    if (dt.getMonth() !== mo - 1) return;   // 31/02 y similares
    if (!conAnio && dt.getTime() < ref.getTime() - 60 * 86400000) dt.setFullYear(y + 1);
    out.push({ ts: dt.getTime(), idx, conHora: !(hh === 23 && mm === 59) });
  };
  const hora = '(?:[^\\d\\n]{0,14}?(\\d{1,2})[:h.](\\d{2}))?';
  let m;
  const re1 = new RegExp('(?<![\\d/])(\\d{1,2})[\\/\\-.](\\d{1,2})(?:[\\/\\-.](\\d{2,4}))?(?![\\d/])' + hora, 'g');
  while ((m = re1.exec(t))) {
    let y = m[3] ? +m[3] : ref.getFullYear(); if (y < 100) y += 2000;
    add(m.index, y, +m[2], +m[1], m[4] != null ? +m[4] : 23, m[5] != null ? +m[5] : 59, !!m[3]);
  }
  const re2 = new RegExp('(\\d{1,2})\\s+de\\s+(' + MESES.join('|') + ')(?:\\s+(?:de|del)\\s+(\\d{4}))?' + hora, 'gi');
  while ((m = re2.exec(t))) {
    add(m.index, m[3] ? +m[3] : ref.getFullYear(), MESES.indexOf(m[2].toLowerCase()) + 1, +m[1], m[4] != null ? +m[4] : 23, m[5] != null ? +m[5] : 59, !!m[3]);
  }
  return out.sort((a, b) => a.idx - b.idx);
}
function caducidadHiloCalc(h) {
  let best = null;
  h.items.slice().sort((a, b) => a.ts - b.ts).forEach(i => {
    if (!CAD_RE.test(i.t)) return;
    const f = fechasEnTexto(i.t, i.ts);
    if (!f.length) return;
    const last = f[f.length - 1];   // "de X a Y": la nueva es la última que aparece
    best = { ts: last.ts, conHora: last.conHora, src: 'hilo', msgTs: i.ts, autor: i.n || i.u, texto: i.t };
  });
  return best;
}
function cadNivel(c) {
  const h = (c.ts - Date.now()) / 3600000;
  return h < 0 ? 'venc' : h < 24 ? 'urg' : h < 72 ? 'pronto' : 'ok';
}
function zonaDeTexto(t) { const p = norm(t || ''); if (!p || p === 'null') return null; for (const [re, z] of PROV_RE) if (re.test(p)) return z; return null; }
function poblacionDe(r) { const l = typeof lugarHilo === 'function' ? lugarHilo(r) : null; return l ? l.pob : norm(r.poblacion || String(r.domicilio || '').split(',').pop()); }
function pascua(y){
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1, 12);
}
const festCache = {};
function festivosNacionales(y){
  if (festCache[y]) return festCache[y];
  const vs = pascua(y); vs.setDate(vs.getDate() - 2);
  const f = (m, d, n) => [y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'), n];
  return festCache[y] = [f(1, 1, 'Año Nuevo'), f(1, 6, 'Reyes'), [isoHoy(vs), 'Viernes Santo'], f(5, 1, 'Fiesta del Trabajo'), f(8, 15, 'Asunción'),
    f(10, 12, 'Fiesta Nacional'), f(11, 1, 'Todos los Santos'), f(12, 6, 'Constitución'), f(12, 8, 'Inmaculada'), f(12, 25, 'Navidad')];
}
function sedeKey(r) { const k = norm((r.descCliente || r.cli || '') + '|' + (r.descSede || r.sede || '')); return typeof sedeGenerica === 'function' && sedeGenerica(r) ? k + '|' + poblacionDe(r) : k; }
const ymdToEs = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; };
const hhmm = (iso) => { const t = isoTs(iso); if (!t) return ''; const d = new Date(t); return isNaN(d) ? '' : d.toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
function proyectoDe(t) { const v = t.numProy ?? t.codProyecto ?? t.codProy ?? null; return v === null || v === undefined || v === 'NULL' ? null : String(v).trim(); }
function mapTicket(t) {
    const id = t.incidenciaId || {};
    const dir = [t.direccion || t.domicilio, t.poblacion].filter(v => v && v !== 'NULL').join(', ');
    return {
      key: id.periodo + '/' + id.codSerie + '/' + id.codInc,
      num: String(id.periodo ?? '') + String(id.codSerie ?? '') + String(id.codInc ?? ''),
      url: 'https://atgo.tier1.es/#/mistickets/' + id.periodo + '/' + id.codSerie + '/' + id.codInc,
      fVisita: ymdToEs(t.fechaVisita),
      desdeHora: t.horaInicioVisita || '',
      hastaHora: t.horaFinVisita || '',
      fRegistro: hhmm(t.fechaRegistro),
      fRegistroISO: t.fechaRegistro || '',
      email: t.email && t.email !== 'NULL' ? t.email : '',
      telefono: t.telefono && t.telefono !== 'NULL' ? String(t.telefono) : '',
      poblacion: t.poblacion && t.poblacion !== 'NULL' ? t.poblacion : '',
      provincia: t.provincia && t.provincia !== 'NULL' ? t.provincia : '',
      descSede: t.sedeDescripcion || '',
      referencia: t.suReferencia || t.referencia || '',
      operario: String(t.codOpe || '').trim().toUpperCase(),
      desOperario: t.desOpe || '',
      estado: t.desEstado || '',
      descCliente: t.desCli || '',
      codCli: t.codCli, idSede: t.idSede, codSede: t.codSede, sedeTicket: t.sedeDescripcion, numProy: t.numProy, codProy: t.codProy, desProy: t.desProy,
      tipo: t.desTipoEle || '',
      proyecto: proyectoDe(t),
      elemento: t.codElemento && t.codElemento !== 'NULL' ? String(t.codElemento) : '',   // código IT del equipo (reincidencias)
      domicilio: dir
    };
  }
const isoTs = (s) => { const d = new Date(String(s || '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2').replace(/(T[\d:.]+)(?:Z|[+-]00:00)$/, '$1')); return isNaN(d) ? 0 : d.getTime(); };
function urlGuardado(d, cambios) {
    const f = { ...d, ...(cambios || {}) };
    const v = x => (x === null || x === undefined) ? 'null' : encodeURIComponent(String(x));
    const id = d.incidenciaId;
    const fv = f.fechaVisita ? String(f.fechaVisita).slice(0, 10) : null;
    const q = ['estado=' + v(f.estado), 'codArt=' + (f.codArt ? v(f.codArt) : ''), 'tieneGarantia=' + v(f.tieneGarantia)];
    if (f.fechaGarantia != null) q.push('fechaGarantia=' + v(String(f.fechaGarantia).replace(/\//g, '-')));
    q.push('codElemento=' + v(f.codElemento), 'codOpe=' + v(f.codOpe));
    if (fv) q.push('fechaVisita=' + v(fv));
    q.push('inicioVisita=' + v(f.horaInicioVisita), 'finVisita=' + v(f.horaFinVisita), 'codSeveridad=' + v(f.codSeveridad), 'codTipoEle=' + v(f.codTipoEle),
      'codDivision=' + v(f.codDivision), 'suReferencia=' + v(f.suReferencia), 'codCli=' + v(f.codCli), 'desCli=' + v(f.desCli), 'domicilio=' + v(f.domicilio),
      'poblacion=' + v(f.poblacion), 'provincia=' + v(f.provincia), 'cp=' + v(f.cp), 'telefono=' + v(f.telefono), 'email=' + v(f.email), 'cif=' + v(f.cif));
    if (f.idSede != null) q.push('idSede=' + v(f.idSede));
    q.push('datosRecepcion=' + v(f.datosRecepcion), 'docCompra=null', 'actualiza=true', 'geolocalizacion=null', 'nombre=' + v('El usuario'),
      'numProy=' + v(f.numProy || null), 'codAct=' + (f.codAct ? v(f.codAct) : ''));
    return '/api/v1/atgo/incidencias/' + encodeURIComponent(id.periodo) + '/' + encodeURIComponent(id.codSerie) + '/' + encodeURIComponent(id.codInc) + '?' + q.join('&');
  }
const CAMPOS_SISTEMA = new Set(['virtualOrderAsc', 'virtualOrderDesc', 'fechaCierrePostVenta', 'usuario']);
function compararFichas(a, b) {
    const out = {};
    new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => {
      if (CAMPOS_SISTEMA.has(k)) return;
      const x = JSON.stringify(a[k] === undefined ? null : a[k]), y = JSON.stringify(b[k] === undefined ? null : b[k]);
      if (x !== y) out[k] = { antes: a[k] === undefined ? null : a[k], despues: b[k] === undefined ? null : b[k] };
    });
    return out;
  }
// Almacén: el cruce del material con las incidencias es el de la PWA (almacen.js), copiado tal cual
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
function almFamilia(txt) { const t = String(txt || '').toUpperCase(); const f = ALM_FAMILIAS.find(([, , re]) => re.test(t)); return f ? f[0] : 'otros'; }
const TICKET_FAMILIAS = [
  ['pesaje', /BALANZA|B[AÁ]SCULA|NO PESA/], ['lectura', /PISTOLA|ESC[AÁ]NER|SCANNER|LECTOR|MAGELLAN|GRYPHON/], ['cajon', /CAJ[OÓ]N|PORTAMONEDAS/],
  ['pago', /PIN ?PAD|DAT[AÁ]FONO/], ['impresion', /IMPRESOR|NO IMPRIME|CABEZAL|RODILLO/],
  ['equipos', /\bPC\b|ORDENADOR|MONITOR|PANTALLA|\bTPV|CAPTURADOR|\bPDA|TERMINAL|TABLET|TECLADO/], ['red', /SWITCH|ROUTER|\bAP\b|PUNTO DE ACCESO|WIFI|SIN RED|TEL[EÉ]FONO/],
];
const ALM_MARCAS = ['DATALOGIC', 'MAGELLAN', 'GRYPHON', 'SYMBOL', 'ZEBRA', 'HONEYWELL', 'TOSHIBA', 'IBM', 'EPSON', 'BIZERBA', 'DIBAL', 'HP', 'LENOVO', 'DELL', 'WINCOR', 'NIXDORF', 'DIEBOLD', 'APG', 'STAR', 'METAPACE', 'NEWLAND', 'YEALINK', 'ARUBA', 'CISCO', 'TP-LINK', 'POSIFLEX', 'ELO', 'METTLER', 'EPELSA', 'SUNMI', 'INGENICO', 'VERIFONE', 'CITIZEN', 'BIXOLON', 'SAMSUNG', 'ZKTECO', 'APPROX', 'LOGITECH', 'EWENT'];
const ALM_PIEZAS = [[/NO IMPRIME|IMPRIME MAL|CABEZAL|LATERAL|BORROS|DESVA/, /CABEZAL/], [/RODILLO|ATASC|NO SACA|NO AVANZA|PAPEL/, /RODILLO|MUELLE ARRASTRE|RECOGEDOR/],
  [/CABLE|HOLGURA|SE SALE|PELADO/, /CABLE/], [/NO ENCIENDE|NO CARGA|ALIMENTA|FUENTE/, /FUENTE|F\.?\s?A\.|ALIMENT|CARGADOR|BATER/], [/CUNA|BASE/, /CUNA|BASE/],
  [/CERRADURA|LLAVE|NO ABRE|CERRADO/, /BOMB[IÍ]N|LLAVE|MUELLE/], [/PESA|C[EÉ]LULA/, /C[EÉ]LULA/]];
const ALM_MAGELLAN = /\bM[AE]G[UA]?[AE]LL?AN\b/g;
const almNorm = s => String(s || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const almAlnum = s => almNorm(s).replace(/[^A-Z0-9]/g, '');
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
const ALM_ROL_CABLE = /^(CABLE|CAB\b|LATIGUILLO|F\.?\s?A\.|FUENTE|ALIMENTADOR|CARGADOR|TRANSFORMADOR|ADAPTADOR|CONVERSOR|ALARGADOR)/;
const ALM_ROL_PIEZA = /^(CABEZAL|CRISTAL|CARCASA|TAPA|RODILLO|PLACA|INTERFA|BATER|CUNA|BASE|MUELLE|BOMB[IÍ]N|LLAVE|DISPLAY|SOPORTE|MOTOR|SENSOR|CUCHILLA|CORTADOR|CUTTER|FLEX|BISAGRA|PLATO|C[EÉ]LULA|VENTANA|TECLADO|PLANTILLA|CONTROLADORA|PANTALLA|TARJETA|MEMORIA|DISCO|KIT|JUEGO|REPUESTO|RECAMBIO|PALANCA|ENGRANAJE|PUERTA|BANDEJA|CORREA|EJE|M[OÓ]DULO|VENTILADOR|BOT[OÓ]N|PULSADOR|CONECTOR|LENTE|ESPEJO|CABLEADO|GUIA|GUÍA|MARCO|PIE|PEANA|BRAZO|CAJ[OÓ]N INTERIOR|BANDEJA)/;
const ALM_PIEZA_EN = /\b(CABEZ|CABEZAL|CBZL|INYECTOR|CRISTAL|CARCASA|TAPA|RODILLO|PLACA|TONER|T[OÓ]NER|CARTUCHO|TAMBOR|BATER[IÍ]A|RECAMBIO|REPUESTO|CUCHILLA|CORTADOR|FLEX)\b/;
const ALM_ES_EQUIPO = /IMPRESORA|ESC[AÁ]NER|SCANNER|LECTOR|PISTOLA|BALANZA|B[AÁ]SCULA|PIN ?PAD|DAT[AÁ]FONO|MONITOR|\bTPV\b|ORDENADOR|PORT[AÁ]TIL|SWITCH|ROUTER/;
const ALM_NO_MODELO = /^(RJ\d+|USB\d*|DB\d+|PS2|HDMI\d*|VGA\d*|DVI\d*|\d+(V|W|M|MM|CM|MT|PIN|PINES|P|MB|GB|TB|HZ|K|A|MAH|X\d+)|OM\d|CAT\d[A-Z]?|C\d{1,2}|V\d(\.\d)?|\d{1,2}|\d{5})$/;
function almRol(d) {
  const t = almNorm(d).replace(/^[\s*\-=.]+/, '');
  if (ALM_ROL_CABLE.test(t) || (/\bCABLE\b/.test(t) && !/\+\s*CABLE/.test(t) && !ALM_ES_EQUIPO.test(t))) return 'cable';
  if (ALM_ROL_PIEZA.test(t) || (ALM_PIEZA_EN.test(t) && !ALM_ES_EQUIPO.test(t.slice(0, 12)))) return 'pieza';
  return 'equipo';
}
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
function almFamEquipo(txt) { const t = almNorm(txt), f = ALM_FAMILIAS.find(([k, , re]) => k !== 'cables' && re.test(t)); return f ? f[0] : ''; }
function almCatalogo(d, porArt, lineas) {
  const cat = {};
  const pon = (c, des) => { c = String(c || '').trim(); if (!c || cat[c]) return; cat[c] = { c, d: String(des || '').trim(), rol: almRol(des), f: almFamilia(des), fe: almFamEquipo(des), toks: almTokens(des), k: almNorm(c + ' ' + des), ka: almAlnum(c + des) }; };
  (d.articulos || []).forEach(([c, des]) => pon(c, des));
  Object.keys(porArt).forEach(c => pon(c, lineas[porArt[c][0]].d));
  return cat;
}
function almUds(c) { return (ALM.porArt[c] || []).reduce((s, i) => { const l = ALM.lineas[i]; return s + (ALM.alms[l.a].tipo !== 'otro' ? l.n : 0); }, 0); }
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
const almPrincipal = kit => kit.equipo.find(x => x.n > 0 && !x.posible) || kit.pieza.find(x => x.n > 0 && !x.posible) || kit.equipo.find(x => x.n > 0) || kit.pieza.find(x => x.n > 0) || null;
// ---- Fin de las copias ----

const iso = d => { const x = d || new Date(); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const isoHoy = d => iso(d);   // para festivosNacionales (copia de app.js)
const hoyEs = () => { const x = new Date(); return String(x.getDate()).padStart(2, '0') + '/' + String(x.getMonth() + 1).padStart(2, '0') + '/' + x.getFullYear(); };
const hora = ts => new Date(ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Iconos: todos del mismo dibujo (trazo 2, 24×24) y del mismo tamaño
const IC = { tel: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>', caja: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>', buscar: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>', recargar: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v4.5h-4.5"/>', mas: '<circle cx="12" cy="5" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="19" r="1.4" fill="currentColor"/>', cerrar: '<path d="M6 6l12 12M18 6 6 18"/>', volver: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', borrar: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>' };
const ic = (n, t) => `<svg viewBox="0 0 24 24" width="${t || 22}" height="${t || 22}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
const plural = (n, s) => n + ' ' + s + (n === 1 ? '' : 's');
const estadoColor = e => ESTADO_COLOR[norm(e)] || (/cerrad|operativo/.test(norm(e)) ? '#5f8f6a' : '#7d8790');
const esCerrado = e => /cerrad/i.test(e || '');
const sinSla = r => ESTADOS_SIN_SLA.some(e => norm(e) === norm(r.estado));
const dspZona = z => z.dsp || 'DSP1';
const PERFILES = ['DSP1', 'DSP2', 'DSP3', 'DSP4', 'DSP5', 'COORD'];
// ---- Técnicos: los que edita el usuario en la PWA (⚙ › Técnicos), que el móvil pide a su servidor (/equipos) ----
// Solo siglas por DSP, la zona de cada técnico movido y quién no está disponible hoy. Sin servidor valen los del código.
const CLAVE_EQ = 'despachoMovilEquipos_v1', CLAVE_SRV = 'despachoMovilSrv_v1';
const ZONAS_CODIGO = ZONAS_BASE.map(z => ({ ...z, ops: z.ops.slice() }));
let EQ = null, eqEstado = '', eqPedidoAt = 0, zonasMemo = {};
const leerLS = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const srvCfg = () => { const v = leerLS(CLAVE_SRV); return v && v.u && v.c ? v : null; };
const eqValido = q => !!q && typeof q === 'object' && !!q.tecs && typeof q.tecs === 'object' && PERFILES.some(p => Array.isArray(q.tecs[p]));
function aplicarEquipos(q) {
  ZONAS_BASE.splice(0, ZONAS_BASE.length, ...ZONAS_CODIGO.map(z => ({ ...z, ops: z.ops.slice() })));
  EQ = eqValido(q) ? q : null; zonasMemo = {};
  if (!EQ) return;
  // Altas y cambios de zona de la nómina, como hace la PWA (moverEnZonas): '' = sin zona
  Object.entries(EQ.mov || {}).forEach(([op, zn]) => {
    ZONAS_BASE.forEach(z => { if (!z.dispatcher) z.ops = z.ops.filter(x => x !== op); });
    const z = zn && ZONAS_BASE.find(x => x.nombre === zn && !x.dispatcher); if (z) z.ops.push(op);
  });
}
aplicarEquipos(leerLS(CLAVE_EQ));
const zonaDe = op => { const c = cleanInitials(op), z = ZONAS_BASE.find(x => x.ops.includes(c)); return z ? z.nombre : ''; };
// Zonas del perfil. Con los técnicos de la PWA: sus zonas con solo los técnicos del perfil y, aparte, los que no tienen zona
function zonasDe(p) {
  if (!EQ || !Array.isArray(EQ.tecs[p])) return ZONAS_BASE.filter(z => p === 'COORD' || dspZona(z) === p);
  if (zonasMemo[p]) return zonasMemo[p];
  const mios = new Set(EQ.tecs[p]), base = ZONAS_BASE.map(z => ({ ...z, ops: z.ops.filter(op => mios.has(op)) })).filter(z => z.ops.length);
  const sin = EQ.tecs[p].filter(op => !ZONAS_BASE.some(z => z.ops.includes(op)));
  return (zonasMemo[p] = sin.length ? [...base, { nombre: p === 'COORD' ? 'SIN ZONA' : p, ops: sin, extra: true }] : base);
}
const opsDe = p => [...new Set(zonasDe(p).flatMap(z => z.ops))];
const noDisp = op => !!EQ && Array.isArray(EQ.fuera) && EQ.fuera.includes(op);
// Teléfono del técnico y frases rápidas: los de la PWA, que llegan con los técnicos (GET /equipos)
const telDe = op => { const t = EQ && EQ.tel && EQ.tel[op]; return typeof t === 'string' && /^\+?\d{6,15}$/.test(t) ? t : ''; };
const FRASES_DEF = ['Material enviado a GLS. Recógelo antes de ir.', 'Contacta con el encargado antes de acudir.', 'Visita confirmada con el cliente para el {fecha}.', 'Por favor, finaliza el ticket en ATGO al terminar.', 'Cliente ilocalizable: reintenta mañana y deja comentario.'];
const frasesM = () => EQ && Array.isArray(EQ.frases) && EQ.frases.length ? EQ.frases.filter(f => typeof f === 'string') : FRASES_DEF;   // de baja o de vacaciones hoy: no se propone
function perfilInicial() {
  const c = cleanInitials(localStorage.getItem('codigoOperario') || ''), z = ZONAS_BASE.find(x => x.ops.includes(c));
  if (EQ) { const p = PERFILES.find(x => x !== 'COORD' && (EQ.tecs[x] || []).includes(c)); if (p) return p; }
  return z ? dspZona(z) : 'DSP1';
}
// Pide los técnicos al servidor (como mucho una vez por minuto). true si han cambiado
async function cargarEquipos(forzar) {
  const sv = srvCfg(); if (!sv) { eqEstado = ''; return false; }
  if (!forzar && Date.now() - eqPedidoAt < 60000) return false;
  eqPedidoAt = Date.now();
  const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
  try {
    const r = await fetch(sv.u.replace(/\/+$/, '') + '/equipos', { headers: { Authorization: 'Bearer ' + sv.c }, cache: 'no-store', signal: c.signal });
    if (r.status === 401) throw new Error('clave incorrecta');
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'el servidor respondió ' + r.status);
    const q = await r.json(); if (!eqValido(q)) throw new Error('respuesta no válida');
    const huella = x => JSON.stringify(x ? [x.tecs, x.mov, x.fuera, x.tel, x.frases] : null), cambia = huella(q) !== huella(EQ);
    q.recibido = Date.now();
    try { localStorage.setItem(CLAVE_EQ, JSON.stringify(q)); } catch (e) { /* sin sitio: se usa en esta sesión */ }
    if (cambia) aplicarEquipos(q); else EQ.recibido = q.recibido;
    eqEstado = ''; return cambia;
  } catch (e) { eqEstado = e.name === 'AbortError' ? 'el servidor no responde' : (e.message === 'Failed to fetch' ? 'no se llega al servidor' : e.message || 'error'); return false; }
  finally { clearTimeout(t); }
}
function eqResumen() {
  const sv = srvCfg();
  if (!sv) return 'Técnicos: los del código. Pon el servidor para tener los de Despacho.';
  if (!EQ) return 'Técnicos: los del código' + (eqEstado ? ' · ' + eqEstado : ' · esperando al servidor');
  return 'Técnicos de Despacho' + (EQ.recibido ? ' · ' + hora(EQ.recibido) : '') + (eqEstado ? ' · ' + eqEstado + ' (se usa la última lista)' : '');
}
function token() {
  let t = localStorage.getItem('token');
  try { const j = JSON.parse(t); if (typeof j === 'string') t = j; } catch (e) { /* ya es texto */ }
  return t;
}
function sesionCaducada() { const exp = Number(localStorage.getItem('expires')); return !token() || (!!exp && exp * 1000 < Date.now()); }
// Única salida hacia ATGO: siempre lectura
async function leer(ruta) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), TIEMPO_MS);
  try {
    const r = await fetch('/api/v1/atgo' + ruta, { headers: { Authorization: 'Bearer ' + token(), Accept: 'application/json' }, signal: c.signal });
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('sesion'), { sesion: true });
    if (!r.ok) throw new Error('ATGO respondió ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

// Única escritura: guardar la ficha completa al asignar (como la web de ATGO). Solo a una ficha de incidencia.
async function guardarFicha(url) {
  if (!/^\/api\/v1\/atgo\/incidencias\/\d+\/[^/?]+\/\d+\?/.test(url)) throw new Error('destino no permitido');
  const c = new AbortController(), t = setTimeout(() => c.abort(), TIEMPO_MS);
  try {
    const r = await fetch(url, { method: 'PUT', headers: { Authorization: 'Bearer ' + token() }, signal: c.signal });
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('sesion'), { sesion: true });
    if (!r.ok) throw new Error('ATGO respondió ' + r.status);
  } finally { clearTimeout(t); }
}
// Estado y comentario desde la ficha (como la PWA): solo tras confirmar, una vez, comprobados después y sin reintento.
// Solo dos destinos: cambiar el estado de una incidencia (PUT) y añadir un comentario a su hilo (POST)
const tkRuta = k => { if (!/^\d+\/[^/]+\/\d+$/.test(k || '')) throw new Error('ticket no válido'); return k.split('/').map(encodeURIComponent).join('/'); };
const pad2 = n => String(n).padStart(2, '0');
const ahoraAtgo = () => { const d = new Date(); return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); };
async function escribirAtgo(url, op) {
  if (!/^\/api\/v1\/atgo\/(incidencias\/cambiar-estado\/\d+\/[^/?]+\/\d+\/\d+|hilo\/\d+\/[^/?]+\/\d+\?currentDateTime=[^&]+&geolocalizacion=null)$/.test(url)) throw new Error('destino no permitido');
  const c = new AbortController(), t = setTimeout(() => c.abort(), TIEMPO_MS);
  try {
    const r = await fetch(url, { ...op, headers: { Authorization: 'Bearer ' + token(), ...(op.body ? { 'Content-Type': 'text/plain' } : {}) }, signal: c.signal });
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('sesion'), { sesion: true });
    if (!r.ok) throw new Error('ATGO respondió ' + r.status);
  } finally { clearTimeout(t); }
}
const ponerEstado = (k, est) => { if (!ESTADOS_ATGO.includes(est)) throw new Error('estado no válido'); return escribirAtgo('/api/v1/atgo/incidencias/cambiar-estado/' + tkRuta(k) + '/' + est, { method: 'PUT' }); };
const comentarHilo = (k, txt) => { const t = String(txt || '').trim(); if (!t || t.length > 4000) throw new Error('comentario vacío o demasiado largo'); return escribirAtgo('/api/v1/atgo/hilo/' + tkRuta(k) + '?currentDateTime=' + encodeURIComponent(ahoraAtgo()) + '&geolocalizacion=null', { method: 'POST', body: t }); };
let estadosM = null, escribiendo = false;
async function cargarEstadosM() {
  if (!estadosM) { const l = await leer('/estados'); estadosM = (Array.isArray(l) ? l : []).filter(x => x && ESTADOS_ATGO.includes(x.estado) && x.desEstado).map(x => ({ estado: x.estado, des: String(x.desEstado).trim() })); }
  return estadosM;
}
const sinEsp = t => String(t || '').replace(/\s+/g, ' ').trim();
// Primero el estado y, si quedó bien, el comentario. Cada uno se vuelve a leer de ATGO para comprobarlo
async function estadoYComentario(k, est, txt) {
  if (escribiendo) return { ok: false, error: 'Ya hay un cambio en curso.' };
  escribiendo = true;
  try {
    if (est) {
      await ponerEstado(k, est.estado);
      const d = await leer('/incidencias/' + tkRuta(k));
      if (norm(d && d.desEstado) !== norm(est.des)) return { ok: false, error: 'ATGO indica ahora el estado ' + ((d && d.desEstado) || 'desconocido') + '. Revísalo en ATGO.' + (txt ? ' El comentario no se ha enviado.' : '') };
    }
    if (txt) {
      await comentarHilo(k, txt);
      const items = await leerHilo(k);
      if (!items.some(i => sinEsp(i.t) === sinEsp(txt))) return { ok: false, estadoOk: !!est, error: (est ? 'El estado ha cambiado, pero el comentario ' : 'ATGO aceptó el comentario, pero ') + 'no aparece en el hilo: revísalo en ATGO.' };
    }
    return { ok: true };
  } catch (e) {
    if (e.sesion) { sesionMala = true; pintarEstado(); }
    return { ok: false, error: e.sesion ? 'La sesión de ATGO ha caducado: vuelve a entrar y repítelo.' : e.name === 'AbortError' ? 'ATGO no ha respondido: revisa en ATGO si se guardó antes de repetirlo.' : e.message || 'error' };
  } finally { escribiendo = false; }
}
const TECNICOS = () => [...new Set([...ZONAS_BASE.flatMap(z => z.ops), ...(EQ ? Object.values(EQ.tecs).flat() : [])])];
let asignando = false;
// Lee la ficha, guarda solo lo pedido, la vuelve a leer y compara campo a campo; si cambió algo más, la deja como estaba
async function asignar(k, camb) {
  if (asignando) return { ok: false, error: 'Ya hay una asignación en curso.' };
  asignando = true;
  try {
    if (!/^\d+\/[^/]+\/\d+$/.test(k || '')) throw new Error('Incidencia no válida.');
    if (camb.codOpe != null && !TECNICOS().includes(camb.codOpe)) throw new Error('Técnico no válido.');
    if (camb.fechaVisita != null && !/^\d{4}-\d{2}-\d{2}$/.test(camb.fechaVisita)) throw new Error('Fecha no válida.');
    ['horaInicioVisita', 'horaFinVisita'].forEach(h => { if (camb[h] != null && !/^\d{2}:\d{2}$/.test(camb[h])) throw new Error('Hora no válida.'); });
    const [pe, se, co] = k.split('/').map(encodeURIComponent), ruta = '/incidencias/' + pe + '/' + se + '/' + co;
    const antes = await leer(ruta);
    let fallo = null;
    try { await guardarFicha(urlGuardado(antes, camb)); } catch (e) { if (e.sesion) throw e; fallo = e; }
    const despues = await leer(ruta), dif = compararFichas(antes, despues);
    const esperados = new Set(['codOpe', 'desOpe', 'fechaVisita', 'horaInicioVisita', 'horaFinVisita']);
    const inesperados = Object.keys(dif).filter(x => !esperados.has(x));
    const pedidos = Object.keys(camb).filter(x => x === 'fechaVisita' ? String(despues.fechaVisita || '').slice(0, 10) !== camb.fechaVisita : String(despues[x] || '').trim().slice(0, x === 'codOpe' ? 99 : 5).toUpperCase() !== String(camb[x] || '').toUpperCase());
    if (inesperados.length) {
      let bien = false;
      try { await guardarFicha(urlGuardado(antes, {})); bien = !Object.keys(compararFichas(antes, await leer(ruta))).length; } catch (e) { /* se avisa abajo */ }
      return { ok: false, error: 'ATGO cambió también ' + inesperados.join(', ') + (bien ? '. Se ha dejado la ficha como estaba.' : '. NO se pudo dejar como estaba: revísala en ATGO.') };
    }
    if (pedidos.length) return { ok: false, error: fallo ? (fallo.name === 'AbortError' ? 'ATGO no respondió' : fallo.message) + '. La ficha sigue como estaba.' : 'ATGO no aplicó: ' + pedidos.join(', ') + '.' };
    return { ok: true, despues };
  } catch (e) {
    if (e.sesion) sesionMala = true;
    return { ok: false, error: e.sesion ? 'La sesión de ATGO ha caducado.' : e.name === 'AbortError' ? 'ATGO no responde. Mira la ficha antes de repetir.' : e.message };
  } finally { asignando = false; }
}

// ---- Estado ----
let E = { perfil: null, at: 0, tecs: {}, pool: {}, poolDesc: {}, der: {}, salidas: {}, fuera: {}, salidasDia: '', cierres: null, atTecs: 0, rapida: false };   // cierres: los del día elegido en Actividad   // tecs/pool: por operario. der: lo deducido del hilo. fuera: las de hoy que pasaron a otro estado (para Actividad)
let cargando = false, recargar = false, fin = 0, total = 0, fallos = 0, sesionMala = false, aviso = '', pintaT = null;
let diaHoy = 'hoy', abiertosM = {}, busq = '';   // Hoy | Mañana; rutas de mañana desplegadas; última búsqueda
let tab = 'hoy', filtroInc = '', estadoInc = '', zonaInc = '', verMi = true, abiertos = {}, abiertosInc = {}, selSin = null;   // selSin: Set con las marcadas en Sin asignar (null = sin seleccionar)
function guardar() {
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ ...E, ultimoUso: Date.now() }));
  } catch (e) { aviso = 'No se han podido guardar los datos en este móvil'; }
}
function recuperar() {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE));
    if (g && Date.now() - (g.ultimoUso || g.at || 0) < CADUCA_MS) { E = { ...E, ...g }; } else localStorage.removeItem(CLAVE);
  } catch (e) { /* sin datos guardados */ }
  if (!E.perfil) E.perfil = perfilInicial();
  if (E.salidasDia !== iso()) { E.salidas = {}; E.fuera = {}; E.salidasDia = iso(); }
}
// Solo los técnicos del perfil elegido (lo guardado o lo que llegue de una carga de otro perfil no se muestra)
const filas = () => { const s = new Set(opsDe(E.perfil)); return Object.keys(E.tecs).filter(op => s.has(op)).flatMap(op => E.tecs[op]); };
const pendientes = () => Object.values(E.pool).flat();
const todas = () => [...filas(), ...pendientes()];
const ticket = k => todas().find(r => r.key === k) || E.salidas[k] || E.fuera[k] || ((E.cierres && E.cierres.items) || []).find(r => r.key === k) || null;
const cad = r => { const d = E.der[r.key]; return d && d.cad && !sinSla(r) ? d.cad : null; };
const zonaPool = r => {
  const op = cleanInitials(r.operario), d = String(E.poolDesc[op] || r.desOperario || '').replace(/^PENDIENTE( DE)? ASIGNAR\s*/i, '');
  const z = POOL_ZONA[op] || zonaDeTexto(d);
  // Sede genérica (la del cliente, p. ej. Carrefour en S. S. de los Reyes): su provincia no dice dónde es
  const t = r.descSede && norm(r.descSede) === norm(r.descCliente || '') ? null : zonaDeTexto(r.provincia) || zonaDeTexto(r.poblacion);
  // La bolsa de Sevilla también trae tickets de Córdoba o Badajoz: manda la provincia si es otra zona del mismo DSP (como la PWA)
  const zb = n => ZONAS_BASE.find(x => x.nombre === n), a = zb(z), b = zb(t);
  if (a && b && t !== z && !b.dispatcher && (a.dsp || 'DSP1') === (b.dsp || 'DSP1')) return t;
  return z || t || (d.replace(/[()]/g, '').trim().toUpperCase() || 'OTRA ZONA');
};
const cadTexto = c => { const d = new Date(c.ts), h = c.conHora ? ' ' + hora(c.ts) : ''; return iso(d) === iso() ? 'hoy' + h : iso(d) === iso(new Date(Date.now() + 86400000)) ? 'mañana' + h : DIAS[d.getDay()].slice(0, 3) + ' ' + d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }) + h; };

// ---- Carga: primero se ve lo guardado y cada técnico se sustituye al llegar ----
async function lista(op, estados) {
  const q = 'estado.in=' + estados.join('-') + ',codOpe.equals=' + encodeURIComponent(op), out = [];
  for (let p = 0; p < 20; p++) {
    const d = await leer('/incidencias/listado?page=' + p + '&size=100&sort=fechaRegistro,asc&q=' + q), c = Array.isArray(d && d.content) ? d.content : [];
    c.forEach(t => out.push(mapTicket(t)));
    if (d.last !== false || !c.length) break;
  }
  return out;
}
// «El ticket ha cambiado del estado X al estado Y»: así lo escribe ATGO en el hilo, con autor y hora
const CAMBIO_RE = /^el ticket ha cambiado del estado (.+?) (?:al estado|a) (.+?)\.?$/i, ACT_DIAS = 8;
function cambioDe(t) { const m = CAMBIO_RE.exec(String(t || '').replace(/\s+/g, ' ').trim()); return m ? { de: m[1].trim(), a: m[2].trim() } : null; }
function cambiosDe(items, desde) { return items.filter(i => i.ts >= desde).map(i => { const c = cambioDe(i.t); return c ? { ts: i.ts, u: cleanInitials(i.u), de: c.de, a: c.a } : null; }).filter(Boolean).slice(-40); }
function deducir(r, items) {
  const orden = items.slice().sort((a, b) => a.ts - b.ts), hoy = iso(), tec = cleanInitials(r.operario);
  let prog = null;
  orden.forEach(i => { if (!i.ts || iso(new Date(i.ts)) !== hoy) return; const m = /el usuario (\S+) ha (finalizado|iniciado) el ticket/i.exec(i.t || ''); if (m && cleanInitials(m[1]) === tec) prog = /^fin/i.test(m[2]) ? 'd' : 'c'; });
  // Motivo (el primer mensaje que no es del sistema) y, para el almacén, los comentarios que siguen: el modelo suele llegar en uno
  const uti = orden.map(i => i.t.replace(/\s+/g, ' ').trim()).filter(t => t && !HILO_SISTEMA.some(re => re.test(t))), mot = uti[0] || '';
  const com = uti.slice(1).filter((t, i, a) => a.indexOf(t) === i).join(' · ').slice(-600);
  const c = caducidadHiloCalc({ items: orden });
  return { cad: c ? { ts: c.ts, conHora: c.conHora } : null, prog, mot: mot.slice(0, 500), com, camb: cambiosDe(orden, Date.now() - ACT_DIAS * 86400000) };
}
async function leerHilo(k) {
  const [p, s, c] = k.split('/');
  const d = await leer('/hilo/' + encodeURIComponent(p) + '/' + encodeURIComponent(s) + '/' + encodeURIComponent(c));
  return (Array.isArray(d) ? d : []).map(x => ({ ts: isoTs(x.hiloIncidenciaId && x.hiloIncidenciaId.fechaRegistro), u: x.usuario || '', n: x.nombre || '', t: String(x.descripcion || '').trim() }));
}
// ---- Almacén (solo lectura): stock en positivo de los almacenes del perfil cada 3 h y catálogo una vez al día ----
// Si el stock tiene más de 3 h o es de otro perfil no se enseña nada (mejor nada que algo viejo) mientras se vuelve a leer
const CLAVE_ALM = 'despachoMovilAlm_v1', ALM_FRESCO_MS = 3 * 3600000, ALM_DIA_MS = 86400000;
let AG = { cat: null, catAt: 0, codigos: {}, codAt: 0, filas: [], perfil: '', at: 0 }, ALM = null, almLeyendo = false, almErr = '', almMemoM = {};
function guardarAlm() { try { localStorage.setItem(CLAVE_ALM, JSON.stringify(AG)); } catch (e) { /* sin sitio: se usa en esta sesión */ } }
function ponerAlm() {
  const alms = {}, lineas = [], porArt = {};
  Object.entries(AG.codigos).forEach(([c, d]) => { alms[c] = almInfo(c, d); });
  AG.filas.forEach(([a, c, d, n]) => { if (!alms[a]) alms[a] = almInfo(a, ''); const i = lineas.push({ a, c, d, n, f: almFamilia(d), k: almNorm(c + ' ' + d), ka: almAlnum(c + d) }) - 1; (porArt[c] = porArt[c] || []).push(i); });
  ALM = { at: AG.at, alms, lineas, porArt, cat: almCatalogo({ articulos: AG.cat || [] }, porArt, lineas) }; almMemoM = {};
}
try { const g = JSON.parse(localStorage.getItem(CLAVE_ALM)); if (g && g.at) { AG = { ...AG, ...g }; ponerAlm(); } } catch (e) { /* sin datos guardados */ }
const almFresco = () => !!ALM && AG.perfil === E.perfil && Date.now() - AG.at < ALM_FRESCO_MS;
// Almacenes del perfil: los de sus técnicos y los de operaciones de sus zonas
function almsDelPerfil(p) {
  const ops = new Set(opsDe(p)), zonas = new Set(zonasDe(p).map(z => z.nombre));
  return Object.entries(AG.codigos).map(([c, d]) => almInfo(c, d)).filter(a => a.tipo === 'tec' ? a.ops.some(o => ops.has(o)) : a.tipo === 'ope' && zonas.has(a.grupo)).map(a => a.cod);
}
async function cargarAlmacen() {
  if (almLeyendo || cargando || sesionMala || almFresco()) return;
  const perfil = E.perfil, ahora = Date.now(), filas = [];
  almLeyendo = true; almErr = ''; pintarEstado();
  try {
    // Una vez al día: el catálogo de artículos y los códigos de almacén (de los traspasos; los que no traen nombre se miran una vez)
    if (!AG.cat || ahora - AG.catAt > ALM_DIA_MS) {
      const l = await leer('/articulo');
      AG.cat = (Array.isArray(l) ? l : []).map(a => [String((a && a.codArt) || '').trim(), String((a && a.desArt) || '').trim()]).filter(([c, d]) => c && /[A-Za-zÀ-ÿ].*[A-Za-zÀ-ÿ].*[A-Za-zÀ-ÿ]/.test(d)); AG.catAt = ahora;
    }
    if (!AG.codAt || ahora - AG.codAt > ALM_DIA_MS) {
      const cod = { ...AG.codigos };
      for (let p = 0; p < 10; p++) {
        const d = await leer('/traspaso-almacen?page=' + p + '&size=200'), l = (d && Array.isArray(d.content)) ? d.content : [];
        l.forEach(x => { if (x.codAlm) cod[x.codAlm] = String(x.desAlm || cod[x.codAlm] || '').trim(); [x.almOrg, x.almDes].forEach(c => { if (c && !(c in cod)) cod[c] = ''; }); });
        if (!d || d.last !== false || !l.length) break;
      }
      const sin = Object.keys(cod).filter(c => !cod[c] && /^[^\s"'<>&]{1,12}$/.test(c));
      await enParalelo(sin, async c => { try { const d = await leer('/articulos-almacen?page=0&size=1&codAlm=' + encodeURIComponent(c)), a = d && Array.isArray(d.content) && d.content[0]; if (a && a.desAlm) cod[c] = String(a.desAlm).trim(); } catch (e) { if (e.sesion) throw e; } });
      AG.codigos = cod; AG.codAt = ahora;
    }
    // Cada 3 h: el stock en positivo de los almacenes del perfil
    await enParalelo(almsDelPerfil(perfil), async c => {
      for (let p = 0; p < 20; p++) {
        const d = await leer('/articulos-almacen?page=' + p + '&size=200&codAlm=' + encodeURIComponent(c) + '&q=' + encodeURIComponent('stock.greaterThan=0')), l = (d && Array.isArray(d.content)) ? d.content : [];
        l.forEach(a => { if (Number(a.stock) > 0) filas.push([c, String(a.codArt || '').trim(), String(a.desArt || '').trim(), Number(a.stock) || 0]); });
        if (!d || d.last !== false || !l.length) break;
      }
    });
    if (perfil === E.perfil) { AG.filas = filas; AG.perfil = perfil; AG.at = Date.now(); guardarAlm(); ponerAlm(); }
  } catch (e) { if (e.sesion) sesionMala = true; else almErr = e.name === 'AbortError' ? 'ATGO no responde' : 'no se pudo leer'; }
  almLeyendo = false;
  pintar();
  if (perfil !== E.perfil) cargarAlmacen();   // cambió el perfil a media lectura
}
// ---- Pestaña Almacén (solo lectura): buscar un artículo o ver lo que lleva un técnico ----
let almV = 'b', almQ = '', almSel = '';
const almDot = a => `<span class="ad" style="--e:${a.tipo === 'tec' && a.ops[0] ? colorFor(cleanInitials(a.ops[0])) : 'var(--dim)'}"></span>`;
const almNom = a => a.tipo === 'tec' ? a.ops.join('/') : almTitulo(a).replace(/^(Central |Local )?Operaciones /, 'Op. ');
const ROL_LAB = { equipo: 'Equipos', pieza: 'Recambios', cable: 'Cables' };
function almBuscarHtml(q) {
  const toks = almNorm(q).split(/\s+/).filter(t => t.length >= 2), al = almAlnum(q);
  if (!toks.length) return '<div class="vac">Escribe un modelo, una marca o un código.</div>';
  const arts = {};
  ALM.lineas.forEach(l => { if (ALM.alms[l.a].tipo === 'otro' || !(toks.every(t => l.k.includes(t)) || (al.length >= 4 && l.ka.includes(al)))) return; (arts[l.c] = arts[l.c] || { c: l.c, d: l.d, q: [] }).q.push({ a: ALM.alms[l.a], n: l.n }); });
  const l = Object.values(arts).sort((x, y) => y.q.length - x.q.length || x.d.localeCompare(y.d));
  if (!l.length) return '<div class="vac">Nadie de ' + esc(E.perfil) + ' lo tiene.</div>';
  return `<div class="m" style="margin:0 2px 6px">${plural(l.length, 'artículo')}</div>` + l.slice(0, 40).map(x => `<section class="art"><div class="l1"><b>${esc(x.d)}</b><small>${esc(ROL_LAB[almRol(x.d)])}</small></div><div class="cod">${esc(x.c)}</div>
    ${x.q.sort((a, b) => (a.a.tipo === 'tec' ? 0 : 1) - (b.a.tipo === 'tec' ? 0 : 1) || b.n - a.n).map(o => `<button class="aq" data-a="almtec" data-v="${esc(o.a.cod)}">${almDot(o.a)}<b>${esc(almNom(o.a))}</b><span class="zn">${esc(o.a.tipo === 'tec' ? zonaDe(o.a.ops[0]) : '')}</span><em>${o.n}</em><small>ud.</small></button>`).join('')}</section>`).join('') + (l.length > 40 ? `<div class="vac">Y ${l.length - 40} más: concreta la búsqueda.</div>` : '');
}
function vistaAlm() {
  if (!ALM || AG.perfil !== E.perfil) return `<div class="vac">${almLeyendo ? 'Leyendo el almacén de ATGO…' : esc(almResumen()) + '<br>Se lee al cargar los datos.'}</div>`;
  const seg = `<div class="seg" role="tablist"><button role="tab" data-a="almv" data-v="b" aria-selected="${almV === 'b'}">Buscar</button><button role="tab" data-a="almv" data-v="t" aria-selected="${almV === 't'}">Por técnico</button></div>`;
  const pie = `<div class="m" style="margin:12px 2px">Stock de las ${hora(AG.at)}${almFresco() ? '' : ' (se está releyendo)'} · almacenes de ${esc(E.perfil)} · solo lectura</div>`;
  if (almV === 'b') return seg + `<label class="bqa"><span class="sr">Buscar artículo</span>${ic('buscar', 18)}<input id="almq" type="search" value="${esc(almQ)}" placeholder="Modelo, marca o código" autocomplete="off" enterkeyhint="search"></label><div id="almr">${almBuscarHtml(almQ)}</div>` + pie;
  const cuenta = {}; ALM.lineas.forEach(l => { cuenta[l.a] = (cuenta[l.a] || 0) + 1; });
  const orden = Object.keys(cuenta).map(c => ALM.alms[c]).filter(a => a.tipo !== 'otro').sort((a, b) => (a.tipo === 'tec' ? 0 : 1) - (b.tipo === 'tec' ? 0 : 1) || almNom(a).localeCompare(almNom(b)));
  if (!orden.length) return seg + '<div class="vac">Ningún almacén con stock.</div>' + pie;
  const a = orden.find(x => x.cod === almSel) || orden[0];
  const ls = ALM.lineas.filter(l => l.a === a.cod), por = {};
  ls.forEach(l => { (por[almRol(l.d)] = por[almRol(l.d)] || []).push(l); });
  return seg + `<div class="achips">${orden.map(x => `<button class="chip" data-a="almtec" data-v="${esc(x.cod)}" aria-pressed="${x === a}">${almDot(x)}${esc(almNom(x))}</button>`).join('')}</div>
    <div class="ah"><b>${esc(almNom(a))}</b><span>${esc(a.tipo === 'tec' ? nombreTec((filas().find(r => cleanInitials(r.operario) === a.ops[0]) || {}).desOperario) || zonaDe(a.ops[0]) : '')}</span><small>${plural(ls.length, 'artículo')}</small></div>
    ${['equipo', 'pieza', 'cable'].filter(k => por[k]).map(k => `<div class="sub">${ROL_LAB[k]} · ${por[k].length}</div><section class="art lst">${por[k].sort((x, y) => x.d.localeCompare(y.d)).map(l => `<div class="al"><span>${esc(l.d)}</span><em>${l.n}</em></div>`).join('')}</section>`).join('')}` + pie;
}
// Estado del almacén para el menú (sirve para saber si se ha leído)
function almResumen() {
  if (almLeyendo) return 'Almacén: leyendo…';
  if (almErr) return 'Almacén: ' + almErr + ' (se reintenta en la próxima carga)';
  if (!ALM || AG.perfil !== E.perfil) return 'Almacén: sin leer';
  const n = new Set(AG.filas.map(f => f[0])).size;
  return 'Almacén: ' + hora(AG.at) + ' · ' + n + ' almacenes · ' + AG.filas.length + ' líneas' + (almFresco() ? '' : ' (más de 3 h, se relee)');
}
// Material de una incidencia: el modelo sale del motivo de apertura (lo deducido del hilo en la carga)
function matM(r) {
  if (!almFresco() || !r) return null;
  const d = E.der[r.key] || {}, mot = d.mot || '', com = d.com || '', k = r.key + '|' + AG.at + '|' + mot.length + '|' + com.length;
  if (!(k in almMemoM)) almMemoM[k] = almCruce([r.referencia, mot, com, r.tipo].filter(Boolean).join(' · '));
  return almMemoM[k];
}
// Quién lo tiene (del perfil): primero la zona de la incidencia, técnicos antes que operaciones y más unidades antes
function quienM(c, r) {
  const zona = /^XXX/i.test(r.operario || '') ? zonaPool(r) : (zonaDeTexto(r.provincia) || zonaDe(r.operario));
  return (ALM.porArt[c] || []).map(i => ALM.lineas[i]).filter(l => ALM.alms[l.a].tipo !== 'otro').map(l => ({ a: ALM.alms[l.a], n: l.n }))
    .sort((x, y) => (y.a.grupo === zona) - (x.a.grupo === zona) || (x.a.tipo === 'tec' ? 0 : 1) - (y.a.tipo === 'tec' ? 0 : 1) || y.n - x.n);
}
const quienTxt = q => (q.a.tipo === 'tec' ? q.a.ops.join('/') : almTitulo(q.a).replace(/^(Central |Local )?Operaciones /, 'Op. ')) + (q.n > 1 ? ' (' + q.n + ')' : '');
// Técnicos con el equipo o un recambio del modelo (no cuentan los cables ni lo dudoso)
function opsConM(r) {
  const m = matM(r), s = new Set(); if (!m) return s;
  m.arts.filter(x => !x.posible && x.n > 0 && x.rol !== 'cable').forEach(x => (ALM.porArt[x.c] || []).forEach(i => ALM.alms[ALM.lineas[i].a].ops.forEach(op => s.add(op))));
  return s;
}
// Etiqueta de Sin asignar: modelo y quién lo tiene, o «Sin material en tu perfil»
// Misma sede o población (como mismaSede/sedeVisitas de la PWA): técnicos disponibles con incidencias abiertas en esa sede
// o en ese pueblo → [{ op, sede, pob, vis }], primero los de la sede. vis = su próxima visita allí (de hoy en adelante).
const isoD = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
function cercanosM(r) {
  if (!r || (!r.descSede && !poblacionDe(r))) return [];
  const k = sedeKey(r), pob = poblacionDe(r), disp = new Set(ZONAS_BASE.filter(z => z.dispatcher).flatMap(z => z.ops)), hoy = isoD(new Date()), out = {};
  filas().forEach(x => {
    const op = cleanInitials(x.operario);
    if (x.key === r.key || /^XXX/i.test(x.operario) || disp.has(op) || esCerrado(x.estado) || esCierre(x.estado)) return;
    const s = !!(r.descSede && sedeKey(x) === k), p = !s && !!(pob && poblacionDe(x) === pob);
    if (!s && !p) return;
    const o = out[op] = out[op] || { op, sede: 0, pob: 0, vis: null };
    if (s) o.sede++; else o.pob++;
    const d = parseEs(x.fVisita), iso = d && isoD(d);
    if (iso && iso >= hoy && (!o.vis || (s && !o.vis.s) || (s === o.vis.s && iso < o.vis.iso))) o.vis = { iso, s, f: iso === hoy ? 'hoy' : DIAS[d.getDay()].slice(0, 3) + ' ' + x.fVisita.slice(0, 5), h1: String(x.desdeHora || '').slice(0, 5), h2: String(x.hastaHora || '').slice(0, 5) };
  });
  return Object.values(out).filter(o => !noDisp(o.op)).sort((a, b) => b.sede - a.sede || b.pob - a.pob || (a.vis ? a.vis.iso : '9') .localeCompare(b.vis ? b.vis.iso : '9'));
}
const pueblo = r => String(r.poblacion || String(r.domicilio || '').split(',').pop()).trim().toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase());
function cercanoTxt(o, r) {
  return (o.sede ? 'misma sede' + (o.sede > 1 ? ' (' + o.sede + ' abiertas)' : '') : 'en ' + pueblo(r) + ' (' + plural(o.pob, 'abierta') + ')') + (o.vis ? ' · va ' + (o.vis.f === 'hoy' ? 'hoy' : 'el ' + o.vis.f) : '');
}
// Etiqueta en Sin asignar: quién ya va a esa sede o a ese pueblo
function etiquetaSede(r) {
  const c = cercanosM(r); if (!c.length) return '';
  return `<div class="mat sede">📍 ${esc(c.slice(0, 2).map(o => o.op + ' ' + cercanoTxt(o, r)).join(' · '))}</div>`;
}
function etiquetaMat(r) {
  const m = matM(r), kit = m && m.kits[0]; if (!kit) return '';
  if (m.sinMaterial) return `<div class="mat sin">${esc(kit.modelo)} · Sin material en tu perfil</div>`;
  const p = almPrincipal(kit), q = p ? quienM(p.c, r) : [];
  return `<div class="mat${kit.equipoSin || (p && p.posible) ? ' pos' : ''}">${esc(kit.modelo)} · ${esc(q.slice(0, 2).map(quienTxt).join(' · ') || 'fuera de tu perfil')}${kit.equipoSin ? ' · solo recambios' : ''}</div>`;
}
// Bloque de la ficha: por modelo, si hay o no y quién lo tiene (en tablet, más nombres)
function fichaMat(r) {
  const m = matM(r);
  if (!m) return almLeyendo && (E.der[r.key] || {}).mot ? '<h2>Material</h2><div class="vac" style="padding:10px">Leyendo el almacén…</div>' : '';
  if (!m.kits.length) return m.sinCatalogo.length ? `<h2>Material</h2><div class="matf"><div class="m">${esc(m.sinCatalogo.join(', '))}: no aparece en el catálogo de ATGO.</div></div>` : '';
  const nq = innerWidth >= 700 ? 8 : 4;
  return `<h2>Material</h2>` + m.kits.slice(0, 2).map(kit => {
    const p = almPrincipal(kit), otros = [...kit.equipo, ...kit.pieza, ...kit.cable].filter(x => x !== p && x.n > 0 && !x.alt).length, q = p ? quienM(p.c, r) : [];
    const est = m.sinMaterial || !kit.conStock ? '<span class="mat sin">Sin material en tu perfil</span>' : kit.equipoSin ? '<span class="mat pos">Sin equipo completo · hay recambios</span>' : '<span class="mat">Hay material</span>';
    return `<div class="matf"><div class="l1"><b class="n">${esc(kit.modelo)}</b>${est}</div>
      ${p ? `<div class="s">${esc(p.d)}${p.posible ? ' <small class="m">(comprobar)</small>' : ''}</div><div class="m">${esc(q.slice(0, nq).map(quienTxt).join(' · '))}${q.length > nq ? ' · y ' + (q.length - nq) + ' más' : ''}</div>` : `<div class="m">${kit.conStock ? '' : 'Nadie de tu perfil tiene el equipo, recambios ni cables de este modelo. Se puede atender igual: diagnosticar o reparar sin cambiar el equipo.'}</div>`}
      ${otros ? `<div class="m">Y ${plural(otros, 'artículo')} más compatible${otros === 1 ? '' : 's'} (recambios o cables): míralos en la PWA.</div>` : ''}</div>`;
  }).join('') + `<div class="m" style="margin:4px 2px">Stock de las ${hora(AG.at)} · solo almacenes de ${esc(E.perfil)}</div>`;
}
// ---- Actividad: cierres (técnico a técnico, solo al usar la pestaña) y cambios de estado, por día y franja ----
const PREF_ACT = 'despachoMovilActividad_v1';
let PA = { franjas: [['14:00', '16:00'], ['18:00', '19:00']], franja: 0, dia: 0, tipo: '', silencio: {}, tec: '', modo: 'auto', jornada: ['08:00', '14:00'], vistoAct: 0, vistoSin: null, leidas: {}, desliza: { izq: 'leida', der: 'atgo' } };
try { PA = { ...PA, ...(JSON.parse(localStorage.getItem(PREF_ACT)) || {}) }; } catch (e) { /* preferencias por defecto */ }
function guardarPA() { try { localStorage.setItem(PREF_ACT, JSON.stringify(PA)); } catch (e) { /* se usan en esta sesión */ } }
if (!PA.vistoAct) { PA.vistoAct = Date.now(); guardarPA(); }
let sinPrev = PA.vistoSin ? new Set(PA.vistoSin) : null;
// Sin asignar: lo que había al entrar en la pestaña queda como visto al salir de ella
function marcarVisto() {
  if (tab !== 'sin' || !E.at) return;
  PA.vistoSin = pendientes().map(r => r.key); guardarPA();
}
// Actividad: cada novedad sigue «Nueva» hasta marcarla (deslizando o con «Marcar todo leído»). leidas: { clave: 1 leída | 0 no leída }
const evKey = e => e.r.key + '|' + e.ts + '|' + e.a;
const esNueva = e => { const k = evKey(e); return k in PA.leidas ? !PA.leidas[k] : e.ts > PA.vistoAct; };
function limpiaLeidas() { const lim = Date.now() - (ACT_DIAS + 1) * 86400000; Object.keys(PA.leidas).forEach(k => { if (+k.split('|')[1] < lim) delete PA.leidas[k]; }); }
const DESLIZA = [['leida', 'Leída / no leída'], ['hasta', 'Leídas hasta aquí'], ['ficha', 'Abrir ficha'], ['atgo', 'Abrir en ATGO'], ['silencio', 'Dejar de seguir'], ['', 'Nada']];
function deslizar(btn, lado) {
  const accion = PA.desliza[lado], e = eventosAct().find(x => evKey(x) === btn.dataset.ev); if (!e || !accion) return;
  if (accion === 'leida') PA.leidas[evKey(e)] = esNueva(e) ? 1 : 0;
  else if (accion === 'hasta') eventosAct().forEach(x => { if (x.ts <= e.ts) PA.leidas[evKey(x)] = 1; });
  else if (accion === 'silencio') PA.silencio[cleanInitials(e.r.operario)] = true;
  else if (accion === 'ficha') { abrirFicha(e.r.key); return; }
  else if (accion === 'atgo') { acciones({ dataset: { a: 'atgo', k: e.r.key } }); return; }
  limpiaLeidas(); guardarPA(); pintar();
}
// Carga rápida: fuera de la jornada (o siempre, si se elige) solo Sin asignar, cierres y cambios de estado
function esRapida() {
  if (PA.modo === 'rapida') return true;
  if (PA.modo === 'completa') return false;
  const d = new Date(), m = d.getHours() * 60 + d.getMinutes();
  return d.getDay() === 0 || d.getDay() === 6 || m < horaMin(PA.jornada[0]) || m >= horaMin(PA.jornada[1]);
}
let cierresCargando = false, cierresFin = 0, cierresTot = 0;
const diaAct = () => iso(new Date(Date.now() - PA.dia * 86400000));
const cierresAlDia = () => E.cierres && E.cierres.perfil === E.perfil && E.cierres.desde <= diaAct() && (PA.dia > 0 || Date.now() - E.cierres.at < 5 * 60000);
async function enParalelo(lista, fn) {
  let i = 0, fallidos = 0;
  await Promise.all(Array.from({ length: 3 }, async () => { while (i < lista.length && !sesionMala) { const x = lista[i++]; try { await fn(x); } catch (e) { if (e.sesion) sesionMala = true; else fallidos++; } } }));
  return fallidos;
}
async function cargarCierres() {
  if (cierresCargando || sesionMala) return;
  cierresCargando = true; cierresFin = 0; pintar();
  while (cargando) await new Promise(r => setTimeout(r, 1000));   // con Despacho cargando, ATGO va mucho más lento
  const desde = diaAct(), perfil = E.perfil, ops = opsDe(perfil), items = {}; cierresTot = ops.length;
  const fallidos = await enParalelo(ops, async op => {
    for (let p = 0; p < 5; p++) {
      const d = await leer('/incidencias/listado?page=' + p + '&size=100&sort=fechaRegistro,desc&q=codOpe.equals=' + encodeURIComponent(op) + ',fechaCierre.greaterOrEqualThan=' + desde), c = Array.isArray(d && d.content) ? d.content : [];
      c.forEach(t => { const r = mapTicket(t); r.fCierre = isoTs(t.fechaCierre); if (r.fCierre) items[r.key] = r; });
      if (d.last !== false || !c.length) break;
    }
    cierresFin++; pintarPronto();
  });
  const lista = Object.values(items), ini = new Date(desde + 'T00:00').getTime();
  await enParalelo(lista, async r => { r.camb = cambiosDe(await leerHilo(r.key), ini); });
  if (!sesionMala && perfil === E.perfil) { E.cierres = { perfil, desde, at: Date.now(), items: lista, fallos: fallidos }; guardar(); }
  cierresCargando = false; pintar();
}
function eventosAct() {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const ini = d0.getTime() - PA.dia * 86400000, f = PA.franja < PA.franjas.length ? PA.franjas[PA.franja] : null;
  return eventosRango(f ? ini + horaMin(f[0]) * 60000 : ini, f ? ini + horaMin(f[1]) * 60000 : ini + 86400000);
}
function eventosRango(a, b) {
  const ops = new Set(opsDe(E.perfil)), vistos = new Set(), out = [];
  const pon = (r, c) => { const k = r.key + '|' + c.ts + '|' + c.a; if (vistos.has(k) || c.ts < a || c.ts >= b) return; vistos.add(k); out.push({ r, ...c, cierre: c.cierre || esCerrado(c.a) }); };
  [...filas(), ...Object.values(E.fuera)].forEach(r => { if (ops.has(cleanInitials(r.operario))) ((E.der[r.key] || {}).camb || []).forEach(c => pon(r, c)); });
  ((E.cierres && E.cierres.perfil === E.perfil && E.cierres.items) || []).forEach(r => {
    if (!ops.has(cleanInitials(r.operario))) return;
    const cs = r.camb || []; cs.forEach(c => pon(r, c));
    if (!cs.some(c => esCerrado(c.a))) pon(r, { ts: r.fCierre, u: '', de: '', a: r.estado || 'CERRADO', cierre: true, sinAutor: true });   // cerrada sin mensaje en el hilo
  });
  return out.sort((x, y) => y.ts - x.ts);
}
// Novedades de hoy desde la última vez que se miró Actividad (de los técnicos que sigues, sin contar las tuyas)
function nuevosAct() {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const yo = cleanInitials(localStorage.getItem('codigoOperario') || '');
  return eventosRango(d0.getTime(), Date.now() + 3600000).filter(e => esNueva(e) && !PA.silencio[cleanInitials(e.r.operario)] && e.u !== yo).length;
}
const ICO_ON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
const ICO_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7M10.3 21a1.94 1.94 0 0 0 3.4 0M2 2l20 20"/></svg>';
const ICO_EDIT = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
const desNombre = lado => (DESLIZA.find(x => x[0] === PA.desliza[lado]) || DESLIZA[5])[1];
const desHint = lado => PA.desliza[lado] ? `<span class="evd ${lado}">${esc(desNombre(lado))}</span>` : '';
function vistaAct() {
  const ev = eventosAct(), sil = PA.silencio, porTec = {}, ops = opsDe(E.perfil);
  ev.forEach(e => { const o = cleanInitials(e.r.operario), t = porTec[o] = porTec[o] || { c: 0, m: 0 }; if (e.cierre) t.c++; else t.m++; });
  const vis = ev.filter(e => { const o = cleanInitials(e.r.operario); return !sil[o] && (!PA.tec || o === PA.tec) && (!PA.tipo || (PA.tipo === 'c') === e.cierre); });
  const dias = Array.from({ length: ACT_DIAS }, (_, i) => { const d = new Date(Date.now() - i * 86400000); return [i, i === 0 ? 'Hoy' : i === 1 ? 'Ayer' : DIAS[d.getDay()].slice(0, 3) + ' ' + d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' })]; });
  const franjas = PA.franjas.map((f, i) => [i, f[0] + '–' + f[1]]).concat([[PA.franjas.length, 'Todo el día']]);
  const nC = vis.filter(e => e.cierre).length, tecs = ops.filter(o => porTec[o] || sil[o]).sort((x, y) => ((porTec[y] || {}).c || 0) + ((porTec[y] || {}).m || 0) - ((porTec[x] || {}).c || 0) - ((porTec[x] || {}).m || 0) || x.localeCompare(y));
  const estado = cierresCargando ? `<div class="m">Cargando cierres ${cierresFin}/${cierresTot}…</div>` : E.cierres && E.cierres.fallos ? `<div class="m">${plural(E.cierres.fallos, 'técnico')} sin responder: pulsa ⟳</div>` : !E.cierres ? '<div class="m">Pulsa ⟳ para cargar los cierres</div>' : '';
  const linea = e => { const o = cleanInitials(e.r.operario), por = e.u && e.u !== o ? ' · por ' + e.u : '';
    return `<div class="evw">${desHint('der')}${desHint('izq')}<button class="ev${esNueva(e) ? ' nue' : ''}" data-a="ficha" data-k="${esc(e.r.key)}" data-ev="${esc(evKey(e))}" style="--e:${e.cierre ? 'var(--ok)' : estadoColor(e.a)}"><span class="evh">${hora(e.ts)}</span><span class="evc">${esNueva(e) ? '<span class="nv">Nuevo</span> ' : ''}<b>${esc(o)}</b> · <span class="n">${esc(String(e.r.num).slice(-6))}</span> · ${esc(e.r.descSede || '')}<small>${e.de ? esc(e.de) + ' → ' : ''}${esc(e.a)}${esc(por)}${e.sinAutor ? ' · autor no indicado' : ''}</small></span></button></div>`; };
  const nNue = vis.filter(esNueva).length;
  return `<div class="tres"><select data-c="dia" aria-label="Día">${dias.map(([v, t]) => `<option value="${v}"${PA.dia === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select><select data-c="franja" aria-label="Franja">${franjas.map(([v, t]) => `<option value="${v}"${PA.franja === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select><button class="bell" data-a="franjas" aria-label="Editar franjas">${ICO_EDIT}</button></div>
    <div class="seg">${[['', 'Todo'], ['c', 'Cierres'], ['m', 'Cambios']].map(([v, t]) => `<button class="ch${PA.tipo === v ? ' on' : ''}" data-a="tipoact" data-v="${v}" aria-pressed="${PA.tipo === v}">${t}</button>`).join('')}</div>
    ${PA.dia === 0 && nuevosAct() > vis.filter(e => esNueva(e) && e.u !== cleanInitials(localStorage.getItem('codigoOperario') || '')).length ? `<div class="nota"><span>Hay novedades de hoy fuera de esta franja</span><button class="mini" data-a="vertodo">Ver todo el día</button></div>` : ''}${estado}<div class="res2"><b>${nC}</b> ${nC === 1 ? 'cierre' : 'cierres'} · <b>${vis.length - nC}</b> ${vis.length - nC === 1 ? 'cambio' : 'cambios'}${PA.tec ? ` de ${esc(PA.tec)} <button class="mini" data-a="tecact" data-v="">Ver todos</button>` : ''}</div>
    ${tecs.length ? '<h2>Técnicos</h2>' + tecs.map(o => { const t = porTec[o] || { c: 0, m: 0 }, on = !sil[o]; return `<div class="at"><button class="bell" data-a="campana" data-v="${esc(o)}" aria-pressed="${on}" aria-label="${on ? 'Dejar de seguir a ' : 'Seguir a '}${esc(o)}">${on ? ICO_ON : ICO_OFF}</button><button class="atn${PA.tec === o ? ' on' : ''}${on ? '' : ' off'}" data-a="tecact" data-v="${esc(o)}"><b>${esc(o)} <small>${esc(zonaDe(o))}</small></b><span>${plural(t.c, 'cierre')} · ${plural(t.m, 'cambio')}${on ? '' : ' · no lo sigues'}</span></button></div>`; }).join('') : ''}
    <div class="plg"><h2 style="margin:0">Actividad</h2><span></span>${nNue ? `<button class="mini" data-a="leertodo">Marcar todo leído · ${nNue}</button>` : ''}</div>${vis.length && (PA.desliza.izq || PA.desliza.der) ? `<div class="m" style="margin:0 2px 6px">Desliza: ← ${esc(desNombre('izq'))} · → ${esc(desNombre('der'))}</div>` : ''}${vis.map(linea).join('') || `<div class="vac">${cierresCargando ? 'Cargando…' : 'Nada en esta franja.'}</div>`}`;
}
function abrirFranjas() {
  const m = $('me');
  m.innerHTML = `<div class="hoja" role="dialog" aria-label="Franjas"><h3>Franjas de Actividad</h3>${PA.franjas.map((f, i) => `<div class="dos"><input type="time" data-f="${i}-0" value="${esc(f[0])}" aria-label="Desde, franja ${i + 1}"><input type="time" data-f="${i}-1" value="${esc(f[1])}" aria-label="Hasta, franja ${i + 1}"></div>`).join('')}<button class="fila" data-a="guardafr">Guardar</button><button class="fila" data-a="cmenu">Cancelar</button></div>`;
  m.hidden = false;
}
async function cargar(completa) {
  if (cargando) { recargar = true; return; }   // al cambiar de perfil a media carga: se carga el nuevo al terminar
  const rapida = !completa && esRapida() && E.atTecs > 0 && filas().length > 0;   // la primera vez siempre completa
  if (sesionCaducada()) { sesionMala = true; pintar(); return; }
  cargando = true; fin = 0; fallos = 0; sesionMala = false; aviso = ''; pintar();
  await cargarEquipos();   // los técnicos que edita el usuario en la PWA, antes de leer sus listas
  const antes = filas(), hoy = hoyEs(), ops = opsDe(E.perfil), perfil = E.perfil;
  try {
    const d = await leer('/operario?q=codOpe.contains=XXX'), lp = (Array.isArray(d) ? d : (d && d.content) || []).filter(o => o && /^XXX/i.test(o.codOpe || ''));
    const comodines = [...new Set(lp.map(o => cleanInitials(o.codOpe)))]; lp.forEach(o => { E.poolDesc[cleanInitials(o.codOpe)] = o.desOpe || ''; });
    // Códigos de ATGO de los estados de Incidencias (si no se pueden leer, los de la sincronización y se filtra por nombre)
    let codInc = ESTADOS_ATGO;
    try { const le = await leer('/estados'), l = (Array.isArray(le) ? le : []).filter(x => x && x.estado != null && ESTADOS_INC.some(n => norm(n) === norm(x.desEstado))).map(x => x.estado); if (l.length) codInc = l; } catch (e) { if (e.sesion) throw e; }
    // Rápida: los técnicos se quedan de la última carga completa
    const cola = [...(rapida ? [] : ops.map(op => [op, false])), ...comodines.map(op => [op, true])]; total = cola.length; const ok = new Set();
    await Promise.all(Array.from({ length: PARALELO }, async () => {
      while (cola.length && !sesionMala && perfil === E.perfil) {
        const [op, esPool] = cola.shift();
        try { const l = await lista(op, esPool ? [10] : codInc); if (perfil !== E.perfil) break; if (esPool) E.pool[op] = l; else { E.tecs[op] = l.filter(enInc); ok.add(op); } }
        catch (e) { if (e.sesion) sesionMala = true; else fallos++; }
        fin++; pintarPronto();
      }
    }));
    if (!sesionMala && perfil === E.perfil) {
      // Las visitas de hoy que han salido de la lista se dan por resueltas (ATGO ya no las devuelve)
      const vivas = new Set(filas().map(r => r.key));
      // Las demás que han salido pasaron a otro estado: se guardan del día y su hilo se lee una vez, para ver el cambio en Actividad
      antes.forEach(r => { if (!ok.has(cleanInitials(r.operario)) || vivas.has(r.key) || !enInc(r)) return; if (r.fVisita === hoy && esPresencial(r)) E.salidas[r.key] = r; else if (!E.fuera[r.key]) { E.fuera[r.key] = r; delete E.der[r.key]; } });
      // Carga rápida: las listas de técnicos no se piden, así que los cambios de estado solo se ven releyendo todos los hilos
      const claves = [...todas().map(r => r), ...Object.values(E.salidas), ...Object.values(E.fuera)], ahora = Date.now(), cola2 = rapida ? claves.slice() : claves.filter(r => !hiloAlDia(r, hoy, ahora));
      await Promise.all(Array.from({ length: PARALELO }, async () => {
        while (cola2.length && !sesionMala) { const r = cola2.shift(); try { E.der[r.key] = { ...deducir(r, await leerHilo(r.key)), e: r.estado, o: r.operario, at: Date.now() }; } catch (e) { if (e.sesion) sesionMala = true; } }
      }));
      const k = new Set(claves.map(r => r.key)); Object.keys(E.der).forEach(x => { if (!k.has(x)) delete E.der[x]; });
      if (!sesionMala) { E.at = Date.now(); E.rapida = rapida; if (!rapida) E.atTecs = E.at; guardar(); if (!PA.vistoSin) { PA.vistoSin = pendientes().map(r => r.key); sinPrev = new Set(PA.vistoSin); guardarPA(); } }
    }
  } catch (e) { if (e.sesion) sesionMala = true; else aviso = e.name === 'AbortError' ? 'ATGO no responde' : 'No se pudieron cargar los datos'; }
  cargando = false;
  if (recargar) { recargar = false; if (perfil !== E.perfil) { cargar(completa); return; } }
  pintar();
  if (rapida && PA.dia === 0 && !sesionMala && !cierresAlDia()) cargarCierres();   // fuera de jornada interesan los cierres de hoy
  if (!sesionMala) cargarAlmacen();   // en segundo plano, solo si el stock tiene más de 3 h o es de otro perfil
}

// ---- Interfaz: todo dentro de su propio espacio, sin mezclarse con la página de ATGO ----
const host = document.createElement('div'); host.id = 'despacho-movil';
host.style.cssText = 'position:fixed;inset:0;z-index:2147483647';
const raiz = host.attachShadow({ mode: 'open' });
raiz.innerHTML = `<style>
:host{--bg:rgb(247,245,240);--panel:rgb(255,255,255);--p2:rgb(241,239,233);--line:rgb(226,222,212);--ink:rgb(31,35,40);--dim:rgb(90,96,103);--marca:rgb(133,86,18);--rojo:rgb(181,67,47);--aviso:rgb(143,94,20);--ok:rgb(29,126,96)}
@media (prefers-color-scheme:dark){:host{--bg:rgb(20,24,28);--panel:rgb(27,33,38);--p2:rgb(32,39,45);--line:rgb(44,53,60);--ink:rgb(232,236,239);--dim:rgb(164,175,185);--marca:rgb(224,162,74);--rojo:rgb(240,150,135);--aviso:rgb(224,162,74);--ok:rgb(94,194,143)}}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
#r{position:absolute;inset:0;display:flex;flex-direction:column;background:var(--bg);color:var(--ink);font:15px/1.35 system-ui,sans-serif}
header{flex:none;display:flex;align-items:center;gap:8px;padding:10px 12px;background:var(--panel);border-bottom:1px solid var(--line)}
header h1{font-size:18px;margin:0;flex:none}
#est{flex:1;min-width:0;font-size:12px;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
.ib{width:44px;height:44px;border-radius:10px;font-size:20px;flex:none;display:inline-grid;place-items:center;color:var(--ink);padding:0}
#bar{flex:none;height:3px;background:var(--marca);width:0;transition:width .3s}
#av{flex:none;padding:10px 12px;background:var(--p2);font-size:14px;border-bottom:1px solid var(--line)}
#v{flex:1;overflow:auto;padding:12px;overscroll-behavior:contain}
nav{flex:none;display:grid;grid-template-columns:repeat(5,1fr);background:var(--panel);border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom,0)}
nav button{height:56px;font-size:12px;line-height:1.15;padding:0 2px;color:var(--dim);position:relative}
nav button.on{color:var(--marca);font-weight:700;box-shadow:inset 0 3px 0 var(--marca)}
nav i{font-style:normal;font-size:11px;margin-left:3px}
.res{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px}
.res button{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px;text-align:left;min-height:64px}
.res b{display:block;font-size:22px}.res span{font-size:12px;color:var(--dim)}.res .mal b{color:var(--rojo)}
h2{font-size:13px;margin:14px 2px 6px;color:var(--dim);text-transform:uppercase;letter-spacing:.3px}
.c{display:block;width:100%;text-align:left;background:var(--panel);border:1px solid var(--line);border-left:4px solid var(--e,var(--line));border-radius:10px;padding:10px 12px;margin-bottom:8px}
.l1{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.n{font-family:monospace;font-weight:700;color:var(--marca)}
.s{font-weight:600;margin-top:3px;overflow-wrap:anywhere}.m{font-size:13px;color:var(--dim);overflow-wrap:anywhere}
.p{display:inline-block;font-size:11px;font-weight:700;padding:1px 7px;border-radius:999px;color:var(--ink);background:color-mix(in srgb,var(--e) 22%,transparent)}
.cad{font-size:12px;font-weight:600;color:var(--dim)}.cad.venc{color:var(--rojo)}.cad.urg{color:var(--aviso)}
.t{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;width:100%;text-align:left;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:6px;min-height:52px}
.t b{font-family:monospace}.t em{font-style:normal;font-weight:700}.t small{color:var(--dim);font-size:12px}.t .ret{color:var(--rojo);font-weight:600}
.tag{display:inline-block;background:var(--ok);color:var(--panel);font:800 12px/1.3 system-ui,sans-serif;letter-spacing:.6px;border-radius:6px;padding:2px 7px;vertical-align:1px}
.lbr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:6px}.lbr button{display:grid;gap:4px;justify-items:start;text-align:left;background:var(--panel);color:var(--ink);border:2px solid var(--ok);border-radius:12px;padding:10px 12px;min-height:72px}.lbr b{font-family:monospace;font-size:17px}.lbr small{color:var(--dim);font-size:12px}
.pb{grid-column:1/-1;height:5px;border-radius:3px;background:var(--p2);overflow:hidden}.pb i{display:block;height:100%;background:var(--ok)}
.chips{display:flex;gap:6px;overflow-x:auto;padding-bottom:8px}
.ch{flex:none;min-height:40px;padding:0 14px;border-radius:20px;border:1px solid var(--line);background:var(--panel);font-size:14px}
.ch.on{border-color:var(--marca);color:var(--marca);font-weight:700}
select,input{font:inherit;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:10px;height:44px;padding:0 10px;width:100%;margin-bottom:8px}
.dos{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.vac{padding:30px 10px;text-align:center;color:var(--dim)}
.plg{display:flex;align-items:center;gap:8px;margin:2px 2px 6px;font-size:13px;color:var(--dim)}.plg span{flex:1}
.mini{min-height:40px;padding:0 12px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--marca);font-weight:600;font-size:13px}
.zh{margin:14px 2px 6px;font-size:13px}.zh b{text-transform:uppercase;letter-spacing:.3px}.zh span{color:var(--dim)}
.tg{display:flex;align-items:center;gap:10px;width:100%;text-align:left;background:var(--panel);border:1px solid var(--line);border-top:3px solid var(--e);border-radius:10px;padding:6px 10px;margin-bottom:6px;min-height:48px}.tgd{flex:none;width:12px;height:12px;border-radius:50%;background:var(--e)}

.tnl{flex:1;display:flex;align-items:baseline;gap:7px;min-width:0;white-space:nowrap;overflow:hidden}.tnl b{font-size:15px;letter-spacing:.3px;flex:none}.tnl span{overflow:hidden;text-overflow:ellipsis;color:var(--dim);font-size:12px}.tge{flex:none;font-size:11px;font-weight:700;letter-spacing:.4px;padding:1px 8px;border-radius:999px}.tge.ruta{color:var(--marca);background:color-mix(in srgb,var(--marca) 14%,var(--panel))}.tge.libre{color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,var(--panel))}.tge.baja{color:var(--rojo);background:color-mix(in srgb,var(--rojo) 14%,var(--panel))}
.cv{color:var(--dim);flex:none}
.sub{margin:8px 2px 6px;font-size:12px;font-weight:700;color:var(--dim)}
.eg{display:flex;justify-content:space-between;align-items:center;margin:8px 2px 5px;padding-left:8px;border-left:3px solid var(--e);font-size:12px;font-weight:700}.eg small{color:var(--dim)}
#fi,#me{position:absolute;inset:0;background:var(--bg);display:flex;flex-direction:column}
#me{background:rgba(0,0,0,.45);justify-content:flex-end;z-index:5}
.hoja{background:var(--panel);border-radius:16px 16px 0 0;padding:14px;display:grid;gap:8px}
.hoja h3{margin:0;font-size:16px}.hoja .fila{height:48px;border:1px solid var(--line);border-radius:10px;width:100%}.hoja .perf{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.perf button{height:44px;border:1px solid var(--line);border-radius:10px}.perf button.on{border-color:var(--marca);color:var(--marca);font-weight:700}
.cb{flex:1;overflow:auto;padding:12px;overscroll-behavior:contain}
.acc{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin:10px 0}
.acc a,.acc button{display:flex;align-items:center;justify-content:center;height:46px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--marca);font-weight:600;text-decoration:none;padding:0 6px;text-align:center}
dl{margin:0;display:grid;grid-template-columns:96px minmax(0,1fr);gap:6px 10px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px}
dt{color:var(--dim);font-size:13px}dd{margin:0;overflow-wrap:anywhere}
.h{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:6px;font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere}
.h small{display:block;color:var(--dim);font-size:12px;margin-bottom:3px}.h.sis{background:none;color:var(--dim);font-size:13px}
.tres{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 48px;gap:8px;margin-bottom:8px}.tres select{min-width:0;width:100%;padding-left:8px;padding-right:2px;font-size:14px}
.seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-bottom:6px}.seg .ch{padding:0 4px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.res2{margin:4px 2px 8px;font-size:14px;display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}
.at{display:flex;gap:8px;align-items:stretch;margin-bottom:6px}
.bell{flex:none;width:48px;min-height:48px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--marca);display:grid;place-items:center}
.bell[aria-pressed=false]{color:var(--dim)}
.atn{flex:1;min-width:0;min-height:48px;text-align:left;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:6px 10px;display:grid}
.atn.on{border-color:var(--marca);box-shadow:inset 0 0 0 1px var(--marca)}.atn.off{opacity:.6}
.atn small{color:var(--dim);font-weight:400}.atn span{font-size:12px;color:var(--dim)}
.ev{display:grid;grid-template-columns:48px minmax(0,1fr);gap:8px;width:100%;text-align:left;background:var(--panel);border:1px solid var(--line);border-left:4px solid var(--e);border-radius:10px;padding:8px 10px;margin-bottom:6px;min-height:52px}
.evw{position:relative;margin-bottom:6px;border-radius:10px;overflow:hidden;background:var(--p2)}.evw .ev{position:relative;margin:0;touch-action:pan-y;transition:transform .2s}
.evd{position:absolute;top:0;bottom:0;display:none;align-items:center;padding:0 14px;font-size:13px;font-weight:700;color:var(--dim)}.evd.der{left:0}.evd.izq{right:0}
.evw[data-lado=izq] .evd.izq,.evw[data-lado=der] .evd.der{display:flex}.evw.listo{background:var(--marca)}.evw.listo .evd{color:var(--panel)}
.ev.nue{box-shadow:inset 3px 0 0 var(--rojo)}
.evh{font-family:monospace;font-weight:700}.evc{min-width:0;overflow-wrap:anywhere}.evc small{display:block;color:var(--dim);font-size:12px;margin-top:2px}
.bd{position:absolute;top:4px;right:4px;min-width:18px;height:18px;padding:0 4px;border-radius:9px;background:var(--rojo);color:var(--panel);font:700 11px/18px system-ui,sans-serif}
.nv{display:inline-block;font-size:11px;font-weight:700;padding:1px 7px;border-radius:999px;background:var(--rojo);color:var(--panel);vertical-align:1px}
h2.hu{color:var(--rojo)}
.cw{position:relative}.cw .c{padding-right:100px}
.asg{position:absolute;top:8px;right:8px;height:44px;padding:0 12px;border:1px solid var(--marca);border-radius:10px;background:var(--panel);color:var(--marca);font-weight:700}
.asg.mk{width:44px;padding:0;font-size:22px;border-radius:50%}.cw.sel .asg.mk{background:var(--marca);color:var(--panel)}.cw.sel .c{border-color:var(--marca);box-shadow:0 0 0 2px var(--marca)}
.selbar{position:sticky;top:-12px;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:52px;margin:0 -12px 8px;padding:6px 12px;background:var(--panel);border-bottom:1px solid var(--line);font-weight:600}
.selbar span{flex:1;min-width:0}.selbar .prim{height:44px;padding:0 18px;border-radius:10px;background:var(--marca);color:var(--panel);font-weight:700}
.acc .prim{grid-column:1/-1}.acc .prim2{grid-column:1/-1;background:var(--marca);color:var(--panel);border-color:var(--marca);font-weight:700}.acc a svg{margin-right:6px}
.hoja.est{display:flex;flex-direction:column}.hoja.est>*{flex-shrink:0}
.chips{display:flex;flex-wrap:wrap;gap:6px}.chip{min-height:40px;padding:0 12px;border-radius:999px;border:1px solid var(--line);background:var(--panel);color:var(--ink);font-size:13px;font-weight:700;display:inline-flex;align-items:center;gap:6px}.chip[aria-pressed="true"]{border:2px solid var(--marca);color:var(--marca);background:color-mix(in srgb,var(--marca) 12%,var(--panel))}.chip.fr{border-style:dashed;border-radius:8px;font-weight:500;text-align:left;padding:6px 10px}
.lb textarea{margin:0;font:inherit;font-size:15px;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:8px 10px;resize:vertical}
.cmb{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.cmt{background:var(--bg);border-radius:10px;padding:8px 10px;white-space:pre-wrap;font-size:14px}.cmt small{display:block;font-size:11px;font-weight:700;letter-spacing:.5px;color:var(--dim)}
.tgw{display:flex;gap:6px;margin-bottom:6px}.tgw .tg{margin-bottom:0;flex:1;min-width:0}.tgt{flex:none;width:48px;display:grid;place-items:center;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--ok)}
.seg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));background:var(--line);border-radius:10px;padding:3px;margin:2px 0 10px}.seg button{height:38px;border-radius:8px;font-weight:700;color:var(--dim)}.seg button[aria-selected="true"]{background:var(--panel);color:var(--ink)}
.bqa{display:flex;align-items:center;gap:8px;height:46px;padding:0 12px;background:var(--panel);border:1px solid var(--line);border-radius:12px;color:var(--dim);margin-bottom:10px}.bqa input{flex:1;min-width:0;border:0;outline:0;background:none;font:inherit;font-size:16px;color:var(--ink);margin:0;padding:0}.sr{position:absolute;left:-9999px}
.art{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:8px}.art .l1{display:flex;gap:8px;align-items:baseline}.art .l1 b{flex:1;font-size:14px}.art .l1 small{font-size:11px;font-weight:700;color:var(--dim);letter-spacing:.4px}.art .cod{font:12px ui-monospace,monospace;color:var(--dim);margin-top:2px}
.aq{display:flex;align-items:center;gap:8px;width:100%;min-height:44px;border-top:1px solid var(--line);text-align:left}.aq .zn{flex:1;font-size:12px;color:var(--dim)}.aq em,.al em{font-style:normal;font-weight:800;font-size:15px}.aq small{font-size:12px;color:var(--dim)}.ad{flex:none;width:10px;height:10px;border-radius:50%;background:var(--e)}
.achips{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;margin-bottom:8px}.achips .chip{flex:none}.ah{display:flex;align-items:baseline;gap:8px;margin:2px 2px 0}.ah b{font-size:16px}.ah span{flex:1;font-size:13px;color:var(--dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ah small{font-size:12px;color:var(--dim)}
.art.lst{padding:0 12px}.al{display:flex;align-items:center;gap:10px;min-height:44px;border-top:1px solid var(--line);font-size:14px}.al:first-child{border-top:0}.al span{flex:1}
.hoja .prim{background:var(--marca);color:var(--panel);border-color:var(--marca);font-weight:700}
.hoja{max-height:92%;overflow:auto}.lista{display:grid;gap:6px}
.lb{display:grid;gap:3px;font-size:13px;color:var(--dim)}.lb input{margin:0;color:var(--ink)}
.nota{display:flex;align-items:center;gap:8px;margin-bottom:10px;padding:8px 10px;border-radius:10px;background:var(--p2);font-size:13px}.nota span{flex:1}
.okm{color:var(--ok);font-weight:600}.mat.sede{color:var(--marca);background:color-mix(in srgb,var(--marca) 12%,transparent);margin-right:4px}.atn.rec{border-color:var(--ok)}
.sg{display:flex;gap:2px;padding:3px;background:var(--p2);border:1px solid var(--line);border-radius:12px;margin:2px 0 10px}.sg button{flex:1;min-width:0;min-height:38px;border:0;border-radius:9px;background:none;color:var(--dim);font-weight:600;padding:0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sg button.on{background:var(--panel);color:var(--marca);font-weight:800;box-shadow:0 1px 3px rgba(0,0,0,.14)}.sg.sg6{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
.aj{gap:8px;padding:12px 14px}.ajh{display:flex;align-items:center;gap:8px}.ajh h3{font-size:18px}.ajh small{flex:1;color:var(--dim);font-size:12px}.ib.x{color:var(--dim);width:38px;height:38px}
.ajs{background:var(--bg);border:1px solid var(--line);border-radius:14px;padding:8px 10px;display:grid;gap:5px}.ajs .sg{margin:0 0 4px;padding:2px}.ajs .sg button{min-height:32px;font-size:14px}.ajt{font-size:11px;font-weight:800;letter-spacing:.6px;text-transform:uppercase;color:var(--dim)}.ajn{font-size:12px;color:var(--dim);line-height:1.35}
.ajf{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:14px;margin-bottom:4px}.ajf small{color:var(--dim);font-size:11px}.ajf input,.ajd select,.bqh input{height:34px;border:1px solid var(--line);border-radius:9px;background:var(--panel);color:var(--ink);padding:0 6px;font:inherit;font-size:14px;margin:0}.ajr{display:flex;align-items:center;gap:4px}.ajr i{color:var(--dim);font-style:normal}
.ajd{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:4px}.ajd label{display:flex;align-items:center;gap:4px;min-width:0}.ajd span{color:var(--dim)}.ajd select{flex:1;min-width:0}
.ajs details{border-top:1px solid var(--line);padding-top:6px;display:grid;gap:6px}.ajs summary{display:flex;align-items:center;justify-content:space-between;list-style:none;cursor:pointer;min-height:30px}.ajs summary::-webkit-details-marker{display:none}.ajs details[open]{gap:6px}.ajst{font-size:13px;font-weight:700;color:var(--dim)}.ajst.ok{color:var(--ok)}.ajst.av{color:var(--aviso)}
.ajl{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.ajl button{display:grid;justify-items:center;gap:2px;min-height:52px;border:1px solid var(--line);border-radius:12px;background:var(--bg);font-size:12px;font-weight:600;color:var(--ink);padding:4px}.ajl button svg{color:var(--dim)}.ajl button.mal,.ajl button.mal svg{color:var(--rojo)}.ajv{text-align:center;font-size:11px;color:var(--dim)}
.bq{align-content:start;min-height:70%}.bqh{display:flex;gap:8px;align-items:center}.bqh input{flex:1;height:46px;font-size:16px;padding:0 12px;border-radius:12px;background:var(--bg)}
.hoyp{display:inline-block;font-size:11px;font-weight:800;padding:1px 7px;border-radius:999px;background:var(--marca);color:var(--panel)}
.hoyb{border:2px solid var(--marca);border-radius:14px;padding:8px 8px 2px;margin:6px 0 12px;background:color-mix(in srgb,var(--marca) 8%,var(--bg))}.hoyh{display:flex;justify-content:space-between;align-items:baseline;margin:0 2px 8px}.hoyh b{font-size:12px;text-transform:uppercase;letter-spacing:.5px;color:var(--marca)}.hoyh span{font-size:12px;color:var(--dim)}
.eg{margin:14px 0 6px;padding:6px 10px;border-left:5px solid var(--e);border-radius:8px;background:color-mix(in srgb,var(--e) 16%,var(--panel));font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.3px}.eg small{background:var(--e);color:rgb(255,255,255);border-radius:999px;padding:0 8px;font-weight:700}
.c{background:color-mix(in srgb,var(--e,transparent) 5%,var(--panel));border-left-width:5px}.srl{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}.srl button{display:inline-flex;gap:6px;align-items:baseline;min-height:36px;padding:0 10px;border:1px dashed var(--aviso);border-radius:999px;background:var(--panel)}.srl b{font-family:ui-monospace,monospace}.srl small{color:var(--dim);font-size:11px}
.mat{display:inline-block;margin-top:5px;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:600;color:var(--ok);background:color-mix(in srgb,var(--ok) 13%,transparent);overflow-wrap:anywhere}.mat.pos{color:var(--aviso);background:color-mix(in srgb,var(--aviso) 14%,transparent)}.mat.sin{color:var(--rojo);background:color-mix(in srgb,var(--rojo) 13%,transparent);font-weight:700}
.matf{display:grid;gap:4px;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:6px}.matf .mat{margin-top:0}.errm{color:var(--rojo);font-weight:600}
button:disabled{opacity:.5}
[hidden]{display:none!important}
</style>
<div id="r"><header><h1 id="ti"></h1><div id="est" role="status"></div><button class="ib" data-a="cargar" aria-label="Actualizar">${ic('recargar')}</button><button class="ib" data-a="buscar" aria-label="Buscar">${ic('buscar')}</button><button class="ib" data-a="menu" aria-label="Ajustes">${ic('mas')}</button></header>
<div id="bar"></div><div id="av" hidden></div><main id="v"></main>
<nav aria-label="Secciones"><button data-a="tab" data-v="hoy">Hoy</button><button data-a="tab" data-v="sin">Sin asignar<i id="nSin"></i><b class="bd" id="bSin" hidden></b></button><button data-a="tab" data-v="inc">Incidencias</button><button data-a="tab" data-v="alm">Almacén</button><button data-a="tab" data-v="act">Actividad<b class="bd" id="bAct" hidden></b></button></nav>
<div id="fi" hidden></div><div id="me" hidden></div></div>`;
const $ = id => raiz.getElementById(id);
const TITULOS = { hoy: 'Hoy', sin: 'Sin asignar', inc: 'Incidencias', act: 'Actividad' };

function tarjeta(r, extra, nueva) {
  const c = cad(r), nv = c ? cadNivel(c) : '';
  return `<button class="c" data-a="ficha" data-k="${esc(r.key)}" style="--e:${estadoColor(r.estado)}"><span class="l1">${nueva ? '<span class="nv">Nueva</span>' : ''}<span class="n">${esc(String(r.num).slice(-6))}</span>${r.fVisita === hoyEs() && esPresencial(r) ? `<span class="hoyp">Hoy${r.desdeHora ? ' ' + esc(String(r.desdeHora).slice(0, 5)) : ''}</span>` : ''}<span class="p" style="--e:${estadoColor(r.estado)}">${esc(r.estado)}</span>${c ? `<span class="cad ${nv}">${nv === 'venc' ? 'Caducó' : 'Caduca'} ${esc(cadTexto(c))}</span>` : ''}</span>
    <div class="s">${esc(r.descSede || r.domicilio || '—')}</div><div class="m">${esc(r.descCliente || '')}</div><div class="m">${esc([extra, /^XXX/i.test(r.operario) ? '' : r.operario, r.fVisita ? r.fVisita + (r.desdeHora ? ' ' + r.desdeHora : '') : 'Sin fecha'].filter(Boolean).join(' · '))}</div>${/^XXX/i.test(r.operario) ? etiquetaSede(r) + etiquetaMat(r) : avisoSinMat(r)}</button>`;
}
// Aviso en las tarjetas de técnicos: el material que pide el ticket no lo tiene nadie del perfil
function avisoSinMat(r) {
  if (esCerrado(r.estado) || esCierre(r.estado)) return '';
  const m = matM(r), kit = m && m.kits[0];
  return kit && m.sinMaterial ? `<div class="mat sin">${ic('caja', 14)} Sin material: ${esc(kit.modelo)}</div>` : '';
}
const porCad = (a, b) => { const x = cad(a), y = cad(b); return (x ? x.ts : 9e15) - (y ? y.ts : 9e15); };
function resumenHoy() {
  const hoy = hoyEs(), ahoraMin = new Date().getHours() * 60 + new Date().getMinutes(), porOp = {};
  filas().filter(r => r.fVisita === hoy && esPresencial(r)).forEach(r => {
    const d = E.der[r.key], st = d && d.prog || 'p', lim = horaMin(r.hastaHora || r.desdeHora), late = st === 'p' && lim < 9999 && ahoraMin > lim;
    (porOp[r.operario] = porOp[r.operario] || []).push({ r, st, late });
  });
  const ops = new Set(opsDe(E.perfil));
  Object.values(E.salidas).filter(r => ops.has(cleanInitials(r.operario))).forEach(r => { (porOp[r.operario] = porOp[r.operario] || []).push({ r, st: 'd', late: false, salio: true }); });
  return porOp;
}
const notaRapida = () => E.rapida && E.atTecs ? `<div class="nota"><span>Visitas e incidencias de las ${hora(E.atTecs)}${iso(new Date(E.atTecs)) === iso() ? '' : ' del ' + new Date(E.atTecs).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' })} (carga rápida)</span><button class="mini" data-a="completa">Cargar todo</button></div>` : '';
// Libres: técnicos del perfil ya cargados sin visitas de hoy pendientes ni en curso (no tienen visitas o ya las terminaron)
function libresHoy(po) {
  const ops = zonasDe(E.perfil).filter(z => !z.dispatcher).flatMap(z => z.ops);
  return [...new Set(ops)].filter(op => op in E.tecs && !noDisp(op) && !(po[op] || []).some(x => x.st !== 'd')).sort((a, b) => zonaDe(a).localeCompare(zonaDe(b)) || a.localeCompare(b));
}
const diaCorto = d => DIAS[d.getDay()].slice(0, 3) + ' ' + String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0');
const esDe = d => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
// Siguiente laborable: sin fines de semana ni festivos nacionales (los de app.js, copiados)
function manana() { const d = new Date(); d.setHours(12, 0, 0, 0); do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6 || festivosNacionales(d.getFullYear()).some(x => x[0] === iso(d))); return d; }
const segDia = () => `<div class="sg" role="group" aria-label="Día"><button class="${diaHoy === 'hoy' ? 'on' : ''}" data-a="verdia" data-v="hoy" aria-pressed="${diaHoy === 'hoy'}">Hoy</button><button class="${diaHoy === 'man' ? 'on' : ''}" data-a="verdia" data-v="man" aria-pressed="${diaHoy === 'man'}">Mañana · ${esc(diaCorto(manana()))}</button></div>`;
// Mañana: revisar el enrutado del siguiente laborable. Por técnico: visitas por hora, sin hora, solapes (misma hora en
// sedes distintas) y las que caducan antes de la visita; arriba, quién no tiene ruta.
function rutaManana() {
  const M = manana(), f = esDe(M), ini = new Date(M); ini.setHours(0, 0, 0, 0);
  const ops = [...new Set(zonasDe(E.perfil).filter(z => !z.dispatcher).flatMap(z => z.ops))].filter(op => op in E.tecs);
  const por = {}; filas().filter(r => r.fVisita === f && esPresencial(r)).forEach(r => { const o = cleanInitials(r.operario); (por[o] = por[o] || []).push(r); });
  const rutas = Object.keys(por).sort((a, b) => zonaDe(a).localeCompare(zonaDe(b)) || a.localeCompare(b)).map(op => {
    const l = por[op].sort((a, b) => horaMin(a.desdeHora) - horaMin(b.desdeHora)), marca = {};
    l.forEach(r => {
      const h = horaMin(r.desdeHora), c = cad(r), m = [];
      if (h === 9999) m.push('Sin hora');
      else if (l.some(x => x !== r && horaMin(x.desdeHora) === h && sedeKey(x) !== sedeKey(r))) m.push('Solape a las ' + String(r.desdeHora).slice(0, 5));
      if (c && c.ts < ini.getTime() + (h === 9999 ? 12 * 60 : h) * 60000) m.push('Caduca antes de la visita');
      marca[r.key] = m;
    });
    const hs = l.map(r => String(r.desdeHora || '').slice(0, 5)).filter(Boolean);
    return { op, l, marca, sinHora: l.filter(r => horaMin(r.desdeHora) === 9999).length, solapes: l.filter(r => marca[r.key].some(x => /^Solape/.test(x))).length, cadAntes: l.filter(r => marca[r.key].includes('Caduca antes de la visita')).length, desde: hs[0] || '', hasta: hs[hs.length - 1] || '', pueblos: new Set(l.map(poblacionDe).filter(Boolean)).size };
  });
  return { M, rutas, sinRuta: ops.filter(op => !por[op] && !noDisp(op)).sort((a, b) => zonaDe(a).localeCompare(zonaDe(b)) || a.localeCompare(b)), ops };
}
function vistaManana() {
  const { M, rutas, sinRuta, ops } = rutaManana(), n = rutas.reduce((s, x) => s + x.l.length, 0), sinH = rutas.reduce((s, x) => s + x.sinHora, 0), avisos = rutas.reduce((s, x) => s + x.solapes + x.cadAntes, 0);
  return `${notaRapida()}${segDia()}<div class="res"><button data-a="noop" aria-label="Visitas de mañana"><b>${n}</b><span>Visitas</span></button><button class="${sinRuta.length ? 'mal' : ''}" data-a="noop"><b>${ops.length - sinRuta.length}/${ops.length}</b><span>Con ruta</span></button><button class="${sinH || avisos ? 'mal' : ''}" data-a="noop"><b>${sinH + avisos}</b><span>Por revisar</span></button></div>
    <h2>Rutas del ${esc(DIAS[M.getDay()])} · ${rutas.length}</h2>${rutas.map(x => { const ab = abiertosM[x.op], av = [x.sinHora && x.sinHora + ' sin hora', x.solapes && plural(x.solapes, 'solape'), x.cadAntes && x.cadAntes + ' caduca' + (x.cadAntes > 1 ? 'n' : '') + ' antes'].filter(Boolean);
      return `<button class="t" data-a="tecm" data-v="${esc(x.op)}" aria-expanded="${!!ab}"><span><b>${esc(x.op)}</b> <small>${esc(zonaDe(x.op))}</small></span><em>${x.l.length}</em><small>${x.desde ? esc(x.desde) + (x.hasta !== x.desde ? '–' + esc(x.hasta) : '') : 'sin horas'}${x.pueblos > 1 ? ' · ' + x.pueblos + ' pueblos' : ''}${av.length ? ` · <span class="ret">${esc(av.join(' · '))}</span>` : ''}</small><span></span></button>${ab ? x.l.map(r => tarjeta(r, x.marca[r.key].join(' · '))).join('') : ''}`; }).join('') || '<div class="vac">Nadie tiene visitas ese día todavía.</div>'}
    ${sinRuta.length ? `<h2>Sin ruta · ${sinRuta.length}</h2><div class="srl">${sinRuta.map(op => `<button data-a="tab" data-v="sin" aria-label="${esc(op)} sin ruta. Ir a Sin asignar"><b>${esc(op)}</b><small>${esc(zonaDe(op))}</small></button>`).join('')}</div>` : ''}`;
}
function vistaHoy() {
  if (diaHoy === 'man') return vistaManana();
  const po = resumenHoy(), ops = Object.keys(po).sort((a, b) => zonaDe(a).localeCompare(zonaDe(b)) || a.localeCompare(b)), todo = Object.values(po).flat(), abiertas = filas().filter(r => !esCierre(r.estado));
  const libres = libresHoy(po);
  const hechas = todo.filter(x => x.st === 'd').length, retrasos = todo.filter(x => x.late).length, ahora = Date.now(), hoyI = iso();
  const cadu = abiertas.filter(r => { const c = cad(r); return c && c.ts < ahora; }), hoy = abiertas.filter(r => { const c = cad(r); return c && c.ts >= ahora && iso(new Date(c.ts)) === hoyI; });
  if (!E.at && !filas().length) return `<div class="vac">${cargando ? 'Cargando los datos de ATGO…' : 'Sin datos todavía. Pulsa ⟳.'}</div>`;
  return `${notaRapida()}${segDia()}<div class="res"><button data-a="tabf" data-v="" aria-label="Visitas de hoy"><b>${hechas}/${todo.length}</b><span>Visitas hechas</span></button><button class="${retrasos ? 'mal' : ''}" data-a="tabf" data-v=""><b>${retrasos}</b><span>Con retraso</span></button><button class="${cadu.length ? 'mal' : ''}" data-a="tabf" data-v="cad"><b>${cadu.length}</b><span>Caducadas</span></button></div>
    ${libres.length ? `<h2>Libres ahora · ${libres.length}</h2><div class="lbr">${libres.map(op => { const n = (po[op] || []).length; return `<button data-a="tab" data-v="sin" aria-label="${esc(op)} libre. Ir a Sin asignar"><span class="tag">LIBRE</span><b>${esc(op)}</b><small>${esc(zonaDe(op))} · ${n ? 'terminó ' + (n === 1 ? 'su visita' : 'sus ' + n + ' visitas') : 'sin visitas hoy'}</small></button>`; }).join('')}</div>` : ''}
    ${hoy.length ? `<h2>Caducan hoy · ${hoy.length}</h2>${hoy.sort(porCad).map(r => tarjeta(r)).join('')}` : ''}
    <h2>Técnicos con visitas hoy · ${ops.length}</h2>${ops.map(op => { const l = po[op], d = l.filter(x => x.st === 'd').length, c = l.filter(x => x.st === 'c').length, ret = l.filter(x => x.late).length, ab = abiertos[op];
      return `<button class="t" data-a="tec" data-v="${esc(op)}" aria-expanded="${!!ab}"><span><b>${esc(op)}</b> <small>${esc(zonaDe(op))}</small>${d === l.length ? ' <span class="tag">LIBRE</span>' : ''}</span><em>${d}/${l.length}</em><small>${c ? c + ' en curso' : ''}${c && ret ? ' · ' : ''}${ret ? `<span class="ret">${plural(ret, 'retraso')}</span>` : ''}</small><span></span><span class="pb"><i style="width:${Math.round(d / l.length * 100)}%"></i></span></button>${ab ? l.sort((a, b) => horaMin(a.r.desdeHora) - horaMin(b.r.desdeHora)).map(x => tarjeta(x.r, x.salio ? 'Ya no está en la lista' : x.st === 'd' ? 'Finalizada' : x.st === 'c' ? 'En curso' : x.late ? 'Con retraso' : 'Pendiente')).join('') : ''}`; }).join('') || '<div class="vac">Nadie tiene visitas hoy.</div>'}`;
}
// Urgentes (caducadas o que caducan en menos de 24 h) arriba, con su zona; el resto por zona
const itemSin = (r, extra) => {
  const t = tarjeta(r, extra, sinPrev && !sinPrev.has(r.key));
  if (!selSin) return `<div class="cw">${t}<button class="asg" data-a="asignar" data-k="${esc(r.key)}">Asignar</button></div>`;
  const on = selSin.has(r.key);   // en modo selección, tocar la tarjeta la marca
  return `<div class="cw${on ? ' sel' : ''}">${t.replace('data-a="ficha"', `data-a="marca" aria-pressed="${on}"`)}<button class="asg mk" data-a="marca" data-k="${esc(r.key)}" aria-pressed="${on}" aria-label="Marcar ${esc(String(r.num).slice(-6))}">${on ? '✓' : ''}</button></div>`;
};
const selVivas = () => selSin ? [...selSin].filter(k => pendientes().some(r => r.key === k)) : [];
function vistaSin() {
  const mis = new Set(zonasDe(E.perfil).map(z => z.nombre)), todos = pendientes(), mias = todos.filter(r => mis.has(zonaPool(r))), l = verMi ? mias : todos, g = {};
  const urg = l.filter(r => { const c = cad(r); return c && ['venc', 'urg'].includes(cadNivel(c)); }).sort(porCad), ku = new Set(urg.map(r => r.key));
  l.filter(r => !ku.has(r.key)).sort(porCad).forEach(r => { (g[zonaPool(r)] = g[zonaPool(r)] || []).push(r); });
  const n = selVivas().length, enVista = l.map(r => r.key), todasM = enVista.length && enVista.every(k => selSin && selSin.has(k));
  return `<div class="chips"><button class="ch${verMi ? ' on' : ''}" data-a="mi" data-v="1">Mis zonas · ${mias.length}</button><button class="ch${verMi ? '' : ' on'}" data-a="mi" data-v="">Todas · ${todos.length}</button>${l.length ? `<button class="ch${selSin ? ' on' : ''}" data-a="selsin">${selSin ? 'Terminar' : 'Seleccionar'}</button>` : ''}</div>${selSin ? `<div class="selbar"><span>${n ? plural(n, 'marcada') : 'Toca para marcar'}</span><button class="ch" data-a="marcatodas" data-v="${todasM ? '' : '1'}">${todasM ? 'Ninguna' : 'Todas'}</button>${n ? '<button class="prim" data-a="asigsel" data-k="sel">Asignar</button>' : ''}</div>` : ''}${urg.length ? `<h2 class="hu">Urgentes · ${urg.length}</h2><div class="m" style="margin:-2px 2px 6px">Caducadas o caducan en menos de 24 h</div>${urg.map(r => itemSin(r, zonaPool(r))).join('')}` : ''}${Object.keys(g).sort().map(z => `<h2>${esc(z)} · ${g[z].length}</h2>${g[z].map(r => itemSin(r)).join('')}`).join('') || (urg.length ? '' : '<div class="vac">Nada sin asignar.</div>')}`;
}
function listaInc() {
  const ahora = Date.now(), hoyI = iso(), hoy = hoyEs();
  return filas().filter(r => enInc(r) && (!estadoInc || r.estado === estadoInc) && (!zonaInc || zonaDe(r.operario) === zonaInc) && (!filtroInc || (filtroInc === 'cad' ? cad(r) && cad(r).ts < ahora : filtroInc === 'caduhoy' ? cad(r) && cad(r).ts >= ahora && iso(new Date(cad(r).ts)) === hoyI : filtroInc === 'hoy' ? r.fVisita === hoy : !r.fVisita))).sort(porCad);
}
// Por zona y técnico, como Incidencias en el ordenador: primero lo de hoy y después el resto por estado y fecha de visita
function porTecnico(l) {
  const por = {}; l.forEach(r => { (por[r.operario] = por[r.operario] || []).push(r); });
  const po = resumenHoy(), hoy = hoyEs(), hoyT = parseEs(hoy).getTime();
  return zonasDe(E.perfil).map(z => {
    const ops = z.ops.filter(op => por[op]); if (!ops.length) return '';
    const ruta = ops.flatMap(op => po[op] || []), h = z.dispatcher ? plural(ops.reduce((s, op) => s + por[op].length, 0), 'incidencia') + ' a tu nombre' : ruta.length ? ruta.filter(x => x.st === 'd').length + '/' + plural(ruta.length, 'visita') + ' hechas hoy' : 'sin visitas hoy';
    return `<div class="zh"><b>${esc(z.nombre)}</b> <span>${h}</span></div>` + ops.map(op => {
      const it = por[op], ru = po[op] || [], ab = abiertosInc[op];
      const dehoy = it.filter(r => r.fVisita === hoy && esPresencial(r)).sort((a, b) => horaMin(a.desdeHora) - horaMin(b.desdeHora)), k = new Set(dehoy.map(r => r.key)), resto = it.filter(r => !k.has(r.key)).sort((a, b) => ordenEstado(a.estado) - ordenEstado(b.estado) || ordenVisita(a, b, hoyT));
      let cuerpo = '';
      if (ab) {
        if (dehoy.length) cuerpo += `<div class="hoyb"><div class="hoyh"><b>Enrutado hoy</b><span>${esc(diaCorto(new Date()))} · ${plural(dehoy.length, 'visita')}</span></div>` + dehoy.map(r => tarjeta(r, (ru.find(x => x.r.key === r.key) || {}).late ? 'Con retraso' : '')).join('') + '</div>';
        if (resto.length) { if (dehoy.length) cuerpo += '<div class="sub">Resto de incidencias</div>'; let ant = null; resto.forEach(r => { const e = norm(r.estado); if (e !== ant) { ant = e; cuerpo += `<div class="eg" style="--e:${estadoColor(r.estado)}"><span>${esc(r.estado || '—')}</span><small>${resto.filter(x => norm(x.estado) === e).length}</small></div>`; } cuerpo += tarjeta(r); }); }
      }
      const est = noDisp(op) ? '<span class="tge baja">NO DISPONIBLE</span>' : z.dispatcher ? '' : ru.some(x => x.st !== 'd') ? '<span class="tge ruta">EN RUTA</span>' : '<span class="tge libre">LIBRE</span>';
      const cab = `<button class="tg" data-a="tecinc" data-v="${esc(op)}" aria-expanded="${!!ab}" style="--e:${colorFor(cleanInitials(op))}"><span class="tgd" aria-hidden="true"></span><span class="tnl"><b>${esc(op)}</b><span>${esc((it[0].desOperario || op).split(',').reverse().join(' ').trim())}</span></span>${est}<span class="cv">${ab ? '▴' : '▾'}</span></button>`;
      const t = telDe(op);
      return (t ? `<div class="tgw">${cab}<a class="tgt" href="tel:${esc(t)}" aria-label="Llamar a ${esc(op)}">${ic('tel', 20)}</a></div>` : cab) + cuerpo;
    }).join('');
  }).join('');
}
function vistaInc() {
  const l = listaInc(), estados = [...new Set(filas().filter(enInc).map(r => r.estado).filter(Boolean))].sort(), zonas = zonasDe(E.perfil).map(z => z.nombre).filter(z => filas().some(r => zonaDe(r.operario) === z));
  return `${notaRapida()}<div class="chips">${[['', 'Todas'], ['cad', 'Caducadas'], ['caduhoy', 'Caducan hoy'], ['hoy', 'Visita hoy'], ['sinf', 'Sin fecha']].map(([v, t]) => `<button class="ch${filtroInc === v ? ' on' : ''}" data-a="fil" data-v="${v}">${t}</button>`).join('')}</div>
    <div class="dos"><select data-c="estado" aria-label="Estado"><option value="">Todos los estados</option>${estados.map(e => `<option${e === estadoInc ? ' selected' : ''}>${esc(e)}</option>`).join('')}</select><select data-c="zona" aria-label="Zona"><option value="">Todas las zonas</option>${zonas.map(z => `<option${z === zonaInc ? ' selected' : ''}>${esc(z)}</option>`).join('')}</select></div>
    <div class="plg"><span>${plural(l.length, 'incidencia')}</span><button class="mini" data-a="plg" data-v="1">Plegar</button><button class="mini" data-a="plg" data-v="">Desplegar</button></div>${porTecnico(l) || '<div class="vac">Nada con este filtro.</div>'}`;
}
function pintarEstado() {
  $('ti').textContent = tab === 'hoy' && diaHoy === 'man' ? 'Mañana' : TITULOS[tab];
  $('est').textContent = cargando ? (total ? 'Cargando ' + fin + '/' + total : 'Cargando…') : E.at ? 'Datos de las ' + hora(E.at) + (iso(new Date(E.at)) === iso() ? '' : ' del ' + new Date(E.at).toLocaleDateString('es-ES')) + (E.rapida ? ' · rápida' : '') + (almLeyendo ? ' · leyendo almacén' : almErr ? ' · almacén sin leer' : '') : 'Sin datos';
  $('bar').style.width = cargando && total ? Math.round(fin / total * 100) + '%' : '0';
  const a = sesionMala ? 'Sesión de ATGO caducada. Pulsa ⋮, «Volver a ATGO», inicia sesión y abre de nuevo Despacho.' : aviso || (!cargando && fallos ? plural(fallos, 'técnico') + ' sin actualizar: pulsa ⟳' : '');
  $('av').hidden = !a; $('av').textContent = a;
  raiz.querySelectorAll('nav button').forEach(b => { const on = b.dataset.v === tab; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  const mis = new Set(zonasDe(E.perfil).map(z => z.nombre)), mias = pendientes().filter(r => mis.has(zonaPool(r))); $('nSin').textContent = ' ' + mias.length;
  const vs = new Set(PA.vistoSin || []), nS = tab === 'sin' || !PA.vistoSin ? 0 : mias.filter(r => !vs.has(r.key)).length, nA = tab === 'act' ? 0 : nuevosAct();
  $('bSin').hidden = !nS; $('bSin').textContent = nS; $('bSin').title = nS + ' nuevas';
  $('bAct').hidden = !nA; $('bAct').textContent = nA; $('bAct').title = nA + ' novedades';
}
function pintar() {
  pintarEstado();
  const v = $('v'), y = v.scrollTop;
  v.innerHTML = tab === 'hoy' ? vistaHoy() : tab === 'sin' ? vistaSin() : tab === 'act' ? vistaAct() : tab === 'alm' ? vistaAlm() : vistaInc(); v.scrollTop = y;
}
function pintarPronto() { pintarEstado(); clearTimeout(pintaT); pintaT = setTimeout(pintar, 600); }

async function abrirFicha(k, sinHistorial) {
  const r = ticket(k); if (!r) return;
  const f = $('fi'), d = E.der[k] || {}, c = cad(r), mail = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(r.email || '') ? r.email : '', tel = String(r.telefono || '').replace(/[^\d+]/g, '');
  const mapa = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([r.domicilio, r.provincia].filter(Boolean).join(', '));
  const proy = r.numProy != null && r.numProy !== '' && r.numProy !== 'NULL' ? [r.numProy, r.codProy, r.desProy].filter(x => x != null && x !== '' && x !== 'NULL').join(' - ') : '';
  // Los mismos datos de la ficha (de Técnico a Motivo) van en la tabla y en el WhatsApp
  const datos = [['Técnico', /^XXX/i.test(r.operario) ? 'Sin asignar · ' + zonaPool(r) : [r.operario, r.desOperario].filter(Boolean).join(' · ')], ['Visita', r.fVisita ? r.fVisita + (r.desdeHora ? ' · ' + r.desdeHora + (r.hastaHora ? '–' + r.hastaHora : '') : '') : 'Sin fecha'], ['Caducidad', c ? cadTexto(c) : ''], ['Dirección', r.domicilio], ['Provincia', r.provincia], ['Teléfono', r.telefono], ['Equipo', [r.tipo, r.elemento].filter(Boolean).join(' · ')], ['Referencia', r.referencia], ['Proyecto', proy], ['Registro', r.fRegistro], ['Motivo', d.mot]].filter(x => x[1]);
  const wa = 'https://wa.me/?text=' + encodeURIComponent(['*Incidencia ' + r.num + '* · ' + r.estado, [r.descSede, r.descCliente].filter(Boolean).join(' · '), '', ...datos.map(([t, v]) => t + ': ' + String(v).replace(/\s+/g, ' ').trim())].join('\n'));
  const fila = (t, v) => `<dt>${t}</dt><dd>${esc(v)}</dd>`;
  f.innerHTML = `<header><button class="ib" data-a="cerrarf" aria-label="Volver">‹</button><h1 style="font-family:monospace;font-size:16px">${esc(r.num)}</h1><div id="est2"></div></header><div class="cb">
    <span class="p" style="--e:${estadoColor(r.estado)}">${esc(r.estado)}</span>
    <div class="s" style="font-size:17px;margin:8px 0 2px">${esc(r.descSede || '—')}</div><div class="m">${esc(r.descCliente || '')}</div>
    <div class="acc">${!esCerrado(r.estado) && todas().some(x => x.key === k) ? `<button type="button" class="prim" data-a="asignar" data-k="${esc(k)}">${/^XXX/i.test(r.operario) ? 'Asignar técnico' : 'Reasignar o cambiar visita'}</button>` : ''}${!esCerrado(r.estado) && !esCierre(r.estado) && todas().some(x => x.key === k) ? `<button type="button" class="prim2" data-a="estcom" data-k="${esc(k)}">Estado / comentar</button>` : ''}${telDe(cleanInitials(r.operario)) ? `<a href="tel:${esc(telDe(cleanInitials(r.operario)))}">${ic('tel', 18)} Llamar a ${esc(cleanInitials(r.operario))}</a>` : ''}${tel.length >= 6 ? `<a href="tel:${esc(tel)}">Llamar a la tienda</a>` : ''}${r.domicilio ? `<a href="${esc(mapa)}" target="_blank" rel="noopener">Ver en Maps</a>` : ''}${mail ? `<a href="mailto:${esc(mail)}">Correo</a>` : ''}<a href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>${EN_APP ? `<button type="button" data-a="atgo" data-k="${esc(k)}">Abrir en ATGO</button>` : `<a href="${esc(r.url)}" target="_blank" rel="noopener">Abrir en ATGO</a>`}</div>
    <dl>${datos.map(([t, v]) => fila(t, v)).join('')}</dl>
    ${fichaMat(r)}
    <h2>Hilo</h2><div id="hi"><div class="vac">Cargando el hilo…</div></div></div>`;
  f.hidden = false; f.dataset.k = k;
  if (!sinHistorial) history.pushState({ despachoMovil: 1 }, '');
  try {
    const items = await leerHilo(k); if (f.dataset.k !== k || f.hidden) return;
    $('hi').innerHTML = items.slice().sort((a, b) => b.ts - a.ts).map(i => { const t = i.t.replace(/\s+$/, ''), sis = HILO_SISTEMA.some(re => re.test(t.trim())); return `<div class="h${sis ? ' sis' : ''}"><small>${esc([i.ts ? new Date(i.ts).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '', i.n || i.u].filter(Boolean).join(' · '))}</small>${esc(t)}</div>`; }).join('') || '<div class="vac">Sin mensajes.</div>';
  } catch (e) { if (e.sesion) { sesionMala = true; pintarEstado(); } const h = $('hi'); if (h && f.dataset.k === k) h.innerHTML = '<div class="vac">No se ha podido cargar el hilo.</div>'; }
}
// ---- Estado / comentar: elegir (estado opcional, comentario opcional) → confirmar → resultado comprobado ----
let estK = '', estSel = null, estTxt = '';
const fraseRellena = (f, r) => String(f).replace(/\{tecnico\}/g, cleanInitials(r.operario)).replace(/\{fecha\}/g, r.fVisita || '').replace(/\{num\}/g, r.num || '').replace(/\{sede\}/g, r.descSede || '');
async function abrirEstado(k, seguir) {
  const r = ticket(k); if (!r) return;
  if (!seguir || estK !== k) { estK = k; estSel = null; estTxt = ''; }
  const m = $('me');
  m.innerHTML = `<div class="hoja est" role="dialog" aria-label="Estado y comentario"><h3>Estado / comentar · ${esc(String(r.num).slice(-6))}</h3><div class="m">Ahora: ${esc(r.estado || '—')}</div><div class="vac">Cargando los estados…</div><button class="fila" data-a="cmenu">Cancelar</button></div>`;
  m.hidden = false;
  let l; try { l = await cargarEstadosM(); } catch (e) { if (e.sesion) { sesionMala = true; pintarEstado(); } m.querySelector('.vac').textContent = 'No se han podido leer los estados de ATGO.'; return; }
  if (m.hidden || estK !== k) return;
  const ests = l.filter(x => norm(x.des) !== norm(r.estado));
  m.innerHTML = `<div class="hoja est" role="dialog" aria-label="Estado y comentario"><h3>Estado / comentar · ${esc(String(r.num).slice(-6))}</h3><div class="m">${esc(r.descSede || '')} · ahora ${esc(r.estado || '—')}</div>
    <div class="sub">Nuevo estado (opcional)</div><div class="chips">${ests.map(x => `<button class="chip" data-a="estsel" data-v="${x.estado}" aria-pressed="${!!estSel && estSel.estado === x.estado}">${esc(x.des)}</button>`).join('')}</div>
    <div class="sub">Comentario en el hilo (opcional)</div><div class="chips">${frasesM().map(f => `<button class="chip fr" data-a="frase" data-t="${esc(fraseRellena(f, r))}">${esc(fraseRellena(f, r))}</button>`).join('')}</div>
    <label class="lb">Comentario<textarea id="ecom" rows="3" maxlength="4000" placeholder="Escribe o dicta…">${esc(estTxt)}</textarea></label>
    <div id="eres" class="m" role="status"></div>
    <button class="fila prim" data-a="estrev">Revisar y enviar</button><button class="fila" data-a="cmenu">Cancelar</button></div>`;
}
function revisarEstado() {
  const r = ticket(estK); if (!r) return;
  estTxt = ($('ecom') || {}).value || estTxt;
  if (!estSel && !sinEsp(estTxt)) { $('eres').textContent = 'Elige un estado o escribe un comentario.'; return; }
  $('me').innerHTML = `<div class="hoja" role="dialog" aria-label="Confirmar"><h3>¿Enviar a ATGO?</h3><div class="m">${esc(String(r.num).slice(-6))} · ${esc(r.descSede || '')}</div>
    ${estSel ? `<div class="cmb"><span class="p" style="--e:${estadoColor(r.estado)}">${esc(r.estado || '—')}</span> → <span class="p" style="--e:${estadoColor(estSel.des)}">${esc(estSel.des)}</span></div>` : '<div class="m">El estado no cambia.</div>'}
    ${sinEsp(estTxt) ? `<div class="cmt"><small>Comentario</small>${esc(estTxt.trim())}</div>` : ''}
    <div class="m">Despacho comprobará en ATGO que ${estSel && sinEsp(estTxt) ? 'el estado ha cambiado y el comentario aparece en el hilo' : estSel ? 'el estado ha cambiado' : 'el comentario aparece en el hilo'}. Si algo falla, te lo dirá y no lo reintentará solo.</div>
    <div id="eres" class="m" role="status"></div>
    <button class="fila prim" data-a="estenv">Enviar</button><button class="fila" data-a="estcom" data-k="${esc(estK)}" data-v="seguir">Cambiar</button><button class="fila" data-a="cmenu">Cancelar</button></div>`;
}
async function enviarEstado() {
  const k = estK, r = ticket(k); if (!r || escribiendo) return;
  raiz.querySelectorAll('#me button').forEach(x => { x.disabled = true; });
  $('eres').textContent = 'Guardando y comprobando en ATGO…';
  const est = estSel, txt = sinEsp(estTxt) ? estTxt.trim() : '', res = await estadoYComentario(k, est, txt), num = String(r.num).slice(-6);
  if (est && (res.ok || res.estadoOk)) r.estado = est.des;
  if (res.ok) { estK = ''; estSel = null; estTxt = ''; }
  $('me').innerHTML = `<div class="hoja" role="alertdialog" aria-label="Resultado"><h3>${res.ok ? 'Hecho' : 'No se ha completado'}</h3><div class="${res.ok ? 'okm' : 'errm'}">${esc(res.ok ? num + ': ' + [est ? 'estado ' + est.des : '', txt ? 'comentario en el hilo' : ''].filter(Boolean).join(' y ') + '. Comprobado en ATGO.' : res.error)}</div><button class="fila" data-a="cmenu">Cerrar</button></div>`;
  guardar(); pintar();
  if (!$('fi').hidden && $('fi').dataset.k === k) abrirFicha(k, true);
}
const nombreTec = d => String(d || '').split(',').reverse().join(' ').trim();
const fechaInput = es => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(es || ''); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; };
function abrirAsignar(k, todasZ) {
  const varias = k === 'sel', ks = varias ? selVivas() : [k], r = ticket(ks[0]); if (!r) return;
  const pool = /^XXX/i.test(r.operario), sug = pool ? zonaPool(r) : (zonaDeTexto(r.provincia) || zonaDe(r.operario)), actual = cleanInitials(r.operario);
  const po = resumenHoy(), nom = {}, ab = {}, conMat = varias ? new Set() : opsConM(r);
  filas().forEach(x => { const o = cleanInitials(x.operario); if (x.desOperario) nom[o] = x.desOperario; if (!esCerrado(x.estado)) ab[o] = (ab[o] || 0) + 1; });
  let zs = (todasZ ? ZONAS_BASE : zonasDe(E.perfil)).slice();
  if (!zs.some(z => z.nombre === sug)) { const z = ZONAS_BASE.find(x => x.nombre === sug); if (z) zs.unshift(z); }
  zs = zs.sort((a, b) => (b.nombre === sug) - (a.nombre === sug));
  const cer = varias ? [] : cercanosM(r), yaCer = new Set(cer.map(o => o.op));
  const btn = (op, extra) => `<button class="atn${op === actual ? ' on' : ''}${extra ? ' rec' : ''}" data-a="eligetec" data-k="${esc(k)}" data-v="${esc(op)}"><b>${extra ? '★ ' : ''}${esc(op)} <small>${esc(nombreTec(nom[op]))}</small></b><span>${extra ? `<b class="okm">${esc(extra)}</b> · ` : ''}${plural((po[op] || []).length, 'visita')} hoy · ${plural(ab[op] || 0, 'abierta')}${op === actual ? ' · la tiene ahora' : ''}${conMat.has(op) ? ' · <b class="okm">tiene material</b>' : ''}</span></button>`;
  const recHtml = cer.length ? `<div class="sub">Recomendados · ya van allí</div>` + cer.map(o => btn(o.op, cercanoTxt(o, r))).join('') : '';
  const lista = recHtml + zs.map(z => { const l = z.ops.filter(op => (!noDisp(op) || op === actual) && !yaCer.has(op)); return !l.length ? '' : `<div class="sub">${esc(z.nombre)}${z.nombre === sug ? ' · zona de la sede' : ''}</div>` + l.map(op => btn(op, '')).join(''); }).join('');
  const m = $('me');
  m.innerHTML = `<div class="hoja" role="dialog" aria-label="Elegir técnico"><h3>${varias ? 'Asignar ' + plural(ks.length, 'incidencia') : (pool ? 'Asignar' : 'Reasignar') + ' ' + esc(String(r.num).slice(-6)) + ' · ' + esc(r.descSede || '')}</h3><div class="lista">${lista}${todasZ ? '' : `<button class="fila" data-a="masz" data-k="${esc(k)}">Ver todas las zonas</button>`}</div><button class="fila" data-a="cmenu">Cancelar</button></div>`;
  m.hidden = false;
}
function confirmarAsignar(k, op) {
  if (k === 'sel') return confirmarVarias(op);
  const r = ticket(k); if (!r) return;
  const nom = (filas().find(x => cleanInitials(x.operario) === op) || {}).desOperario, actual = /^XXX/i.test(r.operario) ? 'sin asignar' : cleanInitials(r.operario);
  // Si ya va a esa sede (o a ese pueblo) otro día, se propone ese día (se puede cambiar)
  const cv = (cercanosM(r).find(o => o.op === op) || {}).vis, fProp = !r.fVisita && cv ? cv.iso : fechaInput(r.fVisita);
  $('me').innerHTML = `<div class="hoja" role="dialog" aria-label="Confirmar asignación"><h3>¿Asignar a ${esc(op)}${nom ? ' · ' + esc(nombreTec(nom)) : ''}?</h3>
    <div class="m">${esc(String(r.num).slice(-6))} · ${esc(r.descSede || '')}<br>Ahora: ${esc(actual)}${r.fVisita ? ' · visita ' + esc(r.fVisita) : ''}</div>
    ${!r.fVisita && cv ? `<div class="m okm">${esc(op)} ya va ${cv.s ? 'a esta sede' : 'a ' + esc(pueblo(r))} ${cv.f === 'hoy' ? 'hoy' : 'el ' + esc(cv.f)}${cv.h1 ? ' (' + esc(cv.h1) + ')' : ''}: se propone ese día.</div>` : ''}<label class="lb">Fecha de visita (opcional)<input type="date" id="af" value="${esc(fProp)}"></label>
    <div class="dos"><label class="lb">Desde<input type="time" id="ah1" value="${esc(String(r.desdeHora || '').slice(0, 5))}"></label><label class="lb">Hasta<input type="time" id="ah2" value="${esc(String(r.hastaHora || '').slice(0, 5))}"></label></div>
    <div id="ares" class="m" role="status"></div>
    <button class="fila prim" data-a="confasig" data-k="${esc(k)}" data-v="${esc(op)}">Asignar</button><button class="fila" data-a="asignar" data-k="${esc(k)}">Elegir otro técnico</button><button class="fila" data-a="cmenu">Cancelar</button></div>`;
}
async function hacerAsignar(k, op) {
  const r = ticket(k); if (!r || asignando) return;
  const f = $('af').value, h1 = $('ah1').value, h2 = $('ah2').value, camb = {};
  if (op !== cleanInitials(r.operario)) camb.codOpe = op;
  if (f && f !== fechaInput(r.fVisita)) camb.fechaVisita = f;
  if (h1 !== String(r.desdeHora || '').slice(0, 5)) camb.horaInicioVisita = h1 || null;
  if (h2 !== String(r.hastaHora || '').slice(0, 5)) camb.horaFinVisita = h2 || null;
  if (h1 && h2 && horaMin(h2) <= horaMin(h1)) { $('ares').textContent = 'La hora de fin debe ser posterior a la de inicio.'; return; }
  if (!Object.keys(camb).length) { $('ares').textContent = 'No hay nada que cambiar.'; return; }
  raiz.querySelectorAll('#me button, #me input').forEach(x => { x.disabled = true; });
  $('ares').textContent = 'Guardando y comprobando en ATGO…';
  const res = await asignar(k, camb), num = String(r.num).slice(-6);
  if (res.ok) aplicarAsignacion(r, res.despues);
  $('me').innerHTML = `<div class="hoja" role="alertdialog" aria-label="Resultado"><h3>${res.ok ? 'Hecho' : 'No se ha guardado'}</h3><div class="${res.ok ? 'okm' : 'errm'}">${esc(res.ok ? num + (camb.codOpe ? ' asignada a ' + op : ' con la visita cambiada') + ' y comprobada en ATGO.' : res.error)}</div><button class="fila" data-a="cmenu">Cerrar</button></div>`;
  pintar();
  if (!$('fi').hidden && $('fi').dataset.k === k) abrirFicha(k, true);
}
// Varias a la vez: una confirmación con todas; se guardan una a una con la misma comprobación campo a campo
function confirmarVarias(op) {
  const ks = selVivas(); if (!ks.length) { $('me').hidden = true; return; }
  const nom = (filas().find(x => cleanInitials(x.operario) === op) || {}).desOperario;
  $('me').innerHTML = `<div class="hoja" role="dialog" aria-label="Confirmar asignación"><h3>¿Asignar ${plural(ks.length, 'incidencia')} a ${esc(op)}${nom ? ' · ' + esc(nombreTec(nom)) : ''}?</h3>
    <div class="m">${ks.map(k => { const r = ticket(k) || {}; return esc(String(r.num).slice(-6)) + ' · ' + esc(r.descSede || ''); }).join('<br>')}</div>
    <label class="lb">Fecha de visita para todas (opcional)<input type="date" id="af" value=""></label>
    <div id="ares" class="m" role="status"></div>
    <button class="fila prim" data-a="confasig" data-k="sel" data-v="${esc(op)}">Asignar ${ks.length}</button><button class="fila" data-a="asignar" data-k="sel">Elegir otro técnico</button><button class="fila" data-a="cmenu">Cancelar</button></div>`;
}
async function hacerVarias(op) {
  const ks = selVivas(); if (!ks.length || asignando) return;
  const f = $('af').value, bien = [], mal = [];
  raiz.querySelectorAll('#me button, #me input').forEach(x => { x.disabled = true; });
  for (let i = 0; i < ks.length; i++) {
    const r = ticket(ks[i]); if (!r) continue;
    const num = String(r.num).slice(-6), camb = {};
    if (op !== cleanInitials(r.operario)) camb.codOpe = op;
    if (f && f !== fechaInput(r.fVisita)) camb.fechaVisita = f;
    if (!Object.keys(camb).length) { bien.push(num); continue; }
    $('ares').textContent = `Guardando y comprobando en ATGO… ${i + 1}/${ks.length}`;
    const res = await asignar(ks[i], camb);
    if (res.ok) { aplicarAsignacion(r, res.despues); selSin.delete(ks[i]); bien.push(num); }
    else { mal.push(num + ': ' + res.error); if (sesionMala) { ks.slice(i + 1).forEach(k => mal.push(String((ticket(k) || {}).num || k).slice(-6) + ': no se intentó')); break; } }
  }
  if (!mal.length) selSin = null;
  $('me').innerHTML = `<div class="hoja" role="alertdialog" aria-label="Resultado"><h3>${mal.length ? (bien.length ? 'Guardadas ' + bien.length + ' de ' + (bien.length + mal.length) : 'No se ha guardado') : 'Hecho'}</h3>${bien.length ? `<div class="okm">${esc(bien.join(', '))} asignada${bien.length === 1 ? '' : 's'} a ${esc(op)} y comprobada${bien.length === 1 ? '' : 's'} en ATGO.</div>` : ''}${mal.length ? `<div class="errm">${mal.map(esc).join('<br>')}</div><div class="m">Las que fallaron siguen marcadas: revísalas antes de repetir.</div>` : ''}<button class="fila" data-a="cmenu">Cerrar</button></div>`;
  pintar();
}
// Lo asignado pasa al técnico en este móvil; la próxima carga completa lo confirma
function aplicarAsignacion(r, d) {
  const op = cleanInitials(d.codOpe), n = { ...r, operario: op, desOperario: d.desOpe || '', fVisita: ymdToEs(d.fechaVisita), desdeHora: d.horaInicioVisita || '', hastaHora: d.horaFinVisita || '' };
  [E.pool, E.tecs].forEach(g => Object.keys(g).forEach(o => { g[o] = g[o].filter(x => x.key !== r.key); }));
  if (opsDe(E.perfil).includes(op)) (E.tecs[op] = E.tecs[op] || []).push(n);
  guardar();
}
function cerrarFicha() { const f = $('fi'); f.hidden = true; f.dataset.k = ''; f.innerHTML = ''; }
// Ajustes: secciones en tarjetas, controles segmentados y el servidor plegado si ya está puesto
function abrirMenu() {
  const m = $('me'), sv = srvCfg(), ok = sv && EQ && !eqEstado;
  const sg = (l, cur, a, cls) => `<div class="sg${cls ? ' ' + cls : ''}">${l.map(([v, t]) => `<button class="${cur === v ? 'on' : ''}" data-a="${a}" data-v="${v}" aria-pressed="${cur === v}">${t}</button>`).join('')}</div>`;
  m.innerHTML = `<div class="hoja aj" role="dialog" aria-label="Ajustes">
    <div class="ajh"><h3>Ajustes</h3><small>v${MOVIL_VERSION}</small><button class="ib x" data-a="cmenu" aria-label="Cerrar">${ic('cerrar')}</button></div>
    <div class="ajs">
      <div class="ajt">Perfil</div>${sg(PERFILES.map(p => [p, p]), E.perfil, 'perfil', 'sg6')}
      <div class="ajt">Carga</div>${sg([['auto', 'Auto'], ['completa', 'Completa'], ['rapida', 'Rápida']], PA.modo, 'modo')}
      <div class="ajf"><span title="Rápida: solo Sin asignar, cierres y cambios de estado. Auto: rápida fuera de tu jornada (L–V).">Jornada</span><span class="ajr"><input type="time" data-j="0" value="${esc(PA.jornada[0])}" aria-label="Jornada desde"><i>–</i><input type="time" data-j="1" value="${esc(PA.jornada[1])}" aria-label="Jornada hasta"></span></div>
      <div class="ajt">Deslizar en Actividad</div><div class="ajd">${['izq', 'der'].map(l => `<label><span>${l === 'izq' ? '←' : '→'}</span><select data-d="${l}" aria-label="${l === 'izq' ? 'Deslizar a la izquierda' : 'Deslizar a la derecha'}">${DESLIZA.map(([v, n]) => `<option value="${v}"${PA.desliza[l] === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`).join('')}</div>
      <details${sv ? '' : ' open'}><summary><span class="ajt">Servidor</span><span class="ajst${ok ? ' ok' : sv ? ' av' : ''}">${ok ? '● Conectado' : sv ? '● Revisar' : '○ Sin conectar'} ›</span></summary>
        <div class="ajn">La misma dirección y clave que en Despacho › ⚙ › Servidor (técnicos y DSP de la PWA).</div>
        <label class="lb">Dirección<input id="srvU" type="url" inputmode="url" value="${esc((sv || {}).u || '')}" placeholder="https://…" autocomplete="off" spellcheck="false"></label>
        <label class="lb">Clave<input id="srvC" type="password" value="" placeholder="${sv ? 'Guardada · escribe solo para cambiarla' : ''}" autocomplete="off"></label>
        <button class="fila prim" data-a="srvguardar">Guardar y comprobar</button>${sv ? '<button class="fila" data-a="srvquitar">Quitar el servidor</button>' : ''}<div class="ajn">${esc(eqResumen())}</div></details>
    </div>
    <div class="ajl"><button data-a="completa">${ic('recargar', 20)}Cargar todo</button><button data-a="salir">${ic('volver', 20)}Volver a ATGO</button><button class="mal" data-a="borrar">${ic('borrar', 20)}Borrar datos</button></div>
    <div class="ajv">${esc(almResumen())}</div></div>`;
  m.hidden = false;
}
// Buscar: número, sede, cliente, pueblo, referencia o técnico (siglas o nombre) entre lo cargado
function abrirBuscar() {
  const m = $('me');
  m.innerHTML = `<div class="hoja bq" role="dialog" aria-label="Buscar"><div class="bqh"><input id="bq" type="search" enterkeyhint="search" placeholder="Nº, sede, cliente, pueblo o técnico" value="${esc(busq)}" autocomplete="off" spellcheck="false" aria-label="Buscar"><button class="ib x" data-a="cmenu" aria-label="Cerrar">${ic('cerrar')}</button></div><div id="bqr" class="lista">${buscarHtml(busq)}</div></div>`;
  m.hidden = false; const i = $('bq'); i.focus(); i.select();
}
function buscarHtml(q) {
  const ts = norm(q).split(/\s+/).filter(Boolean); if (!ts.length || norm(q).length < 2) return '<div class="ajn">Escribe al menos 2 letras o números.</div>';
  const nom = {}; filas().forEach(r => { const o = cleanInitials(r.operario); if (r.desOperario) nom[o] = r.desOperario; });
  const ops = [...new Set([...TECNICOS(), ...Object.keys(nom)])].filter(op => ts.every(t => norm(op + ' ' + nombreTec(nom[op] || '')).includes(t))).slice(0, 6);
  const vistos = new Set(), l = [...todas(), ...((E.cierres && E.cierres.items) || [])].filter(r => !vistos.has(r.key) && vistos.add(r.key) && ts.every(t => norm([r.num, String(r.num).slice(-6), r.descSede, r.descCliente, r.poblacion, r.provincia, r.domicilio, r.referencia, r.operario, r.desOperario, r.estado].join(' ')).includes(t)));
  const tec = ops.map(op => { const n = filas().filter(r => cleanInitials(r.operario) === op && !esCierre(r.estado)).length; return `<button class="atn" data-a="vertec" data-v="${esc(op)}"><b>${esc(op)} <small>${esc(nombreTec(nom[op] || ''))}</small></b><span>${esc(zonaDe(op) || '')} · ${plural(n, 'abierta')} · ver en Incidencias</span></button>`; }).join('');
  return (tec ? '<div class="sub">Técnicos</div>' + tec : '') + (l.length ? `<div class="sub">Incidencias · ${l.length > 40 ? '40 de ' + l.length : l.length}</div>` + l.slice(0, 40).map(r => tarjeta(r)).join('') : '') || '<div class="ajn">Nada con eso entre lo cargado.</div>';
}
function salir() { marcarVisto(); clearInterval(reloj); window.removeEventListener('popstate', atras, true); document.removeEventListener('visibilitychange', alVolver); host.remove(); document.documentElement.style.overflow = ''; delete window.__despachoMovil; }
function acciones(b) {
  const a = b.dataset.a, v = b.dataset.v;
  if (a === 'tab') {
    marcarVisto(); if (v === 'sin') sinPrev = PA.vistoSin ? new Set(PA.vistoSin) : null;
    tab = v; marcarVisto(); $('v').scrollTop = 0; $('v').innerHTML = ''; pintar(); if (v === 'act' && !cierresAlDia()) cargarCierres(); if (v === 'alm' && !almFresco() && !cargando) cargarAlmacen();
  }
  else if (a === 'asignar') abrirAsignar(b.dataset.k);
  else if (a === 'masz') abrirAsignar(b.dataset.k, true);
  else if (a === 'eligetec') confirmarAsignar(b.dataset.k, v);
  else if (a === 'estcom') abrirEstado(b.dataset.k, v === 'seguir');
  else if (a === 'estsel') { const x = (estadosM || []).find(e => String(e.estado) === v); estSel = estSel && x && estSel.estado === x.estado ? null : x || null; estTxt = ($('ecom') || {}).value || ''; raiz.querySelectorAll('#me [data-a="estsel"]').forEach(c => c.setAttribute('aria-pressed', String(!!estSel && String(estSel.estado) === c.dataset.v))); }
  else if (a === 'frase') { const ta = $('ecom'); if (ta) { ta.value = (ta.value.trim() ? ta.value.trim() + ' ' : '') + b.dataset.t; estTxt = ta.value; ta.focus(); } }
  else if (a === 'estrev') revisarEstado();
  else if (a === 'estenv') enviarEstado();
  else if (a === 'almv') { almV = v; pintar(); }
  else if (a === 'almtec') { almV = 't'; almSel = v; $('v').scrollTop = 0; pintar(); }
  else if (a === 'confasig') b.dataset.k === 'sel' ? hacerVarias(v) : hacerAsignar(b.dataset.k, v);
  else if (a === 'selsin') { selSin = selSin ? null : new Set(); pintar(); }
  else if (a === 'marca') { const k = b.dataset.k; if (selSin && k) { selSin.has(k) ? selSin.delete(k) : selSin.add(k); pintar(); } }
  else if (a === 'marcatodas') { const mis = new Set(zonasDe(E.perfil).map(z => z.nombre)); pendientes().filter(r => !verMi || mis.has(zonaPool(r))).forEach(r => { v ? selSin.add(r.key) : selSin.delete(r.key); }); pintar(); }
  else if (a === 'asigsel') abrirAsignar('sel');
  else if (a === 'modo') { PA.modo = v; guardarPA(); abrirMenu(); }
  else if (a === 'srvguardar') {
    const u = ($('srvU').value || '').trim(), c = ($('srvC').value || '').trim() || (srvCfg() || {}).c || '';
    if (!/^https:\/\/[^\s/]+/i.test(u) || !c) { alert('Pon la dirección (https://…) y la clave del servidor.'); return; }
    try { localStorage.setItem(CLAVE_SRV, JSON.stringify({ u, c })); } catch (e) { alert('No se ha podido guardar en este móvil.'); return; }
    cargarEquipos(true).then(cambia => { abrirMenu(); if (cambia) { pintar(); cargar(); } });
  }
  else if (a === 'srvquitar') { if (confirm('¿Quitar el servidor? Se vuelve a los técnicos del código.')) { try { localStorage.removeItem(CLAVE_SRV); localStorage.removeItem(CLAVE_EQ); } catch (e) { /* nada */ } aplicarEquipos(null); eqEstado = ''; abrirMenu(); pintar(); cargar(); } }
  else if (a === 'completa') { $('me').hidden = true; cargar(true); }
  else if (a === 'tabf') { tab = 'inc'; filtroInc = v; estadoInc = ''; zonaInc = ''; $('v').innerHTML = ''; $('v').scrollTop = 0; pintar(); }
  else if (a === 'cargar') { cargar(); if (tab === 'act') cargarCierres(); }
  else if (a === 'leertodo') { eventosAct().filter(x => (PA.tec ? cleanInitials(x.r.operario) === PA.tec : !PA.silencio[cleanInitials(x.r.operario)]) && (!PA.tipo || (PA.tipo === 'c') === x.cierre)).forEach(x => { PA.leidas[evKey(x)] = 1; }); limpiaLeidas(); guardarPA(); pintar(); }
  else if (a === 'vertodo') { PA.franja = PA.franjas.length; PA.tipo = ''; PA.tec = ''; guardarPA(); pintar(); }
  else if (a === 'tipoact') { PA.tipo = v; guardarPA(); pintar(); }
  else if (a === 'tecact') { PA.tec = PA.tec === v ? '' : v; pintar(); }
  else if (a === 'campana') { if (PA.silencio[v]) delete PA.silencio[v]; else PA.silencio[v] = true; guardarPA(); pintar(); }
  else if (a === 'franjas') abrirFranjas();
  else if (a === 'guardafr') {
    const f = PA.franjas.map((x, i) => [raiz.querySelector('[data-f="' + i + '-0"]').value, raiz.querySelector('[data-f="' + i + '-1"]').value]);
    if (f.some(([d, h]) => !/^\d{2}:\d{2}$/.test(d) || !/^\d{2}:\d{2}$/.test(h) || horaMin(h) <= horaMin(d))) { alert('Revisa las horas: la de fin debe ser posterior a la de inicio.'); return; }
    PA.franjas = f; guardarPA(); $('me').hidden = true; pintar();
  }
  else if (a === 'menu') abrirMenu();
  else if (a === 'buscar') abrirBuscar();
  else if (a === 'vertec') { $('me').hidden = true; tab = 'inc'; filtroInc = ''; estadoInc = ''; zonaInc = ''; abiertosInc = { [v]: true }; $('v').innerHTML = ''; pintar(); const t = raiz.querySelector(`.tg[data-v="${CSS.escape(v)}"]`); if (t) t.scrollIntoView({ block: 'start' }); }
  else if (a === 'verdia') { diaHoy = v; $('v').scrollTop = 0; pintar(); }
  else if (a === 'tecm') { abiertosM[v] = !abiertosM[v]; pintar(); }
  else if (a === 'noop') { /* resumen */ }
  else if (a === 'cmenu') { if (!asignando) $('me').hidden = true; }
  else if (a === 'ficha') { if (b.closest('.bq')) $('me').hidden = true; abrirFicha(b.dataset.k); }
  else if (a === 'cerrarf') history.back();
  else if (a === 'tec') { abiertos[v] = !abiertos[v]; pintar(); }
  else if (a === 'mi') { verMi = !!v; pintar(); }
  else if (a === 'fil') { filtroInc = v; pintar(); $('v').scrollTop = 0; }
  else if (a === 'tecinc') { abiertosInc[v] = !abiertosInc[v]; pintar(); }
  else if (a === 'plg') { if (v) abiertosInc = {}; else filas().forEach(r => { abiertosInc[r.operario] = true; }); pintar(); $('v').scrollTop = 0; }
  else if (a === 'perfil') { $('me').hidden = true; if (v !== E.perfil) { selSin = null; E = { ...E, perfil: v, tecs: {}, pool: {}, der: {}, salidas: {}, fuera: {}, at: 0, cierres: null, atTecs: 0, rapida: false }; zonaInc = ''; guardar(); cargar(); } }
  else if (a === 'salir') salir();
  else if (a === 'atgo') { const r = ticket(b.dataset.k); cerrarFicha(); host.style.display = 'none'; if (r) location.hash = '#/mistickets/' + r.key; }   // en la app: el botón «Despacho» vuelve aquí
  else if (a === 'borrar') { if (confirm('¿Borrar los datos guardados en este móvil?')) { try { [CLAVE, CLAVE_ALM, CLAVE_EQ, CLAVE_SRV].forEach(k => localStorage.removeItem(k)); } catch (e) { /* nada que borrar */ } salir(); } }
}
raiz.addEventListener('click', e => { if (trasDeslizar) { e.preventDefault(); return; } const b = e.target.closest('[data-a]'); if (b) { if (b.tagName === 'A') return; e.preventDefault(); acciones(b); } else if (e.target === $('me') && !asignando) $('me').hidden = true; });
raiz.addEventListener('input', e => { if (e.target.id === 'bq') { busq = e.target.value; $('bqr').innerHTML = buscarHtml(busq); } else if (e.target.id === 'almq') { almQ = e.target.value; $('almr').innerHTML = almBuscarHtml(almQ); } else if (e.target.id === 'ecom') estTxt = e.target.value; });
raiz.addEventListener('change', e => { const c = e.target.dataset.c; if (c === 'estado') { estadoInc = e.target.value; pintar(); } else if (c === 'zona') { zonaInc = e.target.value; pintar(); } else if (c === 'franja') { PA.franja = +e.target.value; guardarPA(); pintar(); } else if (c === 'dia') { PA.dia = +e.target.value; guardarPA(); pintar(); if (!cierresAlDia()) cargarCierres(); } });
raiz.addEventListener('change', e => {
  const j = e.target.dataset.j; if (j == null) return;
  const x = e.target.value; if (!/^\d{2}:\d{2}$/.test(x)) return;
  const n = PA.jornada.slice(); n[+j] = x;
  if (horaMin(n[1]) <= horaMin(n[0])) { alert('La hora de fin de jornada debe ser posterior a la de inicio.'); e.target.value = PA.jornada[+j]; return; }
  PA.jornada = n; guardarPA();
});
raiz.addEventListener('change', e => { const l = e.target.dataset.d; if (!l) return; PA.desliza = { ...PA.desliza, [l]: e.target.value }; guardarPA(); if (tab === 'act') pintar(); });
// Deslizar una línea de Actividad: más de 80 px en horizontal hace la acción elegida en el menú; menos, vuelve a su sitio
let tira = null, trasDeslizar = false;
raiz.addEventListener('pointerdown', e => { const b = e.target.closest('.ev[data-ev]'); tira = b && e.isPrimary ? { b, x: e.clientX, y: e.clientY, dx: 0, h: false } : null; });
raiz.addEventListener('pointermove', e => {
  if (!tira) return; const dx = e.clientX - tira.x, dy = e.clientY - tira.y;
  if (!tira.h) { if (Math.abs(dy) > 12) { tira = null; return; } if (Math.abs(dx) < 12) return; tira.h = true; try { tira.b.setPointerCapture(e.pointerId); } catch (x) { /* sin captura */ } }
  tira.dx = (dx < 0 && !PA.desliza.izq) || (dx > 0 && !PA.desliza.der) ? dx / 4 : dx; tira.b.style.transition = 'none'; tira.b.style.transform = `translateX(${tira.dx}px)`;
  tira.b.parentNode.dataset.lado = tira.dx < 0 ? 'izq' : 'der'; tira.b.parentNode.classList.toggle('listo', Math.abs(dx) > 80);
});
const sueltaTira = ok => { if (!tira) return; const { b, dx, h } = tira; tira = null; if (!h) return; trasDeslizar = true; setTimeout(() => { trasDeslizar = false; }, 350);
  b.style.transition = ''; b.style.transform = ''; b.parentNode.classList.remove('listo');
  if (ok && Math.abs(dx) > 80) { if (navigator.vibrate) navigator.vibrate(15); deslizar(b, dx < 0 ? 'izq' : 'der'); } };
raiz.addEventListener('pointerup', () => sueltaTira(true));
raiz.addEventListener('pointercancel', () => sueltaTira(false));
function atras(e) { if (!$('fi').hidden) { e.stopImmediatePropagation(); cerrarFicha(); } }
window.addEventListener('popstate', atras, true);
function alVolver() { if (document.hidden) marcarVisto(); else if (Date.now() - E.at > AL_VOLVER_MS) cargar(); }
document.addEventListener('visibilitychange', alVolver);
const reloj = setInterval(() => { if (!document.hidden && Date.now() - E.at > REFRESCO_MS) cargar(); }, 30000);

recuperar();
document.documentElement.style.overflow = 'hidden';
(document.body || document.documentElement).appendChild(host);
window.__despachoMovil = { mostrar() { host.style.display = ''; }, salir };
pintar();
if (Date.now() - E.at > AL_VOLVER_MS) cargar();
else { cargarAlmacen(); cargarEquipos().then(c => { if (c) { pintar(); cargar(); } }); }   // con datos recientes, el almacén y los técnicos se miran igual
})();
