// ===== Herramientas: cerradas, material, caducidad (SLA), copia en OneDrive, ruta en Maps,
// sugerencia de técnico, correo e informe semanal.
// Usa utilidades de app.js y dia.js (rows, eventos, hilos, notas, norm, esc…) solo en tiempo de llamada.

const CERR_KEY = 'dispatcher_cerradas_v1', JORN_KEY = 'dispatcher_jornadas_v1', SLA_KEY = 'dispatcher_sla_avisos_v1';
const CERRADAS_DIAS = 15;
const MATERIAL = 'PTE. MOVER MATERIAL';
const SLA_AVISO_HORAS = 4;          // aviso de Windows cuando a un ticket le quedan menos horas
const SLA_PRONTO_HORAS = 48;        // aparece en "Caducidades" de Mi día

let cerradas = lsGet(CERR_KEY, {});
let jornadas = lsGet(JORN_KEY, {});
let slaAvisados = lsGet(SLA_KEY, {});

// ===== 1. Historial de cerradas (15 días) =====
// Hora real del cierre: el primer mensaje del hilo desde el que el ticket sigue en un estado de cierre.
// Sin hilo, la hora a la que Despacho vio que había salido (si estuvo cerrado varias horas, p. ej. en la tablet, no vale).
function cierreTs(k) {
  const h = typeof hilos !== 'undefined' && hilos[k]; if (!h || !h.items || !h.items.length) return null;
  const l = h.items.filter(i => i.ts).sort((a, b) => a.ts - b.ts);
  let ts = null;
  for (let i = l.length - 1; i >= 0 && esCierre(l[i].e); i--) ts = l[i].ts;
  return ts;
}
// Al llegar los hilos: corrige la hora de las cerradas que aún tienen la de detección
function horaCierreHilos(keys) {
  let n = 0;
  keys.forEach(k => { const c = cerradas[k]; if (!c || c.tsReal) return; const t = cierreTs(k); if (t) { c.ts = t; c.tsReal = true; n++; } });
  if (n) lsSet(CERR_KEY, cerradas);
  return n;
}
function cerradasSinHora() { return Object.values(cerradas).filter(c => !c.tsReal && Date.now() - c.ts < 3 * 86400000).map(c => c.key); }
function registrarCerrada(e, estado) {
  const k = e.key; if (!k || cerradas[k]) return;
  const r = rows.find(x => tkey(x) === k) || {};
  cerradas[k] = {
    key: k, num: e.num || r.num, op: cleanInitials(e.op || r.operario || ''), sede: e.sede || r.descSede || '', cli: e.cli || r.descCliente || '',
    dir: r.domicilio || '', estado, ts: cierreTs(k) || e.ts || Date.now(), tsReal: !!cierreTs(k), fVisita: e.f || r.fVisita || '', motivo: motivoTexto(k), url: r.url || ATGO_URL + k,
    elemento: r.elemento || '', ref: r.referencia || '', reg: (registro(r) || { getTime: () => 0 }).getTime() || 0   // para reincidencias por equipo
  };
  // Para los informes de COORD: proyecto y caducidad que tenía al cerrarse
  try { const b = { key: k, num: cerradas[k].num, operario: cerradas[k].op, estado }, p = proyDe(b), c = caducidad(b); if (p) cerradas[k].proy = p; if (c) cerradas[k].cad = c.ts; } catch (err) { diagLog('Datos de cerrada: ' + err.message); }
}
function podarCerradas() {
  Object.keys(cerradas).forEach(k => { if (Date.now() - cerradas[k].ts > CERRADAS_DIAS * 86400000) delete cerradas[k]; });
  lsSet(CERR_KEY, cerradas);
}
function cerradasDe(op) { return Object.values(cerradas).filter(c => c.op === cleanInitials(op)).sort((a, b) => b.ts - a.ts); }
// Llamado tras cada carga (dia.js trackChanges) y al recibir el estado final de un ticket que salió
function registrarCambiosExtra(nuevos) {
  nuevos.forEach(e => {
    if (e.tipo === 'estado' && esCierre(e.a)) registrarCerrada(e, e.a);
    if (e.tipo === 'salio' && e.final && esCierre(e.final)) registrarCerrada(e, e.final);
  });
  podarCerradas();
}
function cerradasHtml(op) {
  const list = cerradasDe(op);
  if (!list.length) return '';
  return `<details class="cerr"><summary>Cerradas · últimos ${CERRADAS_DIAS} días (${list.length})</summary>
    ${list.map(c => `<div class="vh" data-key="${esc(c.key)}">
      <span class="vh-i st-d">✓</span><span class="vh-h${c.tsReal ? '' : ' aprox'}"${c.tsReal ? '' : ' title="Hora en que Despacho vio que se había cerrado (aún sin la del hilo)"'}>${esc(cuando(c.ts))}</span>
      <span class="vh-n"><span class="num mono">Nº ${esc(c.num)}</span></span>
      <span class="vh-s">${esc(c.sede || '—')}${c.motivo ? ` · <span class="vh-m">${esc(c.motivo.slice(0, 80))}</span>` : ''}</span>
      <span class="vh-st st-d">${esc(c.estado)}</span></div>`).join('')}
  </details>`;
}

// ===== 2. Material: PTE. MOVER MATERIAL y vuelta a PRESENCIAL =====
function esMaterial(e) { return norm(e) === norm(MATERIAL); }
function material() {
  const ahora = Date.now();
  const enMaterial = rows.filter(r => esMaterial(r.estado)).map(r => {
    const ev = eventos.find(e => e.key === tkey(r) && (e.tipo === 'estado' || e.tipo === 'nuevo') && esMaterial(e.a));
    return { r, ts: ev ? ev.ts : null };
  }).sort((a, b) => (a.ts || 0) - (b.ts || 0));
  // Pasaron de PTE. MOVER MATERIAL a PRESENCIAL en los últimos 7 días y siguen en PRESENCIAL
  const vistos = new Set();
  const listos = eventos.filter(e => e.tipo === 'estado' && esMaterial(e.de) && norm(e.a) === norm('PRESENCIAL') && ahora - e.ts < 7 * 86400000)
    .filter(e => { if (vistos.has(e.key)) return false; vistos.add(e.key); const r = rows.find(x => tkey(x) === e.key); return r && esPresencial(r); })
    .map(e => ({ r: rows.find(x => tkey(x) === e.key), ts: e.ts }));
  return { enMaterial, listos };
}
function esAvisoMaterial(e) {
  return ((e.tipo === 'estado' || e.tipo === 'nuevo') && esMaterial(e.a)) || (e.tipo === 'estado' && esMaterial(e.de) && norm(e.a) === norm('PRESENCIAL'));
}

// ===== 3. Caducidad (SLA): se lee del hilo; manda el comentario más reciente =====
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const CAD_RE = /caduc|vencimiento|\bvence\b|fecha\s+l[ií]mite|\bsla\b/i;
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
// Se recuerda el resultado hasta que cambie el hilo: Sin asignar ordena por caducidad en cada repintado
let cadCache = {};
function caducidadHilo(key) {
  const h = hilos[key]; if (!h) return null;
  const c = cadCache[key]; if (c && c.h === h) return c.v;
  const v = caducidadHiloCalc(h);
  cadCache[key] = { h, v }; return v;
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
function caducidad(r) {
  const k = tkey(r), n = notas[k];
  if (n && n.cad) { const d = new Date(n.cad); if (!isNaN(d)) return { ts: d.getTime(), conHora: true, src: 'manual' }; }
  const h = caducidadHilo(k); if (h) return h;
  if (r.fCaducidad) { const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:\D+(\d{1,2}):(\d{2}))?/.exec(r.fCaducidad); if (m) return { ts: new Date(+m[3], +m[2] - 1, +m[1], m[4] ? +m[4] : 23, m[5] ? +m[5] : 59).getTime(), conHora: !!m[4], src: 'excel' }; }
  return null;
}
function cadTexto(c) {
  const d = new Date(c.ts), hoy = isoHoy(), dia = isoHoy(d);
  const hora = c.conHora ? ' ' + hhmm(c.ts) : '';
  if (dia === hoy) return 'hoy' + hora;
  if (dia === isoHoy(new Date(Date.now() + 86400000))) return 'mañana' + hora;
  return DIAS[d.getDay()].slice(0, 3) + ' ' + d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }) + hora;
}
function cadNivel(c) {
  const h = (c.ts - Date.now()) / 3600000;
  return h < 0 ? 'venc' : h < 24 ? 'urg' : h < 72 ? 'pronto' : 'ok';
}
function cadBadge(r) {
  if (esCierre(r.estado)) return '';
  const c = caducidad(r); if (!c) return '';
  const nv = cadNivel(c);
  const txt = nv === 'venc' ? 'caducada ' + cadTexto(c) : 'caduca ' + cadTexto(c);
  return `<span class="cad ${nv}" title="Caducidad (${c.src === 'manual' ? 'puesta a mano' : c.src === 'excel' ? 'del Excel' : 'del hilo'})">${ico('reloj')} ${esc(txt)}</span>`;
}
// Caducidades de Mi día y avisos de Windows: solo los estados en los que cuenta la caducidad
// (FUERA DE MANTENIMIENTO, PUESTO OPERATIVO, EN FABRICANTE o ESCALADO TIER1 no se muestran)
const ESTADOS_CADUCIDAD = ['PRESENCIAL', 'PTE. MOVER MATERIAL', 'MATERIAL PTE. FABRICANTE'];
const cuentaCaducidad = r => ESTADOS_CADUCIDAD.some(e => norm(e) === norm(r.estado));
function caducidadesProximas() {
  const lim = Date.now() + SLA_PRONTO_HORAS * 3600000;
  return rows.filter(cuentaCaducidad).map(r => ({ r, c: caducidad(r) })).filter(x => x.c && x.c.ts < lim).sort((a, b) => a.c.ts - b.c.ts);
}
function revisarSLA() {
  if (!avisos.sla) return;
  const lim = Date.now() + SLA_AVISO_HORAS * 3600000, list = [];
  rows.forEach(r => {
    if (!cuentaCaducidad(r)) return;
    const c = caducidad(r); if (!c || c.ts > lim) return;
    const k = tkey(r); if (slaAvisados[k] === c.ts) return;
    slaAvisados[k] = c.ts;
    list.push({ tipo: 'sla', num: r.num, op: r.operario, a: (cadNivel(c) === 'venc' ? 'Caducada ' : 'Caduca ') + cadTexto(c) });
  });
  Object.keys(slaAvisados).forEach(k => { if (!rows.some(r => tkey(r) === k)) delete slaAvisados[k]; });
  lsSet(SLA_KEY, slaAvisados);
  if (list.length) notificarLista(list);
}
function caducidadFichaHtml(key, r) {
  if (!r) return '';
  const c = caducidad(r), n = notas[key] || {};
  const val = n.cad || (c ? isoLocal(c.ts) : '');
  return `<div class="dw-sec">
    <div class="dw-h">Caducidad (SLA) ${c ? `<small>${c.src === 'manual' ? 'puesta a mano' : c.src === 'excel' ? 'del Excel' : 'según comentario de ' + esc(nombreCorto(c.autor || '', '')) + ' · ' + esc(cuando(c.msgTs))}</small>` : ''}</div>
    <div class="dw-cad">${c ? `<span class="cad big ${cadNivel(c)}">${ico('reloj')} ${esc((cadNivel(c) === 'venc' ? 'Caducada ' : 'Caduca ') + cadTexto(c))}</span>` : '<span class="dw-empty">No aparece en el hilo.</span>'}
      <input type="datetime-local" value="${esc(val)}" onchange="guardarNota(fichaKey,{cad:this.value});renderFicha();refreshVisible()" title="Corregir la caducidad a mano">
      ${n.cad ? '<button class="chip sm" onclick="guardarNota(fichaKey,{cad:\'\'});renderFicha();refreshVisible()">Usar la del hilo</button>' : ''}</div>
    ${c && c.ts >= Date.now() && visitaTrasCaducar(r) ? `<div class="dw-cadtx ctl-alta">${ico('alerta')} La visita (${esc(r.fVisita)}) es después de caducar.</div>` : ''}
    ${c && c.src === 'hilo' ? `<div class="dw-cadtx">«${esc(c.texto.slice(0, 200))}»</div>` : ''}
  </div>`;
}
function isoLocal(ts) { const d = new Date(ts); return isoHoy(d) + 'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

// ===== 5. Ruta en Google Maps =====
const GLS_ZONA = { 'SEVILLA/HUELVA': 'GLS Sevilla', 'CÓRDOBA/JAÉN': 'GLS Córdoba', 'GRANADA': 'GLS Granada', 'ALMERÍA': 'GLS Almería', 'MÁLAGA': 'GLS Málaga', 'CÁDIZ': 'GLS Cádiz', 'CEUTA': 'GLS Ceuta', 'MELILLA': 'GLS Melilla', 'EXTREMADURA': 'GLS Badajoz' };
function glsDe(op) { return ((tecCfg.gls || {})[op] || '').trim() || GLS_ZONA[zonaDe(op)] || ''; }
function direccionMaps(r) { return [r.domicilio, r.provincia && r.provincia !== 'NULL' && !norm(r.domicilio).includes(norm(r.provincia)) ? r.provincia : ''].filter(Boolean).join(', ') || r.descSede || ''; }
// Orden: citas con hora en su hora; recogida GLS a las 9:00 (franja 9-10); sin hora, a mediodía.
function paradasRuta(op, f) {
  const vis = rows.filter(r => esPresencial(r) && r.fVisita === f && r.operario === op);
  const items = vis.map(r => ({ r, t: r.desdeHora ? horaMin(r.desdeHora) : 12 * 60 + 30, conHora: !!r.desdeHora }));
  const gls = glsDe(op);
  if (gls && tecCfg.rutaGls !== false && items.length) items.push({ gls: true, t: 9 * 60, label: gls });
  return items.sort((a, b) => a.t - b.t || (a.gls ? -1 : b.gls ? 1 : 0));
}
function urlRuta(op, f) {
  const p = paradasRuta(op, f); if (!p.some(x => !x.gls)) return '';
  // Origen vacío: Google Maps sale de la ubicación actual de quien lo abre (el técnico)
  return 'https://www.google.com/maps/dir//' + p.map(x => encodeURIComponent(x.gls ? x.label : direccionMaps(x.r))).join('/');
}
function abrirRuta(op, f) {
  const u = urlRuta(op, f || todayStr());
  if (!u) { toast('Sin visitas con dirección para ese día'); return; }
  if (paradasRuta(op, f || todayStr()).length > 10) toast('Más de 10 paradas: Google Maps puede no mostrarlas todas');
  window.open(u, 'maps-' + op);
}

// ===== 6. Sugerencia de técnico =====
// Provincia (o población principal) → zona. Se busca como palabra completa: "soria" no casa con "asesoría".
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
// Zona que nombra un texto (provincia, población o nombre de comodín), o null
function zonaDeTexto(t) { const p = norm(t || ''); if (!p || p === 'null') return null; for (const [re, z] of PROV_RE) if (re.test(p)) return z; return null; }
function zonaTicket(r) {
  const l = lugarHilo(r); if (l) return l.zona;
  if (!sedeGenerica(r)) for (const txt of [r.provincia, r.poblacion, r.domicilio]) {
    const p = norm(txt || ''); if (!p || p === 'null') continue;
    for (const [re, z] of PROV_RE) if (re.test(p)) return z;
  }
  const z = zonaDe(r.operario);
  return z === 'DISPATCHER' || z === 'SIN ZONA' ? null : z;
}
function poblacionDe(r) { const l = typeof lugarHilo === 'function' ? lugarHilo(r) : null; return l ? l.pob : norm(r.poblacion || String(r.domicilio || '').split(',').pop()); }
// ===== Sede genérica: la sede del ticket es la del cliente (su oficina central), no la tienda =====
// Pasa con Carrefour (San Sebastián de los Reyes), AMAYA (Isla de la Cartuja)… El sitio real se lee en el hilo:
// el código de centro («Cod. centro: 0126», «Código centro/plataforma/sede: 006F») si otra incidencia tiene esa sede,
// o el primer pueblo conocido que se nombra (de las incidencias cargadas o de PUEBLOS), del mensaje más antiguo al más nuevo.
function sedeGenerica(r) { const s = norm(r && r.descSede || ''); return !!s && s === norm(r.descCliente || ''); }
// Municipios de más de ~10 000 habitantes de las provincias de DSP1 (las incidencias cargadas añaden el resto).
// Sin los que también son palabras o apellidos corrientes (Pilas, Paradas, Pizarra, Cabra, Vera, Rota…)
const PUEBLOS = {
  sevilla: 'Sevilla,Dos Hermanas,Alcalá de Guadaíra,Utrera,Mairena del Aljarafe,Écija,La Rinconada,Los Palacios y Villafranca,Coria del Río,Carmona,Morón de la Frontera,Lebrija,Camas,Tomares,San Juan de Aznalfarache,Bormujos,La Algaba,Arahal,Marchena,Lora del Río,Osuna,Estepa,Brenes,Gines,Espartinas,Sanlúcar la Mayor,Castilleja de la Cuesta,Las Cabezas de San Juan,El Viso del Alcor,Mairena del Alcor,Cantillana,Gelves,Valencina de la Concepción,Bollullos de la Mitación,Fuentes de Andalucía,La Puebla de Cazalla,Salteras,Palomares del Río,Umbrete,Villanueva del Ariscal,Aznalcázar,Benacazón,Guillena,La Puebla del Río,Constantina,Cazalla de la Sierra',
  huelva: 'Huelva,Lepe,Almonte,Moguer,Ayamonte,Isla Cristina,Cartaya,Palos de la Frontera,Aljaraque,Punta Umbría,Bollullos Par del Condado,La Palma del Condado,Valverde del Camino,Gibraleón,San Juan del Puerto,Rociana del Condado,Mazagón,Matalascañas,Aracena,Minas de Riotinto,Nerva',
  cordoba: 'Córdoba,Lucena,Puente Genil,Montilla,Priego de Córdoba,Palma del Río,Baena,Pozoblanco,Aguilar de la Frontera,Peñarroya-Pueblonuevo,Fernán Núñez,Rute,La Carlota,Montoro,Villanueva de Córdoba,Hinojosa del Duque,Castro del Río,Bujalance,Posadas,Fuente Palmera,Villafranca de Córdoba',
  jaen: 'Jaén,Linares,Andújar,Úbeda,Martos,Alcalá la Real,Bailén,La Carolina,Baeza,Torredonjimeno,Mancha Real,Villacarrillo,Jódar,Alcaudete,Torredelcampo,Cazorla,Villanueva del Arzobispo,Huelma',
  granada: 'Granada,Motril,Almuñécar,Armilla,Maracena,Loja,Baza,Las Gabias,Guadix,Atarfe,Santa Fe,La Zubia,Huétor Vega,Ogíjares,Cúllar Vega,Churriana de la Vega,Pinos Puente,Salobreña,Íllora,Albolote,Peligros,Alhendín,Huétor Tájar,Montefrío,Iznalloz,Órgiva,Pulianas,Cenes de la Vega,Vegas del Genil,Fuente Vaqueros',
  almeria: 'Almería,Roquetas de Mar,El Ejido,Níjar,Vícar,Adra,Huércal-Overa,Huércal de Almería,Berja,Pulpí,Albox,Mojácar,Garrucha,Cuevas del Almanzora,Carboneras,La Mojonera,Viator,Olula del Río,Macael,Aguadulce',
  malaga: 'Málaga,Marbella,Mijas,Vélez-Málaga,Fuengirola,Torremolinos,Benalmádena,Estepona,Rincón de la Victoria,Antequera,Alhaurín de la Torre,Ronda,Cártama,Nerja,Alhaurín el Grande,Coín,Manilva,Torrox,Archidona,Álora,San Pedro Alcántara,Campillos,Casares,Torre del Mar,Arroyo de la Miel',
  cadiz: 'Cádiz,Jerez de la Frontera,Algeciras,San Fernando,El Puerto de Santa María,Chiclana de la Frontera,Sanlúcar de Barrameda,La Línea de la Concepción,Puerto Real,Arcos de la Frontera,Barbate,San Roque,Los Barrios,Conil de la Frontera,Tarifa,Medina-Sidonia,Ubrique,Chipiona,Villamartín,Vejer de la Frontera,Olvera,Jimena de la Frontera,Trebujena,Bornos,Puerto Serrano,Sotogrande,Palmones',
  ceuta: 'Ceuta', melilla: 'Melilla',
  badajoz: 'Badajoz,Mérida,Don Benito,Almendralejo,Villanueva de la Serena,Zafra,Montijo,Villafranca de los Barros,Olivenza,Jerez de los Caballeros,Azuaga,Llerena,Fregenal de la Sierra,Guareña,Los Santos de Maimona,Talavera la Real,Puebla de la Calzada,Calamonte,San Vicente de Alcántara,Castuera',
  caceres: 'Cáceres,Plasencia,Navalmoral de la Mata,Trujillo,Miajadas,Talayuela,Moraleja,Jaraíz de la Vera,Valencia de Alcántara,Arroyo de la Luz,Malpartida de Cáceres'
};
let pueblosIdx = null, pueblosN = -1, lugarCache = {};
function pueblosLista() {
  const vistos = typeof rows !== 'undefined' ? rows.length + (typeof poolRows !== 'undefined' ? poolRows.length : 0) : 0;
  if (pueblosIdx && pueblosN === vistos) return pueblosIdx;
  const m = new Map();
  Object.entries(PUEBLOS).forEach(([pr, l]) => l.split(',').forEach(p => m.set(norm(p), { pob: norm(p), prov: pr })));
  [...(typeof rows !== 'undefined' ? rows : []), ...(typeof poolRows !== 'undefined' ? poolRows : [])].forEach(x => {
    if (sedeGenerica(x) || !x.poblacion || !zonaDeTexto(x.provincia)) return;
    const p = norm(x.poblacion); if (p.length >= 4 && !m.has(p)) m.set(p, { pob: p, prov: norm(x.provincia) });
  });
  // Los nombres largos primero («Coria del Río» antes que «Coria»); provincias que también son capital, al final
  pueblosIdx = [...m.values()].sort((a, b) => b.pob.length - a.pob.length).map(x => ({ ...x, re: new RegExp('(^|[^a-z0-9])' + x.pob.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9]|$)') }));
  pueblosN = vistos; return pueblosIdx;
}
function lugarHilo(r) {
  if (!r || !sedeGenerica(r) || typeof hilos === 'undefined') return null;
  const k = tkey(r), h = hilos[k]; if (!h || !h.items || !h.items.length) return null;
  const c = lugarCache[k]; if (c && c.at === h.at) return c.l;
  const textos = h.items.slice().sort((a, b) => (a.ts || 0) - (b.ts || 0)).map(i => norm(i.t || '')).filter(t => t && !HILO_SISTEMA.some(re => re.test(t)));
  let l = null;
  const todas = [...(typeof rows !== 'undefined' ? rows : []), ...(typeof poolRows !== 'undefined' ? poolRows : [])];
  for (const t of textos) {
    const cod = /cod(?:igo|\.)?\s*(?:de\s*)?centro[^:]{0,25}:\s*([0-9a-z]{4})\b/.exec(t);
    const x = cod && todas.find(y => !sedeGenerica(y) && norm(y.descSede || '').startsWith(cod[1] + '-') && y.poblacion);
    if (x) { l = { pob: norm(x.poblacion), prov: norm(x.provincia || ''), por: 'código de centro ' + cod[1].toUpperCase() }; break; }
  }
  if (!l) for (const t of textos) {
    let mejor = null;
    for (const p of pueblosLista()) {
      const re = new RegExp(p.re.source, 'g'); let m;
      while ((m = re.exec(t))) {
        // «Avda. de Utrera s/n Los Palacios»: el nombre de la calle no es el pueblo
        if (/(avda|avenida|av|calle|c\/|ctra|carretera|camino|plaza|pza|paseo|pº|ronda|glorieta|urb|barrio)\.?\s*(de\s*(la\s*|los\s*|las\s*)?|del\s*)?$/.test(t.slice(Math.max(0, m.index - 16), m.index + 1))) continue;
        if (!mejor || m.index < mejor.i) mejor = { i: m.index, p };
        break;
      }
    }
    if (mejor) { l = { pob: mejor.p.pob, prov: mejor.p.prov, por: 'hilo' }; break; }
  }
  if (l) { l.zona = zonaDeTexto(l.prov) || zonaDeTexto(l.pob); if (!l.zona) l = null; }
  lugarCache[k] = { at: h.at, l };
  return l;
}// Mismo cálculo que Sin asignar (recomendar, panel.js): misma sede, menos visitas ese día, misma población o cerca otro día, apoyo al final
function sugerirTecnico(r, fecha) {
  const lista = recomendar(r, fecha);
  return lista && lista.length ? { zona: zonaPool(r), fecha, lista } : null;
}
let sugDia = 'man';
function sugerenciaHtml(r) {
  if (!r || !esPresencial(r)) return '';
  const fecha = sugDia === 'hoy' ? new Date() : nextWorkday();
  const s = sugerirTecnico(r, fecha);
  if (!s) return '';
  const pob = (r.poblacion || String(r.domicilio || '').split(',').pop() || '').trim();
  return `<div class="dw-sec">
    <div class="dw-h">Técnico sugerido <small>${esc(s.zona)} · ${esc(diaLargo(fecha))}</small>
      <span class="seg mini" style="float:right">${[['hoy', 'Hoy'], ['man', 'Próximo laborable']].map(([v, l]) => `<button class="segb${sugDia === v ? ' on' : ''}" onclick="sugDia='${v}';renderFicha()">${l}</button>`).join('')}</span></div>
    <ul class="sug">${s.lista.slice(0, 3).map((x, i) => `<li${i === 0 ? ' class="best"' : ''}><b>${esc(x.op)}</b><span>${x.carga ? plural(x.carga, 'visita') : 'libre'}${x.sede ? ' · ya tiene otra en esta sede' : ''}${x.juntos ? ` · ya va a ${esc(pob)}` : x.cerca && !x.sede ? ' · ' + esc(cercaTexto(x.cerca)) : ''}${x.apoyo ? ' · apoyo' : ''}${x.op === cleanInitials(r.operario) ? ' · asignado ahora' : ''}</span>${puedePlanificar() && x.op !== cleanInitials(r.operario) ? `<button class="btn sm" style="margin-left:auto" onclick="preAsignar('${jsq(x.op)}')">Asignar</button>` : ''}</li>`).join('')}</ul>
    <div class="dw-empty">${puedePlanificar() ? '«Asignar» rellena «Planificar en ATGO»; nada se guarda hasta que lo confirmes.' : 'Solo es una sugerencia: conecta ATGO para poder asignarla desde aquí.'}</div>
  </div>`;
}

// ===== 7. Correo (mailto) y plantillas =====
function rellenar(s, v) { return String(s || '').replace(/\{(\w+)\}/g, (m, k) => v[k] != null ? v[k] : m); }
function mailto(to, subject, body, cc) {
  const enc = s => encodeURIComponent(s || '').replace(/%40/g, '@').replace(/%2C/gi, ',').replace(/%3B/gi, ';');
  const q = [];
  if (cc) q.push('cc=' + enc(cc));
  q.push('subject=' + encodeURIComponent(subject || ''));
  if (body != null) q.push('body=' + encodeURIComponent(body));
  const a = document.createElement('a'); a.href = 'mailto:' + enc(to) + '?' + q.join('&'); a.click();
}

// ===== 8. Informe semanal =====
// Cada carga guarda la foto del día (por técnico) para poder sumar la semana.
function guardarJornada() {
  if (!rows.length) return;
  const ops = {};
  rutaHoy().forEach(x => {
    const op = cleanInitials(x.op); if (!TECNICOS.includes(op)) return;
    const o = ops[op] = ops[op] || { tot: 0, d: 0, t: 0, c: 0, p: 0 };
    o.tot++; o[x.st]++; if (x.late) o.late = (o.late || 0) + 1;
  });
  const vencR = rows.filter(r => { const c = !esCierre(r.estado) && caducidad(r); return c && c.ts < Date.now(); });
  const prev = jornadas[isoHoy()] || {};
  // Se suman los técnicos de cada perfil que se use ese día (cambiar de perfil no borra lo del otro).
  // vencOp: de qué técnico es cada caducidad vencida, para contar solo las del perfil en el informe.
  const vencOp = { ...(prev.vencOp || {}) }; vencR.forEach(r => { vencOp[tkey(r)] = cleanInitials(r.operario); });
  jornadas[isoHoy()] = { ops: { ...(prev.ops || {}), ...ops }, venc: [...new Set([...(prev.venc || []), ...vencR.map(tkey)])], vencOp, at: Date.now() };
  Object.keys(jornadas).forEach(k => { const d = parseIso(k); if (d && dias(d) > 63) delete jornadas[k]; });   // 9 semanas: histórico de indicadores
  lsSet(JORN_KEY, jornadas);
}
let infSemana = 'esta';
// Caducidad vencida de un técnico del perfil activo (las antiguas, sin técnico apuntado, cuentan siempre)
function deMiPerfil(j, key) { const op = j.vencOp && j.vencOp[key]; return !op || TECNICOS.includes(op); }
function rangoSemana(cual) {
  const d = new Date(); d.setHours(12, 0, 0, 0);
  const lunes = new Date(d); lunes.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  if (cual === 'pasada') { const ini = new Date(lunes); ini.setDate(lunes.getDate() - 7); const fin = new Date(ini); fin.setDate(ini.getDate() + 6); return [ini, fin]; }
  return [lunes, d];
}
function datosInforme() {
  const [ini, fin] = rangoSemana(infSemana);
  const a = isoHoy(ini), b = isoHoy(fin);
  const enRango = ts => { const k = isoHoy(new Date(ts)); return k >= a && k <= b; };
  const porOp = {}, diasCon = [];
  Object.entries(jornadas).filter(([k]) => k >= a && k <= b).forEach(([k, j]) => {
    diasCon.push(k);
    Object.entries(j.ops || {}).forEach(([op, o]) => { const t = porOp[op] = porOp[op] || { tot: 0, d: 0, t: 0 }; t.tot += o.tot; t.d += o.d; t.t += o.t; });
  });
  const cerr = Object.values(cerradas).filter(c => enRango(c.ts));
  cerr.forEach(c => { const t = porOp[c.op] = porOp[c.op] || { tot: 0, d: 0, t: 0 }; t.cerr = (t.cerr || 0) + 1; });
  const ev = eventos.filter(e => enRango(e.ts));
  const venc = new Set(); Object.entries(jornadas).filter(([k]) => k >= a && k <= b).forEach(([, j]) => (j.venc || []).forEach(x => { if (deMiPerfil(j, x)) venc.add(x); }));
  const idxFv = reincidencias(), fvOp = op => { const f = primeraVisitaResumen(cerr.filter(c => c.op === op), idxFv); return f.n ? Math.round(f.ok / f.n * 100) + '%' : '—'; };
  const filas = TECNICOS.filter(op => porOp[op]).map(op => ({ op, zona: zonaDe(op), ...porOp[op], fv: fvOp(op) }));
  const fvTot = primeraVisitaResumen(cerr.filter(c => TECNICOS.includes(c.op)), idxFv);
  const tot = filas.reduce((s, f) => ({ tot: s.tot + f.tot, d: s.d + f.d, t: s.t + f.t, cerr: s.cerr + (f.cerr || 0) }), { tot: 0, d: 0, t: 0, cerr: 0 });
  return { ini, fin, diasCon: diasCon.sort(), filas, tot, fv: fvTot.n ? Math.round(fvTot.ok / fvTot.n * 100) + '%' : '—', nuevos: ev.filter(e => e.tipo === 'nuevo').length, escalados: ev.filter(e => norm(e.a) === norm('ESCALADO TIER1')).length, material: ev.filter(e => (e.tipo === 'estado' || e.tipo === 'nuevo') && esMaterial(e.a)).length, venc: venc.size };
}
function pct(a, b) { return b ? Math.round(a / b * 100) + '%' : '—'; }
function informeTexto(d) {
  const f = x => x.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' });
  const out = [`Informe semanal Despacho · ${PERFIL} · del ${f(d.ini)} al ${f(d.fin)}`, '',
    `Visitas enrutadas: ${d.tot.tot} · terminadas ${d.tot.d} (${pct(d.tot.d, d.tot.tot)}) · en trámite ${d.tot.t} · cerradas ${d.tot.cerr}`,
    `Tickets nuevos: ${d.nuevos} · escalados a TIER1: ${d.escalados} · a PTE. MOVER MATERIAL: ${d.material} · con caducidad vencida: ${d.venc}`, '',
    'Técnico · zona · enrutadas · terminadas · en trámite · cumplimiento · cerradas · 1ª visita'];
  d.filas.forEach(x => out.push(`${x.op} · ${x.zona} · ${x.tot} · ${x.d} · ${x.t} · ${pct(x.d, x.tot)} · ${x.cerr || 0} · ${x.fv}`));
  return out.join('\n');
}
function informeHtml(d) {
  const th = 'style="text-align:left;padding:4px 10px;border-bottom:1px solid #ccc;font-weight:600"', td = 'style="padding:3px 10px;border-bottom:1px solid #eee"', tdr = 'style="padding:3px 10px;border-bottom:1px solid #eee;text-align:right"';
  const f = x => x.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' });
  return `<div style="font:11pt Calibri,Arial,sans-serif"><p><b>Informe semanal · ${esc(PERFIL)} · del ${f(d.ini)} al ${f(d.fin)}</b></p>
  <p>Visitas enrutadas: <b>${d.tot.tot}</b> · terminadas <b>${d.tot.d}</b> (${pct(d.tot.d, d.tot.tot)}) · en trámite <b>${d.tot.t}</b> · cerradas <b>${d.tot.cerr}</b><br>
  Tickets nuevos: ${d.nuevos} · escalados a TIER1: ${d.escalados} · a PTE. MOVER MATERIAL: ${d.material} · con caducidad vencida: ${d.venc}</p>
  <table style="border-collapse:collapse"><tr><th ${th}>Técnico</th><th ${th}>Zona</th><th ${th}>Enrutadas</th><th ${th}>Terminadas</th><th ${th}>En trámite</th><th ${th}>Cumplimiento</th><th ${th}>Cerradas</th><th ${th}>1ª visita</th></tr>
  ${d.filas.map(x => `<tr><td ${td}><b>${esc(x.op)}</b></td><td ${td}>${esc(x.zona)}</td><td ${tdr}>${x.tot}</td><td ${tdr}>${x.d}</td><td ${tdr}>${x.t}</td><td ${tdr}>${pct(x.d, x.tot)}</td><td ${tdr}>${x.cerr || 0}</td><td ${tdr}>${x.fv}</td></tr>`).join('')}
  </table></div>`;
}
// Histórico de indicadores: últimas 8 semanas (cumplimiento de rutas y caducidades vencidas)
function abrirHistorico() {
  const m = document.getElementById('modal'), sem = [];
  const lun = new Date(); lun.setHours(12, 0, 0, 0); lun.setDate(lun.getDate() - ((lun.getDay() + 6) % 7));
  for (let i = 7; i >= 0; i--) {
    const a = new Date(lun); a.setDate(a.getDate() - 7 * i); const b = new Date(a); b.setDate(b.getDate() + 6);
    const ka = isoHoy(a), kb = isoHoy(b), js = Object.entries(jornadas).filter(([k]) => k >= ka && k <= kb).map(([, j]) => j);
    const porOp = {}; let tot = 0, d = 0; const venc = new Set();
    js.forEach(j => { Object.entries(j.ops || {}).forEach(([op, o]) => { if (!TECNICOS.includes(op)) return; const t = porOp[op] = porOp[op] || { tot: 0, d: 0 }; t.tot += o.tot; t.d += o.d; tot += o.tot; d += o.d; }); (j.venc || []).forEach(x => { if (deMiPerfil(j, x)) venc.add(x); }); });
    sem.push({ a, tot, d, venc: venc.size, porOp, dias: js.length });
  }
  const maxV = Math.max(1, ...sem.map(s => s.venc)), f = x => x.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' });
  const ops = TECNICOS.filter(op => sem.some(s => s.porOp[op]));
  const pc = (a, b) => b ? Math.round(a / b * 100) : null;
  m.innerHTML = `<div class="md-box md-inf">
    <div class="dw-head"><div><div class="dw-num" style="color:var(--ink)">Histórico de indicadores · ${esc(PERFIL)}</div><div class="dw-sub">Últimas 8 semanas · se guarda un resumen de cada día con Despacho abierto</div></div>
      <div class="acts"><span class="seg mini">${[['esta', 'Esta semana'], ['pasada', 'Semana pasada'], ['hist', 'Histórico']].map(([v, l]) => `<button class="segb${infSemana === v ? ' on' : ''}" onclick="infSemana='${v}';abrirInforme()">${l}</button>`).join('')}</span>
      <button class="iconbtn" onclick="cerrarModal()" aria-label="Cerrar">✕</button></div></div>
    <div class="hist-g">${sem.map(s => { const p = pc(s.d, s.tot); return `<div class="hist-c" title="${esc(`Semana del ${f(s.a)}: ${s.d}/${s.tot} visitas terminadas · ${s.venc} con caducidad vencida · ${plural(s.dias, 'día')} con datos`)}">
      <div class="hist-bars"><i class="cum" style="height:${p || 0}%"></i><i class="ven" style="height:${Math.round(s.venc / maxV * 100)}%"></i></div>
      <b>${p == null ? '—' : p + '%'}</b><small>${f(s.a)}</small></div>`; }).join('')}</div>
    <div class="leg"><span><i style="background:var(--done)"></i>% de visitas terminadas</span><span><i style="background:#d9614f"></i>caducidades vencidas</span></div>
    ${ops.length ? `<table class="inf hist-t"><thead><tr><th>Técnico</th>${sem.map(s => `<th>${f(s.a)}</th>`).join('')}</tr></thead><tbody>${ops.map(op => `<tr><td>${esc(op)}</td>${sem.map(s => { const o = s.porOp[op], p = o && pc(o.d, o.tot); return `<td class="${p == null ? '' : p >= 85 ? 'ok' : p >= 60 ? 'med' : 'bad'}">${p == null ? '·' : p + '%'}</td>`; }).join('')}</tr>`).join('')}</tbody></table>` : '<div class="dempty">Aún no hay días guardados.</div>'}
  </div>`;
  m.hidden = false;
}
function abrirInforme() {
  if (infSemana === 'hist') return abrirHistorico();
  const m = document.getElementById('modal'), d = datosInforme();
  const f = x => x.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' });
  m.innerHTML = `<div class="md-box">
    <div class="dw-head"><div><div class="dw-num" style="color:var(--ink)">Informe semanal · ${esc(PERFIL)}</div><div class="dw-sub">Del ${f(d.ini)} al ${f(d.fin)} · ${d.diasCon.length ? plural(d.diasCon.length, 'día') + ' con datos' : 'sin datos todavía'}</div></div>
      <div class="acts"><span class="seg mini">${[['esta', 'Esta semana'], ['pasada', 'Semana pasada'], ['hist', 'Histórico']].map(([v, l]) => `<button class="segb${infSemana === v ? ' on' : ''}" onclick="infSemana='${v}';abrirInforme()">${l}</button>`).join('')}</span>
      <button class="iconbtn" onclick="cerrarModal()" aria-label="Cerrar">✕</button></div></div>
    <div class="kpis inc-kpis">
      <div class="kpi"><b>${d.tot.tot}</b>visitas enrutadas</div>
      <div class="kpi"><b style="color:var(--done-tx)">${d.tot.d}</b>terminadas · ${pct(d.tot.d, d.tot.tot)}</div>
      <div class="kpi"><b style="color:var(--tra-tx)">${d.tot.t}</b>en trámite</div>
      <div class="kpi"><b>${d.tot.cerr}</b>cerradas</div>
      <div class="kpi"><b>${d.fv}</b>primera visita resuelta</div>
      <div class="kpi"><b${d.venc ? ' style="color:#d9614f"' : ''}>${d.venc}</b>con caducidad vencida</div>
    </div>
    <div class="dw-sub">Tickets nuevos: ${d.nuevos} · escalados a TIER1: ${d.escalados} · a PTE. MOVER MATERIAL: ${d.material}</div>
    ${d.filas.length ? `<table class="inf"><thead><tr><th>Técnico</th><th>Zona</th><th>Enrutadas</th><th>Terminadas</th><th>En trámite</th><th>Cumplimiento</th><th>Cerradas</th><th title="Aproximada: no se reabrió el mismo equipo ni hizo falta volver">1ª visita</th></tr></thead><tbody>
      ${d.filas.map(x => `<tr><td><b>${esc(x.op)}</b></td><td>${esc(x.zona)}</td><td>${x.tot}</td><td>${x.d}</td><td>${x.t}</td><td><span class="pbar mini"><i class="d" style="width:${x.tot ? Math.round(x.d / x.tot * 100) : 0}%"></i></span> ${pct(x.d, x.tot)}</td><td>${x.cerr || 0}</td><td>${x.fv}</td></tr>`).join('')}
    </tbody></table>` : '<div class="dempty">Aún no hay datos de esta semana. Despacho guarda la foto de cada día mientras está abierto con ATGO sincronizando.</div>'}
    <div class="acts"><button class="btn pri" onclick="copiarInforme()">Copiar para el correo</button><button class="btn" onclick="correoInforme()">Abrir en Outlook</button></div>
  </div>`;
  m.hidden = false;
}
function cerrarModal() {
  const m = document.getElementById('modal'); m.hidden = true;
  if (m.__fin) m.__fin(false);   // confirmación pendiente: se da por cancelada
}
async function copiarInforme() {
  const d = datosInforme();
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([informeHtml(d)], { type: 'text/html' }), 'text/plain': new Blob([informeTexto(d)], { type: 'text/plain' }) })]); toast('Informe copiado · pégalo en el correo'); }
  catch (e) { copyText(informeTexto(d)); }
}
function correoInforme() {
  const d = datosInforme(), f = x => x.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' });
  const subject = `Informe semanal Despacho · ${PERFIL} · ${f(d.ini)} - ${f(d.fin)}`, body = informeTexto(d), c = cfgCorreo();
  if (encodeURIComponent(body).length > 1800) { copiarInforme(); mailto(c.resumenPara, subject, null, ''); toast('Informe copiado con formato: pégalo en el correo'); }
  else mailto(c.resumenPara, subject, body, '');
}

// ===== 4. Copia de seguridad automática en OneDrive (o cualquier carpeta) =====
const IDB = {
  open() { return new Promise((res, rej) => { const r = indexedDB.open('despacho', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  async get(k) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('kv').objectStore('kv').get(k); t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error); }); },
  async set(k, v) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite').objectStore('kv').put(v, k); t.onsuccess = () => res(); t.onerror = () => rej(t.error); }); },
  async del(k) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite').objectStore('kv').delete(k); t.onsuccess = () => res(); t.onerror = () => rej(t.error); }); }
};
let odHandle = null, odEstado = 'off', odUltima = lsGet('dispatcher_od_ultima', 0);
function datosCopia() {
  return { riesgosVistos: lsGet(RIESGO_KEY, {}), asigRevisadas: lsGet(ASIG_KEY, {}), altaMemoria: lsGet(ALTA_MEM_KEY, {}), histCoord: lsGet(HIST_COORD_KEY, {}), app: 'panel-despacho', version: 4, fecha: new Date().toISOString(), tecnicos: tecCfg, notas, avisos: { ...avisos, on: false }, cerradas, jornadas, perfiles: perfilCfg, filtros: filtrosGuardados };
}
async function odElegir() {
  if (!window.showDirectoryPicker) { toast('Este navegador no permite elegir carpetas: usa Edge o Chrome'); return; }
  try {
    const h = await window.showDirectoryPicker({ id: 'despacho-copia', mode: 'readwrite', startIn: 'documents' });
    await IDB.set('odHandle', h); odHandle = h;
    await odGuardar(true);
    toast(odEstado === 'ok' ? 'Copia guardada en «' + h.name + '»' : 'No se pudo guardar en esa carpeta');
  } catch (e) { if (e.name !== 'AbortError') toast('No se pudo usar esa carpeta'); }
  renderCfg(); renderOdAviso();
}
async function odQuitar() { await IDB.del('odHandle'); odHandle = null; odEstado = 'off'; renderCfg(); renderOdAviso(); }
async function odReconectar() {
  if (!odHandle) return;
  try { const p = await odHandle.requestPermission({ mode: 'readwrite' }); odEstado = p === 'granted' ? 'ok' : 'permiso'; if (p === 'granted') await odGuardar(true); } catch (e) { odEstado = 'error'; }
  renderCfg(); renderOdAviso();
}
async function odIniciar() {
  try { odHandle = await IDB.get('odHandle'); } catch (e) { odHandle = null; }
  if (!odHandle) { odEstado = 'off'; return; }
  try { const p = await odHandle.queryPermission({ mode: 'readwrite' }); odEstado = p === 'granted' ? 'ok' : 'permiso'; if (p === 'granted') await odGuardar(); } catch (e) { odEstado = 'error'; }
  renderOdAviso();
}
async function odEscribir(nombre, txt) {
  const fh = await odHandle.getFileHandle(nombre, { create: true });
  const w = await fh.createWritable(); await w.write(txt); await w.close();
}
async function odGuardar(forzar) {
  if (!odHandle) return;
  if (!forzar && Date.now() - odUltima < 10 * 60000) return;
  try {
    if ((await odHandle.queryPermission({ mode: 'readwrite' })) !== 'granted') { odEstado = 'permiso'; renderOdAviso(); return; }
    const txt = JSON.stringify(datosCopia(), null, 1);
    await odEscribir('Despacho-copia.json', txt);
    await odEscribir('Despacho-copia-' + isoHoy() + '.json', txt);   // una por día, se guardan 7
    for await (const [name] of odHandle.entries()) {
      const m = /^Despacho-copia-(\d{4}-\d{2}-\d{2})\.json$/.exec(name);
      if (m && dias(parseIso(m[1])) > 7) await odHandle.removeEntry(name);
    }
    odUltima = Date.now(); lsSet('dispatcher_od_ultima', odUltima); odEstado = 'ok';
  } catch (e) { odEstado = 'error'; console.warn('Copia en carpeta:', e); }
  renderOdAviso();
}
function odCfgHtml() {
  if (!window.showDirectoryPicker) return '<div class="cfg-t">Este navegador no permite la copia automática en una carpeta.</div>';
  if (!odHandle) return `<div class="cfg-t">Guarda sola una copia en una carpeta de OneDrive cada 10 minutos (y una por día de los últimos 7).</div><button class="btn sm pri" onclick="odElegir()">Elegir carpeta de OneDrive</button>`;
  const est = odEstado === 'ok' ? `Activa en «${esc(odHandle.name)}» · última ${odUltima ? esc(cuando(odUltima)) : '—'}` : odEstado === 'permiso' ? `Pausada: Windows pide permiso de nuevo para «${esc(odHandle.name)}»` : 'Error al escribir en la carpeta';
  return `<div class="cfg-t">${est}</div><div class="acts">${odEstado === 'permiso' ? '<button class="btn sm pri" onclick="odReconectar()">Reanudar</button>' : '<button class="btn sm" onclick="odGuardar(true).then(renderCfg)">Guardar ahora</button>'}<button class="btn sm ghost" onclick="odElegir()">Cambiar carpeta</button><button class="btn sm ghost" onclick="odQuitar()">Quitar</button></div>`;
}
function renderOdAviso() {
  const el = document.getElementById('odAviso'); if (!el) return;
  el.hidden = !(odHandle && odEstado === 'permiso');
  el.innerHTML = 'Copia en OneDrive pausada · <button class="btn sm pri" onclick="odReconectar()">Reanudar</button>';
}
setInterval(() => odGuardar(), 10 * 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') odGuardar(); });

// ===== Avisos de Windows de herramientas (material y caducidad) =====
async function notificarLista(list) {
  if (!avisos.on || !('Notification' in window) || Notification.permission !== 'granted' || !list.length) return;
  const title = list.length === 1 ? `Nº ${list[0].num} · ${list[0].op}` : `${list.length} avisos en Despacho`;
  const body = list.slice(0, 4).map(e => (list.length > 1 ? `Nº ${e.num} · ` : '') + e.a).join('\n') + (list.length > 4 ? `\n…y ${list.length - 4} más` : '');
  const opts = { body, tag: 'despacho-sla', renotify: true, icon: 'icon-192.png', data: { url: './#dia' } };
  try { const reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.showNotification(title, opts); else new Notification(title, opts); } catch (e) { diagLog('Aviso de Windows: ' + e.message); }
}
