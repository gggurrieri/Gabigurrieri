import test from 'node:test';
import assert from 'node:assert/strict';
import {
  proximoEstado, transicionesPermitidas, puedeCancelar, esTransicionValida, textoAlerta, ETIQUETAS_ESTADO,
  ordenarPedidos, filtrarPedidos, AVISO_DEVOLUCION,
} from '../js/admin/pedidos-logica.mjs';

test('secuencia manual: pendiente_pago → pagado → en_fabricacion → enviado → entregado', () => {
  assert.equal(proximoEstado('pendiente_pago'), 'pagado');
  assert.equal(proximoEstado('pagado'), 'en_fabricacion');
  assert.equal(proximoEstado('en_fabricacion'), 'enviado');
  assert.equal(proximoEstado('enviado'), 'entregado');
});
test('entregado, cancelado y arrepentido son finales', () => {
  for (const e of ['entregado', 'cancelado', 'arrepentido']) {
    assert.equal(proximoEstado(e), null);
    assert.deepEqual(transicionesPermitidas(e), []);
    assert.equal(puedeCancelar(e), false);
  }
});
test('cancelar se puede desde los estados en curso', () => {
  for (const e of ['pendiente_pago', 'pagado', 'en_fabricacion', 'enviado']) assert.equal(puedeCancelar(e), true, e);
});
test('transicionesPermitidas = siguiente + cancelado', () => {
  assert.deepEqual(transicionesPermitidas('pagado'), ['en_fabricacion', 'cancelado']);
  assert.deepEqual(transicionesPermitidas('enviado'), ['entregado', 'cancelado']);
});
test('no se puede saltar pasos ni volver atrás', () => {
  assert.equal(esTransicionValida('pendiente_pago', 'enviado'), false);
  assert.equal(esTransicionValida('pagado', 'pendiente_pago'), false);
  assert.equal(esTransicionValida('cancelado', 'pagado'), false);
  assert.equal(esTransicionValida('pagado', 'arrepentido'), false);
  assert.equal(esTransicionValida('pagado', 'en_fabricacion'), true);
  assert.equal(esTransicionValida('enviado', 'cancelado'), true);
});
test('textoAlerta traduce los códigos a lenguaje simple', () => {
  assert.match(textoAlerta('monto_distinto'), /monto/i);
  assert.match(textoAlerta('pago_en_pedido_cancelado'), /cancelado/i);
  assert.match(textoAlerta('pago_duplicado'), /dos veces|segundo pago/i);
  assert.match(textoAlerta('pago_no_iniciado'), /cobro/i);
  assert.equal(textoAlerta(null), '');
  assert.match(textoAlerta('rara'), /rara/);
  for (const c of ['monto_distinto', 'pago_en_pedido_cancelado', 'pago_duplicado']) assert.doesNotMatch(textoAlerta(c), /_/);
});
test('etiquetas de estado en español para los 7 estados', () => {
  assert.equal(Object.keys(ETIQUETAS_ESTADO).length, 7);
  assert.equal(ETIQUETAS_ESTADO.en_fabricacion, 'En fabricación');
});
const P = (numero, extra = {}) => ({ id: `p${numero}`, numero, estado: 'pagado', alerta: null, creadoEn: `2026-12-0${numero}T10:00:00Z`, cliente: { nombre: 'Ana Gómez', email: 'ana@x.com' }, ...extra });
test('ordenarPedidos: con alerta primero, luego los más nuevos', () => {
  const l = ordenarPedidos([P(1), P(2), P(3, { alerta: 'monto_distinto' }), P(4, { alerta: 'pago_duplicado' })]);
  assert.deepEqual(l.map((p) => p.numero), [4, 3, 2, 1]);
});
test('filtrarPedidos por estado y por número, nombre o email (sin tildes)', () => {
  const l = [P(1), P(2, { estado: 'enviado', cliente: { nombre: 'Martín Pérez', email: 'mp@y.com' } })];
  assert.equal(filtrarPedidos(l, { estado: 'enviado' }).length, 1);
  assert.equal(filtrarPedidos(l, { q: '2' }).length, 1);
  assert.equal(filtrarPedidos(l, { q: '#1' })[0].numero, 1);
  assert.equal(filtrarPedidos(l, { q: 'martin' })[0].numero, 2);
  assert.equal(filtrarPedidos(l, { q: 'MP@Y' })[0].numero, 2);
  assert.equal(filtrarPedidos(l, { q: 'zzz' }).length, 0);
  assert.equal(filtrarPedidos(l, {}).length, 2);
  assert.equal(filtrarPedidos(l, { estado: 'todos', q: '' }).length, 2);
});
test('aviso de devolución para arrepentidos', () => {
  assert.equal(AVISO_DEVOLUCION, 'Devolver el dinero desde el panel de Nave o por transferencia');
});
import { alertaPendiente, textoConfirmarPago, AVISO_TARJETA } from '../js/admin/pedidos-logica.mjs';
test('alertaPendiente: solo cuenta la alerta que nadie revisó; las revisadas no suben en la lista', () => {
  assert.equal(alertaPendiente({ alerta: 'pago_duplicado', alertaRevisadaEn: null }), true);
  assert.equal(alertaPendiente({ alerta: 'pago_duplicado', alertaRevisadaEn: '2026-12-14T10:00:00Z' }), false);
  assert.equal(alertaPendiente({ alerta: null }), false);
  const l = ordenarPedidos([P(1), P(2, { alerta: 'monto_distinto', alertaRevisadaEn: '2026-12-14T10:00:00Z' }), P(3, { alerta: 'pago_duplicado' })]);
  assert.deepEqual(l.map((p) => p.numero), [3, 2, 1]);
});
test('textoConfirmarPago: total siempre; advertencia solo con tarjeta', () => {
  const t = textoConfirmarPago({ numero: 9, medio: 'tarjeta' }, '$920.000');
  assert.match(t, /\$920\.000/); assert.ok(t.includes(AVISO_TARJETA));
  assert.ok(!textoConfirmarPago({ numero: 9, medio: 'transferencia' }, '$1').includes('Nave'));
  assert.equal(AVISO_TARJETA, 'Los pagos con tarjeta se confirman solos cuando Nave avisa; marcalo a mano solo si verificaste el cobro.');
});

// I7: revertir un arrepentimiento cargado por error (vuelve al estado que tenía) y marcarlo atendido.
import { puedeRevertirArrepentimiento, textoConfirmarRevertir } from '../js/admin/pedidos-logica.mjs';
test('puedeRevertirArrepentimiento: solo un arrepentido que guardó un estado anterior en curso', () => {
  for (const previo of ['pendiente_pago', 'pagado', 'en_fabricacion', 'enviado', 'entregado']) {
    assert.equal(puedeRevertirArrepentimiento({ estado: 'arrepentido', estadoAntesArrepentimiento: previo }), true, previo);
  }
  assert.equal(puedeRevertirArrepentimiento({ estado: 'arrepentido', estadoAntesArrepentimiento: null }), false);
  assert.equal(puedeRevertirArrepentimiento({ estado: 'arrepentido', estadoAntesArrepentimiento: 'cancelado' }), false);
  assert.equal(puedeRevertirArrepentimiento({ estado: 'pagado', estadoAntesArrepentimiento: 'pagado' }), false);
});
test('textoConfirmarRevertir: dice a qué estado vuelve y que queda anotado', () => {
  const t = textoConfirmarRevertir({ numero: 9, estadoAntesArrepentimiento: 'entregado', arrepentimiento: { codigo: 'ARR-ABC123' } });
  assert.match(t, /#9/); assert.match(t, /Entregado/); assert.match(t, /ARR-ABC123/); assert.match(t, /queda anotado/);
});
