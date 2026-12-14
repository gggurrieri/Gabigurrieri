import test from 'node:test';
import assert from 'node:assert/strict';
import { moverFoto, reordenarA, marcarPortada, quitarFoto, normalizarFotos, ladoMaximo } from '../js/admin/fotos-logica.mjs';

const f = (id, orden, esPortada = false, telaId = null) => ({ id, path: `${id}.webp`, orden, esPortada, telaId });
const ids = (l) => l.map((x) => x.id).join('');

test('moverFoto sube y baja, renumera y no sale de los bordes', () => {
  const l = [f('a', 0, true), f('b', 1), f('c', 2)];
  const r = moverFoto(l, 'b', -1);
  assert.equal(ids(r), 'bac');
  assert.deepEqual(r.map((x) => x.orden), [0, 1, 2]);
  assert.equal(ids(moverFoto(l, 'a', -1)), 'abc');
  assert.equal(ids(moverFoto(l, 'c', 1)), 'abc');
  assert.equal(ids(l), 'abc', 'no muta la entrada');
});
test('reordenarA pone la foto origen en el lugar de la destino', () => {
  const l = [f('a', 0, true), f('b', 1), f('c', 2)];
  assert.equal(ids(reordenarA(l, 'a', 'c')), 'bca');
  assert.equal(ids(reordenarA(l, 'c', 'a')), 'cab');
  assert.equal(ids(reordenarA(l, 'a', 'a')), 'abc');
});
test('marcarPortada deja una sola portada', () => {
  const l = [f('a', 0, true), f('b', 1), f('c', 2, true)];
  const r = marcarPortada(l, 'b');
  assert.deepEqual(r.map((x) => x.esPortada), [false, true, false]);
});
test('quitarFoto promueve la primera si se borra la portada', () => {
  const l = [f('a', 0), f('b', 1, true), f('c', 2)];
  const r = quitarFoto(l, 'b');
  assert.equal(ids(r), 'ac');
  assert.deepEqual(r.map((x) => x.esPortada), [true, false]);
  assert.deepEqual(r.map((x) => x.orden), [0, 1]);
  assert.deepEqual(quitarFoto([f('a', 0, true)], 'a'), []);
});
test('normalizarFotos ordena, deja exactamente una portada y renumera', () => {
  const r = normalizarFotos([f('b', 5, true), f('a', 2, true), f('c', 9)]);
  assert.equal(ids(r), 'abc');
  assert.deepEqual(r.map((x) => x.esPortada), [true, false, false]);
  assert.deepEqual(r.map((x) => x.orden), [0, 1, 2]);
  assert.equal(normalizarFotos([f('a', 0), f('b', 1)])[0].esPortada, true);
  assert.deepEqual(normalizarFotos([]), []);
});
test('ladoMaximo nunca agranda', () => {
  assert.deepEqual(ladoMaximo(4000, 3000, 2000), { ancho: 2000, alto: 1500 });
  assert.deepEqual(ladoMaximo(1000, 3000, 2000), { ancho: 667, alto: 2000 });
  assert.deepEqual(ladoMaximo(800, 600, 2000), { ancho: 800, alto: 600 });
});
