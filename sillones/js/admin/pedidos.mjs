// Pedidos: lista (#pedidos) y detalle (#pedido/<id>).
import { h, vaciar } from './dom.mjs';
import { decir } from './avisos.mjs';
import { formatoPesos } from '../../lib/precio.mjs';
import {
  ETIQUETAS_ESTADO, AVISO_DEVOLUCION, proximoEstado, puedeCancelar, textoAlerta, alertaPendiente, textoConfirmarPago,
  puedeRevertirArrepentimiento, textoConfirmarRevertir,
} from './pedidos-logica.mjs';

const TAMANO_PAGINA = 50;

const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—');
const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const MEDIOS = { tarjeta: 'Tarjeta', transferencia: 'Transferencia' };
const claseEstado = (e) => (['entregado', 'pagado', 'en_fabricacion', 'enviado'].includes(e) ? 'estado--si' : 'estado--no');

// ───────── Lista ─────────
function filaPedido(p) {
  const pendiente = alertaPendiente(p);
  return h('tr', { 'data-pedido': p.numero, class: pendiente ? 'fila--alerta' : null },
    h('td', {}, h('a', { href: `#pedido/${p.id}` }, `#${p.numero}`)),
    h('td', {}, fecha(p.creadoEn)),
    h('td', {}, p.cliente?.nombre ?? '—'),
    h('td', {}, h('span', { class: `estado ${claseEstado(p.estado)}` }, ETIQUETAS_ESTADO[p.estado] ?? p.estado),
      pendiente ? h('div', { class: 'marca-alerta', role: 'note' }, h('strong', {}, '⚠ Revisar: '), textoAlerta(p.alerta)) : null,
      p.alerta && !pendiente ? h('div', { class: 'ayuda' }, `Alerta revisada el ${fecha(p.alertaRevisadaEn)}`) : null),
    h('td', {}, formatoPesos(p.total)),
    h('td', { class: 'acciones' }, h('a', { class: 'btn btn--chico', href: `#pedido/${p.id}` }, 'Ver')));
}

export async function pantallaPedidos(ctx) {
  const { datos, raiz } = ctx;
  const cuerpo = h('tbody');
  const mensaje = h('div', { class: 'mensajes' });
  const masBoton = h('button', { type: 'button', class: 'btn', id: 'ver-mas', hidden: true, onclick: () => cargar(false) }, 'Ver más pedidos');
  const buscar = h('input', { id: 'buscar-pedido', type: 'search', placeholder: 'Número, nombre o email…', 'aria-label': 'Buscar', oninput: () => cargar(true) });
  const estado = h('select', { id: 'filtro-estado', 'aria-label': 'Estado', onchange: () => cargar(true) },
    h('option', { value: 'todos' }, 'Todos los estados'),
    Object.entries(ETIQUETAS_ESTADO).map(([k, v]) => h('option', { value: k }, v)));
  let pagina = 0, token = 0, vistos = 0, enAlertas = new Set();

  // Con filtro o búsqueda activos se ve solo el resultado; sin filtro, las alertas sin revisar van siempre arriba
  // (se piden aparte, así no se esconden en otra página).
  async function cargar(desdeCero) {
    const mio = ++token;
    // La página siguiente se pide sin tocar `pagina`: solo avanza si la carga salió bien (si falla, "Ver más"
    // vuelve a pedir la misma página y no se saltea ninguna).
    const pedida = desdeCero ? 0 : pagina + 1;
    const filtrando = estado.value !== 'todos' || buscar.value.trim() !== '';
    try {
      const [alertas, r] = await Promise.all([
        desdeCero ? (filtrando ? [] : datos.listarAlertasPendientes()) : null,
        datos.listarPedidos({ estado: estado.value, q: buscar.value, pagina: pedida, tamano: TAMANO_PAGINA }),
      ]);
      if (mio !== token) return;
      pagina = pedida;
      if (desdeCero) vistos = 0;
      if (desdeCero) { vaciar(cuerpo); enAlertas = new Set(alertas.map((p) => p.id)); alertas.forEach((p) => cuerpo.append(filaPedido(p))); }
      const resto = r.pedidos.filter((p) => !enAlertas.has(p.id));
      resto.forEach((p) => cuerpo.append(filaPedido(p)));
      vistos += resto.length;
      masBoton.hidden = !r.hayMas;
      cuerpo.querySelector('.vacio')?.closest('tr')?.remove();
      if (!cuerpo.children.length) {
        cuerpo.append(h('tr', {}, h('td', { colspan: 6, class: 'vacio', 'data-vacio': true }, filtrando ? 'No encontramos pedidos con ese filtro.' : 'Todavía no hay pedidos.')));
      }
      decir(mensaje, 'ok', '');
    } catch (err) {
      if (mio === token) decir(mensaje, 'error', ctx.textoError(err));
    }
  }

  vaciar(raiz).append(
    h('div', { class: 'titulo-fila' }, h('h1', {}, 'Pedidos')),
    h('div', { class: 'filtros' }, h('label', { class: 'buscador' }, 'Buscar un pedido', buscar), h('label', {}, 'Estado', estado)),
    mensaje,
    h('div', { class: 'tabla-scroll', id: 'lista-pedidos' },
      h('table', { class: 'tabla' },
        h('thead', {}, h('tr', {}, ['Pedido', 'Fecha', 'Cliente', 'Estado', 'Total', ''].map((t) => h('th', { scope: 'col' }, t)))),
        cuerpo)),
    masBoton);
  await cargar(true);
}

// ───────── Detalle ─────────
export async function pantallaPedido(ctx, id) {
  const { datos, raiz } = ctx;
  let p = await datos.obtenerPedido(id);
  if (!p) {
    vaciar(raiz).append(h('p', { class: 'aviso aviso--error', role: 'alert' }, 'No encontramos ese pedido.'), h('a', { href: '#pedidos' }, 'Volver a la lista'));
    return;
  }
  const mensaje = h('div', { class: 'mensajes' });
  const contenido = h('div', { class: 'editor' });

  async function cambiar(cambios, textoOk, accion = () => datos.actualizarPedido(p.id, cambios)) {
    try {
      p = await accion();
      dibujar();
      decir(mensaje, 'ok', textoOk);
    } catch (err) {
      decir(mensaje, 'error', ctx.textoError(err));
    }
  }
  const avanzar = (sig) => {
    if (sig === 'pagado' && !confirm(textoConfirmarPago(p, formatoPesos(p.total)))) return;
    cambiar({ estado: sig }, `Guardado ✓ El pedido pasó a "${ETIQUETAS_ESTADO[sig]}".`);
  };
  const revisar = () => {
    if (!confirm(`${textoAlerta(p.alerta)}\n\n¿Ya lo revisaste y resolviste? La alerta no se borra: queda anotado que la revisaste vos, con la fecha.`)) return;
    cambiar({ revisarAlerta: p.alerta }, 'Guardado ✓ Marcaste el aviso como revisado.');
  };
  const atender = () => {
    if (!confirm(`¿Marcar como atendido el arrepentimiento ${p.arrepentimiento.codigo}? Queda anotado que lo atendiste vos, con la fecha.`)) return;
    cambiar(null, 'Guardado ✓ Marcaste el arrepentimiento como atendido.', () => datos.atenderArrepentimiento(p.id, p.arrepentimiento.codigo));
  };
  const revertir = () => {
    if (!confirm(textoConfirmarRevertir(p))) return;
    const previo = ETIQUETAS_ESTADO[p.estadoAntesArrepentimiento];
    cambiar(null, `Guardado ✓ Revertiste el arrepentimiento: el pedido volvió a "${previo}".`, () => datos.revertirArrepentimiento(p.id));
  };
  const cancelar = () => {
    if (!confirm(`¿Cancelar el pedido #${p.numero}? Si el cliente ya pagó, después tenés que devolverle el dinero. No se puede deshacer.`)) return;
    cambiar({ estado: 'cancelado' }, 'Guardado ✓ El pedido quedó cancelado.');
  };

  // Solicitud del Botón de Arrepentimiento: datos, atención (quién y cuándo) y, si se cargó por error, revertirla.
  function bloqueArrepentimiento() {
    const a = p.arrepentimiento;
    const arrepentido = p.estado === 'arrepentido';
    return h('div', { class: 'aviso aviso--ok', 'data-arrepentimiento': true },
      h('p', {}, 'El cliente usó el Botón de Arrepentimiento. Código: ', h('strong', {}, a?.codigo ?? '(sin código)')),
      a?.fueraDePlazo ? h('p', {}, 'Lo pidió fuera del plazo de 10 días desde la entrega: hay que analizar el caso.') : null,
      a?.motivo ? h('p', {}, `Motivo: ${a.motivo}`) : null,
      arrepentido ? h('p', {}, h('strong', {}, AVISO_DEVOLUCION)) : null,
      p.arrepentimientoRevertidoEn ? h('p', { 'data-arrepentimiento-revertido': true },
        `Arrepentimiento revertido el ${fechaHora(p.arrepentimientoRevertidoEn)}${p.arrepentimientoRevertidoPor ? ` por ${p.arrepentimientoRevertidoPor}` : ''}.`) : null,
      a?.atendido ? h('p', { class: 'ayuda', 'data-arrepentimiento-atendido': true },
        `Atendido el ${fechaHora(a.atendidoEn)}${a.atendidoPor ? ` por ${a.atendidoPor}` : ''}.`) : null,
      h('div', { class: 'barra-acciones' },
        a && !a.atendido ? h('button', { type: 'button', class: 'btn btn--chico', onclick: atender }, 'Marcar como atendido') : null,
        puedeRevertirArrepentimiento(p) ? h('button', { type: 'button', class: 'btn btn--chico btn--peligro', onclick: revertir },
          `Revertir el arrepentimiento (vuelve a "${ETIQUETAS_ESTADO[p.estadoAntesArrepentimiento]}")`) : null));
  }

  function fila(k, v) { return h('div', { class: 'dato' }, h('dt', {}, k), h('dd', {}, v ?? '—')); }

  function dibujar() {
    const sig = proximoEstado(p.estado);
    const c = p.cliente ?? {}, e = p.entrega ?? {};
    vaciar(contenido).append(
      alertaPendiente(p) ? h('div', { class: 'aviso aviso--error marca-alerta', role: 'alert', 'data-alerta': p.alerta },
        h('strong', {}, '⚠ Revisar este pedido. '), textoAlerta(p.alerta), ' ',
        h('button', { type: 'button', class: 'btn btn--chico', onclick: revisar }, 'Ya lo revisé')) : null,
      p.alerta && p.alertaRevisadaEn ? h('div', { class: 'aviso', 'data-alerta-revisada': p.alerta },
        `Alerta revisada el ${fechaHora(p.alertaRevisadaEn)}${p.alertaRevisadaPor ? ` por ${p.alertaRevisadaPor}` : ''}. Era: ${textoAlerta(p.alerta)}`) : null,
      p.estado === 'arrepentido' || p.arrepentimiento ? bloqueArrepentimiento() : null,
      h('section', { class: 'bloque' },
        h('h2', {}, 'Estado'),
        h('p', {}, h('span', { class: `estado ${claseEstado(p.estado)}`, 'data-estado': p.estado }, ETIQUETAS_ESTADO[p.estado] ?? p.estado),
          p.entregadoEn ? h('span', { class: 'ayuda', 'data-entregado': p.entregadoEn }, ` Entregado el ${fechaHora(p.entregadoEn)}`) : null),
        p.pagoManualEn ? h('p', { class: 'ayuda', 'data-pago-manual': true }, `Pago marcado a mano el ${fechaHora(p.pagoManualEn)}${p.pagoManualPor ? ` por ${p.pagoManualPor}` : ''}.`) : null,
        h('div', { class: 'barra-acciones barra-acciones--fija' },
          sig ? h('button', { type: 'button', class: 'btn btn--primario', onclick: () => avanzar(sig) }, `Pasar a ${ETIQUETAS_ESTADO[sig]}`) : null,
          puedeCancelar(p.estado) ? h('button', { type: 'button', class: 'btn btn--peligro', onclick: cancelar }, 'Cancelar pedido') : null),
        !sig && !puedeCancelar(p.estado) ? h('p', { class: 'ayuda' }, 'Este pedido ya no tiene más pasos.') : h('p', { class: 'ayuda' }, 'El estado avanza de a un paso: pendiente de pago, pagado, en fabricación, enviado y entregado.')),
      h('section', { class: 'bloque' },
        h('h2', {}, 'Cliente'),
        h('dl', { class: 'datos' },
          fila('Nombre', c.nombre), fila('Email', c.email ? h('a', { href: `mailto:${c.email}` }, c.email) : null), fila('Teléfono', c.telefono),
          fila('Documento', c.documento), c.facturaA ? fila('Factura A', `CUIT ${c.cuit ?? '—'} · ${c.condicionIva ?? ''}`) : null)),
      h('section', { class: 'bloque' },
        h('h2', {}, 'Entrega'),
        h('dl', { class: 'datos' },
          e.tipo === 'retiro' ? fila('Entrega', 'Retira en el local') : [fila('Entrega', 'A domicilio'), fila('Dirección', e.direccion), fila('Código postal', e.cp)])),
      h('section', { class: 'bloque' },
        h('h2', {}, 'Productos'),
        h('div', { class: 'tabla-scroll' }, h('table', { class: 'tabla' },
          h('thead', {}, h('tr', {}, ['Producto', 'Cantidad', 'Precio'].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', {}, (p.items ?? []).map((it) => h('tr', {}, h('td', {}, it.descripcion ?? it.modeloSlug), h('td', {}, it.cantidad), h('td', {}, formatoPesos(it.precioUnit))))))),
        h('dl', { class: 'datos' },
          fila('Subtotal', formatoPesos(p.subtotal)), fila('Envío', formatoPesos(p.envio)),
          p.descuento ? fila('Descuento por transferencia', `− ${formatoPesos(p.descuento)}`) : null,
          h('div', { class: 'dato dato--total' }, h('dt', {}, 'Total'), h('dd', {}, formatoPesos(p.total))),
          fila('Medio de pago', MEDIOS[p.medio] ?? p.medio), fila('Referencia de pago', p.pagoRef))));
  }

  vaciar(raiz).append(
    h('p', { class: 'migas' }, h('a', { href: '#pedidos' }, 'Pedidos'), ` › #${p.numero}`),
    h('h1', {}, `Pedido #${p.numero}`),
    h('p', { class: 'ayuda' }, `Hecho el ${fechaHora(p.creadoEn)}`),
    mensaje, contenido);
  dibujar();
}
