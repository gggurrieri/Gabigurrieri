import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluarArrepentimiento, generarCodigo } from '../lib/arrepentimiento.mjs';
import { manejarArrepentimiento } from '../lib/servidor-arrepentimiento.mjs';
import { sofaRoma, zonasEjemplo } from './fixtures.mjs';
import { crearDbMemoria } from './db-memoria.mjs';

const DIA = 86400000;
const hoy = new Date('2026-12-14T12:00:00Z');
const haceDias = (n) => new Date(hoy.getTime() - n * DIA);

test('entregado hace 5 días: acepta en plazo', () => {
  assert.deepEqual(evaluarArrepentimiento({ estado: 'entregado', entregadoEn: haceDias(5), creadoEn: haceDias(40) }, hoy),
    { acepta: true, fueraDePlazo: false, motivo: null });
});
test('entregado hace 11 días: acepta pero fuera de plazo (nunca rechaza por plazo)', () => {
  assert.deepEqual(evaluarArrepentimiento({ estado: 'entregado', entregadoEn: haceDias(11), creadoEn: haceDias(40) }, hoy),
    { acepta: true, fueraDePlazo: true, motivo: null });
});
test('exactamente 10 días: en plazo', () => {
  assert.equal(evaluarArrepentimiento({ estado: 'entregado', entregadoEn: haceDias(10), creadoEn: haceDias(40) }, hoy).fueraDePlazo, false);
});
test('sin entrega siempre está en plazo, aunque la compra sea vieja (el plazo corre desde la entrega)', () => {
  for (const estado of ['pendiente_pago', 'pagado', 'en_fabricacion', 'enviado']) {
    assert.deepEqual(evaluarArrepentimiento({ estado, entregadoEn: null, creadoEn: haceDias(60).toISOString() }, hoy),
      { acepta: true, fueraDePlazo: false, motivo: null });
  }
});
test('acepta strings ISO en entregadoEn', () => {
  assert.equal(evaluarArrepentimiento({ estado: 'entregado', entregadoEn: haceDias(3).toISOString(), creadoEn: haceDias(60).toISOString() }, hoy).fueraDePlazo, false);
  assert.equal(evaluarArrepentimiento({ estado: 'entregado', entregadoEn: haceDias(12).toISOString(), creadoEn: haceDias(13).toISOString() }, hoy).fueraDePlazo, true);
});
test('cancelado o arrepentido: ya_cancelado', () => {
  for (const estado of ['cancelado', 'arrepentido']) {
    assert.deepEqual(evaluarArrepentimiento({ estado, entregadoEn: null, creadoEn: haceDias(1) }, hoy),
      { acepta: false, fueraDePlazo: false, motivo: 'ya_cancelado' });
  }
});
test('generarCodigo cumple el formato y varía', () => {
  const codigos = new Set(Array.from({ length: 50 }, generarCodigo));
  for (const c of codigos) assert.match(c, /^ARR-[A-Z0-9]{6}$/);
  assert.ok(codigos.size > 40);
});

// ───────── manejador ─────────
const env = { ENTORNO: 'desarrollo', EMAIL_COMERCIO: 'ventas@dem.test' };
const config = { descuento_transferencia_pct: 10, retiro_habilitado: true, cbu_alias: 'x' };
function crearDeps() {
  const emails = [];
  const db = crearDbMemoria({ modelos: [sofaRoma], zonas: zonasEjemplo, config });
  return { db, env, emails, ahora: () => hoy, enviarEmail: async (m) => { emails.push(m); } };
}
function sembrar(db, extra = {}) {
  db.pedidos.push({
    id: 'p1', numero: 500, estado: 'entregado', cliente: { nombre: 'Ana', email: 'Ana@Example.com' }, total: 1000,
    creado_en: haceDias(30).toISOString(), entregado_en: haceDias(5).toISOString(), version: 0, ...extra,
  });
}
const pedir = (deps, cuerpo, metodo = 'POST') => manejarArrepentimiento(new Request('https://f.test/arrepentimiento', {
  method: metodo, body: metodo === 'POST' ? (typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)) : undefined,
  headers: { 'content-type': 'application/json' },
}), deps);

test('arrepentimiento ok: guarda, cambia estado, manda emails, responde código', async () => {
  const deps = crearDeps(); sembrar(deps.db);
  const r = await pedir(deps, { numero: 500, email: '  ana@example.COM ', motivo: 'No me gusta' });
  assert.equal(r.status, 200);
  const c = await r.json();
  assert.match(c.codigo, /^ARR-[A-Z0-9]{6}$/);
  assert.equal(c.fueraDePlazo, false);
  assert.equal(deps.db.pedidos[0].estado, 'arrepentido');
  assert.equal(deps.db.pedidos[0].estado_antes_arrepentimiento, 'entregado', 'guarda el estado anterior para poder revertir');
  assert.equal(deps.db.arrepentimientos.length, 1);
  assert.equal(deps.db.arrepentimientos[0].codigo, c.codigo);
  assert.equal(deps.db.arrepentimientos[0].motivo, 'No me gusta');
  assert.equal(deps.db.arrepentimientos[0].pedido_id, 'p1');
  assert.deepEqual(deps.emails.map((e) => e.para).sort(), ['Ana@Example.com', 'ventas@dem.test']);
  assert.ok(deps.emails.every((e) => e.html.includes(c.codigo)));
});
test('fuera de plazo: acepta y lo informa', async () => {
  const deps = crearDeps(); sembrar(deps.db, { entregado_en: haceDias(11).toISOString() });
  const c = await (await pedir(deps, { numero: 500, email: 'ana@example.com' })).json();
  assert.equal(c.fueraDePlazo, true);
  assert.equal(deps.db.arrepentimientos[0].fuera_de_plazo, true);
});
test('pedido en fabricación comprado hace 30 días: en plazo (todavía no se entregó)', async () => {
  const deps = crearDeps(); sembrar(deps.db, { estado: 'en_fabricacion', entregado_en: null });
  const c = await (await pedir(deps, { numero: 500, email: 'ana@example.com' })).json();
  assert.equal(c.fueraDePlazo, false);
  assert.equal(deps.db.arrepentimientos[0].fuera_de_plazo, false);
  assert.ok(deps.emails.every((e) => !/Fuera de plazo|pasaron más de 10 días/i.test(e.html)));
});
test('email que no coincide y número inexistente: misma respuesta 404', async () => {
  const deps = crearDeps(); sembrar(deps.db);
  const a = await pedir(deps, { numero: 500, email: 'otra@example.com' });
  const b = await pedir(deps, { numero: 999, email: 'ana@example.com' });
  assert.equal(a.status, 404); assert.equal(b.status, 404);
  const esperado = { error: 'no_encontrado', mensaje: 'No encontramos un pedido con esos datos' };
  assert.deepEqual(await a.json(), esperado); assert.deepEqual(await b.json(), esperado);
  assert.equal(deps.db.arrepentimientos.length, 0);
  assert.equal(deps.db.pedidos[0].estado, 'entregado');
});
test('ya cancelado o arrepentido: 409 ya_cancelado', async () => {
  for (const estado of ['cancelado', 'arrepentido']) {
    const deps = crearDeps(); sembrar(deps.db, { estado });
    const r = await pedir(deps, { numero: 500, email: 'ana@example.com' });
    assert.equal(r.status, 409);
    assert.equal((await r.json()).error, 'ya_cancelado');
    assert.equal(deps.db.arrepentimientos.length, 0);
  }
});
test('segundo pedido del mismo pedido: 409', async () => {
  const deps = crearDeps(); sembrar(deps.db);
  assert.equal((await pedir(deps, { numero: 500, email: 'ana@example.com' })).status, 200);
  assert.equal((await pedir(deps, { numero: 500, email: 'ana@example.com' })).status, 409);
  assert.equal(deps.db.arrepentimientos.length, 1);
});
test('datos inválidos: 400', async () => {
  const deps = crearDeps(); sembrar(deps.db);
  for (const c of [{}, { numero: 'abc', email: 'a@b.com' }, { numero: -1, email: 'a@b.com' }, { numero: 1.5, email: 'a@b.com' },
    { numero: 500, email: '' }, { numero: 500, email: 'x'.repeat(400) + '@a.com' }, { numero: 500, email: 'ana@example.com', motivo: 'x'.repeat(501) },
    { numero: 500, email: 'ana@example.com', motivo: 7 }, '[]', 'no json']) {
    const r = await pedir(deps, c);
    assert.equal(r.status, 400, JSON.stringify(c));
    assert.equal((await r.json()).error, 'datos_invalidos');
  }
  assert.equal(deps.db.arrepentimientos.length, 0);
});
test('cuerpo demasiado grande: 400', async () => {
  const deps = crearDeps();
  const r = await pedir(deps, JSON.stringify({ numero: 1, email: 'a@b.com', motivo: 'x'.repeat(20000) }));
  assert.equal(r.status, 400);
});
test('método: OPTIONS 204 con CORS, GET 405', async () => {
  const deps = crearDeps();
  const o = await pedir(deps, null, 'OPTIONS');
  assert.equal(o.status, 204);
  assert.equal(o.headers.get('access-control-allow-origin'), '*');
  assert.equal((await pedir(deps, null, 'GET')).status, 405);
});
test('el email que falla no bloquea el arrepentimiento', async () => {
  const deps = crearDeps(); sembrar(deps.db);
  deps.enviarEmail = async () => { throw new Error('smtp caído'); };
  const r = await pedir(deps, { numero: 500, email: 'ana@example.com' });
  assert.equal(r.status, 200);
  assert.equal(deps.db.pedidos[0].estado, 'arrepentido');
});
test('error de base: 500 genérico sin filtrar detalles', async () => {
  const deps = crearDeps(); sembrar(deps.db);
  deps.db.insertarArrepentimiento = async () => { throw new Error('secreto interno'); };
  const r = await pedir(deps, { numero: 500, email: 'ana@example.com' });
  assert.equal(r.status, 500);
  const t = await r.text();
  assert.ok(!t.includes('secreto'));
  assert.equal(deps.db.pedidos[0].estado, 'entregado');
});
test('carrera: el pedido se cancela en el medio -> 409 y no queda fila', async () => {
  const deps = crearDeps(); sembrar(deps.db);
  deps.db.alArrepentir = () => { deps.db.pedidos[0].estado = 'cancelado'; deps.db.pedidos[0].version++; };
  const r = await pedir(deps, { numero: 500, email: 'ana@example.com' });
  assert.equal(r.status, 409);
  assert.equal(deps.db.arrepentimientos.length, 0);
});
test('carrera: otro update de versión en el medio -> se relee y se aplica', async () => {
  const deps = crearDeps(); sembrar(deps.db);
  deps.db.alArrepentir = () => { deps.db.pedidos[0].version++; };
  const r = await pedir(deps, { numero: 500, email: 'ana@example.com' });
  assert.equal(r.status, 200);
  assert.equal(deps.db.pedidos[0].estado, 'arrepentido');
});
test('colisión de código: reintenta con otro', async () => {
  const deps = crearDeps(); sembrar(deps.db);
  let n = 0;
  const orig = deps.db.insertarArrepentimiento;
  deps.db.insertarArrepentimiento = async (f) => (n++ < 2 ? false : orig(f));
  assert.equal((await pedir(deps, { numero: 500, email: 'ana@example.com' })).status, 200);
  assert.equal(n, 3);
});
