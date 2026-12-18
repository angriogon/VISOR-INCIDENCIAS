// 1.17.0: Estado / comentar (estado + comentario, comprobados) y pestaña Almacén (buscar y por técnico), con ATGO simulado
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
ficha(902, 'ILG', { fechaVisita: hoyI + 'T00:00:00Z', horaInicioVisita: '10:00', motivoApertura: 'Lector PDA ZEBRA TC21 no lee' });
ficha(903, 'JVR', { desEstado: 'PTE. MOVER MATERIAL', estado: 20 });
const hilos = { '2026/00/902': [] }, escrituras = [];
const ESTADOS = [[10, 'PRESENCIAL'], [20, 'PTE. MOVER MATERIAL'], [30, 'FUERA DE MANTENIMIENTO'], [40, 'MATERIAL PTE. FABRICANTE'], [80, 'EN FABRICANTE'], [100, 'ESCALADO TIER1'], [110, 'PUESTO OPERATIVO']];
const b = await lanzar();
const ctx = await b.newContext({ viewport: { width: 384, height: 832 }, isMobile: true, hasTouch: true, colorScheme: tema });
await ctx.route(/.*/, async r => {
  const u = new URL(r.request().url()), J = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) }), m = r.request().method();
  if (u.hostname === 'angriogon.github.io') return r.fulfill({ status: 200, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: u.pathname.endsWith('.json') ? firma : codigo });
  if (u.hostname !== 'atgo.tier1.es') return r.abort();
  if (!u.pathname.startsWith('/api/')) return r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body>ATGO</body>' });
  const ce = /\/incidencias\/cambiar-estado\/(\d+)\/([^/]+)\/(\d+)\/(\d+)$/.exec(u.pathname), hi = /\/hilo\/(\d+)\/([^/]+)\/(\d+)$/.exec(u.pathname);
  if (m === 'PUT' && ce) { const k = ce.slice(1, 4).join('/'), e = ESTADOS.find(x => x[0] === +ce[4]); escrituras.push('estado ' + k + ' ' + ce[4]); fichas[k].estado = e[0]; fichas[k].desEstado = e[1]; return r.fulfill({ status: 200, body: '' }); }
  if (m === 'POST' && hi) { const k = hi.slice(1, 4).join('/'); escrituras.push('comentario ' + k); (hilos[k] = hilos[k] || []).push({ hiloIncidenciaId: { fechaRegistro: new Date().toISOString() }, usuario: 'AMRG', nombre: '', descripcion: r.request().postData() }); return r.fulfill({ status: 201, body: '' }); }
  if (m !== 'GET') return r.fulfill({ status: 405, body: '' });
  if (hi) return J(hilos[hi.slice(1, 4).join('/')] || []);
  const fi = /\/incidencias\/(\d+)\/([^/]+)\/(\d+)$/.exec(u.pathname); if (fi) return J(fichas[fi.slice(1, 4).join('/')]);
  if (u.pathname.endsWith('/estados')) return J(ESTADOS.map(([estado, desEstado]) => ({ estado, desEstado, cierra: estado >= 30 && estado !== 40 && estado !== 80 && estado !== 100 })));
  if (u.pathname.endsWith('/articulo')) return J([{ codArt: 'ZEB-TC21', desArt: 'LECTOR PDA ZEBRA TC21' }, { codArt: 'ZEB-BAT', desArt: 'BATERIA PDA ZEBRA TC21' }, { codArt: 'EPS-T20', desArt: 'IMPRESORA TICKETS EPSON TM-T20' }]);
  if (u.pathname.endsWith('/traspaso-almacen')) return J({ last: true, content: [{ codAlm: 'A1', desAlm: 'ILG, VANKIT 1' }, { codAlm: 'A2', desAlm: 'JVR, VANKIT 1' }] });
  if (u.pathname.endsWith('/articulos-almacen')) { const c = u.searchParams.get('codAlm'); return J({ last: true, content: c === 'A1' ? [{ codArt: 'ZEB-BAT', desArt: 'BATERIA PDA ZEBRA TC21', stock: 3 }, { codArt: 'EPS-T20', desArt: 'IMPRESORA TICKETS EPSON TM-T20', stock: 1 }] : c === 'A2' ? [{ codArt: 'EPS-T20', desArt: 'IMPRESORA TICKETS EPSON TM-T20', stock: 2 }] : [] }); }
  const q = u.searchParams.get('q') || '', op = (q.split('codOpe.equals=')[1] || '').split(',')[0];
  if (u.pathname.endsWith('/operario')) return J([]);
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
const foto = n => pg.screenshot({ path: S + '/cap/estado-' + n + '-' + tema + '.png' });
const esperaSr = (fn, ms) => pg.waitForFunction(f => new Function('r', 'return (' + f + ')(r)')(document.getElementById('despacho-movil').shadowRoot), fn.toString(), { timeout: ms || 8000 });
const res = {};
// Estado / comentar desde la ficha de 902: estado PTE. MOVER MATERIAL + una frase + texto
await clic('nav [data-v=inc]'); await pg.waitForTimeout(60);
await clic('.tg[data-v=ILG]'); await pg.waitForTimeout(60);
await clic('[data-a=ficha][data-k="2026/00/902"]'); await pg.waitForTimeout(120);
await clic('#fi [data-a=estcom]'); await esperaSr(r => r.querySelector('#me [data-a=estsel]'));
res.estados = await sr(r => [...r.querySelectorAll('#me [data-a=estsel]')].map(x => x.textContent).join('|'));
await clic('#me [data-a=estsel][data-v="20"]'); await clic('#me [data-a=frase]');
await pg.locator('#despacho-movil #ecom').fill('Se cita con el centro para mañana.');
await foto('estado');
await clic('#me [data-a=estrev]'); await pg.waitForTimeout(60);
res.confirmar = await sr(r => [r.querySelector('#me h3').textContent, !!r.querySelector('#me .cmb'), r.querySelector('#me .cmt') && /mañana/.test(r.querySelector('#me .cmt').textContent)]);
await foto('confirmar');
await clic('#me [data-a=estenv]'); await esperaSr(r => /Hecho|No se ha/.test((r.querySelector('#me h3') || {}).textContent || ''), 15000);
res.resultado = await sr(r => r.querySelector('#me h3').textContent);
res.escrituras = escrituras.join(',');
await foto('estado-hecho'); await clic('#me [data-a=cmenu]');
// Solo comentario, sin estado: un único POST más
await clic('#fi [data-a=estcom]'); await esperaSr(r => r.querySelector('#me #ecom'));
await clic('#me [data-a=estrev]'); res.vacio = await sr(r => r.getElementById('eres').textContent);
await pg.locator('#despacho-movil #ecom').fill('Solo un comentario');
await clic('#me [data-a=estrev]'); await clic('#me [data-a=estenv]'); await esperaSr(r => /Hecho|No se ha/.test((r.querySelector('#me h3') || {}).textContent || ''), 15000);
res.soloComentario = [await sr(r => r.querySelector('#me h3').textContent), escrituras.length];
await clic('#me [data-a=cmenu]'); await clic('#fi [data-a=cerrarf]');
// Almacén
await clic('nav [data-v=alm]'); await esperaSr(r => r.querySelector('#almq'), 15000);
await pg.locator('#despacho-movil #almq').fill('epson'); await pg.waitForTimeout(80);
res.buscar = await sr(r => [r.querySelectorAll('#almr .art').length, [...r.querySelectorAll('#almr .aq b')].map(x => x.textContent).join()]);
await foto('alm-buscar');
await clic('#almr .aq'); await pg.waitForTimeout(80);
res.porTec = await sr(r => [r.querySelector('.ah b').textContent, [...r.querySelectorAll('.al span')].map(x => x.textContent).join('|')]);
await foto('alm-tecnico');
const esperado = { estados: 'PTE. MOVER MATERIAL|FUERA DE MANTENIMIENTO|MATERIAL PTE. FABRICANTE|EN FABRICANTE|ESCALADO TIER1|PUESTO OPERATIVO', confirmar: ['¿Enviar a ATGO?', true, true], resultado: 'Hecho', escrituras: 'estado 2026/00/902 20,comentario 2026/00/902', vacio: 'Elige un estado o escribe un comentario.', soloComentario: ['Hecho', 3], buscar: [1, 'JVR,ILG'], porTec: ['JVR', 'IMPRESORA TICKETS EPSON TM-T20'] };
const mal = Object.keys(esperado).filter(k => JSON.stringify(res[k]) !== JSON.stringify(esperado[k]));
console.log(JSON.stringify(res), mal.length ? 'FALLA: ' + mal.join(', ') : '', errs.length ? 'errores: ' + errs.join(' | ') : 'sin errores');
await b.close();
if (mal.length || errs.length) process.exit(1);
