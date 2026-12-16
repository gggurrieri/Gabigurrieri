import test from 'node:test';
import assert from 'node:assert/strict';
import { validarZonas } from '../js/admin/envios-logica.mjs';

const z = (nombre, cpDesde, cpHasta, extra = {}) => ({ id: nombre, nombre, cpDesde, cpHasta, costo: 1000, plazoDias: 3, ...extra });

test('zonas correctas y vacías no tienen errores', () => {
  assert.deepEqual(validarZonas([z('A', 1000, 1499), z('B', 1500, 1999)]), []);
  assert.deepEqual(validarZonas([]), []);
});
test('cpDesde mayor que cpHasta es un error', () => {
  const e = validarZonas([z('A', 1500, 1000)]);
  assert.equal(e.length, 1);
  assert.match(e[0], /"A".*desde.*hasta/i);
});
test('zonas que se solapan son un error que nombra a las dos', () => {
  const e = validarZonas([z('CABA', 1000, 1499), z('GBA', 1499, 1999)]);
  assert.equal(e.length, 1);
  assert.match(e[0], /CABA/); assert.match(e[0], /GBA/); assert.match(e[0], /se pisan/);
});
test('una zona contenida en otra también se solapa; el orden de carga no importa', () => {
  assert.equal(validarZonas([z('Chica', 1200, 1300), z('Grande', 1000, 1999)]).length, 1);
});
test('bordes pegados (1499 y 1500) no se solapan', () => {
  assert.deepEqual(validarZonas([z('B', 1500, 1999), z('A', 1000, 1499)]), []);
});
test('una zona invertida no genera errores de solapamiento falsos', () => {
  assert.equal(validarZonas([z('A', 1500, 1000), z('B', 1200, 1300)]).length, 1);
});
test('fuera de 1000–9999, vacíos o no enteros', () => {
  assert.match(validarZonas([z('A', 999, 1500)])[0], /1000 y 9999/);
  assert.match(validarZonas([z('A', 1000, 10000)])[0], /1000 y 9999/);
  assert.match(validarZonas([z('A', null, 1500)])[0], /código postal/i);
  assert.match(validarZonas([z('A', 1000.5, 1500)])[0], /código postal/i);
});
test('nombre vacío, costo y plazo inválidos', () => {
  assert.match(validarZonas([z('', 1000, 1100, { nombre: '  ' })])[0], /nombre/i);
  assert.match(validarZonas([z('A', 1000, 1100, { costo: -1 })])[0], /costo/i);
  assert.match(validarZonas([z('A', 1000, 1100, { costo: 10.5 })])[0], /costo/i);
  assert.match(validarZonas([z('A', 1000, 1100, { plazoDias: -2 })])[0], /plazo/i);
  assert.match(validarZonas([z('A', 1000, 1100, { costo: null })])[0], /costo/i);
});
