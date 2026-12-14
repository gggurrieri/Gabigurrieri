// Página de catálogo: grilla con filtros y orden reflejados en la URL.
import { montarLayout } from './layout.mjs';
import { precioDesde, precioCombinacion, precioTransferencia, textoCuotas, porcentajeDescuento, formatoPesos } from '../lib/precio.mjs';
import { filtrarModelos, ordenarModelos, leerFiltros, filtrosAQuery, valoresDisponibles } from '../lib/catalogo-filtros.mjs';

const ETIQUETA_TIPO = { sofa: 'Sofás', sillon: 'Sillones', esquinero: 'Esquineros', puff: 'Puffs' };
const etiquetaTipo = (t) => ETIQUETA_TIPO[t] ?? (t.charAt(0).toUpperCase() + t.slice(1));

function portada(modelo, datos) {
  const fotos = modelo.fotos ?? [];
  const f = fotos.find((x) => x.esPortada) ?? fotos[0];
  return f ? datos.urlFoto(f.path) : null;
}

// Precio anterior de la combinación que da el precio "desde".
function precioAnteriorDesde(modelo, desde) {
  for (const o of modelo.opciones) {
    for (const t of modelo.telas) {
      try {
        const c = precioCombinacion(modelo, { opcionId: o.id, telaId: t.id });
        if (c.precio === desde && c.precioAnterior) return c.precioAnterior;
      } catch { /* no disponible */ }
    }
  }
  return null;
}

function el(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto != null) e.textContent = texto;
  return e;
}

function tarjeta(m, datos, config) {
  const desde = precioDesde(m);
  const anterior = precioAnteriorDesde(m, desde);
  const li = el('li');
  li.dataset.producto = m.slug;
  const a = el('a', 'tarjeta');
  a.href = `producto.html?m=${encodeURIComponent(m.slug)}`;
  const marco = el('div', 'tarjeta__foto');
  const url = portada(m, datos);
  if (url) {
    const img = document.createElement('img');
    img.src = url; img.alt = m.nombre; img.loading = 'lazy';
    marco.append(img);
  }
  if (anterior && anterior > desde) {
    marco.append(el('span', 'tarjeta__badge', `${porcentajeDescuento(desde, anterior)}% OFF`));
  }
  a.append(marco, el('h3', 'tarjeta__nombre', m.nombre));
  const precio = el('p', 'tarjeta__precio', `Desde ${formatoPesos(desde)}`);
  if (anterior && anterior > desde) {
    const t = el('s', 'tarjeta__anterior', formatoPesos(anterior));
    precio.append(' ', t);
  }
  a.append(precio);
  const cuotas = textoCuotas(config.cuotas_sin_interes ?? 0);
  if (cuotas) a.append(el('p', 'tarjeta__extra', cuotas));
  if (config.descuento_transferencia_pct > 0) {
    a.append(el('p', 'tarjeta__extra', `${formatoPesos(precioTransferencia(desde, config.descuento_transferencia_pct))} por transferencia`));
  }
  li.append(a);
  return li;
}

function llenarSelect(select, valores, etiqueta = String) {
  for (const v of valores) {
    const o = document.createElement('option');
    o.value = String(v); o.textContent = etiqueta(v);
    select.append(o);
  }
}

export async function iniciar() {
  const { datos, config } = await montarLayout({ titulo: 'Productos' });
  const todos = (await datos.listarModelos()).filter((m) => precioDesde(m) != null);

  const form = document.getElementById('filtros-panel');
  const orden = document.getElementById('orden');
  const boton = document.getElementById('filtrar-boton');
  const grilla = document.getElementById('grilla');
  const contador = document.querySelector('[data-contador]');
  const vacio = document.querySelector('[data-vacio]');

  const disp = valoresDisponibles(todos);
  llenarSelect(form.elements.tipo, disp.tipos, etiquetaTipo);
  llenarSelect(form.elements.cuerpos, disp.cuerpos, (n) => (n === 1 ? '1 cuerpo' : `${n} cuerpos`));
  llenarSelect(form.elements.material, disp.materiales);

  // Estado inicial desde la URL (se conservan otros parámetros, como demo=1).
  const inicial = leerFiltros(location.search);
  form.elements.tipo.value = inicial.tipo ?? '';
  form.elements.cuerpos.value = inicial.cuerpos ?? '';
  form.elements.material.value = inicial.material ?? '';
  form.elements.precioMin.value = inicial.precioMin ?? '';
  form.elements.precioMax.value = inicial.precioMax ?? '';
  orden.value = inicial.orden;
  const hayFiltros = ['tipo', 'cuerpos', 'material', 'precioMin', 'precioMax'].some((k) => inicial[k] != null);
  form.hidden = !hayFiltros;
  boton.setAttribute('aria-expanded', String(hayFiltros));

  const num = (v) => (v === '' || v == null ? undefined : Number(v));
  const estado = () => {
    const f = {
      tipo: form.elements.tipo.value || undefined,
      cuerpos: num(form.elements.cuerpos.value),
      material: form.elements.material.value || undefined,
      precioMin: num(form.elements.precioMin.value),
      precioMax: num(form.elements.precioMax.value),
      orden: orden.value,
    };
    return f;
  };

  function actualizarUrl(f) {
    const params = new URLSearchParams(location.search);
    for (const k of ['tipo', 'cuerpos', 'material', 'precioMin', 'precioMax', 'orden']) params.delete(k);
    const propios = filtrosAQuery(f);
    for (const [k, v] of new URLSearchParams(propios)) params.set(k, v);
    const q = params.toString();
    history.replaceState(null, '', location.pathname + (q ? `?${q}` : ''));
  }

  function pintar() {
    const f = estado();
    actualizarUrl(f);
    const lista = ordenarModelos(filtrarModelos(todos, f), f.orden);
    grilla.replaceChildren(...lista.map((m) => tarjeta(m, datos, config)));
    contador.textContent = `${lista.length} ${lista.length === 1 ? 'producto' : 'productos'}`;
    vacio.hidden = lista.length > 0;
    grilla.hidden = lista.length === 0;
  }

  boton.addEventListener('click', () => {
    form.hidden = !form.hidden;
    boton.setAttribute('aria-expanded', String(!form.hidden));
  });
  form.addEventListener('change', pintar);
  form.addEventListener('submit', (e) => { e.preventDefault(); pintar(); });
  orden.addEventListener('change', pintar);
  for (const b of document.querySelectorAll('[data-limpiar]')) {
    b.addEventListener('click', () => { form.reset(); pintar(); });
  }
  pintar();
}
