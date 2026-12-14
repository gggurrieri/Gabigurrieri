import test from 'node:test';
import assert from 'node:assert/strict';
import { crearDatosAdminSupabase, payloadGuardarModelo } from '../js/admin/datos-admin-supabase.mjs';
import { sofaRoma } from './fixtures.mjs';

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
function modelo() {
  const m = structuredClone(sofaRoma);
  m.id = uuid(1); m.opciones[0].id = uuid(2); m.opciones[1].id = uuid(3); m.telas[0].id = uuid(4); m.telas[1].id = uuid(5);
  m.desactivadas = [{ opcionId: uuid(2), telaId: uuid(5) }, { opcionId: 'fantasma', telaId: uuid(5) }];
  return m;
}

test('payloadGuardarModelo: forma snake_case y descarta combinaciones huérfanas', () => {
  const p = payloadGuardarModelo(modelo());
  assert.equal(p.modelo.id, uuid(1));
  assert.equal(p.modelo.plazo_dias, 30);
  assert.equal(p.modelo.a_medida, false);
  assert.equal('fotos' in p, false);
  assert.deepEqual(p.opciones[1], { id: uuid(3), cuerpos: 3, precio: 895000, precio_anterior: null, ancho: 200, profundidad: 90, alto: 85, alto_asiento: 45, chaise: null, activo: true, orden: 1 });
  assert.equal(p.telas[1].color_hex, '#1a1a1a');
  assert.equal(p.telas[1].orden, 1);
  assert.deepEqual(p.desactivadas, [{ opcion_id: uuid(2), tela_id: uuid(5) }]);
});

function cliente({ esAdmin = true, errorRpc = null, rpcModelo } = {}) {
  const llamadas = { rpc: [], signOut: 0 };
  const c = {
    llamadas,
    auth: {
      async signInWithPassword() { return { data: { user: { email: 'a@b.c' } }, error: null }; },
      async getSession() { return { data: { session: { user: { email: 'a@b.c' } } } }; },
      async signOut() { llamadas.signOut++; },
    },
    async rpc(nombre, args) {
      llamadas.rpc.push([nombre, args]);
      if (nombre === 'es_admin') return { data: esAdmin, error: null };
      return { data: errorRpc ? null : args.p.modelo.id, error: errorRpc };
    },
    from() {
      const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: rpcModelo ?? null, error: null }) };
      return q;
    },
  };
  return c;
}

test('guardarModelo llama a la función guardar_modelo con { p }', async () => {
  const c = cliente();
  const datos = crearDatosAdminSupabase(c);
  await datos.guardarModelo(modelo());
  const [nombre, args] = c.llamadas.rpc.find(([n]) => n === 'guardar_modelo');
  assert.equal(nombre, 'guardar_modelo');
  assert.deepEqual(Object.keys(args), ['p']);
  assert.deepEqual(Object.keys(args.p).sort(), ['desactivadas', 'modelo', 'opciones', 'telas']);
});
test('guardarModelo genera id para un modelo nuevo', async () => {
  const c = cliente();
  const m = modelo(); delete m.id;
  await crearDatosAdminSupabase(c).guardarModelo(m);
  assert.match(c.llamadas.rpc.at(-1)[1].p.modelo.id, /^[0-9a-f-]{36}$/);
});
test('guardarModelo mapea errores: 42501 → sin_permiso, 23505 → slug_repetido', async () => {
  await assert.rejects(crearDatosAdminSupabase(cliente({ errorRpc: { code: '42501', message: 'x' } })).guardarModelo(modelo()), /sin_permiso/);
  await assert.rejects(crearDatosAdminSupabase(cliente({ errorRpc: { code: '23505', message: 'x' } })).guardarModelo(modelo()), /slug_repetido/);
});
test('guardarModelo rechaza datos inválidos sin llamar al servidor', async () => {
  const c = cliente();
  const m = modelo(); m.opciones[0].precio = -1;
  await assert.rejects(crearDatosAdminSupabase(c).guardarModelo(m), /datos_invalidos/);
  assert.equal(c.llamadas.rpc.length, 0);
});

test('ingresar: usuario que no es admin → cierra sesión y sin_permiso', async () => {
  const c = cliente({ esAdmin: false });
  await assert.rejects(crearDatosAdminSupabase(c).ingresar('a@b.c', 'x'), /sin_permiso/);
  assert.equal(c.llamadas.signOut, 1);
});
test('ingresar: admin entra', async () => {
  const c = cliente();
  assert.deepEqual(await crearDatosAdminSupabase(c).ingresar('a@b.c', 'x'), { email: 'a@b.c' });
  assert.equal(c.llamadas.signOut, 0);
});
test('sesion: no admin → null y cierra sesión', async () => {
  const c = cliente({ esAdmin: false });
  assert.equal(await crearDatosAdminSupabase(c).sesion(), null);
  assert.equal(c.llamadas.signOut, 1);
  assert.deepEqual(await crearDatosAdminSupabase(cliente()).sesion(), { email: 'a@b.c' });
});
