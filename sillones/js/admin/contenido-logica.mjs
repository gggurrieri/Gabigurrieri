// Reglas puras de la pantalla de contenido.
import { numeroWhatsapp } from './consultas-logica.mjs';

const entero = (v) => typeof v === 'number' && Number.isInteger(v);

// Devuelve la lista de errores (vacía si todo está bien).
export function validarContenido(c) {
  const e = [];
  if (c.descuento_transferencia_pct !== undefined && (!entero(c.descuento_transferencia_pct) || c.descuento_transferencia_pct < 0 || c.descuento_transferencia_pct > 100)) {
    e.push('El descuento por transferencia tiene que ser un número entero entre 0 y 100.');
  }
  if (c.cuotas_sin_interes !== undefined && (!entero(c.cuotas_sin_interes) || (c.cuotas_sin_interes !== 0 && (c.cuotas_sin_interes < 2 || c.cuotas_sin_interes > 24)))) {
    e.push('Las cuotas sin interés tienen que ser 0 (no mostrar) o un número entero entre 2 y 24.');
  }
  if (c.whatsapp !== undefined && c.whatsapp !== '' && !numeroWhatsapp(c.whatsapp)) {
    e.push('El WhatsApp no parece un número válido. Escribilo con código de área, por ejemplo 11 5555 1234.');
  }
  (c.preguntas ?? []).forEach((p, i) => {
    if (!String(p.pregunta ?? '').trim() || !String(p.respuesta ?? '').trim()) e.push(`La pregunta ${i + 1} tiene que tener pregunta y respuesta.`);
  });
  return e;
}

// Copia de la lista con el elemento `i` movido `delta` lugares (-1 sube, 1 baja).
export function moverElemento(lista, i, delta) {
  const j = i + delta;
  const r = lista.slice();
  if (j < 0 || j >= r.length) return r;
  [r[i], r[j]] = [r[j], r[i]];
  return r;
}
