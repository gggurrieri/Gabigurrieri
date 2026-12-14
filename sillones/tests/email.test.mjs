import test from 'node:test';
import assert from 'node:assert/strict';
import { crearEnviarEmail, emailConfigurado } from '../lib/email.mjs';

const mensaje = { para: 'ana@example.com', asunto: 'Pedido #1', html: '<p>Hola</p>' };
const RESEND = { EMAIL_API_KEY: 're_prueba', EMAIL_REMITENTE: 'DEM <pedidos@dem.example>' };

// fetch falso: guarda las llamadas y responde con el status indicado.
function fetchFalso(status = 200, cuerpo = { id: 'em_1' }) {
  const llamadas = [];
  const f = async (url, opciones) => {
    llamadas.push({ url, opciones, cuerpo: JSON.parse(opciones.body) });
    return new Response(JSON.stringify(cuerpo), { status });
  };
  f.llamadas = llamadas;
  return f;
}

test('fuera de producción y sin proveedor el email solo se registra', async () => {
  const lineas = [];
  const fetch = fetchFalso();
  await crearEnviarEmail({ ENTORNO: 'desarrollo' }, { log: (t) => lineas.push(t), fetch })(mensaje);
  assert.equal(lineas.length, 1);
  assert.match(lineas[0], /ana@example\.com/);
  assert.match(lineas[0], /Pedido #1/);
  assert.equal(fetch.llamadas.length, 0);
});

test('en producción sin proveedor configurado lanza email_no_configurado', async () => {
  const lineas = [];
  await assert.rejects(crearEnviarEmail({ ENTORNO: 'produccion' }, { log: (t) => lineas.push(t), fetch: fetchFalso() })(mensaje), /email_no_configurado/);
  assert.equal(lineas.length, 0);
});

test('emailConfigurado es false sin clave o sin remitente (bloquea la publicación)', () => {
  assert.equal(emailConfigurado({ ENTORNO: 'produccion' }), false);
  assert.equal(emailConfigurado({ ENTORNO: 'desarrollo' }), false);
  assert.equal(emailConfigurado(), false);
  assert.equal(emailConfigurado({ EMAIL_API_KEY: 're_prueba' }), false);
  assert.equal(emailConfigurado({ EMAIL_REMITENTE: 'DEM <pedidos@dem.example>' }), false);
  assert.equal(emailConfigurado({ EMAIL_API_KEY: '  ', EMAIL_REMITENTE: 'DEM <pedidos@dem.example>' }), false);
});

test('emailConfigurado es true con clave y remitente', () => {
  assert.equal(emailConfigurado(RESEND), true);
});

test('con Resend configurado manda el email por su API (también en desarrollo)', async () => {
  for (const ENTORNO of ['produccion', 'desarrollo']) {
    const fetch = fetchFalso();
    const lineas = [];
    await crearEnviarEmail({ ENTORNO, ...RESEND }, { log: (t) => lineas.push(t), fetch })(mensaje);
    assert.equal(fetch.llamadas.length, 1);
    const { url, opciones, cuerpo } = fetch.llamadas[0];
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(opciones.method, 'POST');
    assert.equal(opciones.headers.Authorization, 'Bearer re_prueba');
    assert.equal(opciones.headers['Content-Type'], 'application/json');
    assert.deepEqual(cuerpo, { from: 'DEM <pedidos@dem.example>', to: ['ana@example.com'], subject: 'Pedido #1', html: '<p>Hola</p>' });
    assert.equal(lineas.length, 0);
  }
});

test('con EMAIL_COMERCIO las respuestas del cliente van al comercio (reply_to)', async () => {
  const fetch = fetchFalso();
  await crearEnviarEmail({ ENTORNO: 'produccion', ...RESEND, EMAIL_COMERCIO: 'ventas@dem.example' }, { fetch })(mensaje);
  assert.equal(fetch.llamadas[0].cuerpo.reply_to, 'ventas@dem.example');
});

test('si Resend responde error lanza email_error_<status> sin exponer la clave', async () => {
  const enviar = crearEnviarEmail({ ENTORNO: 'produccion', ...RESEND }, { fetch: fetchFalso(403, { message: 'domain not verified' }) });
  await assert.rejects(enviar(mensaje), (e) => {
    assert.match(e.message, /^email_error_403/);
    assert.match(e.message, /domain not verified/);
    assert.doesNotMatch(e.message, /re_prueba/);
    return true;
  });
});

test('si fetch falla (red, timeout) el error se propaga para que quien llama lo registre', async () => {
  const enviar = crearEnviarEmail({ ENTORNO: 'produccion', ...RESEND }, { fetch: async () => { throw new Error('timeout'); } });
  await assert.rejects(enviar(mensaje), /timeout/);
});
