// Filtros y orden del catálogo. Módulo puro (sin DOM).
import { precioDesde } from './precio.mjs';

// Modelos que se listan en el catálogo y el inicio: con alguna combinación a la venta y sin `noListado`.
// Un modelo publicado y no listado se compra igual por el enlace directo a su ficha (p. ej. la prueba real controlada).
export const modelosListados = (modelos) => modelos.filter((m) => !m.noListado && precioDesde(m) != null);

export const ORDENES = ['destacados', 'precio_asc', 'precio_desc', 'novedades'];

export function filtrarModelos(modelos, { tipo, cuerpos, material, precioMin, precioMax } = {}) {
  const hayPrecio = precioMin != null || precioMax != null;
  return modelos.filter((m) => {
    if (tipo && m.tipo !== tipo) return false;
    if (material && m.material !== material) return false;
    if (cuerpos != null && !m.opciones.some((o) => o.activo && o.cuerpos === cuerpos)) return false;
    if (hayPrecio) {
      const p = precioDesde(m);
      if (p == null) return false;
      if (precioMin != null && p < precioMin) return false;
      if (precioMax != null && p > precioMax) return false;
    }
    return true;
  });
}

const porNombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es');
const precioOrden = (m, vacio) => precioDesde(m) ?? vacio;

export function ordenarModelos(modelos, orden = 'destacados') {
  const copia = [...modelos];
  switch (orden) {
    case 'precio_asc': return copia.sort((a, b) => precioOrden(a, Infinity) - precioOrden(b, Infinity) || porNombre(a, b));
    case 'precio_desc': return copia.sort((a, b) => precioOrden(b, -Infinity) - precioOrden(a, -Infinity) || porNombre(a, b));
    case 'novedades': return copia.sort((a, b) => String(b.creadoEn ?? '').localeCompare(String(a.creadoEn ?? '')) || porNombre(a, b));
    default: return copia.sort((a, b) => Number(!!b.destacado) - Number(!!a.destacado) || porNombre(a, b));
  }
}

const entero = (v) => {
  if (v == null || v === '' || !/^\d+$/.test(String(v))) return undefined;
  return Number(v);
};

// Lee los filtros de una query string. Valores inválidos se ignoran.
export function leerFiltros(search) {
  const q = new URLSearchParams(search);
  const f = {};
  if (q.get('tipo')) f.tipo = q.get('tipo');
  const c = entero(q.get('cuerpos')); if (c) f.cuerpos = c;
  if (q.get('material')) f.material = q.get('material');
  const min = entero(q.get('precioMin')); if (min != null) f.precioMin = min;
  const max = entero(q.get('precioMax')); if (max != null) f.precioMax = max;
  const o = q.get('orden');
  f.orden = ORDENES.includes(o) ? o : 'destacados';
  return f;
}

// Arma la query string; omite vacíos y el orden por defecto.
export function filtrosAQuery(f) {
  const q = new URLSearchParams();
  for (const k of ['tipo', 'cuerpos', 'material', 'precioMin', 'precioMax']) {
    if (f[k] != null && f[k] !== '') q.set(k, String(f[k]));
  }
  if (f.orden && f.orden !== 'destacados') q.set('orden', f.orden);
  return q.toString();
}

// Opciones para los selectores, a partir de los datos.
export function valoresDisponibles(modelos) {
  const tipos = new Set(), materiales = new Set(), cuerpos = new Set();
  for (const m of modelos) {
    if (m.tipo) tipos.add(m.tipo);
    if (m.material) materiales.add(m.material);
    for (const o of m.opciones) if (o.activo) cuerpos.add(o.cuerpos);
  }
  return {
    tipos: [...tipos].sort(),
    materiales: [...materiales].sort((a, b) => a.localeCompare(b, 'es')),
    cuerpos: [...cuerpos].sort((a, b) => a - b),
  };
}
