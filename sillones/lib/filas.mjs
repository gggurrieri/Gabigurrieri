// Filas de Supabase (snake_case) → modelos en camelCase (ver tests/fixtures.mjs).
// Módulo puro, compartido entre el navegador (js/datos-supabase.mjs) y el servidor.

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
    publicado: f.publicado, noListado: !!f.no_listado, aMedida: f.a_medida, tieneOrientacion: f.tiene_orientacion,
    creadoEn: f.creado_en,
    opciones: (f.opciones_cuerpos ?? []).slice().sort(porOrden).map(opcionDesdeFila),
    telas: (f.telas ?? []).slice().sort(porOrden).map(telaDesdeFila),
    desactivadas: (f.combinaciones_desactivadas ?? []).map((d) => ({ opcionId: d.opcion_id, telaId: d.tela_id })),
    fotos: (f.fotos ?? []).slice().sort(porOrden).map(fotoDesdeFila),
  };
}
// Filas { clave, valor } de la tabla config → objeto { clave: valor }.
export const configDesdeFilas = (filas) => Object.fromEntries(filas.map((f) => [f.clave, f.valor]));

export const SELECT_MODELO = [
  '*',
  'opciones_cuerpos!opciones_cuerpos_modelo_id_fkey(*)',
  'telas!telas_modelo_id_fkey(*)',
  'combinaciones_desactivadas!combinaciones_desactivadas_modelo_id_fkey(*)',
  'fotos!fotos_modelo_id_fkey(*)',
].join(', ');
