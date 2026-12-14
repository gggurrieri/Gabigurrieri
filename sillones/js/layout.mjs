// Layout común: header, footer con legales y botón de WhatsApp. Cada página lo llama primero.
import { obtenerDatos } from './datos.mjs';
import { crearCarrito, totalUnidades, CLAVE_CARRITO } from '../lib/carrito.mjs';

const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICONO_CARRITO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.4 11h10.2L20 7H6.2"/><circle cx="9" cy="19.5" r="1.2"/><circle cx="17" cy="19.5" r="1.2"/></svg>';
const ICONO_MENU = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
const ICONO_WA = '<svg viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round"><path d="M4 20l1.2-4A8 8 0 1 1 8.2 18.9z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1.2-1.5-2-1-.8.8c-1-.4-1.8-1.2-2.2-2.2l.8-.8-1-2z"/></svg>';

const MENU = [
  ['index.html', 'Inicio'],
  ['productos.html', 'Productos'],
  ['quienes-somos.html', 'Quiénes somos'],
  ['preguntas.html', 'Preguntas frecuentes'],
];

// Prefijo para llegar a la raíz del sitio desde la página actual (legales/ está un nivel abajo).
function raiz() {
  return /\/legales\/[^/]*$/.test(globalThis.location?.pathname ?? '') ? '../' : '';
}

function paginaActual() {
  const f = (globalThis.location?.pathname ?? '').split('/').pop();
  return f || 'index.html';
}

function headerHtml(r) {
  const actual = paginaActual();
  const items = MENU.map(([href, txt]) =>
    `<li><a href="${r}${href}"${href === actual ? ' aria-current="page"' : ''}>${txt}</a></li>`).join('');
  return `
  <a class="solo-lectores" href="#contenido">Saltar al contenido</a>
  <div class="contenedor cabecera__fila">
    <a class="cabecera__logo" href="${r}index.html" aria-label="DEM — Hogar, deco y confort, inicio"><img src="${r}assets/img/logo.svg" alt="DEM — Hogar, deco y confort" width="52" height="52"></a>
    <nav aria-label="Principal"><ul class="menu">${items}</ul></nav>
    <div class="cabecera__acciones">
      <a class="icono-boton" href="${r}carrito.html" aria-label="Carrito">${ICONO_CARRITO}<span class="carrito-contador" data-carrito-contador>0</span></a>
      <button class="icono-boton menu-toggle" type="button" aria-expanded="false" aria-controls="menu-movil" aria-label="Menú">${ICONO_MENU}</button>
    </div>
  </div>
  <nav class="menu-movil" id="menu-movil" aria-label="Principal móvil"><div class="contenedor"><ul>${items}</ul></div></nav>`;
}

function qrHtml(legales) {
  const qr = legales?.dataFiscalQr ?? '';
  const url = legales?.dataFiscalUrl ?? '';
  if (!qr || qr.startsWith('[COMPLETAR')) {
    return `<span class="marcador">${escapar(qr || '[COMPLETAR: QR de Data Fiscal]')}</span>`;
  }
  const img = `<img src="${escapar(qr)}" alt="QR de Data Fiscal" width="96" height="96">`;
  return url && !url.startsWith('[COMPLETAR')
    ? `<a href="${escapar(url)}" target="_blank" rel="noopener">${img}<span>Data Fiscal</span></a>`
    : img;
}

function footerHtml(r, config) {
  const l = config.legales ?? {};
  return `
  <div class="contenedor">
    <div class="pie__grid">
      <div>
        <h2>DEM — Hogar, deco y confort</h2>
        <p>Sillones y sofás fabricados a pedido.</p>
      </div>
      <div>
        <h2>Ayuda</h2>
        <ul>
          <li><a href="${r}arrepentimiento.html">Botón de arrepentimiento</a></li>
          <li><a href="https://www.argentina.gob.ar/produccion/defensadelconsumidor/formulario" target="_blank" rel="noopener">Defensa de las y los consumidores</a></li>
          <li><a href="${r}legales/terminos.html">Términos y condiciones</a></li>
          <li><a href="${r}legales/privacidad.html">Privacidad</a></li>
          <li><a href="${r}legales/garantia.html">Garantía</a></li>
        </ul>
      </div>
      <div class="pie__qr">
        <h2>Data Fiscal</h2>
        ${qrHtml(l)}
      </div>
    </div>
    <p class="pie__legal">${escapar(l.razonSocial ?? '')} · CUIT ${escapar(l.cuit ?? '')}</p>
  </div>`;
}

export async function montarLayout({ titulo } = {}) {
  const r = raiz();
  if (titulo) document.title = `${titulo} — DEM Hogar, deco y confort`;
  const cabecera = document.createElement('header');
  cabecera.className = 'cabecera';
  cabecera.innerHTML = headerHtml(r);
  document.body.prepend(cabecera);

  const toggle = cabecera.querySelector('.menu-toggle');
  const movil = cabecera.querySelector('#menu-movil');
  toggle.addEventListener('click', () => {
    const abierto = movil.classList.toggle('abierto');
    toggle.setAttribute('aria-expanded', String(abierto));
  });

  // Contador del carrito: se actualiza con los cambios de esta pestaña y de otras.
  const pintarContador = () => {
    let n = 0;
    try { n = totalUnidades(crearCarrito(globalThis.localStorage).items()); } catch { /* sin storage */ }
    cabecera.querySelectorAll('[data-carrito-contador]').forEach((c) => { c.textContent = String(n); });
  };
  pintarContador();
  window.addEventListener('carrito:cambio', pintarContador);
  window.addEventListener('storage', (e) => { if (!e.key || e.key === CLAVE_CARRITO) pintarContador(); });

  const datos = await obtenerDatos();
  const config = await datos.obtenerConfig();

  const pie = document.createElement('footer');
  pie.className = 'pie';
  pie.innerHTML = footerHtml(r, config);
  document.body.append(pie);

  const wa = document.createElement('a');
  wa.className = 'whatsapp';
  wa.href = `https://wa.me/${encodeURIComponent(config.whatsapp ?? '')}`;
  wa.target = '_blank';
  wa.rel = 'noopener';
  wa.setAttribute('aria-label', 'Escribinos por WhatsApp');
  wa.innerHTML = ICONO_WA;
  document.body.append(wa);

  return { datos, config };
}
