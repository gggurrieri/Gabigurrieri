import test from 'node:test';
import assert from 'node:assert/strict';
import { crearDbPedidos } from '../lib/db-pedidos.mjs';

// Cliente supabase-js falso: registra la cadena de llamadas y resuelve con `respuesta(tabla, llamadas)`.
function clienteFalso(respuesta) {
  const registro = [];
  return {
    registro,
    from(tabla) {
      const llamadas = [];
      registro.push({ tabla, llamadas });
      const q = new Proxy({}, {
        get(_, nombre) {
          if (nombre === 'then') return (res, rej) => Promise.resolve(respuesta(tabla, llamadas)).then(res, rej);
          return (...args) => { llamadas.push([nombre, ...args]); return q; };
        },
      });
      return q;
    },
  };
}

test('insertarEvento: upsert ignorando duplicados; true solo si insertó', async () => {
  let data = [{ id: 'x' }];
  const c = clienteFalso(() => ({ data, error: null }));
  const db = crearDbPedidos(c);
  assert.equal(await db.insertarEvento({ eventoId: 'e1', pedidoId: 'p1', payload: { a: 1 } }), true);
  const [nombre, fila, opciones] = c.registro[0].llamadas[0];
  assert.equal(nombre, 'upsert');
  assert.deepEqual(fila, { evento_id: 'e1', pedido_id: 'p1', payload: { a: 1 } });
  assert.deepEqual(opciones, { onConflict: 'evento_id', ignoreDuplicates: true });
  data = [];
  assert.equal(await db.insertarEvento({ eventoId: 'e1', pedidoId: 'p1', payload: {} }), false);
});

test('actualizarPagoCondicional filtra por id y versión y cuenta filas', async () => {
  let data = [{ id: 'p1' }];
  const c = clienteFalso(() => ({ data, error: null }));
  const db = crearDbPedidos(c);
  assert.equal(await db.actualizarPagoCondicional('p1', 3, { estado: 'pagado' }), 1);
  const ll = c.registro[0].llamadas;
  assert.deepEqual(ll[0], ['update', { estado: 'pagado' }]);
  assert.deepEqual(ll.filter((l) => l[0] === 'eq'), [['eq', 'id', 'p1'], ['eq', 'version', 3]]);
  data = [];
  assert.equal(await db.actualizarPagoCondicional('p1', 3, { estado: 'pagado' }), 0);
});

test('cargarCatalogo mapea filas y pide solo los slugs del carrito', async () => {
  const c = clienteFalso((tabla) => ({
    modelos: { data: [{ id: 'm', slug: 's', opciones_cuerpos: [], telas: [], combinaciones_desactivadas: [], fotos: [] }], error: null },
    zonas_envio: { data: [{ id: 'z', nombre: 'CABA', cp_desde: 1000, cp_hasta: 1499, costo: 1, plazo_dias: 2 }], error: null },
    config: { data: [{ clave: 'cbu_alias', valor: 'a.b' }], error: null },
  }[tabla]));
  const r = await crearDbPedidos(c).cargarCatalogo(['s']);
  assert.equal(r.modelos[0].slug, 's');
  assert.equal(r.zonas[0].cpDesde, 1000);
  assert.deepEqual(r.config, { cbu_alias: 'a.b' });
  assert.deepEqual(c.registro[0].llamadas.find((l) => l[0] === 'in'), ['in', 'slug', ['s']]);
});

test('un error de Supabase se lanza', async () => {
  const db = crearDbPedidos(clienteFalso(() => ({ data: null, error: { message: 'boom' } })));
  await assert.rejects(db.pedidoPorNumero(1), /boom/);
  await assert.rejects(db.guardarPagoRef('p', 'r'), /boom/);
});

test('guardarPagoRef exige actualizar exactamente una fila', async () => {
  const db = crearDbPedidos(clienteFalso(() => ({ data: [], error: null })));
  await assert.rejects(db.guardarPagoRef('p', 'r'), /no guardado/);
});

test('marcarEmailPagado: update condicional email_pagado_enviado false → true', async () => {
  let data = [{ id: 'p1' }];
  const c = clienteFalso(() => ({ data, error: null }));
  const db = crearDbPedidos(c);
  assert.equal(await db.marcarEmailPagado('p1'), true);
  const ll = c.registro[0].llamadas;
  assert.deepEqual(ll[0], ['update', { email_pagado_enviado: true }]);
  assert.deepEqual(ll.filter((l) => l[0] === 'eq'), [['eq', 'id', 'p1'], ['eq', 'email_pagado_enviado', false]]);
  data = [];
  assert.equal(await db.marcarEmailPagado('p1'), false);
});
