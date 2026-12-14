import test from 'node:test';
import assert from 'node:assert/strict';
import { entraEnEspacio, sugerirOpcion, dibujoMedidas } from '../lib/medidas.mjs';
import { sofaRoma, esquineroRoma } from './fixtures.mjs';

const o3 = sofaRoma.opciones.find(o => o.id === 'o3');
const e1 = esquineroRoma.opciones[0];

test('entra justo con margen', () => assert.deepEqual(entraEnEspacio(o3, { ancho: 205, profundidad: 95, puerta: 90 }), { entra: true, motivo: null }));
test('no entra por ancho', () => assert.equal(entraEnEspacio(o3, { ancho: 204, profundidad: 95 }).motivo, 'ancho'));
test('no pasa por la puerta', () => assert.equal(entraEnEspacio(o3, { ancho: 300, profundidad: 300, puerta: 80 }).motivo, 'puerta'));
test('sin puerta no se chequea puerta', () => assert.equal(entraEnEspacio(o3, { ancho: 300, profundidad: 300 }).entra, true));
test('esquinero usa el chaise como profundidad', () => {
  assert.equal(entraEnEspacio(e1, { ancho: 255, profundidad: 165 }).entra, true);
  assert.equal(entraEnEspacio(e1, { ancho: 255, profundidad: 160 }).motivo, 'profundidad');
});
test('sugiere la opción más grande que entra', () => {
  assert.equal(sugerirOpcion(sofaRoma, { ancho: 180, profundidad: 100 }), 'o2');
  assert.equal(sugerirOpcion(sofaRoma, { ancho: 150, profundidad: 100 }), null);
});
test('sugerirOpcion ignora opciones inactivas', () => {
  const m = { ...sofaRoma, opciones: sofaRoma.opciones.map(o => o.id === 'o2' ? { ...o, activo: false } : o) };
  assert.equal(sugerirOpcion(m, { ancho: 180, profundidad: 100 }), null);
});
test('dibujo', () => {
  assert.match(dibujoMedidas(o3, null), /200 cm/);
  assert.match(dibujoMedidas(e1, 'izquierda'), /data-chaise="izquierda"/);
});
test('dibujo sin orientación usa derecha por defecto y sin chaise no lleva atributo', () => {
  assert.match(dibujoMedidas(e1, null), /data-chaise="derecha"/);
  assert.doesNotMatch(dibujoMedidas(o3, null), /data-chaise/);
});
