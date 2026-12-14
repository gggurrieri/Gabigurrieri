/* Recorrido de la tienda DEM en un iPhone simulado (modo demo).
   Uso:  node sillones/tests/e2e.js   (sale con código 1 si algo falla)
   Levanta su propio servidor en :8130 si no hay uno.                      */
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const { chromium, devices } = require('playwright');

const BASE = 'http://localhost:8130/';
let ok = 0, fail = 0;
const check = (n, c, d = '') => {
  if (c) { ok++; console.log('  ✓ ' + n); }
  else { fail++; console.log('  ✗ ' + n + (d ? ' → ' + d : '')); }
};
const seccion = (t) => console.log('\n' + t);

function puertoAbierto(port) {
  return new Promise((res) => {
    const s = net.connect(port, '127.0.0.1');
    s.on('connect', () => { s.destroy(); res(true); });
    s.on('error', () => res(false));
  });
}

(async () => {
  let servidor = null;
  if (!(await puertoAbierto(8130))) {
    servidor = spawn(path.resolve(__dirname, '..', 'tools', 'servir.sh'), { stdio: 'ignore' });
    for (let i = 0; i < 50 && !(await puertoAbierto(8130)); i++) await new Promise(r => setTimeout(r, 100));
  }
  const opciones = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
  const b = await chromium.launch(opciones);
  const ctx = await b.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3,
    isMobile: true, hasTouch: true, userAgent: devices['iPhone 13'].userAgent,
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(4000);
  let errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text() + ' @ ' + ((m.location() || {}).url || '')); });

  try {
    /* ---------- Layout ---------- */
    seccion('Layout');
    const paginas = ['index.html', 'quienes-somos.html', 'preguntas.html',
      'legales/terminos.html', 'legales/privacidad.html', 'legales/garantia.html'];
    for (const pg of paginas) {
      errs = [];
      await p.goto(BASE + pg + '?demo=1');
      await p.waitForSelector('footer a', { timeout: 5000 }).catch(() => {});
      check(pg + ': sin errores', errs.length === 0, errs.join(' | '));
      const pie = await p.locator('footer').innerText().catch(() => '');
      check(pg + ': footer "Botón de arrepentimiento"', pie.includes('Botón de arrepentimiento'));
      check(pg + ': footer "Defensa de las y los consumidores"', pie.includes('Defensa de las y los consumidores'));
      const wa = await p.locator('a[href^="https://wa.me/"]').first().getAttribute('href').catch(() => null);
      check(pg + ': botón de WhatsApp', !!wa, String(wa));
      check(pg + ': header con carrito y contador 0',
        (await p.locator('header a[href$="carrito.html"] [data-carrito-contador]').innerText().catch(() => 'x')).trim() === '0');
      const scrollX = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      check(pg + ': sin scroll horizontal', !scrollX);
    }

    errs = [];
    await p.goto(BASE + 'index.html?demo=1');
    await p.waitForSelector('[data-destacado]', { timeout: 5000 }).catch(() => {});
    const dest = await p.locator('[data-destacado]').count();
    check('Inicio: hay destacados', dest >= 1, String(dest));
    const txt = await p.locator('[data-destacado]').first().innerText().catch(() => '');
    check('Inicio: destacado con precio $', /\$\s?\d/.test(txt), txt);
    check('Inicio: título de config', (await p.locator('h1').innerText()).includes('Sillones y sofás hechos en Argentina'));
    check('Inicio: banda de confianza con cuotas', /cuotas sin interés/i.test(await p.locator('[data-confianza]').innerText().catch(() => '')));

    await p.goto(BASE + 'preguntas.html?demo=1');
    await p.waitForSelector('details summary', { timeout: 5000 }).catch(() => {});
    check('Preguntas: details/summary', (await p.locator('details summary').count()) >= 3);
    await p.goto(BASE + 'quienes-somos.html?demo=1');
    await p.waitForSelector('main p', { timeout: 5000 }).catch(() => {});
    check('Quiénes somos: contenido de config', (await p.locator('main').innerText()).includes('Fabricamos sillones'));
    await p.goto(BASE + 'legales/terminos.html?demo=1');
    check('Legales: marcador [COMPLETAR', (await p.locator('main').innerText()).includes('[COMPLETAR'));

    /* ---------- Catálogo ---------- */
    seccion('Catálogo');
    errs = [];
    await p.goto(BASE + 'productos.html?demo=1');
    await p.waitForSelector('[data-producto]', { timeout: 5000 }).catch(() => {});
    const total = await p.locator('[data-producto]').count();
    check('Catálogo: hay tarjetas', total >= 3, String(total));
    check('Catálogo: contador "N productos"', (await p.locator('[data-contador]').innerText()).trim() === total + ' productos');
    check('Catálogo: no muestra modelo oculto', (await p.locator('[data-producto="modelo-oculto"]').count()) === 0);
    const esq = await p.locator('[data-producto="esquinero-roma"]').innerText().catch(() => '');
    check('Catálogo: esquinero 22% OFF', esq.includes('22% OFF'), esq);
    check('Catálogo: esquinero $1.050.000', esq.includes('$1.050.000'), esq);
    check('Catálogo: cuotas', /Hasta 6 cuotas sin interés/.test(esq), esq);
    check('Catálogo: transferencia', /\$945\.000 por transferencia/.test(esq), esq);
    check('Catálogo: link a producto.html?m=', (await p.locator('[data-producto="esquinero-roma"] a').first().getAttribute('href')) === 'producto.html?m=esquinero-roma');
    await p.getByRole('button', { name: 'Filtrar' }).click();
    await p.locator('[name="tipo"]').selectOption('esquinero');
    await p.waitForFunction(() => document.querySelectorAll('[data-producto]').length === 1);
    check('Catálogo: filtro tipo cambia contador', (await p.locator('[data-contador]').innerText()).trim() === '1 productos' || (await p.locator('[data-contador]').innerText()).trim() === '1 producto');
    check('Catálogo: URL tiene tipo=esquinero', p.url().includes('tipo=esquinero'), p.url());
    await p.locator('[name="orden"]').selectOption('precio_desc');
    check('Catálogo: URL tiene orden=precio_desc', p.url().includes('orden=precio_desc'), p.url());
    await p.goto(BASE + 'productos.html?demo=1&tipo=sofa&orden=precio_asc');
    await p.waitForSelector('[data-producto]');
    const slugs = await p.locator('[data-producto]').evaluateAll(e => e.map(x => x.dataset.producto));
    check('Catálogo: URL compartida aplica filtros', slugs.length >= 1 && !slugs.includes('esquinero-roma'), slugs.join());
    check('Catálogo: orden precio_asc desde URL', (await p.locator('[name="orden"]').inputValue()) === 'precio_asc');
    await p.goto(BASE + 'productos.html?demo=1&precioMin=99999999');
    await p.waitForSelector('[data-vacio]');
    check('Catálogo: sin resultados', (await p.locator('[data-vacio]').innerText()).includes('No hay sillones con esos filtros'));
    await p.locator('[data-vacio]').getByRole('button', { name: 'Limpiar filtros' }).click();
    await p.waitForSelector('[data-producto]');
    check('Catálogo: limpiar filtros', !p.url().includes('precioMin') && (await p.locator('[data-producto]').count()) === total, p.url());
    check('Catálogo: sin errores', errs.length === 0, errs.join(' | '));
    check('Catálogo: sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  } catch (e) {
    check('el recorrido no se cae', false, e.message);
  }

  await b.close();
  if (servidor) servidor.kill();
  console.log(`\n${ok} ok, ${fail} fallan`);
  process.exit(fail ? 1 : 0);
})();
