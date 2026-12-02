// ===== Panel: sin asignar y buzón, vigilancia de la sincronización, Vista Semana (arrastrar y soltar,
// planificación en bloque), replanificar vencidas, respuestas rápidas, carga en horas, línea de tiempo,
// conflictos, reincidencias, mapa, avisos de comentarios y secciones plegables de Mi día.
// Usa utilidades de app.js, dia.js, herramientas.js y edicion.js solo en tiempo de llamada.

const BUZON_KEY = 'dispatcher_buzon_v1', POOLV_KEY = 'dispatcher_pool_vistos_v1', DUR_KEY = 'dispatcher_duraciones_v1';
const GEO_KEY = 'dispatcher_geo_v1', PLIEGUE_KEY = 'dispatcher_pliegues_v1';
const JORNADA_MIN = 8 * 60;              // jornada de referencia para la carga en horas
const SYNC_AVISO_MIN = 10;               // aviso si ATGO lleva más de estos minutos sin actualizar
// Operarios comodín "PENDIENTE ASIGNAR" de tus zonas (el resto son de otros dispatchers)
const POOL_ZONA = { 'XXX-SVQ': 'SEVILLA/HUELVA', 'XXX-CA': 'CÁDIZ', 'XXX-MA': 'MÁLAGA', 'XXX-G': 'GRANADA', 'XXX-AL': 'ALMERÍA', 'XXX-J': 'CÓRDOBA/JAÉN', 'XXX-0EXTREM': 'EXTREMADURA', 'XXX-0CEUTA': 'CEUTA', 'XXX-0MELILL': 'MELILLA' };

let poolRows = [], poolOpsDesc = {}, poolCargado = false;
let buzon = lsGet(BUZON_KEY, {});
let poolVistos = lsGet(POOLV_KEY, null);
let duraciones = lsGet(DUR_KEY, {});
let geoCache = lsGet(GEO_KEY, {});
let pliegues = lsGet(PLIEGUE_KEY, {});
let sinFiltro = 'mia', sinVista = 'pend';

// Ticket por clave, en tus incidencias o en las sin asignar
function ticketDe(key) { return rows.find(x => tkey(x) === key) || poolRows.find(x => tkey(x) === key) || null; }

// ===== Sin asignar (operarios comodín) y buzón =====
// Zona de una incidencia sin asignar: por el código del comodín (Andalucía), por su nombre en ATGO
// ("PENDIENTE ASIGNAR MURCIA" → MURCIA) y, si no, por la provincia del ticket.
function zonaComodin(op) {
  op = cleanInitials(op);
  return POOL_ZONA[op] || zonaDeTexto(String(poolOpsDesc[op] || '').replace(/^PENDIENTE( DE)? ASIGNAR\s*/i, ''));
}
function zonaPool(r) {
  const z = zonaComodin(r.operario) || zonaDeTexto(String(r.desOperario || '').replace(/^PENDIENTE( DE)? ASIGNAR\s*/i, ''));
  if (z) return z;
  const t = zonaTicket(r);   // por provincia
  if (t) return t;
  // Otras zonas: el nombre del comodín sin 'PENDIENTE ASIGNAR' (p. ej. MADRID)
  const d = String(poolOpsDesc[cleanInitials(r.operario)] || r.desOperario || '').replace(/^PENDIENTE( DE)? ASIGNAR\s*/i, '').replace(/[()]/g, '').trim();
  return d ? d.toUpperCase() : 'OTRA ZONA';
}
function esMiZonaPool(r) { return ZONAS_TEC.some(z => z.nombre === zonaPool(r)); }   // zonas con técnicos en tu perfil
function actualizado(r) {
  const h = hilos[tkey(r)];
  const ult = h && h.items.length ? Math.max(...h.items.map(i => i.ts || 0)) : 0;
  const reg = registro(r);
  return Math.max(ult, reg ? reg.getTime() : 0);
}
function recibirPool(m) {
  marcarSync(m);
  if (!Array.isArray(m.pool) || m.partial) return;
  poolOpsDesc = m.poolOps || poolOpsDesc;
  const antes = new Set(poolRows.map(tkey));
  poolRows = m.pool;
  poolCargado = true;
  // Los que ya tienen técnico desaparecen solos del panel y del buzón
  const vivos = new Set(poolRows.map(tkey));
  Object.keys(buzon).forEach(k => { if (!vivos.has(k)) delete buzon[k]; });
  Object.keys(sinElec).forEach(k => { if (!vivos.has(k)) delete sinElec[k]; });
  lsSet(BUZON_KEY, buzon);
  // Aviso de nuevos sin asignar en tu zona (no la primera vez)
  if (poolVistos) {
    const nuevos = poolRows.filter(r => esMiZonaPool(r) && !poolVistos.includes(tkey(r)) && !antes.has(tkey(r)));
    if (nuevos.length && avisos.sinAsignar !== false) notificarLista(nuevos.map(r => ({ num: r.num, op: zonaPool(r), a: 'Sin asignar · ' + (r.descSede || r.domicilio || '') })));
  }
  poolVistos = [...vivos]; lsSet(POOLV_KEY, poolVistos);
  pedirHilos(poolRows.filter(r => !hilos[tkey(r)] || hilos[tkey(r)].at < Date.now() - 10 * 60000).map(tkey));
  updateSinBadge();
  if (document.getElementById('viewSin').style.display !== 'none') { if (ocupado()) refrescoPendiente = true; else renderSin(); }
}
// Orden por urgencia: primero las que caducan antes (las vencidas, arriba del todo); después, la más antigua.
// conDsp: aplica el filtro por DSP (lo que se ve en la pantalla); sin él, para contadores y avisos.
function sinListas(conDsp) {
  const cad = r => { const c = caducidad(r); return c ? c.ts : Infinity; }, reg = r => { const d = registro(r); return d ? d.getTime() : Infinity; };
  const ord = l => l.slice().sort((a, b) => { const x = cad(a), y = cad(b); return x !== y ? (x < y ? -1 : 1) : reg(a) - reg(b) || 0; });
  const ok = r => !conDsp || zonaEnDsp(zonaPool(r));
  const pend = poolRows.filter(r => !buzon[tkey(r)] && ok(r));
  return { pend: ord(pend), mias: ord(pend.filter(esMiZonaPool)), buzon: ord(poolRows.filter(r => buzon[tkey(r)] && ok(r))) };
}
function updateSinBadge() {
  const b = document.getElementById('sinBadge'); if (!b) return;
  const n = sinListas().mias.length; b.textContent = n; b.hidden = !n;
}
function archivar(key, si) {
  if (si) buzon[key] = Date.now(); else delete buzon[key];
  lsSet(BUZON_KEY, buzon); renderSin(); updateSinBadge();
  toast(si ? 'Archivada en el buzón · desaparecerá sola al asignarse' : 'Recuperada a pendientes');
}
// Misma sede: técnicos que ya tienen abierta otra incidencia de esa sede/centro → { op: nº }
function mismaSede(r) {
  const out = {}; if (!r || !r.descSede) return out;
  const k = sedeKey(r), disp = ZONAS_BASE.filter(z => z.dispatcher).flatMap(z => z.ops);
  rows.forEach(x => { const op = cleanInitials(x.operario); if (tkey(x) !== tkey(r) && sedeKey(x) === k && !disp.includes(op)) out[op] = (out[op] || 0) + 1; });
  return out;
}
function mismaSedeTexto(op, n) { return `${op} ya tiene ${n === 1 ? 'otra incidencia abierta' : n + ' incidencias abiertas'} en esta sede`; }
// Misma sede: visitas ya fijadas (de hoy en adelante) de otras incidencias de esa sede → [{ op, iso, f }], la más cercana primero
function sedeVisitas(r) {
  if (!r || !r.descSede) return [];
  const k = sedeKey(r), hoy = isoHoy(), disp = ZONAS_BASE.filter(z => z.dispatcher).flatMap(z => z.ops), vistas = new Set();
  return rows.map(x => ({ x, d: parseEs(x.fVisita) }))
    .filter(({ x, d }) => d && tkey(x) !== tkey(r) && sedeKey(x) === k && !disp.includes(cleanInitials(x.operario)) && isoHoy(d) >= hoy)
    .map(({ x, d }) => ({ op: cleanInitials(x.operario), iso: isoHoy(d), f: DIAS[d.getDay()].slice(0, 3) + ' ' + ddmmyyyy(d).slice(0, 5) }))
    .sort((a, b) => a.iso.localeCompare(b.iso)).filter(v => !vistas.has(v.op + v.iso) && vistas.add(v.op + v.iso));
}
const sedeVisitasTexto = vis => vis.map(v => `\n${v.op} va el ${v.f}`).join('');
// Al asignar: bocadillo con el técnico que ya va a esa sede y, si la tiene, su fecha de visita (ámbar si el elegido es otro)
function sedeAvisoHtml(r, elegido) {
  const ms = mismaSede(r), ops = Object.keys(ms).sort((a, b) => ms[b] - ms[a]); if (!ops.length) return '';
  const otro = elegido && !ops.includes(elegido), v = sedeVisitas(r)[0];
  return `<span class="sede-aviso${otro ? ' warn' : ''}" title="${esc(ops.map(op => mismaSedeTexto(op, ms[op])).join('\n') + sedeVisitasTexto(sedeVisitas(r)) + '\nSugerencia: asígnala al mismo técnico' + (v ? ' y el mismo día.' : '.'))}">${ico('pin')} ${v ? esc(v.op + ' · ' + v.f) : esc(ops[0])}${ops.length > 1 ? ' +' + (ops.length - 1) : ''}</span>`;
}
// Sin asignar: si otra incidencia de la sede ya tiene visita, un clic pone ese técnico y ese día (después se pulsa Asignar)
function sedeSugerirHtml(r, k) {
  const vis = sedeVisitas(r), v = vis[0]; if (!v) return sedeAvisoHtml(r);
  return `<button type="button" class="sede-aviso sede-btn" onclick="sinMismaSede('${jsq(k)}','${jsq(v.op)}','${v.iso}')" title="${esc('Otra incidencia de esta sede ya tiene visita:' + sedeVisitasTexto(vis) + `\nClic: poner ${v.op} y el ${v.f}. Después pulsa Asignar.`)}">${ico('pin')} ${esc(v.op + ' · ' + v.f)}</button>`;
}
function sinMismaSede(k, op, iso) {
  const sel = document.getElementById('sa-op-' + k), f = document.getElementById('sa-f-' + k); if (!sel || !f) return;
  f.value = iso; sinSet(k, 'f', iso);
  completarSelect(sel); sel.value = op;
  const fecha = iso.split('-').reverse().join('/');
  if (sel.value !== op) { sel.value = (sinElec[k] || {}).op || ''; toast(`Fecha puesta (${fecha}). ${op} no está disponible: elige otro técnico`); return; }
  sinSet(k, 'op', op); toast(`${op} · ${fecha}: revisa y pulsa Asignar`);
}
// En la confirmación de cualquier asignación
function sedeConfirmHtml(r, op) {
  const ms = mismaSede(r), ops = Object.keys(ms); if (!ops.length) return '';
  return ops.includes(op) ? `<p class="sede-ok">${ico('pin')} ${esc(mismaSedeTexto(op, ms[op]))}: buena elección.</p>`
    : `<p class="sede-warn">${ico('pin')} ${esc(ops.map(o => mismaSedeTexto(o, ms[o])).join(' · '))}. Sugerencia: asígnala a ${esc(ops.join(' o '))}.</p>`;
}
// Recomendación: técnico de la zona (y de apoyo: Cádiz para Ceuta, Málaga para Melilla) con menos visitas ese día.
// Si un técnico ya tiene abierta otra incidencia de la misma sede, va primero.
function recExtra(x) { return (x.hab === false ? ' · sin esa habilidad' : '') + (x.parcial ? (x.parcial.p === 'm' ? ' · no está por la mañana' : ' · no está por la tarde') : ''); }
// ---- Cercanía: otra visita del técnico a pocos km en los próximos días (p. ej. ya va a Algeciras y esta es de La Línea) ----
// Usa las coordenadas guardadas por el mapa (población o dirección; precargarGeo sitúa también las de Sin asignar).
// Sin coordenadas, cuenta solo la misma población. No pregunta nada en el momento: recomendar sigue siendo instantáneo.
const CERCA_KM = 25, CERCA_DIAS = 7;
function pobTexto(r) { return [r.poblacion, r.provincia].filter(x => x && x !== 'NULL').join(', '); }
function coordsDe(r) { const p = pobTexto(r); return (p && geoCache[norm(p)]) || geoCache[norm(direccionMaps(r))] || null; }
function kmEntre(a, b) {
  const rad = x => x * Math.PI / 180, dLa = rad(b[0] - a[0]), dLo = rad(b[1] - a[1]);
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLo / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));   // en línea recta
}
// La visita presencial del técnico más cercana (≤ CERCA_KM), de hoy a CERCA_DIAS días: { km, f: 'dd/mm/aaaa', pob }
function cercaDe(op, r) {
  const c = coordsDe(r), pob = poblacionDe(r), k = tkey(r), hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const lim = hoy.getTime() + CERCA_DIAS * 86400000;
  let mejor = null;
  rows.forEach(x => {
    if (x.operario !== op || !esPresencial(x) || tkey(x) === k) return;
    const d = parseEs(x.fVisita); if (!d || d.getTime() < hoy.getTime() || d.getTime() >= lim) return;
    const cx = c && coordsDe(x), km = pob && poblacionDe(x) === pob ? 0 : cx ? kmEntre(c, cx) : null;
    if (km == null || km > CERCA_KM) return;
    if (!mejor || km < mejor.km || (Math.round(km) === mejor.km && d < parseEs(mejor.f))) mejor = { km: Math.round(km), f: String(x.fVisita).slice(0, 10), pob: String(x.poblacion || '').trim() || poblacionDe(x) };
  });
  return mejor;
}
function cercaTexto(c) { if (!c) return ''; const f = fechaCorta(isoHoy(parseEs(c.f))); return `va a ${c.pob}${c.km ? ' (' + c.km + ' km)' : ''} ${f === 'hoy' ? 'hoy' : 'el ' + f}`; }
function recomendar(r, fecha) {
  const z = zonaPool(r), zona = ZONAS_BASE.find(x => x.nombre === z);
  if (!zona) return null;
  const f = ddmmyyyy(fecha), pob = poblacionDe(r), ms = mismaSede(r);
  return zonaOps(z).filter(op => !noDisponible(op, fecha)).map(op => {
    const vis = rows.filter(x => esPresencial(x) && x.fVisita === f && x.operario === op && tkey(x) !== tkey(r));
    const abiertas = rows.filter(x => x.operario === op).length;
    const juntos = pob ? vis.filter(x => poblacionDe(x) === pob).length : 0;
    const apoyo = !zona.ops.includes(op), sede = ms[op] || 0, hab = habilidadOk(op, r), parcial = ausenciaParcial(op, fecha), cerca = cercaDe(op, r);
    // Si ya va cerca otro día, se le propone ese día: cuenta la carga de ese día, no la de hoy.
    // Cercanía (misma población ese día, o ≤ 10 km): −3, como la misma sede; hasta CERCA_KM: −2
    const cargaRef = cerca && cerca.f !== f ? rows.filter(x => esPresencial(x) && x.fVisita === cerca.f && x.operario === op && tkey(x) !== tkey(r)).length : vis.length;
    const prox = cerca ? (cerca.km <= 10 ? 3 : 2) : juntos ? 3 : 0;
    return { op, carga: vis.length, min: cargaMin(op, f), abiertas, juntos, apoyo, sede, hab, parcial, cerca,
      score: cargaRef - prox - (sede ? 3 : 0) + (apoyo ? 0.5 : 0) + (hab === false ? 2 : 0) + (parcial ? 0.75 : 0) + abiertas / 100 };
  }).sort((a, b) => a.score - b.score || a.min - b.min || opIndex(a.op) - opIndex(b.op));
}
// Elección de cada fila (técnico, fecha, marcada): se conserva aunque ATGO refresque la lista cada 2 min
let sinElec = {};
function sinSet(k, campo, v) {
  const e = sinElec[k] = sinElec[k] || {};
  e[campo] = v;
  // Técnico que ya va cerca otro día: se propone ese día (se puede cambiar)
  if (campo === 'op' && v && !e.f) {
    const r = ticketDe(k), x = r && (recomendar(r, new Date()) || []).find(y => y.op === v);
    if (x && x.cerca && !x.sede) { e.f = isoHoy(parseEs(x.cerca.f)); const fi = document.getElementById('sa-f-' + k); if (fi) fi.value = e.f; toast(`${v} ${cercaTexto(x.cerca)}: se propone ese día`); }
  }
  // Elegir técnico o fecha marca la fila, siempre que tenga técnico
  if (campo !== 'on') { const sel = document.getElementById('sa-op-' + k); e.on = !!(e.op || (sel && sel.value)); }
  const ck = document.getElementById('sa-ck-' + k); if (ck) { ck.checked = !!e.on; const row = ck.closest('.sa-row'); if (row) row.classList.toggle('marcada', !!e.on); }
  renderSinBarra();
}
// Todas las de la lista visible se pueden asignar, de cualquier zona y a cualquier técnico de cualquier perfil
function sinAsignables() { const L = sinListas(true); return sinVista === 'buzon' ? L.buzon : sinFiltro === 'mia' ? L.mias : L.pend; }
function sinMarcadas() { return sinAsignables().filter(r => sinElec[tkey(r)] && sinElec[tkey(r)].on); }
function sinMarcarTodas(si) {
  let sinTec = 0;
  sinAsignables().forEach(r => {
    const k = tkey(r), sel = document.getElementById('sa-op-' + k), op = (sinElec[k] || {}).op || (sel && sel.value);
    if (si && !op) { sinTec++; return; }   // sin técnico elegido (zona sin recomendación): no se marca
    sinElec[k] = { ...(sinElec[k] || {}), on: si };
  });
  renderSin();
  if (sinTec) toast(`${plural(sinTec, 'incidencia')} sin marcar: elige su técnico primero`);
}
// Opciones del selector de técnico (igual en Sin asignar y en la ficha). Se puede elegir a cualquiera:
// recomendados de su zona primero (★ el mejor), después tus técnicos y, en grupos, los de los demás perfiles.
// En listas largas (Sin asignar) el selector se pinta solo con los recomendados y el elegido, y se completa
// con todos los técnicos al abrirlo (completarSelect): con 100 filas × 70 técnicos, el repintado era pesado.
function opcionesCortas(rec, elegido, vacia) {
  const l = [...new Set([...(rec || []).map(x => x.op), ...(elegido ? [elegido] : [])])];
  const recOp = Object.fromEntries((rec || []).map((x, i) => [x.op, { ...x, i }]));
  const lab = op => { const x = recOp[op]; return x ? `${x.i === 0 ? '★ ' : ''}${op} · ${x.sede ? 'misma sede' : x.cerca ? cercaTexto(x.cerca) : x.carga ? plural(x.carga, 'visita') : 'libre'}${x.apoyo ? ' · apoyo' : ''}${recExtra(x)}` : op; };
  return (vacia ? `<option value=""${elegido ? '' : ' selected'}>${esc(typeof vacia === 'string' ? vacia : 'Elige técnico…')}</option>` : '') +
    l.map(op => `<option value="${esc(op)}"${op === elegido ? ' selected' : ''}>${esc(lab(op))}</option>`).join('') + '<option value="" disabled>— más técnicos al abrir —</option>';
}
function completarSelect(sel) {
  if (!sel || sel.dataset.lleno) return;
  const k = sel.dataset.k, r = ticketDe(k); if (!r) return;
  const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
  const rec = recomendar(r, hoy) || [], v = sel.value;
  sel.innerHTML = opcionesTecnico(rec, v, !rec.length); sel.value = v; sel.dataset.lleno = '1';
}
function opcionesTecnico(rec, elegido, vacia) {
  rec = rec || [];
  const recOp = Object.fromEntries(rec.map((x, i) => [x.op, { ...x, i }]));
  const lab = op => { const x = recOp[op]; return x ? `${x.i === 0 ? '★ ' : ''}${op} · ${x.sede ? 'misma sede' : x.cerca ? cercaTexto(x.cerca) : x.carga ? plural(x.carga, 'visita') : 'libre'}${x.apoyo ? ' · apoyo' : ''}${recExtra(x)}` : op; };
  const vistos = new Set();
  const grupo = (titulo, ops) => {
    const l = ops.filter(op => !vistos.has(op) && (!noDisponible(op) || op === elegido)); l.forEach(op => vistos.add(op));   // los de baja o de vacaciones no se proponen
    const o = l.map(op => `<option value="${esc(op)}"${op === elegido ? ' selected' : ''}>${esc(lab(op))}</option>`).join('');
    return !l.length ? '' : titulo ? `<optgroup label="${esc(titulo)}">${o}</optgroup>` : o;
  };
  let h = vacia ? `<option value=""${elegido ? '' : ' selected'}>${esc(typeof vacia === 'string' ? vacia : 'Elige técnico…')}</option>` : '';
  h += grupo(rec.length ? 'Recomendados de su zona' : '', rec.map(x => x.op));
  h += grupo(`Mis técnicos (${PERFIL})`, [...dispatcherOps(), ...TECNICOS]);
  PERFILES.filter(p => p !== PERFIL && p !== 'COORD').forEach(p => { h += grupo('Técnicos de ' + p, perfilCfg.tecs[p]); });
  h += grupo('Otros', TODOS_OPS);
  return h;
}
function renderSinBarra() {
  const b = document.getElementById('saBarra'); if (!b) return;
  const tot = sinAsignables().length, n = sinMarcadas().length;
  b.innerHTML = `<label class="sa-todas"><input type="checkbox" ${n && n === tot ? 'checked' : ''} onchange="sinMarcarTodas(this.checked)"> Marcar todas</label>
    <span>${n ? plural(n, 'marcada') : 'Elige técnico (y fecha si quieres) en cada una: se marcan solas'}</span>
    <button class="btn sm pri" onclick="asignarMarcadas()"${n ? '' : ' disabled'}>Asignar ${n ? plural(n, 'marcada') : 'marcadas'}</button>`;
}
// Asignación masiva: cada fila con su técnico y su fecha (opcional); se guardan una a una con comprobación
async function asignarMarcadas() {
  const items = sinMarcadas().map(r => {
    const k = tkey(r), e = sinElec[k] || {}, sel = document.getElementById('sa-op-' + k);
    const op = e.op || (sel && sel.value); return op ? { key: k, codOpe: op, ...(e.f ? { fechaVisita: e.f } : {}) } : null;
  }).filter(Boolean);
  if (!items.length) { toast('Marca al menos una'); return; }
  const res = await asignarLote(items, 'Asignar sin asignar en ATGO');
  if (res && res.okKeys.length) quitarDeSinAsignar(res.okKeys);
}
function sinFila(r, enBuzon) {
  const k = tkey(r), mia = esMiZonaPool(r), mot = motivoTexto(k), act = actualizado(r);
  const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
  const rec = recomendar(r, hoy) || [];   // zona conocida: recomendados primero; si no, "Elige técnico…"
  const lugar = [r.poblacion, r.provincia].filter(Boolean).join(', ') || r.domicilio || '';
  const e = sinElec[k] || {};
  return `<div class="sa-row${mia ? '' : ' otra'}${e.on ? ' marcada' : ''}${olvidada(r) ? ' olvidada' : ''}" data-key="${esc(k)}" title="${esc(mot || '')}">
    <span class="sa-num"><input type="checkbox" class="sa-ck" id="sa-ck-${esc(k)}" ${e.on ? 'checked' : ''} onchange="if(this.checked&&!document.getElementById('sa-op-${jsq(k)}').value){this.checked=false;toast('Elige primero el técnico');return}sinSet('${jsq(k)}','on',this.checked);this.closest('.sa-row').classList.toggle('marcada',this.checked)" aria-label="Marcar para asignar">${numHtml(r)}</span>
    <span class="sa-zona${mia ? ' mia' : ''}">${esc(zonaPool(r))}</span>
    <span class="sa-tx"><b>${esc(r.descSede || '—')}</b> · ${esc(r.descCliente || '')} · ${esc(lugar)}${mot ? ` · <i>${esc(mot.slice(0, 90))}</i>` : ''}</span>
    <span class="sa-badges">${olvidoBadge(r)}${cadBadge(r)}${reincBadge(r)}</span>
    <span class="sa-act">${act ? esc(cuando(act)) : ''}</span>
    <span class="sa-acc">${sedeSugerirHtml(r, k)}<select id="sa-op-${esc(k)}" data-k="${esc(k)}" onfocus="completarSelect(this)" onmousedown="completarSelect(this)" onchange="sinSet('${jsq(k)}','op',this.value)" title="Cualquier técnico de cualquier perfil. Primero los recomendados de su zona (misma sede o menos visitas hoy)">${opcionesCortas(rec, e.op || '', !rec.length)}</select>
      <input type="date" id="sa-f-${esc(k)}" value="${esc(e.f || '')}" onchange="sinSet('${jsq(k)}','f',this.value)" title="Fecha de visita (opcional)">
      <button class="btn sm pri" onclick="asignarSin('${jsq(k)}')">Asignar</button>
      <button class="iconbtn sm" onclick="archivar('${jsq(k)}', ${enBuzon ? 'false' : 'true'})" title="${enBuzon ? 'Recuperar a pendientes' : 'Archivar en el buzón'}" aria-label="${enBuzon ? 'Recuperar' : 'Archivar'}">${enBuzon ? '↩' : '⤓'}</button></span>
  </div>`;
}
// ---- Sin asignar › Asignadas: lo que ha salido de «PENDIENTE ASIGNAR» (por ti, por otros o, en la fase 2, por el piloto),
// para revisarlo. Viene del historial del servidor (/asignadas). Las revisadas se recuerdan en este equipo (ASIG_KEY).
const ASIG_KEY = 'dispatcher_asig_revisadas_v1';
let asigDatos = null, asigPidiendo = false, asigDias = 1, asigRev = lsGet(ASIG_KEY, {});
async function asigCargar(forzar) {
  if (asigPidiendo || typeof srvCfg !== 'function' || !srvCfg().url || !srvCfg().clave) return;
  if (!forzar && asigDatos && asigDatos.dias === asigDias && Date.now() - asigDatos.t < 60000) return;
  asigPidiendo = true;
  try { const d = await srvPedir('/asignadas?dias=' + asigDias); asigDatos = { t: Date.now(), dias: d.dias, lista: d.lista || [], error: '' }; }
  catch (e) { asigDatos = { t: Date.now(), dias: asigDias, lista: (asigDatos && asigDatos.lista) || [], error: e.message }; }
  finally { asigPidiendo = false; }
  if (document.getElementById('viewSin').style.display !== 'none') renderSin();
}
const asigId = x => x.key + '|' + x.at;
function asigListas() {
  const l = (asigDatos && asigDatos.lista) || [], hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const mias = l.filter(x => esMiZonaPool({ ...x, operario: x.pool }));
  const vista = sinFiltro === 'mia' ? mias : l;
  return { todas: l, mias, vista, pendHoy: mias.filter(x => x.at >= hoy.getTime() && !asigRev[asigId(x)]).length };
}
function asigRevisar(id, si) {
  if (si) asigRev[id] = Date.now(); else delete asigRev[id];
  Object.keys(asigRev).forEach(k => { if (Date.now() - asigRev[k] > 15 * 86400000) delete asigRev[k]; });
  lsSet(ASIG_KEY, asigRev); renderSin();
}
function asigRevisarTodas() { asigListas().vista.forEach(x => { asigRev[asigId(x)] = Date.now(); }); lsSet(ASIG_KEY, asigRev); renderSin(); }
// ¿Lo asignaste tú desde Despacho? (Mis cambios: asignación correcta de ese ticket en la última hora antes de verse en ATGO)
function asigQuien(x) {
  if (!x.op) return '';
  const tuya = ediciones.some(e => e.key === x.key && e.ok && /asignar/.test(e.accion || '') && e.ts <= x.at + 60000 && x.at - e.ts < 3600000);
  return tuya ? '<span class="as-q tu" title="Asignada desde Despacho">Tú · Despacho</span>' : '<span class="as-q" title="Asignada directamente en ATGO (por ti o por otra persona)">En ATGO</span>';
}
function asigProp(x) {
  if (!x.op || !x.prop) return '';
  if (!x.prop.length) return '<span class="as-p" title="El modo sombra no llegó a proponer nada (se asignó antes o no conoce la zona)">Piloto: sin propuesta</span>';
  const i = x.prop.indexOf(x.op);
  return i === 0 ? `<span class="as-p ok" title="El piloto proponía ${esc(x.prop.join(', '))}">Piloto ✓</span>` : i > 0 ? `<span class="as-p casi" title="El piloto proponía ${esc(x.prop.join(', '))}">Piloto: ${i + 1}.º</span>` : `<span class="as-p ko" title="El piloto proponía ${esc(x.prop.join(', '))}">Piloto: ${esc(x.prop[0])}</span>`;
}
function asigFila(x) {
  const id = asigId(x), rev = !!asigRev[id], r = { ...x, operario: x.pool }, enLista = !!ticketDe(x.key);
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const cuandoTx = x.at >= hoy.getTime() ? hhmm(x.at) : new Date(x.at).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }) + ' ' + hhmm(x.at);
  const fv = x.fVisita ? parseEs(x.fVisita) : null, lugar = [x.poblacion, x.provincia].filter(v => v && v !== 'NULL').join(', ');
  return `<div class="as-row${rev ? ' rev' : ''}${esMiZonaPool(r) ? '' : ' otra'}">
    <span class="as-h">${esc(cuandoTx)}</span>
    <span class="sa-zona${esMiZonaPool(r) ? ' mia' : ''}">${esc(zonaPool(r))}</span>
    <span class="as-tx">${enLista ? `<a href="#" onclick="openTicket('${jsq(x.key)}');return false"><b class="mono">${esc(String(x.num || x.key).slice(-6))}</b></a>` : `<b class="mono">${esc(String(x.num || x.key).slice(-6))}</b>`} · ${esc(x.descSede || '—')} · ${esc(lugar)}</span>
    <span class="as-a">${x.op ? `→ <b>${esc(x.op)}</b>${fv ? ' · ' + esc(fechaCorta(isoHoy(fv))) + (x.desdeHora ? ' ' + esc(x.desdeHora) : '') : ' · sin fecha'}` : '<span class="dim">Salió de la lista: otro perfil o cerrada</span>'}</span>
    <span class="as-m">${asigQuien(x)}${asigProp(x)}</span>
    <button class="iconbtn sm as-ok${rev ? ' on' : ''}" onclick="asigRevisar('${jsq(id)}',${!rev})" title="${rev ? 'Quitar la marca de revisada' : 'Marcar como revisada'}" aria-pressed="${rev}">✓</button>
  </div>`;
}
function asigHtml() {
  if (typeof srvCfg !== 'function' || !srvCfg().url || !srvCfg().clave) return '<div class="empty"><h2>Necesita el servidor</h2><div>Esta lista sale del historial del servidor: pon su dirección y su clave en ⚙ › Servidor.</div></div>';
  if (!asigDatos) { asigCargar(); return '<div class="empty">Cargando lo asignado…</div>'; }
  const A = asigListas(), sinRev = A.vista.filter(x => !asigRev[asigId(x)]).length;
  return `<div class="as-barra"><span class="seg mini">${[[1, 'Hoy'], [7, '7 días']].map(([v, l]) => `<button class="segb${asigDias === v ? ' on' : ''}" onclick="asigDias=${v};asigCargar(true)">${l}</button>`).join('')}</span>
      <span class="dim">${plural(A.vista.length, 'incidencia')}${sinRev ? ' · ' + sinRev + ' sin revisar' : ''}${asigDatos.error ? ' · ' + esc(asigDatos.error) : ''}</span>
      ${sinRev ? '<button class="btn sm" onclick="asigRevisarTodas()">Marcar todas revisadas</button>' : ''}</div>
    ${A.vista.length ? `<div class="as-list">${A.vista.map(asigFila).join('')}</div>` : `<div class="empty">${sinFiltro === 'mia' && A.todas.length ? `<h2>Nada asignado en tu zona</h2><div>${plural(A.todas.length, 'incidencia')} en otras zonas.</div>` : 'Todavía no ha salido ninguna de Sin asignar en este periodo.'}</div>`}`;
}
function renderSin() {
  const root = document.getElementById('viewSin');
  const L = sinListas(true);
  if (sinVista === 'asig') asigCargar();
  const A = asigDatos ? asigListas() : null;
  const lista = sinVista === 'buzon' ? L.buzon : (sinFiltro === 'mia' ? L.mias : L.pend);
  root.innerHTML = `<div class="dia-top"><h1>Sin asignar</h1>
      <div class="acts">${dspChipsHtml('renderSin()')}<span class="seg mini">${[['pend', `Pendientes · ${L.pend.length}`], ['buzon', `Buzón · ${L.buzon.length}`], ['asig', `Asignadas${A && A.pendHoy ? ' · ' + A.pendHoy : ''}`]].map(([v, l]) => `<button class="segb${sinVista === v ? ' on' : ''}" onclick="sinVista='${v}';renderSin()">${l}</button>`).join('')}</span>
      ${sinVista !== 'buzon' ? `<span class="seg mini">${[['mia', sinVista === 'asig' ? 'Mi zona' : `Mi zona · ${L.mias.length}`], ['todas', 'Todas las zonas']].map(([v, l]) => `<button class="segb${sinFiltro === v ? ' on' : ''}" onclick="sinFiltro='${v}';renderSin()">${l}</button>`).join('')}</span>` : ''}</div></div>
    <div class="dnote" style="margin:0">${sinVista === 'asig' ? 'Lo que ha salido de «PENDIENTE ASIGNAR»: a qué técnico y para qué día, quién lo asignó y qué proponía el piloto. Márcalo como revisado con ✓.' : 'Visitas en PRESENCIAL que siguen en un operario «PENDIENTE ASIGNAR». Las más urgentes arriba: primero las que caducan antes y, después, las más antiguas. Al asignarse pasan a «Asignadas».'}</div>
    ${sinVista === 'asig' ? asigHtml() : !poolCargado ? '<div class="empty">Esperando la próxima actualización de ATGO.</div>'
      : lista.length ? `${sinAsignables().length ? '<div class="sa-barra" id="saBarra"></div>' : ''}<div class="sa-list">${lista.map(r => sinFila(r, sinVista === 'buzon')).join('')}</div>`
      : `<div class="empty">${sinVista === 'buzon' ? 'El buzón está vacío.'
          : sinFiltro === 'mia' && L.pend.length ? `<h2>Ninguna pendiente en tu zona</h2><div>Hay ${plural(L.pend.length, 'visita')} sin asignar en otras zonas.</div><div class="acts" style="justify-content:center;margin-top:10px"><button class="btn" onclick="sinFiltro='todas';renderSin()">Ver todas las zonas</button></div>`
          : 'No hay visitas pendientes de asignar en ninguna zona.'}</div>`}
    ${poolCargado ? `<div class="dnote">Actualizado ${esc(syncUltima ? cuando(syncUltima) : '—')} · ${plural(poolRows.length, 'visita')} sin asignar en toda España.</div>` : ''}`;
  renderSinBarra();
}
async function asignarSin(key) {
  const r = ticketDe(key); if (!r) return;
  // Misma confirmación y guardado que la asignación masiva (una sola pieza para todo)
  const op = document.getElementById('sa-op-' + key).value, fEl = document.getElementById('sa-f-' + key), f = fEl ? fEl.value : '';
  if (!op) { toast('Elige el técnico'); return; }
  const res = await asignarLote([{ key, codOpe: op, ...(f ? { fechaVisita: f } : {}) }], 'Asignar en ATGO');
  if (res && res.okKeys.length) quitarDeSinAsignar(res.okKeys);
}
// Tras asignar (desde Sin asignar o arrastrando en Planificación) desaparece al momento, sin esperar a ATGO
function quitarDeSinAsignar(keys) {
  const ok = new Set(keys); if (!ok.size) return;
  poolRows = poolRows.filter(x => !ok.has(tkey(x))); ok.forEach(k => delete sinElec[k]);
  updateSinBadge();
  if (document.getElementById('viewSin').style.display !== 'none') renderSin();
  if (document.getElementById('viewSem').style.display !== 'none') renderSemana();
}

// ===== Sin asignar olvidadas: de tu zona y con más de X horas sin técnico (aviso en ajustes.js) =====
const OLVIDO_KEY = 'dispatcher_olvidos_v1';
function horasOlvido() { return Math.max(1, Number(tecCfg.olvidoHoras) || 4); }
function horasSinAsignar(r) { const d = registro(r); return d ? (Date.now() - d.getTime()) / 3600000 : 0; }
function olvidada(r) { return esMiZonaPool(r) && !buzon[tkey(r)] && horasSinAsignar(r) >= horasOlvido(); }
function olvidoBadge(r) {
  if (!olvidada(r)) return '';
  const h = horasSinAsignar(r), t = h >= 48 ? Math.floor(h / 24) + ' d' : Math.floor(h) + ' h';
  return `<span class="olv" title="Lleva ${esc(t)} sin técnico (aviso a partir de ${horasOlvido()} h)">⏰ ${esc(t)}</span>`;
}

// ===== Vigilancia de la sincronización =====
let syncUltima = 0, syncAvisado = false;
function marcarSync(m) { if (m && !m.partial && m.at) { syncUltima = m.at; syncAvisado = !!m.desdeCache; renderSyncAviso(); } }   // con datos guardados no se manda aviso de Windows
function renderSyncAviso() {
  const el = document.getElementById('syncAviso'); if (!el || (typeof caidaSeguida !== 'undefined' && caidaSeguida)) return;   // aviso de carga sospechosa a la vista
  if (typeof perfilEsperando !== 'undefined' && perfilEsperando) {
    el.hidden = false; el.className = 'sync-aviso cargando';
    el.innerHTML = `⏳ Cargando los técnicos de ${esc(PERFIL)}… (unos segundos; necesita la pestaña de ATGO abierta)`;
    return;
  }
  el.className = 'sync-aviso';
  if (typeof syncVieja !== 'undefined' && syncVieja) {
    el.hidden = false;
    el.innerHTML = syncVieja === 'app'
      ? `${ico('alerta')} Despacho no está actualizado (la pestaña de ATGO ya tiene la versión nueva) <button class="btn sm" onclick="actualizarDespacho()">Actualizar Despacho</button>`
      : `${ico('alerta')} La sincronización de ATGO está anticuada: ${puenteAtgo ? 'se actualizará sola en unos minutos; si sigue este aviso, instala la última extensión (Ajustes › General)' : 'recarga su pestaña (F5)'} <button class="btn sm" onclick="abrirAtgo()">Ir a ATGO</button>`;
    return;
  }
  if (typeof otraAtgoCaducada !== 'undefined' && otraAtgoCaducada && Date.now() - otraAtgoCaducada < 3 * 60000) {
    el.hidden = false;
    el.innerHTML = `${ico('alerta')} Hay otra pestaña de ATGO con la sesión caducada o con error. Ciérrala (o inicia sesión en ella) para que no interfiera <button class="btn sm" onclick="forzarAtgo()">Forzar reconexión</button>`;
    return;
  }
  const viejo = source === 'atgo' && syncUltima && Date.now() - syncUltima > SYNC_AVISO_MIN * 60000;
  el.hidden = !viejo;
  if (viejo) el.innerHTML = `${ico('alerta')} ATGO sin actualizar desde las ${esc(hhmm(syncUltima))} <button class="btn sm" onclick="abrirAtgo()">Abrir ATGO</button><button class="btn sm pri" onclick="forzarAtgo()" title="Recarga ATGO desde cero y rehace la conexión">Forzar reconexión</button>`;
  if (viejo && !syncAvisado) { syncAvisado = true; notificarLista([{ num: '—', op: 'ATGO', a: 'Lleva más de ' + SYNC_AVISO_MIN + ' min sin actualizar: revisa la pestaña de ATGO o la sesión' }]); }
}
setInterval(renderSyncAviso, 60000);

// ===== Avisos de comentarios nuevos en el hilo (técnicos) =====
// Se llama desde recibirHilos antes de guardar el hilo nuevo.
function detectarComentarios(key, prev, nuevo) {
  if (!prev || !nuevo) return;
  const maxPrev = Math.max(0, ...prev.items.map(i => i.ts || 0));
  const disp = dispatcherOps();
  const nuevos = nuevo.items.filter(i => (i.ts || 0) > maxPrev && i.t && !HILO_SISTEMA.some(re => re.test(i.t.trim())) && !disp.includes(cleanInitials(i.u)) && !/administrador/i.test(i.u));
  if (!nuevos.length) return;
  const r = ticketDe(key) || {};
  const evs = nuevos.map(i => ({ id: hash('com' + key + i.ts), ts: Date.now(), key, num: r.num || key, tipo: 'comentario', de: '', a: i.t.replace(/\s+/g, ' ').slice(0, 200), op: cleanInitials(i.u), tec: cleanInitials(r.operario || ''), autor: nombreCorto(i.n, i.u), sede: r.descSede || '', cli: r.descCliente || '', f: r.fVisita || '', visto: false }));
  eventos = [...evs, ...eventos].slice(0, 600); lsSet(EVT_KEY, eventos);
  if (avisos.comentarios !== false) notificarLista(eventosPerfil(evs).map(e => ({ num: e.num, op: e.op, a: 'Comentario: ' + e.a.slice(0, 120) })));
  updateDiaBadge();
}

// ===== Respuestas rápidas para el hilo =====
const FRASES_DEF = ['Material enviado a GLS. Recógelo antes de ir.', 'Contacta con el encargado antes de acudir.', 'Visita confirmada con el cliente para el {fecha}.', 'Por favor, finaliza el ticket en ATGO al terminar.', 'Cliente ilocalizable: reintenta mañana y deja comentario.'];
function frases() { return Array.isArray(tecCfg.frases) ? tecCfg.frases : FRASES_DEF; }
let frasesEdit = false;
function frasesHtml(r) {
  const v = { tecnico: nombreTecnico(r) || r.operario || '', fecha: r.fVisita || '', num: r.num || '', sede: r.descSede || '' };
  if (frasesEdit) return `<ul class="fr-edit">${frases().map((f, i) => `<li><input value="${esc(f)}" oninput="setFrase(${i}, this.value)"><button class="iconbtn" onclick="delFrase(${i})" title="Quitar">✕</button></li>`).join('')}
    <li><input id="frNueva" placeholder="Nueva respuesta (campos: {tecnico} {fecha} {num} {sede})" onkeydown="if(event.key==='Enter')addFrase()"><button class="iconbtn" onclick="addFrase()">+</button></li>
    <li><button class="btn sm" onclick="frasesEdit=false;renderFicha()">Listo</button></li></ul>`;
  return `<div class="fr">${frases().map(f => `<button class="chip sm" title="${esc(f)}" onclick="usarFrase(this)" data-t="${esc(rellenar(f, v))}">${esc(rellenar(f, v).slice(0, 34))}${f.length > 34 ? '…' : ''}</button>`).join('')}<button class="chip sm" onclick="frasesEdit=true;renderFicha()" title="Editar respuestas rápidas">✎</button></div>`;
}
function usarFrase(b) { const ta = document.getElementById('edCom'); if (!ta) return; ta.value = (ta.value ? ta.value.trim() + ' ' : '') + b.dataset.t; ta.focus(); }
function setFrase(i, t) { const l = frases().slice(); l[i] = t; tecCfg.frases = l; saveTec(); }
function delFrase(i) { const l = frases().slice(); l.splice(i, 1); tecCfg.frases = l; saveTec(); renderFicha(); }
function addFrase() { const el = document.getElementById('frNueva'); const t = (el && el.value || '').trim(); if (!t) return; tecCfg.frases = [...frases(), t]; saveTec(); renderFicha(); }

// ===== Duración de las visitas y carga en horas =====
// 1) Lo que diga el hilo del ticket: "duración estimada 2 h", "despliegue de 7 a 15 horas", "jornada completa"…
// 2) Si no, lo que han durado de verdad visitas de la misma sede (2+) o del mismo tipo (3+):
//    "El usuario X ha iniciado el ticket" → "El usuario X ha finalizado el ticket", mismo técnico y día.
// 3) Sin datos no se estima nada: solo cuenta la hora de inicio.
Object.keys(duraciones).forEach(k => { if (!('sede' in duraciones[k])) delete duraciones[k]; });   // datos del cálculo antiguo (mezclaba usuarios)
function registrarDuraciones(key) {
  const h = hilos[key], r = ticketDe(key); if (!h || !r) return;
  const it = h.items.slice().sort((a, b) => a.ts - b.ts);
  const ini = {}; let cambio = false;
  it.forEach(i => {
    const m = /el usuario (\S+) ha (iniciado|finalizado) el ticket/i.exec(i.t || ''); if (!m) return;
    const u = cleanInitials(m[1]);
    if (/^inic/i.test(m[2])) { if (!ini[u]) ini[u] = i.ts; return; }   // varios "iniciado" seguidos: cuenta el primero
    const a = ini[u]; delete ini[u];
    if (!a || !TODOS_OPS.includes(u) || isoHoy(new Date(a)) !== isoHoy(new Date(i.ts))) return;   // solo técnicos de campo, mismo día
    const min = Math.round((i.ts - a) / 60000);
    if (min >= 5 && min <= 600) { duraciones[key + '@' + a] = { op: u, tipo: norm(r.tipo || ''), sede: sedeKey(r), min, ts: i.ts }; cambio = true; }
  });
  if (cambio) {
    Object.keys(duraciones).forEach(k => { if (Date.now() - duraciones[k].ts > 90 * 86400000) delete duraciones[k]; });
    lsSet(DUR_KEY, duraciones);
  }
}
function mediana(a) { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); }
const DUR_CTX = /(duraci|durar|tardar|estimad|aprox|previst|se preve|necesit|requier|intervenci|trabajo|despliegue|montaje|instalaci|ocupar|estara)/;
const NUM_PAL = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8 };
// Minutos que indica un texto, o null. Solo frases con contexto de duración (evita "llamar en 15 minutos").
function minutosTexto(t) {
  for (const fr of norm(t).split(/[.;\n]+/)) {
    if (/jornada completa|toda la jornada/.test(fr)) return 480;
    if (!DUR_CTX.test(fr)) continue;
    // Franja: "de 7 a 15 horas", "de 9:00 a 13:30", "de 9h a 14h"
    let m = /\bde (\d{1,2})(?:[:.h](\d{2}))?\s*h?\s+a\s+(\d{1,2})(?:[:.h](\d{2}))?\s*(h\b|horas?|hrs?)?/.exec(fr);
    if (m && (m[5] || (m[2] && m[4]))) { const d = (+m[3] * 60 + +(m[4] || 0)) - (+m[1] * 60 + +(m[2] || 0)); if (d >= 15 && d <= 720) return d; }
    if (/todo el dia/.test(fr)) return 480;
    if (/toda la manana/.test(fr)) return 300;
    if (/toda la tarde/.test(fr)) return 240;
    if (/hora y media/.test(fr)) return 90;
    if (/media hora/.test(fr)) return 30;
    // Duración suelta: "2 h", "unas 3 horas", "90 minutos". No vale una hora del día ("a las 9 horas", "10:00 horas")
    for (const m2 of fr.matchAll(/(\d+(?:[.,]\d+)?|\bun|\buna|\bdos|\btres|\bcuatro|\bcinco|\bseis|\bsiete|\bocho)\s*(h\b|hrs?\b|horas?|min\b|mins\b|minutos)/g)) {
      const antes = fr.slice(0, m2.index);
      if (/(\ben|dentro de|hace|cada|las|sobre la|desde la|hasta la)\s*$|[:.]$/.test(antes)) continue;
      const w = m2[1].trim(), n = NUM_PAL[w] || parseFloat(w.replace(',', '.')), d = Math.round(/^m/.test(m2[2]) ? n : n * 60);
      if (d >= 10 && d <= 720) return d;
    }
  }
  return null;
}
let durHiloCache = {};
function duracionHilo(key) {
  const u = hiloUtil(key); if (!u) return null;
  const c = durHiloCache[key]; if (c && c.at === u.at) return c.v;
  let v = null;
  for (const i of u.utiles.slice().reverse()) { const min = minutosTexto(i.tn); if (min) { v = { min, src: 'hilo', texto: i.tn }; break; } }   // manda el comentario más reciente
  durHiloCache[key] = { at: u.at, v }; return v;
}
// { min, src: 'hilo' | 'sede' | 'tipo', texto?, n? } o null si no se sabe
function duracionInfo(r) {
  const h = duracionHilo(tkey(r)); if (h) return h;
  const d = Object.values(duraciones), sk = sedeKey(r), tipo = norm(r.tipo || '');
  const sede = r.descSede ? d.filter(x => x.sede === sk).map(x => x.min) : [];
  if (sede.length >= 2) return { min: mediana(sede), src: 'sede', n: sede.length };
  const porTipo = tipo ? d.filter(x => x.tipo === tipo).map(x => x.min) : [];
  if (porTipo.length >= 3) return { min: mediana(porTipo), src: 'tipo', n: porTipo.length };
  return null;
}
function estimarMin(r) { const d = duracionInfo(r); return d ? d.min : null; }
function duracionTexto(r) {
  const d = duracionInfo(r); if (!d) return 'Sin estimar: el hilo no indica cuánto dura';
  return '≈ ' + fmtMin(d.min) + (d.src === 'hilo' ? ' · según el hilo' : d.src === 'sede' ? ` · lo que duraron ${d.n} visitas a esta sede` : ` · lo que duran las visitas de este tipo (${d.n})`);
}
function cargaInfo(op, f) {
  const vis = rows.filter(x => esPresencial(x) && x.fVisita === f && x.operario === op);
  let min = 0, sin = 0; vis.forEach(x => { const m = estimarMin(x); if (m) min += m; else sin++; });
  return { min, sin, n: vis.length };
}
function cargaMin(op, f) { return cargaInfo(op, f).min; }
function fmtMin(m) { const h = Math.floor(m / 60), mm = m % 60; return h ? h + ' h' + (mm ? ' ' + String(mm).padStart(2, '0') : '') : mm + ' min'; }
function cargaHtml(op, f) {
  const c = cargaInfo(op, f); if (!c.min) return c.sin ? `<span class="ch-h" title="El hilo no indica cuánto duran: solo cuenta la hora de inicio">${plural(c.sin, 'visita')} sin estimar</span>` : '';
  return `<span class="ch-h${c.min > JORNADA_MIN ? ' over' : ''}" title="Según el hilo de cada ticket o lo que han durado visitas parecidas${c.sin ? '. ' + plural(c.sin, 'visita') + ' sin estimar' : ''}">≈ ${fmtMin(c.min)}${c.sin ? ' + ' + c.sin + ' s/e' : ''} de ${JORNADA_MIN / 60} h</span>`;
}

// ===== Conflictos de planificación =====
// Conflictos SEDE-TÉCNICOS (Mi día): una misma sede o dirección con incidencias en PRESENCIAL de dos técnicos distintos.
// Dos tickets van juntos si coincide la sede o la dirección. Primero los que coinciden el mismo día; después, por fecha de visita.
function conflictosSede() {
  const disp = ZONAS_BASE.filter(z => z.dispatcher).flatMap(z => z.ops);
  const l = rows.filter(r => { const op = cleanInitials(r.operario); return esPresencial(r) && op && !/^XXX/.test(op) && !disp.includes(op) && ((r.descSede || '').trim() || (r.domicilio || '').trim()); });
  const padre = l.map((_, i) => i), raiz = i => padre[i] === i ? i : (padre[i] = raiz(padre[i])), visto = {};
  l.forEach((r, i) => [(r.descSede || '').trim() && 's:' + sedeKey(r), (r.domicilio || '').trim() && 'd:' + norm(r.domicilio)].filter(Boolean).forEach(k => { if (k in visto) padre[raiz(i)] = raiz(visto[k]); else visto[k] = i; }));
  const grupos = new Map(); l.forEach((r, i) => { const k = raiz(i); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(r); });
  const orden = f => f ? f.split('/').reverse().join('') : '99999999';
  return [...grupos.values()].map(g => {
    const ops = [...new Set(g.map(r => cleanInitials(r.operario)))], porDia = {};
    g.forEach(r => { if (r.fVisita) (porDia[r.fVisita] = porDia[r.fVisita] || new Set()).add(cleanInitials(r.operario)); });
    const tickets = g.slice().sort((a, b) => orden(a.fVisita).localeCompare(orden(b.fVisita)) || horaMin(a.desdeHora) - horaMin(b.desdeHora));
    return { ops, tickets, mismoDia: Object.keys(porDia).filter(f => porDia[f].size > 1).sort((a, b) => orden(a).localeCompare(orden(b))) };
  }).filter(c => c.ops.length > 1).sort((a, b) => (b.mismoDia.length ? 1 : 0) - (a.mismoDia.length ? 1 : 0) || orden(a.mismoDia[0] || a.tickets[0].fVisita).localeCompare(orden(b.mismoDia[0] || b.tickets[0].fVisita)));
}
function conflictosSedeHtml(lista) {
  if (!lista.length) return '<div class="dempty">Ninguna sede tiene incidencias en PRESENCIAL con dos técnicos distintos.</div>';
  return `<div class="cs-l">${lista.map(c => { const r0 = c.tickets[0]; return `<div class="cs-g${c.mismoDia.length ? ' dia' : ''}">
    <div class="cs-h"><b>${esc(r0.descSede || r0.domicilio)}</b><span class="cs-ops">${c.ops.map(op => `<i style="--c:${colorTec(op)}">${esc(op)}</i>`).join('')}</span>${c.mismoDia.length ? `<em>Mismo día · ${esc(c.mismoDia.map(f => f.slice(0, 5)).join(', '))}</em>` : ''}</div>
    <small>${esc([r0.descCliente, r0.domicilio].filter(Boolean).join(' · '))}</small>
    <ul class="tlist">${c.tickets.map(r => ticketLi(r, esc(r.fVisita ? r.fVisita.slice(0, 5) + (r.desdeHora ? ' ' + r.desdeHora : '') : 'Sin fecha'), c.mismoDia.includes(r.fVisita) ? 'due' : '')).join('')}</ul></div>`; }).join('')}</div>`;
}
function mismoSitio(a, b) { return (!!(a.descSede || '').trim() && sedeKey(a) === sedeKey(b)) || (!!(a.domicilio || '').trim() && norm(a.domicilio) === norm(b.domicilio)); }
function conflictos(f) {
  const out = [];
  TECNICOS.forEach(op => {
    const vis = sortByHora(rows.filter(x => esPresencial(x) && x.fVisita === f && x.operario === op));
    if (!vis.length) return;
    const tot = vis.reduce((s, x) => s + (estimarMin(x) || 0), 0);
    if (tot > JORNADA_MIN) out.push({ op, tipo: 'sobrecarga', texto: `${fmtMin(tot)} estimadas (más de ${JORNADA_MIN / 60} h)`, keys: vis.map(tkey) });
    const con = vis.filter(x => x.desdeHora).map(x => { const a = horaMin(x.desdeHora), b = x.hastaHora ? horaMin(x.hastaHora) : a + (estimarMin(x) || 1); return { x, a, b }; });
    for (let i = 0; i < con.length; i++) for (let j = i + 1; j < con.length; j++) {
      if (mismoSitio(con[i].x, con[j].x)) continue;   // misma sede o dirección: el técnico hace las dos en la misma visita, no es un solape
      if (con[j].a < con[i].b && con[i].a < con[j].b && !con[i].x.hastaHora && !con[j].x.hastaHora || (con[i].x.hastaHora && con[j].x.hastaHora && con[j].a < con[i].b && con[i].a < con[j].b && con[i].b - con[i].a < 180 && con[j].b - con[j].a < 180))
        out.push({ op, tipo: 'solape', texto: `${con[i].x.desdeHora} (Nº ${con[i].x.num}) se solapa con ${con[j].x.desdeHora} (Nº ${con[j].x.num})`, keys: [tkey(con[i].x), tkey(con[j].x)] });
    }
    if (tecCfg.rutaGls !== false) con.filter(c => c.a >= 9 * 60 && c.a < 10 * 60).forEach(c => out.push({ op, tipo: 'gls', texto: `cita a las ${c.x.desdeHora} (Nº ${c.x.num}) en la franja de recogida en GLS`, keys: [tkey(c.x)] }));
  });
  return out;
}

// ===== Reincidencias: el MISMO EQUIPO vuelve a fallar en 10 días =====
// En hipers y almacenes grandes se abren avisos casi a diario: contar por sede no sirve. Se identifica el equipo:
//  1. «IT12345» en el texto del ticket (balanzas) o el elemento de ATGO (codElemento, el «código IT»);
//  2. «caja 131» en el texto, con el aparato si se nombra (impresora, escáner/pistola, cajón, datáfono…).
// Si no se puede saber el equipo, no hay marca.
const REINC_DIAS = 10;
const EQUIPO_PAL = [[/pistola|esc[aá]ner|lector/i, 'escáner'], [/impresora|ticketera/i, 'impresora'], [/caj[oó]n/i, 'cajón'], [/dat[aá]fono|pin ?pad|pinpad/i, 'datáfono'], [/pantalla|visor|monitor|t[aá]ctil/i, 'pantalla'], [/teclado/i, 'teclado'], [/balanza|b[aá]scula/i, 'balanza']];
function sedeKey(r) { return norm((r.descCliente || r.cli || '') + '|' + (r.descSede || r.sede || '')); }
function equipoDe(texto, elemento) {
  const t = String(texto || '');
  const it = /\bIT[\s-]?(\d{3,})\b/i.exec(t);
  if (it) return { id: 'IT' + it[1], txt: 'IT' + it[1] };
  const el = String(elemento || '').trim().toUpperCase().replace(/^IT[\s-]?/, '');
  const caja = /\bcaja\s*(?:n[ºo°.]*\s*)?(\d{1,4})\b/i.exec(t);
  if (caja) { const d = EQUIPO_PAL.find(([re]) => re.test(t)); return { id: 'CAJA' + caja[1] + (d ? '|' + d[1] : ''), txt: 'caja ' + caja[1] + (d ? ' · ' + d[1] : '') }; }
  if (el && el !== 'NULL') return { id: 'IT' + el, txt: (/^\d+$/.test(el) ? 'IT' : '') + el };
  return null;
}
function reincidencias() {
  const lim = Date.now() - 2 * REINC_DIAS * 86400000, m = {};
  const add = (sede, eq, info) => { if (!eq || !info.ts || info.ts < lim) return; const k = sede + '#' + eq.id; (m[k] = m[k] || new Map()).set(info.key, { ...info, eq: eq.txt }); };
  [...rows, ...poolRows].forEach(r => { const d = registro(r), k = tkey(r); add(sedeKey(r), equipoDe((typeof motivoTexto === 'function' ? motivoTexto(k) : '') + ' ' + (r.referencia || ''), r.elemento), { key: k, num: r.num, ts: d && d.getTime(), estado: r.estado }); });
  Object.values(cerradas).forEach(c => add(sedeKey(c), equipoDe((c.motivo || '') + ' ' + (c.ref || ''), c.elemento), { key: c.key, num: c.num, ts: c.reg || c.ts, cerrada: c.ts, estado: c.estado }));
  // Cada ticket con los demás del mismo equipo abiertos a menos de 10 días del suyo
  const idx = {};
  Object.values(m).forEach(x => { const l = [...x.values()]; if (l.length < 2) return; l.forEach(t => { const otros = l.filter(o => o.key !== t.key && Math.abs(o.ts - t.ts) <= REINC_DIAS * 86400000); if (otros.length) idx[t.key] = { eq: t.eq, otros }; }); });
  return idx;
}
let reincCache = { at: 0, idx: {} };
function reincDe(r) {
  if (Date.now() - reincCache.at > 30000) reincCache = { at: Date.now(), idx: reincidencias() };
  return reincCache.idx[tkey(r)] || null;
}
function reincBadge(r) {
  const x = reincDe(r); if (!x) return '';
  const fd = ts => new Date(ts).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' });
  const t = `El mismo equipo (${x.eq}) ha fallado ${x.otros.length + 1} veces en ${REINC_DIAS} días: ` + x.otros.map(o => `Nº ${o.num} del ${fd(o.ts)}${o.cerrada ? ' (cerrado el ' + fd(o.cerrada) + ')' : ''}`).join(' · ');
  return `<span class="reinc" title="${esc(t)}">${ico('repetir')} ${esc(x.eq)}</span>`;
}

// ===== Planificación en bloque (secuencial: cada uno se guarda y se comprueba por separado) =====
let loteEnCurso = false;
const LOTE_MAX = 200;   // lo mismo que acepta atgo-sync.js en un mensaje
async function asignarLote(items, titulo) {
  if (loteEnCurso || !items.length) return;
  if (items.length > LOTE_MAX) { toast(`Máximo ${LOTE_MAX} cambios a la vez: has marcado ${items.length}`); return; }
  // Aviso si otro técnico ya tiene abierta una incidencia de esa sede
  const ausLote = (op, f, r) => { const d = f ? new Date(f + 'T12:00') : new Date(), parc = op && ausenciaParcial(op, d), tras = f && r && r.key && visitaTrasCaducar(r, f); return (tras ? ` <span class="sede-aviso warn">${ico('reloj')} caduca antes de esa fecha</span>` : '') + (parc ? ` <span class="sede-aviso warn">${ico('ausente')} ${esc(op)} no está por la ${parc.p === 'm' ? 'mañana' : 'tarde'}</span>` : '') + (op && noDisponible(op, d) ? ` <span class="sede-aviso warn">${ico('ausente')} ${esc(op)} ${esc(ausenciaTexto(op, d))}</span>` : ''); };
  // …y si otra incidencia de esa sede ya tiene visita otro día (o esta va sin fecha)
  const sedeLote = (r, op, f) => {
    const ms = mismaSede(r), ops = Object.keys(ms), vis = sedeVisitas(r), v = vis[0];
    return (ops.length && op && !ops.includes(op) ? ` <span class="sede-aviso warn" title="${esc(ops.map(o => mismaSedeTexto(o, ms[o])).join('\n'))}">${ico('pin')} ${esc(ops.join(', '))}</span>` : '')
      + (v && !vis.some(x => x.iso === f) ? ` <span class="sede-aviso${f ? ' warn' : ''}" title="${esc('Otra incidencia de esta sede ya tiene visita:' + sedeVisitasTexto(vis) + '\nMejor el mismo día.')}">${ico('pin')} ${esc(v.op)} va el ${esc(v.f)}</span>` : '');
  };
  const ok = await confirmar(`<b>${esc(titulo || 'Planificar en ATGO')}</b><p>${plural(items.length, 'ticket')}:</p>
    <table class="md-tab">${items.slice(0, 25).map(it => { const r = ticketDe(it.key) || {}; return `<tr><td>Nº ${esc(r.num || it.key)}</td><td><span>${esc(r.operario || '')}${r.fVisita ? ' · ' + esc(r.fVisita) : ''}</span> → <b>${esc(it.codOpe || r.operario)}${it.fechaVisita ? ' · ' + esc(it.fechaVisita.split('-').reverse().join('/')) : ''}</b>${sedeLote(r, it.codOpe, it.fechaVisita)}${ausLote(it.codOpe, it.fechaVisita, r)}</td></tr>`; }).join('')}${items.length > 25 ? `<tr><td colspan="2">…y ${items.length - 25} más</td></tr>` : ''}</table>
    <p class="hint">${items.length > 1 && puedeLote() ? 'Se guardan de 4 en 4' : 'Se guardan uno a uno'}, comprobando cada ficha campo a campo. Si alguno falla, los demás siguen.</p>`, 'Guardar ' + plural(items.length, 'cambio'));
  if (!ok) return;
  loteEnCurso = true;
  const enLote = items.length > 1;   // «Deshacer» solo tiene sentido para una asignación suelta
  let bien = 0; const mal = [], okKeys = [];
  const datosDe = (it, r) => ({ ...(it.codOpe && it.codOpe !== cleanInitials(r.operario) ? { codOpe: it.codOpe } : {}), ...(it.fechaVisita ? { fechaVisita: it.fechaVisita } : {}), ...(enLote ? { sinDeshacer: true } : {}), resumen: `${r.operario || ''} → ${it.codOpe || r.operario}${it.fechaVisita ? ' · ' + it.fechaVisita.split('-').reverse().join('/') : ''}` });
  if (enLote && puedeLote()) {
    // Todo de una vez: ATGO guarda 4 a la vez y la lista se recarga una sola vez al final
    const nums = items.map(it => (ticketDe(it.key) || {}).num || it.key);
    let hechos = 0; toast(`Guardando ${items.length} en ATGO (4 a la vez)…`);
    const res = await enviarLoteAtgo(items.map(it => ({ key: it.key, datos: datosDe(it, ticketDe(it.key) || {}) })), () => { hechos++; toast(`Guardando en ATGO… ${hechos}/${items.length}`); });
    res.forEach((x, i) => { if (x && x.ok) { bien++; okKeys.push(items[i].key); } else mal.push(nums[i] + ': ' + ((x && x.error) || 'sin respuesta')); });
  } else for (let i = 0; i < items.length; i++) {
    const it = items[i], r = ticketDe(it.key) || {};
    toast(`Guardando ${i + 1}/${items.length} en ATGO…`);
    const res = await enviarEdicion('asignar', it.key, datosDe(it, r));
    if (res && res.ok) { bien++; okKeys.push(it.key); } else mal.push((r.num || it.key) + ': ' + ((res && res.error) || 'sin respuesta'));
    // Sin pestaña de ATGO o con la sesión caducada no tiene sentido seguir: el resto ni se intenta
    if (res && res.sinAtgo && i < items.length - 1) { items.slice(i + 1).forEach(x => mal.push((((ticketDe(x.key) || {}).num) || x.key) + ': no se intentó (' + res.error + ')')); break; }
  }
  loteEnCurso = false;
  seleccion.clear();
  if (enLote) toast(`${bien}/${items.length} guardados en ATGO${mal.length ? ' · fallaron ' + mal.length : ''}`);
  if (mal.length) confirmar(`<b>No se guardaron ${mal.length}</b><ul>${mal.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${mal.some(x => /sesi[oó]n|pestaña de ATGO|no ha respondido/i.test(x)) ? '<p class="hint">Si ATGO funciona con normalidad, cierra las pestañas de ATGO antiguas o pulsa <button class="btn sm" onclick="cerrarModal();forzarAtgo()">Forzar reconexión</button> y repítelo.</p>' : ''}`, 'Entendido');
  refreshVisible(); if (document.getElementById('viewSem').style.display !== 'none') renderSemana();
  return { bien, okKeys, mal };
}

// ===== Replanificar visitas vencidas =====
function propuestaVencida(r) {
  const s = sugerirTecnico(r, nextWorkday()); if (!s || !s.lista.length) return null;
  return { key: tkey(r), codOpe: s.lista[0].op, fechaVisita: isoHoy(nextWorkday()) };
}
function replanificarVencidas() {
  const items = sinPlanificar().vencidas.map(propuestaVencida).filter(Boolean);
  if (!items.length) { toast('No hay visitas vencidas con propuesta'); return; }
  asignarLote(items, 'Replanificar visitas vencidas al ' + diaLargo(nextWorkday()));
}

// ===== Vista Semana: carga por técnico y día, con arrastrar y soltar =====
let semOff = 0, seleccion = new Set(), loteOp = '', loteDia = '';
function diasSemana() {
  const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + (d.getDay() % 6 ? 0 : 7) + semOff * 7);   // sábado y domingo: la semana que viene
  return Array.from({ length: 5 }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() + i); return x; });
}
let semDet = null;   // casilla con el detalle abierto: "OP|yyyy-mm-dd"
let semGrupos = { pool: true, sinF: true, venc: true };
function semPendGrupos() {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const tec = rows.filter(r => esPresencial(r) && TECNICOS.includes(cleanInitials(r.operario)) && enZona(r) && enDsp(r.operario));
  return [
    { id: 'pool', titulo: 'Sin asignar', l: sinListas(true).mias.filter(r => !zonaSel || zonaPool(r) === zonaSel) },
    { id: 'venc', titulo: 'Vencidas', l: tec.filter(r => r.fVisita && parseEs(r.fVisita) < hoy) },
    { id: 'sinF', titulo: 'Sin fecha', l: tec.filter(r => !r.fVisita) }
  ];
}
function nivelCarga(m, n) { return !m ? (n ? 'l1' : 'l0') : m > JORNADA_MIN ? 'l3' : m > JORNADA_MIN * 0.75 ? 'l2' : 'l1'; }
// Zonas plegables en Planificación (se recuerda en pliegues con la clave «sem:ZONA»; por defecto, desplegadas)
function semZonaPlegada(n) { return !!pliegues['sem:' + n]; }
function semZona(n) { pliegues['sem:' + n] = !semZonaPlegada(n); lsSet(PLIEGUE_KEY, pliegues); renderSemana(); }
function semZonasTodas(v) { zonasVisibles().forEach(z => { pliegues['sem:' + z.nombre] = v; }); lsSet(PLIEGUE_KEY, pliegues); semDet = null; renderSemana(); }
function renderSemana() {
  const root = document.getElementById('viewSem');
  if (!rows.length && !poolRows.length) { root.innerHTML = `<div class="empty"><h2>Sin incidencias cargadas</h2><div>Abre ATGO (Ajustes › General › Abrir ATGO) y deja su pestaña abierta: la semana se llena sola.</div></div>`; return; }
  if (!ZONAS_TEC.length) { root.innerHTML = `<div class="empty"><h2>El perfil ${esc(PERFIL)} no tiene técnicos</h2><div>Añádelos en Ajustes › Perfiles.</div></div>`; return; }
  const dias = diasSemana(), act = puedePlanificar();
  const zonas = zonasVisibles();
  const grupos = semPendGrupos(), nPend = grupos.reduce((s, g) => s + g.l.length, 0), nVenc = grupos[1].l.length;
  const fmtD = d => DIAS[d.getDay()].slice(0, 3) + ' ' + d.getDate();
  const confDia = Object.fromEntries(dias.map(d => [isoHoy(d), conflictos(ddmmyyyy(d))]));
  root.innerHTML = `<div class="sem-top">
      <div class="daynav"><button class="iconbtn" onclick="semOff--;semDet=null;renderSemana()" aria-label="Semana anterior">◀</button>
        <span class="day">${esc(dias[0].toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }))} – ${esc(dias[4].toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }))}</span>
        <button class="iconbtn" onclick="semOff++;semDet=null;renderSemana()" aria-label="Semana siguiente">▶</button>
        ${semOff ? '<button class="btn sm ghost" onclick="semOff=0;semDet=null;renderSemana()">Hoy</button>' : ''}</div>
      ${dspChipsHtml('semDet=null;renderSemana()')}<div id="semChips"></div>
      <div class="acts">${nVenc && act ? `<button class="btn sm" onclick="replanificarVencidas()" title="Técnico con menos carga de la zona y el próximo laborable">Replanificar ${nVenc} vencidas</button>` : ''}<button class="btn sm" onclick="abrirMapa(manDate)">Mapa</button></div>
    </div>
    ${act ? '' : '<div class="od-aviso">Para planificar desde aquí, abre ATGO (Ajustes › General) y espera a que conecte.</div>'}
    <div class="sem">
      <aside class="sem-pend">
        <div class="sp-head">Por planificar <b>${nPend}</b></div>
        ${grupos.map(g => g.l.length ? `<div class="sp-g">
          <button class="sp-gh" onclick="semGrupos['${g.id}']=!semGrupos['${g.id}'];renderSemana()"><span class="pl-chev"${semGrupos[g.id] ? '' : ' style="transform:rotate(-90deg)"'}>▾</span>${esc(g.titulo)} <i>${g.l.length}</i></button>
          ${semGrupos[g.id] ? g.l.map(r => `<div class="sp-it${seleccion.has(tkey(r)) ? ' sel' : ''}" draggable="true" data-drag="${esc(tkey(r))}" data-key="${esc(tkey(r))}" title="${esc([r.descSede, r.domicilio, motivoTexto(tkey(r))].filter(Boolean).join(' · '))}">
              <input type="checkbox" ${seleccion.has(tkey(r)) ? 'checked' : ''} onclick="event.stopPropagation();selToggle('${jsq(tkey(r))}',this.checked)" aria-label="Seleccionar">
              <b class="mono">${esc(String(r.num).slice(-5))}</b><span>${esc(r.descSede || r.domicilio || '—')}</span>
              <em>${esc(g.id === 'pool' ? zonaPool(r).split('/')[0] : r.operario)}</em></div>`).join('') : ''}
        </div>` : '').join('') || '<div class="dempty">Todo planificado.</div>'}
        ${seleccion.size ? `<div class="sp-lote"><b>${plural(seleccion.size, 'seleccionado')}</b>
          <div class="sp-lote-f"><select id="loteOp">${TECNICOS.filter(op => !zonaSel || zonaDe(op) === zonaSel).map(op => `<option${op === loteOp ? ' selected' : ''}>${op}</option>`).join('')}</select>
          <select id="loteDia">${dias.map(d => `<option value="${isoHoy(d)}"${isoHoy(d) === loteDia ? ' selected' : ''}>${fmtD(d)}</option>`).join('')}</select></div>
          <div class="acts"><button class="btn sm pri" onclick="loteOp=document.getElementById('loteOp').value;loteDia=document.getElementById('loteDia').value;asignarLote([...seleccion].map(k=>({key:k,codOpe:loteOp,fechaVisita:loteDia})),'Planificación en bloque')">Asignar</button>
          <button class="btn sm ghost" onclick="seleccion.clear();renderSemana()">Cancelar</button></div></div>` : `<div class="sp-hint">Arrastra a un técnico y día, o marca varios.</div>`}
      </aside>
      <div class="sem-main">
        <div class="sem-grid">
          <div class="sg-row sg-head"><div></div>${dias.map(d => { const fe = festivo(d), hoy = isoHoy(d) === isoHoy(); return `<div class="sg-dia${hoy ? ' hoy' : ''}${fe ? ' fest' : ''}" role="button" tabindex="0" onclick="verDia('${isoHoy(d)}')" onkeydown="if(event.key==='Enter')verDia('${isoHoy(d)}')" title="${esc(fe ? 'Festivo: ' + fe : 'Ver el día: técnicos, rutas, WhatsApp y correos')}"><span class="sg-dn">${esc(DIAS[d.getDay()].slice(0, 3))}${hoy ? ' · hoy' : ''}</span><b>${d.getDate()}</b><small>${esc(fe ? 'festivo' : d.toLocaleDateString('es-ES', { month: 'short' }))}</small></div>`; }).join('')}</div>
          ${zonas.map(z => { const pl = semZonaPlegada(z.nombre); return `<button class="sg-zona" onclick="semZona('${jsq(z.nombre)}')" aria-expanded="${!pl}" title="${pl ? 'Desplegar' : 'Plegar'} ${esc(z.nombre)}"><span class="pl-chev"${pl ? ' style="transform:rotate(-90deg)"' : ''}>▾</span>${esc(z.nombre)} <i>${plural(z.ops.length, 'técnico')}</i></button>` + (pl ? `<div class="sg-row sg-zsum"><div class="sg-op">Total</div>${dias.map(d => { const f = ddmmyyyy(d), n = rows.filter(x => esPresencial(x) && x.fVisita === f && z.ops.includes(x.operario)).length, m = z.ops.reduce((t, op) => t + cargaInfo(op, f).min, 0); return `<div class="sg-cell zs" onclick="semZona('${jsq(z.nombre)}')" title="${esc(z.nombre)}: ${plural(n, 'visita')}${m ? ' · ≈ ' + fmtMin(m) : ''}. Pulsa para desplegar">${n ? `<b>${n}</b>${m ? `<small>${esc(fmtMin(m))}</small>` : ''}` : '<span class="lib">·</span>'}</div>`; }).join('')}</div>` : z.ops.map(op => `<div class="sg-row"><div class="sg-op">${esc(op)}</div>${dias.map(d => {
            const f = ddmmyyyy(d), n = rows.filter(x => esPresencial(x) && x.fVisita === f && x.operario === op).length;
            const ci = cargaInfo(op, f), m = ci.min, conf = confDia[isoHoy(d)].filter(c => c.op === op), id = op + '|' + isoHoy(d), tras = rows.filter(x => x.fVisita === f && x.operario === op && tcBadge(x)).length;
            const durTx = m ? '≈ ' + fmtMin(m) + (ci.sin ? ' + ' + ci.sin + ' sin estimar' : '') : 'duración sin estimar';
            const fe = festivo(d, z.nombre) || (vacacionesDe(op, d) ? 'vacaciones de ' + op : '');
            return `<div class="sg-cell ${nivelCarga(m, n)}${semDet === id ? ' on' : ''}${fe ? ' fest' : ''}" data-drop="${esc(id)}" onclick="semDet=semDet==='${jsq(id)}'?null:'${jsq(id)}';renderSemana()" title="${esc((fe ? 'Festivo: ' + fe + '\n' : '') + (n ? plural(n, 'visita') + ' · ' + durTx : 'Libre') + (conf.length ? '\n· ' + conf.map(c => c.texto).join('\n· ') : '') + (tras ? '\n· ' + plural(tras, 'visita') + ' después de caducar' : ''))}">
              ${n ? `<b>${n}</b>${m ? `<small>${esc(fmtMin(m))}${ci.sin ? '+' : ''}</small>` : ''}` : '<span class="lib">·</span>'}${conf.length ? '<i class="cf">' + ico('alerta') + '</i>' : ''}${tras ? '<i class="cf cf-t">' + ico('reloj') + '</i>' : ''}</div>`;
          }).join('')}</div>`).join('')); }).join('')}
        </div>
        <div class="sg-ley"><span><i class="l1"></i>holgado</span><span><i class="l2"></i>más del 75 % de la jornada</span><span><i class="l3"></i>más de ${JORNADA_MIN / 60} h</span><span><i class="cf">${ico('alerta')}</i> conflicto</span><span><i class="cf">${ico('reloj')}</i> visita tras caducar</span></div>
        ${semDet ? semDetalleHtml(semDet) : ''}
      </div>
    </div>`;
  document.getElementById('semChips').appendChild(zoneChips(() => { semDet = null; renderSemana(); }, Object.fromEntries(ZONAS_TEC.map(z => [z.nombre, rows.filter(r => zonaDe(r.operario) === z.nombre && esPresencial(r)).length || '0'])), ZONAS_TEC.filter(z => z.ops.some(op => enDsp(op)))));
}
// ===== Rellenar el día de un técnico =====
// Candidatas: sus incidencias sin fecha o vencidas y las sin asignar de su zona. Primero las de poblaciones a las
// que ya va ese día, después las que caducan antes y, al final, las más antiguas. Se marcan hasta llegar a 6 visitas.
const VISITAS_DIA = 6;
function candidatosDia(op, iso) {
  const f = ddmmyyyy(parseIso(iso)), zona = zonaDe(op), hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const yaVa = new Set(rows.filter(x => esPresencial(x) && x.fVisita === f && x.operario === op).map(poblacionDe).filter(Boolean));
  const suyas = rows.filter(r => esPresencial(r) && cleanInitials(r.operario) === op && (!r.fVisita || parseEs(r.fVisita) < hoy))
    .map(r => ({ r, origen: r.fVisita ? 'vencida ' + r.fVisita.slice(0, 5) : 'sin fecha' }));
  const pool = poolRows.filter(r => !buzon[tkey(r)] && zonaPool(r) === zona).map(r => ({ r, origen: 'sin asignar' }));
  const cad = r => { const c = caducidad(r); return c ? c.ts : Infinity; }, reg = r => { const d = registro(r); return d ? d.getTime() : Infinity; };
  return [...suyas, ...pool].map(x => ({ ...x, junto: yaVa.has(poblacionDe(x.r)) }))
    .sort((a, b) => (b.junto - a.junto) || (cad(a.r) !== cad(b.r) ? (cad(a.r) < cad(b.r) ? -1 : 1) : reg(a.r) - reg(b.r) || 0));
}
function rellenarDia(op, iso) {
  const d = parseIso(iso), f = ddmmyyyy(d), ya = rows.filter(x => esPresencial(x) && x.fVisita === f && x.operario === op).length;
  const l = candidatosDia(op, iso), hueco = Math.max(0, VISITAS_DIA - ya), fe = festivo(d, zonaDe(op));
  const m = document.getElementById('modal');
  m.innerHTML = `<div class="md-box md-camb"><div class="dw-head"><div><div class="dw-num" style="color:var(--ink)">Rellenar el día · ${esc(op)}</div>
      <div class="dw-sub">${esc(diaLargo(d))} · ya tiene ${plural(ya, 'visita')}${fe ? ` · <b style="color:#d9614f">festivo: ${esc(fe)}</b>` : ''} · se proponen hasta ${VISITAS_DIA} en total</div></div>
      <button class="iconbtn" onclick="cerrarModal()" aria-label="Cerrar">✕</button></div>
    ${l.length ? `<div class="rd-l">${l.map((x, i) => `<label class="rd-it"><input type="checkbox" data-k="${esc(tkey(x.r))}" ${i < hueco ? 'checked' : ''}>
        <span class="mono">${esc(String(x.r.num).slice(-5))}</span><span class="rd-s"><b>${esc(x.r.descSede || '—')}</b> · ${esc(x.r.poblacion || x.r.domicilio || '')}</span>
        <span class="rd-o${x.origen === 'sin asignar' ? ' sa' : ''}">${esc(x.origen)}</span>${x.junto ? '<span class="rd-j" title="Ese día ya va a esta población">misma población</span>' : ''}${cadBadge(x.r)}</label>`).join('')}</div>
      <div class="acts" style="justify-content:flex-end"><button class="btn" onclick="cerrarModal()">Cancelar</button><button class="btn pri" onclick="confirmarRelleno('${jsq(op)}','${iso}')">Planificar las marcadas</button></div>`
      : '<div class="dempty">No hay incidencias sin fecha, vencidas ni sin asignar de su zona.</div>'}
  </div>`;
  m.hidden = false;
}
async function confirmarRelleno(op, iso) {
  const keys = [...document.querySelectorAll('#modal .rd-it input:checked')].map(i => i.dataset.k);
  if (!keys.length) { toast('Marca al menos una'); return; }
  cerrarModal();
  const res = await asignarLote(keys.map(key => ({ key, codOpe: op, fechaVisita: iso })), `Planificar ${keys.length} para ${op} · ${iso.split('-').reverse().join('/')}`);
  if (res) { quitarDeSinAsignar(res.okKeys); renderSemana(); }
}
function verDia(iso) { manDate = parseIso(iso); manDate.setHours(12, 0, 0, 0); showTab("man"); }
function semDetalleHtml(id) {
  const [op, iso] = id.split('|'), d = parseIso(iso), f = ddmmyyyy(d);
  const vis = sortByHora(rows.filter(x => esPresencial(x) && x.fVisita === f && x.operario === op));
  const conf = conflictos(f).filter(c => c.op === op);
  return `<div class="sem-det" data-drop="${esc(id)}">
    <div class="sd-h"><b>${esc(op)}</b> · ${esc(diaLargo(d))} · ${vis.length ? plural(vis.length, 'visita') + (cargaMin(op, f) ? ' · ≈ ' + fmtMin(cargaMin(op, f)) : '') : 'libre'}
      ${puedePlanificar() ? `<button class="btn sm" onclick="rellenarDia('${jsq(op)}','${iso}')" title="Propone incidencias sin fecha, vencidas o sin asignar de su zona para este día">Rellenar el día</button>` : ''}${vis.length ? `<button class="btn sm ghost" onclick="abrirRuta('${jsq(op)}','${f}')">Ruta</button>` : ''}<button class="iconbtn sm" onclick="semDet=null;renderSemana()" aria-label="Cerrar">✕</button></div>
    ${conf.map(c => `<div class="sd-conf">${ico('alerta')} ${esc(c.texto)}</div>`).join('')}
    ${vis.length ? vis.map(r => { const e = estimarMin(r); return `<div class="sd-it" draggable="true" data-drag="${esc(tkey(r))}" data-key="${esc(tkey(r))}"><span class="h">${esc(r.desdeHora || '--:--')}</span><b class="mono">${esc(String(r.num).slice(-5))}</b><span>${esc(r.descSede || '')}</span><em title="${esc(duracionTexto(r))}">${e ? '≈ ' + esc(fmtMin(e)) + ' · ' : ''}${esc(r.tipo || '')}</em></div>`; }).join('') : '<div class="dempty">Sin visitas. Arrastra aquí un ticket para planificarlo.</div>'}
    ${vis.length ? '<div class="sp-hint">Arrastra una visita a otra casilla para moverla de técnico o de día.</div>' : ''}
  </div>`;
}
function selToggle(k, on) { on ? seleccion.add(k) : seleccion.delete(k); renderSemana(); }
// Arrastrar y soltar
document.addEventListener('dragstart', e => { const t = e.target.closest && e.target.closest('[data-drag]'); if (!t) return; e.dataTransfer.setData('text/plain', t.dataset.drag); e.dataTransfer.effectAllowed = 'move'; t.classList.add('drag'); });
document.addEventListener('dragend', e => { const t = e.target.closest && e.target.closest('[data-drag]'); if (t) t.classList.remove('drag'); document.querySelectorAll('.sg-cell.over').forEach(c => c.classList.remove('over')); });
document.addEventListener('dragover', e => { const c = e.target.closest && e.target.closest('[data-drop]'); if (!c) return; e.preventDefault(); e.stopPropagation(); document.querySelectorAll('.sg-cell.over').forEach(x => x !== c && x.classList.remove('over')); c.classList.add('over'); }, true);
document.addEventListener('drop', e => {
  const c = e.target.closest && e.target.closest('[data-drop]'); if (!c) return;
  e.preventDefault(); e.stopPropagation(); c.classList.remove('over');
  const key = e.dataTransfer.getData('text/plain'); if (!key) return;
  if (!puedePlanificar()) { toast('Abre ATGO para poder planificar desde aquí'); return; }
  const [op, f] = c.dataset.drop.split('|'), r = ticketDe(key); if (!r) return;
  if (cleanInitials(r.operario) === op && fechaIsoDe(r) === f) return;
  asignarLote([{ key, codOpe: op, fechaVisita: f }], `Planificar Nº ${r.num}`).then(res => { if (res) quitarDeSinAsignar(res.okKeys); });
}, true);

// ===== Secciones plegables de Mi día =====
const PLIEGUE_DEF = { secNov: false, gAhora: false, gPor: false, gRiesgo: false, gPend: false, gEquipo: false, gSeg: false };   // abiertas por defecto; el resto (tareas), plegadas
function plegada(id) { return id in pliegues ? pliegues[id] : !(id in PLIEGUE_DEF); }
function aplicarPliegues(root) {
  root.querySelectorAll('.dsec[id]').forEach(s => {
    s.classList.toggle('cerrada', plegada(s.id));
    const h = s.querySelector('.dsh');
    if (h && !h.querySelector('.pl-chev')) h.insertAdjacentHTML('afterbegin', '<span class="pl-chev">▾</span>');
  });
}
function plegar(id, v) { pliegues[id] = v; lsSet(PLIEGUE_KEY, pliegues); const s = document.getElementById(id); if (s) s.classList.toggle('cerrada', v); }
function plegarTodo(v) { document.querySelectorAll('#viewDia .dsec[id]').forEach(s => { pliegues[s.id] = v; s.classList.toggle('cerrada', v); }); lsSet(PLIEGUE_KEY, pliegues); }
document.addEventListener('click', e => {
  const h = e.target.closest && e.target.closest('#viewDia .dsh');
  if (!h || e.target.closest('button,input,select,a,label')) return;
  const s = h.closest('.dsec[id]'); if (s) plegar(s.id, !s.classList.contains('cerrada'));
}, true);

// ===== Mapa del día (Leaflet + OpenStreetMap) =====
// Las direcciones se convierten en coordenadas con Nominatim (OpenStreetMap), 1 por segundo, y se guardan.
function cargarLeaflet() {
  return cargarLibreria('https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js', () => window.L, 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css');
}
// Todas las búsquedas (mapa y precarga) pasan por una sola cola: como mucho 1 por segundo (límite de Nominatim),
// sin esperar si la anterior fue hace más de un segundo. Lo encontrado (y lo no encontrado) se guarda para siempre.
let geoCola = Promise.resolve(), geoUltima = 0;
function geocodificar(dir) {
  const k = norm(dir); if (k in geoCache) return Promise.resolve(geoCache[k]);
  const p = geoCola.then(async () => {
    if (k in geoCache) return geoCache[k];   // otra búsqueda en cola ya la encontró
    const espera = geoUltima + 1100 - Date.now(); if (espera > 0) await new Promise(r => setTimeout(r, espera));
    geoUltima = Date.now();
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=es,pt&q=' + encodeURIComponent(dir), { headers: { 'Accept-Language': 'es' } });
      const d = await r.json(); geoCache[k] = d && d[0] ? [+d[0].lat, +d[0].lon] : null;
    } catch (e) { return null; }
    lsSet(GEO_KEY, geoCache); return geoCache[k];
  });
  geoCola = p.catch(() => {});
  return p;
}
// ¿Ya se sabe dónde está, sin preguntar a Nominatim?
function situadoYa(r) { const k = norm(direccionMaps(r)); if (geoCache[k]) return true; const pob = norm([r.poblacion, r.provincia].filter(Boolean).join(', ')); return k in geoCache && (!pob || pob in geoCache); }
// Precarga en segundo plano: las visitas de los próximos 7 días, para que el mapa abra ya situado.
// Una sola a la vez, como mucho 150 por sesión, y nunca con el mapa abierto (el mapa tiene prioridad).
let geoPrecargando = false, geoPrecargadas = 0;
async function precargarGeo() {
  if (geoPrecargando || geoPrecargadas >= 150 || !navigator.onLine) return;
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const lim = hoy.getTime() + 7 * 86400000;
  const l = rows.filter(r => { if (!esPresencial(r)) return false; const d = parseEs(r.fVisita); return d && d.getTime() >= hoy.getTime() && d.getTime() < lim; }).filter(r => !situadoYa(r));
  // Para la cercanía (recomendar): la población de las de Sin asignar de tus zonas
  const pobs = [...new Set(poolRows.filter(esMiZonaPool).map(pobTexto))].filter(p => p && !(norm(p) in geoCache));
  if (!l.length && !pobs.length) return;
  geoPrecargando = true;
  try {
    for (const p of pobs) { if (geoPrecargadas >= 150 || document.getElementById('mapa')) break; await geocodificar(p); geoPrecargadas++; }
    for (const r of l) {
      if (geoPrecargadas >= 150 || document.getElementById('mapa')) break;
      await situar(r); geoPrecargadas++;
    }
  } finally { geoPrecargando = false; }
}
const COLORES_MAPA = ['#2f8f87', '#c9862b', '#5b8dd9', '#a97fd1', '#c9527a', '#5ea86f', '#d9614f', '#7a6f5a', '#3b8bba', '#b07d2b'];
// Dirección completa; si Nominatim no la encuentra, la población (se marca como aproximada).
async function situar(r) {
  let ll = await geocodificar(direccionMaps(r));
  if (ll) return { ll, aprox: false };
  const pob = [r.poblacion, r.provincia].filter(Boolean).join(', ');
  if (pob) { ll = await geocodificar(pob); if (ll) return { ll, aprox: true }; }
  return null;
}
// Kilómetros y tiempo de coche entre las visitas (OSRM, servicio gratuito de OpenStreetMap)
const osrmCache = {};
async function distanciaRuta(lls) {
  const k = lls.map(p => p[1].toFixed(5) + ',' + p[0].toFixed(5)).join(';');
  if (k in osrmCache) return osrmCache[k];
  try {
    const r = await fetch('https://router.project-osrm.org/route/v1/driving/' + k + '?overview=false');
    const d = await r.json(), ro = d && d.routes && d.routes[0];
    osrmCache[k] = ro ? { km: Math.round(ro.distance / 1000), min: Math.round(ro.duration / 60) } : null;
  } catch (e) { return null; }
  return osrmCache[k];
}

// Vista general: una burbuja por técnico (visitas de ese día). Al pulsar un técnico se ven TODAS sus
// incidencias: las del día numeradas en orden de ruta y el resto con su fecha. Clic en el mapa: volver.
async function abrirMapa(fecha) {
  const f = ddmmyyyy(fecha || manDate), m = document.getElementById('modal');
  const delOp = op => rows.filter(x => x.operario === op);
  const diaDe = op => paradasRuta(op, f).filter(x => !x.gls);
  const ops = TECNICOS.filter(op => (!zonaSel || zonaDe(op) === zonaSel) && delOp(op).length);
  const color = op => COLORES_MAPA[ops.indexOf(op) % COLORES_MAPA.length];
  m.innerHTML = `<div class="md-box md-mapa"><div class="dw-head"><div><div class="dw-num" style="color:var(--ink)">Mapa · ${esc(diaLargo(parseEs(f)))}</div><div class="dw-sub" id="mapaEst">Cargando…</div></div><button class="iconbtn" onclick="cerrarModal()" aria-label="Cerrar">✕</button></div><div id="mapa"></div><div class="mapa-leg" id="mapaLeg"></div><div class="mapa-nota" id="mapaNota"></div></div>`;
  m.hidden = false;
  const est = t => { const e = document.getElementById('mapaEst'); if (e) e.textContent = t; };
  const nota = h => { const e = document.getElementById('mapaNota'); if (e) e.innerHTML = h; };
  if (!ops.length) { est('Sin incidencias asignadas.'); return; }
  try { await cargarLeaflet(); } catch (e) { est('No se pudo cargar el mapa (sin conexión).'); return; }
  const datos = {}, noSit = {}, completo = {};
  const conDia = ops.filter(op => diaDe(op).length);
  conDia.forEach(op => { datos[op] = []; noSit[op] = []; });
  const mapa = L.map('mapa', { zoomControl: true }).setView([37.4, -4.5], 7);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(mapa);
  setTimeout(() => mapa.invalidateSize(), 150);
  const capa = L.layerGroup().addTo(mapa);
  let modo = 'todos';
  const centro = l => [l.reduce((s, p) => s + p.ll[0], 0) / l.length, l.reduce((s, p) => s + p.ll[1], 0) / l.length];
  function leyenda(sel) {
    document.getElementById('mapaLeg').innerHTML = ops.map(op => { const nd = diaDe(op).length; return `<button class="mapa-tec${sel === op ? ' on' : ''}" onclick="window.__mapaVer('${jsq(op)}')" title="${esc(plural(nd, 'visita') + ' este día · ' + plural(delOp(op).length, 'incidencia') + ' asignadas')}"><i style="background:${color(op)}"></i>${esc(op)} <small>${nd}/${delOp(op).length}</small></button>`; }).join('') + (sel ? '<button class="mapa-tec" onclick="window.__mapaVer(null)">Ver todos</button>' : '');
  }
  function verTodos(ajustar) {
    modo = 'todos'; capa.clearLayers(); nota(''); const pts = [];
    conDia.filter(op => datos[op].some(p => p.dia)).forEach(op => {
      const dia = datos[op].filter(p => p.dia), c = centro(dia); pts.push(c);
      L.marker(c, { icon: L.divIcon({ className: 'mapa-burbuja', html: `<div style="background:${color(op)}"><b>${esc(op)}</b><span>${dia.length}</span></div>`, iconSize: [58, 38], iconAnchor: [29, 19] }), bubblingMouseEvents: false })
        .on('click', ev => { L.DomEvent.stopPropagation(ev); verTecnico(op); }).addTo(capa);
    });
    if (pts.length && ajustar !== false) mapa.fitBounds(pts, { padding: [60, 60], maxZoom: 11 });
    est(`${plural(conDia.length, 'técnico')} con visitas este día · pulsa una burbuja o un técnico para ver todas sus incidencias`); leyenda(null);
  }
  async function verTecnico(op) {
    modo = op; capa.clearLayers(); leyenda(op);
    datos[op] = datos[op] || []; noSit[op] = noSit[op] || [];
    if (!completo[op]) {
      const resto = delOp(op).filter(r => !diaDe(op).some(x => tkey(x.r) === tkey(r)));
      for (const [i, r] of resto.entries()) {
        est(`${op}: situando sus incidencias ${i + 1}/${resto.length}…`);
        const s = await situar(r);
        if (!document.getElementById('mapa')) return;
        if (s) datos[op].push({ ...s, r, dia: false }); else noSit[op].push(r);
      }
      completo[op] = true;
      if (modo !== op) return;
    }
    const c = color(op), lista = datos[op];
    if (!lista.length) { est(op + ': no se encontraron sus direcciones'); nota(noSitHtml(noSit[op])); return; }
    // Incidencias en el mismo sitio (misma dirección o misma población si es aproximada): un solo marcador con todas
    const grupos = new Map();
    lista.forEach(p => { const k = p.ll[0].toFixed(3) + ',' + p.ll[1].toFixed(3); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(p); });
    const lin = p => `<b>${p.dia ? p.n + '. ' + esc(p.r.desdeHora || 'Sin hora') : esc(p.r.fVisita ? p.r.fVisita + (p.r.desdeHora ? ' ' + p.r.desdeHora : '') : 'Sin fecha')} · Nº ${esc(p.r.num)}</b> · ${esc(p.r.estado || '')}<br>${esc(p.r.descSede || '')} · ${esc(p.r.domicilio || '')}<br><a href="#" onclick="cerrarModal();openTicket('${jsq(tkey(p.r))}');return false">Abrir ficha</a>`;
    grupos.forEach(g => {
      g.sort((a, b) => (b.dia - a.dia) || ((a.n || 0) - (b.n || 0)));
      const p = g[0], pres = g.some(x => esPresencial(x.r)), dia = g.filter(x => x.dia);
      const cls = 'mapa-punto' + (dia.length ? '' : pres ? ' otra' : ' gris') + (g.every(x => x.aprox) ? ' aprox' : '') + (g.length > 1 ? ' multi' : '');
      const txt = dia.length ? dia.map(x => x.n).join('·') + (g.length > dia.length ? '+' + (g.length - dia.length) : '') : g.length > 1 ? g.length + ' inc.' : pres ? (p.r.fVisita ? p.r.fVisita.slice(0, 5) : '·') : '';
      const w = dia.length ? Math.max(24, 10 + String(txt).length * 7) : pres || g.length > 1 ? 38 : 14, hgt = dia.length ? 24 : pres || g.length > 1 ? 20 : 14;
      L.marker(p.ll, { icon: L.divIcon({ className: cls, html: `<div style="--c:${c};width:${w}px">${esc(String(txt))}</div>`, iconSize: [w, hgt], iconAnchor: [w / 2, hgt / 2] }), bubblingMouseEvents: false, zIndexOffset: dia.length ? 1000 : pres ? 500 : 0 })
        .bindPopup(g.map(lin).join('<hr>') + (g.every(x => x.aprox) ? '<br><i>Ubicación aproximada (población)</i>' : ''), { maxHeight: 260 }).addTo(capa);
    });
    const ruta = lista.filter(p => p.dia).sort((a, b) => a.n - b.n).map(p => p.ll);
    if (ruta.length > 1) L.polyline(ruta, { color: c, weight: 3, opacity: .75 }).addTo(capa);
    // Encuadre: la ruta del día si la hay (el resto queda alrededor); si no, todas
    mapa.fitBounds(ruta.length ? ruta : lista.map(p => p.ll), { padding: [50, 50], maxZoom: 13 });
    const nd = lista.filter(p => p.dia).length, otras = lista.length - nd;
    const txt = `${op} · ${plural(nd, 'visita')} este día (numeradas en orden de ruta)${otras ? ' · ' + plural(otras, 'incidencia') + ' más con su fecha' : ''}`;
    est(txt + ' · pulsa en el mapa para volver');
    const llRuta = lista.filter(p => p.dia).sort((a, b) => a.n - b.n).map(p => p.ll);
    if (llRuta.length > 1) distanciaRuta(llRuta).then(d => { if (d && modo === op) est(`${txt} · ≈ ${d.km} km y ${fmtMin(d.min)} de coche entre visitas · pulsa en el mapa para volver`); });
    nota(`<span><i class="lg dia" style="background:${c}"></i>Visita del día</span><span><i class="lg otra" style="border-color:${c}"></i>Otra visita (fecha)</span><span><i class="lg gris"></i>Otro estado</span><span><i class="lg aprox"></i>Aproximada</span>${noSitHtml(noSit[op])}`);
  }
  function noSitHtml(l) { return l && l.length ? `<span class="mapa-nosit">Sin situar (${l.length}): ${l.map(r => `<a href="#" onclick="cerrarModal();openTicket('${jsq(tkey(r))}');return false">${esc(String(r.num).slice(-5))}</a>`).join(', ')}</span>` : ''; }
  window.__mapaVer = op => op ? verTecnico(op) : verTodos();
  mapa.on('click', () => { if (modo !== 'todos') verTodos(); });
  mapa.invalidateSize();
  // Primero, al momento, lo que ya está situado (precarga o mapas anteriores); después, lo nuevo según llega
  const pendientes = [];
  conDia.forEach(op => diaDe(op).forEach((x, n) => pendientes.push({ op, n: n + 1, r: x.r })));
  const anota = (p, s) => { if (s) datos[p.op].push({ ...s, r: p.r, n: p.n, dia: true }); else noSit[p.op].push(p.r); };
  const faltan = [];
  for (const p of pendientes) { if (situadoYa(p.r)) anota(p, await situar(p.r)); else faltan.push(p); }
  verTodos();
  let encuadrado = conDia.some(op => datos[op].length);
  for (const [i, p] of faltan.entries()) {
    if (modo === 'todos') est(`Situando direcciones nuevas ${i + 1}/${faltan.length}… el mapa se completa solo (se guardan para la próxima vez)`);
    const s = await situar(p.r);
    if (!document.getElementById('mapa')) return;
    anota(p, s);
    if (modo === 'todos') { verTodos(!encuadrado); encuadrado = encuadrado || !!s; if (i < faltan.length - 1) est(`Situando direcciones nuevas ${i + 2}/${faltan.length}… el mapa se completa solo (se guardan para la próxima vez)`); }
  }
  if (faltan.length && modo === 'todos') verTodos();
}
