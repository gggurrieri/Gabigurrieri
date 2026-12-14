import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filtrarModelos, ordenarModelos, leerFiltros, filtrosAQuery, valoresDisponibles, modelosListados } from '../lib/catalogo-filtros.mjs';
import { sofaRoma, esquineroRoma } from './fixtures.mjs';

const ambos = [sofaRoma, esquineroRoma];
const sinDisponibles = { ...sofaRoma, id: 'x', slug: 'x', nombre: 'X', opciones: sofaRoma.opciones.map(o => ({ ...o, activo: false })) };

test('filtrarModelos sin filtros devuelve todo', () => {
  assert.equal(filtrarModelos(ambos, {}).length, 2);
});
test('filtra por tipo', () => {
  const r = filtrarModelos(ambos, { tipo: 'esquinero' });
  assert.deepEqual(r.map(m => m.id), ['m-esquinero-roma']);
});
test('filtra por cuerpos (opción activa)', () => {
  assert.deepEqual(filtrarModelos(ambos, { cuerpos: 2 }).map(m => m.id), ['m-sofa-roma']);
  assert.equal(filtrarModelos(ambos, { cuerpos: 3 }).length, 2);
});
test('cuerpos ignora opciones inactivas', () => {
  const m = { ...sofaRoma, opciones: sofaRoma.opciones.map(o => o.cuerpos === 2 ? { ...o, activo: false } : o) };
  assert.equal(filtrarModelos([m], { cuerpos: 2 }).length, 0);
});
test('filtra por material', () => {
  const lino = { ...sofaRoma, id: 'l', material: 'Lino' };
  assert.deepEqual(filtrarModelos([sofaRoma, lino], { material: 'Lino' }).map(m => m.id), ['l']);
});
test('filtra por precio contra precioDesde', () => {
  assert.deepEqual(filtrarModelos(ambos, { precioMax: 800000 }).map(m => m.id), ['m-sofa-roma']);
  assert.deepEqual(filtrarModelos(ambos, { precioMin: 800000 }).map(m => m.id), ['m-esquinero-roma']);
});
test('modelo sin combinación disponible queda fuera de filtros de precio', () => {
  assert.equal(filtrarModelos([sinDisponibles], { precioMax: 99999999 }).length, 0);
  assert.equal(filtrarModelos([sinDisponibles], { precioMin: 0 }).length, 0);
});
test('ordenarModelos', () => {
  assert.equal(ordenarModelos(ambos, 'precio_desc')[0].id, 'm-esquinero-roma');
  assert.equal(ordenarModelos(ambos, 'precio_asc')[0].id, 'm-sofa-roma');
  assert.equal(ordenarModelos(ambos, 'novedades')[0].id, 'm-esquinero-roma');
  assert.equal(ordenarModelos(ambos, 'destacados')[0].id, 'm-sofa-roma');
  assert.equal(ordenarModelos([esquineroRoma, { ...esquineroRoma, id: 'a', nombre: 'Almohadón', destacado: false }], 'destacados')[0].id, 'a');
});
test('ordenarModelos no muta la entrada', () => {
  const entrada = [esquineroRoma, sofaRoma];
  ordenarModelos(entrada, 'precio_asc');
  assert.equal(entrada[0].id, 'm-esquinero-roma');
});
test('leerFiltros / filtrosAQuery ida y vuelta, omitiendo vacíos', () => {
  const f = leerFiltros('?tipo=sofa&cuerpos=2&material=Pana&precioMin=1000&precioMax=900000&orden=precio_asc');
  assert.deepEqual(f, { tipo: 'sofa', cuerpos: 2, material: 'Pana', precioMin: 1000, precioMax: 900000, orden: 'precio_asc' });
  assert.equal(filtrosAQuery({ tipo: 'sofa', orden: 'precio_asc' }), 'tipo=sofa&orden=precio_asc');
  assert.equal(filtrosAQuery({ tipo: '', cuerpos: null, orden: 'destacados' }), '');
});
test('leerFiltros ignora basura', () => {
  assert.deepEqual(leerFiltros('?cuerpos=abc&orden=zzz&precioMin=-5'), { orden: 'destacados' });
});
test('valoresDisponibles', () => {
  const v = valoresDisponibles(ambos);
  assert.deepEqual(v.tipos, ['esquinero', 'sofa']);
  assert.deepEqual(v.cuerpos, [2, 3]);
  assert.deepEqual(v.materiales, ['Pana']);
});

test('modelosListados: saca los no listados y los que no tienen ninguna combinación con precio', () => {
  const noListado = { ...sofaRoma, slug: 'prueba-no-listada', noListado: true };
  const sinPrecio = { ...esquineroRoma, slug: 'sin-precio', opciones: [] };
  assert.deepEqual(modelosListados([sofaRoma, noListado, esquineroRoma, sinPrecio]).map((m) => m.slug), ['sofa-roma', 'esquinero-roma']);
});
