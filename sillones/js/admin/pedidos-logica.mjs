// Reglas puras de la pantalla de pedidos del panel: transiciones manuales, alertas en lenguaje simple,
// orden y filtros. La máquina de pago automática (webhook) vive en lib/pedido.mjs y no se toca desde acá.

export const ETIQUETAS_ESTADO = {
  pendiente_pago: 'Pendiente de pago',
  pagado: 'Pagado',
  en_fabricacion: 'En fabricación',
  enviado: 'Enviado',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
  arrepentido: 'Arrepentido',
};

const SECUENCIA = ['pendiente_pago', 'pagado', 'en_fabricacion', 'enviado', 'entregado'];

export const AVISO_DEVOLUCION = 'Devolver el dinero desde el panel de Nave o por transferencia';

// Siguiente paso de la secuencia, o null si el pedido ya terminó (entregado, cancelado, arrepentido).
export function proximoEstado(estado) {
  const i = SECUENCIA.indexOf(estado);
  return i >= 0 && i < SECUENCIA.length - 1 ? SECUENCIA[i + 1] : null;
}
// Se puede cancelar mientras el pedido está en curso (todavía no entregado).
export const puedeCancelar = (estado) => SECUENCIA.indexOf(estado) >= 0 && estado !== 'entregado';

export function transicionesPermitidas(estado) {
  const sig = proximoEstado(estado);
  return [sig, puedeCancelar(estado) ? 'cancelado' : null].filter(Boolean);
}
export const esTransicionValida = (de, a) => transicionesPermitidas(de).includes(a);

// Arrepentimiento cargado por error: vuelve al estado que tenía antes (guardado por el servidor al aplicarlo).
// Solo si ese estado es uno de la secuencia (en curso o entregado).
export const puedeRevertirArrepentimiento = (p) => p.estado === 'arrepentido' && SECUENCIA.includes(p.estadoAntesArrepentimiento);

export function textoConfirmarRevertir(p) {
  const codigo = p.arrepentimiento?.codigo ? ` (código ${p.arrepentimiento.codigo})` : '';
  return `¿Revertir el arrepentimiento del pedido #${p.numero}${codigo}? El pedido vuelve a "${ETIQUETAS_ESTADO[p.estadoAntesArrepentimiento] ?? p.estadoAntesArrepentimiento}".`
    + '\n\nHacelo solo si se cargó por error o el cliente desistió. La solicitud no se borra y queda anotado que lo revertiste vos, con la fecha.';
}

const TEXTOS_ALERTA = {
  monto_distinto: 'El monto que informó el pago no coincide con el total del pedido. Revisá el cobro antes de fabricar.',
  pago_en_pedido_cancelado: 'Llegó un pago de un pedido que ya estaba cancelado o con arrepentimiento. Hay que devolverle el dinero al cliente.',
  pago_duplicado: 'Llegó un segundo pago de este pedido, que ya estaba pagado. Hay que devolver el dinero de uno de los dos.',
  pago_no_iniciado: 'No se pudo iniciar el cobro y el pedido se canceló solo. No hace falta hacer nada.',
};
export function textoAlerta(codigo) {
  if (!codigo) return '';
  return TEXTOS_ALERTA[codigo] ?? `Aviso del sistema: ${codigo}. Revisá este pedido.`;
}

// Alerta que todavía nadie revisó (las revisadas se conservan pero ya no llaman la atención).
export const alertaPendiente = (p) => !!p.alerta && !p.alertaRevisadaEn;

export const AVISO_TARJETA = 'Los pagos con tarjeta se confirman solos cuando Nave avisa; marcalo a mano solo si verificaste el cobro.';

// Texto del confirm() antes de marcar un pedido como pagado a mano. `total` ya viene formateado.
export function textoConfirmarPago(p, totalTexto) {
  return `¿Confirmás que recibiste ${totalTexto} del pedido #${p.numero}?`
    + (p.medio === 'tarjeta' ? `\n\n${AVISO_TARJETA}` : '');
}

// Con alerta sin revisar primero; dentro de cada grupo, el más nuevo arriba.
export function ordenarPedidos(pedidos) {
  return pedidos.slice().sort((a, b) =>
    (alertaPendiente(b) ? 1 : 0) - (alertaPendiente(a) ? 1 : 0) || String(b.creadoEn).localeCompare(String(a.creadoEn)) || b.numero - a.numero);
}

const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// `estado` ('todos' o vacío = sin filtro); `q` busca en número, nombre y email.
export function filtrarPedidos(pedidos, { estado = 'todos', q = '' } = {}) {
  const t = sinTildes(q.trim()).replace(/^#/, '');
  return pedidos.filter((p) => {
    if (estado && estado !== 'todos' && p.estado !== estado) return false;
    if (!t) return true;
    return String(p.numero).includes(t) || sinTildes(p.cliente?.nombre).includes(t) || sinTildes(p.cliente?.email).includes(t);
  });
}
