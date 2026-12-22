/* Reglas puras: fechas, espera, pase y resumen.   Uso: node freno/tests/reglas.js */
const assert = require('assert');
const R = require('../assets/reglas.js');
let n = 0; const t = (nombre, f) => { f(); n++; console.log('  ✓ ' + nombre); };

t('la espera crece y tiene tope', () =>
  assert.deepStrictEqual([0, 1, 2, 3, 50].map(R.espera), [20, 40, 60, 60, 60]));
t('sello en hora local, como número', () =>
  assert.strictEqual(R.sello(new Date(2026, 0, 5, 9, 7)), 202601050907));
t('el pase cruza el fin de año', () =>
  assert.strictEqual(R.finDelPase(new Date(2026, 11, 31, 23, 55)), 202701010005));
t('días hasta la vuelta, a cualquier hora', () => {
  assert.strictEqual(R.diasHasta('2026-12-31', new Date(2026, 11, 22, 0, 1)), 9);
  assert.strictEqual(R.diasHasta('2026-12-31', new Date(2026, 11, 22, 23, 59)), 9);
  assert.strictEqual(R.diasHasta('2026-12-22', new Date(2026, 11, 22, 8)), 0);
});
t('la regla vence a las 00:00 de la vuelta', () =>
  assert.deepStrictEqual(JSON.parse(R.regla('2027-01-04', 5)), { pase: 5, vuelta: 202701040000 }));
t('sin vuelta, la regla nunca frena', () =>
  assert.deepStrictEqual(JSON.parse(R.regla(null)), { pase: 0, vuelta: 0 }));
t('la vuelta se recupera desde el sello, y lo inválido se ignora', () => {
  assert.strictEqual(R.vueltaDesdeSello('202701040000'), '2027-01-04');
  for (const x of ['0', '', null, 'hola', '202713990000']) assert.strictEqual(R.vueltaDesdeSello(x), null);
});
t('la URL del atajo lleva regla y app', () => {
  const u = new URL(R.urlAtajo('{"pase":1}', 'slack://'));
  assert.strictEqual(u.protocol, 'shortcuts:');
  assert.strictEqual(u.searchParams.get('name'), 'Freno regla');
  assert.strictEqual(u.searchParams.get('text'), '{"pase":1}');
  assert.strictEqual(u.searchParams.get('x-success'), 'slack://');
  assert.ok(!R.urlAtajo('{}').includes('x-success'));
  assert.ok(!R.urlAtajo('{}').includes('+'), 'Atajos no decodifica + como espacio');
});
t('resumen: lo que quedó sin responder cuenta como no entrar', () =>
  assert.deepStrictEqual(R.resumen([
    { dia: 'a', fin: 'reflejo' }, { dia: 'a', fin: null },
    { dia: 'a', fin: 'urgente', motivo: 'x' }, { dia: 'b', fin: 'urgente', motivo: 'y' }
  ], 'a'), { intentos: 3, evitados: 2, entradas: 1, motivos: ['x'] }));
console.log(`\n${n} bien`);
