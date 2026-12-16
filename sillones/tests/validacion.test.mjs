import test from 'node:test';
import assert from 'node:assert/strict';
import { validarCliente, cuitValido } from '../lib/validacion.mjs';

const ok = { nombre: 'Ana Pérez', email: 'a@b.com', telefono: '11 5555 6666', documento: '30.123.456', facturaA: false };

test('CUIT', () => {
  assert.equal(cuitValido('20-12345678-6'), true);
  assert.equal(cuitValido('20123456786'), true);
  assert.equal(cuitValido('20-12345678-5'), false);
  assert.equal(cuitValido('2012345'), false);
  assert.equal(cuitValido(''), false);
});
test('datos válidos: sin errores', () => assert.deepEqual(validarCliente(ok), {}));
test('vacío: errores en todos los campos base', () => {
  const e = validarCliente({});
  for (const k of ['nombre', 'email', 'telefono', 'documento']) assert.ok(e[k], k);
});
test('email y teléfono', () => {
  assert.ok(validarCliente({ ...ok, email: 'x@y' }).email);
  assert.ok(validarCliente({ ...ok, telefono: '1234567' }).telefono);
  assert.equal(validarCliente({ ...ok, telefono: '+54 9 11 5555-6666' }).telefono, undefined);
});
test('documento: DNI 7-8 dígitos o CUIT válido', () => {
  assert.equal(validarCliente({ ...ok, documento: '1234567' }).documento, undefined);
  assert.ok(validarCliente({ ...ok, documento: '123456' }).documento);
  assert.ok(validarCliente({ ...ok, documento: '123456789' }).documento);
  assert.equal(validarCliente({ ...ok, documento: '20-12345678-6' }).documento, undefined);
  assert.ok(validarCliente({ ...ok, documento: '20-12345678-5' }).documento);
});
test('factura A exige CUIT y condición', () => {
  const e = validarCliente({ ...ok, facturaA: true });
  assert.ok(e.cuit); assert.ok(e.condicionIva);
  assert.deepEqual(validarCliente({ ...ok, facturaA: true, cuit: '20-12345678-6', condicionIva: 'Responsable Inscripto' }), {});
  assert.ok(validarCliente({ ...ok, facturaA: true, cuit: '20-12345678-5', condicionIva: 'x' }).cuit);
});

test('CUIT: dígito verificador 0 (resto 0) es válido', () => {
  assert.equal(cuitValido('20100000131'), false);
  assert.equal(cuitValido('20100000130'), true);
});
test('CUIT: resultado 10 es inválido con cualquier dígito', () => {
  for (let d = 0; d <= 9; d++) assert.equal(cuitValido('2010000005' + d), false);
});
test('CUIT: rechaza ceros, prefijo no válido; acepta puntos', () => {
  assert.equal(cuitValido('00000000000'), false);
  assert.equal(cuitValido('10-12345678-6'), false);
  assert.equal(cuitValido('20.12345678.6'), true);
  assert.equal(validarCliente({ ...ok, documento: '20.12345678.6' }).documento, undefined);
});
