import test from 'node:test';
import assert from 'node:assert/strict';
import { crearEnviarEmail, emailConfigurado } from '../lib/email.mjs';

const mensaje = { para: 'ana@example.com', asunto: 'Pedido #1', html: '<p>Hola</p>' };

test('fuera de producción el email solo se registra', async () => {
  const lineas = [];
  await crearEnviarEmail({ ENTORNO: 'desarrollo' }, { log: (t) => lineas.push(t) })(mensaje);
  assert.equal(lineas.length, 1);
  assert.match(lineas[0], /ana@example\.com/);
  assert.match(lineas[0], /Pedido #1/);
});

test('en producción sin proveedor configurado lanza email_no_configurado', async () => {
  const lineas = [];
  await assert.rejects(crearEnviarEmail({ ENTORNO: 'produccion' }, { log: (t) => lineas.push(t) })(mensaje), /email_no_configurado/);
  assert.equal(lineas.length, 0);
});

test('emailConfigurado es false mientras no haya proveedor (bloquea la publicación)', () => {
  assert.equal(emailConfigurado({ ENTORNO: 'produccion' }), false);
  assert.equal(emailConfigurado({ ENTORNO: 'desarrollo' }), false);
  assert.equal(emailConfigurado(), false);
});
