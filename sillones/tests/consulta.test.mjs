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

import { consultaAFila } from '../lib/consulta.mjs';

test('foto: charset base64', () => {
  assert.ok(validarConsulta({ ...ok(), foto: 'data:image/png;base64,AA$A' }).foto);
  assert.ok(validarConsulta({ ...ok(), foto: 'data:image/png;base64,AA A' }).foto);
});
test('límites de largo', () => {
  const largo = (n) => 'x'.repeat(n + 1);
  for (const [campo, max] of Object.entries({ nombre: 100, telefono: 30, email: 120, tela: 80, cp: 10, mensaje: 1000 })) {
    const base = { ...ok() };
    if (campo === 'telefono') base.telefono = '1'.repeat(max + 1);
    else if (campo === 'email') base.email = 'a'.repeat(max) + '@x.com';
    else base[campo] = largo(max);
    assert.ok(validarConsulta(base)[campo], campo);
  }
  assert.deepEqual(validarConsulta({ ...ok(), nombre: 'x'.repeat(100), mensaje: 'y'.repeat(1000) }), {});
});
test('medidas entre 1 y 1000', () => {
  assert.ok(validarConsulta({ ...ok(), medidas: { ancho: 0.5, profundidad: 95 } }).ancho);
  assert.ok(validarConsulta({ ...ok(), medidas: { ancho: 1001, profundidad: 95 } }).ancho);
  assert.deepEqual(validarConsulta({ ...ok(), medidas: { ancho: 1, profundidad: 1000 } }), {});
});
test('campos de texto no string son inválidos', () => assert.ok(validarConsulta({ ...ok(), tela: 5 }).tela));
test('consultaAFila copia solo campos conocidos', () => {
  const fila = consultaAFila({ ...ok(), medidas: { ancho: 220, profundidad: 95, alto: 80, x: 1 }, tela: ' Pana ', cp: '', admin: true, foto: 'data:...' }, 'a.jpg');
  assert.deepEqual(fila, {
    modelo_id: 'm1', nombre: 'Ana', telefono: '11 5555-1234', email: null, tela: 'Pana', cp: null, mensaje: '',
    medidas: { ancho: 220, profundidad: 95, alto: 80 }, foto_path: 'a.jpg', estado: 'nueva',
  });
  assert.deepEqual(consultaAFila(ok()).medidas, { ancho: 220, profundidad: 95 });
});
