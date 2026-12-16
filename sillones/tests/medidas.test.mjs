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

const rects = svg => [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)]
  .map(m => ({ x: +m[1], y: +m[2], w: +m[3], h: +m[4] }));
const viewBoxH = svg => +svg.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)[1];

test('geometría del chaise: el L ocupa exactamente la profundidad del chaise', () => {
  // escala 0.5 px/cm, margen 30 px: la altura total es chaise*0.5 + 2*30
  const svg = dibujoMedidas(e1, 'derecha');
  assert.equal(viewBoxH(svg), 160 * 0.5 + 60);
  const [body, chaise] = rects(svg);
  assert.deepEqual(body, { x: 30, y: 30, w: 80, h: 45 });        // (250-90)*0.5 x 90*0.5
  assert.deepEqual(chaise, { x: 110, y: 30, w: 45, h: 80 });     // 90*0.5 x 160*0.5, flush arriba
});
test('geometría del chaise izquierda', () => {
  const [body, chaise] = rects(dibujoMedidas(e1, 'izquierda'));
  assert.deepEqual(body, { x: 75, y: 30, w: 80, h: 45 });
  assert.deepEqual(chaise, { x: 30, y: 30, w: 45, h: 80 });
});
test('la profundidad va en vertical dentro del margen (no se corta "90 cm")', () => {
  for (const svg of [dibujoMedidas(e1, 'derecha'), dibujoMedidas(e1, 'izquierda'), dibujoMedidas(o3, null)]) {
    const m = svg.match(/<text x="([\d.]+)" y="([\d.]+)"[^>]*transform="rotate\(-90 ([\d.]+) ([\d.]+)\)"[^>]*>(\d+) cm<\/text>/);
    assert.ok(m, 'texto de profundidad rotado');
    // Girado, el texto ocupa ~12 px de ancho: su borde izquierdo queda dentro del dibujo.
    assert.ok(+m[1] - 12 >= 0 && +m[1] <= 30, `x=${m[1]}`);
  }
});
