import test from 'node:test';
import assert from 'node:assert/strict';
import { recalcularPedido, aplicarNotificacion } from '../lib/pedido.mjs';
import { sofaRoma, esquineroRoma, zonasEjemplo as zonas } from './fixtures.mjs';

const base = { modelos: [sofaRoma], zonas, config: { descuento_transferencia_pct: 10, retiro_habilitado: true } };
const item = { modeloSlug: 'sofa-roma', opcionId: 'o3', telaId: 'pana', orientacion: null, cantidad: 1 };
const dom = { tipo: 'domicilio', cp: '1425' };
const retiro = { tipo: 'retiro' };

test('tarjeta con envío CABA', () => {
  const r = recalcularPedido({ ...base, items: [item], entrega: dom, medio: 'tarjeta' });
  assert.deepEqual([r.subtotal, r.envio, r.descuento, r.total], [895000, 25000, 0, 920000]);
  assert.equal(r.items[0].precioUnit, 895000);
  assert.equal(r.items[0].descripcion, 'Sofá Roma · 3 cuerpos · Pana gris');
});
test('transferencia descuenta solo el subtotal', () => {
  const r = recalcularPedido({ ...base, items: [item], entrega: dom, medio: 'transferencia' });
  assert.deepEqual([r.descuento, r.total], [89500, 830500]);
});
test('recalcularPedido ignora precios del cliente', () => {
  const r = recalcularPedido({ ...base, items: [{ ...item, precioUnit: 1, precio: 1 }], entrega: retiro, medio: 'tarjeta' });
  assert.equal(r.total, 895000);
  assert.equal(r.envio, 0);
});
test('cantidad multiplica, tela suma recargo', () => {
  const r = recalcularPedido({ ...base, items: [{ ...item, telaId: 'cuero', cantidad: 2 }], entrega: retiro, medio: 'tarjeta' });
  assert.equal(r.subtotal, 2 * 975000);
});
test('orientación en descripción y obligatoria', () => {
  const it = { modeloSlug: 'esquinero-roma', opcionId: 'e1', telaId: 'pana', orientacion: 'izquierda', cantidad: 1 };
  const b = { ...base, modelos: [esquineroRoma] };
  const r = recalcularPedido({ ...b, items: [it], entrega: retiro, medio: 'tarjeta' });
  assert.equal(r.items[0].descripcion, 'Esquinero Roma · 3 cuerpos · Pana gris · izquierda');
  assert.throws(() => recalcularPedido({ ...b, items: [{ ...it, orientacion: null }], entrega: retiro, medio: 'tarjeta' }), /orientacion_requerida/);
  assert.throws(() => recalcularPedido({ ...b, items: [{ ...it, orientacion: 'centro' }], entrega: retiro, medio: 'tarjeta' }), /orientacion_requerida/);
});
test('errores', () => {
  const t = (over, re) => assert.throws(() => recalcularPedido({ ...base, items: [item], entrega: retiro, medio: 'tarjeta', ...over }), re);
  t({ modelos: [{ ...sofaRoma, publicado: false }] }, /producto_no_disponible/);
  t({ modelos: [] }, /producto_no_disponible/);
  t({ items: [{ ...item, cantidad: 6 }] }, /cantidad_invalida/);
  t({ items: [{ ...item, cantidad: 0 }] }, /cantidad_invalida/);
  t({ items: [{ ...item, cantidad: 1.5 }] }, /cantidad_invalida/);
  t({ items: [{ ...item, telaId: 'nada' }] }, /combinacion_no_disponible/);
  t({ entrega: { tipo: 'domicilio', cp: '5000' } }, /envio_fuera_de_zona/);
  t({ entrega: { tipo: 'domicilio', cp: 'abc' } }, /cp_invalido/);
  t({ config: { ...base.config, retiro_habilitado: false } }, /retiro_no_habilitado/);
  t({ items: [] }, /carrito_vacio/);
});

const T = 920000;
const tabla = [
  ['pendiente_pago', 'aprobado', 920000, false, true, 'pagado', null],
  ['pendiente_pago', 'aprobado', 920000, true, false, 'pendiente_pago', null],
  ['pendiente_pago', 'aprobado', 900000, false, true, 'pendiente_pago', 'monto_distinto'],
  ['cancelado', 'aprobado', 920000, false, true, 'cancelado', 'pago_en_pedido_cancelado'],
  ['pagado', 'rechazado', 920000, false, true, 'pagado', null],
  ['pendiente_pago', 'rechazado', 920000, false, true, 'pendiente_pago', null],
  ['pendiente_pago', 'pendiente', 920000, false, true, 'pendiente_pago', null],
];
for (const [estado, resultado, monto, ya, procesar, esperado, alerta] of tabla) {
  test(`aplicarNotificacion ${estado}/${resultado}/${monto}/ya=${ya}`, () => {
    assert.deepEqual(aplicarNotificacion({ estado, total: T }, { resultado, monto }, ya), { procesar, estado: esperado, alerta });
  });
}
