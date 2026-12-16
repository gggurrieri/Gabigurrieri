// Panel DEM: acceso (login) y rutas con #. Cada pantalla es un módulo que recibe `ctx`.
import { obtenerDatosAdmin } from './datos-admin.mjs';
import { h, vaciar } from './dom.mjs';
import { pantallaLista, pantallaEditor } from './productos.mjs';
import { pantallaFotos } from './fotos.mjs';
import { pantallaPedidos, pantallaPedido } from './pedidos.mjs';
import { pantallaConsultas, pantallaConsulta } from './consultas.mjs';
import { pantallaEnvios } from './envios.mjs';
import { pantallaContenido } from './contenido.mjs';
import { textoError } from './mensajes.mjs';

export { textoError };

const raiz = document.getElementById('app');
let datos = null;
let ultimoHash = '';
let volviendo = false;
let rutaActual = 0;           // se incrementa en cada pantalla: descarta renders viejos
const ctx = {
  guardia: null,                // función que devuelve true si hay cambios sin guardar
  textoError,
  navegar(hash) { location.hash = hash; },
  ponerGuardia(fn) { ctx.guardia = fn; },
  // Cambia la dirección sin recargar la pantalla (p. ej. al guardar un producto nuevo).
  reemplazarHash(hash) { history.replaceState(null, '', hash); ultimoHash = hash; },
};
const MSG_CAMBIOS = 'Tenés cambios sin guardar. Si salís ahora, se pierden. ¿Salir igual?';

window.addEventListener('beforeunload', (e) => {
  if (ctx.guardia?.()) { e.preventDefault(); e.returnValue = ''; }
});

function cabecera(sesion) {
  return h('header', { class: 'barra' },
    h('div', { class: 'barra__fila' },
      h('strong', { class: 'barra__marca' }, 'DEM · Panel'),
      h('nav', { 'aria-label': 'Secciones' },
        [['productos', 'Productos'], ['pedidos', 'Pedidos'], ['consultas', 'Consultas'], ['envios', 'Envíos'], ['contenido', 'Contenido']]
          .map(([r, t]) => h('a', { href: `#${r}` }, t))),
      h('span', { class: 'barra__usuario' }, datos.modo === 'demo' ? '' : sesion.email),
      datos.modo === 'demo' ? null : h('button', { type: 'button', class: 'btn btn--chico', onclick: salir }, 'Salir')));
}

async function salir() {
  if (ctx.guardia?.() && !confirm(MSG_CAMBIOS)) return;
  ctx.guardia = null;
  await datos.salir();
  arrancar();
}

function pantallaLogin() {
  const error = h('p', { class: 'aviso aviso--error', role: 'alert', hidden: true });
  const email = h('input', { id: 'login-email', type: 'email', autocomplete: 'username', required: true });
  const clave = h('input', { id: 'login-clave', type: 'password', autocomplete: 'current-password', required: true });
  const boton = h('button', { type: 'submit', class: 'btn btn--primario' }, 'Ingresar');
  const form = h('form', { class: 'login', onsubmit: async (e) => {
    e.preventDefault();
    error.hidden = true; boton.disabled = true;
    try {
      await datos.ingresar(email.value.trim(), clave.value);
      arrancar();
    } catch (err) {
      error.textContent = textoError(err); error.hidden = false; boton.disabled = false;
    }
  } },
    h('h1', {}, 'Ingresar al panel'),
    h('p', { class: 'ayuda' }, 'Usá el email y la contraseña que te dio quien administra el sitio.'),
    h('label', {}, 'Email', email),
    h('label', {}, 'Contraseña', clave),
    error, boton);
  vaciar(raiz).append(h('main', { class: 'centrado' }, form));
  email.focus();
}

async function mostrarRuta() {
  const ruta = location.hash.replace(/^#/, '') || 'productos';
  const token = ++rutaActual;
  const contenido = h('main', { class: 'contenido', id: 'contenido' });
  const sesion = await datos.sesion();
  if (token !== rutaActual) return;
  if (!sesion) return pantallaLogin();
  const partes = [cabecera(sesion)];
  if (datos.modo === 'demo') {
    partes.push(h('p', { class: 'banner-demo', role: 'status' }, 'Modo demostración: los cambios quedan solo en este navegador'));
  }
  vaciar(raiz).append(...partes, contenido);
  ctx.guardia = null;
  const m = ruta.match(/^producto\/([^/]+)$/);
  const mf = ruta.match(/^producto\/([^/]+)\/fotos$/);
  // Contexto de esta pantalla: si ya hay otra más nueva, sus acciones sobre la guardia no cuentan.
  const ctxPantalla = { ...ctx, datos, raiz: contenido, ponerGuardia: (fn) => { if (token === rutaActual) ctx.guardia = fn; } };
  try {
    const mp = ruta.match(/^pedido\/([^/]+)$/);
    const mc = ruta.match(/^consulta\/([^/]+)$/);
    if (mp) await pantallaPedido(ctxPantalla, decodeURIComponent(mp[1]));
    else if (mc) await pantallaConsulta(ctxPantalla, decodeURIComponent(mc[1]));
    else if (ruta === 'pedidos') await pantallaPedidos(ctxPantalla);
    else if (ruta === 'consultas') await pantallaConsultas(ctxPantalla);
    else if (ruta === 'envios') await pantallaEnvios(ctxPantalla);
    else if (ruta === 'contenido') await pantallaContenido(ctxPantalla);
    else if (mf) await pantallaFotos(ctxPantalla, decodeURIComponent(mf[1]));
    else if (m) await pantallaEditor(ctxPantalla, decodeURIComponent(m[1]));
    else await pantallaLista(ctxPantalla);
  } catch (err) {
    if (token !== rutaActual) return;
    contenido.replaceChildren(h('p', { class: 'aviso aviso--error', role: 'alert' }, textoError(err)));
  }
}

window.addEventListener('hashchange', () => {
  if (volviendo) { volviendo = false; return; }
  if (ctx.guardia?.() && !confirm(MSG_CAMBIOS)) {
    volviendo = true;
    location.hash = ultimoHash;      // deshace el cambio de pantalla
    return;
  }
  ultimoHash = location.hash;
  mostrarRuta();
});

async function arrancar() {
  try {
    datos = datos ?? await obtenerDatosAdmin();
    ultimoHash = location.hash;
    await mostrarRuta();
  } catch (err) {
    vaciar(raiz).append(h('p', { class: 'aviso aviso--error', role: 'alert' }, 'No pudimos cargar el panel. Revisá tu conexión y recargá la página.'));
    console.error(err);
  }
}
arrancar();
