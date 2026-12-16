import test from 'node:test';
import assert from 'node:assert/strict';
import { numeroWhatsapp, linkWhatsapp, ESTADOS_CONSULTA, ordenarConsultas } from '../js/admin/consultas-logica.mjs';

test('celular argentino con código de área y 15', () => {
  assert.equal(numeroWhatsapp('11 5555-1234'), '5491155551234');
  assert.equal(numeroWhatsapp('011 15 5555-1234'), '5491155551234');
  assert.equal(numeroWhatsapp('(011) 15-5555-1234'), '5491155551234');
  assert.equal(numeroWhatsapp('0341 15 456 7890'), '5493414567890');
});
test('ya con código de país', () => {
  assert.equal(numeroWhatsapp('+54 9 11 5555-1234'), '5491155551234');
  assert.equal(numeroWhatsapp('5491155551234'), '5491155551234');
  assert.equal(numeroWhatsapp('+54 11 5555-1234'), '5491155551234');
  assert.equal(numeroWhatsapp('0054 9 11 5555 1234'), '5491155551234');
  assert.equal(numeroWhatsapp('+54 0 11 15 5555-1234'), '5491155551234');
});
test('10 dígitos sin ceros ni 15 → se agrega 549', () => {
  assert.equal(numeroWhatsapp('1155551234'), '5491155551234');
  assert.equal(numeroWhatsapp('3415551234'), '5493415551234');
});
test('número de otro país con + se respeta', () => {
  assert.equal(numeroWhatsapp('+598 99 123 456'), '59899123456');
});
test('vacío o demasiado corto → null; sin código de área no se adivina', () => {
  assert.equal(numeroWhatsapp('15 5555 1234'), null);
  assert.equal(numeroWhatsapp('5555-1234'), null);
  assert.equal(numeroWhatsapp(''), null);
  assert.equal(numeroWhatsapp(null), null);
  assert.equal(numeroWhatsapp('abc'), null);
  assert.equal(numeroWhatsapp('12345'), null);
});
test('linkWhatsapp arma wa.me con solo dígitos y texto codificado', () => {
  const l = linkWhatsapp('11 5555-1234', 'Hola María, te escribo de DEM');
  assert.equal(l, 'https://wa.me/5491155551234?text=Hola%20Mar%C3%ADa%2C%20te%20escribo%20de%20DEM');
  assert.equal(linkWhatsapp('11 5555-1234'), 'https://wa.me/5491155551234');
  assert.equal(linkWhatsapp('x'), null);
});
test('estados de consulta', () => {
  assert.deepEqual(Object.keys(ESTADOS_CONSULTA), ['nueva', 'cotizada', 'ganada', 'perdida']);
});
test('ordenarConsultas: nuevas primero, luego más recientes', () => {
  const l = ordenarConsultas([
    { id: 1, estado: 'ganada', creadoEn: '2026-12-05T00:00:00Z' },
    { id: 2, estado: 'nueva', creadoEn: '2026-12-01T00:00:00Z' },
    { id: 3, estado: 'nueva', creadoEn: '2026-12-03T00:00:00Z' },
  ]);
  assert.deepEqual(l.map((c) => c.id), [3, 2, 1]);
});
