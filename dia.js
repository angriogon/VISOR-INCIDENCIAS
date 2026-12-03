// ===== Mi día: seguimiento, avisos, notas, búsqueda y resumen =====
// Nada de este archivo escribe en ATGO: las notas y el seguimiento se guardan en este equipo.
// Usa utilidades de app.js (rows, esc, toast, norm, ZONAS, nextWorkday, ddmmyyyy, …) en tiempo de llamada.

// Diagnóstico: en el primer archivo que se carga, para registrar también los fallos de arranque de los demás
const DIAG_KEY = 'dispatcher_diag_v1';
function diagLista() { return lsGet(DIAG_KEY, []) || []; }
function diagLog(msg, src) { const l = diagLista(); l.unshift({ ts: Date.now(), msg: String(msg).slice(0, 300), src: String(src || '').slice(0, 120) }); lsSet(DIAG_KEY, l.slice(0, 40)); }
// «true»: así llegan también los archivos propios que no se han podido cargar (no avisan de otro modo)
window.addEventListener('error', e => {
  const t = e.target;
  if (t && t !== window) { const u = t.src || t.href || ''; if (/^(SCRIPT|LINK)$/.test(t.tagName || '') && u.startsWith(location.origin)) diagLog('No se pudo cargar el archivo', u.split('/').pop()); return; }
  diagLog(e.message, (e.filename || '').split('/').pop() + ':' + e.lineno);
}, true);
window.addEventListener('unhandledrejection', e => diagLog('Promesa: ' + (e.reason && e.reason.message || e.reason)));

const FUERA_MS = 3 * 86400000;   // un ticket que vuelve antes de esto no sale como «Nuevo»
const SNAP_KEY = 'dispatcher_snap_v1', EVT_KEY = 'dispatcher_eventos_v1', NOTAS_KEY = 'dispatcher_notas_v1';
const ENV_KEY = 'dispatcher_envios_v1', AVI_KEY = 'dispatcher_avisos_v1';
const PARADO_SIN_CAMBIOS = 3;   // días sin cambios para considerar un ticket parado
const PARADO_ANTIGUEDAD = 15;   // días desde el registro para considerarlo parado
const ESTADOS_ESPERA = ['EN FABRICANTE', 'MATERIAL PTE. FABRICANTE', 'PTE. MOVER MATERIAL', 'ESCALADO TIER1', 'FUERA DE MANTENIMIENTO'];

function lsGet(k, def) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } }
// Valores de texto sueltos (no JSON) y borrado
function lsTexto(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsPonTexto(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* preferencia menor: se volverá a guardar */ } }
function ssLee(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
function ssPon(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* solo cambia un aviso al recargar */ } }
function ssQuita(k) { try { sessionStorage.removeItem(k); } catch (e) { /* sin acceso: nada que borrar */ } }
function enfocar(el, op) { try { el.focus(op); } catch (e) { /* ventana cerrada o de otro origen: el foco no es imprescindible */ } }
function lsQuita(k) { try { localStorage.removeItem(k); } catch (e) { /* sin acceso al almacenamiento: nada que borrar */ } }
// Si el navegador se queda sin espacio, se libera lo prescindible (ajustes.js) y se reintenta una vez
function lsSet(k, v) {
  const txt = JSON.stringify(v);
  try { localStorage.setItem(k, txt); return true; } catch (e) { /* lleno: se intenta liberar espacio */ }
  if (typeof liberarEspacio === 'function' && !lsSet.liberando) {
    lsSet.liberando = true;
    try { liberarEspacio(); localStorage.setItem(k, txt); return true; } catch (e) { /* sigue lleno: se avisa abajo */ } finally { lsSet.liberando = false; }
  }
  toast('No se pudo guardar en este equipo (sin espacio)');
  if (typeof diagLog === 'function') diagLog('No se pudo guardar ' + k);
  return false;
}

let segSnap = lsGet(SNAP_KEY, { start: 0, items: {} });
let eventos = lsGet(EVT_KEY, []);
let notas = lsGet(NOTAS_KEY, {});
let envios = lsGet(ENV_KEY, {});
let avisos = { on: false, miNombre: true, escalado: true, ruta: true, nuevos: false, material: true, sla: true, ...lsGet(AVI_KEY, {}) };
let novFiltro = 'nv';

// Iconos de línea (mismo trazo que los de la cabecera). En textos planos (toast, title, WhatsApp) no se usan.
const ICONOS = {
  casa: 'M3 11l9-8 9 8M5 9.5V21h14V9.5M10 21v-6h4v6', bandeja: 'M3 13h5l2 3h4l2-3h5M5.5 5h13L21 13v6H3v-6z', lista: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  alerta: 'M12 3 2 20h20L12 3zM12 10v4M12 17.5v.01', pin: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.800 12 21 12 21zM12 11.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  ausente: 'M12 3a9 9 0 0 1 9 9H3a9 9 0 0 1 9-9zM12 12v7a2 2 0 0 0 4 0', repetir: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  accesible: 'M12 5.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3zM5 8l7 1.500L19 8M12 9.500V14l-3 7M12 14l3 7', equipo: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M16 3.200a4 4 0 0 1 0 7.600M19 14.300a6 6 0 0 1 3 5.200V21',
  telefono: 'M22 16.900v3a2 2 0 0 1-2.200 2A19.800 19.800 0 0 1 2.100 4.200 2 2 0 0 1 4.100 2h3a2 2 0 0 1 2 1.700l.5 3a2 2 0 0 1-.6 1.800L7.700 9.800a16 16 0 0 0 6.500 6.500l1.300-1.300a2 2 0 0 1 1.800-.6l3 .5a2 2 0 0 1 1.700 2z',
  correo: 'M3 5h18v14H3zM3 6l9 7 9-7', reloj: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', ok: 'M4 12.500 9.500 18 20 6.500', mas: 'M5 12h.01M12 12h.01M19 12h.01',
  rayo: 'M13 2 4 14h7l-1 8 9-12h-7z', sol: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  calendario: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4', historial: 'M3 12a9 9 0 1 0 2.6-6.4L3 8M3 3v5h5M12 7v5l3 2', reparto: 'M4 6h16M4 12h10M4 18h6M17 15l3 3-3 3',
  enlace: 'M10 13a5 5 0 0 0 7.500.500l3-3a5 5 0 0 0-7-7l-1.700 1.700M14 11a5 5 0 0 0-7.500-.500l-3 3a5 5 0 0 0 7 7l1.700-1.700', servidor: 'M3 4h18v7H3zM3 13h18v7H3zM7 7.500h.010M7 16.500h.010', fijar: 'M13 17l5-5-5-5M6 17l5-5-5-5', buscar: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', abajo: 'M6 9l6 6 6-6', arriba: 'M6 15l6-6 6 6', candado: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', plegar: 'M11 17l-5-5 5-5M18 17l-5-5 5-5',
  campana: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.300 21a1.900 1.900 0 0 0 3.400 0', paleta: 'M12 22a10 10 0 1 1 10-10c0 2.500-2 3.500-4 3.500h-2a2 2 0 0 0-1.500 3.300A1.700 1.700 0 0 1 12 22zM7.500 10.500h.010M12 7.500h.010M16.500 10.500h.010',
  mensaje: 'M21 12a8 8 0 0 1-11.600 7.100L3 21l1.900-6.400A8 8 0 1 1 21 12z', datos: 'M4 6c0-1.700 3.600-3 8-3s8 1.300 8 3-3.600 3-8 3-8-1.300-8-3zM4 6v12c0 1.700 3.600 3 8 3s8-1.300 8-3V6M4 12c0 1.700 3.600 3 8 3s8-1.300 8-3',
  copiar: 'M9 9h11v11H9zM5 15H4V4h11v1', grafico: 'M4 20V10M10 20V4M16 20v-7M22 20H2'
};
function ico(n) { return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONOS[n]}"/></svg>`; }

function tkey(r) { return String(r.key || r.num); }
function dispatcherOps() { return ZONAS.filter(z => z.dispatcher).flatMap(z => z.ops); }
function esMio(op) { return dispatcherOps().includes(cleanInitials(op)); }
function isoHoy(d) { const x = d || new Date(); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); }
function parseEs(s) { const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s || ''); return m ? new Date(+m[3], +m[2] - 1, +m[1], 12) : null; }
function parseIso(s) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : null; }
function registro(r) {
  if (r.fRegistroISO) { const d = new Date(r.fRegistroISO); if (!isNaN(d)) return d; }
  const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:,?\s+(\d{2}):(\d{2}))?/.exec(r.fRegistro || '');
  return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)) : null;
}
function dias(desde) { if (!desde) return null; return Math.floor((Date.now() - +desde) / 86400000); }
function hhmm(ts) { return new Date(ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }); }
function cuando(ts) { const d = new Date(ts); return isoHoy(d) === isoHoy() ? hhmm(ts) : d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }) + ' ' + hhmm(ts); }
function visTxt(f, h, h2) { return f ? f + (h ? ' ' + h + (h2 ? '–' + h2 : '') : '') : ''; }
function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }
// "APELLIDO APELLIDO, NOMBRE" → "Nombre Apellido Apellido"
function nombreTecnico(r) {
  const tc = s => s.toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase());
  const [ap, nom] = String(r.desOperario || '').split(',').map(s => s.trim());
  return nom ? tc(nom + ' ' + ap) : (ap ? tc(ap) : '');
}

// ===== 1. Detección de cambios entre cargas de ATGO =====
function trackChanges(list) {
  const now = Date.now(), first = !segSnap.start;
  if (first) segSnap.start = now;
  const nuevos = [], seen = new Set();
  let tocados = false;
  const ev = (tipo, r, de, a, extra) => nuevos.push({ id: hash(tipo + tkey(r) + now + nuevos.length), ts: now, key: tkey(r), num: r.num, tipo, de: de || '', a: a || '', op: r.operario || '', sede: r.descSede || '', cli: r.descCliente || '', f: r.fVisita || '', visto: false, ...(extra || {}) });
  list.forEach(r => {
    const k = tkey(r); seen.add(k);
    const cur = { e: r.estado || '', op: r.operario || '', f: r.fVisita || '', h: r.desdeHora || '', h2: r.hastaHora || '', num: r.num, sede: r.descSede || '', cli: r.descCliente || '' };
    if (!segSnap.items[k]) {
      // Vuelve un ticket que salió hace poco (ATGO se lo saltó o cambió de perfil): no es nuevo; si cambió algo, se avisa de eso
      const fue = (segSnap.fuera || {})[k];
      if (fue && now - fue.ts < FUERA_MS) {
        delete segSnap.fuera[k];
        segSnap.items[k] = { ...fue, miss: 0 }; delete segSnap.items[k].ts;
        eventos.forEach(e => { if (e.key === k && e.tipo === 'salio' && !e.visto && e.ts >= fue.ts) { e.visto = true; tocados = true; } });   // su «salió» era falso
      } else { segSnap.items[k] = { ...cur, miss: 0, last: now }; if (!first) ev('nuevo', r, '', r.estado); return; }
    }
    const old = segSnap.items[k];
    old.miss = 0;
    let changed = false;
    if (old.e !== cur.e) { ev('estado', r, old.e, cur.e); changed = true; }
    if (old.op !== cur.op) { ev('tecnico', r, old.op, cur.op); changed = true; }
    if (old.f !== cur.f || old.h !== cur.h) { ev('visita', r, visTxt(old.f, old.h) || 'sin fecha', visTxt(cur.f, cur.h) || 'sin fecha', { deF: old.f }); changed = true; }
    Object.assign(old, cur);
    if (changed) old.last = now;
  });
  // Un ticket solo "sale" si falta en dos cargas seguidas (ATGO pagina y a veces se salta alguno).
  Object.entries(segSnap.items).forEach(([k, o]) => {
    if (seen.has(k)) return;
    o.miss = (o.miss || 0) + 1;
    if (o.miss < 2) return;
    (segSnap.fuera = segSnap.fuera || {})[k] = { ...o, ts: now }; delete segSnap.fuera[k].miss;   // por si vuelve
    if (OPERARIOS.includes(cleanInitials(o.op))) ev('salio', { key: k, num: o.num, operario: o.op, descSede: o.sede, descCliente: o.cli, fVisita: o.f }, o.e, '');   // de otro perfil: no es que haya salido
    delete segSnap.items[k];
  });
  Object.entries(segSnap.fuera || {}).forEach(([k, o]) => { if (now - o.ts > FUERA_MS) delete segSnap.fuera[k]; });
  revisarRutasEnviadas(nuevos, now);
  registrarCambiosExtra(nuevos);   // historial de cerradas (herramientas.js)
  // El estado final de los que salen de la lista se consulta en hilosTrasCarga (estadosPendientes)
  lsSet(SNAP_KEY, segSnap);
  if (nuevos.length || tocados) {
    eventos = [...nuevos, ...eventos].filter(e => now - e.ts < 10 * 86400000).slice(0, 600);
    lsSet(EVT_KEY, eventos);
    notificar(nuevos);
  }
  return nuevos;
}
function evTexto(e) {
  switch (e.tipo) {
    case 'nuevo': return 'Nuevo · ' + e.a;
    case 'estado': return e.de + ' → ' + e.a;
    case 'tecnico': return 'Reasignado ' + e.de + ' → ' + e.a;
    case 'visita': return 'Visita ' + e.de + ' → ' + e.a;
    case 'salio': return e.final ? e.de + ' → ' + e.final + (e.finalOp && e.finalOp !== cleanInitials(e.op) ? ' (ahora de ' + e.finalOp + ')' : '') : 'Salió de la lista (estaba en ' + e.de + ')';
    case 'ruta': return 'Su ruta del ' + e.a + ' cambió después de enviarla';
    case 'comentario': return 'Comentario de ' + (e.autor || e.op) + ': «' + e.a + '»';
  }
  return e.tipo;
}
function evImportante(e) {
  return e.tipo === 'comentario' || (e.tipo === 'nuevo' && esMio(e.op)) || (e.tipo === 'tecnico' && esMio(e.a)) || norm(e.a) === norm('ESCALADO TIER1') || e.tipo === 'ruta';
}
// Novedades del dispatcher seleccionado: el ticket es (o era, o pasa a ser) de un técnico de su perfil, o es una
// Sin asignar de sus zonas. Los comentarios cuentan por el técnico del ticket, no por quien comenta. COORD lo ve todo.
function opDelPerfil(op) {
  const o = cleanInitials(op || ''); if (!o) return false;
  if (OPERARIOS.includes(o)) return true;
  const z = typeof zonaComodin === 'function' && zonaComodin(o);
  return !!z && ZONAS_TEC.some(x => x.nombre === z);
}
function eventosPerfil(lista) {
  const l = lista || eventos;
  if (typeof esCoord !== 'function' || esCoord() || typeof poolRows === 'undefined') return l;
  const tk = new Map([...poolRows, ...rows].map(r => [tkey(r), r]));
  return l.filter(e => {
    const r = tk.get(e.key);
    if (r && opDelPerfil(r.operario)) return true;
    if (r && typeof esMiZonaPool === 'function' && zonaComodin(r.operario) && esMiZonaPool(r)) return true;
    return [e.tec, e.tipo === 'comentario' ? '' : e.op, e.tipo === 'tecnico' && e.de, e.tipo === 'tecnico' && e.a].some(opDelPerfil);
  });
}
function noVistos() { return eventosPerfil().filter(e => !e.visto); }
function marcarVistos(key) {
  let n = 0; (key ? eventos : eventosPerfil()).forEach(e => { if (!e.visto && (!key || e.key === key)) { e.visto = true; n++; } });   // «todo visto»: solo lo del perfil
  if (n) { lsSet(EVT_KEY, eventos); updateDiaBadge(); }
}

// ===== 2. Avisos de Windows =====
async function notificar(list) {
  if (!avisos.on || !('Notification' in window) || Notification.permission !== 'granted') return;
  const M = ddmmyyyy(nextWorkday());
  const rel = eventosPerfil(list).filter(e =>
    (avisos.miNombre && ((e.tipo === 'nuevo' && esMio(e.op)) || (e.tipo === 'tecnico' && esMio(e.a)))) ||
    (avisos.escalado && norm(e.a) === norm('ESCALADO TIER1')) ||
    (avisos.ruta && (e.tipo === 'ruta' || ((e.f === M || e.deF === M) && e.tipo !== 'nuevo'))) ||
    (avisos.nuevos && e.tipo === 'nuevo') ||
    (avisos.material && esAvisoMaterial(e)));
  if (!rel.length) return;
  const title = rel.length === 1 ? `Nº ${rel[0].num} · ${rel[0].op}` : `${rel.length} novedades en Despacho`;
  const body = rel.slice(0, 4).map(e => (rel.length > 1 ? `Nº ${e.num} · ` : '') + evTexto(e)).join('\n') + (rel.length > 4 ? `\n…y ${rel.length - 4} más` : '');
  const opts = { body, tag: 'despacho', renotify: true, icon: 'icon-192.png', badge: 'icon-192.png', data: { url: './#dia' } };
  try {
    const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
    if (reg) await reg.showNotification(title, opts); else new Notification(title, opts);
  } catch (e) { try { new Notification(title, opts); } catch (er) { diagLog('Aviso de Windows: ' + er.message); } }
}
async function activarAvisos() {
  if (!('Notification' in window)) { toast('Este navegador no permite avisos'); return; }
  const p = await Notification.requestPermission();
  avisos.on = p === 'granted'; lsSet(AVI_KEY, avisos);
  toast(avisos.on ? 'Avisos activados' : 'Windows no ha dado permiso para avisar');
  renderCfg();
  if (avisos.on) notificarPrueba();
}
async function notificarPrueba() {
  const opts = { body: 'Así te avisará Despacho de lo importante.', tag: 'despacho-prueba', icon: 'icon-192.png' };
  try { const reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.showNotification('Despacho', opts); else new Notification('Despacho', opts); } catch (e) { diagLog('Aviso de Windows: ' + e.message); }
}

// ===== 11. Rutas enviadas por WhatsApp y cambios posteriores =====
function firmaRuta(op, f) {
  return hash(rows.filter(r => esPresencial(r) && r.fVisita === f && r.operario === op)
    .map(r => [r.num, r.desdeHora, r.hastaHora, r.descSede].join('|')).sort().join('#'));
}
function registrarEnvio(op, f) {
  f = f || ddmmyyyy(manDate);
  envios[f] = envios[f] || {};
  envios[f][op] = { ts: Date.now(), firma: firmaRuta(op, f) };
  // Se guardan solo los últimos 7 días
  Object.keys(envios).forEach(k => { const d = parseEs(k); if (d && dias(d) > 7) delete envios[k]; });
  lsSet(ENV_KEY, envios);
}
function toggleEnviado(op) {
  const f = ddmmyyyy(manDate);
  if (envios[f] && envios[f][op]) { delete envios[f][op]; lsSet(ENV_KEY, envios); }
  else registrarEnvio(op, f);
  renderManana(); updateDiaBadge();
}
function estadoEnvio(op, f) {
  const e = envios[f] && envios[f][op];
  if (!e) return null;
  return { ts: e.ts, cambiada: e.firma !== firmaRuta(op, f) };
}
function envioBadge(op) {
  const s = estadoEnvio(op, ddmmyyyy(manDate));
  if (!s) return '';
  return s.cambiada ? `<span class="env warn" title="La ruta cambió en ATGO después de enviarla">${ico('alerta')} cambió tras enviar</span>` : `<span class="env ok">✓ enviada ${hhmm(s.ts)}</span>`;
}
function revisarRutasEnviadas(out, now) {
  const f = ddmmyyyy(nextWorkday());
  const env = envios[f]; if (!env) return;
  Object.entries(env).forEach(([op, e]) => {
    const fNow = firmaRuta(op, f);
    if (fNow !== e.firma && e.avisada !== fNow) {
      e.avisada = fNow;
      out.push({ id: hash('ruta' + op + now), ts: now, key: 'ruta:' + op, num: '', tipo: 'ruta', de: '', a: diaLargo(parseEs(f)), op, sede: '', cli: '', f, visto: false });
    }
  });
  lsSet(ENV_KEY, envios);
}

// ===== 3 y 4. Sin planificar y parados =====
function sinPlanificar() {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const pres = rows.filter(r => esPresencial(r));
  const sinFecha = pres.filter(r => !r.fVisita).sort((a, b) => (registro(a) || 0) - (registro(b) || 0));
  const vencidas = pres.filter(r => { const d = parseEs(r.fVisita); return d && d < hoy; }).sort((a, b) => parseEs(a.fVisita) - parseEs(b.fVisita));
  const sinHora = pres.filter(r => { const d = parseEs(r.fVisita); return d && d >= hoy && !r.desdeHora; });
  return { sinFecha, vencidas, sinHora };
}
function parados() {
  const esp = ESTADOS_ESPERA.map(norm);
  return rows.filter(r => esp.includes(norm(r.estado))).map(r => {
    const s = segSnap.items[tkey(r)];
    return { r, abierta: dias(registro(r)), sin: s ? dias(s.last) : null };
  }).filter(x => (x.abierta != null && x.abierta >= PARADO_ANTIGUEDAD) || (x.sin != null && x.sin >= PARADO_SIN_CAMBIOS))
    .sort((a, b) => (b.sin || 0) - (a.sin || 0) || (b.abierta || 0) - (a.abierta || 0));
}

// ===== 5. Notas y seguimientos =====
function guardarNota(key, cambios) {
  const r = ticketDe(key) || {};
  const n = { ...(notas[key] || {}), ...cambios, num: r.num || (notas[key] && notas[key].num) || key, sede: r.descSede || (notas[key] && notas[key].sede) || '', op: r.operario || (notas[key] && notas[key].op) || '', ts: Date.now() };
  if (!n.texto && !n.fecha && !n.cad) delete notas[key]; else notas[key] = n;
  lsSet(NOTAS_KEY, notas);
  updateDiaBadge();
}
function fechaCorta(iso) { const d = parseIso(iso); if (!d) return ''; const hoy = isoHoy(); if (iso === hoy) return 'hoy'; if (iso < hoy) return 'vencido ' + d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }); return DIAS[d.getDay()].slice(0, 3) + ' ' + d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }); }
// Indicadores en las listas de incidencias
function segBadges(r) {
  const k = tkey(r), n = notas[k];
  const nv = eventos.some(e => !e.visto && e.key === k);
  return (nv ? '<span class="nv-dot" title="Cambios sin ver"></span>' : '') +
    (n && (n.texto || n.fecha) ? `<span class="nt-badge${n.fecha && !n.hecho && n.fecha <= isoHoy() ? ' due' : ''}" title="${esc(n.texto || 'Seguimiento')}">✎${n.fecha && !n.hecho ? ' ' + esc(fechaCorta(n.fecha)) : ''}</span>` : '');
}

// ===== 7. Copiar ficha (para pegar en tu plantilla de Outlook) =====
function fichaCampos(r) {
  const d = parseEs(r.fVisita);
  const vis = d ? `${DIAS[d.getDay()]} ${r.fVisita}${r.desdeHora ? (r.hastaHora ? ` de ${r.desdeHora} a ${r.hastaHora}` : ` a las ${r.desdeHora}`) : ''}` : '';
  const tec = nombreTecnico(r);
  const pr = typeof proyDe === 'function' ? proyDe(r) : null;
  return [['Nº incidencia', r.num], ['Cliente', r.descCliente], ['Proyecto', pr ? proyTexto(pr) : ''], ['Sede', r.descSede], ['Dirección', r.domicilio], ['Estado', r.estado], ['Visita', vis],
    ['Técnico', tec ? `${tec} (${r.operario})` : r.operario], ['Tipo', r.tipo], ['Referencia', r.referencia]].filter(x => x[1]);
}
async function copiarFicha(key) {
  const r = ticketDe(key); if (!r) return;
  const c = fichaCampos(r);
  const text = c.map(([k, v]) => `${k}: ${v}`).join('\n');
  const html = `<table style="font:11pt Calibri,Arial,sans-serif;border-collapse:collapse">${c.map(([k, v]) => `<tr><td style="padding:1px 14px 1px 0;color:#666">${esc(k)}</td><td style="padding:1px 0"><b>${esc(v)}</b></td></tr>`).join('')}</table>`;
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
    toast('Ficha copiada · pégala en tu correo');
  } catch (e) { copyText(text); }
}

// ===== Hilo del ticket: motivo de apertura y comentarios (lo trae la pestaña de ATGO) =====
const HILO_KEY = 'dispatcher_hilos_v1';
let hilos = lsGet(HILO_KEY, {});
let atgoSource = null, hiloPend = {};
// Mensajes automáticos de ATGO que no aportan al leer el hilo
const HILO_SISTEMA = [/^el usuario \S+ ha (iniciado|finalizado|pausado|reanudado|cerrado|reabierto)/i, /^incidencia asignada a/i, /^se ha (cambiado|modificado) el estado/i,
  /^el ticket ha cambiado del estado/i, /^cambio caducidad:/i, /^\S+ ha firmado el parte de trabajo/i, /^\[SM\][^-]*- Service Manager - Actualizaci/i];   // mensajes automáticos de ATGO vistos en hilos reales
function hiloFuente() { return (atgoSource && !atgoSource.closed ? atgoSource : null) || (typeof atgoWin !== 'undefined' && atgoWin && !atgoWin.closed ? atgoWin : null); }
function pedirHilos(keys) {
  keys = [...new Set(keys)].filter(k => /^\d+\/[^/]+\/\d+$/.test(k));
  const src = hiloFuente();
  if (!keys.length || !src) return false;
  keys.forEach(k => hiloPend[k] = Date.now());
  try { src.postMessage({ type: 'despacho-hilo', keys }, ATGO_ORIGIN); return true; } catch (e) { return false; }
}
function recibirHilos(h) {
  if (!h || typeof h !== 'object') return;
  h = { ...h }; Object.defineProperty(h, '__prev', { value: Object.fromEntries(Object.keys(h).map(k => [k, hilos[k]])), enumerable: false });
  Object.entries(h).forEach(([k, v]) => {
    delete hiloPend[k];
    if (v && Array.isArray(v.items)) hilos[k] = { at: v.at || Date.now(), items: v.items.slice(0, 80).map(i => ({ ts: +i.ts || 0, u: String(i.u || ''), n: String(i.n || ''), e: String(i.e || ''), t: String(i.t || '').slice(0, 4000) })) };
  });
  Object.entries(h).forEach(([k, v]) => { if (v && Array.isArray(v.items)) { try { detectarComentarios(k, h.__prev && h.__prev[k], hilos[k]); registrarDuraciones(k); } catch (e) { console.warn(e); } } });
  // Se olvidan los hilos de tickets que ya no están (salvo que tengan nota) tras 14 días
  const vivos = new Set(rows.map(tkey));
  Object.keys(hilos).forEach(k => { if (!vivos.has(k) && !notas[k] && Date.now() - hilos[k].at > 14 * 86400000) delete hilos[k]; });
  lsSet(HILO_KEY, hilos);
  if (fichaKey && h[fichaKey] && !document.getElementById('drawer').hidden) renderFicha();
  revisarSLA(); guardarJornada();   // la caducidad y el progreso salen del hilo (herramientas.js)
}
// Tras cada carga: hilo de los tickets que aún no lo tienen, de los que han cambiado
// y de las visitas de hoy (para saber si el técnico las ha iniciado o finalizado; ~30 tickets, <1 s).
function hilosTrasCarga(nuevos) {
  const changed = new Set((nuevos || []).map(e => e.key));
  const hoy = todayStr();
  const viejo = Date.now() - 10 * 60000;
  pedirHilos(rows.filter(r => !hilos[tkey(r)] || hilos[tkey(r)].at < viejo || changed.has(tkey(r)) || (r.fVisita === hoy && esPresencial(r))).map(tkey));
  pedirEstados(estadosPendientes());   // reintenta los que no se pudieron consultar
}

// ===== Ruta de hoy: visitas enrutadas para hoy y su estado =====
// En curso / terminada salen del hilo de ATGO ("El usuario X ha iniciado / finalizado el ticket" de hoy).
// Solo cuentan los mensajes del técnico asignado: el soporte remoto también "inicia" tickets sin ir a la visita.
function progresoHilo(key, op) {
  const h = hilos[key]; if (!h) return null;
  const hoy = isoHoy(), tec = cleanInitials(op); let last = null;
  h.items.forEach(i => {
    if (!i.ts || isoHoy(new Date(i.ts)) !== hoy) return;
    const m = /el usuario (\S+) ha (finalizado|iniciado) el ticket/i.exec(i.t || '');
    if (!m || (tec && cleanInitials(m[1]) !== tec)) return;
    const k = /^fin/i.test(m[2]) ? 'd' : 'c';
    if (!last || i.ts > last.ts) last = { k, ts: i.ts };
  });
  return last;
}
// Solo estos estados cuentan como visita terminada. Cualquier otro tras PRESENCIAL es "en trámite".
const ESTADOS_CIERRE = ['CERRADO', 'CERRADO PTE. PRESUPUESTO', 'PUESTO OPERATIVO', 'PTO. OPERATIVO PTE. ENVÍO PRESUPUESTO', 'PTO. OPERATIVO PTE. ACEPTACIÓN PRESUPUESTO'];
// norm() está en app.js, que se carga después de este archivo: se usa solo en tiempo de llamada
function esCierre(estado) { const n = norm(estado); return ESTADOS_CIERRE.some(c => norm(c) === n); }

function pedirEstados(keys) {
  keys = [...new Set(keys)].filter(k => /^\d+\/[^/]+\/\d+$/.test(k));
  const src = hiloFuente();
  if (!keys.length || !src) return false;
  try { src.postMessage({ type: 'despacho-estado', keys }, ATGO_ORIGIN); return true; } catch (e) { return false; }
}
function recibirEstados(m) {
  if (!m || typeof m !== 'object') return;
  let n = 0;
  eventos.forEach(e => {
    const v = m[e.key];
    if (e.tipo === 'salio' && v && v.estado) { e.final = String(v.estado); e.finalOp = String(v.op || ''); n++; }
  });
  if (n) { registrarCambiosExtra(eventos.filter(e => e.tipo === 'salio' && e.final && m[e.key])); lsSet(EVT_KEY, eventos); guardarJornada(); refreshVisible(); }
}
// Tickets que salieron hoy y aún no sabemos en qué estado acabaron (p. ej. si ATGO no respondía)
function estadosPendientes() {
  const hoy = isoHoy();
  return eventos.filter(e => e.tipo === 'salio' && !e.final && isoHoy(new Date(e.ts)) === hoy).map(e => e.key);
}

function rutaHoy() {
  const f = todayStr(), hoy = isoHoy(), now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
  const pres = norm('PRESENCIAL');
  // Tickets que hoy dejaron de estar en PRESENCIAL
  const dejaronPres = new Set(eventos.filter(e => e.tipo === 'estado' && norm(e.de) === pres && isoHoy(new Date(e.ts)) === hoy).map(e => e.key));
  const out = [];
  rows.forEach(r => {
    if (r.fVisita !== f) return;
    const k = tkey(r);
    if (!esPresencial(r)) {
      if (!dejaronPres.has(k)) return;
      out.push(esCierre(r.estado) ? { r, op: r.operario, st: 'd', label: 'Terminada · ' + r.estado } : { r, op: r.operario, st: 't', label: 'En trámite · ' + r.estado });
      return;
    }
    const p = progresoHilo(k, r.operario);
    const limite = horaMin(r.hastaHora || r.desdeHora);
    if (p && p.k === 'd') out.push({ r, op: r.operario, st: 't', ts: p.ts, label: 'En trámite · visita finalizada, sigue en PRESENCIAL' });
    else if (p && p.k === 'c') out.push({ r, op: r.operario, st: 'c', ts: p.ts });
    else out.push({ r, op: r.operario, st: 'p', late: limite < 9999 && nowMin > limite });
  });
  // Visitas de hoy que salieron de la lista hoy: terminada solo si acabaron en un estado de cierre
  eventos.filter(e => e.tipo === 'salio' && e.f === f && norm(e.de) === pres && isoHoy(new Date(e.ts)) === hoy).forEach(e => {
    if (out.some(x => tkey(x.r) === e.key)) return;
    const s = { key: e.key, num: e.num, operario: e.op, descSede: e.sede, descCliente: e.cli, estado: e.final || e.de, fVisita: e.f };
    const x = { r: s, op: e.op, ts: e.ts, salio: true };
    if (e.final && esCierre(e.final)) Object.assign(x, { st: 'd', label: 'Terminada · ' + e.final });
    else Object.assign(x, { st: 't', label: e.final ? 'En trámite · ' + e.final : 'En trámite · consultando su estado en ATGO' });
    out.push(x);
  });
  return out;
}
function hiloUtil(key) {
  const h = hilos[key]; if (!h) return null;
  const utiles = [];
  h.items.slice().sort((a, b) => a.ts - b.ts).forEach(i => {
    const tn = i.t.replace(/\s+/g, ' ').trim();
    if (!tn || HILO_SISTEMA.some(r => r.test(tn))) return;
    const prev = utiles[utiles.length - 1];
    if (prev && prev.tn === tn) return;   // ATGO a veces guarda el mismo comentario dos veces
    utiles.push({ ...i, tn });
  });
  return { at: h.at, utiles };
}
function motivoTexto(key) { const u = hiloUtil(key); return u && u.utiles[0] ? u.utiles[0].tn : ''; }
function nombreCorto(n, u) {
  const [ap, nom] = String(n || '').split(',').map(s => s.trim());
  const tc = s => s.toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase());
  return nom ? tc(nom.split(' ')[0] + ' ' + ap.split(' ')[0]) : (n || u || '');
}
function hiloHtml(key, modo) {
  if (!/^\d+\/[^/]+\/\d+$/.test(key)) return '';
  const u = hiloUtil(key), pend = hiloPend[key], src = hiloFuente();
  const esperaLarga = pend && Date.now() - pend > 6000;
  const estado = !src ? (u ? `Guardado ${cuando(u.at)}. Para actualizarlo, conecta ATGO (Ajustes › General).` : 'Conecta ATGO (Ajustes › General) para ver el hilo.')
    : esperaLarga ? 'ATGO no responde: pulsa «Forzar reconexión» en Ajustes › General.'
    : pend ? 'Actualizando desde ATGO…' : '';
  if (!u || !u.utiles.length) {
    return `<div class="dw-sec"><div class="dw-h">Motivo de apertura</div><div class="dw-empty">${u ? 'El hilo no tiene comentarios.' : esc(estado || 'Sin datos del hilo.')}</div></div>`;
  }
  const m = u.utiles[0], ult = u.utiles.length > 1 ? u.utiles[u.utiles.length - 1] : null;
  const quien = i => `${esc(nombreCorto(i.n, i.u))} · ${esc(i.ts ? cuando(i.ts) : '')}`;
  if (modo === 'todo') return `<div class="dw-sec"><div class="dw-h">Hilo de ATGO <small>${plural(u.utiles.length, 'mensaje')} · el más reciente arriba</small></div>
      <ul class="dw-hilo">${u.utiles.slice().reverse().map((i, n) => `<li${n === u.utiles.length - 1 ? ' class="mot"' : ''}><span>${quien(i)}${n === u.utiles.length - 1 ? ' · motivo de apertura' : ''}</span>${esc(i.t)}</li>`).join('')}</ul>
      ${estado ? `<div class="dw-empty">${esc(estado)}</div>` : ''}</div>`;
  const largo = t => t.length > 260;
  return `<div class="dw-sec">
      <div class="dw-h">Motivo de apertura <small>${quien(m)}</small></div>
      <div class="dw-txt${largo(m.tn) ? ' clamp' : ''}">${esc(m.t)}</div>${largo(m.tn) ? '<button class="dw-more" onclick="this.previousElementSibling.classList.toggle(\'clamp\');this.textContent=this.textContent===\'Ver más\'?\'Ver menos\':\'Ver más\'">Ver más</button>' : ''}
      ${ult ? `<div class="dw-h" style="margin-top:4px">Último comentario <small>${quien(ult)}</small></div>
      <div class="dw-txt last${largo(ult.tn) ? ' clamp' : ''}">${esc(ult.t)}</div>${largo(ult.tn) ? '<button class="dw-more" onclick="this.previousElementSibling.classList.toggle(\'clamp\');this.textContent=this.textContent===\'Ver más\'?\'Ver menos\':\'Ver más\'">Ver más</button>' : ''}` : ''}
      ${u.utiles.length > 2 ? `<button class="dw-more" onclick="fichaIr('his')">Ver el hilo completo · ${u.utiles.length} mensajes →</button>` : ''}
      ${estado ? `<div class="dw-empty">${esc(estado)}</div>` : ''}
    </div>`;
}

// ===== Ficha del ticket (panel lateral) =====
let fichaKey = null;
function openTicket(key, tab) {
  if (String(key) !== fichaKey || tab) fichaTab = tab || 'res';
  fichaKey = String(key);
  marcarVistos(fichaKey);
  pedirHilos([fichaKey]);   // se muestra lo guardado y se refresca al momento
  setTimeout(() => { if (fichaKey === key && hiloPend[key]) renderFicha(); }, 6500);
  renderFicha();
  document.getElementById('drawer').hidden = false;
  document.body.classList.add('dw-open');
  refreshVisible();
}
function closeTicket() { document.getElementById('drawer').hidden = true; document.body.classList.remove('dw-open'); fichaKey = null; }
// Pestañas de la ficha: Resumen (lo que hay que saber), Actuar (ATGO, sugerencia, WhatsApp) e Historial.
let fichaTab = 'res';
function fichaIr(t) { fichaTab = t; renderFicha(); const p = document.getElementById('dwPanel'); if (p) p.scrollTop = 0; }
function renderFicha() {
  const edCom = document.getElementById('edCom'), edEst = document.getElementById('edEst');
  const prev = { com: edCom ? edCom.value : '', est: edEst ? edEst.value : '', foco: document.activeElement && document.activeElement.id };
  const asPrev = fichaKey === (renderFicha.ultimaKey || '') ? ['asOp', 'asFecha', 'asH1', 'asH2'].map(id => { const el = document.getElementById(id); return el ? [id, el.value] : null; }).filter(Boolean) : [];
  renderFicha.ultimaKey = fichaKey;
  const key = fichaKey, r = ticketDe(key) || undefined;
  const s = segSnap.items[key], n = notas[key] || {};
  const p = document.getElementById('dwPanel');
  const hist = eventos.filter(e => e.key === key);
  const cz = !r && cerradas[key];
  const base = r || (cz ? { num: cz.num, estado: cz.estado, operario: cz.op, descSede: cz.sede } : { num: (s && s.num) || n.num || key, estado: s ? s.e : '', operario: s ? s.op : n.op, descSede: s ? s.sede : n.sede });
  const reg = r && registro(r);
  const campos = r ? [
    ['Cliente', r.descCliente], ['Proyecto', (p => p ? proyTexto(p) : '')(typeof proyDe === 'function' ? proyDe(r) : null)], ['Sede', r.descSede], ['Dirección', r.domicilio], ['Tipo', r.tipo], ['Referencia', r.referencia],
    ['Técnico', [nombreTecnico(r), r.operario, zonaDe(r.operario)].filter(Boolean).join(' · ')],
    ['Visita', visTxt(r.fVisita, r.desdeHora, r.hastaHora) || 'Sin fecha'],
    ['Duración', esPresencial(r) ? duracionTexto(r) : ''],
    ['Registro', reg ? reg.toLocaleDateString('es-ES') + ` · hace ${plural(dias(reg), 'día')}` : ''],
    ['Sin cambios', s ? (s.last <= segSnap.start ? `desde que se vigila (${plural(dias(s.last), 'día')})` : plural(dias(s.last), 'día')) : '']
  ].filter(x => x[1]) : cz ? [['Cerrada', cuando(cz.ts) + ' · ' + cz.estado], ['Cliente', cz.cli], ['Sede', cz.sede], ['Dirección', cz.dir]].filter(x => x[1])
    : [['', 'Este ticket ya no está en la lista de ATGO (cambió a otro estado u operario).']];
  const q = d => isoHoy(d);
  const lunes = (() => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); return d; })();
  const quick = [['Hoy', q(new Date())], ['Mañana', q(new Date(Date.now() + 86400000))], ['Lunes', q(lunes)], ['+1 semana', q(new Date(Date.now() + 7 * 86400000))]];
  const url = (r || cz) && (r || cz).url && String((r || cz).url).startsWith(ATGO_ORIGIN + '/') ? (r || cz).url : '';
  const nHist = (hiloUtil(key) ? hiloUtil(key).utiles.length : 0) + hist.length;
  if (!r && fichaTab === 'act') fichaTab = 'res';
  const tabs = [['res', 'Resumen'], ...(r ? [['act', 'Actuar']] : []), ['his', 'Historial' + (nHist ? ' · ' + nHist : '')]];
  const notaHtml = `<div class="dw-sec">
      <div class="dw-h">Nota y seguimiento</div>
      <textarea id="dwNota" rows="3" placeholder="Nota privada: qué falta, con quién hablaste…">${esc(n.texto || '')}</textarea>
      <div class="dw-quick">
        <span>Revisar:</span>
        ${quick.map(([l, d]) => `<button class="chip sm${n.fecha === d ? ' active' : ''}" onclick="setSeg('${d}')">${l}</button>`).join('')}
        <input type="date" id="dwFecha" value="${esc(n.fecha || '')}" onchange="setSeg(this.value)">
        ${n.fecha ? `<label class="dw-done"><input type="checkbox" ${n.hecho ? 'checked' : ''} onchange="guardarNota(fichaKey,{hecho:this.checked});renderFicha();refreshVisible()"> Hecho</label><button class="chip sm" onclick="setSeg('')">Quitar</button>` : ''}
      </div>
    </div>`;
  let cuerpo;
  if (fichaTab === 'act' && r) {
    cuerpo = `<div class="dw-cols"><div class="dw-col">${edicionHtml(key, r) || '<div class="dw-empty">Este ticket no se puede editar desde Despacho.</div>'}</div>
      <div class="dw-col">${sugerenciaHtml(r)}${waFichaHtml(r)}${confirmaFichaHtml(r)}</div></div>`;
  } else if (fichaTab === 'his') {
    cuerpo = `<div class="dw-cols"><div class="dw-col">${hiloHtml(key, 'todo')}</div>
      <div class="dw-col">${historialSedeHtml(key, r || cz)}<div class="dw-sec"><div class="dw-h">Cambios vistos por Despacho</div>
      ${hist.length ? `<ul class="dw-hist">${hist.map(e => `<li><span>${esc(cuando(e.ts))}</span>${esc(evTexto(e))}</li>`).join('')}</ul>` : `<div class="dw-empty">Sin cambios registrados${segSnap.start ? ' desde el ' + new Date(segSnap.start).toLocaleDateString('es-ES') : ''}.</div>`}
      </div></div></div>`;
  } else {
    cuerpo = `<div class="dw-cols"><div class="dw-col">
        <dl class="dw-data">${campos.map(([k, v]) => `${k ? `<dt>${esc(k)}</dt>` : ''}<dd${k ? '' : ' class="full"'}>${esc(v)}</dd>`).join('')}</dl>
        ${contactoHtml(r)}${(() => { const n = sedeOtras(key, r || cz).length; return n ? `<button class="dw-more" onclick="fichaIr('his')">Esta sede tiene ${plural(n, 'incidencia')} más (abiertas o cerradas en 15 días) →</button>` : ''; })()}
        ${materialHtml(key, r)}
        ${caducidadFichaHtml(key, r)}
      </div><div class="dw-col">${hiloHtml(key)}${notaHtml}</div></div>`;
  }
  p.innerHTML = `
    <div class="dw-head">
      <div class="dw-tit"><div class="dw-num mono">Nº ${esc(base.num)}${base.estado ? ` ${estadoPill(base.estado)}` : ''}</div>
      <div class="dw-sub">${esc([base.descSede, r && r.descCliente, base.operario].filter(Boolean).join(' · '))}</div></div>
      <div class="dw-hacts">
        ${url ? `<a class="btn sm pri" href="${esc(url)}" target="atgo-ticket" rel="noopener" title="Abrir en ATGO">ATGO ↗</a>` : ''}
        ${r ? `<button class="iconbtn" onclick="copiarFicha('${jsq(key)}')" title="Copiar ficha (para tu plantilla de Outlook)" aria-label="Copiar ficha">⧉</button>` : ''}
        <button class="iconbtn" onclick="copyText('${jsq(base.num)}')" title="Copiar Nº" aria-label="Copiar Nº">#</button>
        <button class="iconbtn" onclick="closeTicket()" title="Cerrar (Esc)" aria-label="Cerrar">✕</button>
      </div>
    </div>
    <nav class="dw-tabs">${tabs.map(([t, l]) => `<button class="${fichaTab === t ? 'on' : ''}" onclick="fichaIr('${t}')">${esc(l)}</button>`).join('')}</nav>
    ${cuerpo}`;
  const c2 = document.getElementById('edCom'), e2 = document.getElementById('edEst');
  if (c2 && prev.com && !c2.value) c2.value = prev.com;
  if (e2 && prev.est) e2.value = prev.est;
  if (prev.foco === 'edCom' && c2) c2.focus();
  if (!(editPend && editPend.key === key)) asPrev.forEach(([id, v]) => { const el = document.getElementById(id); if (el) el.value = v; });
  if (prev.foco && /^as/.test(prev.foco) && document.getElementById(prev.foco)) document.getElementById(prev.foco).focus();
  const ta = document.getElementById('dwNota');
  // La nota se guarda al dejar de escribir medio segundo (no en cada tecla) y siempre al salir del campo
  let tNota = null;
  const guardar = () => { clearTimeout(tNota); guardarNota(key, { texto: ta.value.trim() }); };
  if (ta) { ta.addEventListener('input', () => { clearTimeout(tNota); tNota = setTimeout(guardar, 500); }); ta.addEventListener('blur', () => { guardar(); refreshVisible(); }); }
}
// ---- Contacto del ticket: teléfono y correo, con clic para llamar o escribir ----
function contactoHtml(r) {
  if (!r) return '';
  const tel = String(r.telefono || '').replace(/[^\d+]/g, ''), mail = String(r.email || '').trim();
  const okMail = /^[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}$/i.test(mail);
  if (tel.length < 6 && !okMail) return '';
  return `<div class="dw-contacto">${tel.length >= 6 ? `<a class="btn sm" href="tel:${esc(tel)}" title="Llamar">${ico('telefono')} ${esc(r.telefono)}</a>` : ''}${okMail ? `<a class="btn sm" href="mailto:${esc(mail)}" title="Escribir">${ico('correo')} ${esc(mail)}</a>` : ''}</div>`;
}
// ---- Material: último comentario sobre el envío y el seguimiento de GLS si aparece en el hilo ----
function materialHtml(key, r) {
  if (!r || !esMaterial(r.estado)) return '';
  const h = hilos[key], items = h ? h.items.slice().sort((a, b) => b.ts - a.ts) : [];
  const com = items.find(i => /material|env[ií]|gls|pieza|recambio|stock|almac[eé]n|fabricante|repar/i.test(i.t || ''));
  let gls = null; for (const i of items) { const m = /https:\/\/[^\s"'<>]*gls[^\s"'<>]*/i.exec(i.t || ''); if (m) { gls = m[0]; break; } }
  return `<div class="dw-sec"><div class="dw-h">Material <small>${esc(r.estado)}</small></div>
    ${com ? `<div class="dw-txt last">${esc(com.t.slice(0, 400))}</div><div class="dw-empty">${esc(nombreCorto(com.n, com.u))} · ${esc(cuando(com.ts))}</div>` : '<div class="dw-empty">El hilo no dice nada del envío todavía.</div>'}
    ${gls ? `<a class="btn sm" href="${esc(gls)}" target="_blank" rel="noopener">Seguimiento GLS ↗</a>` : ''}</div>`;
}
// ---- Historial de la sede: las demás incidencias de esa sede (abiertas y cerradas en 15 días) ----
function sedeOtras(key, r) {
  if (!r || !(r.descSede || r.sede)) return [];
  const k = sedeKey(r), vistos = new Set([key]), out = [];
  [...rows, ...poolRows].forEach(x => { const t = tkey(x); if (!vistos.has(t) && sedeKey(x) === k) { vistos.add(t); out.push({ key: t, num: x.num, estado: x.estado, op: x.operario, f: x.fVisita ? 'visita ' + x.fVisita : 'sin fecha', abierta: true }); } });
  Object.values(cerradas).forEach(c => { if (!vistos.has(c.key) && sedeKey(c) === k) { vistos.add(c.key); out.push({ key: c.key, num: c.num, estado: c.estado, op: c.op, f: 'cerrada ' + cuando(c.ts), abierta: false }); } });
  return out;
}
function historialSedeHtml(key, r) {
  const l = sedeOtras(key, r); if (!l.length) return '';
  return `<div class="dw-sec"><div class="dw-h">Esta sede <small>${plural(l.length, 'incidencia')} más</small></div>
    <ul class="dw-sede">${l.map(x => `<li${x.abierta ? '' : ' class="cerr"'} data-key="${esc(x.key)}" onclick="openTicket('${jsq(x.key)}')"><span class="mono">${esc(String(x.num).slice(-5))}</span>${estadoPill(x.estado)}<span>${esc(x.op || '')}</span><small>${esc(x.f)}</small></li>`).join('')}</ul></div>`;
}
function setSeg(fecha) { guardarNota(fichaKey, { fecha, hecho: false }); renderFicha(); refreshVisible(); }

// ===== 13. Buscador rápido (Ctrl+K) =====
let palSel = 0, palItems = [];
const PAL_ACCIONES = [
  { t: 'Ir a Mi día', k: 'inicio hoy', run: () => showTab('dia') },
  { t: 'Ir a Incidencias', k: 'lista', run: () => showTab('inc') },
  { t: 'Ir a Planificación', k: 'semana manana rutas whatsapp', run: () => showTab('sem') },
  { t: 'Ver el próximo laborable (rutas y WhatsApp)', k: 'manana dia rutas', run: () => { setDay('man'); showTab('man'); } },
  { t: 'Enviar todas las rutas por WhatsApp', k: 'whatsapp tecnicos manana', run: () => { showTab('man'); enviarTodasRutas(); } },
  { t: 'Exportar incidencias a Excel', k: 'xlsx descargar', run: () => exportarExcel('inc') },
  { t: 'Atajos de teclado', k: 'teclas ayuda', run: () => abrirAtajos() },
  { t: 'Novedades de la versión', k: 'version cambios', run: () => abrirNovedades() },
  { t: 'Copiar resumen del día', k: 'informe responsable', run: () => copiarResumenJornada() },
  { t: 'Mis cambios en ATGO de hoy', k: 'ediciones historial comentarios asignaciones', run: () => abrirMisCambios('hoy') },
  { t: 'Visitas de hoy sin cerrar', k: 'cierre finalizar pendientes', run: () => abrirSinCerrar() },
  { t: 'Informe semanal', k: 'semana responsable cumplimiento', run: () => abrirInforme() },
  { t: 'Marcar novedades como vistas', k: 'leido', run: () => { marcarVistos(); refreshVisible(); toast('Novedades marcadas como vistas'); } },
  { t: 'Ver tickets a mi nombre', k: 'dispatcher amrg', run: () => { zonaSel = 'DISPATCHER'; showTab('inc'); } },
  { t: 'Abrir ATGO', k: 'sincronizar', run: () => abrirAtgo() }
];
function openPalette() {
  const o = document.getElementById('palette'); o.hidden = false;
  const i = document.getElementById('palInput'); i.value = ''; palSel = 0; palRender(); i.focus();
}
function closePalette() { document.getElementById('palette').hidden = true; }
function palRender() {
  const q = norm(document.getElementById('palInput').value), toks = q.split(/\s+/).filter(Boolean);
  const acc = PAL_ACCIONES.filter(a => !toks.length || toks.every(t => norm(a.t + ' ' + a.k).includes(t))).map(a => ({ type: 'a', a }));
  const tks = toks.length ? [...rows, ...poolRows].filter(r => { const hay = norm([r.num, r.operario, r.desOperario, r.estado, r.descSede, r.descCliente, r.domicilio, r.referencia, r.tipo, (notas[tkey(r)] || {}).texto, motivoTexto(tkey(r))].join(' ')); return toks.every(t => hay.includes(t)); }).slice(0, 30).map(r => ({ type: 't', r })) : [];
  const cer = toks.length ? Object.values(cerradas).filter(c => !rows.some(r => tkey(r) === c.key) && toks.every(t => norm([c.num, c.op, c.sede, c.cli, c.estado, c.motivo].join(' ')).includes(t))).slice(0, 10)
    .map(c => ({ type: 't', r: { key: c.key, num: c.num, operario: c.op, estado: 'Cerrada · ' + c.estado, descSede: c.sede } })) : [];
  palItems = toks.length ? [...tks, ...cer, ...acc] : acc;
  palSel = Math.min(palSel, Math.max(0, palItems.length - 1));
  document.getElementById('palList').innerHTML = palItems.length ? palItems.map((it, i) => it.type === 'a'
    ? `<li class="${i === palSel ? 'on' : ''}" data-i="${i}"><span class="pa">→</span>${esc(it.a.t)}</li>`
    : `<li class="${i === palSel ? 'on' : ''}" data-i="${i}"><b class="mono">${esc(it.r.num)}</b> <span>${esc(it.r.operario)} · ${esc(it.r.estado)}</span><small>${esc([it.r.descSede, motivoTexto(tkey(it.r)).slice(0, 90)].filter(Boolean).join(' · '))}</small></li>`).join('')
    : '<li class="none">Sin resultados</li>';
  const on = document.querySelector('#palList li.on'); if (on) on.scrollIntoView({ block: 'nearest' });
}
function palRun(i) {
  const it = palItems[i]; if (!it) return;
  closePalette();
  if (it.type === 'a') it.a.run(); else openTicket(tkey(it.r));
}


// ===== 14. Resumen del día =====
function copiarResumenJornada() {
  const ahora = new Date(), hoy = isoHoy();
  const cnt = (list, f) => { const c = {}; list.forEach(x => { const k = f(x); c[k] = (c[k] || 0) + 1; }); return c; };
  const fmt = c => Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · ');
  const evHoy = eventosPerfil().filter(e => isoHoy(new Date(e.ts)) === hoy);
  const M = nextWorkday(), fM = ddmmyyyy(M);
  const visM = rows.filter(r => esPresencial(r) && r.fVisita === fM && TECNICOS.includes(cleanInitials(r.operario)));
  const opsM = new Set(visM.map(r => r.operario));
  const sp = sinPlanificar();
  const tec = rows.filter(r => TECNICOS.includes(cleanInitials(r.operario)));
  const out = [
    `Resumen Despacho · ${DIAS[ahora.getDay()]} ${ddmmyyyy(ahora)} ${hhmm(ahora)}`,
    '',
    `Abiertas: ${tec.length} (${fmt(cnt(tec, r => r.estado))})`,
    `Por zona: ${fmt(cnt(tec, r => zonaDe(r.operario)))}`,
    `Hoy: ${plural(evHoy.filter(e => e.tipo === 'nuevo').length, 'nueva')} · ${evHoy.filter(e => e.tipo === 'salio').length} salieron de la lista · ${plural(evHoy.filter(e => e.tipo === 'estado').length, 'cambio')} de estado`,
    `${diaLargo(M).replace(/^./, c => c.toUpperCase())}: ${plural(visM.length, 'visita')} presenciales · ${plural(opsM.size, 'técnico')} · ${TECNICOS.length - opsM.size} libres`,
    `Sin planificar: ${sp.sinFecha.length} sin fecha · ${sp.vencidas.length} con la visita vencida`,
    `Parados: ${parados().length}`
  ];
  const mio = rows.filter(r => esMio(r.operario)).length;
  if (mio) out.push(`A mi nombre (por asignar): ${mio}`);
  copyText(out.join('\n'));
}

// ===== 10. Pantalla Mi día =====
function updateDiaBadge() {
  const b = document.getElementById('diaBadge'); if (!b) return;
  const n = noVistos().length;
  b.textContent = n > 99 ? '99+' : n; b.hidden = !n;
  if (typeof dnMenu === 'function') dnMenu();   // diseño nuevo: números del menú lateral (ajustes.js)
}
let refrescoPendiente = false;
function refreshVisible() {
  updateDiaBadge(); updateSinBadge();
  // Con un campo en uso no se repinta la vista: se hace al soltarlo (ver ocupado() en app.js)
  if (typeof ocupado === 'function' && ocupado()) { refrescoPendiente = true; return; }
  refrescoPendiente = false;
  const vis = id => document.getElementById(id).style.display !== 'none', y = window.scrollY;
  if (vis('viewDia')) renderDia();
  if (vis('viewInc') && rows.length) render();
  if (vis('viewMan')) renderManana();
  if (vis('viewSem')) renderSemana();
  if (vis('viewSin')) renderSin();
  if (vis('viewCtl')) renderControl();
  if (Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y);
  if (fichaKey && !document.getElementById('drawer').hidden && document.activeElement && !['dwNota', 'edCom', 'edEst', 'asOp', 'asFecha', 'asH1', 'asH2'].includes(document.activeElement.id)) renderFicha();
}
function ticketLi(r, extra, cls) {
  return `<li class="${cls || ''}" data-key="${esc(tkey(r))}"><b class="mono">${esc(r.num)}</b><span class="op">${esc(r.operario || '')}</span><span class="tx">${esc(r.descSede || r.domicilio || '—')}</span>${extra ? `<span class="ex">${extra}</span>` : ''}</li>`;
}
// ===== Mi día: lo pendiente como lista de tareas y las herramientas como botones con icono =====
const TAREA_NIV = ['alta', 'media', 'baja'];
function tareaHtml(x) {
  const cab = `<span class="t-dot"></span><b class="t-n">${esc(String(x.c))}</b><span class="t-tx"><span class="t-t">${esc(x.t)}</span><small>${esc(x.s)}</small></span>`;
  if (!x.id) return `<button class="tarea t-${x.n}" data-go="${x.go}">${cab}<span class="t-ir">${esc(x.ir)} ›</span></button>`;
  return `<section class="dsec tarea t-${x.n}" id="${x.id}"><div class="dsh">${cab}</div><div class="t-b">${x.b}</div></section>`;
}
// Herramientas del día: [icono, texto, número, aviso, acción, explicación]. Las usan Mi día y el menú del diseño nuevo (dnMenu, ajustes.js)
function herramientasDia() {
  if (typeof revisionPendientes !== 'function') return [];   // ajustes.js aún no ha cargado (primer pintado)
  const qh = queHacerLista().filter(x => !riesgoVisto(x)), qhU = qh.filter(x => x.peso >= 85).length, rev = revisionPendientes().length;
  const man = mananaComprobaciones().lista.filter(x => x.n).length, c = misCambios('hoy'), mal = c.filter(e => !e.ok).length;
  const sc = horaPasada(horaCierre()) && tecCfg.cierreOn !== false ? sinCerrarHoy().length : 0;
  const h = [
    ['rayo', 'Qué hacer ahora', qh.length, qhU, 'abrirQueHacer()', 'Lo que corre más riesgo ahora mismo, de más a menos urgente'],
    ['sol', 'Revisión de la mañana', rev, rev, 'abrirRevision()', `Incidencias sin cerrar con fecha de visita de los últimos ${REV_DIAS} días`],
    ['calendario', 'Mañana listo', man || '✓', man && horaPasada('15:00'), 'abrirMananaListo()', 'Lo que falta por dejar resuelto para el próximo día laborable'],
    sc && ['alerta', 'Sin cerrar hoy', sc, sc, 'abrirSinCerrar()', 'Visitas de hoy que siguen en PRESENCIAL sin «finalizado» del técnico'],
    ['historial', 'Mis cambios', c.length ? c.length + (mal ? ` · ${mal} ✕` : '') : '', mal, "abrirMisCambios('hoy')", 'Todo lo que has hecho hoy en ATGO desde Despacho, con su resultado'],
    ['reparto', 'Propuesta del día', '', 0, 'abrirPropuesta()', 'Reparte lo pendiente de asignar de tu zona'],
    ['copiar', 'Copiar resumen', '', 0, 'copiarResumenJornada()', 'Texto listo para pegar a tu responsable'],
    ['grafico', 'Informe semanal', '', 0, 'abrirInforme()', 'Informe de la semana, con histórico de 8 semanas']
  ].filter(Boolean);
  return h;
}
function herramientasDiaHtml() {
  const h = herramientasDia(); if (!h.length) return '';
  return `<nav class="herr" aria-label="Herramientas del día">${h.map(([i, l, n, aviso, fn, tit]) => `<button class="herr-b${aviso ? ' aviso' : ''}" onclick="${fn}" title="${esc(tit)}">${ico(i)}<span>${esc(l)}</span>${n !== '' && n !== 0 ? `<i>${esc(String(n))}</i>` : ''}</button>`).join('')}</nav>`;
}
function conflictosHtml(cM) {
  return `<ul class="tlist">${cM.map(c => `<li class="due" data-key="${esc(c.keys[0])}"><b class="mono">${esc(c.op)}</b><span class="tx">${esc(c.texto)}</span><span class="ex">${esc(c.tipo === 'solape' ? 'solape' : c.tipo === 'gls' ? 'GLS' : 'carga')}</span></li>`).join('')}</ul>`;
}
function materialDiaHtml(mat) {
  return (mat.listos.length ? `<div class="dnote" style="margin:0 0 4px">Listas para visita (material movido)</div><ul class="tlist">${mat.listos.map(x => ticketLi(x.r, 'a PRESENCIAL ' + esc(cuando(x.ts)), 'due')).join('')}</ul>` : '')
    + (mat.enMaterial.length ? `<div class="dnote" style="margin:6px 0 4px">En PTE. MOVER MATERIAL</div><ul class="tlist">${mat.enMaterial.map(x => ticketLi(x.r, x.ts ? 'desde ' + esc(cuando(x.ts)) : '')).join('')}</ul>` : '');
}
// ===== Mi día como mesa de trabajo: cifras del día · Ahora · Tu equipo · Seguimiento =====
// Ahora: lo urgente (queHacerLista + Sin asignar de tu zona) con su acción. Asignar va por asignarLote (confirmación,
// comprobación y sin reintentos), al ★ de recomendar y, si ya va cerca otro día, para ese día.
const AHORA_MAX = 8;
// Mañana listo usa funciones de ajustes.js: en el primer pintado (antes de cargarlo) esa parte se deja para el siguiente
const mananaPuede = () => typeof sinCerrarHoy === 'function' && typeof revisionPendientes === 'function';
let ahoraTodas = false, novTipo = '';
// Riesgos vistos: se ocultan hasta mañana. Cuentan por incidencia y tipo de riesgo (peso): si aparece otro, vuelve a salir.
const RIESGO_KEY = 'dispatcher_riesgos_vistos_v1';
let riesgosVistos = lsGet(RIESGO_KEY, {}), riesgosVer = false;
const riesgoId = x => tkey(x.r) + '|' + x.peso;
const riesgoVisto = x => riesgosVistos[riesgoId(x)] === isoHoy();
function riesgoMarcar(id, si) {
  const hoy = isoHoy();
  Object.keys(riesgosVistos).forEach(k => { if (riesgosVistos[k] !== hoy) delete riesgosVistos[k]; });   // los de otros días ya no cuentan
  if (si) riesgosVistos[id] = hoy; else delete riesgosVistos[id];
  lsSet(RIESGO_KEY, riesgosVistos); renderDia(true); if (typeof dnMenu === 'function') dnMenu();
  if (si) toast('Visto: no vuelve a salir hasta mañana (si sigue igual)');
}
function ahoraLista() {
  const l = queHacerLista(), ks = new Set(l.map(x => tkey(x.r)));
  sinListas().mias.forEach(r => { if (!ks.has(tkey(r))) l.push({ r, peso: 50, motivo: 'Sin asignar en tu zona' }); });
  return l.sort((a, b) => b.peso - a.peso);
}
function ahoraFila(x) {
  const r = x.r, k = tkey(r), niv = x.peso >= 85 ? 3 : x.peso >= 70 ? 2 : 1, lugar = [r.poblacion].filter(v => v && v !== 'NULL').join('');
  let rec = null, acc = '';
  if (esPool(r)) {
    rec = (recomendar(r, new Date()) || [])[0] || null;
    if (rec && puedePlanificar()) acc = `<button class="btn sm pri" onclick="ahoraAsignar('${jsq(k)}','${jsq(rec.op)}')" title="Pide confirmación antes de guardar en ATGO">Asignar a ${esc(rec.op)}</button>`;
  }
  const recTx = rec ? ` · ★ <b>${esc(rec.op)}</b> ${esc(rec.sede ? 'misma sede' : rec.cerca ? cercaTexto(rec.cerca) : rec.carga ? plural(rec.carga, 'visita') + ' hoy' : 'libre hoy')}` : '';
  return `<div class="ah-it n${niv}"><span class="qh-dot n${niv}"></span>
    <div class="ah-tx"><div class="ah-l1"><a href="#" class="mono" onclick="openTicket('${jsq(k)}');return false">${esc(String(r.num).slice(-6))}</a> <b>${esc(r.descSede || r.descCliente || '—')}</b>${lugar ? ' · ' + esc(lugar) : ''}${esPool(r) ? '' : ' · ' + esc(cleanInitials(r.operario))}</div>
      <div class="ah-m">${esc(x.motivo)}${recTx}</div></div>
    <div class="ah-acc">${acc}<button class="btn sm" onclick="openTicket('${jsq(k)}')">Ficha</button>${esPool(r) ? '' : riesgoVisto(x)
      ? `<button class="btn sm ghost" onclick="riesgoMarcar('${jsq(riesgoId(x))}',false)" title="Volver a mostrarlo hoy">Mostrar</button>`
      : `<button class="iconbtn sm ah-visto" onclick="riesgoMarcar('${jsq(riesgoId(x))}',true)" title="Visto: ocultar hasta mañana" aria-label="Marcar como visto hasta mañana">✓</button>`}</div></div>`;
}
// Primero lo que está por asignar en tu zona (se resuelve con un clic), después los riesgos
function ahoraHtml() {
  if (!mananaPuede()) return '';
  const l = ahoraLista(), por = l.filter(x => esPool(x.r)), todos = l.filter(x => !esPool(x.r));
  const vistos = todos.filter(riesgoVisto), riesgo = riesgosVer ? todos : todos.filter(x => !riesgoVisto(x));
  if (!por.length && !riesgo.length) return `<div class="tarea-ok">${ico('ok')} Nada urgente ahora mismo.${vistos.length ? ` <button class="btn sm ghost" onclick="riesgosVer=true;renderDia(true)">Ver ${plural(vistos.length, 'riesgo')} visto${vistos.length === 1 ? '' : 's'} hoy</button>` : ''}</div>`;
  const vis = ahoraTodas ? riesgo : riesgo.slice(0, Math.max(3, AHORA_MAX - por.length));
  const grupo = (id, tit, n, cuerpo, extra) => `<section class="dsec dgrupo dsub" id="${id}"><div class="dsh"><h4 class="ah-g">${tit} · ${n}</h4>${extra || ''}</div><div class="dg-c">${cuerpo}</div></section>`;
  return `${por.length ? grupo('gPor', 'Por asignar', por.length, `<div class="ah-lista">${por.map(ahoraFila).join('')}</div>`) : ''}
    ${riesgo.length || vistos.length ? grupo('gRiesgo', 'Riesgos', riesgo.length, `<div class="ah-lista">${vis.map(ahoraFila).join('')}</div>
      ${riesgo.length > vis.length || ahoraTodas ? `<button class="btn sm ghost ah-mas" onclick="ahoraTodas=!ahoraTodas;renderDia(true)">${ahoraTodas ? 'Ver menos' : 'Ver los ' + riesgo.length + ' riesgos'}</button>` : ''}`,
      vistos.length ? `<button class="btn sm ghost ah-vistos" onclick="riesgosVer=!riesgosVer;renderDia(true)">${riesgosVer ? 'Ocultar los vistos' : plural(vistos.length, 'visto') + ' hoy · Mostrar'}</button>` : '') : ''}`;
}
async function ahoraAsignar(k, op) {
  const r = ticketDe(k); if (!r) return;
  const rec = (recomendar(r, new Date()) || []).find(x => x.op === op), f = rec && rec.cerca ? isoHoy(parseEs(rec.cerca.f)) : '';
  const res = await asignarLote([{ key: k, codOpe: op, ...(f ? { fechaVisita: f } : {}) }], 'Asignar en ATGO');
  if (res && res.okKeys.length) { quitarDeSinAsignar(res.okKeys); renderDia(true); }
}
// Cifras del día: cada una lleva a su vista
function diaCifrasHtml(cads, cadV, cadU, sin) {
  if (!mananaPuede()) return '';
  const ru = rutaHoy().filter(x => TECNICOS.includes(cleanInitials(x.op))), hechas = ru.filter(x => x.st === 'd' || x.st === 't').length, curso = ru.filter(x => x.st === 'c').length;
  const olv = sinListas().mias.filter(olvidada).length, man = mananaPuede() ? mananaComprobaciones() : null, faltan = man ? man.lista.filter(x => x.n).length : 0;
  const A = typeof asigListas === 'function' && asigDatos ? asigListas() : null;
  const it = (cls, fn, tit, n, sub, extra) => `<button class="dk ${cls}" onclick="${fn}"><span class="dk-t">${tit}</span><b>${n}</b><span class="dk-s">${sub}</span>${extra || ''}</button>`;
  return `<div class="dia-kpi">
    ${it(ru.length && hechas === ru.length ? 'ok' : '', "showTab('inc')", 'Visitas de hoy', ru.length ? `${hechas}<small>/${ru.length}</small>` : '—', ru.length ? (curso ? curso + ' en curso' : hechas === ru.length ? 'todas hechas' : (ru.length - hechas) + ' por hacer') : 'sin visitas enrutadas', ru.length ? `<span class="dk-bar"><i style="width:${Math.round(hechas * 100 / ru.length)}%"></i></span>` : '')}
    ${it(sin ? 'alta' : 'ok', "showTab('sin')", 'Sin asignar', sin, sin ? 'en tu zona' + (olv ? ` · ${olv} ⏰` : '') : 'nada en tu zona')}
    ${it(cadV ? 'alta' : cadU ? 'media' : 'ok', "diaAbrir('tCad')", 'Caducidades', cadV + cadU, cads.length ? [cadV && plural(cadV, 'vencida'), cadU && cadU + ' en 24 h', (cads.length - cadV - cadU) && (cads.length - cadV - cadU) + ' en 48 h'].filter(Boolean).join(' · ') : 'ninguna en 48 h')}
    ${A ? it(A.pendHoy ? 'media' : 'ok', "sinVista='asig';showTab('sin')", 'Asignadas hoy', A.pendHoy, A.pendHoy ? 'sin revisar' : 'todo revisado') : ''}
    ${man ? it(faltan ? (horaPasada('15:00') ? 'media' : '') : 'ok', 'abrirMananaListo()', 'Mañana ' + esc(DIAS[man.M.getDay()]), faltan || ico('ok'), faltan ? (faltan === 1 ? 'falta 1 cosa' : `faltan ${faltan} cosas`) : plural(man.visitas, 'visita') + ' · listo') : ''}
  </div>`;
}
// Columna de Mi día plegable (pulsando su título o con «plegar/desplegar todo» de arriba); se recuerda como las demás
function diaGrupo(id, tit, cuerpo) { return cuerpo ? `<section class="dsec dgrupo" id="${id}"><div class="dsh"><h3 class="dia-tit">${tit}</h3></div><div class="dg-c">${cuerpo}</div></section>` : ''; }
function diaAbrir(id) { ['gPend', id].forEach(x => { if (plegada(x)) plegar(x, false); }); const s = document.getElementById(id); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
// Libre: técnico del perfil, disponible hoy y sin visitas de hoy pendientes ni en curso (como en Despacho móvil)
function estaLibre(op, ruta) { const o = cleanInitials(op); return TECNICOS.includes(o) && !noDisponible(o) && !(ruta || rutaHoy()).some(x => cleanInitials(x.op) === o && (x.st === 'p' || x.st === 'c')); }
function libresAhora(ruta) { if (!rows.length) return []; const ru = ruta || rutaHoy(); return TECNICOS.filter(op => estaLibre(op, ru)).map(op => ({ op, n: ru.filter(x => cleanInitials(x.op) === op).length })); }
function libresHtml() {
  const l = libresAhora(); if (!l.length) return '';
  return `<div class="eq-card"><div class="eq-mh"><b>Libres ahora · ${l.length}</b><span>sin visitas pendientes hoy</span></div><div class="eq-libs">${l.map(x => `<button class="eq-libre" onclick="showTab('sin')" title="Ir a Sin asignar para darle trabajo"><span class="libre-tag">LIBRE</span><b>${esc(x.op)}</b><small>${esc(zonaDe(x.op))} · ${x.n ? 'terminó ' + (x.n === 1 ? 'su visita' : 'sus ' + x.n + ' visitas') : 'sin visitas hoy'}</small></button>`).join('')}</div></div>`;
}
// Tu equipo: solo lo que pide atención (sin actividad, no disponibles con incidencias, sobrecargas y solapes) y mañana
function equipoAvisos() {
  const out = [], ruta = rutaHoy().filter(x => TECNICOS.includes(cleanInitials(x.op)));
  if (horaPasada(tecCfg.inactHora || '11:00')) [...new Set(ruta.map(x => cleanInitials(x.op)))].forEach(op => {
    const l = ruta.filter(x => cleanInitials(x.op) === op);
    if (l.every(x => x.st === 'p')) out.push({ n: 'alta', op, t: `no ha iniciado ninguna de sus ${plural(l.length, 'visita')}`, k: tkey(l[0].r) });
  });
  TECNICOS.forEach(op => { if (!noDisponible(op)) return; const l = rows.filter(r => cleanInitials(r.operario) === op); if (l.length) out.push({ n: 'alta', op, t: `${ausenciaTexto(op)} con ${plural(l.length, 'incidencia')} por reasignar`, go: 'inc' }); });
  conflictos(todayStr()).forEach(c => out.push({ n: 'media', op: c.op, t: c.texto, k: c.keys[0] }));
  return out;
}
function equipoHtml() {
  if (!mananaPuede()) return '';
  const av = equipoAvisos(), man = mananaComprobaciones(), f = ddmmyyyy(man.M);
  const libres = TECNICOS.filter(op => !noDisponible(op, man.M) && !rows.some(r => r.fVisita === f && esPresencial(r) && cleanInitials(r.operario) === op));
  const sinHora = rows.filter(r => r.fVisita === f && esPresencial(r) && TECNICOS.includes(cleanInitials(r.operario)) && !r.desdeHora).length;
  const faltan = man.lista.filter(x => x.n);
  const avHtml = av.length ? `<ul class="eq-l">${av.map(a => `<li class="${a.n}"><button onclick="${a.k ? `openTicket('${jsq(a.k)}')` : "showTab('inc')"}"><b>${esc(a.op)}</b><span>${esc(a.t)}</span></button></li>`).join('')}</ul>`
    : `<div class="tarea-ok">${ico('ok')} Equipo en orden: sin visitas por empezar, solapes ni sobrecargas.</div>`;
  return `${libresHtml()}<div class="eq-card">${avHtml}</div>
    <div class="eq-card eq-man"><div class="eq-mh"><b>Mañana · ${esc(diaLargo(man.M))}</b><span>${plural(man.visitas, 'visita')}</span></div>
      <ul class="eq-ml">
        <li class="${libres.length ? 'media' : 'ok'}">${libres.length ? `<b>Sin ruta (${libres.length}):</b> ${esc(libres.slice(0, 8).join(', '))}${libres.length > 8 ? ' y ' + (libres.length - 8) + ' más' : ''}` : 'Todos tus técnicos tienen ruta'}</li>
        ${sinHora ? `<li class="media">${plural(sinHora, 'visita')} sin hora</li>` : ''}
        ${faltan.map(x => `<li class="alta">${x.n} · ${esc(x.t.toLowerCase())}</li>`).join('')}
      </ul>
      <button class="btn sm" onclick="abrirMananaListo()">Mañana listo${faltan.length ? ' · faltan ' + faltan.length : ' ✓'}</button></div>`;
}
// Piloto (modo sombra), si hay servidor
function pilotoHtml() {
  const d = typeof srvUltimo !== 'undefined' && srvUltimo && srvUltimo.ok ? srvUltimo.d : null, so = d && d.sombra;
  if (!so) return '';
  const h = so.hoy || {}, pct = h.conProp ? Math.round(h.top1 * 100 / h.conProp) : null, A = typeof asigListas === 'function' && asigDatos ? asigListas() : null;
  return `<button class="eq-card pil" onclick="srvAbrir(event)" title="⚙ › Servidor › Modo sombra">
    <span class="pil-t">${ico('rayo')} Piloto · modo sombra</span>
    <span class="pil-n">${pct == null ? '—' : pct + ' %'}<small>${pct == null ? 'aún sin comparar hoy' : `acierta el primero (${h.top1} de ${h.conProp} hoy)`}</small></span>
    <span class="pil-s">${plural(so.activas || 0, 'propuesta')} abierta${so.activas === 1 ? '' : 's'}${A && A.pendHoy ? ` · ${A.pendHoy} asignadas sin revisar` : ''}</span></button>`;
}
const NOV_TIPOS = { nuevo: 'nuevas', tecnico: 'reasignadas', estado: 'de estado', visita: 'visitas movidas', salio: 'salieron', comentario: 'comentarios', ruta: 'rutas cambiadas' };
function renderDia(force) {
  const root = document.getElementById('viewDia');
  if (!force && typeof ocupado === 'function' && ocupado()) { refrescoPendiente = true; return; }   // se repinta al soltar el campo (app.js)
  const ahora = new Date();
  const fecha = `${DIAS[ahora.getDay()]} ${ahora.getDate()} de ${ahora.toLocaleDateString('es-ES', { month: 'long' })}`.replace(/^./, c => c.toUpperCase());
  if (!rows.length) {
    root.innerHTML = `<div class="dia-top"><h1>${esc(fecha)}</h1></div>
      <div class="empty"><h2>Sin incidencias cargadas</h2><div>Conecta ATGO para ver tu día.</div>
      <div class="acts" style="justify-content:center;margin-top:12px"><button class="btn pri" onclick="abrirAtgo()">Abrir ATGO</button><button class="btn" onclick="showTab('inc')">Cómo conectarlo</button></div></div>
`;
    return;
  }
  const nv = noVistos(), mio = rows.filter(r => esMio(r.operario));
  const M = nextWorkday();
  const evPerfil = eventosPerfil(), evHoy = evPerfil.filter(e => isoHoy(new Date(e.ts)) === isoHoy()).length;
  const mat = material(), cads = caducidadesProximas(), sin = sinListas().mias.length;
  const cadV = cads.filter(x => cadNivel(x.c) === 'venc').length, cadU = cads.filter(x => cadNivel(x.c) === 'urg').length;
  const confSedes = conflictosSede(), confSedesDia = confSedes.filter(c => c.mismoDia.length).length, cM = conflictos(ddmmyyyy(M));
  // Lo pendiente, de más a menos urgente: solo sale lo que tiene algo. n: 'alta' (rojo), 'media' (ámbar), 'baja' (gris)
  // Con «id» es plegable y lleva su lista; con «go» o «fn» lleva a otra vista.
  const tareas = [
    cads.length && { id: 'tCad', n: cadV + cadU ? 'alta' : 'media', c: cads.length, t: 'Caducidades', s: [cadV && plural(cadV, 'vencida'), cadU && cadU + ' en 24 h', cads.length - cadV - cadU && (cads.length - cadV - cadU) + ' en 48 h'].filter(Boolean).join(' · '),
      b: `<ul class="tlist">${cads.slice(0, 25).map(x => ticketLi(x.r, cadBadge(x.r), cadNivel(x.c) === 'venc' || cadNivel(x.c) === 'urg' ? 'due' : '')).join('')}${cads.length > 25 ? `<li class="more">y ${cads.length - 25} más…</li>` : ''}</ul>` },
    sin && { go: 'sin', n: 'alta', c: sin, t: 'Sin asignar', s: 'en tu zona', ir: 'Asignar' },
    confSedes.length && { id: 'tSedes', n: confSedesDia ? 'alta' : 'media', c: confSedes.length, t: 'Sedes con 2 técnicos', s: confSedesDia ? confSedesDia + ' el mismo día' : 'en días distintos', b: conflictosSedeHtml(confSedes) },
    cM.length && { id: 'tConf', n: 'media', c: cM.length, t: 'Conflictos del ' + DIAS[M.getDay()], s: 'solapes, sobrecargas o GLS', b: conflictosHtml(cM) },
    (mat.listos.length || mat.enMaterial.length) && { id: 'tMat', n: mat.listos.length ? 'media' : 'baja', c: mat.listos.length || mat.enMaterial.length, t: mat.listos.length ? 'Material movido' : 'Pendiente de mover material', s: mat.listos.length ? 'listas para visita' + (mat.enMaterial.length ? ` · ${mat.enMaterial.length} esperando material` : '') : 'en PTE. MOVER MATERIAL', b: materialDiaHtml(mat) },
    mio.length && { go: 'mio', n: 'baja', c: mio.length, t: 'A tu nombre', s: 'por asignar a un técnico', ir: 'Ver' }
  ].filter(Boolean).sort((a, b) => TAREA_NIV.indexOf(a.n) - TAREA_NIV.indexOf(b.n));
  const urg = tareas.filter(x => x.n === 'alta').length;
  const resumen = !tareas.length ? 'Todo al día' : `${plural(tareas.length, 'cosa')} pendiente${tareas.length === 1 ? '' : 's'}${urg ? ` · ${urg} urgente${urg === 1 ? '' : 's'}` : ''}`;
  const feedBase = evPerfil.filter(e => novFiltro === 'nv' ? !e.visto : novFiltro === 'hoy' ? isoHoy(new Date(e.ts)) === isoHoy() : true);
  const porTipo = {}; feedBase.forEach(e => { porTipo[e.tipo] = (porTipo[e.tipo] || 0) + 1; });
  if (novTipo && !porTipo[novTipo]) novTipo = '';
  const feed = feedBase.filter(e => !novTipo || e.tipo === novTipo).slice(0, 80);
  // Todo visto: se enseñan los últimos cambios de hoy, atenuados
  const ultimos = !feedBase.length && novFiltro === 'nv' ? evPerfil.filter(e => isoHoy(new Date(e.ts)) === isoHoy()).slice(0, 5) : [];
  const evLi = e => `<li class="${e.visto ? '' : 'nv'}${evImportante(e) ? ' imp' : ''}" data-key="${esc(e.tipo === 'ruta' ? '' : e.key)}" ${e.tipo === 'ruta' ? 'data-go="man"' : ''}>
          <span class="t">${esc(cuando(e.ts))}</span>
          <span class="w">${e.num ? `<b class="mono">${esc(e.num)}</b> · ` : ''}${esc(e.op)}${e.sede ? ' · ' + esc(e.sede) : ''}</span>
          <span class="x tipo-${e.tipo}">${esc(evTexto(e))}</span></li>`;
  root.innerHTML = `<div class="dia-wrap">
    <p class="dia-hola dn-solo">${ahora.getHours() < 14 ? 'Buenos días' : ahora.getHours() < 21 ? 'Buenas tardes' : 'Buenas noches'}</p>
    <div class="dia-top"><h1>${esc(fecha)}</h1><span class="dia-res${urg ? ' urg' : tareas.length ? '' : ' ok'}">${tareas.length ? '' : ico('ok') + ' '}${esc(resumen)}</span></div>
    ${herramientasDiaHtml()}
    ${diaCifrasHtml(cads, cadV, cadU, sin)}
    <div class="dia-ca">${diaGrupo('gAhora', 'Ahora', ahoraHtml())}
    ${diaGrupo('gPend', 'Pendiente por tipo', `<div class="tareas">${tareas.length ? tareas.map(tareaHtml).join('') : `<div class="tarea-ok">${ico('ok')} Nada pendiente: sin caducidades ni incidencias sin asignar.</div>`}</div>`)}</div>
    <div class="dia-eq">${diaGrupo('gEquipo', 'Tu equipo', equipoHtml())}</div>
    <div class="dia-cb">${diaGrupo('gSeg', 'Seguimiento', pilotoHtml() + `
    <section class="dsec" id="secNov">
      <div class="dsh"><h2>Novedades</h2><small>${nv.length ? `<b class="dia-nv">${nv.length} sin ver</b> · ` : ''}${evHoy} hoy</small>
        <span class="seg mini">${[['nv', 'Sin ver'], ['hoy', 'Hoy'], ['all', 'Todo']].map(([v, l]) => `<button class="segb${novFiltro === v ? ' on' : ''}" onclick="novFiltro='${v}';renderDia()">${l}</button>`).join('')}</span>
        ${nv.length ? '<button class="btn sm ghost" onclick="marcarVistos();renderDia()">Marcar todo visto</button>' : ''}</div>
      ${Object.keys(porTipo).length > 1 ? `<div class="nov-tipos">${Object.keys(NOV_TIPOS).filter(t => porTipo[t]).map(t => `<button class="nov-t${novTipo === t ? ' on' : ''}" aria-pressed="${novTipo === t}" onclick="novTipo=novTipo==='${t}'?'':'${t}';renderDia()"><b>${porTipo[t]}</b> ${NOV_TIPOS[t]}</button>`).join('')}</div>` : ''}
      ${feed.length ? `<ul class="feed">${feed.map(evLi).join('')}</ul>`
        : `<div class="dempty">${segSnap.start ? (novFiltro === 'nv' ? 'Todo visto.' + (ultimos.length ? ' Lo último de hoy:' : ' Despacho compara cada actualización de ATGO y te muestra aquí lo que cambie.') : 'Sin cambios en este periodo.') : 'Empezará a detectar cambios en la próxima actualización de ATGO.'}</div>${ultimos.length ? `<ul class="feed vistos">${ultimos.map(evLi).join('')}</ul>` : ''}`}
    </section>`)}</div>
  </div>`;
  aplicarPliegues(root);
}

// ===== Ajustes: avisos y copia de seguridad =====
// Ajustes (toggleCfg, renderCfg): ajustes.js

function exportBackup() {
  const data = datosCopia();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'), d = new Date();
  a.href = URL.createObjectURL(blob);
  a.download = `despacho-copia-${isoHoy(d)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Copia exportada');
}
document.getElementById('backupInput').addEventListener('change', e => { const f = e.target.files[0]; if (f) restoreBackup(f); e.target.value = ''; });
function restoreBackup(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const d = JSON.parse(reader.result);
      if (d && d.app === 'panel-despacho-perfiles') { importarPerfilesDatos(d); return; }   // archivo solo de perfiles (ajustes.js)
      if (!d || d.app !== 'panel-despacho') throw new Error('no es una copia de Despacho');
      const hechos = [];
      if (d.riesgosVistos && typeof d.riesgosVistos === 'object') { riesgosVistos = { ...riesgosVistos, ...d.riesgosVistos }; lsSet(RIESGO_KEY, riesgosVistos); }
      if (d.asigRevisadas && typeof d.asigRevisadas === 'object') { asigRev = { ...asigRev, ...d.asigRevisadas }; lsSet(ASIG_KEY, asigRev); }
      if (d.notas && typeof d.notas === 'object') { notas = { ...notas, ...d.notas }; lsSet(NOTAS_KEY, notas); hechos.push(Object.keys(d.notas).length + ' notas'); }
      if (d.avisos && typeof d.avisos === 'object') { avisos = { ...avisos, ...d.avisos, on: avisos.on }; lsSet(AVI_KEY, avisos); }
      if (d.tecnicos && typeof d.tecnicos === 'object') { tecCfg = { ...tecCfg, ...d.tecnicos, tel: { ...tecCfg.tel, ...(d.tecnicos.tel || {}) } }; saveTec(); hechos.push('teléfonos'); }
      if (d.cerradas && typeof d.cerradas === 'object') { cerradas = { ...d.cerradas, ...cerradas }; podarCerradas(); hechos.push('cerradas'); }
      if (d.jornadas && typeof d.jornadas === 'object') { jornadas = { ...d.jornadas, ...jornadas }; lsSet(JORN_KEY, jornadas); }
      if (d.perfiles && d.perfiles.tecs && lsSet(PERFIL_KEY, { ...d.perfiles, activo: PERFIL, matriz1: true, conocidos: Array.isArray(d.perfiles.conocidos) ? d.perfiles.conocidos : BASE_OPS })) hechos.push('perfiles (se aplican al recargar)');   // matriz1: una copia antigua no vuelve a la lista matriz al recargar
      if (d.altaMemoria && typeof d.altaMemoria === 'object') lsSet(ALTA_MEM_KEY, { ...lsGet(ALTA_MEM_KEY, {}), ...d.altaMemoria });
      if (d.histCoord && typeof d.histCoord === 'object') lsSet(HIST_COORD_KEY, { ...d.histCoord, ...lsGet(HIST_COORD_KEY, {}) });
      if (Array.isArray(d.filtros)) { filtrosGuardados = d.filtros; lsSet(FILTROS_KEY, d.filtros); }
      refreshVisible();
      toast('Restaurado: ' + (hechos.join(', ') || 'nada que restaurar'));
    } catch (err) { toast('No se pudo restaurar: ' + err.message); }
  };
  reader.readAsText(file);
}

// ===== Eventos globales =====
document.addEventListener('keydown', e => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
  const pal = document.getElementById('palette');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); pal.hidden ? openPalette() : closePalette(); return; }
  if (!pal.hidden) {
    if (e.key === 'Escape') closePalette();
    else if (e.key === 'ArrowDown') { e.preventDefault(); palSel = Math.min(palItems.length - 1, palSel + 1); palRender(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); palSel = Math.max(0, palSel - 1); palRender(); }
    else if (e.key === 'Enter') { e.preventDefault(); palRun(palSel); }
    else if (e.key === 'ArrowRight' && palItems[palSel] && palItems[palSel].type === 't') { e.preventDefault(); palAcciones(palItems[palSel]); }   // acciones sobre el ticket (ajustes.js)
    return;
  }
  if (e.key === 'Escape' && !document.getElementById('modal').hidden) { cerrarModal(); return; }
  if (e.key === 'Escape' && !document.getElementById('drawer').hidden) { closeTicket(); return; }
  if (!typing && e.key === '/') { e.preventDefault(); openPalette(); }
});
document.getElementById('palInput').addEventListener('input', () => { palSel = 0; palRender(); });
document.getElementById('palList').addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) palRun(+li.dataset.i); });
document.getElementById('palette').addEventListener('click', e => { if (e.target.id === 'palette') closePalette(); });
// Ventanas (#modal): pulsar fuera cierra, como Esc (una confirmación cuenta como «Cancelar»). Solo si el clic empieza y
// acaba fuera: al seleccionar texto dentro y soltar fuera no se cierra. Lo escrito en Nueva incidencia se conserva.
{ const m = document.getElementById('modal'); let fuera = false;
  m.addEventListener('pointerdown', e => { fuera = e.target === m; });
  m.addEventListener('click', e => { if (fuera && e.target === m) cerrarModal(); fuera = false; }); }
document.getElementById('drawer').addEventListener('click', e => { if (e.target.classList.contains('dw-back')) closeTicket(); });
// Clic en cualquier ticket (Mi día, Incidencias, Mañana) abre su ficha; los enlaces y botones siguen funcionando.
document.querySelector('main').addEventListener('click', e => {
  // Incidencias con «Seleccionar» activo: pulsar una línea (o su casilla) la marca o desmarca
  const sl = incSel && !e.target.closest('a,button,select,label') && e.target.closest('#groupsPanel [data-key]');
  if (sl){ e.preventDefault(); incSelToggle(sl.dataset.key); return; }
  if (e.target.closest('a,button,input,label,select,textarea')) {
    const t = e.target.closest('button[data-go]'); if (!t) return;
  }
  const go = e.target.closest('[data-go]');
  if (go && go.dataset.go) {
    const g = go.dataset.go;
    if (g === 'man') showTab('man');
    else if (g === 'mio') { zonaSel = 'DISPATCHER'; showTab('inc'); }
    else if (g === 'sin') showTab('sin');
    else { const s = document.getElementById(g); if (s) { if (s.classList.contains('cerrada')) plegar(g, false); s.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
    return;
  }
  const el = e.target.closest('[data-key]');
  if (el && el.dataset.key) openTicket(el.dataset.key);
});

// El aviso de Windows pide mostrar Mi día (ver sw.js)
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'show-dia') showTab('dia'); });
