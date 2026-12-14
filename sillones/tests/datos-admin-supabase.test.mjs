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
  assert.equal(p.modelo.no_listado, false);
  assert.equal(payloadGuardarModelo({ ...modelo(), noListado: true }).modelo.no_listado, true);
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

// ───────── Pedidos, consultas, envíos y contenido (Task 15) ─────────
// Cliente falso encadenable: registra cada operación y responde con `responder(tabla, ops)`.
function clienteTabla(responder, { storage } = {}) {
  const log = [];
  return {
    log,
    storage,
    from(tabla) {
      const ops = [];
      const q = new Proxy({}, {
        get(_, nombre) {
          if (nombre === 'then') return (res, rej) => { log.push({ tabla, ops }); return Promise.resolve(responder(tabla, ops)).then(res, rej); };
          return (...args) => { ops.push([nombre, ...args]); return q; };
        },
      });
      return q;
    },
  };
}
const op = (ops, n) => ops.find((o) => o[0] === n);
const ok = (data) => ({ data, error: null });

const filaPedido = (extra = {}) => ({
  id: 'p1', numero: 7, estado: 'pagado', medio: 'tarjeta', cliente: { nombre: 'Ana' }, entrega: { tipo: 'retiro' }, items: [],
  subtotal: 100, envio: 0, descuento: 0, total: 100, pago_ref: 'x', alerta: 'monto_distinto', resultado_pago: 'aprobado',
  entregado_en: null, creado_en: '2026-12-10T10:00:00Z', ...extra,
});

test('listarPedidos: una consulta con el arrepentimiento embebido (sin .in de ids), paginada de a 50', async () => {
  const c = clienteTabla(() => ok([
    filaPedido({ alerta_revisada_en: '2026-12-12T00:00:00Z', alerta_revisada_por: 'a@b.c', pago_manual_en: '2026-12-11T00:00:00Z', pago_manual_por: 'a@b.c', arrepentimientos: [] }),
    filaPedido({ id: 'p2', numero: 8, estado: 'arrepentido', alerta: null, arrepentimientos: [{ pedido_id: 'p2', codigo: 'ARR-ABC123', fuera_de_plazo: true, motivo: 'm', atendido: false, creado_en: '2026-12-11T00:00:00Z' }] }),
  ]));
  const { pedidos, hayMas } = await crearDatosAdminSupabase(c).listarPedidos();
  assert.equal(hayMas, false);
  assert.equal(c.log.length, 1);
  assert.ok(!op(c.log[0].ops, 'in'));
  assert.equal(op(c.log[0].ops, 'select')[1], '*, arrepentimientos(*)');
  assert.deepEqual(op(c.log[0].ops, 'range'), ['range', 0, 50]);
  assert.deepEqual(op(c.log[0].ops, 'order'), ['order', 'creado_en', { ascending: false }]);
  assert.equal(pedidos[0].pagoRef, 'x');
  assert.equal(pedidos[0].alertaRevisadaEn, '2026-12-12T00:00:00Z');
  assert.equal(pedidos[0].pagoManualPor, 'a@b.c');
  assert.equal(pedidos[0].arrepentimiento, null);
  assert.equal(pedidos[1].arrepentimiento.codigo, 'ARR-ABC123');
  assert.equal(pedidos[1].arrepentimiento.fueraDePlazo, true);
});
test('listarPedidos: pide uno de más para saber si hay otra página; usa range de la página pedida', async () => {
  const filas = Array.from({ length: 3 }, (_, i) => filaPedido({ id: `p${i}`, numero: i }));
  const c = clienteTabla(() => ok(filas));
  const r = await crearDatosAdminSupabase(c).listarPedidos({ pagina: 2, tamano: 2 });
  assert.equal(r.hayMas, true);
  assert.equal(r.pedidos.length, 2);
  assert.deepEqual(op(c.log[0].ops, 'range'), ['range', 4, 6]);
});
test('listarPedidos: filtros de estado y búsqueda en el servidor (se limpian caracteres de la sintaxis)', async () => {
  const c = clienteTabla(() => ok([]));
  await crearDatosAdminSupabase(c).listarPedidos({ estado: 'enviado', q: '#12' });
  const ops = c.log[0].ops;
  assert.deepEqual(op(ops, 'eq'), ['eq', 'estado', 'enviado']);
  assert.deepEqual(op(ops, 'or'), ['or', 'numero.eq.12,cliente->>nombre.ilike.*12*,cliente->>email.ilike.*12*']);
  const c2 = clienteTabla(() => ok([]));
  await crearDatosAdminSupabase(c2).listarPedidos({ q: 'a,b)(*' });
  assert.ok(!op(c2.log[0].ops, 'or')[1].includes('a,b'));
  const c3 = clienteTabla(() => ok([]));
  await crearDatosAdminSupabase(c3).listarPedidos({ estado: 'todos' });
  assert.ok(!op(c3.log[0].ops, 'eq') && !op(c3.log[0].ops, 'or'));
});
test('listarAlertasPendientes: solo con alerta y sin revisar', async () => {
  const c = clienteTabla(() => ok([filaPedido()]));
  const l = await crearDatosAdminSupabase(c).listarAlertasPendientes();
  assert.equal(l.length, 1);
  const ops = c.log[0].ops;
  assert.deepEqual(op(ops, 'not'), ['not', 'alerta', 'is', null]);
  assert.deepEqual(op(ops, 'is'), ['is', 'alerta_revisada_en', null]);
});
test('obtenerPedido: null si no existe', async () => {
  const c = clienteTabla(() => ok(null));
  assert.equal(await crearDatosAdminSupabase(c).obtenerPedido('zz'), null);
});

function clientePedido({ estado = 'pagado', filasActualizadas = [{ id: 'p1' }] } = {}) {
  return clienteTabla((tabla, ops) => {
    if (tabla !== 'pedidos') return ok([]);
    if (op(ops, 'update')) return ok(filasActualizadas);
    return ok(filaPedido({ estado }));
  });
}
test('actualizarPedido: cambia el estado con la condición del estado anterior', async () => {
  const c = clientePedido({ estado: 'pagado' });
  await crearDatosAdminSupabase(c).actualizarPedido('p1', { estado: 'en_fabricacion' });
  const upd = c.log.find((x) => op(x.ops, 'update')).ops;
  assert.deepEqual(op(upd, 'update')[1], { estado: 'en_fabricacion' });
  assert.ok(upd.some((o) => o[0] === 'eq' && o[1] === 'estado' && o[2] === 'pagado'), 'solo si sigue en el estado que leímos');
  assert.ok(upd.some((o) => o[0] === 'eq' && o[1] === 'id' && o[2] === 'p1'));
});
test('actualizarPedido: entregado guarda entregado_en', async () => {
  const c = clientePedido({ estado: 'enviado' });
  await crearDatosAdminSupabase(c).actualizarPedido('p1', { estado: 'entregado' });
  const campos = op(c.log.find((x) => op(x.ops, 'update')).ops, 'update')[1];
  assert.equal(campos.estado, 'entregado');
  assert.match(campos.entregado_en, /^\d{4}-\d\d-\d\dT/);
});
test('actualizarPedido: transición inválida no llama a update', async () => {
  const c = clientePedido({ estado: 'pendiente_pago' });
  await assert.rejects(crearDatosAdminSupabase(c).actualizarPedido('p1', { estado: 'enviado' }), /transicion_invalida/);
  assert.ok(!c.log.some((x) => op(x.ops, 'update')));
});
test('actualizarPedido: si el estado cambió en el medio (webhook) → pedido_modificado', async () => {
  const c = clientePedido({ estado: 'pendiente_pago', filasActualizadas: [] });
  await assert.rejects(crearDatosAdminSupabase(c).actualizarPedido('p1', { estado: 'pagado' }), /pedido_modificado/);
});
const conSesion = (c) => Object.assign(c, { auth: { async getSession() { return { data: { session: { user: { email: 'admin@dem.com' } } } }; } } });
function clienteAlerta({ alerta = 'monto_distinto', revisada = null, filasActualizadas = [{ id: 'p1' }] } = {}) {
  return conSesion(clienteTabla((tabla, ops) => {
    if (op(ops, 'update')) return ok(filasActualizadas);
    return ok(filaPedido({ alerta, alerta_revisada_en: revisada }));
  }));
}
test('actualizarPedido: revisar la alerta guarda cuándo y quién, nunca la borra, y se guarda con guardas', async () => {
  const c = clienteAlerta();
  await crearDatosAdminSupabase(c).actualizarPedido('p1', { revisarAlerta: 'monto_distinto' });
  const upd = c.log.find((x) => op(x.ops, 'update')).ops;
  const campos = op(upd, 'update')[1];
  assert.ok(!('alerta' in campos));
  assert.match(campos.alerta_revisada_en, /^\d{4}-/);
  assert.equal(campos.alerta_revisada_por, 'admin@dem.com');
  assert.ok(upd.some((o) => o[0] === 'eq' && o[1] === 'alerta' && o[2] === 'monto_distinto'));
  assert.ok(upd.some((o) => o[0] === 'is' && o[1] === 'alerta_revisada_en' && o[2] === null));
  assert.ok(upd.some((o) => o[0] === 'eq' && o[1] === 'estado' && o[2] === 'pagado'));
});
test('actualizarPedido: si llegó otra alerta o ya estaba revisada → pedido_modificado sin escribir', async () => {
  for (const c of [clienteAlerta({ alerta: 'pago_duplicado' }), clienteAlerta({ revisada: '2026-12-14T00:00:00Z' }), clienteAlerta({ alerta: null })]) {
    await assert.rejects(crearDatosAdminSupabase(c).actualizarPedido('p1', { revisarAlerta: 'monto_distinto' }), /pedido_modificado/);
    assert.ok(!c.log.some((x) => op(x.ops, 'update')));
  }
  // Carrera entre la lectura y el update: el update no encuentra filas.
  await assert.rejects(crearDatosAdminSupabase(clienteAlerta({ filasActualizadas: [] })).actualizarPedido('p1', { revisarAlerta: 'monto_distinto' }), /pedido_modificado/);
});
test('actualizarPedido: pasar a pagado deja constancia de que fue a mano; otros estados no', async () => {
  const c = conSesion(clientePedido({ estado: 'pendiente_pago' }));
  await crearDatosAdminSupabase(c).actualizarPedido('p1', { estado: 'pagado' });
  const campos = op(c.log.find((x) => op(x.ops, 'update')).ops, 'update')[1];
  assert.equal(campos.estado, 'pagado');
  assert.equal(campos.pago_manual_por, 'admin@dem.com');
  assert.match(campos.pago_manual_en, /^\d{4}-/);
  const d = clientePedido({ estado: 'pagado' });
  await crearDatosAdminSupabase(d).actualizarPedido('p1', { estado: 'en_fabricacion' });
  assert.ok(!('pago_manual_en' in op(d.log.find((x) => op(x.ops, 'update')).ops, 'update')[1]));
});
test('actualizarPedido: la alerta no se puede poner en null; inexistente es no_encontrado', async () => {
  await assert.rejects(crearDatosAdminSupabase(clientePedido()).actualizarPedido('p1', { alerta: null }), /datos_invalidos/);
  await assert.rejects(crearDatosAdminSupabase(clienteTabla(() => ok(null))).actualizarPedido('p1', { estado: 'pagado' }), /no_encontrado/);
});
test('pedidos: un error de permisos se traduce a sin_permiso', async () => {
  const c = clienteTabla(() => ({ data: null, error: { code: '42501', message: 'x' } }));
  await assert.rejects(crearDatosAdminSupabase(c).listarPedidos(), /sin_permiso/);
});

test('listarConsultas: mapea filas y el nombre del modelo', async () => {
  const c = clienteTabla(() => ok([{ id: 'c1', modelo_id: 'm1', modelos: { nombre: 'Sofá Roma' }, nombre: 'Ana', telefono: '11 5555-1234', email: null, tela: 'x', cp: '1425', mensaje: 'hola', medidas: { ancho: 1 }, foto_path: 'a/b.jpg', estado: 'nueva', creado_en: '2026-12-01T00:00:00Z' }]));
  const [k] = await crearDatosAdminSupabase(c).listarConsultas();
  assert.equal(k.modeloNombre, 'Sofá Roma');
  assert.equal(k.fotoPath, 'a/b.jpg');
  assert.equal(k.creadoEn, '2026-12-01T00:00:00Z');
  assert.equal(op(c.log[0].ops, 'select')[1], '*, modelos(nombre)');
});
test('actualizarConsulta: valida el estado y exige permiso', async () => {
  const c = clienteTabla(() => ok([{ id: 'c1' }]));
  await crearDatosAdminSupabase(c).actualizarConsulta('c1', { estado: 'ganada' });
  assert.deepEqual(op(c.log[0].ops, 'update')[1], { estado: 'ganada' });
  await assert.rejects(crearDatosAdminSupabase(c).actualizarConsulta('c1', { estado: 'x' }), /datos_invalidos/);
  await assert.rejects(crearDatosAdminSupabase(clienteTabla(() => ok([]))).actualizarConsulta('c1', { estado: 'ganada' }), /sin_permiso/);
});
test('urlFotoConsulta: URL firmada del bucket privado `consultas`', async () => {
  const llamadas = [];
  const c = { storage: { from(b) { return { async createSignedUrl(path, seg) { llamadas.push([b, path, seg]); return { data: { signedUrl: 'https://x/firmada' }, error: null }; } }; } } };
  const url = await crearDatosAdminSupabase(c).urlFotoConsulta('2026/foto.jpg');
  assert.equal(url, 'https://x/firmada');
  assert.deepEqual(llamadas, [['consultas', '2026/foto.jpg', 3600]]);
  assert.equal(await crearDatosAdminSupabase(c).urlFotoConsulta(null), null);
  const mal = { storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'x' } }) }) } };
  await assert.rejects(crearDatosAdminSupabase(mal).urlFotoConsulta('a'), /x/);
});

test('listarZonas: ordenadas por cp_desde y en camelCase', async () => {
  const c = clienteTabla(() => ok([{ id: 'z1', nombre: 'CABA', cp_desde: 1000, cp_hasta: 1499, costo: 25000, plazo_dias: 3 }]));
  const z = await crearDatosAdminSupabase(c).listarZonas();
  assert.deepEqual(z, [{ id: 'z1', nombre: 'CABA', cpDesde: 1000, cpHasta: 1499, costo: 25000, plazoDias: 3 }]);
  assert.deepEqual(op(c.log[0].ops, 'order'), ['order', 'cp_desde']);
});
test('guardarZonas: zonas solapadas → zonas_invalidas sin tocar la base', async () => {
  const c = clienteTabla(() => ok([]));
  const zonas = [{ nombre: 'A', cpDesde: 1000, cpHasta: 1500, costo: 1, plazoDias: 1 }, { nombre: 'B', cpDesde: 1400, cpHasta: 1600, costo: 1, plazoDias: 1 }];
  const err = await crearDatosAdminSupabase(c).guardarZonas(zonas).catch((e) => e);
  assert.equal(err.message, 'zonas_invalidas');
  assert.equal(err.errores.length, 1);
  assert.equal(c.log.length, 0);
});
test('guardarZonas: upsert de las zonas (con id nuevo si falta) y después borra las que ya no están', async () => {
  const c = clienteTabla((tabla, ops) => {
    if (op(ops, 'upsert')) return ok([]);
    if (op(ops, 'delete')) return ok([{ id: 'vieja' }]);
    return ok([{ id: 'z1', nombre: 'A', cp_desde: 1000, cp_hasta: 1100, costo: 5, plazo_dias: 1 }, { id: 'vieja' }]);
  });
  const datos = crearDatosAdminSupabase(c);
  // `ids` previos se leen con select('id'); las respuestas siguientes se ignoran.
  await datos.guardarZonas([
    { id: 'z1', nombre: 'A', cpDesde: 1000, cpHasta: 1100, costo: 5, plazoDias: 1 },
    { nombre: 'Nueva', cpDesde: 2000, cpHasta: 2100, costo: 6, plazoDias: 2 },
  ]);
  const up = c.log.find((x) => op(x.ops, 'upsert'));
  const filas = op(up.ops, 'upsert')[1];
  assert.equal(filas.length, 2);
  assert.deepEqual(filas[0], { id: 'z1', nombre: 'A', cp_desde: 1000, cp_hasta: 1100, costo: 5, plazo_dias: 1 });
  assert.match(filas[1].id, /^[0-9a-f-]{36}$/);
  const iUp = c.log.indexOf(up);
  const del = c.log.find((x) => op(x.ops, 'delete'));
  assert.ok(c.log.indexOf(del) > iUp, 'primero se guarda, después se borra');
  assert.deepEqual(op(del.ops, 'in')[2], ['vieja']);
});

test('obtenerConfig: arma el objeto clave → valor', async () => {
  const c = clienteTabla(() => ok([{ clave: 'cuotas_sin_interes', valor: 6 }, { clave: 'whatsapp', valor: '549' }]));
  assert.deepEqual(await crearDatosAdminSupabase(c).obtenerConfig(), { cuotas_sin_interes: 6, whatsapp: '549' });
});
test('guardarConfig: upsert de las claves dadas y valida', async () => {
  const c = clienteTabla((t, ops) => (op(ops, 'upsert') ? ok([]) : ok([{ clave: 'cuotas_sin_interes', valor: 3 }])));
  const r = await crearDatosAdminSupabase(c).guardarConfig({ cuotas_sin_interes: 3, retiro_habilitado: false });
  const up = op(c.log[0].ops, 'upsert');
  assert.deepEqual(up[1], [{ clave: 'cuotas_sin_interes', valor: 3 }, { clave: 'retiro_habilitado', valor: false }]);
  assert.deepEqual(up[2], { onConflict: 'clave' });
  assert.equal(r.cuotas_sin_interes, 3);
  await assert.rejects(crearDatosAdminSupabase(c).guardarConfig({ cuotas_sin_interes: 1 }), /datos_invalidos/);
});

// ───────── I7: arrepentimientos desde el panel ─────────
test('pedidoDesdeFila: estado anterior al arrepentimiento, reversión y atención', async () => {
  const c = clienteTabla(() => ok([filaPedido({
    estado: 'arrepentido', estado_antes_arrepentimiento: 'entregado', arrepentimiento_revertido_en: null, arrepentimiento_revertido_por: null,
    arrepentimientos: [
      { codigo: 'ARR-VIEJO1', fuera_de_plazo: false, motivo: '', atendido: true, atendido_en: '2026-12-02T00:00:00Z', atendido_por: 'a@b.c', creado_en: '2026-12-01T00:00:00Z' },
      { codigo: 'ARR-NUEVO1', fuera_de_plazo: true, motivo: 'x', atendido: false, atendido_en: null, atendido_por: null, creado_en: '2026-12-10T00:00:00Z' },
    ],
  })]));
  const [p] = (await crearDatosAdminSupabase(c).listarPedidos()).pedidos;
  assert.equal(p.estadoAntesArrepentimiento, 'entregado');
  assert.equal(p.arrepentimiento.codigo, 'ARR-NUEVO1', 'el más reciente');
  assert.equal(p.arrepentimiento.atendidoEn, null);
});
function clienteArrep({ pedido = {}, arrep = { codigo: 'ARR-ABC123', atendido: false }, filasActualizadas = [{ id: 'x' }] } = {}) {
  return conSesion(clienteTabla((tabla, ops) => {
    if (op(ops, 'update')) return ok(filasActualizadas);
    if (tabla === 'arrepentimientos') return ok(arrep);
    return ok(filaPedido({ estado: 'arrepentido', estado_antes_arrepentimiento: 'pagado', arrepentimientos: [], ...pedido }));
  }));
}
test('atenderArrepentimiento: atendido = true con cuándo y quién, solo si sigue sin atender', async () => {
  const c = clienteArrep();
  await crearDatosAdminSupabase(c).atenderArrepentimiento('p1', 'ARR-ABC123');
  const upd = c.log.find((x) => op(x.ops, 'update'));
  assert.equal(upd.tabla, 'arrepentimientos');
  const campos = op(upd.ops, 'update')[1];
  assert.equal(campos.atendido, true);
  assert.equal(campos.atendido_por, 'admin@dem.com');
  assert.match(campos.atendido_en, /^\d{4}-/);
  assert.ok(upd.ops.some((o) => o[0] === 'eq' && o[1] === 'codigo' && o[2] === 'ARR-ABC123'));
  assert.ok(upd.ops.some((o) => o[0] === 'eq' && o[1] === 'pedido_id' && o[2] === 'p1'));
  assert.ok(upd.ops.some((o) => o[0] === 'eq' && o[1] === 'atendido' && o[2] === false));
  await assert.rejects(crearDatosAdminSupabase(clienteArrep({ filasActualizadas: [] })).atenderArrepentimiento('p1', 'ARR-ABC123'), /pedido_modificado/);
});
test('revertirArrepentimiento: vuelve al estado anterior con guardas y deja constancia', async () => {
  const c = clienteArrep();
  await crearDatosAdminSupabase(c).revertirArrepentimiento('p1');
  const upd = c.log.find((x) => op(x.ops, 'update'));
  assert.equal(upd.tabla, 'pedidos');
  const campos = op(upd.ops, 'update')[1];
  assert.equal(campos.estado, 'pagado');
  assert.equal(campos.estado_antes_arrepentimiento, null);
  assert.equal(campos.arrepentimiento_revertido_por, 'admin@dem.com');
  assert.match(campos.arrepentimiento_revertido_en, /^\d{4}-/);
  assert.ok(upd.ops.some((o) => o[0] === 'eq' && o[1] === 'estado' && o[2] === 'arrepentido'));
  assert.ok(upd.ops.some((o) => o[0] === 'eq' && o[1] === 'estado_antes_arrepentimiento' && o[2] === 'pagado'));
  // Sin estado anterior guardado, o si ya no está arrepentido: no se escribe nada.
  for (const pedido of [{ estado_antes_arrepentimiento: null }, { estado: 'pagado' }, { estado_antes_arrepentimiento: 'cancelado' }]) {
    const d = clienteArrep({ pedido });
    await assert.rejects(crearDatosAdminSupabase(d).revertirArrepentimiento('p1'), /transicion_invalida/);
    assert.ok(!d.log.some((x) => op(x.ops, 'update')));
  }
  await assert.rejects(crearDatosAdminSupabase(clienteArrep({ filasActualizadas: [] })).revertirArrepentimiento('p1'), /pedido_modificado/);
});
