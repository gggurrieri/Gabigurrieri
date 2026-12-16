// Consultas a medida: bandeja (#consultas) y detalle (#consulta/<id>).
import { h, vaciar } from './dom.mjs';
import { decir } from './avisos.mjs';
import { ESTADOS_CONSULTA, ordenarConsultas, linkWhatsapp } from './consultas-logica.mjs';

const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—');

export async function pantallaConsultas(ctx) {
  const { datos, raiz } = ctx;
  const todas = ordenarConsultas(await datos.listarConsultas());
  const cuerpo = h('tbody');
  const estado = h('select', { id: 'filtro-consulta', 'aria-label': 'Estado', onchange: dibujar },
    h('option', { value: 'todas' }, 'Todas'),
    Object.entries(ESTADOS_CONSULTA).map(([k, v]) => h('option', { value: k }, v)));

  function dibujar() {
    vaciar(cuerpo);
    const visibles = todas.filter((c) => estado.value === 'todas' || c.estado === estado.value);
    for (const c of visibles) {
      cuerpo.append(h('tr', { 'data-consulta': c.id },
        h('td', {}, h('a', { href: `#consulta/${c.id}` }, c.nombre)),
        h('td', {}, fecha(c.creadoEn)),
        h('td', {}, c.modeloNombre ?? 'Sin modelo'),
        h('td', {}, h('span', { class: `estado ${c.estado === 'nueva' ? 'estado--nueva' : c.estado === 'ganada' ? 'estado--si' : 'estado--no'}` }, ESTADOS_CONSULTA[c.estado] ?? c.estado)),
        h('td', { class: 'acciones' }, h('a', { class: 'btn btn--chico', href: `#consulta/${c.id}` }, 'Ver'))));
    }
    if (!visibles.length) cuerpo.append(h('tr', {}, h('td', { colspan: 5, class: 'vacio' }, todas.length ? 'No hay consultas en ese estado.' : 'Todavía no hay consultas.')));
  }
  vaciar(raiz).append(
    h('div', { class: 'titulo-fila' }, h('h1', {}, 'Consultas')),
    h('p', { class: 'ayuda' }, 'Pedidos de cotización a medida que llegan desde la tienda.'),
    h('div', { class: 'filtros' }, h('label', {}, 'Estado', estado)),
    h('div', { class: 'tabla-scroll' }, h('table', { class: 'tabla' },
      h('thead', {}, h('tr', {}, ['Nombre', 'Fecha', 'Modelo', 'Estado', ''].map((t) => h('th', { scope: 'col' }, t)))),
      cuerpo)));
  dibujar();
}

export async function pantallaConsulta(ctx, id) {
  const { datos, raiz } = ctx;
  const lista = await datos.listarConsultas();
  let c = lista.find((x) => x.id === id);
  if (!c) {
    vaciar(raiz).append(h('p', { class: 'aviso aviso--error', role: 'alert' }, 'No encontramos esa consulta.'), h('a', { href: '#consultas' }, 'Volver a la bandeja'));
    return;
  }
  const mensaje = h('div', { class: 'mensajes' });
  const contenido = h('div', { class: 'editor' });
  let urlFoto = null;
  try { urlFoto = await datos.urlFotoConsulta(c.fotoPath); }
  catch { /* sin foto: no frena la consulta */ }

  async function cambiarEstado(nuevo) {
    try {
      c = { ...c, ...(await datos.actualizarConsulta(c.id, { estado: nuevo })) };
      dibujar();
      decir(mensaje, 'ok', `Guardado ✓ La consulta quedó "${ESTADOS_CONSULTA[nuevo]}".`);
    } catch (err) { decir(mensaje, 'error', ctx.textoError(err)); }
  }
  const dato = (k, v) => h('div', { class: 'dato' }, h('dt', {}, k), h('dd', {}, v ?? '—'));

  function dibujar() {
    const texto = `Hola ${c.nombre}, te escribimos de DEM por tu consulta${c.modeloNombre ? ` sobre ${c.modeloNombre}` : ''}.`;
    const wa = linkWhatsapp(c.telefono, texto);
    const medidas = c.medidas ? Object.entries(c.medidas).map(([k, v]) => `${k}: ${v} cm`).join(' · ') : null;
    vaciar(contenido).append(
      h('section', { class: 'bloque' },
        h('h2', {}, 'Estado'),
        h('label', {}, 'Estado de la consulta',
          h('select', { id: 'estado-consulta', onchange: (e) => cambiarEstado(e.target.value) },
            Object.entries(ESTADOS_CONSULTA).map(([k, v]) => h('option', { value: k, selected: k === c.estado }, v)))),
        h('div', { class: 'barra-acciones barra-acciones--fija' },
          wa ? h('a', { class: 'btn btn--primario', href: wa, target: '_blank', rel: 'noopener' }, 'Responder por WhatsApp')
            : h('span', { class: 'ayuda' }, 'El teléfono no tiene un formato que WhatsApp entienda. Llamá o escribí por email.'))),
      h('section', { class: 'bloque' },
        h('h2', {}, 'Contacto'),
        h('dl', { class: 'datos' }, dato('Nombre', c.nombre), dato('Teléfono', c.telefono),
          dato('Email', c.email ? h('a', { href: `mailto:${c.email}` }, c.email) : null), dato('Código postal', c.cp))),
      h('section', { class: 'bloque' },
        h('h2', {}, 'Consulta'),
        h('dl', { class: 'datos' }, dato('Modelo', c.modeloNombre), dato('Tela', c.tela), dato('Medidas pedidas', medidas), dato('Recibida', fecha(c.creadoEn))),
        h('p', { class: 'texto-largo' }, c.mensaje || '(sin mensaje)'),
        urlFoto ? h('a', { href: urlFoto, target: '_blank', rel: 'noopener' }, h('img', { class: 'consulta__foto', src: urlFoto, alt: 'Foto que mandó el cliente' })) : null));
  }
  vaciar(raiz).append(
    h('p', { class: 'migas' }, h('a', { href: '#consultas' }, 'Consultas'), ` › ${c.nombre}`),
    h('h1', {}, `Consulta de ${c.nombre}`), mensaje, contenido);
  dibujar();
}
