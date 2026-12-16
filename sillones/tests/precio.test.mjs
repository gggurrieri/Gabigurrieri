import test from 'node:test';
import assert from 'node:assert/strict';
import { precioCombinacion, precioDesde, precioAnteriorDesde, precioTransferencia, formatoPesos, textoCuotas, porcentajeDescuento } from '../lib/precio.mjs';
import { sofaRoma, esquineroRoma } from './fixtures.mjs';

test('precio de combinación', () => {
  assert.deepEqual(precioCombinacion(sofaRoma, { opcionId: 'o3', telaId: 'pana' }), { precio: 895000, precioAnterior: null });
  assert.equal(precioCombinacion(sofaRoma, { opcionId: 'o3', telaId: 'cuero' }).precio, 975000);
  assert.deepEqual(precioCombinacion(esquineroRoma, { opcionId: 'e1', telaId: 'pana' }), { precio: 1050000, precioAnterior: 1350000 });
});
test('combinación desactivada o inactiva', () => {
  const m = { ...sofaRoma, desactivadas: [{ opcionId: 'o2', telaId: 'cuero' }] };
  assert.throws(() => precioCombinacion(m, { opcionId: 'o2', telaId: 'cuero' }), /combinacion_no_disponible/);
  assert.throws(() => precioCombinacion(sofaRoma, { opcionId: 'zz', telaId: 'pana' }), /combinacion_no_disponible/);
  const inactiva = { ...sofaRoma, telas: sofaRoma.telas.map(t => t.id === 'cuero' ? { ...t, activo: false } : t) };
  assert.throws(() => precioCombinacion(inactiva, { opcionId: 'o2', telaId: 'cuero' }), /combinacion_no_disponible/);
});
test('precio desde', () => {
  assert.equal(precioDesde(sofaRoma), 720000);
  const m = { ...sofaRoma, desactivadas: [{ opcionId: 'o2', telaId: 'pana' }, { opcionId: 'o2', telaId: 'cuero' }] };
  assert.equal(precioDesde(m), 895000);
});
test('transferencia redondea al peso', () => {
  assert.equal(precioTransferencia(895000, 10), 805500);
  assert.equal(precioTransferencia(895001, 10), 805501);
});
test('formato', () => {
  assert.equal(formatoPesos(1050000), '$1.050.000');
  assert.equal(formatoPesos(950), '$950');
  assert.equal(textoCuotas(6), 'Hasta 6 cuotas sin interés');
  assert.equal(textoCuotas(1), '');
  assert.equal(porcentajeDescuento(1050000, 1350000), 22);
});

// Ruling K: el precio anterior es el de la MISMA combinación, así que también suma el recargo de la tela.
const conCuero = {
  ...esquineroRoma,
  telas: [...esquineroRoma.telas, { id: 'cuero', nombre: 'Cuero', colorHex: '#000000', recargo: 80000, fotoPath: null, activo: true }],
};
test('precio anterior incluye el recargo de la tela', () => {
  assert.deepEqual(precioCombinacion(conCuero, { opcionId: 'e1', telaId: 'cuero' }), { precio: 1130000, precioAnterior: 1430000 });
  assert.equal(porcentajeDescuento(1130000, 1430000), 21);
  assert.equal(precioCombinacion(sofaRoma, { opcionId: 'o3', telaId: 'cuero' }).precioAnterior, null);
});
test('precioAnteriorDesde: el anterior de la combinación más barata (con recargo), o null', () => {
  assert.equal(precioAnteriorDesde(esquineroRoma), 1350000);
  assert.equal(precioAnteriorDesde(sofaRoma), null);
  // Si la tela sin recargo está inactiva, el "desde" y su anterior salen de la tela con recargo.
  const soloCuero = { ...conCuero, telas: conCuero.telas.map((t) => (t.id === 'pana' ? { ...t, activo: false } : t)) };
  assert.equal(precioDesde(soloCuero), 1130000);
  assert.equal(precioAnteriorDesde(soloCuero), 1430000);
  assert.equal(precioAnteriorDesde(soloCuero, 1130000), 1430000);
  // Sin combinaciones disponibles: null.
  assert.equal(precioAnteriorDesde({ ...sofaRoma, opciones: [] }), null);
});
