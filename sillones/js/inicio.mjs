// Página de Inicio: foto principal, promesa de valor, destacados y banda de confianza.
import { montarLayout } from './layout.mjs';
import { precioDesde, formatoPesos, textoCuotas } from '../lib/precio.mjs';
import { modelosListados } from '../lib/catalogo-filtros.mjs';

function portada(modelo, datos) {
  const fotos = modelo.fotos ?? [];
  const f = fotos.find((x) => x.esPortada) ?? fotos[0];
  return f ? datos.urlFoto(f.path) : null;
}

export async function iniciar() {
  const { datos, config } = await montarLayout({ titulo: 'Inicio' });
  const inicio = config.contenido_inicio ?? {};
  document.getElementById('titulo-inicio').textContent = inicio.titulo ?? 'DEM — Hogar, deco y confort';
  document.getElementById('hero-bajada').textContent = inicio.bajada ?? '';

  const modelos = modelosListados(await datos.listarModelos()).filter((m) => m.destacado);
  const lista = document.getElementById('destacados');
  lista.replaceChildren();
  if (!modelos.length) {
    lista.closest('section').hidden = true;
  }
  const heroFoto = document.getElementById('hero-foto');
  for (const m of modelos) {
    const li = document.createElement('li');
    li.dataset.destacado = m.slug;
    const a = document.createElement('a');
    a.className = 'tarjeta';
    a.href = `producto.html?m=${encodeURIComponent(m.slug)}`;
    const marco = document.createElement('div');
    marco.className = 'tarjeta__foto';
    const url = portada(m, datos);
    if (url) {
      const img = document.createElement('img');
      img.src = url; img.alt = m.nombre; img.loading = 'lazy';
      marco.append(img);
      if (!heroFoto.firstChild) {
        const h = document.createElement('img');
        h.src = url; h.alt = m.nombre;
        heroFoto.append(h);
      }
    }
    const nombre = document.createElement('h3');
    nombre.className = 'tarjeta__nombre';
    nombre.textContent = m.nombre;
    const precio = document.createElement('p');
    precio.className = 'tarjeta__precio';
    precio.textContent = `Desde ${formatoPesos(precioDesde(m))}`;
    a.append(marco, nombre, precio);
    li.append(a);
    lista.append(li);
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
    const st = document.createElement('strong'); st.textContent = t;
    const sp = document.createElement('span'); sp.textContent = s;
    li.append(st, sp);
    banda.append(li);
  }
}
