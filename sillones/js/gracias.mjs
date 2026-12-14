// Página de gracias. En modo demostración no se cobró nada. (Task 11 la extiende con el estado del pago.)
import { montarLayout } from './layout.mjs';
import { crearCarrito } from '../lib/carrito.mjs';

export async function iniciar() {
  await montarLayout({ titulo: 'Gracias' });
  const cont = document.getElementById('gracias');
  const demo = new URLSearchParams(location.search).get('demo') === '1';
  cont.replaceChildren();
  const h = document.createElement('h1'); h.textContent = 'Gracias por tu compra';
  cont.append(h);
  if (demo) {
    const p = document.createElement('p'); p.className = 'gracias__demo'; p.dataset.demo = '';
    p.textContent = 'Modo demostración: no se cobró nada';
    cont.append(p);
    crearCarrito(globalThis.localStorage).vaciar();
  }
  const a = document.createElement('a'); a.className = 'boton boton--claro'; a.href = 'productos.html'; a.textContent = 'Seguir mirando productos';
  cont.append(a);
}
