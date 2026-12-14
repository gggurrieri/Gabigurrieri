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

// ───────── fotos ─────────
const blobWebp = (txt = 'x') => new Blob([txt], { type: 'image/webp' });
test('fotos demo: la primera subida es portada, se listan, reordenan y borran', async () => {
  const { storage, datos } = nuevo();
  const m = await datos.guardarModelo(completo({ slug: 'con-fotos', nombre: 'Con fotos' }));
  assert.deepEqual(await datos.listarFotos(m.id), []);
  const a = await datos.subirFoto(m.id, blobWebp('a'), {});
  const b = await datos.subirFoto(m.id, blobWebp('b'), { telaId: null });
  assert.equal(a.esPortada, true);
  assert.equal(b.esPortada, false);
  assert.match(a.path, /^data:image\/webp;base64,/);
  assert.equal(datos.urlFoto(a.path), a.path);
  await datos.actualizarFotos(m.id, [
    { id: b.id, orden: 0, esPortada: true, telaId: null },
    { id: a.id, orden: 1, esPortada: false, telaId: null },
  ]);
  const l = await datos.listarFotos(m.id);
  assert.deepEqual(l.map((x) => x.id), [b.id, a.id]);
  assert.deepEqual(l.map((x) => x.esPortada), [true, false]);
  assert.equal((await datos.obtenerModelo(m.id)).fotos.length, 2, 'obtenerModelo ve las fotos');
  assert.ok(storage.getItem('dem-admin-v1').includes(b.id));
  await datos.borrarFoto(b.id);
  assert.deepEqual((await datos.listarFotos(m.id)).map((x) => x.id), [a.id]);
});
test('fotos demo: guardar el modelo no pierde las fotos y un modelo sin foto da error', async () => {
  const { datos } = nuevo();
  const m = await datos.guardarModelo(completo({ slug: 'otro', nombre: 'Otro' }));
  await datos.subirFoto(m.id, blobWebp(), {});
  await datos.guardarModelo({ ...(await datos.obtenerModelo(m.id)), nombre: 'Otro 2' });
  assert.equal((await datos.listarFotos(m.id)).length, 1);
  await assert.rejects(() => datos.subirFoto('no-existe', blobWebp(), {}), /no_encontrado/);
});
test('fotos demo: sin lugar en localStorage da sin_espacio', async () => {
  const storage = memoria();
  const datos = crearDatosAdminDemo(json, { storage });
  const m = await datos.guardarModelo(completo({ slug: 'lleno', nombre: 'Lleno' }));
  const setItem = storage.setItem;
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  await assert.rejects(() => datos.subirFoto(m.id, blobWebp(), {}), /sin_espacio/);
  storage.setItem = setItem;
});

// ───────── Pedidos, consultas, envíos y contenido (Task 15) ─────────
const extra = JSON.parse(readFileSync(new URL('../demo/pedidos.json', import.meta.url), 'utf8'));
const nuevo2 = () => { const storage = memoria(); return { storage, datos: crearDatosAdminDemo({ ...json, ...extra }, { storage }) }; };

test('pedidos: se siembran 5 de ejemplo (pendiente, pagado, con alerta, arrepentido con código) y no se escribe nada al leer', async () => {
  const { datos, storage } = nuevo2();
  const l = (await datos.listarPedidos()).pedidos;
  assert.equal(l.length, 5);
  assert.ok(l.some((p) => p.estado === 'pendiente_pago'));
  assert.ok(l.some((p) => p.estado === 'pagado' && !p.alerta));
  assert.ok(l.some((p) => p.alerta === 'monto_distinto'));
  assert.match(l.find((p) => p.estado === 'arrepentido').arrepentimiento.codigo, /^ARR-[A-Z0-9]{6}$/);
  assert.equal(storage.getItem('dem-admin-v1'), null);
});
test('pedidos: obtenerPedido y null si no existe', async () => {
  const { datos } = nuevo2();
  assert.equal((await datos.obtenerPedido('demo-p-1001')).numero, 1001);
  assert.equal(await datos.obtenerPedido('nada'), null);
});
test('pedidos: cambiar de estado sigue la secuencia y persiste', async () => {
  const { datos, storage } = nuevo2();
  const p = await datos.actualizarPedido('demo-p-1001', { estado: 'pagado' });
  assert.equal(p.estado, 'pagado');
  assert.equal(JSON.parse(storage.getItem('dem-admin-v1')).pedidos.find((x) => x.id === 'demo-p-1001').estado, 'pagado');
  await assert.rejects(datos.actualizarPedido('demo-p-1001', { estado: 'enviado' }), /transicion_invalida/);
  await assert.rejects(datos.actualizarPedido('nada', { estado: 'pagado' }), /no_encontrado/);
});
test('pedidos: pasar a entregado guarda entregadoEn; los otros estados no', async () => {
  const { datos } = nuevo2();
  assert.equal((await datos.actualizarPedido('demo-p-1002', { estado: 'en_fabricacion' })).entregadoEn, null);
  const e = await datos.actualizarPedido('demo-p-1005', { estado: 'entregado' });
  assert.equal(e.estado, 'entregado');
  assert.ok(Date.now() - new Date(e.entregadoEn).getTime() < 60000);
});
test('pedidos: cancelar con confirmación se permite en curso y no en arrepentido', async () => {
  const { datos } = nuevo2();
  assert.equal((await datos.actualizarPedido('demo-p-1001', { estado: 'cancelado' })).estado, 'cancelado');
  await assert.rejects(datos.actualizarPedido('demo-p-1004', { estado: 'cancelado' }), /transicion_invalida/);
});
test('pedidos: marcar la alerta como revisada NO la borra: guarda cuándo y quién', async () => {
  const { datos } = nuevo2();
  const p = await datos.actualizarPedido('demo-p-1003', { revisarAlerta: 'monto_distinto' });
  assert.equal(p.alerta, 'monto_distinto');
  assert.ok(p.alertaRevisadaEn); assert.ok(p.alertaRevisadaPor);
  await assert.rejects(datos.actualizarPedido('demo-p-1003', { alerta: null }), /datos_invalidos/);
  await assert.rejects(datos.actualizarPedido('demo-p-1003', { revisarAlerta: 'monto_distinto' }), /pedido_modificado/, 'ya estaba revisada');
});
test('pedidos: revisar con otra alerta de la que vio el admin → pedido_modificado', async () => {
  const { datos } = nuevo2();
  await assert.rejects(datos.actualizarPedido('demo-p-1003', { revisarAlerta: 'pago_duplicado' }), /pedido_modificado/);
  await assert.rejects(datos.actualizarPedido('demo-p-1001', { revisarAlerta: 'monto_distinto' }), /pedido_modificado/, 'sin alerta');
});
test('pedidos: listarAlertasPendientes trae las sin revisar, aunque estén en otra página', async () => {
  const { datos } = nuevo2();
  assert.deepEqual((await datos.listarAlertasPendientes()).map((p) => p.numero), [1003]);
  assert.deepEqual((await datos.listarPedidos({ tamano: 2, pagina: 1 })).pedidos.map((p) => p.numero).includes(1003), true);
  await datos.actualizarPedido('demo-p-1003', { revisarAlerta: 'monto_distinto' });
  assert.deepEqual(await datos.listarAlertasPendientes(), []);
});
test('pedidos: paginación (más nuevos primero) y filtros', async () => {
  const { datos } = nuevo2();
  const p0 = await datos.listarPedidos({ tamano: 2 });
  assert.deepEqual(p0.pedidos.map((p) => p.numero), [1001, 1002]);
  assert.equal(p0.hayMas, true);
  const p2 = await datos.listarPedidos({ tamano: 2, pagina: 2 });
  assert.deepEqual(p2.pedidos.map((p) => p.numero), [1005]);
  assert.equal(p2.hayMas, false);
  assert.deepEqual((await datos.listarPedidos({ estado: 'arrepentido' })).pedidos.map((p) => p.numero), [1004]);
  assert.deepEqual((await datos.listarPedidos({ q: 'romero' })).pedidos.map((p) => p.numero), [1005]);
});
test('pedidos: pasar a pagado deja constancia de que fue a mano; los otros pasos no', async () => {
  const { datos } = nuevo2();
  const p = await datos.actualizarPedido('demo-p-1001', { estado: 'pagado' });
  assert.ok(p.pagoManualEn); assert.ok(p.pagoManualPor);
  const q = await datos.actualizarPedido('demo-p-1002', { estado: 'en_fabricacion' });
  assert.ok(!q.pagoManualEn);
});
test('consultas: se siembran, se cambia el estado y persiste; foto firmada es null en demo', async () => {
  const { datos, storage } = nuevo2();
  const l = await datos.listarConsultas();
  assert.equal(l.length, 3);
  assert.equal((await datos.actualizarConsulta('demo-c-1', { estado: 'cotizada' })).estado, 'cotizada');
  assert.equal(JSON.parse(storage.getItem('dem-admin-v1')).consultas.find((c) => c.id === 'demo-c-1').estado, 'cotizada');
  await assert.rejects(datos.actualizarConsulta('demo-c-1', { estado: 'rara' }), /datos_invalidos/);
  await assert.rejects(datos.actualizarConsulta('nada', { estado: 'ganada' }), /no_encontrado/);
  assert.equal(await datos.urlFotoConsulta('x.jpg'), null);
});
test('zonas: lista las del catálogo; guardar valida y no guarda zonas solapadas', async () => {
  const { datos, storage } = nuevo2();
  assert.equal((await datos.listarZonas()).length, json.zonas.length);
  const zonas = await datos.listarZonas();
  zonas[1].cpDesde = 1400;                     // se pisa con CABA (1000–1499)
  const err = await datos.guardarZonas(zonas).catch((e) => e);
  assert.equal(err.message, 'zonas_invalidas');
  assert.match(err.errores[0], /se pisan/);
  assert.equal(storage.getItem('dem-admin-v1'), null);
  zonas[1].cpDesde = 1500;
  zonas.push({ nombre: 'Nueva', cpDesde: 3000, cpHasta: 3100, costo: 50000, plazoDias: 7 });
  const g = await datos.guardarZonas(zonas);
  assert.equal(g.length, json.zonas.length + 1);
  assert.ok(g.every((z) => z.id));
  assert.deepEqual(g.map((z) => z.cpDesde), [...g.map((z) => z.cpDesde)].sort((a, b) => a - b));
  assert.equal(JSON.parse(storage.getItem('dem-admin-v1')).zonas.length, g.length);
});
test('config: obtener y guardar parcial; valida; el estado guardado también contiene los modelos', async () => {
  const { datos, storage } = nuevo2();
  assert.equal((await datos.obtenerConfig()).cuotas_sin_interes, 6);
  const c = await datos.guardarConfig({ cuotas_sin_interes: 3 });
  assert.equal(c.cuotas_sin_interes, 3);
  assert.equal(c.whatsapp, '5491100000000');
  await assert.rejects(datos.guardarConfig({ cuotas_sin_interes: 1 }), /datos_invalidos/);
  const guardado = JSON.parse(storage.getItem('dem-admin-v1'));
  assert.equal(guardado.config.cuotas_sin_interes, 3);
  assert.equal(guardado.modelos.length, json.modelos.length);
  assert.equal((await crearDatosAdminDemo({ ...json, ...extra }, { storage }).obtenerConfig()).cuotas_sin_interes, 3);
});

// I7: arrepentimientos desde el panel demo.
test('arrepentimiento: marcar atendido guarda cuándo y quién; una sola vez', async () => {
  const { datos, storage } = nuevo2();
  const p = await datos.atenderArrepentimiento('demo-p-1004', 'ARR-K7M2QX');
  assert.equal(p.arrepentimiento.atendido, true);
  assert.ok(p.arrepentimiento.atendidoEn); assert.equal(p.arrepentimiento.atendidoPor, 'demostración');
  assert.equal(JSON.parse(storage.getItem('dem-admin-v1')).pedidos.find((x) => x.id === 'demo-p-1004').arrepentimiento.atendido, true);
  await assert.rejects(datos.atenderArrepentimiento('demo-p-1004', 'ARR-K7M2QX'), /pedido_modificado/);
  await assert.rejects(datos.atenderArrepentimiento('demo-p-1001', 'ARR-K7M2QX'), /pedido_modificado/, 'sin arrepentimiento');
  await assert.rejects(datos.atenderArrepentimiento('nada', 'ARR-K7M2QX'), /no_encontrado/);
});
test('arrepentimiento: revertir vuelve al estado anterior y deja constancia; solo desde arrepentido', async () => {
  const { datos } = nuevo2();
  const antes = await datos.obtenerPedido('demo-p-1004');
  assert.equal(antes.estadoAntesArrepentimiento, 'pagado');
  const p = await datos.revertirArrepentimiento('demo-p-1004');
  assert.equal(p.estado, 'pagado');
  assert.equal(p.estadoAntesArrepentimiento, null);
  assert.ok(p.arrepentimientoRevertidoEn); assert.equal(p.arrepentimientoRevertidoPor, 'demostración');
  assert.equal(p.arrepentimiento.codigo, 'ARR-K7M2QX', 'la solicitud se conserva');
  await assert.rejects(datos.revertirArrepentimiento('demo-p-1004'), /transicion_invalida/);
  await assert.rejects(datos.revertirArrepentimiento('demo-p-1001'), /transicion_invalida/);
});
