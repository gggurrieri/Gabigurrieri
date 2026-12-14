/* Recorrido de pago contra Supabase de desarrollo (dem-tienda-dev), con PAGOS_MODO=simulado.
   Uso:
     SUPABASE_URL=https://<proyecto>.supabase.co SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=... \
       node sillones/tests/e2e-pago.js
   Sin SUPABASE_URL imprime "omitido: sin Supabase de desarrollo" y sale con 0.
   Requisitos del proyecto de desarrollo:
   - funciones crear-pago, webhook-pago (sin verificación de JWT) y estado-pedido desplegadas;
   - secretos ENTORNO=desarrollo, PAGOS_MODO=simulado, SIMULADO_SECRETO=secreto-de-desarrollo
     (el de dev/pago-simulado.html) y SITIO_URL=http://localhost:8130;
   - el catálogo demo cargado (al menos un modelo publicado sin orientación y una zona de envío).
   La service role se usa SOLO acá, para mirar la base y cambiar un precio; nunca va al sitio.     */
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
if (!SUPABASE_URL) {
  console.log('omitido: sin Supabase de desarrollo');
  process.exit(0);
}
const ANON = process.env.SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!ANON || !SERVICE) {
  console.error('Faltan SUPABASE_ANON_KEY y/o SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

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

// REST de Supabase con la service role (solo para comprobar la base desde la prueba).
async function rest(ruta, { method = 'GET', body } = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${ruta}`, {
    method,
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`${method} ${ruta}: ${r.status} ${await r.text()}`);
  return r.json();
}
const pedido = async (numero) => (await rest(`pedidos?numero=eq.${numero}&select=estado,total,resultado_pago,alerta`))[0];

(async () => {
  let servidor = null;
  if (!(await puertoAbierto(8130))) {
    servidor = spawn(path.resolve(__dirname, '..', 'tools', 'servir.sh'), { stdio: 'ignore' });
    for (let i = 0; i < 50 && !(await puertoAbierto(8130)); i++) await new Promise((r) => setTimeout(r, 100));
  }
  const opciones = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
  const b = await chromium.launch(opciones);
  const ctx = await b.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3,
    isMobile: true, hasTouch: true, userAgent: devices['iPhone 13'].userAgent,
  });
  // El sitio apunta al Supabase de desarrollo (config.js del repo queda vacío = demo).
  await ctx.route('**/config.js', (r) => r.fulfill({
    contentType: 'application/javascript',
    body: `window.DEM_CONFIG = ${JSON.stringify({ supabaseUrl: SUPABASE_URL, supabaseAnonKey: ANON, entorno: 'desarrollo' })};`,
  }));
  const p = await ctx.newPage();
  p.setDefaultTimeout(15000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  let precioOriginal = null, opcionCambiada = null;

  try {
    // Un modelo publicado sin orientación, su primera opción y tela activas, y una zona de envío.
    const [modelo] = await rest('modelos?publicado=eq.true&tiene_orientacion=eq.false&limit=1'
      + '&select=slug,opciones_cuerpos!opciones_cuerpos_modelo_id_fkey(id,precio,activo,orden),telas!telas_modelo_id_fkey(id,activo,orden)');
    const porOrden = (a, b2) => a.orden - b2.orden;
    const opcion = modelo.opciones_cuerpos.filter((o) => o.activo).sort(porOrden)[0];
    const tela = modelo.telas.filter((t) => t.activo).sort(porOrden)[0];
    const [zona] = await rest('zonas_envio?select=cp_desde&order=cp_desde&limit=1');
    const cp = String(zona.cp_desde).padStart(4, '0');
    const item = { modeloSlug: modelo.slug, opcionId: opcion.id, telaId: tela.id, orientacion: null, cantidad: 1 };

    const cargarCheckout = async () => {
      await p.goto(BASE + 'index.html');
      await p.evaluate((it) => { sessionStorage.removeItem('dem_demo'); localStorage.setItem('dem-carrito-v1', JSON.stringify([it])); }, item);
      await p.goto(BASE + 'checkout.html');
      await p.waitForSelector('form[data-checkout]');
      await p.locator('[name="nombre"]').fill('Prueba E2E');
      await p.locator('[name="email"]').fill('e2e@example.com');
      await p.locator('[name="telefono"]').fill('11 5555 6666');
      await p.locator('[name="documento"]').fill('30123456');
      await p.locator('[name="direccion"]').fill('Calle Falsa 123');
      await p.locator('[name="cp"]').fill(cp);
      await p.locator('[name="medio"][value="tarjeta"]').check({ force: true });
    };
    const pagarConTarjeta = async () => {
      await cargarCheckout();
      await p.getByRole('button', { name: 'Pagar' }).click();
      await p.waitForURL(/dev\/pago-simulado\.html/);
    };
    const numeroDeUrl = () => Number(new URL(p.url()).searchParams.get('numero'));
    const carritoLargo = () => p.evaluate(() => JSON.parse(localStorage.getItem('dem-carrito-v1') || '[]').length);

    seccion('Tarjeta → Aprobar');
    await pagarConTarjeta();
    await p.getByRole('button', { name: 'Aprobar', exact: true }).click();
    await p.waitForURL(/gracias\.html\?numero=/);
    await p.waitForFunction(() => document.querySelector('main').innerText.includes('Pago aprobado'));
    check('Gracias: Pago aprobado', (await p.locator('main').innerText()).includes(`¡Pago aprobado! Pedido #${numeroDeUrl()}`));
    check('Base: pedido pagado', (await pedido(numeroDeUrl())).estado === 'pagado');
    check('Carrito vacío tras el pago', (await carritoLargo()) === 0);

    seccion('Aprobar dos veces');
    await pagarConTarjeta();
    const eventos = [];
    const escuchar = (req) => { if (req.url().includes('/functions/v1/webhook-pago') && req.method() === 'POST') eventos.push(JSON.parse(req.postData()).eventoId); };
    p.on('request', escuchar);
    await p.getByRole('button', { name: 'Aprobar dos veces' }).click();
    await p.waitForURL(/gracias\.html\?numero=/);
    p.off('request', escuchar);
    await p.waitForFunction(() => document.querySelector('main').innerText.includes('Pago aprobado'));
    check('Se mandó el mismo evento dos veces', eventos.length === 2 && eventos[0] === eventos[1], JSON.stringify(eventos));
    const filas = await rest(`eventos_pago?evento_id=eq.${encodeURIComponent(eventos[0])}&select=id`);
    check('Base: una sola fila en eventos_pago', filas.length === 1, String(filas.length));
    const p2 = await pedido(numeroDeUrl());
    check('Base: pedido pagado sin alerta', p2.estado === 'pagado' && p2.alerta === null, JSON.stringify(p2));

    seccion('Rechazar');
    await pagarConTarjeta();
    await p.getByRole('button', { name: 'Rechazar' }).click();
    await p.waitForURL(/gracias\.html\?numero=/);
    await p.waitForFunction(() => document.querySelector('main').innerText.includes('no se aprobó'));
    check('Gracias: El pago no se aprobó', (await p.locator('main').innerText()).includes('El pago no se aprobó'));
    check('Base: pedido sigue pendiente_pago', (await pedido(numeroDeUrl())).estado === 'pendiente_pago');
    check('Carrito intacto tras el rechazo', (await carritoLargo()) === 1);
    await p.getByRole('link', { name: 'Reintentar' }).click();
    await p.waitForSelector('form[data-checkout]');
    check('Reintentar vuelve al checkout', p.url().includes('checkout.html'));

    seccion('crear-pago responde 409 precio_cambio');
    await cargarCheckout();
    const antes = (await rest('pedidos?select=id')).length;
    precioOriginal = opcion.precio; opcionCambiada = opcion.id;
    await rest(`opciones_cuerpos?id=eq.${opcion.id}`, { method: 'PATCH', body: { precio: precioOriginal + 1000 } });
    const resp409 = p.waitForResponse((r) => r.url().includes('/functions/v1/crear-pago'));
    await p.getByRole('button', { name: 'Pagar' }).click();
    check('crear-pago responde 409', (await resp409).status() === 409);
    await p.waitForSelector('[data-precio-cambio]:not([hidden])');
    check('Checkout: "El precio cambió: ahora es $X"', /El precio cambió: ahora es \$[\d.]+/.test(await p.locator('[data-precio-cambio]').innerText()));
    check('Base: no se creó ningún pedido', (await rest('pedidos?select=id')).length === antes);
    await p.locator('[data-confirmar-precio]').click();
    await p.waitForURL(/dev\/pago-simulado\.html/);
    check('Confirmar el precio nuevo inicia el pago', new URL(p.url()).searchParams.get('monto') !== null);

    seccion('Sin aviso del proveedor (cerrar sin elegir)');
    await pagarConTarjeta();
    await p.getByRole('button', { name: 'Cerrar sin elegir' }).click();
    await p.waitForURL(/gracias\.html\?numero=/);
    await p.waitForFunction(() => document.querySelector('main').innerText.includes('Estamos confirmando tu pago'), null, { timeout: 75000 });
    check('Gracias: a los 60 s "Estamos confirmando tu pago"', (await p.locator('main').innerText()).includes('Estamos confirmando tu pago. Cuando se apruebe, te llega la confirmación por email'));

    check('Sin errores de consola', errs.length === 0, errs.join(' | '));
  } catch (e) {
    check('el recorrido no se cae', false, e.message);
  } finally {
    if (opcionCambiada) {
      await rest(`opciones_cuerpos?id=eq.${opcionCambiada}`, { method: 'PATCH', body: { precio: precioOriginal } })
        .catch((e) => check('restaurar el precio', false, e.message));
    }
  }

  await b.close();
  if (servidor) servidor.kill();
  console.log(`\n${ok} ok, ${fail} fallan`);
  process.exit(fail ? 1 : 0);
})();
