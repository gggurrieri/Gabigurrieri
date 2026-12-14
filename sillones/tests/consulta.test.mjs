import test from 'node:test';
import assert from 'node:assert/strict';
import { validarConsulta, bytesDeDataUrl, FOTO_MAX_BYTES } from '../lib/consulta.mjs';

const ok = () => ({ modeloId: 'm1', medidas: { ancho: 220, profundidad: 95 }, nombre: 'Ana', telefono: '11 5555-1234' });

test('consulta mínima válida', () => assert.deepEqual(validarConsulta(ok()), {}));
test('vacía marca los obligatorios', () => {
  assert.deepEqual(Object.keys(validarConsulta({})).sort(), ['ancho', 'nombre', 'profundidad', 'telefono']);
  assert.deepEqual(Object.keys(validarConsulta(undefined)).sort(), ['ancho', 'nombre', 'profundidad', 'telefono']);
});
test('teléfono necesita 8 dígitos', () => {
  assert.ok(validarConsulta({ ...ok(), telefono: '1234567' }).telefono);
  assert.deepEqual(validarConsulta({ ...ok(), telefono: '1234-5678' }), {});
});
test('medidas deben ser números positivos', () => {
  assert.ok(validarConsulta({ ...ok(), medidas: { ancho: 0, profundidad: 95 } }).ancho);
  assert.ok(validarConsulta({ ...ok(), medidas: { ancho: '220', profundidad: 95 } }).ancho);
  assert.ok(validarConsulta({ ...ok(), medidas: { ancho: 220, profundidad: NaN } }).profundidad);
  assert.ok(validarConsulta({ ...ok(), medidas: { ancho: 220, profundidad: 95, alto: -1 } }).alto);
  assert.deepEqual(validarConsulta({ ...ok(), medidas: { ancho: 220, profundidad: 95, alto: 80 } }), {});
});
test('nombre solo con espacios es inválido', () => assert.ok(validarConsulta({ ...ok(), nombre: '   ' }).nombre));
test('email es opcional pero debe ser válido', () => {
  assert.deepEqual(validarConsulta({ ...ok(), email: '' }), {});
  assert.ok(validarConsulta({ ...ok(), email: 'ana@' }).email);
  assert.deepEqual(validarConsulta({ ...ok(), email: 'ana@x.com' }), {});
});
test('foto: formato y tamaño', () => {
  assert.deepEqual(validarConsulta({ ...ok(), foto: 'data:image/png;base64,AAAA' }), {});
  assert.ok(validarConsulta({ ...ok(), foto: 'data:text/html;base64,AAAA' }).foto);
  const grande = 'data:image/jpeg;base64,' + 'A'.repeat(Math.ceil((FOTO_MAX_BYTES + 10) * 4 / 3));
  assert.ok(validarConsulta({ ...ok(), foto: grande }).foto);
  assert.equal(bytesDeDataUrl('data:image/png;base64,QUJD'), 3);
});
