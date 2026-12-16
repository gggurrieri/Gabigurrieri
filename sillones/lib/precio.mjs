// Lógica de precios. Montos en pesos enteros. Módulo puro, compartido con el servidor.

function resolver(modelo, { opcionId, telaId }) {
  const opcion = modelo.opciones.find(o => o.id === opcionId);
  const tela = modelo.telas.find(t => t.id === telaId);
  if (!opcion || !opcion.activo || !tela || !tela.activo) throw new Error('combinacion_no_disponible');
  if (modelo.desactivadas.some(d => d.opcionId === opcionId && d.telaId === telaId)) {
    throw new Error('combinacion_no_disponible');
  }
  return { opcion, tela };
}

export function precioCombinacion(modelo, seleccion) {
  const { opcion, tela } = resolver(modelo, seleccion);
  // El precio anterior es el de la misma combinación: también suma el recargo de la tela (Ruling K).
  return {
    precio: opcion.precio + tela.recargo,
    precioAnterior: opcion.precioAnterior != null ? opcion.precioAnterior + tela.recargo : null,
  };
}

export function precioDesde(modelo) {
  let min = null;
  for (const o of modelo.opciones) {
    for (const t of modelo.telas) {
      try {
        const { precio } = precioCombinacion(modelo, { opcionId: o.id, telaId: t.id });
        if (min === null || precio < min) min = precio;
      } catch { /* combinación no disponible: se ignora */ }
    }
  }
  return min;
}

// Precio anterior de la combinación que da el precio "desde" (null si ninguna lo tiene).
export function precioAnteriorDesde(modelo, desde = precioDesde(modelo)) {
  if (desde == null) return null;
  for (const o of modelo.opciones) {
    for (const t of modelo.telas) {
      try {
        const c = precioCombinacion(modelo, { opcionId: o.id, telaId: t.id });
        if (c.precio === desde && c.precioAnterior) return c.precioAnterior;
      } catch { /* combinación no disponible */ }
    }
  }
  return null;
}

export function precioTransferencia(precio, descuentoPct) {
  return Math.round(precio * (1 - descuentoPct / 100));
}

export function formatoPesos(n) {
  return '$' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function textoCuotas(n) {
  return n >= 2 ? `Hasta ${n} cuotas sin interés` : '';
}

export function porcentajeDescuento(precio, precioAnterior) {
  return Math.round((1 - precio / precioAnterior) * 100);
}
