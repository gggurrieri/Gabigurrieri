// Página de Inicio: portada a pantalla completa, cinta de atributos, colección destacada, proceso y cierre.
import { montarLayout } from './layout.mjs';
import { precioDesde, formatoPesos, textoCuotas } from '../lib/precio.mjs';
import { modelosListados } from '../lib/catalogo-filtros.mjs';

function portada(modelo, datos) {
  const fotos = modelo.fotos ?? [];
  const f = fotos.find((x) => x.esPortada) ?? fotos[0];
  return f ? datos.urlFoto(f.path) : null;
}

const TIPOS = { sofa: 'Sofá', esquinero: 'Esquinero', sillon: 'Sillón', otro: 'Pieza' };

function tarjeta(m, i, datos) {
  const li = document.createElement('li');
  li.dataset.destacado = m.slug;
  li.dataset.revelar = '';
  const a = document.createElement('a');
  a.className = 'tarjeta tarjeta--editorial';
  a.href = `producto.html?m=${encodeURIComponent(m.slug)}`;
  const marco = document.createElement('div');
  marco.className = 'tarjeta__foto';
  const url = portada(m, datos);
  if (url) {
    const img = document.createElement('img');
    img.src = url; img.alt = m.nombre; img.loading = 'lazy'; img.decoding = 'async';
    marco.append(img);
  }
  const numero = document.createElement('span');
  numero.className = 'tarjeta__numero';
  numero.textContent = String(i + 1).padStart(2, '0');
  const pie = document.createElement('div');
  pie.className = 'tarjeta__pie';
  const nombre = document.createElement('h3');
  nombre.className = 'tarjeta__nombre';
  nombre.textContent = m.nombre;
  const extra = document.createElement('p');
  extra.className = 'tarjeta__extra';
  extra.textContent = [TIPOS[m.tipo], m.material].filter(Boolean).join(' · ');
  const precio = document.createElement('p');
  precio.className = 'tarjeta__precio';
  precio.textContent = `Desde ${formatoPesos(precioDesde(m))}`;
  pie.append(nombre, extra, precio);
  a.append(marco, numero, pie);
  li.append(a);
  return li;
}

export async function iniciar() {
  try {
    await armarInicio();
  } finally {
    // Pase lo que pase (por ejemplo, si falla la carga del catálogo), el título nunca queda oculto.
    document.getElementById('titulo-inicio')?.classList.add('listo');
  }
}

async function armarInicio() {
  const { datos, config } = await montarLayout({ titulo: 'Inicio' });
  const inicio = config.contenido_inicio ?? {};
  escribirTitulo(document.getElementById('titulo-inicio'), inicio.titulo ?? 'DEM — Hogar, deco y confort');
  document.getElementById('hero-bajada').textContent = inicio.bajada ?? '';

  const modelos = modelosListados(await datos.listarModelos()).filter((m) => m.destacado);
  const lista = document.getElementById('destacados');
  lista.replaceChildren();
  if (!modelos.length) lista.closest('section').hidden = true;
  modelos.forEach((m, i) => lista.append(tarjeta(m, i, datos)));

  // Foto de portada: la configurada (foto_portada) o, si no hay, la del primer destacado con foto.
  const heroFoto = document.getElementById('hero-foto');
  const urlPortada = config.foto_portada
    ? datos.urlFoto(config.foto_portada)
    : modelos.map((m) => portada(m, datos)).find(Boolean);
  if (urlPortada) {
    const h = document.createElement('img');
    h.src = urlPortada; h.alt = ''; h.fetchPriority = 'high';
    heroFoto.append(h);
  }

  // Las cuotas salen de la configuración, como en la ficha; con 0 (o sin dato) no se promete ninguna.
  const cuotas = textoCuotas(config.cuotas_sin_interes ?? 0);
  const puntos = [
    cuotas ? [cuotas, 'Con tarjeta, al pagar'] : null,
    ['Envío a domicilio', 'CABA, Gran Buenos Aires y Rosario'],
    ['Garantía de fabricación', 'Fabricamos a pedido, con respaldo'],
  ].filter(Boolean);
  const banda = document.getElementById('confianza');
  for (const [t, s] of puntos) {
    const li = document.createElement('li');
    li.dataset.revelar = '';
    const st = document.createElement('strong'); st.textContent = t;
    const sp = document.createElement('span'); sp.textContent = s;
    li.append(st, sp);
    banda.append(li);
  }

  // Cinta: atributos de la marca en loop (se duplica para que el desplazamiento no tenga cortes).
  const frases = ['Hecho a pedido', 'Telas a elección', 'Medidas para tu living',
    cuotas || null, 'Envío a domicilio', 'Garantía de fabricación'].filter(Boolean);
  const cinta = document.getElementById('cinta');
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    for (const f of frases) {
      const s = document.createElement('span');
      s.textContent = f;
      cinta.append(s);
    }
  }

  const wa = document.getElementById('cierre-whatsapp');
  if (config.whatsapp) {
    wa.href = `https://wa.me/${encodeURIComponent(config.whatsapp)}`;
    wa.target = '_blank'; wa.rel = 'noopener';
  }

  activarParallax();
  pausarHeroFueraDePantalla();
  activarProceso();
  revelarAlScroll();
}

const movimientoReducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// El título entra palabra por palabra desde abajo (efecto máscara). El texto queda igual para lectores
// de pantalla y buscadores: solo se envuelve cada palabra en un <span>, con los espacios intactos.
function escribirTitulo(h1, texto) {
  h1.replaceChildren();
  texto.split(/\s+/).filter(Boolean).forEach((p, i) => {
    if (i) h1.append(' ');
    const caja = document.createElement('span');
    caja.className = 'palabra';
    const interior = document.createElement('span');
    interior.style.setProperty('--i', i);
    interior.textContent = p;
    caja.append(interior);
    h1.append(caja);
  });
  h1.classList.add('listo');
}

// Con la portada fuera de la pantalla, la luz y el zoom se pausan para no gastar batería.
function pausarHeroFueraDePantalla() {
  const hero = document.getElementById('hero');
  if (!hero || !('IntersectionObserver' in globalThis)) return;
  new IntersectionObserver(([e]) => hero.classList.toggle('hero--pausado', !e.isIntersecting)).observe(hero);
}

// "Cómo trabajamos": la línea se llena al bajar y se enciende el paso que está a la altura de la vista.
// Un solo listener pasivo con requestAnimationFrame; solo trabaja mientras la sección está en pantalla.
function activarProceso() {
  const seccion = document.getElementById('proceso');
  const lista = seccion?.querySelector('.proceso__pasos');
  if (!lista || movimientoReducido() || !('IntersectionObserver' in globalThis)) return;
  const pasos = [...lista.children];
  seccion.classList.add('proceso--vivo');
  let visible = false;
  let pendiente = false;
  const pintar = () => {
    pendiente = false;
    const r = lista.getBoundingClientRect();
    const mitad = innerHeight * 0.55;
    const avance = Math.min(1, Math.max(0, (mitad - r.top) / r.height));
    lista.style.setProperty('--progreso', avance.toFixed(3));
    let activo = 0;
    pasos.forEach((li, i) => { if (li.getBoundingClientRect().top < mitad) activo = i; });
    pasos.forEach((li, i) => li.classList.toggle('activo', i === activo));
  };
  const pedir = () => { if (visible && !pendiente) { pendiente = true; requestAnimationFrame(pintar); } };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; pedir(); }).observe(lista);
  addEventListener('scroll', pedir, { passive: true });
  addEventListener('resize', pedir, { passive: true });
  pintar();
}

// La palabra DEM de la portada se desplaza más lento que la página. Sin animación si el usuario la redujo.
function activarParallax() {
  const el = document.querySelector('[data-parallax]');
  if (!el || movimientoReducido()) return;
  let pendiente = false;
  addEventListener('scroll', () => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => {
      el.style.transform = `translate3d(0, ${Math.min(scrollY, 900) * 0.25}px, 0)`;
      pendiente = false;
    });
  }, { passive: true });
}

// Los elementos [data-revelar] creados después de montar el layout también entran con la animación.
function revelarAlScroll() {
  window.dispatchEvent(new Event('revelar:actualizar'));
}
