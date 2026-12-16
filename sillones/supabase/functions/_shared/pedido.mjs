// Recálculo del pedido y estado de pago. Montos en pesos enteros. Módulo puro, compartido con el servidor.
// El servidor usa SOLO los precios de `modelos`; nada de lo que traiga el cliente define el monto.
import { precioCombinacion, precioTransferencia } from './precio.mjs';
import { cotizarEnvio } from './envio.mjs';

const MAX_CANTIDAD = 5;

export function recalcularPedido({ items, modelos, zonas, config, entrega, medio }) {
  if (!Array.isArray(items) || items.length === 0) throw new Error('carrito_vacio');

  if (medio !== 'tarjeta' && medio !== 'transferencia') throw new Error('medio_invalido');
  if (entrega?.tipo !== 'domicilio' && entrega?.tipo !== 'retiro') throw new Error('entrega_invalida');
  if (medio === 'transferencia' && !Number.isFinite(config?.descuento_transferencia_pct)) throw new Error('config_invalida');

  // Líneas idénticas se fusionan antes de valorar; la cantidad total también va de 1 a 5.
  const fusionados = [];
  for (const it of items) {
    const prev = fusionados.find(f => f.modeloSlug === it.modeloSlug && f.opcionId === it.opcionId
      && f.telaId === it.telaId && (f.orientacion ?? null) === (it.orientacion ?? null));
    if (prev && Number.isInteger(prev.cantidad) && Number.isInteger(it.cantidad)) prev.cantidad += it.cantidad;
    else fusionados.push({ ...it });
  }

  const calculados = fusionados.map(it => {
    const modelo = modelos.find(m => m.slug === it.modeloSlug);
    if (!modelo || !modelo.publicado) throw new Error('producto_no_disponible');
    if (!Number.isInteger(it.cantidad) || it.cantidad < 1 || it.cantidad > MAX_CANTIDAD) throw new Error('cantidad_invalida');
    let orientacion = null;
    if (modelo.tieneOrientacion) {
      if (it.orientacion !== 'izquierda' && it.orientacion !== 'derecha') throw new Error('orientacion_requerida');
      orientacion = it.orientacion;
    }
    const { precio } = precioCombinacion(modelo, { opcionId: it.opcionId, telaId: it.telaId });
    const opcion = modelo.opciones.find(o => o.id === it.opcionId);
    const tela = modelo.telas.find(t => t.id === it.telaId);
    const cuerpos = `${opcion.cuerpos} ${opcion.cuerpos === 1 ? 'cuerpo' : 'cuerpos'}`;
    const descripcion = [modelo.nombre, cuerpos, tela.nombre, orientacion].filter(Boolean).join(' · ');
    return {
      modeloSlug: it.modeloSlug, opcionId: it.opcionId, telaId: it.telaId,
      orientacion, cantidad: it.cantidad, precioUnit: precio, descripcion,
    };
  });

  const subtotal = calculados.reduce((a, c) => a + c.precioUnit * c.cantidad, 0);

  let envio = 0;
  if (entrega?.tipo === 'retiro') {
    if (!config?.retiro_habilitado) throw new Error('retiro_no_habilitado');
  } else {
    const c = cotizarEnvio(entrega?.cp, zonas);
    if (c.tipo === 'cp_invalido') throw new Error('cp_invalido');
    if (c.tipo === 'fuera_de_zona') throw new Error('envio_fuera_de_zona');
    envio = c.zona.costo;
  }

  const descuento = medio === 'transferencia'
    ? subtotal - precioTransferencia(subtotal, config.descuento_transferencia_pct)
    : 0;
  return { items: calculados, subtotal, envio, descuento, total: subtotal - descuento + envio };
}

// Estados de un pedido ya cobrado (el panel avanza de pagado a en_fabricacion, enviado y entregado).
export const ESTADOS_PAGADOS = ['pagado', 'en_fabricacion', 'enviado', 'entregado'];

// El aviso es del MISMO pago que ya pagó el pedido: aprobado, por el total, con la referencia que lo pagó
// (o, si el panel lo marcó pagado a mano antes del aviso, con la referencia del propio pedido).
// Reaplicarlo es idempotente: no es un segundo pago.
export function esMismoPago(pedido, evento) {
  if (evento.resultado !== 'aprobado' || !evento.pagoRef || evento.monto !== pedido.total) return false;
  if (!ESTADOS_PAGADOS.includes(pedido.estado)) return false;
  return evento.pagoRef === (pedido.pago_ref_aprobado ?? pedido.pago_ref);
}

// Decide qué hacer con un aviso de pago. Un pago se aplica una sola vez y un rechazo tardío no despaga.
// Solo pendiente_pago pasa a pagado; el mismo pago repetido no cambia nada (esMismoPago) y un segundo
// aprobado en otro estado genera alerta y no cambia nada.
export function aplicarNotificacion(pedido, evento, yaProcesado) {
  if (yaProcesado) return { procesar: false, estado: pedido.estado, alerta: null };
  const igual = { procesar: true, estado: pedido.estado, alerta: null };
  if (evento.resultado !== 'aprobado') return igual;
  if (pedido.estado === 'cancelado' || pedido.estado === 'arrepentido') return { ...igual, alerta: 'pago_en_pedido_cancelado' };
  if (esMismoPago(pedido, evento)) return igual;
  if (pedido.estado !== 'pendiente_pago') return { ...igual, alerta: 'pago_duplicado' };
  if (evento.monto !== pedido.total) return { ...igual, alerta: 'monto_distinto' };
  return { procesar: true, estado: 'pagado', alerta: null };
}
