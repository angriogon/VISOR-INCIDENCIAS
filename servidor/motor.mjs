// Despacho · motor del servidor. Fase 0: SOLO LECTURA.
// Mantiene ATGO abierto en un Chromium sin pantalla con tu sesión, ejecuta dentro el atgo-sync.js firmado
// (el token no sale de esa pestaña, igual que en el PC), guarda el historial de cambios en SQLite y
// publica su estado en una API pequeña para la PWA (⚙ › General › Servidor).
// El piloto no escribe nada por su cuenta: solo lecturas (config, refresh, hilos y estados).
// Fase 1 (modo sombra): abre la propia PWA en otra página sin pantalla, alimentada por este motor, y apunta qué técnico
// propone `recomendar` para cada incidencia sin asignar; cuando el usuario asigna, compara (tabla «sombra»). L–V.
// También hace de «pestaña de ATGO» para la PWA en la tablet, el móvil o un PC sin extensión: /mensajes y /pedir.
// Por /pedir pasan además los cambios que el usuario confirma en la PWA (comentar, estado, asignar, alta): la PWA
// pide la confirmación, atgo-sync los comprueba campo a campo y el motor no los repite nunca (cada id, una sola vez).
// Uso: node --no-warnings servidor/motor.mjs   (lo arranca el servicio que crea servidor/instalar.sh)
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';

const MOTOR_VERSION = '0.6.2';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLAVES = process.env.DESPACHO_CLAVES || path.join(os.homedir(), '.despacho');          // nunca va al repositorio
const DATOS = process.env.DESPACHO_DATOS || path.join(os.homedir(), '.local', 'share', 'despacho-motor');
const PUERTO = Number(process.env.PUERTO || 8791);
const PWA_URL = 'https://angriogon.github.io/VISOR-INCIDENCIAS/';
// Página sombra: en el mismo origen que la API (Chrome no deja a otra página local hablar con 127.0.0.1). /app/ no existe
// en el servidor HTTP: solo lo sirve el navegador del motor desde el repositorio (servirApp), así que no se publica nada nuevo.
const SOMBRA_APP = 'http://127.0.0.1:' + PUERTO + '/app/';
const ORIGENES = new Set(['https://angriogon.github.io', 'http://localhost:8765', 'http://127.0.0.1:8765', 'https://atgo.tier1.es']);   // atgo: Despacho móvil (solo /equipos)
const ATGO = 'https://atgo.tier1.es';
const ATGO_URL = ATGO + '/#/mistickets/';
const SOLO_LECTURA = new Set(['despacho-config', 'despacho-refresh', 'despacho-ready', 'despacho-hilo', 'despacho-estado', 'despacho-almacen']);   // lo único que el motor manda a ATGO por su cuenta
const DEL_USUARIO = new Set(['despacho-editar', 'despacho-editar-lote', 'despacho-alta-lista', 'despacho-alta']);   // solo a petición de la PWA, ya confirmados allí

fs.mkdirSync(CLAVES, { recursive: true, mode: 0o700 });
fs.mkdirSync(DATOS, { recursive: true });
const F = {
  cred: path.join(CLAVES, 'atgo.json'),            // { usuario, clave } de ATGO
  acceso: path.join(CLAVES, 'servidor.json'),      // { clave } de acceso a esta API
  navegador: path.join(CLAVES, 'navegador-atgo'),  // perfil de Chromium (guarda la sesión de ATGO)
  config: path.join(DATOS, 'config.json'),         // técnicos que manda la PWA
  sync: path.join(DATOS, 'atgo-sync.js'), firma: path.join(DATOS, 'atgo-sync.firma.json'),   // última versión válida
  db: path.join(DATOS, 'historial.db'),
  ultimo: path.join(DATOS, 'ultimo.json'),         // última carga completa (para la PWA tras reiniciar el motor)
  almacen: path.join(DATOS, 'almacen.json')        // último stock de los almacenes (Despacho › Almacén)
};

const log = (...a) => console.log(new Date().toISOString().slice(0, 19), ...a);
const leerJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
const escribirPrivado = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o), { mode: 0o600 }); fs.renameSync(f + '.tmp', f); };

// ===== Clave de acceso a la API (se crea la primera vez) =====
let acceso = leerJson(F.acceso, null);
if (!acceso || !acceso.clave) { acceso = { clave: crypto.randomBytes(24).toString('base64url') }; escribirPrivado(F.acceso, acceso); log('Clave de acceso creada en', F.acceso); }

// ===== Estado =====
const estado = {
  motor: MOTOR_VERSION, fase: 1, desde: Date.now(), sesion: 'arrancando', texto: '', error: false,
  syncV: null, ultimaCarga: null, errores: [], loginFallos: 0, loginPausaHasta: 0
};
const fallo = t => { log('ERROR', t); estado.errores.unshift({ at: Date.now(), t: String(t).slice(0, 300) }); estado.errores.length = Math.min(estado.errores.length, 15); };

// Calendario: el piloto solo actuará de lunes a viernes (hora de Madrid). En la fase 0 solo se informa.
function laborable(d = new Date()) {
  const dia = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', weekday: 'short' }).format(d);
  return !['Sat', 'Sun'].includes(dia);
}

// ===== Historial (SQLite) =====
const db = new DatabaseSync(F.db);
db.exec(`
  CREATE TABLE IF NOT EXISTS carga (at INTEGER PRIMARY KEY, filas INTEGER, pool INTEGER, segundos INTEGER, v TEXT, sospechosa INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS ticket (key TEXT PRIMARY KEY, datos TEXT, desde INTEGER, hasta INTEGER, activo INTEGER);
  CREATE TABLE IF NOT EXISTS evento (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, key TEXT, tipo TEXT, campo TEXT, antes TEXT, despues TEXT);
  CREATE INDEX IF NOT EXISTS evento_at ON evento(at);
  CREATE INDEX IF NOT EXISTS evento_key ON evento(key);
`);
const CAMPOS = ['operario', 'fVisita', 'desdeHora', 'hastaHora', 'estado'];
const q = {
  carga: db.prepare('INSERT OR REPLACE INTO carga (at, filas, pool, segundos, v, sospechosa) VALUES (?, ?, ?, ?, ?, ?)'),
  activos: db.prepare('SELECT key, datos FROM ticket WHERE activo = 1'),
  ticket: db.prepare('INSERT INTO ticket (key, datos, desde, hasta, activo) VALUES (?, ?, ?, ?, 1) ON CONFLICT(key) DO UPDATE SET datos = excluded.datos, hasta = excluded.hasta, activo = 1'),
  baja: db.prepare('UPDATE ticket SET activo = 0 WHERE key = ?'),
  evento: db.prepare('INSERT INTO evento (at, key, tipo, campo, antes, despues) VALUES (?, ?, ?, ?, ?, ?)')
};
let ultimasFilas = 0;
function guardarCarga(m) {
  const at = Number(m.at) || Date.now();
  const filas = Array.isArray(m.rows) ? m.rows : [];
  const pool = Array.isArray(m.pool) ? m.pool.map(r => ({ ...r, sinAsignar: true })) : null;
  const todas = [...filas, ...(pool || [])].filter(r => r && r.key);
  // Carga sospechosa (ATGO devolvió muchas menos de golpe): se guarda lo visto, pero no se dan por desaparecidas
  const sospechosa = ultimasFilas >= 20 && filas.length < ultimasFilas * 0.5;
  const previos = new Map(q.activos.all().map(t => [t.key, JSON.parse(t.datos)]));
  db.exec('BEGIN');
  try {
    q.carga.run(at, filas.length, pool ? pool.length : -1, Number(m.seconds) || 0, String(m.v || ''), sospechosa ? 1 : 0);
    const vistas = new Set();
    for (const r of todas) {
      vistas.add(r.key);
      const a = previos.get(r.key);
      if (!a) q.evento.run(at, r.key, 'alta', null, null, JSON.stringify({ operario: r.operario, estado: r.estado, fVisita: r.fVisita || '' }));
      else for (const c of CAMPOS) if (String(a[c] ?? '') !== String(r[c] ?? '')) {
        q.evento.run(at, r.key, 'cambio', c, String(a[c] ?? ''), String(r[c] ?? ''));
        if (c === 'operario') compararSombra(r.key, a[c], r[c], at);
      }
      q.ticket.run(r.key, JSON.stringify(r), at, at);
    }
    if (!sospechosa) for (const [k, a] of previos) {
      if (vistas.has(k)) continue;
      if (a.sinAsignar && !pool) continue;   // la bolsa no se pudo leer esta vez
      q.baja.run(k); q.evento.run(at, k, 'baja', null, JSON.stringify({ operario: a.operario, estado: a.estado }), null);
    }
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); fallo('Historial: ' + e.message); return; }
  if (!sospechosa) ultimasFilas = filas.length;
  estado.ultimaCarga = { at, filas: filas.length, pool: pool ? pool.length : null, segundos: Number(m.seconds) || 0, sospechosa };
  estado.syncV = m.v || estado.syncV;
}
// ===== Fase 1: modo sombra (propuestas y comparación con lo que asigna el usuario) =====
db.exec(`
  CREATE TABLE IF NOT EXISTS propuesta (key TEXT PRIMARY KEY, primera INTEGER, at INTEGER, zona TEXT, op1 TEXT, op2 TEXT, op3 TEXT);
  CREATE TABLE IF NOT EXISTS sombra (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, key TEXT, zona TEXT, real TEXT, op1 TEXT, op2 TEXT, op3 TEXT, prop_at INTEGER, top1 INTEGER, top3 INTEGER);
  CREATE INDEX IF NOT EXISTS sombra_at ON sombra(at);
`);
// 0.6.1: «final» = el técnico que tiene el ticket una hora después (si se reasigna al momento, cuenta ese)
try { db.exec('ALTER TABLE sombra ADD COLUMN final TEXT'); } catch (e) { /* ya existe */ }
const qs = {
  prop: db.prepare('SELECT * FROM propuesta WHERE key = ?'),
  ponProp: db.prepare('INSERT INTO propuesta (key, primera, at, zona, op1, op2, op3) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET at = excluded.at, zona = excluded.zona, op1 = excluded.op1, op2 = excluded.op2, op3 = excluded.op3'),
  quitaProp: db.prepare('DELETE FROM propuesta WHERE key = ?'),
  viejas: db.prepare('DELETE FROM propuesta WHERE at < ?'),
  comparar: db.prepare('INSERT INTO sombra (at, key, zona, real, op1, op2, op3, prop_at, top1, top3) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
};
// Pasada una hora de cada comparación, top1/top3 se recalculan con el técnico que se ha quedado el ticket
const qsFinal = {
  pend: db.prepare('SELECT id, key, at, real, op1, op2, op3 FROM sombra WHERE final IS NULL AND at < ?'),
  ult: db.prepare("SELECT despues FROM evento WHERE key = ? AND campo = 'operario' AND at >= ? AND at <= ? ORDER BY at DESC, id DESC LIMIT 1"),
  pon: db.prepare('UPDATE sombra SET final = ?, top1 = ?, top3 = ? WHERE id = ?')
};
function afinarSombra() {
  try {
    for (const x of qsFinal.pend.all(Date.now() - 3600000)) {
      const u = qsFinal.ult.get(x.key, x.at, x.at + 3600000), d = String(u && u.despues || '').trim().toUpperCase();
      const f = d && !/^XXX/.test(d) ? d : x.real, ops = [x.op1, x.op2, x.op3].filter(Boolean);
      qsFinal.pon.run(f, x.op1 && x.op1 === f ? 1 : 0, ops.includes(f) ? 1 : 0, x.id);
    }
  } catch (e) { fallo('Sombra (técnico final): ' + e.message); }
}
// Una incidencia pasa de la bolsa (XXX…) a un técnico: ¿era el que proponía la sombra?
function compararSombra(key, antes, despues, at) {
  const de = String(antes || ''), a = String(despues || '').trim().toUpperCase();
  if (!/^XXX/.test(de) || !a || /^XXX/.test(a) || !laborable(new Date(at))) return;
  const p = qs.prop.get(key), ops = p ? [p.op1, p.op2, p.op3].filter(Boolean) : [];
  qs.comparar.run(at, key, p ? p.zona : '', a, p ? p.op1 : null, p ? p.op2 : null, p ? p.op3 : null, p ? p.at : null, p ? (p.op1 === a ? 1 : 0) : 0, ops.includes(a) ? 1 : 0);
  if (p) qs.quitaProp.run(key);
}
function resumenSombra() {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const agg = desde => db.prepare('SELECT COUNT(*) AS n, COUNT(op1) AS conProp, COALESCE(SUM(top1), 0) AS top1, COALESCE(SUM(top3), 0) AS top3 FROM sombra WHERE at >= ?').get(desde);
  return { ...sombraEstado, activas: db.prepare('SELECT COUNT(*) AS v FROM propuesta').get().v, hoy: agg(hoy.getTime()), semana: agg(Date.now() - 7 * 86400000), total: agg(0),
    ultimas: db.prepare('SELECT at, key, zona, real, op1, op2, op3, top1, top3 FROM sombra ORDER BY at DESC LIMIT 8').all() };
}
// Lo que ha salido de Sin asignar (PWA › Sin asignar › Asignadas): a un técnico de los que se sincronizan (con fecha y la
// propuesta de la sombra) o fuera de la lista (técnico de otro perfil o cerrada). Del más reciente al más antiguo.
function asignadas(dias) {
  const desde = new Date(); desde.setHours(0, 0, 0, 0); desde.setDate(desde.getDate() - (dias - 1));
  const ev = db.prepare(`SELECT e.at, e.key, e.tipo, e.antes, e.despues, t.datos FROM evento e LEFT JOIN ticket t ON t.key = e.key
    WHERE e.at >= ? AND ((e.tipo = 'cambio' AND e.campo = 'operario' AND e.antes LIKE 'XXX%' AND e.despues NOT LIKE 'XXX%') OR e.tipo = 'baja')
    ORDER BY e.at DESC LIMIT 600`).all(desde.getTime());
  const prop = db.prepare('SELECT op1, op2, op3 FROM sombra WHERE key = ? AND at = ?');
  const CAMPOS_T = ['num', 'descSede', 'descCliente', 'poblacion', 'provincia', 'domicilio', 'fVisita', 'desdeHora', 'estado', 'tipo'];
  const out = [];
  for (const e of ev) {
    let pool = e.antes, op = e.despues;
    if (e.tipo === 'baja') { const a = JSON.parse(e.antes || '{}'); if (!/^XXX/.test(a.operario || '')) continue; pool = a.operario; op = null; }
    const d = (() => { try { return JSON.parse(e.datos || '{}'); } catch (err) { return {}; } })();
    const p = op ? prop.get(e.key, e.at) : null;
    out.push({ at: e.at, key: e.key, pool, op, ...Object.fromEntries(CAMPOS_T.map(c => [c, d[c] ?? ''])), ...(p ? { prop: [p.op1, p.op2, p.op3].filter(Boolean) } : {}) });
    if (out.length >= 300) break;
  }
  return out;
}
function resumenHistorial() {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const uno = (sql, ...p) => db.prepare(sql).get(...p);
  return {
    desde: (uno('SELECT MIN(at) AS v FROM carga') || {}).v || null,
    cargas: (uno('SELECT COUNT(*) AS v FROM carga') || {}).v || 0,
    cargasHoy: (uno('SELECT COUNT(*) AS v FROM carga WHERE at >= ?', hoy.getTime()) || {}).v || 0,
    eventosHoy: (uno('SELECT COUNT(*) AS v FROM evento WHERE at >= ?', hoy.getTime()) || {}).v || 0,
    asignacionesHoy: (uno("SELECT COUNT(*) AS v FROM evento WHERE at >= ? AND tipo = 'cambio' AND campo = 'operario'", hoy.getTime()) || {}).v || 0,
    activos: (uno('SELECT COUNT(*) AS v FROM ticket WHERE activo = 1') || {}).v || 0
  };
}

// ===== atgo-sync.js firmado (la misma comprobación que la extensión) =====
const CLAVE_SYNC = (() => {
  const m = /const CLAVE_SYNC = (\{[^}]*\});/.exec(fs.readFileSync(path.join(REPO, 'extension', 'background.js'), 'utf8'));
  return Function('return ' + m[1])();
})();
const versionDe = c => (/const SYNC_VERSION = '(\d+\.\d+\.\d+)'/.exec(c) || [])[1] || '';
async function firmaValida(codigo, f) {
  if (!f || typeof f.firma !== 'string' || !f.v || versionDe(codigo) !== f.v) return false;
  try {
    const clave = await crypto.webcrypto.subtle.importKey('jwk', CLAVE_SYNC, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, clave, Buffer.from(f.firma, 'base64'), new TextEncoder().encode('despacho-sync|' + f.v + '|' + codigo));
  } catch (e) { return false; }
}
let codigoSync = null;
async function cargarSync() {
  try {
    const bajar = async u => { const r = await fetch(u + '?t=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(u + ' ' + r.status); return r.text(); };
    const [c, f] = await Promise.all([bajar(PWA_URL + 'atgo-sync.js'), bajar(PWA_URL + 'atgo-sync.firma.json').then(JSON.parse)]);
    if (await firmaValida(c, f)) {
      if (c !== codigoSync) { fs.writeFileSync(F.sync, c); fs.writeFileSync(F.firma, JSON.stringify(f)); }
      return c;
    }
    fallo('La sincronización publicada no tiene una firma válida: se usa la última válida');
  } catch (e) { fallo('No se pudo descargar la sincronización: ' + e.message); }
  for (const [c, f] of [[F.sync, F.firma], [path.join(REPO, 'atgo-sync.js'), path.join(REPO, 'atgo-sync.firma.json')]]) {
    try { const cod = fs.readFileSync(c, 'utf8'); if (await firmaValida(cod, leerJson(f, null))) return cod; } catch (e) {}
  }
  return null;
}

// ===== Navegador con ATGO =====
let ctx = null, page = null, ultimoDato = 0, revisando = false;
function ejecutable() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = path.join(os.homedir(), '.cache', 'ms-playwright');
  const d = fs.readdirSync(base).filter(x => /^chromium-\d+$/.test(x)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0];
  return path.join(base, d, 'chrome-linux64', 'chrome');
}
// La página sombra carga la PWA del repositorio (la misma que publica GitHub Pages) sin service worker
const TIPOS = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', png: 'image/png', svg: 'image/svg+xml', webmanifest: 'application/manifest+json', ico: 'image/x-icon' };
async function servirApp(route) {
  const ruta = decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\/app\/+/, '') || 'index.html';
  if (ruta === 'vacia') return route.fulfill({ status: 200, contentType: TIPOS.html, body: '<!doctype html><title>sombra</title>' });
  const ext = (/\.([a-z]+)$/.exec(ruta) || [])[1], f = path.resolve(REPO, ruta);
  if (ruta === 'sw.js' || !TIPOS[ext] || !f.startsWith(REPO + path.sep) || /^(\.|servidor|node_modules|tools|android|tests)/.test(ruta) || !fs.existsSync(f)) return route.fulfill({ status: 404, body: '' });
  return route.fulfill({ status: 200, contentType: TIPOS[ext], body: fs.readFileSync(f) });
}
async function abrirNavegador() {
  ctx = await chromium.launchPersistentContext(F.navegador, {
    executablePath: ejecutable(), headless: true, locale: 'es-ES', timezoneId: 'Europe/Madrid', viewport: { width: 1280, height: 800 },
    args: ['--disable-dev-shm-usage', '--no-first-run']
  });
  ctx.on('close', () => { fallo('El navegador se ha cerrado'); process.exit(1); });   // el servicio lo vuelve a arrancar
  // Sin imágenes, fuentes ni vídeo: menos memoria
  await ctx.route('**/*', r => ['image', 'font', 'media'].includes(r.request().resourceType()) ? r.abort() : r.continue());
  await ctx.route(SOMBRA_APP + '**', servirApp);   // después del filtro de imágenes: este manda para la página sombra
  await ctx.exposeBinding('__despachoMotor', (_src, msg) => recibir(msg));
  // Hace de puente de la extensión: lo que atgo-sync manda a Despacho llega aquí
  await ctx.addInitScript(() => {
    window.addEventListener('message', e => {
      if (e.source === window && e.data && e.data.__despacho === 'de-atgo' && e.data.msg && typeof e.data.msg === 'object') {
        try { window.__despachoMotor(e.data.msg); } catch (err) {}
      }
    });
  });
  page = ctx.pages()[0] || await ctx.newPage();
  page.on('crash', () => { fallo('La pestaña de ATGO se ha colgado'); process.exit(1); });
  await page.goto(ATGO_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
}
// Cola de mensajes para la PWA que lee desde aquí (/mensajes): la última carga completa, el último estado y las
// respuestas de hilos y estados. Cada PWA pide lo que haya desde el último número que vio.
let colaN = 0, cola = [], vistos = new Map();   // vistos: ids de cambios ya enviados (no se repiten)
function encolar(m) {
  if (['atgo-data', 'atgo-status', 'atgo-almacen', 'atgo-almacen-prog'].includes(m.type)) cola = cola.filter(x => x.m.type !== m.type);   // de estos basta el último
  cola.push({ n: ++colaN, m }); if (cola.length > 60) cola = cola.slice(-60);
  const w = esperando; esperando = []; w.forEach(f => f());
}
let esperando = [];   // PWA esperando mensajes nuevos (/mensajes?espera=s): se contestan al llegar uno
{ const u = leerJson(F.ultimo, null); if (u && u.type === 'atgo-data') encolar(u); }
let almacenAt = 0, almacenPedido = 0;
{ const a = leerJson(F.almacen, null); if (a && a.type === 'atgo-almacen' && a.at) { almacenAt = a.at; encolar(a); } }
function recibir(m) {
  if (!m || typeof m !== 'object') return;
  if (m.type === 'atgo-status') { estado.texto = String(m.text || '').slice(0, 200); estado.error = !!m.error; encolar({ type: 'atgo-status', text: estado.texto, error: estado.error }); }
  else if (m.type === 'atgo-data' && !m.partial) {
    ultimoDato = Date.now();
    const previa = cola.find(x => x.m.type === 'atgo-data');
    if (previa && previa.m.at === m.at) return;   // la misma carga reenviada (despacho-ready)
    guardarCarga(m); encolar(m);
    try { escribirPrivado(F.ultimo, m); } catch (e) { fallo('No se pudo guardar la última carga: ' + e.message); }
  }
  else if (m.type === 'atgo-hilo' || m.type === 'atgo-estado' || m.type === 'atgo-alta-lista' || m.type === 'atgo-almacen-prog') encolar(m);
  else if (m.type === 'atgo-almacen') {
    if (m.error || !Array.isArray(m.filas)) { fallo('Almacén: ' + String(m.error || 'respuesta vacía').slice(0, 200)); encolar({ type: 'atgo-almacen', error: String(m.error || 'respuesta vacía').slice(0, 200) }); return; }
    almacenAt = m.at; log('Almacén:', Object.keys(m.almacenes || {}).length, 'almacenes,', m.filas.length, 'líneas en', m.segundos, 's');
    encolar(m); try { escribirPrivado(F.almacen, m); } catch (e) { fallo('No se pudo guardar el almacén: ' + e.message); }
  }
  else if (m.type === 'atgo-editado' || m.type === 'atgo-alta') { log('Cambio', m.id, m.ok ? 'aplicado y comprobado' : 'NO aplicado: ' + String(m.error || '').slice(0, 200)); encolar(m); }
}
async function aAtgo(msg, delUsuario) {
  if (!SOLO_LECTURA.has(msg.type) && !(delUsuario && DEL_USUARIO.has(msg.type))) throw new Error('Fase 0: el motor no escribe en ATGO por su cuenta');
  await page.evaluate(m => window.postMessage({ __despacho: 'a-atgo', msg: m }, location.origin), msg);
}
async function mandarConfig() {
  const c = leerJson(F.config, null);
  if (c && c.operarios && c.operarios.length) await aAtgo({ type: 'despacho-config', operarios: c.operarios, permitidos: c.permitidos || c.operarios });
}
async function inyectar() {
  const codigo = await cargarSync();
  if (!codigo) { fallo('No hay ninguna sincronización con firma válida'); return; }
  codigoSync = codigo;
  await page.evaluate(u => { document.documentElement.dataset.despachoPuente = 'motor'; window.__despachoPwaUrl = u; }, PWA_URL + 'atgo-sync.js');
  await page.evaluate(codigo);
  estado.syncV = versionDe(codigo);
  log('Sincronización', estado.syncV, 'en marcha');
  await mandarConfig();
}

// ===== Sesión: inicio automático con el usuario guardado, sin insistir si falla =====
async function verSesion() {
  return page.evaluate(() => {
    const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const token = !!localStorage.getItem('token'), exp = Number(localStorage.getItem('expires')) || 0;
    const login = /#\/login/.test(location.hash) || [...document.querySelectorAll('input[type="password"]')].some(vis);
    return { valida: token && (!exp || exp * 1000 > Date.now()) && !login, login, sync: !!window.__despachoSync };
  });
}
async function iniciarSesion() {
  const cred = leerJson(F.cred, null);
  if (!cred || !cred.instancia || !cred.usuario || !cred.clave) { estado.sesion = 'sin-credenciales'; return; }
  if (Date.now() < estado.loginPausaHasta) return;
  estado.sesion = 'iniciando';
  log('Iniciando sesión en ATGO');
  await page.evaluate(() => { localStorage.removeItem('token'); localStorage.removeItem('expires'); });
  await page.goto(ATGO + '/#/login', { waitUntil: 'domcontentloaded', timeout: 60000 });
  const clave = await page.waitForSelector('input[type="password"]:visible', { timeout: 30000 }).catch(() => null);
  let ok = false;
  if (clave) {
    // Mismo criterio que la extensión para encontrar el campo de usuario
    const rellenado = await page.evaluate(({ ins, u, c }) => {
      const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const pass = [...document.querySelectorAll('input[type="password"]')].find(vis);
      const form = pass.closest('form') || document;
      const campos = [...form.querySelectorAll('input')].filter(i => vis(i) && /^(text|email|)$/i.test(i.type || ''));
      // ATGO pide Instancia, Usuario y Contraseña; sus ids cambian en cada carga, así que se buscan por la etiqueta
      const etiqueta = i => ((i.closest('label, mat-form-field, div') || {}).innerText || '') + ' ' + (i.placeholder || '') + ' ' + (i.getAttribute('aria-label') || '');
      const inst = campos.find(i => /instancia/i.test(etiqueta(i)));
      const user = campos.find(i => i !== inst && /usuario|user/i.test(etiqueta(i)));
      if (!inst || !user) return false;
      const escribir = (el, v) => { el.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); ['input', 'change', 'blur'].forEach(t => el.dispatchEvent(new Event(t, { bubbles: true }))); };
      escribir(inst, ins); escribir(user, u); escribir(pass, c);
      [...form.querySelectorAll('input[type="checkbox"]')].forEach(ch => { const t = ((ch.closest('label') || {}).textContent || '') + (ch.name || '') + (ch.id || ''); if (/record|remember|mantener/i.test(t) && !ch.checked) ch.click(); });
      setTimeout(() => {
        const b = form.querySelector('button[type="submit"], input[type="submit"]') || [...form.querySelectorAll('button')].find(x => vis(x) && /entrar|acceder|iniciar|login|aceptar/i.test(x.textContent || ''));
        if (b) b.click(); else if (form.requestSubmit) form.requestSubmit();
      }, 400);
      return true;
    }, { ins: cred.instancia, u: cred.usuario, c: cred.clave });
    if (!rellenado) fallo('La página de acceso de ATGO ha cambiado: no encuentro Instancia y Usuario');
    const fin = Date.now() + 30000;
    while (!ok && Date.now() < fin) { await page.waitForTimeout(1000); ok = (await verSesion().catch(() => ({}))).valida; }
  }
  if (ok) {
    estado.loginFallos = 0; estado.sesion = 'ok'; log('Sesión iniciada');
    await page.goto(ATGO_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(3000);
    return;
  }
  // Sin reintentos seguidos (no bloquear la cuenta): 5 min, 30 min y, a la tercera, se para hasta tener credenciales nuevas
  estado.loginFallos++;
  if (estado.loginFallos >= 3) { estado.sesion = 'login-fallido'; estado.loginPausaHasta = Infinity; fallo('ATGO rechaza el inicio de sesión tres veces: parado hasta que guardes el usuario de nuevo'); }
  else { estado.sesion = 'login-pausa'; estado.loginPausaHasta = Date.now() + (estado.loginFallos === 1 ? 5 : 30) * 60000; fallo('No se pudo iniciar sesión en ATGO (intento ' + estado.loginFallos + ')'); }
}
async function revisar() {
  if (revisando) return; revisando = true;
  try {
    const s = await verSesion();
    if (s.valida) {
      estado.sesion = 'ok';
      if (!s.sync) { await page.waitForTimeout(2000); await inyectar(); ultimoDato = ultimoDato || Date.now(); }
      else if (ultimoDato && Date.now() - ultimoDato > 10 * 60000) {
        // Sin datos en 10 minutos: se recarga ATGO desde cero
        fallo('Sin datos de ATGO en 10 minutos: se recarga la página'); ultimoDato = Date.now();
        await page.goto(ATGO_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
      }
    } else await iniciarSesion();
  } catch (e) { fallo('Revisión: ' + e.message); }
  finally { revisando = false; }
}
// Almacén: se lee al pedirlo una PWA (como mucho cada 10 min) y solo, cada 3 h, los laborables de 7 a 20 h.
// Los códigos ya conocidos se pasan para no perder almacenes sin traspasos recientes.
async function pedirAlmacen(dePwa) {
  const a = leerJson(F.almacen, null);
  // Reciente (menos de 30 min): se vuelve a mandar el guardado, sin leer ATGO
  if (dePwa && a && a.at && Date.now() - a.at < 30 * 60000) { encolar(a); return; }
  if (Date.now() - almacenPedido < 10 * 60000 || estado.sesion !== 'ok') { if (dePwa && a) encolar(a); return; }
  almacenPedido = Date.now();
  await aAtgo({ type: 'despacho-almacen', codigos: a && a.almacenes ? Object.keys(a.almacenes) : [] }).catch(e => fallo('Almacén: ' + e.message));
}
setInterval(() => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hour12: false }).format(new Date()));
  if (laborable() && h >= 7 && h < 20 && Date.now() - almacenAt > 3 * 3600000) pedirAlmacen();
}, 5 * 60000);
// Cada 30 min se mira si hay una sincronización nueva publicada: si la hay, se recarga ATGO para usarla
setInterval(async () => {
  const c = await cargarSync();
  if (c && codigoSync && c !== codigoSync && !(await page.evaluate(() => window.__despachoSync && window.__despachoSync.ocupado()).catch(() => true))) {
    log('Sincronización nueva:', versionDe(c)); await page.goto(ATGO_URL, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(e => fallo(e.message));
  }
}, 30 * 60000);

// ===== Página sombra =====
const claveSombra = crypto.randomBytes(24).toString('base64url');   // solo lectura: la API no le deja pedir cambios
let sombra = null, sombraPerfiles = '', sombraAbierta = 0, sombraUltima = 0, sombraEstado = { texto: 'Arrancando…', at: 0, propuestas: 0 };
async function abrirSombra(perfiles) {
  if (!sombra) {
    sombra = await ctx.newPage();
    await sombra.addInitScript(() => { window.__despachoSombra = true; });
    sombra.on('crash', () => { fallo('La página sombra se ha colgado: se abre de nuevo'); sombra = null; });
  }
  sombraPerfiles = perfiles; sombraAbierta = Date.now(); sombraUltima = 0;
  await sombra.goto(SOMBRA_APP + 'vacia');
  await sombra.evaluate(([perf, cfg]) => {
    const geo = localStorage.getItem('dispatcher_geo_v1');   // las coordenadas (cercanía) se conservan: no se vuelven a pedir
    localStorage.clear(); if (geo) localStorage.setItem('dispatcher_geo_v1', geo);
    localStorage.setItem('dispatcher_perfiles_v1', perf); localStorage.setItem('dispatcher_preferencias_v1', cfg);
    localStorage.setItem('dispatcher_bienvenida_v1', '1'); localStorage.setItem('dispatcher_version_vista_v1', '9.9.9');
  }, [perfiles, JSON.stringify({ srvUrl: 'http://127.0.0.1:' + PUERTO, srvClave: claveSombra, perfilAuto: false })]);
  await sombra.goto(SOMBRA_APP, { waitUntil: 'load', timeout: 60000 });
  log('Página sombra abierta (perfil ' + ((JSON.parse(perfiles) || {}).activo || '?') + ')');
}
async function cicloSombra() {
  try {
    if (!laborable()) { sombraEstado.texto = 'Fin de semana: el modo sombra descansa'; return; }
    const perfiles = JSON.stringify(leerJson(F.config, {}).perfiles || null);
    if (perfiles === 'null') { sombraEstado.texto = 'Falta la configuración: abre Despacho en el PC una vez'; return; }
    if (estado.sesion !== 'ok') { sombraEstado.texto = 'Esperando la sesión de ATGO'; return; }
    if (!sombra || perfiles !== sombraPerfiles || Date.now() - sombraAbierta > 6 * 3600000) await abrirSombra(perfiles);
    const r = await sombra.evaluate(() => {
      if (typeof source === 'undefined' || source !== 'atgo' || !syncUltima) return { espera: true };
      const hoy = new Date();
      return { at: syncUltima, perfil: PERFIL, items: poolRows.map(r => { let rec = []; try { rec = recomendar(r, hoy) || []; } catch (e) { /* zona rara: sin propuesta */ } return { key: tkey(r), zona: zonaPool(r) || '', ops: rec.slice(0, 3).map(x => x.op) }; }).filter(x => x.ops.length) };
    });
    if (r.espera) { sombraEstado.texto = 'Cargando los datos en la página sombra…'; return; }
    if (r.at === sombraUltima) return;
    sombraUltima = r.at;
    const ahora = Date.now();
    db.exec('BEGIN');
    try { for (const x of r.items) qs.ponProp.run(x.key, ahora, ahora, x.zona, x.ops[0] || null, x.ops[1] || null, x.ops[2] || null); qs.viejas.run(ahora - 7 * 86400000); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
    sombraEstado = { texto: 'Proponiendo (perfil ' + r.perfil + ')', at: ahora, propuestas: r.items.length };
  } catch (e) { sombraEstado.texto = 'Error: ' + String(e.message).slice(0, 120); fallo('Sombra: ' + e.message); }
}

// ===== API para la PWA =====
let fallosAuth = [];
function autorizado(req) {
  const h = String(req.headers.authorization || ''), dada = Buffer.from(h.replace(/^Bearer /, ''));
  const igual = c => { const b = Buffer.from(c); return dada.length === b.length && crypto.timingSafeEqual(dada, b); };
  if (igual(claveSombra)) { req.sombra = true; return true; }
  return igual(acceso.clave);
}
function leerCuerpo(req, max = 20000) {
  return new Promise((ok, mal) => {
    let t = ''; req.on('data', d => { t += d; if (t.length > max) { mal(new Error('demasiado grande')); req.destroy(); } });
    req.on('end', () => { try { ok(t ? JSON.parse(t) : {}); } catch (e) { mal(e); } });
  });
}
// Cada equipo (PC, tablet, página sombra) manda cada minuto los técnicos de su perfil. El servidor carga la unión de las
// listas recibidas en las últimas FUENTE_HORAS y cada PWA se queda con los suyos: antes ganaba el último que hablaba y la
// carga saltaba de un perfil a otro (y un equipo podía quedarse con 0 incidencias de su perfil).
const FUENTE_HORAS = 2, MAX_OPS = 200;
const listaId = l => l.slice().sort().join();
async function guardarConfig(b) {
  const ops = limpiaOps(b.operarios), perm = limpiaOps(b.permitidos);
  if (!ops.length || ops.length > MAX_OPS) return 0;
  const vieja = leerJson(F.config, {}), ahora = Date.now();
  // perfiles: la configuración de la PWA (perfiles, nómina, vacaciones) para la página sombra; si no viene, se conserva
  const perfiles = b.perfiles && typeof b.perfiles === 'object' && b.perfiles.tecs ? b.perfiles : vieja.perfiles;
  // movil: teléfonos de los técnicos y frases rápidas de la PWA, para Despacho móvil (GET /equipos); si no viene, se conserva
  const movil = b.movil && typeof b.movil === 'object' ? movilLimpio(b.movil) : vieja.movil;
  const fuentes = (Array.isArray(vieja.fuentes) ? vieja.fuentes : []).filter(f => f && Array.isArray(f.ops) && ahora - f.at < FUENTE_HORAS * 3600000);
  const f = fuentes.find(x => listaId(x.ops) === listaId(ops));
  if (f) f.at = ahora; else fuentes.push({ ops, at: ahora });
  fuentes.sort((x, y) => y.at - x.at);
  const union = ls => [...new Set(ls.flat())];
  while (fuentes.length > 1 && union(fuentes.map(x => x.ops)).length > MAX_OPS) fuentes.pop();   // tope: se quedan las más recientes
  const todos = union(fuentes.map(x => x.ops));
  const permitidos = union([perm, todos]);
  fs.writeFileSync(F.config, JSON.stringify({ operarios: todos, permitidos, fuentes, at: ahora, ...(perfiles ? { perfiles } : {}), ...(movil ? { movil } : {}) }));
  if (listaId(vieja.operarios || []) !== listaId(todos) && estado.sesion === 'ok') {
    log('Técnicos a sincronizar:', todos.length, '(' + fuentes.length + (fuentes.length === 1 ? ' lista)' : ' listas)'));
    await mandarConfig().catch(e => fallo(e.message));
  }
  return ops.length;
}
// Técnicos para Despacho móvil: lo que edita el usuario en la PWA (perfiles y nómina), reducido a siglas por DSP, la zona de los
// que se han movido o dado de alta ('' = sin zona) y quién no está disponible hoy (baja o vacaciones). Sin nombres ni fechas.
function equiposDe(c) {
  const p = c && c.perfiles; if (!p || !p.tecs || typeof p.tecs !== 'object') return null;
  const d = new Date(), hoy = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const tecs = {}, mov = {}, fuera = [];
  Object.entries(p.tecs).forEach(([k, l]) => { if (/^(DSP\d|COORD)$/.test(k)) tecs[k] = limpiaOps(l); });
  Object.entries(p.nomina && typeof p.nomina === 'object' ? p.nomina : {}).forEach(([op, n]) => {
    if (!n || typeof n !== 'object' || !/^[A-Z0-9]{2,12}$/.test(op)) return;
    if (typeof n.z === 'string') mov[op] = n.z.slice(0, 40);
    if (n.baja || (Array.isArray(n.vac) && n.vac.some(v => v && !v.p && v.d <= hoy && hoy <= v.h))) fuera.push(op);
  });
  const m = c.movil || {};
  return { tecs, mov, fuera, tel: m.tel || {}, frases: m.frases || [], at: c.at || 0 };
}
// Solo siglas → teléfono (dígitos y +) y hasta 40 frases de 200 caracteres
function movilLimpio(m) {
  const tel = {};
  Object.entries(m.tel && typeof m.tel === 'object' ? m.tel : {}).forEach(([op, t]) => { const n = String(t || '').replace(/[^\d+]/g, '').slice(0, 16); if (/^[A-Z0-9]{2,12}$/.test(op) && n.replace(/\D/g, '').length >= 6) tel[op] = n; });
  const frases = (Array.isArray(m.frases) ? m.frases : []).map(f => String(f || '').replace(/\s+/g, ' ').trim().slice(0, 200)).filter(Boolean).slice(0, 40);
  return { tel, frases };
}
const limpiaOps = a => [...new Set((Array.isArray(a) ? a : []).map(x => String(x).trim().toUpperCase()).filter(x => /^[A-Z0-9]{2,12}$/.test(x)))];
http.createServer(async (req, res) => {
  const origen = req.headers.origin;
  const cab = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (origen && ORIGENES.has(origen)) Object.assign(cab, { 'Access-Control-Allow-Origin': origen, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST', Vary: 'Origin' });
  const responder = (code, o) => { res.writeHead(code, cab); res.end(JSON.stringify(o)); };
  try {
    const ruta = new URL(req.url, 'http://x').pathname;
    if (req.method === 'OPTIONS') return responder(204, {});
    if (ruta === '/salud') return responder(200, { ok: true, app: 'despacho-motor' });
    fallosAuth = fallosAuth.filter(t => Date.now() - t < 10 * 60000);
    if (fallosAuth.length >= 20) return responder(429, { error: 'Demasiados intentos. Espera unos minutos.' });
    if (!autorizado(req)) { fallosAuth.push(Date.now()); return responder(401, { error: 'Clave de acceso incorrecta' }); }
    if (req.method === 'GET' && ruta === '/equipos') {
      const e = equiposDe(leerJson(F.config, {}));
      return e ? responder(200, e) : responder(404, { error: 'el servidor aún no tiene los técnicos: abre Despacho en el PC' });
    }
    if (origen === 'https://atgo.tier1.es') return responder(403, { error: 'Desde ATGO solo se pueden pedir los técnicos' });
    if (req.method === 'GET' && ruta === '/estado') {
      const c = leerJson(F.config, {}), cred = leerJson(F.cred, null);
      return responder(200, {
        ...estado, loginPausaHasta: undefined, ahora: Date.now(), laborable: laborable(), memoriaMB: Math.round(process.memoryUsage().rss / 1048576),
        credenciales: !!(cred && cred.usuario), usuario: cred && cred.usuario ? cred.usuario : null, tecnicos: (c.operarios || []).length, listas: (c.fuentes || []).length,
        historial: resumenHistorial(), sombra: resumenSombra()
      });
    }
    if (req.method === 'POST' && ruta === '/config') {
      const b = await leerCuerpo(req, 300000); if (req.sombra) delete b.perfiles;   // la sombra no cambia la configuración de la que sale
      const n = await guardarConfig(b);
      return n ? responder(200, { ok: true, tecnicos: n }) : responder(400, { error: 'Lista de técnicos no válida' });
    }
    if (req.method === 'GET' && ruta === '/asignadas') {
      const dias = Math.min(14, Math.max(1, Number(new URL(req.url, 'http://x').searchParams.get('dias')) || 1));
      return responder(200, { dias, lista: asignadas(dias) });
    }
    if (req.method === 'GET' && ruta === '/mensajes') {
      const sp = new URL(req.url, 'http://x').searchParams, espera = Math.min(25, Number(sp.get('espera')) || 0);
      let desde = Number(sp.get('desde')) || 0;
      if (desde > colaN) desde = 0;   // el motor se ha reiniciado: se manda todo
      if (espera && !cola.some(x => x.n > desde)) await new Promise(fin => {
        const f = () => { clearTimeout(t); esperando = esperando.filter(x => x !== f); fin(); }, t = setTimeout(f, espera * 1000);
        esperando.push(f); req.on('close', f);
      });
      const cuerpo = JSON.stringify({ n: colaN, msgs: cola.filter(x => x.n > desde).map(x => x.m), sesion: estado.sesion, fase: estado.fase });
      if (/\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) { res.writeHead(200, { ...cab, 'Content-Encoding': 'gzip' }); return res.end(zlib.gzipSync(cuerpo)); }
      res.writeHead(200, cab); return res.end(cuerpo);
    }
    if (req.method === 'POST' && ruta === '/pedir') {
      const m = (await leerCuerpo(req, 300000)).msg;
      if (!m || typeof m !== 'object') return responder(400, { error: 'Falta el mensaje' });
      if (m.type === 'despacho-config') return responder(200, { ok: !!(await guardarConfig(m)) });
      if (DEL_USUARIO.has(m.type) && req.sombra) return responder(403, { error: 'La página sombra solo lee' });
      if (DEL_USUARIO.has(m.type)) {
        const ids = m.type === 'despacho-editar-lote' ? (Array.isArray(m.items) ? m.items.slice(0, 200).map(i => i && i.id) : []) : [m.id];
        if (!ids.length || ids.some(i => typeof i !== 'string' || !/^[\w-]{3,40}$/.test(i))) return responder(400, { error: 'Cambio sin identificador' });
        if (ids.some(i => vistos.has(i))) return responder(409, { error: 'Ese cambio ya se envió una vez y no se repite' });
        if (estado.sesion !== 'ok') return responder(503, { error: 'El servidor no tiene sesión en ATGO' });
        const ahora = Date.now(); ids.forEach(i => vistos.set(i, ahora));
        for (const [i, t] of vistos) if (ahora - t > 86400000) vistos.delete(i);
        if (m.type !== 'despacho-alta-lista') log('Cambio pedido desde la PWA:', m.type, m.type === 'despacho-editar-lote' ? ids.length + ' tickets' : (m.key || '') + ' ' + (m.accion || ''), ids.join(',').slice(0, 120));
        await aAtgo(m.type === 'despacho-editar-lote' ? { ...m, items: m.items.slice(0, 200) } : m, true);
        return responder(200, { ok: true });
      }
      if (!SOLO_LECTURA.has(m.type)) return responder(403, { error: 'Ese mensaje no está permitido' });
      const keys = Array.isArray(m.keys) ? m.keys.map(String).filter(k => /^\d+\/[^/]+\/\d+$/.test(k)).slice(0, 200) : undefined;
      if (m.type === 'despacho-almacen') { await pedirAlmacen(true); return responder(200, { ok: true }); }   // sin sesión, manda el guardado
      if (estado.sesion !== 'ok') return responder(503, { error: 'El servidor no tiene sesión en ATGO' });
      await aAtgo(keys ? { type: m.type, keys } : { type: m.type });
      return responder(200, { ok: true });
    }
    if (req.method === 'POST' && ruta === '/credenciales' && req.sombra) return responder(403, { error: 'No permitido' });
    if (req.method === 'POST' && ruta === '/credenciales') {
      const b = await leerCuerpo(req), ins = String(b.instancia || '').trim(), u = String(b.usuario || '').trim(), c = String(b.clave || '');
      if (!ins || !u || !c || ins.length > 100 || u.length > 100 || c.length > 200) return responder(400, { error: 'Faltan la instancia, el usuario o la contraseña' });
      escribirPrivado(F.cred, { instancia: ins, usuario: u, clave: c });
      estado.loginFallos = 0; estado.loginPausaHasta = 0; log('Usuario de ATGO guardado');
      setTimeout(revisar, 500);
      return responder(200, { ok: true });
    }
    if (req.method === 'POST' && ruta === '/actualizar') { await aAtgo({ type: 'despacho-refresh' }).catch(() => {}); return responder(200, { ok: true }); }
    responder(404, { error: 'No existe' });
  } catch (e) { fallo('API: ' + e.message); responder(500, { error: 'Error interno' }); }
}).listen(PUERTO, '127.0.0.1', () => log('API en http://127.0.0.1:' + PUERTO));

// ===== Arranque =====
try {
  await abrirNavegador();
  log('ATGO abierto. Motor', MOTOR_VERSION, '(fase 1: modo sombra, no asigna)');
  await revisar();
  setInterval(revisar, 30000);
  setTimeout(() => { cicloSombra(); setInterval(cicloSombra, 60000); }, 20000);
  afinarSombra(); setInterval(afinarSombra, 10 * 60000);
} catch (e) { fallo('Arranque: ' + e.message); process.exit(1); }
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, async () => { log('Parando'); try { await ctx.close(); } catch (e) {} db.close(); process.exit(0); });
