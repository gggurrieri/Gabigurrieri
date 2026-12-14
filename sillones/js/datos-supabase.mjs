// Capa de datos contra Supabase. Recibe un cliente supabase-js v2 y devuelve
// los datos en la forma camelCase del modelo (ver tests/fixtures.mjs).

import { validarConsulta } from '../lib/consulta.mjs';
import { modeloDesdeFila, zonaDesdeFila, configDesdeFilas, SELECT_MODELO } from '../lib/filas.mjs';

export { opcionDesdeFila, telaDesdeFila, fotoDesdeFila, zonaDesdeFila, modeloDesdeFila } from '../lib/filas.mjs';

function comprobar({ data, error }) {
  if (error) throw new Error(error.message || 'error_supabase');
  return data;
}

export function crearDatosSupabase(cliente, supabaseUrl, { fetch: pedir = globalThis.fetch?.bind(globalThis), anonKey = globalThis.DEM_CONFIG?.supabaseAnonKey } = {}) {
  const base = String(supabaseUrl ?? cliente.supabaseUrl ?? '').replace(/\/+$/, '');
  return {
    async listarModelos() {
      const filas = comprobar(await cliente.from('modelos').select(SELECT_MODELO).eq('publicado', true).order('creado_en', { ascending: false }));
      return filas.map(modeloDesdeFila);
    },
    async obtenerModelo(slug) {
      const fila = comprobar(await cliente.from('modelos').select(SELECT_MODELO).eq('slug', slug).eq('publicado', true).maybeSingle());
      return fila ? modeloDesdeFila(fila) : null;
    },
    async obtenerConfig() {
      const filas = comprobar(await cliente.from('config').select('clave, valor'));
      return configDesdeFilas(filas);
    },
    async listarZonas() {
      const filas = comprobar(await cliente.from('zonas_envio').select('*').order('cp_desde'));
      return filas.map(zonaDesdeFila);
    },
    // La función del servidor valida de nuevo, sube la foto e inserta con la service role.
    async enviarConsulta(consulta) {
      const errores = validarConsulta(consulta);
      if (Object.keys(errores).length) throw new Error('Consulta inválida');
      const resp = await pedir(`${base}/functions/v1/consulta-a-medida`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${anonKey}` },
        body: JSON.stringify(consulta),
      });
      if (!resp.ok) throw new Error('No pudimos enviar la consulta');
      return { ok: true };
    },
    // Crea el pedido en el servidor (que recalcula el precio). Devuelve { status, cuerpo } sin lanzar
    // por 4xx: el checkout decide qué mostrar (409 precio_cambio, 400 datos_invalidos, etc.).
    async crearPago(pedido) {
      const resp = await pedir(`${base}/functions/v1/crear-pago`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${anonKey}` },
        body: JSON.stringify(pedido),
      });
      return { status: resp.status, cuerpo: await resp.json().catch(() => ({})) };
    },
    async estadoPedido(numero, token) {
      const q = new URLSearchParams({ numero: String(numero), token: String(token) });
      const resp = await pedir(`${base}/functions/v1/estado-pedido?${q}`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      });
      return { status: resp.status, cuerpo: await resp.json().catch(() => ({})) };
    },
    // Devuelve { status, cuerpo } sin lanzar por 4xx (404 no_encontrado, 409 ya_cancelado): la página decide qué mostrar.
    async solicitarArrepentimiento({ numero, email, motivo }) {
      const resp = await pedir(`${base}/functions/v1/arrepentimiento`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${anonKey}` },
        body: JSON.stringify({ numero, email, motivo }),
      });
      return { status: resp.status, cuerpo: await resp.json().catch(() => ({})) };
    },
    urlFoto(path) {
      return `${base}/storage/v1/object/public/fotos/${path}`;
    },
  };
}
