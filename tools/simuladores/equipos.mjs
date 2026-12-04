// 1.11.0: los técnicos y DSP que edita el usuario en la PWA llegan al móvil desde el servidor (/equipos)
import fs from 'node:fs'; import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url'; import path from 'node:path';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(AQUI, '../..'), S = path.join(AQUI, 'salida'); fs.mkdirSync(S + '/cap', { recursive: true });
const lanzar = () => chromium.launch(process.platform === 'win32' ? { channel: 'chrome' } : {});
const fav = fs.readFileSync(repo + '/tools/movil/favorito.txt', 'utf8').trim(), codigo = fs.readFileSync(repo + '/movil.js', 'utf8'), firma = fs.readFileSync(repo + '/movil.firma.json', 'utf8');
const SRV = 'https://servidor.simulado', CLAVE = 'clave-simulada';
// Lo que tendría el servidor: en DSP3 se han quitado ALV y JICN y se ha dado de alta ARIV en MADRID; IRP está de baja
let equipos = { tecs: { DSP1: ['DSG'], DSP2: [], DSP3: ['ADGG', 'AGUR', 'JCY', 'ASAR', 'IRP', 'JMIO', 'LOM', 'ANAR', 'ARIV'], DSP4: [], DSP5: [], COORD: [] }, mov: { ALV: '', JICN: '', ARIV: 'MADRID' }, fuera: ['IRP'], at: Date.now() };
let caido = false;
const b = await lanzar();
const ctx = await b.newContext({ viewport: { width: 384, height: 832 }, isMobile: true, hasTouch: true });
const pedidos = new Set(), cabeceras = [];
await ctx.route(/.*/, async r => {
  const u = new URL(r.request().url()), J = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
  if (u.hostname === 'angriogon.github.io') return r.fulfill({ status: 200, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: u.pathname.endsWith('.json') ? firma : codigo });
  if (u.origin === SRV) {
    const cors = { 'access-control-allow-origin': 'https://atgo.tier1.es', 'access-control-allow-headers': 'Authorization, Content-Type' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors, body: '' });
    cabeceras.push(r.request().headers().authorization || '');
    if (caido) return r.abort();
    if (r.request().headers().authorization !== 'Bearer ' + CLAVE) return r.fulfill({ status: 401, headers: cors, contentType: 'application/json', body: '{"error":"Clave de acceso incorrecta"}' });
    return r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(equipos) });
  }
  if (u.hostname !== 'atgo.tier1.es') return r.abort();
  if (!u.pathname.startsWith('/api/')) return r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body>ATGO</body>' });
  if (r.request().method() !== 'GET') return r.fulfill({ status: 405, body: '' });
  const q = u.searchParams.get('q') || '', op = (q.split('codOpe.equals=')[1] || '').split(',')[0];
  if (u.pathname.includes('/listado') && op && !q.includes('fechaCierre')) pedidos.add(op);
  if (u.pathname.endsWith('/operario')) return J([]);
  if (u.pathname.includes('/listado') || u.pathname.includes('-almacen') || u.pathname.endsWith('/articulo')) return J({ last: true, content: [] });
  return J([]);
});
await ctx.addInitScript(() => { try { localStorage.setItem('token', JSON.stringify('simulado')); localStorage.setItem('expires', String(Math.floor(Date.now() / 1000) + 7200)); localStorage.setItem('codigoOperario', 'AGUR'); localStorage.setItem('despachoMovilActividad_v1', JSON.stringify({ modo: 'completa' })); } catch (e) {} });
const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept());
await pg.goto('https://atgo.tier1.es/#/x'); await pg.evaluate(u => { location.href = u; }, fav);
const listo = () => pg.waitForFunction(() => { const x = document.getElementById('despacho-movil'); return x && /Datos de las/.test(x.shadowRoot.getElementById('est').textContent); }, null, { timeout: 20000 });
await listo();
const sr = (fn, a) => pg.evaluate(([f, a]) => new Function('r', 'a', 'return (' + f + ')(r,a)')(document.getElementById('despacho-movil').shadowRoot, a), [fn.toString(), a]);
const clic = sel => sr((r, s) => { const e = r.querySelector(s); if (!e) throw new Error('no está ' + s); e.click(); }, sel);
const menuTxt = () => sr(r => r.getElementById('me').textContent.replace(/\s+/g, ' '));
const res = {};
// Sin servidor: los técnicos del código (DSP3 con ALV y JICN, sin ARIV)
res.sinServidor = [...pedidos].filter(o => ['ALV', 'JICN', 'ARIV'].includes(o)).sort().join();
await clic('[data-a=menu]'); await pg.waitForTimeout(80); res.menuSin = /los del código/.test(await menuTxt());
// Clave mala
await sr((r, c) => { r.getElementById('srvU').value = c.u; r.getElementById('srvC').value = 'mala'; }, { u: SRV });
await clic('[data-a=srvguardar]'); await pg.waitForTimeout(400); res.claveMala = /clave incorrecta/.test(await menuTxt());
// Clave buena: se aplican los técnicos y se vuelve a cargar
await sr((r, c) => { r.getElementById('srvU').value = c.u; r.getElementById('srvC').value = c.c; }, { u: SRV, c: CLAVE });
pedidos.clear(); await clic('[data-a=srvguardar]'); await pg.waitForTimeout(400); await listo();
res.menuCon = /Técnicos de Despacho/.test(await menuTxt());
res.claveNoEnPantalla = !(await menuTxt()).includes(CLAVE) && await sr(r => r.getElementById('srvC').value === '');
res.pedidosTras = ['ALV', 'JICN', 'ARIV'].map(o => o + ':' + pedidos.has(o)).join();
res.guardado = await pg.evaluate(() => { const e = JSON.parse(localStorage.getItem('despachoMovilEquipos_v1')); return e.tecs.DSP3.includes('ARIV') && !e.tecs.DSP3.includes('ALV'); });
await clic('[data-a=cmenu]');
// Servidor caído al recargar: se queda con la última lista guardada
caido = true; await pg.reload(); await pg.evaluate(u => { location.href = u; }, fav); await listo();
pedidos.clear(); await clic('[data-a=menu]'); await pg.waitForTimeout(60); await clic('[data-a=completa]'); await listo();
res.caido = ['ALV', 'JICN', 'ARIV'].map(o => o + ':' + pedidos.has(o)).join();
res.autorizacion = cabeceras.every(h => h.startsWith('Bearer '));
const esperado = { sinServidor: 'ALV,JICN', menuSin: true, claveMala: true, menuCon: true, claveNoEnPantalla: true, pedidosTras: 'ALV:false,JICN:false,ARIV:true', guardado: true, caido: 'ALV:false,JICN:false,ARIV:true', autorizacion: true };
const mal = Object.keys(esperado).filter(k => JSON.stringify(res[k]) !== JSON.stringify(esperado[k]));
console.log(JSON.stringify(res), mal.length ? 'FALLA: ' + mal.join(', ') : '', errs.length ? 'errores: ' + errs.join(' | ') : 'sin errores');
await b.close();
if (mal.length || errs.length) process.exit(1);
