import test from 'node:test';
import assert from 'node:assert/strict';
import { crearConectorSimulado, elegirConector, firmarSimulado } from '../lib/pagos.mjs';

const secreto = 's3creto';
const con = crearConectorSimulado({ secreto, urlPantalla: 'https://x.test/dev/pago-simulado.html' });
const cuerpo = JSON.stringify({ eventoId: 'e1', pagoRef: 'sim_ab', resultado: 'aprobado', monto: 920000 });
const req = (body, firma) => new Request('https://x.test/webhook', { method: 'POST', body, headers: firma ? { 'x-firma-simulada': firma } : {} });

test('firma válida', async () => {
  const r = await con.verificarNotificacion(req(cuerpo, await firmarSimulado(secreto, cuerpo)));
  assert.deepEqual(r, { valida: true, eventoId: 'e1', pagoRef: 'sim_ab', resultado: 'aprobado', monto: 920000 });
});
test('firma alterada, ausente o cuerpo alterado', async () => {
  const f = await firmarSimulado(secreto, cuerpo);
  assert.equal((await con.verificarNotificacion(req(cuerpo, f.replace(/.$/, f.endsWith('0') ? '1' : '0')))).valida, false);
  assert.equal((await con.verificarNotificacion(req(cuerpo))).valida, false);
  assert.equal((await con.verificarNotificacion(req(cuerpo.replace('920000', '1'), f))).valida, false);
  assert.equal((await con.verificarNotificacion(req(cuerpo, await firmarSimulado('otro', cuerpo)))).valida, false);
});
test('cuerpo no JSON con firma válida no es válido', async () => {
  assert.equal((await con.verificarNotificacion(req('xx', await firmarSimulado(secreto, 'xx')))).valida, false);
});
test('cuerpo con campos inválidos y firma válida no es válido', async () => {
  const ok = { eventoId: 'e1', pagoRef: 'sim_ab', resultado: 'aprobado', monto: 100 };
  for (const mal of [{ resultado: 'ok' }, { monto: -1 }, { monto: 1.5 }, { monto: '100' }, { monto: null }, { eventoId: 5 }, { pagoRef: undefined }]) {
    const c = JSON.stringify({ ...ok, ...mal });
    assert.equal((await con.verificarNotificacion(req(c, await firmarSimulado(secreto, c)))).valida, false, c);
  }
});
test('crearPago arma la url y pagoRef sim_', async () => {
  const r = await con.crearPago({ pedidoId: 'p1', numero: 7, total: 920000, descripcion: 'd', urlRetorno: 'https://x.test/gracias.html?n=7', urlNotificacion: 'https://x.test/hook' });
  assert.match(r.pagoRef, /^sim_[0-9a-f]+$/);
  const u = new URL(r.urlPago);
  assert.equal(u.origin + u.pathname, 'https://x.test/dev/pago-simulado.html');
  assert.equal(u.searchParams.get('ref'), r.pagoRef);
  assert.equal(u.searchParams.get('monto'), '920000');
  assert.equal(u.searchParams.get('ret'), 'https://x.test/gracias.html?n=7');
  assert.equal(u.searchParams.get('not'), 'https://x.test/hook');
});
test('elegirConector', () => {
  assert.throws(() => elegirConector({ PAGOS_MODO: 'simulado', ENTORNO: 'produccion', SIMULADO_SECRETO: 'x' }), /modo_simulado_en_produccion/);
  assert.throws(() => elegirConector({ PAGOS_MODO: 'otro' }), /pagos_modo_invalido/);
  // simulado solo con ENTORNO === 'desarrollo': ausente, vacío o mal escrito cuenta como producción.
  for (const ENTORNO of [undefined, '', 'production', 'Desarrollo', 'dev']) {
    assert.throws(() => elegirConector({ PAGOS_MODO: 'simulado', ENTORNO, SIMULADO_SECRETO: 'x' }), /modo_simulado_en_produccion/, String(ENTORNO));
  }
  assert.throws(() => elegirConector({ PAGOS_MODO: 'simulado', ENTORNO: 'desarrollo' }), /simulado_sin_secreto/);
  assert.throws(() => elegirConector({ PAGOS_MODO: 'nave', ENTORNO: 'produccion' }), /nave_no_configurado/);
  const c = elegirConector({ PAGOS_MODO: 'simulado', ENTORNO: 'desarrollo', SIMULADO_SECRETO: 'x', SIMULADO_URL_PANTALLA: 'https://x/p' });
  assert.equal(typeof c.crearPago, 'function');
});
