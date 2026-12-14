import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarCP, cotizarEnvio } from '../lib/envio.mjs';
import { zonasEjemplo } from './fixtures.mjs';

const zonas = zonasEjemplo;

test('cotiza por zona con CP de 4 dígitos', () => {
  assert.equal(cotizarEnvio('1425', zonas).zona.costo, 25000);
  assert.equal(cotizarEnvio('1425', zonas).zona.nombre, 'CABA');
});
test('cotiza por zona con CPA', () => {
  assert.equal(cotizarEnvio('C1425ABC', zonas).zona.nombre, 'CABA');
  assert.equal(cotizarEnvio('c1425abc', zonas).zona.nombre, 'CABA');
});
test('fuera de zona', () => {
  assert.deepEqual(cotizarEnvio('5000', zonas), { tipo: 'fuera_de_zona', cp: 5000 });
  assert.deepEqual(cotizarEnvio('C5000ABC', zonas), { tipo: 'fuera_de_zona', cp: 5000 });
});
test('inválido', () => {
  for (const t of ['', 'abc', '123', '12345']) assert.deepEqual(cotizarEnvio(t, zonas), { tipo: 'cp_invalido' });
});
test('CP en el borde de una zona pertenece a la zona', () => {
  assert.equal(cotizarEnvio('1000', zonas).zona.nombre, 'CABA');
  assert.equal(cotizarEnvio('1499', zonas).zona.nombre, 'CABA');
  assert.equal(cotizarEnvio('1600', zonas).zona.nombre, 'GBA');
  assert.equal(cotizarEnvio('1999', zonas).zona.nombre, 'GBA');
  assert.deepEqual(cotizarEnvio('1500', zonas), { tipo: 'fuera_de_zona', cp: 1500 });
});
test('normalizarCP acepta espacios alrededor', () => {
  assert.equal(normalizarCP(' 1425 '), 1425);
  assert.equal(normalizarCP(' c1425abc '), 1425);
});
test('normalizarCP rechaza formatos que no son CP ni CPA', () => {
  for (const t of ['', 'abc', '123', '12345', '1425ABC', 'C1425AB', 'C14255BC', 'C1425AB1']) {
    assert.equal(normalizarCP(t), null, `debería rechazar "${t}"`);
  }
});
test('normalizarCP devuelve el número de 4 dígitos', () => {
  assert.equal(normalizarCP('1425'), 1425);
  assert.equal(normalizarCP('C1425ABC'), 1425);
});
