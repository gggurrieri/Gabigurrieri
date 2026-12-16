// Página de gracias. En modo demostración no se cobró nada.
// Con ?numero=&token= consulta estado-pedido cada 3 s durante 60 s como máximo y muestra el resultado.
import { montarLayout } from './layout.mjs';
import { crearCarrito } from '../lib/carrito.mjs';
import { formatoPesos } from '../lib/precio.mjs';

const INTERVALO_MS = 3000;
const LIMITE_MS = 60000;
const ESTADOS_PAGADOS = ['pagado', 'en_fabricacion', 'enviado', 'entregado'];

function nodo(tag, clase, texto) {
  const n = document.createElement(tag);
  if (clase) n.className = clase;
  if (texto != null) n.textContent = texto;
  return n;
}
const enlace = (texto, href, clase = 'boton') => Object.assign(nodo('a', clase, texto), { href });
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export async function iniciar() {
  const { datos } = await montarLayout({ titulo: 'Gracias' });
  const cont = document.getElementById('gracias');
  const q = new URLSearchParams(location.search);
  const numero = q.get('numero');
  const token = q.get('token');
  cont.replaceChildren();

  if (numero && token && typeof datos.estadoPedido === 'function') {
    await seguirPedido(cont, datos, numero, token);
    return;
  }

  cont.append(nodo('h1', null, 'Gracias por tu compra'));
  if (q.get('demo') === '1') {
    const p = nodo('p', 'gracias__demo', 'Modo demostración: no se cobró nada'); p.dataset.demo = '';
    cont.append(p);
    crearCarrito(globalThis.localStorage).vaciar();
  }
  cont.append(enlace('Seguir mirando productos', 'productos.html', 'boton boton--claro'));
}

async function seguirPedido(cont, datos, numero, token) {
  const mostrar = (estado, ...hijos) => {
    cont.dataset.estado = estado;
    cont.replaceChildren(...hijos);
  };
  mostrar('verificando', nodo('h1', null, 'Estamos verificando tu pago'), nodo('p', 'gracias__nota', `Pedido #${numero}. Esto puede tardar unos segundos.`));

  const inicio = Date.now();
  for (;;) {
    let r = null;
    try { r = await datos.estadoPedido(numero, token); } catch { r = null; } // error de red: se reintenta

    if (r?.status === 404) {
      mostrar('no_encontrado', nodo('h1', null, 'No encontramos tu pedido'),
        nodo('p', null, 'Revisá el enlace o escribinos por WhatsApp.'), enlace('Ver productos', 'productos.html', 'boton boton--claro'));
      return;
    }
    const p = r?.status === 200 ? r.cuerpo : null;
    if (p && ESTADOS_PAGADOS.includes(p.estado)) {
      crearCarrito(globalThis.localStorage).vaciar();
      mostrar('pagado', nodo('h1', null, `¡Pago aprobado! Pedido #${numero}`),
        nodo('p', null, `${p.medio === 'tarjeta' ? 'Te mandamos la confirmación por email. ' : ''}`
          + 'Desde DEM te vamos a contactar por WhatsApp o por email para coordinar la entrega.'),
        enlace('Seguir mirando productos', 'productos.html', 'boton boton--claro'));
      return;
    }
    if (p && (p.estado === 'cancelado' || p.estado === 'arrepentido')) {
      mostrar('cancelado', nodo('h1', null, `Pedido #${numero} cancelado`),
        nodo('p', null, 'Si tenés dudas, escribinos por WhatsApp.'), enlace('Ver productos', 'productos.html', 'boton boton--claro'));
      return;
    }
    if (p && p.medio === 'transferencia') {
      const datosTransf = nodo('div', 'gracias__transferencia'); datosTransf.dataset.transferencia = '';
      datosTransf.append(
        nodo('p', null, `Total a transferir: ${formatoPesos(p.total)}`),
        nodo('p', null, `CBU/alias: ${p.cbuAlias ?? ''}`),
      );
      mostrar('transferencia', nodo('h1', null, `Pedido #${numero} recibido`),
        nodo('p', null, 'Para confirmarlo, hacé la transferencia con estos datos:'), datosTransf,
        nodo('p', 'gracias__nota', 'Cuando la recibamos, desde DEM te contactamos por WhatsApp o por email para coordinar la fabricación y la entrega.'));
      return;
    }
    if (p && p.resultadoPago === 'rechazado') {
      // El carrito sigue intacto (solo se vacía con el pago aprobado): reintentar vuelve al checkout con él.
      mostrar('rechazado', nodo('h1', null, 'El pago no se aprobó'),
        nodo('p', null, `Pedido #${numero}. Podés intentar de nuevo con otra tarjeta.`),
        enlace('Reintentar', 'checkout.html'));
      return;
    }

    const transcurrido = Date.now() - inicio;
    if (transcurrido >= LIMITE_MS) {
      mostrar('confirmando', nodo('h1', null, `Pedido #${numero}`),
        nodo('p', null, 'Estamos confirmando tu pago. Cuando se apruebe, te llega la confirmación por email.'),
        enlace('Seguir mirando productos', 'productos.html', 'boton boton--claro'));
      return;
    }
    await esperar(Math.min(INTERVALO_MS, LIMITE_MS - transcurrido));
  }
}
