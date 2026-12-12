// 1.13.0: buscar (lupa), Hoy | Mañana con el enrutado del siguiente laborable, ajustes nuevos e Incidencias con lo de hoy resaltado
import fs from 'node:fs'; import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url'; import path from 'node:path';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(AQUI, '../..'), S = path.join(AQUI, 'salida'); fs.mkdirSync(S + '/cap', { recursive: true });
const lanzar = () => chromium.launch(process.platform === 'win32' ? { channel: 'chrome' } : {});
const fav = fs.readFileSync(repo + '/tools/movil/favorito.txt', 'utf8').trim(), codigo = fs.readFileSync(repo + '/movil.js', 'utf8'), firma = fs.readFileSync(repo + '/movil.firma.json', 'utf8');
const tema = process.argv[2] || 'light';
const pad = n => String(n).padStart(2, '0'), isoF = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const FIJOS = ['01-01', '01-06', '05-01', '08-15', '10-12', '11-01', '12-06', '12-08', '12-25'];
const man = (() => { const d = new Date(); d.setHours(12, 0, 0, 0); do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6 || FIJOS.includes(pad(d.getMonth() + 1) + '-' + pad(d.getDate()))); return d; })();
const hoyI = isoF(new Date()), manI = isoF(man);
const fichas = {}, ficha = (c, op, extra) => (fichas['2026/00/' + c] = { incidenciaId: { periodo: 2026, codSerie: '00', codInc: c }, codOpe: op, desOpe: op.startsWith('XXX') ? 'PENDIENTE ASIGNAR MALAGA' : 'APELLIDO, NOMBRE ' + op, estado: 10, desEstado: 'PRESENCIAL', domicilio: 'CALLE ' + c, provincia: 'MALAGA', poblacion: 'NERJA', desCli: 'CARREFOUR', fechaVisita: null, horaInicioVisita: null, horaFinVisita: null, sedeDescripcion: 'SEDE ' + c, ...extra });
ficha(901, 'XXX-MLG', { sedeDescripcion: '5516-Nerja-Market' });
ficha(902, 'ILG', { fechaVisita: hoyI + 'T00:00:00Z', horaInicioVisita: '10:00' });                       // hoy
ficha(903, 'ILG', { desEstado: 'FUERA DE MANTENIMIENTO', estado: 30 });                                     // otro estado
ficha(904, 'ILG', { desEstado: 'PTE. MOVER MATERIAL', estado: 20 });
ficha(905, 'JVR', { fechaVisita: manI + 'T00:00:00Z', horaInicioVisita: '09:00', poblacion: 'MALAGA' });    // mañana: solape a las 9 en otra sede
ficha(906, 'JVR', { fechaVisita: manI + 'T00:00:00Z', horaInicioVisita: '09:00', poblacion: 'MALAGA' });
ficha(907, 'JVR', { fechaVisita: manI + 'T00:00:00Z', poblacion: 'MALAGA' });                              // mañana sin hora
ficha(908, 'MMHG', { desEstado: 'FUERA DE MANTENIMIENTO', estado: 30 });                                    // sin ruta mañana
const b = await lanzar();
const ctx = await b.newContext({ viewport: { width: 384, height: 832 }, isMobile: true, hasTouch: true, colorScheme: tema });
await ctx.route(/.*/, async r => {
  const u = new URL(r.request().url()), J = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
  if (u.hostname === 'angriogon.github.io') return r.fulfill({ status: 200, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: u.pathname.endsWith('.json') ? firma : codigo });
  if (u.hostname !== 'atgo.tier1.es') return r.abort();
  if (!u.pathname.startsWith('/api/')) return r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body>ATGO</body>' });
  if (r.request().method() !== 'GET') return r.fulfill({ status: 405, body: '' });   // aquí no se guarda nada
  const q = u.searchParams.get('q') || '', op = (q.split('codOpe.equals=')[1] || '').split(',')[0];
  if (u.pathname.endsWith('/operario')) return J([{ codOpe: 'XXX-MLG', desOpe: 'PENDIENTE ASIGNAR MALAGA' }]);
  if (u.pathname.includes('/listado') && q.includes('fechaCierre')) return J({ last: true, content: [] });
  if (u.pathname.includes('/listado')) return J({ last: true, content: Object.values(fichas).filter(f => f.codOpe === op) });
  return J([]);
});
await ctx.addInitScript(() => { try { localStorage.setItem('token', JSON.stringify('simulado')); localStorage.setItem('expires', String(Math.floor(Date.now() / 1000) + 7200)); localStorage.setItem('codigoOperario', 'AMRG'); localStorage.setItem('despachoMovilActividad_v1', JSON.stringify({ modo: 'completa' })); } catch (e) {} });
const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.dismiss());
await pg.goto('https://atgo.tier1.es/#/x'); await pg.evaluate(u => { location.href = u; }, fav);
await pg.waitForFunction(() => { const x = document.getElementById('despacho-movil'); return x && /Datos de las/.test(x.shadowRoot.getElementById('est').textContent); }, null, { timeout: 20000 });
const sr = (fn, a) => pg.evaluate(([f, a]) => new Function('r', 'a', 'return (' + f + ')(r,a)')(document.getElementById('despacho-movil').shadowRoot, a), [fn.toString(), a]);
const clic = sel => sr((r, s) => { const e = r.querySelector(s); if (!e) throw new Error('no está ' + s); e.click(); }, sel);
const foto = n => pg.screenshot({ path: S + '/cap/vistas-' + n + '-' + tema + '.png' });
const res = {};
// Cabecera: ⟳, lupa, ⋮
res.cabecera = await sr(r => [...r.querySelectorAll('header .ib')].map(x => x.dataset.a).join());
// Ajustes
await clic('header [data-a=menu]'); await pg.waitForTimeout(80);
res.ajustes = await sr(r => { const d = r.querySelector('#me .ajs details'), o = d.open; d.open = false; const h = r.querySelector('#me .hoja'), cabe = h.scrollHeight <= h.clientHeight + 1 && h.getBoundingClientRect().height < 700; d.open = o; return [o, r.querySelector('#me .sg [data-a=perfil].on').textContent, r.querySelector('#me .ajst').textContent, cabe]; });
await sr(r => { r.querySelector('#me .ajs details').open = false; }); await foto('ajustes'); await clic('#me [data-a=cmenu]');
// Buscar
await clic('header [data-a=buscar]'); await pg.waitForTimeout(60);
await pg.locator('#despacho-movil #bq').fill('nerja market'); await pg.waitForTimeout(60);
res.buscarSede = await sr(r => [...r.querySelectorAll('#bqr .c')].map(c => c.querySelector('.n').textContent).join());
await pg.locator('#despacho-movil #bq').fill('ilg'); await pg.waitForTimeout(60);
res.buscarTec = await sr(r => [r.querySelector('#bqr [data-a=vertec]') && r.querySelector('#bqr [data-a=vertec]').dataset.v, r.querySelectorAll('#bqr .c').length]);
await foto('buscar');
await clic('#bqr [data-a=vertec]'); await pg.waitForTimeout(80);
res.verTec = await sr(r => [r.getElementById('ti').textContent, r.querySelector('.tg[data-v=ILG]').getAttribute('aria-expanded'), !!r.querySelector('.hoyb .hoyp'), [...r.querySelectorAll('.eg span')].map(x => x.textContent).join('|')]);
await foto('incidencias');
// Hoy | Mañana
await clic('nav [data-v=hoy]'); await pg.waitForTimeout(60);
await clic('[data-a=verdia][data-v=man]'); await pg.waitForTimeout(60);
res.manana = await sr(r => [r.getElementById('ti').textContent, [...r.querySelectorAll('.srl b')].map(x => x.textContent).includes('MMHG'), r.querySelector('.t[data-v=JVR] em').textContent, /1 sin hora · 2 solapes/.test(r.querySelector('.t[data-v=JVR]').textContent)]);
await clic('.t[data-v=JVR]'); await pg.waitForTimeout(60);
res.mananaDetalle = await sr(r => [...r.querySelectorAll('.t[data-v=JVR] ~ .c .m:last-of-type')].map(x => /Solape a las 09:00|Sin hora/.test(x.textContent)).filter(Boolean).length);
await foto('manana');
const esperado = { cabecera: 'cargar,buscar,menu', ajustes: [true, 'DSP1', '○ Sin conectar ›', true], buscarSede: '600901', buscarTec: ['ILG', 3], verTec: ['Incidencias', 'true', true, 'FUERA DE MANTENIMIENTO|PTE. MOVER MATERIAL'], manana: ['Mañana', true, '3', true], mananaDetalle: 3 };
const mal = Object.keys(esperado).filter(k => JSON.stringify(res[k]) !== JSON.stringify(esperado[k]));
console.log(JSON.stringify(res), mal.length ? 'FALLA: ' + mal.join(', ') : '', errs.length ? 'errores: ' + errs.join(' | ') : 'sin errores');
await b.close();
if (mal.length || errs.length) process.exit(1);
