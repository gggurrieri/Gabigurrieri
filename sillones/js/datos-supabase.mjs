// Capa de datos contra Supabase. Recibe un cliente supabase-js v2 y devuelve
// los datos en la forma camelCase del modelo (ver tests/fixtures.mjs).

import { validarConsulta } from '../lib/consulta.mjs';

const porOrden = (a, b) => (a.orden ?? 0) - (b.orden ?? 0);

export function opcionDesdeFila(f) {
  return {
    id: f.id, cuerpos: f.cuerpos, precio: f.precio, precioAnterior: f.precio_anterior ?? null,
    ancho: f.ancho, profundidad: f.profundidad, alto: f.alto, altoAsiento: f.alto_asiento ?? null,
    chaise: f.chaise ?? null, activo: f.activo,
  };
}
export function telaDesdeFila(f) {
  return {
    id: f.id, nombre: f.nombre, colorHex: f.color_hex, recargo: f.recargo,
    fotoPath: f.foto_path ?? null, activo: f.activo,
  };
}
export function fotoDesdeFila(f) {
  return { id: f.id, path: f.path, orden: f.orden, esPortada: f.es_portada, telaId: f.tela_id ?? null };
}
export function zonaDesdeFila(f) {
  return { id: f.id, nombre: f.nombre, cpDesde: f.cp_desde, cpHasta: f.cp_hasta, costo: f.costo, plazoDias: f.plazo_dias };
}
export function modeloDesdeFila(f) {
  return {
    id: f.id, slug: f.slug, nombre: f.nombre, tipo: f.tipo, material: f.material,
    descripcion: f.descripcion, plazoDias: f.plazo_dias, destacado: f.destacado,
    publicado: f.publicado, aMedida: f.a_medida, tieneOrientacion: f.tiene_orientacion,
    creadoEn: f.creado_en,
    opciones: (f.opciones_cuerpos ?? []).slice().sort(porOrden).map(opcionDesdeFila),
    telas: (f.telas ?? []).slice().sort(porOrden).map(telaDesdeFila),
    desactivadas: (f.combinaciones_desactivadas ?? []).map((d) => ({ opcionId: d.opcion_id, telaId: d.tela_id })),
    fotos: (f.fotos ?? []).slice().sort(porOrden).map(fotoDesdeFila),
  };
}

const SELECT_MODELO = [
  '*',
  'opciones_cuerpos!opciones_cuerpos_modelo_id_fkey(*)',
  'telas!telas_modelo_id_fkey(*)',
  'combinaciones_desactivadas!combinaciones_desactivadas_modelo_id_fkey(*)',
  'fotos!fotos_modelo_id_fkey(*)',
].join(', ');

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
      return Object.fromEntries(filas.map((f) => [f.clave, f.valor]));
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
    urlFoto(path) {
      return `${base}/storage/v1/object/public/fotos/${path}`;
    },
  };
}
