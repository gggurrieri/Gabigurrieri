// Pedidos: lista (#pedidos) y detalle (#pedido/<id>).
import { h, vaciar } from './dom.mjs';
import { decir } from './avisos.mjs';
import { formatoPesos } from '../../lib/precio.mjs';
import {
  ETIQUETAS_ESTADO, AVISO_DEVOLUCION, proximoEstado, puedeCancelar, textoAlerta, ordenarPedidos, filtrarPedidos,
} from './pedidos-logica.mjs';

const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—');
const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const MEDIOS = { tarjeta: 'Tarjeta', transferencia: 'Transferencia' };
const claseEstado = (e) => (['entregado', 'pagado', 'en_fabricacion', 'enviado'].includes(e) ? 'estado--si' : 'estado--no');

// ───────── Lista ─────────
export async function pantallaPedidos(ctx) {
  const { datos, raiz } = ctx;
  const pedidos = ordenarPedidos(await datos.listarPedidos());
  const cuerpo = h('tbody');
  const buscar = h('input', { id: 'buscar-pedido', type: 'search', placeholder: 'Número, nombre o email…', 'aria-label': 'Buscar', oninput: dibujar });
  const estado = h('select', { id: 'filtro-estado', 'aria-label': 'Estado', onchange: dibujar },
    h('option', { value: 'todos' }, 'Todos los estados'),
    Object.entries(ETIQUETAS_ESTADO).map(([k, v]) => h('option', { value: k }, v)));

  function dibujar() {
    vaciar(cuerpo);
    const visibles = filtrarPedidos(pedidos, { estado: estado.value, q: buscar.value });
    for (const p of visibles) {
      cuerpo.append(h('tr', { 'data-pedido': p.numero, class: p.alerta ? 'fila--alerta' : null },
        h('td', {}, h('a', { href: `#pedido/${p.id}` }, `#${p.numero}`)),
        h('td', {}, fecha(p.creadoEn)),
        h('td', {}, p.cliente?.nombre ?? '—'),
        h('td', {}, h('span', { class: `estado ${claseEstado(p.estado)}` }, ETIQUETAS_ESTADO[p.estado] ?? p.estado),
          p.alerta ? h('div', { class: 'marca-alerta', role: 'note' }, h('strong', {}, '⚠ Revisar: '), textoAlerta(p.alerta)) : null),
        h('td', {}, formatoPesos(p.total)),
        h('td', { class: 'acciones' }, h('a', { class: 'btn btn--chico', href: `#pedido/${p.id}` }, 'Ver'))));
    }
    if (!visibles.length) {
      cuerpo.append(h('tr', {}, h('td', { colspan: 6, class: 'vacio' },
        pedidos.length ? 'No encontramos pedidos con ese filtro.' : 'Todavía no hay pedidos.')));
    }
  }

  vaciar(raiz).append(
    h('div', { class: 'titulo-fila' }, h('h1', {}, 'Pedidos')),
    h('div', { class: 'filtros' }, h('label', { class: 'buscador' }, 'Buscar un pedido', buscar), h('label', {}, 'Estado', estado)),
    h('div', { class: 'tabla-scroll' },
      h('table', { class: 'tabla' },
        h('thead', {}, h('tr', {}, ['Pedido', 'Fecha', 'Cliente', 'Estado', 'Total', ''].map((t) => h('th', { scope: 'col' }, t)))),
        cuerpo)));
  dibujar();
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

  async function cambiar(cambios, textoOk) {
    try {
      p = await datos.actualizarPedido(p.id, cambios);
      dibujar();
      decir(mensaje, 'ok', textoOk);
    } catch (err) {
      decir(mensaje, 'error', ctx.textoError(err));
    }
  }
  const avanzar = (sig) => cambiar({ estado: sig }, `Guardado ✓ El pedido pasó a "${ETIQUETAS_ESTADO[sig]}".`);
  const cancelar = () => {
    if (!confirm(`¿Cancelar el pedido #${p.numero}? Si el cliente ya pagó, después tenés que devolverle el dinero. No se puede deshacer.`)) return;
    cambiar({ estado: 'cancelado' }, 'Guardado ✓ El pedido quedó cancelado.');
  };

  function fila(k, v) { return h('div', { class: 'dato' }, h('dt', {}, k), h('dd', {}, v ?? '—')); }

  function dibujar() {
    const sig = proximoEstado(p.estado);
    const c = p.cliente ?? {}, e = p.entrega ?? {};
    vaciar(contenido).append(
      p.alerta ? h('div', { class: 'aviso aviso--error marca-alerta', role: 'alert', 'data-alerta': p.alerta },
        h('strong', {}, '⚠ Revisar este pedido. '), textoAlerta(p.alerta), ' ',
        h('button', { type: 'button', class: 'btn btn--chico', onclick: () => cambiar({ alerta: null }, 'Guardado ✓ Marcaste el aviso como revisado.') }, 'Ya lo revisé')) : null,
      p.estado === 'arrepentido' ? h('div', { class: 'aviso aviso--ok', 'data-arrepentimiento': true },
        h('p', {}, 'El cliente usó el Botón de Arrepentimiento. Código: ', h('strong', {}, p.arrepentimiento?.codigo ?? '(sin código)')),
        p.arrepentimiento?.fueraDePlazo ? h('p', {}, 'Lo pidió fuera del plazo de 10 días: hay que analizar el caso.') : null,
        p.arrepentimiento?.motivo ? h('p', {}, `Motivo: ${p.arrepentimiento.motivo}`) : null,
        h('p', {}, h('strong', {}, AVISO_DEVOLUCION))) : null,
      h('section', { class: 'bloque' },
        h('h2', {}, 'Estado'),
        h('p', {}, h('span', { class: `estado ${claseEstado(p.estado)}`, 'data-estado': p.estado }, ETIQUETAS_ESTADO[p.estado] ?? p.estado),
          p.entregadoEn ? h('span', { class: 'ayuda', 'data-entregado': p.entregadoEn }, ` Entregado el ${fechaHora(p.entregadoEn)}`) : null),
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
