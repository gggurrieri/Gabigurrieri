import test from 'node:test';
import assert from 'node:assert/strict';
import { crearCarrito, revisarCarrito, resumenCompra } from '../lib/carrito.mjs';
import { sofaRoma } from './fixtures.mjs';

const memoria = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const it3 = { modeloSlug: 'sofa-roma', opcionId: 'o3', telaId: 'pana', orientacion: null, cantidad: 1 };

test('misma combinación suma cantidad', () => {
  const c = crearCarrito(memoria());
  c.agregar(it3); c.agregar(it3);
  assert.equal(c.items().length, 1); assert.equal(c.items()[0].cantidad, 2);
});
test('distinta orientación es otro ítem', () => {
  const c = crearCarrito(memoria());
  c.agregar({ ...it3, orientacion: 'izquierda' }); c.agregar({ ...it3, orientacion: 'derecha' });
  assert.equal(c.items().length, 2);
});
test('la cantidad va de 1 a 5', () => {
  const c = crearCarrito(memoria());
  c.agregar({ ...it3, cantidad: 9 });
  assert.equal(c.items()[0].cantidad, 5);
  c.cambiarCantidad(0, 0); assert.equal(c.items()[0].cantidad, 1);
  c.cambiarCantidad(0, 3); assert.equal(c.items()[0].cantidad, 3);
  c.agregar(it3); c.agregar(it3); c.agregar(it3); assert.equal(c.items()[0].cantidad, 5);
});
test('quitar y vaciar', () => {
  const c = crearCarrito(memoria());
  c.agregar(it3); c.agregar({ ...it3, opcionId: 'o2' });
  c.quitar(0); assert.equal(c.items().length, 1); assert.equal(c.items()[0].opcionId, 'o2');
  c.vaciar(); assert.deepEqual(c.items(), []);
});
test('persiste en la clave dem-carrito-v1 y tolera basura', () => {
  const s = memoria(); crearCarrito(s).agregar(it3);
  assert.equal(JSON.parse(s.getItem('dem-carrito-v1')).length, 1);
  s.setItem('dem-carrito-v1', '{no json');
  assert.deepEqual(crearCarrito(s).items(), []);
});
test('emite carrito:cambio si hay dispatchEvent', () => {
  let n = 0; const antes = globalThis.dispatchEvent;
  globalThis.dispatchEvent = () => { n++; return true; };
  try { const c = crearCarrito(memoria()); c.agregar(it3); c.vaciar(); } finally { globalThis.dispatchEvent = antes; }
  assert.equal(n, 2);
});
test('combinación desactivada queda no disponible', () => {
  const m = { ...sofaRoma, desactivadas: [{ opcionId: 'o3', telaId: 'pana' }] };
  assert.equal(revisarCarrito([it3], [m])[0].disponible, false);
});
test('publicado ausente: no disponible', () => {
  const { publicado, ...sin } = sofaRoma;
  assert.equal(revisarCarrito([it3], [sin])[0].disponible, false);
});
test('modelo despublicado o desconocido: no disponible', () => {
  assert.equal(revisarCarrito([it3], [{ ...sofaRoma, publicado: false }])[0].disponible, false);
  assert.equal(revisarCarrito([it3], [])[0].disponible, false);
});
test('disponible trae el precio', () => {
  const r = revisarCarrito([it3], [sofaRoma])[0];
  assert.equal(r.disponible, true); assert.equal(r.precio, 895000);
});
test('resumenCompra: tarjeta, transferencia con descuento solo sobre subtotal, y no disponibles fuera', () => {
  const rev = [
    { item: { ...it3, cantidad: 2 }, disponible: true, precio: 895000 },
    { item: it3, disponible: false, precio: null },
  ];
  assert.deepEqual(resumenCompra({ revisados: rev, medio: 'tarjeta', envio: 25000, descuentoPct: 10 }),
    { subtotal: 1790000, envio: 25000, descuento: 0, total: 1815000 });
  assert.deepEqual(resumenCompra({ revisados: rev, medio: 'transferencia', envio: 25000, descuentoPct: 10 }),
    { subtotal: 1790000, envio: 25000, descuento: 179000, total: 1636000 });
});

// Almacenamiento manipulado o corrupto
const conGuardado = (valor) => { const s = memoria(); s.setItem('dem-carrito-v1', typeof valor === 'string' ? valor : JSON.stringify(valor)); return s; };
test('storage: JSON que no es array, [null] y ["x"] dan carrito vacío', () => {
  for (const v of [{ a: 1 }, 5, 'texto', null, [null], ['x'], [[1]]]) assert.deepEqual(crearCarrito(conGuardado(v)).items(), [], JSON.stringify(v));
});
test('storage: cantidad 99 → 5; -3 o 0 → 1 (se documenta: se acota, no se descarta); no numérica se descarta', () => {
  const l = crearCarrito(conGuardado([{ ...it3, cantidad: 99 }, { ...it3, opcionId: 'a', cantidad: -3 },
    { ...it3, opcionId: 'b', cantidad: 'x' }, { ...it3, opcionId: 'c', cantidad: null }, { ...it3, opcionId: 'd', cantidad: '3' }])).items();
  assert.deepEqual(l.map((i) => [i.opcionId, i.cantidad]), [['o3', 5], ['a', 1], ['d', 3]]);
});
test('storage: ítems sin textos válidos se descartan y orientacion se sanea', () => {
  const l = crearCarrito(conGuardado([{ ...it3, modeloSlug: 7 }, { ...it3, telaId: '' }, { ...it3, orientacion: 9 }])).items();
  assert.equal(l.length, 1); assert.equal(l[0].orientacion, null);
});
test('agregar con cantidad string suma como número', () => {
  const c = crearCarrito(memoria());
  c.agregar({ ...it3, cantidad: '2' }); c.agregar({ ...it3, cantidad: '1' });
  assert.equal(c.items()[0].cantidad, 3);
  c.cambiarCantidad(0, '4'); assert.equal(c.items()[0].cantidad, 4);
});
test('un total con storage manipulado nunca es negativo ni NaN', () => {
  const l = crearCarrito(conGuardado([{ ...it3, cantidad: -50 }, { ...it3, opcionId: 'o2', cantidad: 'abc' }])).items();
  const r = resumenCompra({ revisados: revisarCarrito(l, [sofaRoma]), medio: 'tarjeta', envio: 0, descuentoPct: 0 });
  assert.equal(r.subtotal, 895000);
});
