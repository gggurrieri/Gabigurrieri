// Carrito (en localStorage) y resumen de compra. Módulo puro, sin DOM.
import { precioCombinacion, precioTransferencia } from './precio.mjs';

export const CLAVE_CARRITO = 'dem-carrito-v1';
export const CANTIDAD_MAX = 5;

const acotar = (n) => Math.min(CANTIDAD_MAX, Math.max(1, Math.floor(Number(n)) || 1));
const esTexto = (x) => typeof x === 'string' && x !== '';

// Sanea lo guardado (puede estar manipulado o corrupto). Se descartan los ítems que no son
// objetos con modeloSlug/opcionId/telaId de texto o cuya cantidad no es numérica; la cantidad se
// lleva a un entero entre 1 y 5 (un negativo o 0 queda en 1).
function sanear(lista) {
  if (!Array.isArray(lista)) return [];
  const salida = [];
  for (const x of lista) {
    if (!x || typeof x !== 'object' || Array.isArray(x)) continue;
    if (!esTexto(x.modeloSlug) || !esTexto(x.opcionId) || !esTexto(x.telaId)) continue;
    const c = x.cantidad;
    const n = (typeof c === 'number' || (typeof c === 'string' && c.trim() !== '')) ? Number(c) : NaN;
    if (!Number.isFinite(n)) continue;
    salida.push({ modeloSlug: x.modeloSlug, opcionId: x.opcionId, telaId: x.telaId,
      orientacion: typeof x.orientacion === 'string' ? x.orientacion : null, cantidad: acotar(n) });
  }
  return salida;
}
const mismo = (a, b) => a.modeloSlug === b.modeloSlug && a.opcionId === b.opcionId
  && a.telaId === b.telaId && (a.orientacion ?? null) === (b.orientacion ?? null);

function avisar() {
  try {
    if (typeof globalThis.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      globalThis.dispatchEvent(new CustomEvent('carrito:cambio'));
    } else if (typeof globalThis.dispatchEvent === 'function') {
      globalThis.dispatchEvent({ type: 'carrito:cambio' });
    }
  } catch { /* sin eventos */ }
}

export function crearCarrito(storage) {
  const leer = () => {
    try {
      return sanear(JSON.parse(storage.getItem(CLAVE_CARRITO) ?? '[]'));
    } catch { return []; }
  };
  const guardar = (lista) => { storage.setItem(CLAVE_CARRITO, JSON.stringify(lista)); avisar(); };
  return {
    items: leer,
    agregar(item) {
      const lista = leer();
      const nuevo = { modeloSlug: item.modeloSlug, opcionId: item.opcionId, telaId: item.telaId,
        orientacion: item.orientacion ?? null, cantidad: acotar(Number(item.cantidad ?? 1)) };
      const i = lista.findIndex((x) => mismo(x, nuevo));
      if (i >= 0) lista[i].cantidad = acotar(Number(lista[i].cantidad) + nuevo.cantidad);
      else lista.push(nuevo);
      guardar(lista);
    },
    quitar(indice) { const l = leer(); l.splice(indice, 1); guardar(l); },
    cambiarCantidad(indice, n) {
      const l = leer();
      if (!l[indice]) return;
      l[indice].cantidad = acotar(n);
      guardar(l);
    },
    vaciar() { guardar([]); },
  };
}

export const totalUnidades = (items) => items.reduce((a, i) => a + (Number(i.cantidad) || 0), 0);

// modelos: array de modelos publicados. Modelo desconocido o despublicado → no disponible.
export function revisarCarrito(items, modelos) {
  return items.map((item) => {
    const m = modelos.find((x) => x.slug === item.modeloSlug);
    if (!m || m.publicado === false) return { item, disponible: false, precio: null };
    try {
      const { precio } = precioCombinacion(m, { opcionId: item.opcionId, telaId: item.telaId });
      return { item, disponible: true, precio };
    } catch { return { item, disponible: false, precio: null }; }
  });
}

// envio: monto en pesos (0 para retiro). El descuento por transferencia no alcanza al envío.
export function resumenCompra({ revisados, medio, envio, descuentoPct }) {
  const subtotal = revisados.reduce((a, r) => a + (r.disponible ? r.precio * r.item.cantidad : 0), 0);
  const descuento = medio === 'transferencia' ? subtotal - precioTransferencia(subtotal, descuentoPct) : 0;
  return { subtotal, envio, descuento, total: subtotal - descuento + envio };
}
