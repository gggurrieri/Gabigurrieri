// Página del carrito: ítems con foto, combinación, precio, cantidad y quitar.
import { montarLayout } from './layout.mjs';
import { crearCarrito, revisarCarrito, resumenCompra, CANTIDAD_MAX, CLAVE_CARRITO } from '../lib/carrito.mjs';
import { formatoPesos } from '../lib/precio.mjs';

export function el(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto != null) e.textContent = texto;
  return e;
}

const cuerpos = (n) => (n === 1 ? '1 cuerpo' : `${n} cuerpos`);

// Texto "3 cuerpos · Pana gris · Orientación izquierda" y foto del modelo para un ítem.
export function describirItem(item, modelo, datos) {
  if (!modelo) return { nombre: item.modeloSlug, detalle: '', foto: null };
  const o = modelo.opciones.find((x) => x.id === item.opcionId);
  const t = modelo.telas.find((x) => x.id === item.telaId);
  const partes = [o ? cuerpos(o.cuerpos) : null, t?.nombre, item.orientacion ? `Orientación ${item.orientacion}` : null].filter(Boolean);
  const fotos = modelo.fotos ?? [];
  const f = fotos.find((x) => x.telaId === item.telaId) ?? fotos.find((x) => x.esPortada) ?? fotos[0];
  return { nombre: modelo.nombre, detalle: partes.join(' · '), foto: f ? datos.urlFoto(f.path) : null };
}

export async function iniciar() {
  const { datos } = await montarLayout({ titulo: 'Carrito' });
  const cont = document.getElementById('carrito');
  const carrito = crearCarrito(globalThis.localStorage);
  const modelos = await datos.listarModelos();

  function pintar() {
    const items = carrito.items();
    cont.replaceChildren();
    if (!items.length) {
      const vacio = el('div', 'carrito__vacio');
      vacio.append(el('p', null, 'Tu carrito está vacío'), Object.assign(el('a', 'boton', 'Ver productos'), { href: 'productos.html' }));
      cont.append(vacio);
      return;
    }
    const revisados = revisarCarrito(items, modelos);
    const lista = el('ul', 'carrito__lista');
    revisados.forEach((r, i) => {
      const modelo = modelos.find((m) => m.slug === r.item.modeloSlug);
      const d = describirItem(r.item, modelo, datos);
      const li = el('li', 'carrito__item' + (r.disponible ? '' : ' carrito__item--no'));
      li.dataset.item = String(i);
      if (d.foto) { const img = el('img'); img.src = d.foto; img.alt = ''; img.width = 88; img.height = 88; li.append(img); } else li.append(el('div', 'carrito__sinfoto'));
      const info = el('div', 'carrito__info');
      info.append(el('h2', null, d.nombre), el('p', 'carrito__detalle', d.detalle));
      if (r.disponible) {
        info.append(el('p', 'carrito__precio', formatoPesos(r.precio)));
        const paso = el('div', 'carrito__cantidad');
        const menos = el('button', 'carrito__paso', '−'); menos.type = 'button'; menos.setAttribute('aria-label', 'Menos');
        const mas = el('button', 'carrito__paso', '+'); mas.type = 'button'; mas.setAttribute('aria-label', 'Más');
        menos.disabled = r.item.cantidad <= 1; mas.disabled = r.item.cantidad >= CANTIDAD_MAX;
        menos.addEventListener('click', () => { carrito.cambiarCantidad(i, r.item.cantidad - 1); });
        mas.addEventListener('click', () => { carrito.cambiarCantidad(i, r.item.cantidad + 1); });
        const n = el('span', 'carrito__n', String(r.item.cantidad)); n.setAttribute('aria-label', `Cantidad: ${r.item.cantidad}`);
        paso.append(menos, n, mas);
        info.append(paso);
      } else {
        info.append(el('p', 'carrito__aviso', 'Ya no está disponible'));
      }
      const quitar = el('button', 'carrito__quitar', 'Quitar'); quitar.type = 'button';
      quitar.addEventListener('click', () => { carrito.quitar(i); });
      info.append(quitar);
      li.append(info);
      lista.append(li);
    });
    const hayNoDisp = revisados.some((r) => !r.disponible);
    const { subtotal } = resumenCompra({ revisados, medio: 'tarjeta', envio: 0, descuentoPct: 0 });
    const resumen = el('div', 'carrito__resumen');
    const fila = el('p', 'carrito__subtotal');
    const sub = el('strong', null, formatoPesos(subtotal)); sub.dataset.subtotal = '';
    fila.append('Subtotal ', sub);
    resumen.append(fila, el('p', 'carrito__nota', 'El envío y el medio de pago se eligen en el siguiente paso.'));
    const ir = el('a', 'boton', 'Ir a pagar'); ir.href = 'checkout.html'; ir.dataset.irPagar = '';
    if (hayNoDisp || subtotal <= 0) {
      ir.setAttribute('aria-disabled', 'true'); ir.removeAttribute('href'); ir.setAttribute('role', 'link');
      resumen.append(ir);
      if (hayNoDisp) resumen.append(el('p', 'carrito__aviso', 'Quitá los productos que ya no están disponibles para continuar.'));
    } else resumen.append(ir);
    cont.append(lista, resumen);
  }
  pintar();
  window.addEventListener('carrito:cambio', pintar);
  window.addEventListener('storage', (e) => { if (!e.key || e.key === CLAVE_CARRITO) pintar(); });
}
