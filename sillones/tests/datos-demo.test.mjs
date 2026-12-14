import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { crearDatosDemo } from '../js/datos-demo.mjs';
import { precioDesde } from '../lib/precio.mjs';

const json = JSON.parse(readFileSync(new URL('../demo/catalogo.json', import.meta.url), 'utf8'));
const datos = crearDatosDemo(json);

test('listarModelos devuelve solo publicados', async () => {
  const modelos = await datos.listarModelos();
  assert.ok(modelos.length >= 4);
  assert.ok(modelos.every(m => m.publicado));
  assert.ok(json.modelos.some(m => !m.publicado), 'el catálogo demo tiene un modelo oculto');
  assert.ok(!modelos.some(m => m.slug === 'modelo-oculto'));
});
test('obtenerModelo trae opciones y telas', async () => {
  const m = await datos.obtenerModelo('sofa-roma');
  assert.equal(m.opciones.length, 2);
  assert.equal(m.telas.length, 2);
});
test('obtenerModelo inexistente u oculto es null', async () => {
  assert.equal(await datos.obtenerModelo('no-existe'), null);
  assert.equal(await datos.obtenerModelo('modelo-oculto'), null);
});
test('cada modelo publicado pasa precioDesde', async () => {
  for (const m of await datos.listarModelos()) {
    assert.ok(Number.isInteger(precioDesde(m)), m.slug);
  }
});
test('config y zonas', async () => {
  const c = await datos.obtenerConfig();
  assert.equal(c.descuento_transferencia_pct, 10);
  assert.equal(c.cuotas_sin_interes, 6);
  assert.ok(Array.isArray(c.preguntas) && c.preguntas.length >= 4);
  const zonas = await datos.listarZonas();
  assert.ok(zonas.length >= 3);
  const orden = [...zonas].sort((a, b) => a.cpDesde - b.cpDesde);
  for (let i = 1; i < orden.length; i++) assert.ok(orden[i].cpDesde > orden[i - 1].cpHasta, 'zonas sin solapar');
});
test('devuelve copias: mutar no afecta al catálogo', async () => {
  const m = await datos.obtenerModelo('sofa-roma');
  m.nombre = 'X';
  assert.equal((await datos.obtenerModelo('sofa-roma')).nombre, 'Sofá Roma');
});
test('urlFoto y fotos existen', async () => {
  assert.ok(datos.urlFoto('sofa-roma-pana.svg').endsWith('/demo/fotos/sofa-roma-pana.svg'));
  for (const m of json.modelos) for (const f of m.fotos) {
    assert.ok(existsSync(new URL('../demo/fotos/' + f.path, import.meta.url)), f.path);
  }
});

test('enviarConsulta guarda en dem-consultas del storage', async () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  const d = crearDatosDemo(json, { storage });
  const c = { modeloId: 'm1', medidas: { ancho: 220, profundidad: 95 }, nombre: 'Ana', telefono: '1155551234' };
  assert.deepEqual(await d.enviarConsulta(c), { ok: true });
  await d.enviarConsulta({ ...c, nombre: 'Beto' });
  const lista = JSON.parse(mem.get('dem-consultas'));
  assert.equal(lista.length, 2);
  assert.equal(lista[0].medidas.ancho, 220);
  assert.equal(lista[0].estado, 'nueva');
  assert.ok(lista[0].creadoEn);
});
test('enviarConsulta rechaza consultas inválidas', async () => {
  const d = crearDatosDemo(json, { storage: { getItem: () => null, setItem() {} } });
  await assert.rejects(d.enviarConsulta({ nombre: '' }), /inválida/);
});

test('el catálogo demo muestra lo que se editó en el panel (dem-admin-v1), incluida la portada', async () => {
  const m = new Map();
  const storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
  const editado = structuredClone(json.modelos.find((x) => x.slug === 'sofa-roma'));
  editado.fotos = [{ id: 'n1', path: 'data:image/webp;base64,AAAA', orden: 0, esPortada: true, telaId: null }];
  m.set('dem-admin-v1', JSON.stringify({ modelos: [editado] }));   // el panel es la única fuente
  const d = crearDatosDemo(json, { storage });
  const r = await d.obtenerModelo('sofa-roma');
  assert.equal(r.fotos[0].path, 'data:image/webp;base64,AAAA');
  assert.equal(d.urlFoto('data:image/webp;base64,AAAA'), 'data:image/webp;base64,AAAA');
  assert.match(d.urlFoto('x.svg'), /demo\/fotos\/x\.svg$/);
});

test('lo borrado en el panel no vuelve al catálogo, ni siquiera si se borra todo', async () => {
  const m = new Map();
  const storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
  const todos = structuredClone(json.modelos);
  m.set('dem-admin-v1', JSON.stringify({ modelos: todos.filter((x) => x.slug !== 'sofa-roma') }));
  const d = crearDatosDemo(json, { storage });
  assert.equal(await d.obtenerModelo('sofa-roma'), null);
  assert.ok((await d.listarModelos()).length >= 3);
  m.set('dem-admin-v1', JSON.stringify({ modelos: [] }));
  assert.deepEqual(await d.listarModelos(), []);
  m.delete('dem-admin-v1');
  assert.ok((await d.listarModelos()).length >= 4, 'sin estado del panel se ve el JSON');
});

test('el catálogo demo público lee config, zonas y contenido que editó el panel (dem-admin-v1)', async () => {
  const m = new Map();
  const storage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
  const d = crearDatosDemo(json, { storage });
  assert.equal((await d.obtenerConfig()).cuotas_sin_interes, 6);
  m.set('dem-admin-v1', JSON.stringify({
    modelos: json.modelos,
    config: { ...json.config, cuotas_sin_interes: 3, contenido_inicio: { titulo: 'Nuevo título', bajada: 'x' } },
    zonas: [{ id: 'z9', nombre: 'Solo una', cpDesde: 1000, cpHasta: 1100, costo: 1, plazoDias: 1 }],
  }));
  const c = await d.obtenerConfig();
  assert.equal(c.cuotas_sin_interes, 3);
  assert.equal(c.contenido_inicio.titulo, 'Nuevo título');
  assert.equal(c.whatsapp, json.config.whatsapp);
  assert.deepEqual((await d.listarZonas()).map((z) => z.id), ['z9']);
  m.set('dem-admin-v1', JSON.stringify({ modelos: json.modelos }));      // sin config ni zonas: vale el JSON
  assert.equal((await d.obtenerConfig()).cuotas_sin_interes, 6);
  assert.equal((await d.listarZonas()).length, json.zonas.length);
});
