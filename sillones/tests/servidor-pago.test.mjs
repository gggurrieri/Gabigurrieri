import test from 'node:test';
import assert from 'node:assert/strict';
import { manejarCrearPago, manejarWebhook, manejarEstado } from '../lib/servidor-pago.mjs';
import { firmarSimulado } from '../lib/pagos.mjs';
import { sofaRoma, zonasEjemplo } from './fixtures.mjs';
import { crearDbMemoria } from './db-memoria.mjs';

const SECRETO = 'secreto-test';
const env = {
  ENTORNO: 'desarrollo', PAGOS_MODO: 'simulado', SIMULADO_SECRETO: SECRETO,
  SIMULADO_URL_PANTALLA: 'https://tienda.test/dev/pago-simulado.html',
  SITIO_URL: 'https://tienda.test/', SUPABASE_URL: 'https://proy.supabase.co',
  EMAIL_COMERCIO: 'ventas@dem.test',
};
const config = { descuento_transferencia_pct: 10, retiro_habilitado: true, cbu_alias: 'dem.sillones.mp' };

function crearDeps(extra = {}) {
  const emails = [];
  const db = crearDbMemoria({ modelos: extra.modelos ?? [sofaRoma], zonas: zonasEjemplo, config });
  return { db, env, emails, enviarEmail: async (m) => { emails.push(m); } };
}

const cliente = { nombre: 'Ana Pérez', email: 'ana@example.com', telefono: '11 5555 6666', documento: '30123456' };
const item = { modeloSlug: 'sofa-roma', opcionId: 'o3', telaId: 'pana', orientacion: null, cantidad: 1 };
const cuerpoPago = (extra = {}) => ({
  items: [item], cliente, entrega: { tipo: 'domicilio', cp: 'C1425ABC', direccion: 'Av. Siempreviva 742, CABA' },
  medio: 'tarjeta', totalVisto: 920000, ...extra,
});
const post = (url, cuerpo, headers = {}) => new Request(url, {
  method: 'POST', body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
  headers: { 'content-type': 'application/json', ...headers },
});
const crear = (deps, cuerpo) => manejarCrearPago(post('https://f.test/crear-pago', cuerpo), deps);

async function aviso(evento, secreto = SECRETO) {
  const cuerpo = JSON.stringify(evento);
  return post('https://f.test/webhook-pago', cuerpo, { 'x-firma-simulada': await firmarSimulado(secreto, cuerpo) });
}
const estado = (deps, q) => manejarEstado(new Request(`https://f.test/estado-pedido?${new URLSearchParams(q)}`), deps);

// ───────── crear-pago ─────────
test('crear-pago con tarjeta: crea el pedido con el precio del servidor y devuelve la URL de pago', async () => {
  const deps = crearDeps();
  const r = await crear(deps, cuerpoPago({ items: [{ ...item, precioUnit: 1, precio: 1 }] }));
  assert.equal(r.status, 200);
  const j = await r.json();
  const p = deps.db.pedidos[0];
  assert.equal(j.numero, p.numero);
  assert.match(j.token, /^[0-9a-f]{32}$/);
  assert.equal(p.token_consulta, j.token);
  assert.equal(p.estado, 'pendiente_pago');
  assert.deepEqual([p.subtotal, p.envio, p.descuento, p.total], [895000, 25000, 0, 920000]);
  assert.equal(p.items[0].precioUnit, 895000);
  assert.equal(p.medio, 'tarjeta');
  assert.equal(p.cliente.email, 'ana@example.com');
  assert.deepEqual(p.entrega, { tipo: 'domicilio', cp: 'C1425ABC', direccion: 'Av. Siempreviva 742, CABA' });
  assert.match(p.pago_ref, /^sim_/);
  const u = new URL(j.urlPago);
  assert.equal(u.origin + u.pathname, 'https://tienda.test/dev/pago-simulado.html');
  assert.equal(u.searchParams.get('ref'), p.pago_ref);
  assert.equal(u.searchParams.get('monto'), '920000');
  assert.equal(u.searchParams.get('ret'), `https://tienda.test/gracias.html?numero=${p.numero}&token=${j.token}`);
  assert.equal(u.searchParams.get('not'), 'https://proy.supabase.co/functions/v1/webhook-pago');
  assert.equal(deps.emails.length, 0);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
});

test('crear-pago: sin SIMULADO_URL_PANTALLA usa dev/pago-simulado.html del sitio', async () => {
  const deps = crearDeps();
  deps.env = { ...env, SIMULADO_URL_PANTALLA: undefined };
  const j = await (await crear(deps, cuerpoPago())).json();
  assert.ok(j.urlPago.startsWith('https://tienda.test/dev/pago-simulado.html?ref=sim_'), j.urlPago);
});

test('crear-pago con transferencia: devuelve CBU/alias y total, y manda email pendiente de pago', async () => {
  const deps = crearDeps();
  const r = await crear(deps, cuerpoPago({ medio: 'transferencia', totalVisto: 805500, entrega: { tipo: 'retiro' } }));
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.total, 805500); // 895000 - 89500, retiro sin envío
  assert.equal(j.cbuAlias, 'dem.sillones.mp');
  assert.equal(j.urlPago, undefined);
  const p = deps.db.pedidos[0];
  assert.equal(p.pago_ref, null);
  assert.equal(p.total, 805500);
  assert.deepEqual(p.entrega, { tipo: 'retiro' });
  assert.equal(deps.emails.length, 2);
  assert.equal(deps.emails[0].para, 'ana@example.com');
  assert.match(deps.emails[0].asunto, /pendiente de pago/i);
  assert.match(deps.emails[0].html, /dem\.sillones\.mp/);
  assert.match(deps.emails[0].html, /\$805\.500/);
  // No promete un aviso automático que no existe: dice que DEM lo contacta y cómo.
  assert.doesNotMatch(deps.emails[0].html, /te avisamos/i);
  assert.match(deps.emails[0].html, /DEM te contacta.*WhatsApp o por email/);
  // Aviso al comercio del pedido nuevo por transferencia (como los avisos de pago aprobado).
  assert.equal(deps.emails[1].para, 'ventas@dem.test');
  assert.match(deps.emails[1].asunto, new RegExp(`Nuevo pedido por transferencia #${p.numero}`));
  assert.match(deps.emails[1].html, /\$805\.500/);
  assert.match(deps.emails[1].html, /Ana Pérez/);
  assert.match(deps.emails[1].html, /ana@example\.com/);
  assert.match(deps.emails[1].html, /11 5555 6666/);
});

test('crear-pago con transferencia sin EMAIL_COMERCIO: solo el email al cliente y un aviso en consola', async () => {
  const deps = crearDeps();
  deps.env = { ...env, EMAIL_COMERCIO: undefined };
  const avisos = []; const warn = console.warn; console.warn = (...a) => avisos.push(a.join(' '));
  try {
    assert.equal((await crear(deps, cuerpoPago({ medio: 'transferencia', totalVisto: 805500, entrega: { tipo: 'retiro' } }))).status, 200);
  } finally { console.warn = warn; }
  assert.deepEqual(deps.emails.map((m) => m.para), ['ana@example.com']);
  assert.ok(avisos.some((a) => /EMAIL_COMERCIO/.test(a)));
});


test('crear-pago responde 409 precio_cambio y no crea nada', async () => {
  const deps = crearDeps();
  const r = await crear(deps, cuerpoPago({ totalVisto: 900000 }));
  assert.equal(r.status, 409);
  assert.deepEqual(await r.json(), { error: 'precio_cambio', total: 920000 });
  assert.equal(deps.db.pedidos.length, 0);
});

test('crear-pago: un modelo publicado y no listado se compra (prueba real controlada); uno sin publicar no', async () => {
  const noListado = { ...sofaRoma, noListado: true };
  const deps = crearDeps({ modelos: [noListado] });
  const r = await crear(deps, cuerpoPago());
  assert.equal(r.status, 200);
  assert.equal(deps.db.pedidos[0].total, 920000);
  const deps2 = crearDeps({ modelos: [{ ...noListado, publicado: false }] });
  const r2 = await crear(deps2, cuerpoPago());
  assert.equal(r2.status, 400);
  assert.deepEqual(await r2.json(), { error: 'producto_no_disponible' });
  assert.equal(deps2.db.pedidos.length, 0);
});

test('crear-pago con datos de cliente inválidos: 400 datos_invalidos con campos', async () => {
  const deps = crearDeps();
  const r = await crear(deps, cuerpoPago({ cliente: { ...cliente, email: 'no-es-email', nombre: '' } }));
  assert.equal(r.status, 400);
  const j = await r.json();
  assert.equal(j.error, 'datos_invalidos');
  assert.ok(j.campos.email && j.campos.nombre);
  assert.equal(deps.db.pedidos.length, 0);
});

test('crear-pago a domicilio sin dirección: 400 datos_invalidos', async () => {
  const deps = crearDeps();
  const r = await crear(deps, cuerpoPago({ entrega: { tipo: 'domicilio', cp: '1425', direccion: '  ' } }));
  assert.equal(r.status, 400);
  assert.ok((await r.json()).campos.direccion);
});

test('crear-pago con errores de negocio: 400 con el código', async () => {
  const casos = [
    [{ items: [] }, 'carrito_vacio'],
    [{ items: [{ ...item, modeloSlug: 'no-existe' }] }, 'producto_no_disponible'],
    [{ items: [{ ...item, telaId: 'xx' }] }, 'combinacion_no_disponible'],
    [{ entrega: { tipo: 'domicilio', cp: '5000', direccion: 'Córdoba 1' } }, 'envio_fuera_de_zona'],
    [{ medio: 'efectivo' }, 'medio_invalido'],
    [{ items: [{ ...item, cantidad: 9 }] }, 'cantidad_invalida'],
  ];
  for (const [extra, codigo] of casos) {
    const deps = crearDeps();
    const r = await crear(deps, cuerpoPago(extra));
    assert.equal(r.status, 400, codigo);
    assert.deepEqual(await r.json(), { error: codigo });
    assert.equal(deps.db.pedidos.length, 0);
  }
});

test('crear-pago con cuerpo malformado o enorme: 400, sin crear nada', async () => {
  const deps = crearDeps();
  for (const c of ['no json', '[]', JSON.stringify({ ...cuerpoPago(), relleno: 'x'.repeat(70_000) })]) {
    const r = await crear(deps, c);
    assert.equal(r.status, 400, c.slice(0, 20));
    assert.equal((await r.json()).error, 'datos_invalidos');
  }
  const r = await crear(deps, cuerpoPago({ items: ['x', null] }));
  assert.equal(r.status, 400);
  const r2 = await crear(deps, cuerpoPago({ totalVisto: '920000' }));
  assert.equal(r2.status, 400);
  assert.equal(deps.db.pedidos.length, 0);
});

test('crear-pago: OPTIONS 204 y GET 405', async () => {
  const deps = crearDeps();
  assert.equal((await manejarCrearPago(new Request('https://f.test/x', { method: 'OPTIONS' }), deps)).status, 204);
  assert.equal((await manejarCrearPago(new Request('https://f.test/x'), deps)).status, 405);
});

test('crear-pago: si el conector falla, el pedido queda cancelado y responde 500 sin detalles', async () => {
  const deps = crearDeps();
  deps.conector = { crearPago: async () => { throw new Error('boom secreto'); } };
  const errores = console.error; console.error = () => {};
  try {
    const r = await crear(deps, cuerpoPago());
    assert.equal(r.status, 500);
    assert.deepEqual(await r.json(), { error: 'error_interno' });
  } finally { console.error = errores; }
  assert.equal(deps.db.pedidos[0].estado, 'cancelado');
  assert.equal(deps.db.pedidos[0].alerta, 'pago_no_iniciado');
});

test('crear-pago: un error del email no impide crear el pedido por transferencia', async () => {
  const deps = crearDeps();
  deps.enviarEmail = async () => { throw new Error('email_no_configurado'); };
  const errores = console.error; console.error = () => {};
  try {
    const r = await crear(deps, cuerpoPago({ medio: 'transferencia', totalVisto: 830500 }));
    assert.equal(r.status, 200);
  } finally { console.error = errores; }
});

// ───────── webhook-pago ─────────
async function pedidoConTarjeta(deps) {
  const j = await (await crear(deps, cuerpoPago())).json();
  return { ...j, pedido: deps.db.pedidos.find((p) => p.numero === j.numero) };
}

test('webhook: aprobado pasa a pagado, guarda el evento y manda emails', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  const r = await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
  assert.equal(r.status, 200);
  assert.equal(pedido.estado, 'pagado');
  assert.equal(pedido.resultado_pago, 'aprobado');
  assert.equal(deps.db.eventos.get('e1').pedidoId, pedido.id);
  const para = deps.emails.map((m) => m.para).sort();
  assert.deepEqual(para, ['ana@example.com', 'ventas@dem.test']);
  assert.ok(deps.emails.some((m) => /Pedido #\d+/.test(m.asunto)));
  // El email al cliente no promete avisos de fabricación o envío que no existen.
  const alCliente = deps.emails.find((m) => m.para === 'ana@example.com').html;
  assert.doesNotMatch(alCliente, /te vamos a avisar|fabricaci[oó]n|cuando salga/i);
  assert.match(alCliente, /DEM te vamos a contactar por WhatsApp o por email/);
});

test('webhook: el mismo evento dos veces se aplica una sola vez', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  const ev = { eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 };
  assert.equal((await manejarWebhook(await aviso(ev), deps)).status, 200);
  const version = pedido.version;
  assert.equal((await manejarWebhook(await aviso(ev), deps)).status, 200);
  assert.equal(pedido.estado, 'pagado');
  assert.equal(pedido.alerta, null); // no es pago_duplicado: el evento ya estaba procesado
  assert.equal(pedido.version, version);
  assert.equal(deps.db.eventos.size, 1);
  assert.equal(deps.emails.length, 2); // solo los de la primera vez
});

test('webhook: otro evento del MISMO pago (misma referencia y monto) sobre el pedido pagado es idempotente', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
  const version = pedido.version;
  const r = await manejarWebhook(await aviso({ eventoId: 'e2', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
  assert.equal(r.status, 200);
  assert.equal(pedido.estado, 'pagado');
  assert.equal(pedido.alerta, null);
  assert.equal(pedido.version, version);
  assert.equal(deps.emails.length, 2);
});

test('webhook: un aprobado de OTRA referencia sobre el pedido pagado deja alerta pago_duplicado', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  const refA = pedido.pago_ref;
  await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: refA, resultado: 'aprobado', monto: 920000 }), deps);
  pedido.pago_ref = 'sim_otro_pago'; // un segundo pago registrado para el mismo pedido
  await manejarWebhook(await aviso({ eventoId: 'e2', pagoRef: 'sim_otro_pago', resultado: 'aprobado', monto: 920000 }), deps);
  assert.equal(pedido.estado, 'pagado');
  assert.equal(pedido.alerta, 'pago_duplicado');
  assert.equal(pedido.pago_ref_aprobado, refA);
  assert.equal(deps.emails.length, 2);
});

test('webhook: el mismo pago con otro monto sobre el pedido pagado deja alerta pago_duplicado', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
  await manejarWebhook(await aviso({ eventoId: 'e2', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 5 }), deps);
  assert.equal(pedido.alerta, 'pago_duplicado');
});

// ── I4: el mismo pago no es un "segundo pago" aunque el panel ya haya movido el pedido ──
for (const estado of ['en_fabricacion', 'enviado', 'entregado']) {
  test(`webhook: otro aviso del MISMO pago con el pedido ya en ${estado} es idempotente (sin pago_duplicado)`, async () => {
    const deps = crearDeps();
    const { pedido } = await pedidoConTarjeta(deps);
    await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
    pedido.estado = estado; pedido.version++; // el panel avanzó el pedido
    const version = pedido.version;
    const r = await manejarWebhook(await aviso({ eventoId: 'e2', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
    assert.equal(r.status, 200);
    assert.equal(pedido.estado, estado);
    assert.equal(pedido.alerta, null);
    assert.equal(pedido.version, version);
    assert.equal(deps.emails.length, 2);
  });
}

test('webhook: un pago de OTRA referencia con el pedido en fabricación sigue siendo pago_duplicado', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
  pedido.estado = 'en_fabricacion'; pedido.version++;
  pedido.pago_ref = 'sim_otro_pago';
  await manejarWebhook(await aviso({ eventoId: 'e2', pagoRef: 'sim_otro_pago', resultado: 'aprobado', monto: 920000 }), deps);
  assert.equal(pedido.alerta, 'pago_duplicado');
  assert.equal(pedido.estado, 'en_fabricacion');
});

test('webhook: pedido marcado pagado A MANO y después llega el aviso del pago → registra el pago, manda los emails, sin alerta', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  Object.assign(pedido, { estado: 'pagado', pago_manual_en: '2026-12-14T10:00:00Z', pago_manual_por: 'admin@dem.com' }); pedido.version++;
  const r = await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
  assert.equal(r.status, 200);
  assert.equal(pedido.estado, 'pagado');
  assert.equal(pedido.alerta, null);
  assert.equal(pedido.resultado_pago, 'aprobado');
  assert.equal(pedido.pago_ref_aprobado, pedido.pago_ref);
  assert.equal(pedido.email_pagado_enviado, true);
  assert.deepEqual(deps.emails.map((m) => m.para).sort(), ['ana@example.com', 'ventas@dem.test']);
  // Otro aviso del mismo pago ya no cambia nada ni repite los emails.
  const version = pedido.version;
  await manejarWebhook(await aviso({ eventoId: 'e2', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
  assert.equal(pedido.version, version);
  assert.equal(pedido.alerta, null);
  assert.equal(deps.emails.length, 2);
});

test('webhook: pagado a mano y ya en fabricación cuando llega el aviso → registra el pago sin alerta y sin mover el estado', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  pedido.estado = 'en_fabricacion'; pedido.version++;
  await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
  assert.equal(pedido.estado, 'en_fabricacion');
  assert.equal(pedido.alerta, null);
  assert.equal(pedido.pago_ref_aprobado, pedido.pago_ref);
  assert.equal(deps.emails.length, 2);
});

test('webhook: pagado a mano y el aviso trae OTRO monto → pago_duplicado (hay que revisar el cobro)', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  pedido.estado = 'pagado'; pedido.version++;
  await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 5 }), deps);
  assert.equal(pedido.alerta, 'pago_duplicado');
  assert.equal(pedido.pago_ref_aprobado, null);
  assert.equal(deps.emails.length, 0);
});

// ── I5: un aprobado nunca se pierde si el proceso se corta después de guardar el evento ──
test('webhook: evento guardado pero el pedido sigue pendiente (corte y borrado fallido) → el reintento lo aplica', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  const ev = { eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 };
  // La base falla al actualizar y también al borrar el evento (el mismo corte).
  const actualizar = deps.db.actualizarPagoCondicional, borrar = deps.db.borrarEvento;
  deps.db.actualizarPagoCondicional = async () => { throw new Error('corte'); };
  deps.db.borrarEvento = async () => { throw new Error('corte'); };
  const errores = console.error; console.error = () => {};
  try {
    assert.equal((await manejarWebhook(await aviso(ev), deps)).status, 500);
    assert.equal(deps.db.eventos.has('e1'), true); // quedó guardado
    assert.equal(pedido.estado, 'pendiente_pago');
    // Un reintento que vuelve a fallar responde 500 y NO borra el evento (no lo insertó este intento).
    deps.db.borrarEvento = async () => { throw new Error('no debería borrar'); };
    assert.equal((await manejarWebhook(await aviso(ev), deps)).status, 500);
    assert.equal(deps.db.eventos.has('e1'), true);
  } finally { console.error = errores; }
  deps.db.actualizarPagoCondicional = actualizar; deps.db.borrarEvento = borrar;
  assert.equal((await manejarWebhook(await aviso(ev), deps)).status, 200);
  assert.equal(pedido.estado, 'pagado');
  assert.equal(pedido.alerta, null);
  assert.equal(pedido.pago_ref_aprobado, pedido.pago_ref);
  assert.equal(deps.db.eventos.size, 1);
  assert.deepEqual(deps.emails.map((m) => m.para).sort(), ['ana@example.com', 'ventas@dem.test']);
  // Y sigue siendo idempotente.
  const version = pedido.version;
  await manejarWebhook(await aviso(ev), deps);
  assert.equal(pedido.version, version);
  assert.equal(deps.emails.length, 2);
});

test('webhook: evento guardado sin aplicar (el worker murió) → el reintento del mismo evento lo aplica', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  const ev = { eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 };
  deps.db.eventos.set('e1', { pedidoId: pedido.id, payload: ev }); // insert hecho, nada más
  assert.equal((await manejarWebhook(await aviso(ev), deps)).status, 200);
  assert.equal(pedido.estado, 'pagado');
  assert.equal(deps.emails.length, 2);
});

test('webhook: pagado a mano con el evento guardado pero sin registrar el pago → el reintento lo registra', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  pedido.estado = 'pagado'; pedido.version++;
  const ev = { eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 };
  deps.db.eventos.set('e1', { pedidoId: pedido.id, payload: ev });
  assert.equal((await manejarWebhook(await aviso(ev), deps)).status, 200);
  assert.equal(pedido.pago_ref_aprobado, pedido.pago_ref);
  assert.equal(pedido.alerta, null);
  assert.equal(deps.emails.length, 2);
});

test('webhook: repetir un evento ya aplicado que no paga (rechazo, monto distinto revisado) no toca el pedido', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  const rech = { eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'rechazado', monto: 920000 };
  await manejarWebhook(await aviso(rech), deps);
  let version = pedido.version;
  await manejarWebhook(await aviso(rech), deps);
  assert.equal(pedido.version, version);
  const mal = { eventoId: 'e2', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 1 };
  await manejarWebhook(await aviso(mal), deps);
  assert.equal(pedido.alerta, 'monto_distinto');
  Object.assign(pedido, { alerta_revisada_en: '2026-12-14T10:00:00Z', alerta_revisada_por: 'admin@dem.com' });
  version = pedido.version;
  assert.equal((await manejarWebhook(await aviso(mal), deps)).status, 200);
  assert.equal(pedido.version, version);
  assert.equal(pedido.alerta_revisada_en, '2026-12-14T10:00:00Z');
  assert.equal(pedido.estado, 'pendiente_pago');
});

test('webhook: commit ambiguo (el update se guardó pero falló la respuesta) y reintento → pagado, sin alerta, emails una vez', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  deps.db.fallarTrasActualizar = 1;
  const ev = { eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 };
  const errores = console.error; console.error = () => {};
  try {
    assert.equal((await manejarWebhook(await aviso(ev), deps)).status, 500);
  } finally { console.error = errores; }
  assert.equal(pedido.estado, 'pagado'); // quedó guardado
  assert.equal(deps.db.eventos.has('e1'), false); // y el evento se borró para el reintento
  assert.equal(deps.emails.length, 0);
  assert.equal((await manejarWebhook(await aviso(ev), deps)).status, 200);
  assert.equal(pedido.estado, 'pagado');
  assert.equal(pedido.alerta, null);
  assert.equal(deps.db.eventos.size, 1);
  assert.deepEqual(deps.emails.map((m) => m.para).sort(), ['ana@example.com', 'ventas@dem.test']);
  // Más reintentos (mismo evento u otro del mismo pago) no repiten los emails.
  await manejarWebhook(await aviso(ev), deps);
  await manejarWebhook(await aviso({ ...ev, eventoId: 'e9' }), deps);
  assert.equal(deps.emails.length, 2);
  assert.equal(pedido.alerta, null);
});

test('webhook: si el corte fue tras el update con el evento ya guardado, el reintento (yaProcesado) manda los emails pendientes', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  const ev = { eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 };
  const marcar = deps.db.marcarEmailPagado;
  deps.db.marcarEmailPagado = async () => { throw new Error('corte'); };
  const errores = console.error; console.error = () => {};
  try { await manejarWebhook(await aviso(ev), deps); } finally { console.error = errores; }
  // Simula que el borrado del evento tampoco llegó a hacerse.
  deps.db.eventos.set('e1', { pedidoId: pedido.id, payload: ev });
  deps.db.marcarEmailPagado = marcar;
  assert.equal(deps.emails.length, 0);
  assert.equal((await manejarWebhook(await aviso(ev), deps)).status, 200);
  assert.equal(deps.emails.length, 2);
  assert.equal(pedido.email_pagado_enviado, true);
});

test('webhook: dos avisos en paralelo del mismo pago mandan los emails una sola vez', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  const a = { eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 };
  await Promise.all([manejarWebhook(await aviso(a), deps), manejarWebhook(await aviso({ ...a, eventoId: 'e2' }), deps)]);
  assert.equal(pedido.estado, 'pagado');
  assert.equal(pedido.alerta, null);
  assert.equal(deps.emails.length, 2);
});

test('webhook: rechazado deja pendiente_pago con resultado rechazado; un rechazo tardío no despaga', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'rechazado', monto: 920000 }), deps);
  assert.equal(pedido.estado, 'pendiente_pago');
  assert.equal(pedido.resultado_pago, 'rechazado');
  await manejarWebhook(await aviso({ eventoId: 'e2', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
  assert.equal(pedido.estado, 'pagado');
  await manejarWebhook(await aviso({ eventoId: 'e3', pagoRef: pedido.pago_ref, resultado: 'rechazado', monto: 920000 }), deps);
  assert.equal(pedido.estado, 'pagado');
  assert.equal(pedido.resultado_pago, 'aprobado');
});

test('webhook: monto distinto no paga y deja alerta', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 1 }), deps);
  assert.equal(pedido.estado, 'pendiente_pago');
  assert.equal(pedido.alerta, 'monto_distinto');
  assert.equal(deps.emails.length, 0);
});

test('webhook: si otro aviso cambió el pedido en el medio, relee y vuelve a aplicar', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  // Mientras se procesa el aprobado, el panel canceló el pedido.
  deps.db.alActualizar = async () => { pedido.estado = 'cancelado'; pedido.version++; };
  const r = await manejarWebhook(await aviso({ eventoId: 'e2', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
  assert.equal(r.status, 200);
  assert.equal(pedido.estado, 'cancelado');
  assert.equal(pedido.alerta, 'pago_en_pedido_cancelado'); // se reaplicó sobre el estado nuevo
  assert.equal(deps.emails.length, 0);
});

test('webhook: si la actualización choca dos veces, borra el evento y responde 500 para que reintenten', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  deps.db.fallosDeActualizacion = 2;
  const errores = console.error; console.error = () => {};
  try {
    const ev = { eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 };
    const r = await manejarWebhook(await aviso(ev), deps);
    assert.equal(r.status, 500);
    assert.equal(deps.db.eventos.has('e1'), false);
    assert.equal(pedido.estado, 'pendiente_pago');
    // El reintento del proveedor se procesa bien.
    assert.equal((await manejarWebhook(await aviso(ev), deps)).status, 200);
    assert.equal(pedido.estado, 'pagado');
  } finally { console.error = errores; }
});

test('webhook: firma inválida, ausente o cuerpo roto → 401; demasiado grande → 413; no toca nada', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  const ev = { eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 };
  assert.equal((await manejarWebhook(await aviso(ev, 'otro-secreto'), deps)).status, 401);
  assert.equal((await manejarWebhook(post('https://f.test/w', ev), deps)).status, 401);
  const grande = JSON.stringify({ ...ev, x: 'y'.repeat(70_000) });
  const r413 = await manejarWebhook(post('https://f.test/w', grande, { 'x-firma-simulada': await firmarSimulado(SECRETO, grande) }), deps);
  assert.equal(r413.status, 413);
  assert.deepEqual(await r413.json(), { error: 'aviso_demasiado_grande' });
  assert.equal(pedido.estado, 'pendiente_pago');
  assert.equal(deps.db.eventos.size, 0);
});

test('webhook: pago_ref desconocido → 200 con aviso en consola, sin cambios', async () => {
  const deps = crearDeps();
  const avisos = []; const warn = console.warn; console.warn = (...a) => avisos.push(a);
  try {
    const r = await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: 'sim_nada', resultado: 'aprobado', monto: 1 }), deps);
    assert.equal(r.status, 200);
  } finally { console.warn = warn; }
  assert.equal(avisos.length, 1);
  assert.equal(deps.db.eventos.size, 0);
});

test('webhook: un error del email no cambia la respuesta ni el pago', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  deps.enviarEmail = async () => { throw new Error('email_no_configurado'); };
  const errores = console.error; console.error = () => {};
  try {
    const r = await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
    assert.equal(r.status, 200);
  } finally { console.error = errores; }
  assert.equal(pedido.estado, 'pagado');
});

test('webhook: PAGOS_MODO simulado con ENTORNO produccion no procesa nada', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  deps.env = { ...env, ENTORNO: 'produccion' };
  const errores = console.error; console.error = () => {};
  try {
    const r = await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
    assert.equal(r.status, 500);
  } finally { console.error = errores; }
  assert.equal(pedido.estado, 'pendiente_pago');
});

// ───────── estado-pedido ─────────
test('estado-pedido con número y token correctos', async () => {
  const deps = crearDeps();
  const { numero, token } = await pedidoConTarjeta(deps);
  const r = await estado(deps, { numero, token });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { estado: 'pendiente_pago', total: 920000, medio: 'tarjeta', resultadoPago: null });
});

test('estado-pedido de transferencia incluye el CBU/alias', async () => {
  const deps = crearDeps();
  const { numero, token } = await (await crear(deps, cuerpoPago({ medio: 'transferencia', totalVisto: 830500 }))).json();
  const j = await (await estado(deps, { numero, token })).json();
  assert.deepEqual(j, { estado: 'pendiente_pago', total: 830500, medio: 'transferencia', resultadoPago: null, cbuAlias: 'dem.sillones.mp' });
});

test('estado-pedido con token equivocado, faltante o número inexistente → 404', async () => {
  const deps = crearDeps();
  const { numero, token } = await pedidoConTarjeta(deps);
  const otro = token.replace(/^./, token[0] === 'a' ? 'b' : 'a');
  for (const q of [{ numero, token: otro }, { numero }, { numero: numero + 1, token }, { numero: 'x', token }, { token }, { numero, token: token + '0' }]) {
    const r = await estado(deps, q);
    assert.equal(r.status, 404, JSON.stringify(q));
    assert.deepEqual(await r.json(), { error: 'no_encontrado' });
  }
});

test('estado-pedido?salud=1 solo dice entorno, modo de pagos y si hay email configurado', async () => {
  const deps = crearDeps();
  await pedidoConTarjeta(deps);
  const r = await estado(deps, { salud: '1' });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { entorno: 'desarrollo', pagosModo: 'simulado', email: false });
});

test('estado-pedido: OPTIONS 204 y POST 405', async () => {
  const deps = crearDeps();
  assert.equal((await manejarEstado(new Request('https://f.test/x', { method: 'OPTIONS' }), deps)).status, 204);
  assert.equal((await manejarEstado(new Request('https://f.test/x', { method: 'POST', body: '{}' }), deps)).status, 405);
});

test('webhook: una alerta nueva borra la marca de "revisada" de la anterior; sin alerta nueva la marca se conserva', async () => {
  const deps = crearDeps();
  const { pedido } = await pedidoConTarjeta(deps);
  await manejarWebhook(await aviso({ eventoId: 'e1', pagoRef: pedido.pago_ref, resultado: 'aprobado', monto: 920000 }), deps);
  Object.assign(pedido, { alerta: 'monto_distinto', alerta_revisada_en: '2026-12-14T10:00:00Z', alerta_revisada_por: 'admin@dem.com' });
  await manejarWebhook(await aviso({ eventoId: 'e0', pagoRef: pedido.pago_ref, resultado: 'rechazado', monto: 920000 }), deps);
  assert.equal(pedido.alerta_revisada_en, '2026-12-14T10:00:00Z', 'un aviso sin alerta nueva no toca la revisión');
  pedido.pago_ref = 'sim_otro_pago';
  await manejarWebhook(await aviso({ eventoId: 'e2', pagoRef: 'sim_otro_pago', resultado: 'aprobado', monto: 920000 }), deps);
  assert.equal(pedido.alerta, 'pago_duplicado');
  assert.equal(pedido.alerta_revisada_en, null);
  assert.equal(pedido.alerta_revisada_por, null);
});
