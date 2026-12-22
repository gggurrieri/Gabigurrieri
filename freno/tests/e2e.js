/* Recorrido completo en un iPhone emulado, con el reloj controlado.
   Uso: node freno/tests/e2e.js [carpeta-para-capturas]                    */
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium, devices } = require('playwright');
const RAIZ = path.resolve(__dirname, '..'), fotos = process.argv[2];
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
let ok = 0, mal = 0;
const check = (n, c, d = '') => { c ? ok++ : mal++; console.log(`  ${c ? '✓' : '✗'} ${n}${c ? '' : ' → ' + d}`); };

(async () => {
  const srv = http.createServer((q, r) => {
    let f = path.join(RAIZ, new URL(q.url, 'http://x').pathname); if (f.endsWith('/')) f += 'index.html';
    if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'text/plain' }); r.end(fs.readFileSync(f));
  }).listen(0);
  const URL0 = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.clock.install({ time: new Date('2026-12-22T10:00:00-03:00') });
  /* Los enlaces shortcuts:// no existen acá: se anota el destino y se frena. */
  await p.addInitScript(() => window.addEventListener('click', e => {
    const a = e.target.closest('a[href^="shortcuts:"]');
    if (a) { window.destino = a.href; e.preventDefault(); }
  }));
  const destino = async () => { const u = new URL(await p.evaluate(() => window.destino));
    return { regla: JSON.parse(u.searchParams.get('text')), abrir: u.searchParams.get('x-success') }; };
  const ve = s => p.locator(s).isVisible();
  const db = () => p.evaluate(() => JSON.parse(localStorage.getItem('freno_v1')));
  const foto = n => fotos && p.screenshot({ path: path.join(fotos, n + '.png'), fullPage: true });
  const abrirApp = () => p.goto(URL0 + '?vuelta=202612310000');

  console.log('\nConfiguración');
  await p.goto(URL0);
  check('arranca en la bienvenida', await ve('#bienvenida') && !(await ve('#pausa')));
  await foto('1-bienvenida'); await p.tap('#empezar');
  await foto('1a-apps');
  for (const c of ['Slack', 'Gmail', 'Teams']) await p.tap(`#apps input[value=${c}]`);
  check('sin apps no avanza', await p.isDisabled('#siguiente'));
  for (const c of ['Slack', 'Gmail', 'Teams']) await p.tap(`#apps input[value=${c}]`);
  await p.tap('#siguiente');
  check('sin fecha no avanza', await p.isDisabled('#siguiente'));
  await p.fill('#vuelta', '2026-12-22');
  check('hoy no sirve como regreso', await p.isDisabled('#siguiente') && await ve('#errorFecha'));
  await p.fill('#vuelta', '2026-12-31'); await foto('1b-fecha'); await p.tap('#siguiente');
  await foto('1c-atajo'); await p.tap('#siguiente');
  check('sin activar no avanza', await p.isDisabled('#siguiente'));
  await p.tap('#activar'); await p.clock.runFor(10);
  check('la regla sale hacia Atajos', JSON.stringify((await destino()).regla) === '{"pase":0,"vuelta":202612310000}');
  await foto('1d-activar'); await p.reload();
  check('si iOS recarga, retoma el mismo paso', await ve('#activar') && await p.isEnabled('#siguiente'));
  await p.tap('#siguiente');
  check('el paso de Atajos muestra esta dirección', (await p.textContent('#direccion')).includes(URL0 + '?vuelta='));
  await foto('1e-automatizacion');
  await p.tap('#cerrar');
  check('a medio configurar, lo dice', await ve('#terminar'));
  await p.tap('#terminar'); await p.tap('#siguiente'); await p.tap('#siguiente'); await p.tap('#siguiente');
  check('termina en el resumen', await ve('#panel') && !(await ve('#terminar')));

  console.log('\nPausa');
  await abrirApp();
  check('dice cuánto falta', /9 días/.test(await p.textContent('#faltan')));
  check('urgente está bloqueado; reflejo no', await p.isDisabled('#urgente') && await p.isEnabled('#reflejo'));
  await foto('2-pausa');
  await p.reload();
  check('recargar no suma intentos y sigue la pausa', (await db()).intentos.length === 1 && await ve('#pausa'));
  await p.evaluate(() => Object.defineProperty(document, 'hidden', { value: true, configurable: true }));
  await p.clock.runFor(30000);
  check('oculta, la espera no avanza', await p.isDisabled('#urgente'));
  await p.evaluate(() => Object.defineProperty(document, 'hidden', { value: false, configurable: true }));
  await p.clock.runFor(18000);
  check('a los 18 s sigue bloqueado', await p.isDisabled('#urgente'));
  await p.clock.runFor(3000);
  check('a los 20 s se habilita', await p.isEnabled('#urgente'));
  await p.tap('#reflejo');
  check('reflejo: queda registrado', (await db()).intentos[0].fin === 'reflejo' && await ve('#logrado'));
  await foto('3-logrado');

  console.log('\nUrgente');
  await abrirApp();
  check('el segundo intento espera 40', (await p.textContent('#segundos')).trim() === '40');
  await p.clock.runFor(41000); await p.tap('#urgente');
  await p.tap('#destinos a >> nth=0', { force: true });
  check('sin motivo no entra', (await db()).intentos[1].fin === null && !(await p.evaluate(() => window.destino)));
  await p.fill('#motivo', '<img src=x onerror=alert(1)> cayó el sitio');
  await foto('4-urgente');
  await p.tap('#destinos a >> nth=0');
  const d = await destino();
  check('pase de 10 minutos y abre Slack', d.regla.pase === 202612221011 && d.abrir === 'slack://', JSON.stringify(d));
  await p.clock.runFor(10);
  check('avisa qué hacer si no se abrió', await ve('#entraste'));

  console.log('\nResumen');
  await p.goto(URL0);
  check('cuenta intentos y entradas', /2/.test(await p.textContent('#hoyIntentos')) && /1/.test(await p.textContent('#hoyEntradas')));
  check('el motivo se muestra como texto', (await p.textContent('#dias')).includes('<img') && !(await p.$('#dias img')));
  await foto('5-panel');

  console.log('\nCasos de borde');
  await p.evaluate(() => localStorage.clear()); await abrirApp();
  check('datos borrados: recupera la fecha', (await db()).vuelta === '2026-12-31' && await ve('#pausa'));
  await p.evaluate(() => localStorage.setItem('freno_v1', '{roto')); await abrirApp();
  check('datos corruptos: igual funciona', await ve('#pausa'));
  await p.goto(URL0); await p.tap('#apagar'); await p.clock.runFor(10);
  check('apagar deja una regla que no frena', (await destino()).regla.vuelta === 0 && (await db()).vuelta === null);
  await p.tap('#cambiar'); await p.tap('#siguiente'); await p.fill('#vuelta', '2026-12-30'); await p.tap('#siguiente');
  await p.tap('#activar'); await p.clock.runFor(10); await p.tap('#siguiente');
  check('cambiar la fecha son tres pasos', await ve('#panel') && (await db()).vuelta === '2026-12-30');
  await p.clock.setSystemTime(new Date('2027-01-02T10:00:00-03:00')); await abrirApp();
  check('después de la vuelta no frena', !(await ve('#pausa')) && /Ya volviste/.test(await p.textContent('#bienvenida')));
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => new Promise(r => {
    if (navigator.serviceWorker.controller) r(); else navigator.serviceWorker.oncontrollerchange = r; })));
  await p.clock.setSystemTime(new Date('2026-12-23T10:00:00-03:00'));
  await ctx.setOffline(true); srv.closeAllConnections(); srv.close();
  await abrirApp();
  check('sin conexión también aparece', await ve('#pausa'));
  check('sin desborde horizontal', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const propios = errs.filter(e => !/ERR_INTERNET|ERR_CONNECTION/.test(e));
  check('sin errores de consola', !propios.length, propios.join(' | '));
  await b.close(); console.log(`\n${ok} bien, ${mal} mal`); process.exit(mal ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
