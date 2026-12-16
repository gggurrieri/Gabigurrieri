/* Recorrido de pago en un iPhone simulado SIN Supabase: el navegador corre el sitio en modo Supabase,
   pero las llamadas a https://falso.supabase.co se responden desde Node con los MISMOS manejadores
   de las funciones (lib/servidor-pago.mjs) sobre una base en memoria, con el conector simulado.
   Prueba checkout → crear-pago (409, errores, tarjeta, transferencia) → dev/pago-simulado.html →
   webhook-pago → gracias (aprobado, rechazado, transferencia, y "Estamos confirmando" a los 60 s).
   Uso:  node sillones/tests/e2e-pago-local.js   (sale con código 1 si algo falla)              */
const path = require('path');
const net = require('net');
const fs = require('fs');
const { spawn } = require('child_process');
const { chromium, devices } = require('playwright');

const BASE = 'http://localhost:8130/';
const SUPA = 'https://falso.supabase.co';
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

// Catálogo demo (camelCase) → filas de Supabase (snake_case), para el cliente falso del navegador.
function aFilas(cat) {
  const modelos = cat.modelos.map((m) => ({
    id: m.id, slug: m.slug, nombre: m.nombre, tipo: m.tipo, material: m.material, descripcion: m.descripcion,
    plazo_dias: m.plazoDias, destacado: m.destacado, publicado: m.publicado, no_listado: !!m.noListado, a_medida: m.aMedida,
    tiene_orientacion: m.tieneOrientacion, creado_en: m.creadoEn,
    opciones_cuerpos: m.opciones.map((o, i) => ({ id: o.id, orden: i, cuerpos: o.cuerpos, precio: o.precio, precio_anterior: o.precioAnterior,
      ancho: o.ancho, profundidad: o.profundidad, alto: o.alto, alto_asiento: o.altoAsiento, chaise: o.chaise, activo: o.activo })),
    telas: m.telas.map((t, i) => ({ id: t.id, orden: i, nombre: t.nombre, color_hex: t.colorHex, recargo: t.recargo, foto_path: t.fotoPath, activo: t.activo })),
    combinaciones_desactivadas: m.desactivadas.map((d) => ({ opcion_id: d.opcionId, tela_id: d.telaId })),
    fotos: m.fotos.map((f) => ({ id: f.id, path: f.path, orden: f.orden, es_portada: f.esPortada, tela_id: f.telaId })),
  }));
  const zonas_envio = cat.zonas.map((z) => ({ id: z.id, nombre: z.nombre, cp_desde: z.cpDesde, cp_hasta: z.cpHasta, costo: z.costo, plazo_dias: z.plazoDias }));
  const config = Object.entries(cat.config).map(([clave, valor]) => ({ clave, valor }));
  return { modelos, zonas_envio, config };
}

const moduloSupabaseFalso = (tablas) => `
const TABLAS = ${JSON.stringify(tablas)};
export function createClient() {
  return { from(t) {
    const data = TABLAS[t] ?? [];
    const q = { select: () => q, eq: () => q, order: () => q, in: () => q,
      maybeSingle: () => Promise.resolve({ data: data[0] ?? null, error: null }),
      then: (res, rej) => Promise.resolve({ data, error: null }).then(res, rej) };
    return q;
  } };
}`;

(async () => {
  const { manejarCrearPago, manejarWebhook, manejarEstado } = await import('../lib/servidor-pago.mjs');
  const { firmarSimulado } = await import('../lib/pagos.mjs');
  const { crearDbMemoria } = await import('./db-memoria.mjs');
  const catalogo = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'demo', 'catalogo.json'), 'utf8'));
  const config = { ...catalogo.config, cbu_alias: 'dem.sillones.mp' };
  const servidorModelos = structuredClone(catalogo.modelos); // la "base" del servidor; se puede cambiar
  const db = crearDbMemoria({ modelos: servidorModelos, zonas: catalogo.zonas, config });
  const emails = [];
  const deps = {
    db, emails, enviarEmail: async (m) => { emails.push(m); },
    env: { ENTORNO: 'desarrollo', PAGOS_MODO: 'simulado', SIMULADO_SECRETO: 'secreto-de-desarrollo',
      SITIO_URL: 'http://localhost:8130', SUPABASE_URL: SUPA, EMAIL_COMERCIO: 'ventas@dem.test' },
  };
  const MANEJADORES = { 'crear-pago': manejarCrearPago, 'webhook-pago': manejarWebhook, 'estado-pedido': manejarEstado };
  const llamadas = [];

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
  await ctx.route('**/config.js', (r) => r.fulfill({
    contentType: 'application/javascript',
    body: `window.DEM_CONFIG = ${JSON.stringify({ supabaseUrl: SUPA, supabaseAnonKey: 'anon-falsa', entorno: 'desarrollo' })};`,
  }));
  await ctx.route('https://esm.sh/@supabase/supabase-js*', (r) => r.fulfill({
    contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: moduloSupabaseFalso(aFilas(catalogo)),
  }));
  await ctx.route(`${SUPA}/**`, async (r) => {
    const req = r.request();
    const nombre = new URL(req.url()).pathname.replace('/functions/v1/', '');
    const manejar = MANEJADORES[nombre];
    if (!manejar) return r.fulfill({ status: 404, body: '' });
    const metodo = req.method();
    const respuesta = await manejar(new Request(req.url(), {
      method: metodo, headers: req.headers(), body: ['GET', 'HEAD', 'OPTIONS'].includes(metodo) ? undefined : req.postData() ?? '',
    }), deps);
    llamadas.push({ nombre, metodo, status: respuesta.status, cuerpo: metodo === 'POST' ? req.postData() : null });
    return r.fulfill({ status: respuesta.status, headers: Object.fromEntries(respuesta.headers), body: await respuesta.text() });
  });

  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const { error: errorOriginal, warn: warnOriginal } = console; // los avisos del servidor no ensucian la salida
  console.error = () => {}; console.warn = () => {};

  const item = { modeloSlug: 'sofa-roma', opcionId: 'o3', telaId: 'pana', orientacion: null, cantidad: 1 };
  const carritoLargo = () => p.evaluate(() => JSON.parse(localStorage.getItem('dem-carrito-v1') || '[]').length);
  const numeroDeUrl = () => Number(new URL(p.url()).searchParams.get('numero'));
  const pedidoDe = (n) => db.pedidos.find((x) => x.numero === n);
  const texto = () => p.locator('main').innerText();
  const esperarTexto = (t, timeout) => p.waitForFunction((x) => document.querySelector('main').innerText.includes(x), t, timeout ? { timeout } : undefined);

  async function cargarCheckout({ medio = 'tarjeta', it = item } = {}) {
    await p.goto(BASE + 'index.html');
    await p.evaluate((x) => { sessionStorage.removeItem('dem_demo'); localStorage.setItem('dem-carrito-v1', JSON.stringify([x])); }, it);
    await p.goto(BASE + 'checkout.html');
    await p.waitForSelector('form[data-checkout]');
    await p.locator('[name="nombre"]').fill('Ana Pérez');
    await p.locator('[name="email"]').fill('ana@example.com');
    await p.locator('[name="telefono"]').fill('11 5555 6666');
    await p.locator('[name="documento"]').fill('30123456');
    await p.locator('[name="direccion"]').fill('Av. Siempreviva 742');
    await p.locator('[name="cp"]').fill('C1425ABC');
    await p.locator(`[name="medio"][value="${medio}"]`).check({ force: true });
  }
  // Aviso firmado del conector simulado, mandado directo al manejador (como un reenvío del proveedor).
  async function avisoDirecto(evento) {
    const cuerpo = JSON.stringify(evento);
    const req = new Request(`${SUPA}/functions/v1/webhook-pago`, {
      method: 'POST', body: cuerpo,
      headers: { 'content-type': 'application/json', 'x-firma-simulada': await firmarSimulado(deps.env.SIMULADO_SECRETO, cuerpo) },
    });
    return (await manejarWebhook(req, deps)).status;
  }
  async function pagarConTarjeta(opciones) {
    await cargarCheckout(opciones);
    await p.getByRole('button', { name: 'Pagar' }).click();
    await p.waitForURL(/dev\/pago-simulado\.html/);
  }

  try {
    seccion('Tarjeta → Aprobar');
    await pagarConTarjeta();
    const pantalla = new URL(p.url());
    check('Pantalla simulada recibe el total del servidor', pantalla.searchParams.get('monto') === '920000', pantalla.search);
    check('Carrito intacto mientras se paga', (await carritoLargo()) === 1);
    const pedidoCreado = JSON.parse(llamadas.find((l) => l.nombre === 'crear-pago' && l.metodo === 'POST').cuerpo);
    check('Checkout manda totalVisto, cliente, entrega y medio', pedidoCreado.totalVisto === 920000 && pedidoCreado.cliente.email === 'ana@example.com'
      && pedidoCreado.entrega.tipo === 'domicilio' && pedidoCreado.entrega.cp === 'C1425ABC' && pedidoCreado.medio === 'tarjeta', JSON.stringify(pedidoCreado));
    await p.getByRole('button', { name: 'Aprobar', exact: true }).click();
    await p.waitForURL(/gracias\.html\?numero=\d+&token=[0-9a-f]{32}/);
    await esperarTexto('Pago aprobado');
    check('Gracias: "¡Pago aprobado! Pedido #N"', (await texto()).includes(`¡Pago aprobado! Pedido #${numeroDeUrl()}`));
    check('Base: pedido pagado', pedidoDe(numeroDeUrl()).estado === 'pagado');
    check('Carrito vacío tras el pago aprobado', (await carritoLargo()) === 0);
    check('Gracias: dice que DEM lo contacta (no promete avisos automáticos)', (await texto()).includes('Desde DEM te vamos a contactar por WhatsApp o por email'));

    seccion('Mismo pago con el pedido ya en fabricación');
    const pagado = pedidoDe(numeroDeUrl());
    pagado.estado = 'en_fabricacion'; pagado.version++; // el panel lo avanzó
    const emailsAntes = emails.length;
    const st = await avisoDirecto({ eventoId: 'reenvio-1', pagoRef: pagado.pago_ref, resultado: 'aprobado', monto: pagado.total });
    check('Otro aviso del mismo pago: 200, sin alerta de pago duplicado ni emails', st === 200 && pagado.alerta === null
      && pagado.estado === 'en_fabricacion' && emails.length === emailsAntes, `${st} ${pagado.alerta}`);

    seccion('Pagado a mano antes del aviso');
    await pagarConTarjeta();
    const aMano = db.pedidos.at(-1);
    aMano.estado = 'pagado'; aMano.version++; // el admin lo marcó pagado desde el panel
    await p.getByRole('button', { name: 'Aprobar', exact: true }).click();
    await p.waitForURL(/gracias\.html\?numero=/);
    await esperarTexto('Pago aprobado');
    check('Base: registra el pago sin alerta', aMano.alerta === null && aMano.resultado_pago === 'aprobado' && aMano.pago_ref_aprobado === aMano.pago_ref, String(aMano.alerta));
    check('Email de pago aprobado al cliente', aMano.email_pagado_enviado === true
      && emails.some((m) => m.para === 'ana@example.com' && m.asunto.includes(`Pedido #${aMano.numero}`)));

    seccion('Producto publicado y no listado');
    await pagarConTarjeta({ it: { modeloSlug: 'prueba-no-listada', opcionId: 'p1', telaId: 'gris', orientacion: null, cantidad: 1 } });
    check('Se cobra con el enlace directo: monto mínimo + envío', new URL(p.url()).searchParams.get('monto') === '26000', p.url());

    seccion('Aprobar dos veces');
    await pagarConTarjeta();
    const antesWebhooks = llamadas.filter((l) => l.nombre === 'webhook-pago' && l.metodo === 'POST').length;
    await p.getByRole('button', { name: 'Aprobar dos veces' }).click();
    await p.waitForURL(/gracias\.html\?numero=/);
    await esperarTexto('Pago aprobado');
    const avisos = llamadas.filter((l) => l.nombre === 'webhook-pago' && l.metodo === 'POST').slice(antesWebhooks);
    const ids = avisos.map((a) => JSON.parse(a.cuerpo).eventoId);
    check('Se mandó el mismo evento dos veces, ambos 200', ids.length === 2 && ids[0] === ids[1] && avisos.every((a) => a.status === 200), JSON.stringify(avisos.map((a) => a.status)));
    check('Base: un solo evento con ese id y pedido pagado sin alerta',
      db.eventos.has(ids[0]) && pedidoDe(numeroDeUrl()).estado === 'pagado' && pedidoDe(numeroDeUrl()).alerta === null);

    seccion('Rechazar');
    await pagarConTarjeta();
    await p.getByRole('button', { name: 'Rechazar' }).click();
    await p.waitForURL(/gracias\.html\?numero=/);
    await esperarTexto('no se aprobó');
    check('Gracias: "El pago no se aprobó"', (await texto()).includes('El pago no se aprobó'));
    check('Base: pedido sigue pendiente_pago', pedidoDe(numeroDeUrl()).estado === 'pendiente_pago');
    check('Carrito intacto tras el rechazo', (await carritoLargo()) === 1);
    await p.getByRole('link', { name: 'Reintentar' }).click();
    await p.waitForSelector('form[data-checkout]');
    check('Reintentar vuelve al checkout con el carrito', p.url().includes('checkout.html') && (await p.locator('.checkout__items li').count()) === 1);

    seccion('Precio cambiado entre el carrito y el pago (409)');
    await cargarCheckout();
    const cantidadAntes = db.pedidos.length;
    const o3 = servidorModelos.find((m) => m.slug === 'sofa-roma').opciones.find((o) => o.id === 'o3');
    o3.precio += 10000;
    await p.getByRole('button', { name: 'Pagar' }).click();
    await p.waitForSelector('[data-precio-cambio]:not([hidden])');
    check('Checkout: "El precio cambió: ahora es $930.000"', (await p.locator('[data-precio-cambio]').innerText()).includes('El precio cambió: ahora es $930.000'));
    check('Base: no se creó ningún pedido', db.pedidos.length === cantidadAntes);
    check('crear-pago respondió 409', llamadas.filter((l) => l.nombre === 'crear-pago' && l.metodo === 'POST').at(-1).status === 409);
    await p.locator('[data-confirmar-precio]').click();
    await p.waitForURL(/dev\/pago-simulado\.html/);
    check('Confirmar cobra el precio nuevo', new URL(p.url()).searchParams.get('monto') === '930000');
    o3.precio -= 10000;

    seccion('Producto despublicado en el servidor');
    await cargarCheckout();
    const roma = servidorModelos.find((m) => m.slug === 'sofa-roma');
    roma.publicado = false;
    await p.getByRole('button', { name: 'Pagar' }).click();
    await esperarTexto('ya no están disponibles');
    check('Checkout: avisa que no está disponible y no navega', p.url().includes('checkout.html'));
    check('Checkout: el botón Pagar vuelve a estar habilitado', await p.getByRole('button', { name: 'Pagar' }).isEnabled());
    roma.publicado = true;

    seccion('Transferencia');
    await cargarCheckout({ medio: 'transferencia' });
    await p.getByRole('button', { name: 'Pagar' }).click();
    await p.waitForURL(/gracias\.html\?numero=\d+&token=/);
    await p.waitForSelector('[data-transferencia]');
    const tr = await p.locator('[data-transferencia]').innerText();
    check('Gracias: CBU/alias y total', tr.includes('dem.sillones.mp') && tr.includes('$830.500'), tr);
    check('Carrito vacío al crear el pedido por transferencia', (await carritoLargo()) === 0);
    check('Email "pendiente de pago" enviado', emails.some((m) => /pendiente de pago/i.test(m.asunto)));
    check('Gracias: dice que DEM lo contacta cuando llegue la transferencia', (await texto()).includes('desde DEM te contactamos por WhatsApp o por email'));
    check('Aviso al comercio del pedido nuevo por transferencia', emails.some((m) => m.para === 'ventas@dem.test' && /Nuevo pedido por transferencia #\d+/.test(m.asunto)));

    seccion('Sin aviso del proveedor (cerrar sin elegir)');
    await pagarConTarjeta();
    await p.clock.install();
    await p.getByRole('button', { name: 'Cerrar sin elegir' }).click();
    await p.waitForURL(/gracias\.html\?numero=/);
    await esperarTexto('verificando tu pago');
    check('Gracias: mientras espera dice "verificando"', true);
    for (let i = 0; i < 25 && !(await texto()).includes('Estamos confirmando'); i++) {
      await p.clock.runFor(3000);
      await p.waitForTimeout(50);
    }
    check('Gracias: a los 60 s "Estamos confirmando tu pago. Cuando se apruebe, te llega la confirmación por email"', (await texto()).includes('Estamos confirmando tu pago. Cuando se apruebe, te llega la confirmación por email'));
    const consultas = llamadas.filter((l) => l.nombre === 'estado-pedido').length;
    await p.clock.runFor(10000); await p.waitForTimeout(100);
    check('Gracias: dejó de consultar', llamadas.filter((l) => l.nombre === 'estado-pedido').length === consultas, String(consultas));

    check('Sin errores de consola', errs.length === 0, errs.join(' | '));
  } catch (e) {
    check('el recorrido no se cae', false, e.message);
  }

  console.error = errorOriginal; console.warn = warnOriginal;
  await b.close();
  if (servidor) servidor.kill();
  console.log(`\n${ok} ok, ${fail} fallan`);
  process.exit(fail ? 1 : 0);
})();
