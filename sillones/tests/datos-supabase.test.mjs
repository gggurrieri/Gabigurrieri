import test from 'node:test';
import assert from 'node:assert/strict';
import { crearDatosSupabase, modeloDesdeFila } from '../js/datos-supabase.mjs';
import { sofaRoma } from './fixtures.mjs';

const fila = {
  id: 'm-sofa-roma', slug: 'sofa-roma', nombre: 'Sofá Roma', tipo: 'sofa', material: 'Pana',
  descripcion: 'Sofá de líneas simples y asiento profundo.', plazo_dias: 30, destacado: true, publicado: true,
  a_medida: false, tiene_orientacion: false, creado_en: '2026-12-01T12:00:00Z',
  opciones_cuerpos: [
    { id: 'o3', orden: 1, cuerpos: 3, precio: 895000, precio_anterior: null, ancho: 200, profundidad: 90, alto: 85, alto_asiento: 45, chaise: null, activo: true },
    { id: 'o2', orden: 0, cuerpos: 2, precio: 720000, precio_anterior: null, ancho: 160, profundidad: 90, alto: 85, alto_asiento: 45, chaise: null, activo: true },
  ],
  telas: [
    { id: 'pana', orden: 0, nombre: 'Pana gris', color_hex: '#8a8a8a', recargo: 0, foto_path: null, activo: true },
    { id: 'cuero', orden: 1, nombre: 'Símil cuero negro', color_hex: '#1a1a1a', recargo: 80000, foto_path: null, activo: true },
  ],
  combinaciones_desactivadas: [],
  fotos: [{ id: 'f1', path: 'sofa-roma/portada.jpg', orden: 0, es_portada: true, tela_id: null }],
};

test('modeloDesdeFila produce la forma camelCase del modelo', () => {
  assert.deepEqual(modeloDesdeFila(fila), sofaRoma);
});

test('modeloDesdeFila: no_listado → noListado (por defecto false)', () => {
  assert.equal(modeloDesdeFila({ ...fila, no_listado: true }).noListado, true);
  const { no_listado, ...sinColumna } = { ...fila, no_listado: undefined };
  assert.equal(modeloDesdeFila(sinColumna).noListado, false);
});

test('crearDatosSupabase con cliente simulado', async () => {
  const consulta = (data) => {
    const q = { select: () => q, eq: () => q, order: () => q, maybeSingle: () => Promise.resolve({ data: data[0] ?? null, error: null }), then: (res, rej) => Promise.resolve({ data, error: null }).then(res, rej) };
    return q;
  };
  const tablas = {
    modelos: [fila],
    config: [{ clave: 'cuotas_sin_interes', valor: 6 }],
    zonas_envio: [{ id: 'z1', nombre: 'CABA', cp_desde: 1000, cp_hasta: 1499, costo: 25000, plazo_dias: 3 }],
  };
  const datos = crearDatosSupabase({ from: (t) => consulta(tablas[t]) }, 'https://x.supabase.co/');
  assert.equal((await datos.listarModelos())[0].slug, 'sofa-roma');
  assert.equal((await datos.obtenerModelo('sofa-roma')).opciones[0].id, 'o2');
  assert.deepEqual(await datos.obtenerConfig(), { cuotas_sin_interes: 6 });
  assert.deepEqual((await datos.listarZonas())[0], { id: 'z1', nombre: 'CABA', cpDesde: 1000, cpHasta: 1499, costo: 25000, plazoDias: 3 });
  assert.equal(datos.urlFoto('a/b.jpg'), 'https://x.supabase.co/storage/v1/object/public/fotos/a/b.jpg');
});

test('error de Supabase lanza', async () => {
  const q = { select: () => q, eq: () => q, order: () => q, then: (r, j) => Promise.resolve({ data: null, error: { message: 'boom' } }).then(r, j) };
  await assert.rejects(crearDatosSupabase({ from: () => q }, 'https://x').listarModelos(), /boom/);
});

test('enviarConsulta hace POST a la función con apikey y Bearer', async () => {
  let llamada;
  const fetch = async (url, init) => { llamada = { url, init }; return { ok: true }; };
  const d = crearDatosSupabase({}, 'https://x.supabase.co/', { fetch, anonKey: 'ANON' });
  const c = { medidas: { ancho: 220, profundidad: 95 }, nombre: 'Ana', telefono: '1155551234' };
  assert.deepEqual(await d.enviarConsulta(c), { ok: true });
  assert.equal(llamada.url, 'https://x.supabase.co/functions/v1/consulta-a-medida');
  assert.equal(llamada.init.method, 'POST');
  assert.equal(llamada.init.headers.apikey, 'ANON');
  assert.equal(llamada.init.headers.Authorization, 'Bearer ANON');
  assert.equal(JSON.parse(llamada.init.body).nombre, 'Ana');
  await assert.rejects(d.enviarConsulta({}), /inválida/);
  const malo = crearDatosSupabase({}, 'https://x', { fetch: async () => ({ ok: false }), anonKey: 'k' });
  await assert.rejects(malo.enviarConsulta(c), /No pudimos/);
});

test('crearPago y estadoPedido llaman a las funciones y devuelven status y cuerpo', async () => {
  const llamadas = [];
  const fetch = async (url, init = {}) => {
    llamadas.push({ url, init });
    return url.includes('crear-pago')
      ? { status: 409, json: async () => ({ error: 'precio_cambio', total: 5 }) }
      : { status: 200, json: async () => ({ estado: 'pagado' }) };
  };
  const d = crearDatosSupabase({}, 'https://x.supabase.co/', { fetch, anonKey: 'ANON' });
  assert.deepEqual(await d.crearPago({ totalVisto: 4 }), { status: 409, cuerpo: { error: 'precio_cambio', total: 5 } });
  assert.equal(llamadas[0].url, 'https://x.supabase.co/functions/v1/crear-pago');
  assert.equal(llamadas[0].init.method, 'POST');
  assert.equal(llamadas[0].init.headers.Authorization, 'Bearer ANON');
  assert.deepEqual(JSON.parse(llamadas[0].init.body), { totalVisto: 4 });
  assert.deepEqual(await d.estadoPedido(7, 'abc'), { status: 200, cuerpo: { estado: 'pagado' } });
  assert.equal(llamadas[1].url, 'https://x.supabase.co/functions/v1/estado-pedido?numero=7&token=abc');
  assert.equal(llamadas[1].init.headers.apikey, 'ANON');
});
