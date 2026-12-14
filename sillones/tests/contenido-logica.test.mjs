import test from 'node:test';
import assert from 'node:assert/strict';
import { validarContenido, moverElemento } from '../js/admin/contenido-logica.mjs';

const ok = () => ({ descuento_transferencia_pct: 10, cuotas_sin_interes: 6, whatsapp: '5491100000000', preguntas: [{ pregunta: 'a?', respuesta: 'b' }] });
test('contenido válido', () => { assert.deepEqual(validarContenido(ok()), []); });
test('descuento: entero de 0 a 100', () => {
  for (const v of [-1, 101, 5.5, null, 'x']) assert.match(validarContenido({ ...ok(), descuento_transferencia_pct: v })[0], /descuento/i, String(v));
  assert.deepEqual(validarContenido({ ...ok(), descuento_transferencia_pct: 0 }), []);
});
test('cuotas: 0 (no mostrar) o entero de 2 a 24', () => {
  for (const v of [1, -1, 25, 2.5, null]) assert.match(validarContenido({ ...ok(), cuotas_sin_interes: v })[0], /cuotas/i, String(v));
  assert.deepEqual(validarContenido({ ...ok(), cuotas_sin_interes: 0 }), []);
  assert.deepEqual(validarContenido({ ...ok(), cuotas_sin_interes: 3 }), []);
});
test('preguntas incompletas son un error', () => {
  assert.match(validarContenido({ ...ok(), preguntas: [{ pregunta: 'a?', respuesta: ' ' }] })[0], /pregunta 1/i);
});
test('whatsapp inválido es un error', () => {
  assert.match(validarContenido({ ...ok(), whatsapp: '123' })[0], /whatsapp/i);
});
test('moverElemento no muta y respeta los bordes', () => {
  const l = ['a', 'b', 'c'];
  assert.deepEqual(moverElemento(l, 1, -1), ['b', 'a', 'c']);
  assert.deepEqual(moverElemento(l, 1, 1), ['a', 'c', 'b']);
  assert.deepEqual(moverElemento(l, 0, -1), ['a', 'b', 'c']);
  assert.deepEqual(moverElemento(l, 2, 1), ['a', 'b', 'c']);
  assert.deepEqual(l, ['a', 'b', 'c']);
});
test('solo valida las claves presentes', () => {
  assert.deepEqual(validarContenido({ retiro_habilitado: true }), []);
});
