// 1.12.0: al asignar, el técnico que ya va a esa sede (o a ese pueblo) sale el primero y se propone su día
import fs from 'node:fs'; import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url'; import path from 'node:path';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(AQUI, '../..'), S = path.join(AQUI, 'salida'); fs.mkdirSync(S + '/cap', { recursive: true });
const lanzar = () => chromium.launch(process.platform === 'win32' ? { channel: 'chrome' } : {});
const fav = fs.readFileSync(repo + '/tools/movil/favorito.txt', 'utf8').trim(), codigo = fs.readFileSync(repo + '/movil.js', 'utf8'), firma = fs.readFileSync(repo + '/movil.firma.json', 'utf8');
const pad = n => String(n).padStart(2, '0'), en3 = new Date(Date.now() + 3 * 86400000), iso3 = en3.getFullYear() + '-' + pad(en3.getMonth() + 1) + '-' + pad(en3.getDate());
const fichas = {}, ficha = (c, op, extra) => (fichas['2026/00/' + c] = { incidenciaId: { periodo: 2026, codSerie: '00', codInc: c }, codOpe: op, desOpe: op.startsWith('XXX') ? 'PENDIENTE ASIGNAR MALAGA' : 'APELLIDO, ' + op, estado: 10, desEstado: 'PRESENCIAL', domicilio: 'CALLE ' + c, provincia: 'MALAGA', poblacion: 'NERJA', desCli: 'CARREFOUR', fechaVisita: null, horaInicioVisita: null, horaFinVisita: null, sedeDescripcion: '5516-Nerja-Market', ...extra });
// Sin asignar: 901 en la sede de Nerja y 905 en otra sede de Nerja. ILG ya tiene 902 (misma sede, visita en 3 días) y 903 (otra sede de Nerja)
ficha(901, 'XXX-MLG'); ficha(905, 'XXX-MLG', { sedeDescripcion: 'Nerja Playa' });
ficha(902, 'ILG', { fechaVisita: iso3 + 'T00:00:00Z', horaInicioVisita: '10:00' }); ficha(903, 'ILG', { sedeDescripcion: 'Nerja Centro' });
ficha(904, 'JVR', { sedeDescripcion: 'Malaga Centro', poblacion: 'MALAGA' });
const b = await lanzar();
const ctx = await b.newContext({ viewport: { width: 384, height: 832 }, isMobile: true, hasTouch: true });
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
const res = {};
await clic('nav [data-v=sin]'); await pg.waitForTimeout(100);
res.etiquetas = await sr(r => ['901', '905'].map(n => { const c = [...r.querySelectorAll('.c')].find(x => x.dataset.k === '2026/00/' + n); const e = c && c.querySelector('.mat.sede'); return e ? e.textContent.trim() : null; }));
await pg.screenshot({ path: S + '/cap/sede-sin.png' });
await clic('.asg[data-k="2026/00/901"]'); await pg.waitForTimeout(80);
res.hoja = await sr(r => { const m = r.getElementById('me'); return [m.querySelector('.sub').textContent, m.querySelector('.atn').dataset.v, /misma sede/.test(m.querySelector('.atn').textContent), m.querySelectorAll('[data-v=ILG]').length]; });
await pg.screenshot({ path: S + '/cap/sede-hoja.png' });
await clic('#me .atn[data-v=ILG]'); await pg.waitForTimeout(80);
res.confirmar = await sr((r, iso) => [r.getElementById('af').value === iso, /ILG ya va a esta sede/.test(r.getElementById('me').textContent)], iso3);
const esperado = { etiquetas: [`📍 ILG misma sede · va el ${['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][en3.getDay()]} ${pad(en3.getDate())}/${pad(en3.getMonth() + 1)}`, `📍 ILG en Nerja (2 abiertas) · va el ${['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][en3.getDay()]} ${pad(en3.getDate())}/${pad(en3.getMonth() + 1)}`], hoja: ['Recomendados · ya van allí', 'ILG', true, 1], confirmar: [true, true] };
const mal = Object.keys(esperado).filter(k => JSON.stringify(res[k]) !== JSON.stringify(esperado[k]));
console.log(JSON.stringify(res), mal.length ? 'FALLA: ' + mal.join(', ') : '', errs.length ? 'errores: ' + errs.join(' | ') : 'sin errores');
await b.close();
if (mal.length || errs.length) process.exit(1);
