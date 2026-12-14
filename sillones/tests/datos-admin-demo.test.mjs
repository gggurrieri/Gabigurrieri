import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crearDatosAdminDemo } from '../js/admin/datos-admin-demo.mjs';
import { modeloNuevo } from '../lib/modelos-admin.mjs';

const json = JSON.parse(readFileSync(new URL('../demo/catalogo.json', import.meta.url), 'utf8'));
const memoria = () => { const m = new Map(); return { getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
function completo(extra) {
  const m = { ...modeloNuevo(), ...extra };
  Object.assign(m.opciones[0], { precio: 500000, ancho: 150, profundidad: 90, alto: 85 });
  m.telas[0].nombre = 'Lino';
  return m;
}
const nuevo = () => { const storage = memoria(); return { storage, datos: crearDatosAdminDemo(json, { storage }) }; };

test('sesion siempre hay en demo; ingresar y salir no fallan', async () => {
  const { datos } = nuevo();
  assert.ok(await datos.sesion());
  await datos.ingresar('a@b.c', 'x');
  await datos.salir();
});
test('listarModelos incluye los no publicados', async () => {
  const { datos } = nuevo();
  const lista = await datos.listarModelos();
  assert.equal(lista.length, json.modelos.length);
  assert.ok(lista.some((m) => !m.publicado));
});
test('obtenerModelo devuelve copia; null si no existe', async () => {
  const { datos } = nuevo();
  const m = await datos.obtenerModelo('m-sofa-roma');
  m.nombre = 'cambiado';
  assert.equal((await datos.obtenerModelo('m-sofa-roma')).nombre, 'Sofá Roma');
  assert.equal(await datos.obtenerModelo('nada'), null);
});
test('guardarModelo crea con id y persiste en localStorage dem-admin-v1', async () => {
  const { datos, storage } = nuevo();
  const m = completo({ nombre: 'Sillón Nuevo', slug: 'sillon-nuevo' });
  const g = await datos.guardarModelo(m);
  assert.ok(g.id);
  assert.ok(storage.getItem('dem-admin-v1'));
  const otro = crearDatosAdminDemo(json, { storage });
  assert.equal((await otro.obtenerModelo(g.id)).nombre, 'Sillón Nuevo');
});
test('guardarModelo actualiza y no toca las fotos', async () => {
  const { datos } = nuevo();
  const m = await datos.obtenerModelo('m-sofa-roma');
  const fotos = m.fotos;
  m.nombre = 'Roma Editado'; m.fotos = [];
  const g = await datos.guardarModelo(m);
  assert.equal(g.nombre, 'Roma Editado');
  assert.deepEqual(g.fotos, fotos);
  assert.equal((await datos.listarModelos()).length, json.modelos.length);
});
test('guardarModelo rechaza slug repetido', async () => {
  const { datos } = nuevo();
  const m = completo({ nombre: 'X', slug: 'sofa-roma' });
  await assert.rejects(datos.guardarModelo(m), /slug_repetido/);
});
test('guardarModelo rechaza datos inválidos', async () => {
  const { datos } = nuevo();
  const m = completo({ nombre: 'X', slug: 'x' });
  m.opciones[0].precio = -1;
  await assert.rejects(datos.guardarModelo(m), /datos_invalidos/);
});
test('borrarModelo', async () => {
  const { datos } = nuevo();
  await datos.borrarModelo('m-sofa-roma');
  assert.equal(await datos.obtenerModelo('m-sofa-roma'), null);
});
test('publicar exige condiciones; despublicar siempre', async () => {
  const { datos } = nuevo();
  const g = await datos.guardarModelo(completo({ nombre: 'Y', slug: 'y' }));
  await assert.rejects(datos.publicar(g.id, true), /no_publicable/);
  await datos.publicar('m-sofa-roma', false);
  assert.equal((await datos.obtenerModelo('m-sofa-roma')).publicado, false);
  await datos.publicar('m-sofa-roma', true);
  assert.equal((await datos.obtenerModelo('m-sofa-roma')).publicado, true);
});
