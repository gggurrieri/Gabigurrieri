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

// ───────── fotos ─────────
function clienteFotos({ filas = [] } = {}) {
  const log = [];
  const c = {
    log, filas,
    storage: { from: (b) => ({
      async upload(path, blob, o) { log.push(['upload', b, path, o.contentType]); return { error: null }; },
      async remove(paths) { log.push(['remove', b, paths]); return { error: null }; },
      getPublicUrl: (p) => ({ data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/${b}/${p}` } }),
    }) },
    from(tabla) {
      const q = { _op: 'select', _f: {} };
      q.select = () => q;
      q.eq = (k, v) => { q._f[k] = v; return q; };
      q.order = () => q;
      q.insert = (v) => { q._op = 'insert'; q._v = v; return q; };
      q.update = (v) => { q._op = 'update'; q._v = v; return q; };
      q.delete = () => { q._op = 'delete'; return q; };
      const res = () => {
        log.push([tabla, q._op, q._v, q._f]);
        if (q._op === 'insert') return { data: { id: 'nueva', tela_id: null, ...q._v }, error: null };
        if (q._op === 'update' || q._op === 'delete') return { data: [{ id: q._f.id }], error: null };
        return { data: c.filas.filter((f) => !q._f.id || f.id === q._f.id), error: null };
      };
      q.single = async () => res();
      q.maybeSingle = async () => ({ data: res().data[0] ?? null, error: null });
      q.then = (ok, ko) => Promise.resolve(res()).then(ok, ko);
      return q;
    },
  };
  return c;
}
test('subirFoto: sube a modelos/<id>/<uuid>.webp, inserta la fila y marca portada la primera', async () => {
  const c = clienteFotos();
  const datos = crearDatosAdminSupabase(c);
  const foto = await datos.subirFoto(uuid(1), new Blob(['x']), { telaId: uuid(4) });
  const up = c.log.find((x) => x[0] === 'upload');
  assert.equal(up[1], 'fotos');
  assert.match(up[2], new RegExp(`^modelos/${uuid(1)}/[0-9a-f-]{36}\\.webp$`));
  assert.equal(up[3], 'image/webp');
  const ins = c.log.find((x) => x[1] === 'insert');
  assert.equal(ins[2].es_portada, true);
  assert.equal(ins[2].path, up[2]);
  assert.equal(foto.esPortada, true);
  assert.equal(foto.telaId, uuid(4));
});
test('subirFoto: si falla el insert borra el archivo subido', async () => {
  const c = clienteFotos();
  const from = c.from;
  c.from = (t) => { const q = from(t); q.single = async () => ({ data: null, error: { message: 'boom' } }); return q; };
  await assert.rejects(() => crearDatosAdminSupabase(c).subirFoto(uuid(1), new Blob(['x']), {}), /boom/);
  assert.ok(c.log.some((x) => x[0] === 'remove'));
});
test('actualizarFotos apaga las portadas antes de encender la nueva', async () => {
  const c = clienteFotos();
  await crearDatosAdminSupabase(c).actualizarFotos(uuid(1), [
    { id: 'a', orden: 0, esPortada: true, telaId: null },
    { id: 'b', orden: 1, esPortada: false, telaId: null },
  ]);
  const ups = c.log.filter((x) => x[1] === 'update');
  assert.deepEqual(ups.map((x) => x[3].id), ['b', 'a']);
  assert.equal(ups[0][2].es_portada, false);
});
test('borrarFoto borra primero la fila y después el archivo; urlFoto arma la URL pública', async () => {
  const c = clienteFotos({ filas: [{ id: 'a', path: 'modelos/m/a.webp' }] });
  const datos = crearDatosAdminSupabase(c);
  await datos.borrarFoto('a');
  const iFila = c.log.findIndex((x) => x[0] === 'fotos' && x[1] === 'delete');
  const iArchivo = c.log.findIndex((x) => x[0] === 'remove' && x[2][0] === 'modelos/m/a.webp');
  assert.ok(iFila >= 0 && iArchivo > iFila, 'primero la fila, después el archivo');
  assert.match(datos.urlFoto('modelos/m/a.webp'), /public\/fotos\/modelos\/m\/a\.webp$/);
});
test('borrarFoto: si falla borrar la fila, el archivo no se toca', async () => {
  const c = clienteFotos({ filas: [{ id: 'a', path: 'modelos/m/a.webp' }] });
  const from = c.from;
  c.from = (t) => { const q = from(t); const then = q.then; q.then = (ok, ko) => (q._op === 'delete' ? Promise.resolve({ data: null, error: { message: 'boom' } }).then(ok, ko) : then(ok, ko)); return q; };
  await assert.rejects(() => crearDatosAdminSupabase(c).borrarFoto('a'), /boom/);
  assert.ok(!c.log.some((x) => x[0] === 'remove'));
});
test('subirFoto con JPEG usa extensión .jpg y content-type image/jpeg', async () => {
  const c = clienteFotos();
  await crearDatosAdminSupabase(c).subirFoto(uuid(1), new Blob(['x'], { type: 'image/jpeg' }), {});
  const up = c.log.find((x) => x[0] === 'upload');
  assert.match(up[2], /\.jpg$/);
  assert.equal(up[3], 'image/jpeg');
});
