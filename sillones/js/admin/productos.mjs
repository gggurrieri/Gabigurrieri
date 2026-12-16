// Pantallas de productos: lista (#productos) y editor (#producto/<id> | #producto/nuevo).
import { h, vaciar } from './dom.mjs';
import { formatoPesos } from '../../lib/precio.mjs';
import {
  slugify, validarModelo, validarParaPublicar, textoErrorPublicar, duplicarModelo,
  modeloNuevo, opcionNueva, telaNueva,
} from '../../lib/modelos-admin.mjs';

const TIPOS = { sillon: 'Sillón', sofa: 'Sofá', esquinero: 'Esquinero', otro: 'Otro' };

const sinTildes = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Copia de un modelo guardado, con un slug que no choque con otro.
async function copiaConSlugLibre(datos, id) {
  const copia = duplicarModelo(await datos.obtenerModelo(id));
  const ocupados = new Set((await datos.listarModelos()).map((x) => x.slug));
  const base = copia.slug;
  for (let n = 2; ocupados.has(copia.slug); n++) copia.slug = `${base}-${n}`;
  return copia;
}

// ───────── Lista ─────────
export async function pantallaLista(ctx) {
  const { datos, raiz } = ctx;
  const modelos = await datos.listarModelos();
  const mensaje = h('p', { class: 'aviso aviso--error', role: 'alert', hidden: true });
  const cuerpo = h('tbody');
  const buscar = h('input', { id: 'buscar', type: 'search', placeholder: 'Escribí un nombre…', 'aria-label': 'Buscar', oninput: dibujar });

  async function duplicar(m) {
    try {
      const guardada = await datos.guardarModelo(await copiaConSlugLibre(datos, m.id));
      ctx.navegar(`#producto/${guardada.id}`);
    } catch (err) {
      mensaje.textContent = ctx.textoError(err); mensaje.hidden = false;
    }
  }

  function dibujar() {
    const q = sinTildes(buscar.value.trim());
    vaciar(cuerpo);
    const visibles = modelos.filter((m) => !q || sinTildes(m.nombre).includes(q));
    for (const m of visibles) {
      const desde = m.opciones.filter((o) => o.activo).map((o) => o.precio).filter((p) => p > 0);
      cuerpo.append(h('tr', {},
        h('td', {}, h('a', { href: `#producto/${m.id}` }, m.nombre)),
        h('td', {}, TIPOS[m.tipo] ?? m.tipo),
        h('td', {}, desde.length ? `Desde ${formatoPesos(Math.min(...desde))}` : '—'),
        h('td', {}, h('span', { class: `estado ${m.publicado ? 'estado--si' : 'estado--no'}` }, m.publicado ? 'Publicado' : 'Oculto'),
          m.publicado && m.noListado ? h('small', { class: 'ayuda', 'data-no-listado': true }, ' No listado') : null),
        h('td', { class: 'acciones' },
          h('a', { class: 'btn btn--chico', href: `#producto/${m.id}` }, 'Editar'),
          h('button', { type: 'button', class: 'btn btn--chico', onclick: () => duplicar(m) }, 'Duplicar'))));
    }
    if (!visibles.length) {
      cuerpo.append(h('tr', {}, h('td', { colspan: 5, class: 'vacio' },
        modelos.length ? 'No encontramos productos con ese nombre.' : 'Todavía no hay productos. Creá el primero con "Nuevo producto".')));
    }
  }

  vaciar(raiz).append(
    h('div', { class: 'titulo-fila' },
      h('h1', {}, 'Productos'),
      h('a', { class: 'btn btn--primario', href: '#producto/nuevo' }, 'Nuevo producto')),
    h('label', { class: 'buscador' }, 'Buscar un producto', buscar),
    mensaje,
    h('div', { class: 'tabla-scroll' },
      h('table', { class: 'tabla' },
        h('thead', {}, h('tr', {}, ['Nombre', 'Tipo', 'Precio', 'Estado', ''].map((t) => h('th', { scope: 'col' }, t)))),
        cuerpo)));
  dibujar();
}

// ───────── Editor ─────────
function avisoNumero(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'Tiene que ser un número';
  if (v < 0) return 'No puede ser negativo';
  if (!Number.isInteger(v)) return 'Sin decimales';
  return '';
}

// Input numérico ligado a obj[campo]. Con `pesos`, muestra al lado cómo se verá el importe.
function inputNumero(obj, campo, { etiqueta, pesos = false, alCambiar = () => {} }) {
  const aviso = h('span', { class: 'pesos', 'aria-live': 'polite' });
  const refrescar = () => {
    const v = obj[campo];
    const mal = avisoNumero(v);
    aviso.className = mal ? 'pesos pesos--mal' : 'pesos';
    aviso.textContent = mal || (pesos && typeof v === 'number' ? formatoPesos(v) : '');
  };
  const input = h('input', {
    type: 'number', inputmode: 'numeric', step: '1', 'aria-label': etiqueta,
    value: obj[campo] ?? '',
    oninput: () => {
      obj[campo] = input.value === '' ? null : Number(input.value);
      refrescar(); alCambiar();
    },
  });
  refrescar();
  return h('div', { class: 'campo-num' }, input, aviso);
}

export async function pantallaEditor(ctx, id) {
  const { datos, raiz } = ctx;
  const esNuevo = id === 'nuevo';
  let m = esNuevo ? modeloNuevo() : await datos.obtenerModelo(id);
  if (!m) {
    vaciar(raiz).append(h('p', { class: 'aviso aviso--error', role: 'alert' }, 'No encontramos ese producto. Puede que lo hayan borrado.'), h('a', { href: '#productos' }, 'Volver a la lista'));
    return;
  }
  let foto = JSON.stringify(m);       // estado guardado, para detectar cambios sin guardar
  let slugPropio = !esNuevo;          // si ya existe, el slug no se pisa solo al cambiar el nombre
  const sucio = () => JSON.stringify(m) !== foto;
  ctx.ponerGuardia(sucio);

  const titulo = h('h1', {}, esNuevo ? 'Nuevo producto' : m.nombre);
  const mensaje = h('div', { class: 'mensajes' });
  const contOpciones = h('div', { class: 'tabla-scroll' });
  const contTelas = h('div', { class: 'tabla-scroll' });
  const contGrilla = h('div', { class: 'tabla-scroll' });
  const botonPublicar = h('button', { type: 'button', id: 'publicar', class: 'btn', onclick: alternarPublicacion }, 'Publicar');
  const ayudaPublicar = h('ul', { class: 'faltas' });

  function decir(tipo, ...lineas) {
    vaciar(mensaje);
    if (!lineas.length) return;
    mensaje.append(h('div', { class: `aviso aviso--${tipo}`, role: tipo === 'error' ? 'alert' : 'status' },
      lineas.length === 1 ? lineas[0] : h('ul', {}, lineas.map((l) => h('li', {}, l)))));
  }

  function refrescarPublicar() {
    const faltas = validarParaPublicar(m);
    botonPublicar.textContent = m.publicado ? 'Ocultar de la tienda' : 'Publicar';
    botonPublicar.disabled = !m.publicado && faltas.length > 0;
    vaciar(ayudaPublicar);
    if (!m.publicado) for (const f of faltas) ayudaPublicar.append(h('li', {}, textoErrorPublicar(f)));
  }

  // ── Datos generales ──
  const inputSlug = h('input', { type: 'text', value: m.slug, autocapitalize: 'off', spellcheck: 'false', oninput: () => { m.slug = inputSlug.value; slugPropio = true; } });
  const inputNombre = h('input', { type: 'text', value: m.nombre, oninput: () => {
    m.nombre = inputNombre.value;
    if (!slugPropio) { m.slug = slugify(m.nombre); inputSlug.value = m.slug; }
  } });
  const selTipo = h('select', { onchange: () => { m.tipo = selTipo.value; dibujarOpciones(); } },
    Object.entries(TIPOS).map(([v, t]) => h('option', { value: v, selected: m.tipo === v }, t)));
  const tilde = (campo, texto, ayuda) => h('label', { class: 'tilde' },
    h('input', { type: 'checkbox', checked: !!m[campo], onchange: (e) => { m[campo] = e.target.checked; } }),
    h('span', {}, texto, ayuda ? h('small', {}, ayuda) : null));

  const datosGenerales = h('section', { class: 'bloque' },
    h('h2', {}, 'Datos del producto'),
    h('div', { class: 'grilla-form' },
      h('label', {}, 'Nombre del producto', inputNombre),
      h('label', {}, 'Dirección (slug)', inputSlug, h('small', {}, 'Es la parte del link. Se completa sola a partir del nombre.')),
      h('label', {}, 'Tipo', selTipo),
      h('label', {}, 'Material', h('input', { type: 'text', value: m.material ?? '', oninput: (e) => { m.material = e.target.value; } })),
      h('label', { class: 'ancho-total' }, 'Descripción',
        h('textarea', { rows: 4, oninput: (e) => { m.descripcion = e.target.value; } }, m.descripcion ?? '')),
      h('div', { class: 'etiqueta' }, 'Plazo de entrega (días)', inputNumero(m, 'plazoDias', { etiqueta: 'Plazo de entrega (días)' }),
        h('small', {}, 'Todo se vende a pedido: este es el tiempo de fabricación.'))),
    h('div', { class: 'tildes' },
      tilde('destacado', 'Destacado', 'Aparece primero en la tienda.'),
      tilde('tieneOrientacion', 'Se elige orientación (izquierda o derecha)', 'Para esquineros con chaise.'),
      tilde('aMedida', 'Se puede pedir a medida', 'Muestra el pedido de medidas especiales (se cotiza por consulta).'),
      tilde('noListado', 'No listar en el catálogo ni en el inicio',
        'Publicado, se compra solo con el link directo a su página. Sirve para la prueba real de pago con un producto de monto mínimo.')));

  // ── Opciones de cuerpos ──
  function dibujarOpciones() {
    const columnas = [['Cuerpos', 'cuerpos'], ['Precio ($)', 'precio', true], ['Precio anterior ($)', 'precioAnterior', true],
      ['Ancho (cm)', 'ancho'], ['Profundidad (cm)', 'profundidad'], ['Alto (cm)', 'alto'], ['Alto asiento (cm)', 'altoAsiento']];
    if (m.tipo === 'esquinero') columnas.push(['Chaise (cm)', 'chaise']);
    const filas = m.opciones.map((o, i) => h('tr', {},
      ...columnas.map(([titulo, campo, pesos]) => h('td', {}, inputNumero(o, campo, {
        etiqueta: `${titulo.replace(/ \(\$\)/, '')}, opción ${i + 1}`,
        pesos: !!pesos,
        alCambiar: () => { if (campo === 'cuerpos') dibujarGrilla(); if (campo === 'precio') refrescarPublicar(); },
      }))),
      h('td', {}, h('label', { class: 'tilde tilde--chico' },
        h('input', { type: 'checkbox', checked: o.activo, 'aria-label': `Activa, opción ${i + 1}`, onchange: (e) => { o.activo = e.target.checked; refrescarPublicar(); } }), 'Activa')),
      h('td', {}, h('button', { type: 'button', class: 'btn btn--chico btn--peligro', 'aria-label': `Quitar opción ${i + 1}`, onclick: () => {
        m.desactivadas = m.desactivadas.filter((d) => d.opcionId !== o.id);
        m.opciones.splice(i, 1); dibujarOpciones(); dibujarGrilla(); refrescarPublicar();
      } }, 'Quitar'))));
    vaciar(contOpciones).append(h('table', { class: 'tabla tabla--form' },
      h('thead', {}, h('tr', {}, [...columnas.map((c) => c[0]), 'Estado', ''].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, filas)));
    if (!m.opciones.length) contOpciones.append(h('p', { class: 'vacio' }, 'No hay opciones. Agregá al menos una.'));
  }

  // ── Telas ──
  function dibujarTelas() {
    const filas = m.telas.map((t, i) => h('tr', {},
      h('td', {}, h('input', { type: 'text', value: t.nombre, 'aria-label': `Nombre, tela ${i + 1}`, oninput: (e) => { t.nombre = e.target.value; dibujarGrilla(); } })),
      h('td', {}, h('input', { type: 'color', value: t.colorHex, 'aria-label': `Color, tela ${i + 1}`, oninput: (e) => { t.colorHex = e.target.value; } })),
      h('td', {}, inputNumero(t, 'recargo', { etiqueta: `Recargo, tela ${i + 1}`, pesos: true })),
      h('td', {}, h('label', { class: 'tilde tilde--chico' },
        h('input', { type: 'checkbox', checked: t.activo, 'aria-label': `Activa, tela ${i + 1}`, onchange: (e) => { t.activo = e.target.checked; refrescarPublicar(); } }), 'Activa')),
      h('td', {}, h('button', { type: 'button', class: 'btn btn--chico btn--peligro', 'aria-label': `Quitar tela ${i + 1}`, onclick: () => {
        m.desactivadas = m.desactivadas.filter((d) => d.telaId !== t.id);
        m.telas.splice(i, 1); dibujarTelas(); dibujarGrilla(); refrescarPublicar();
      } }, 'Quitar'))));
    vaciar(contTelas).append(h('table', { class: 'tabla tabla--form' },
      h('thead', {}, h('tr', {}, ['Nombre', 'Color', 'Recargo ($)', 'Estado', ''].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, filas)));
    if (!m.telas.length) contTelas.append(h('p', { class: 'vacio' }, 'No hay telas. Agregá al menos una.'));
  }

  // ── Combinaciones ──
  function dibujarGrilla() {
    if (!m.opciones.length || !m.telas.length) { vaciar(contGrilla).append(h('p', { class: 'vacio' }, 'Cargá opciones y telas para ver las combinaciones.')); return; }
    const desactivada = (o, t) => m.desactivadas.some((d) => d.opcionId === o.id && d.telaId === t.id);
    vaciar(contGrilla).append(h('table', { class: 'tabla tabla--form' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, ''), m.telas.map((t, i) => h('th', { scope: 'col' }, t.nombre || `Tela ${i + 1}`)))),
      h('tbody', {}, m.opciones.map((o) => h('tr', {},
        h('th', { scope: 'row' }, `${o.cuerpos ?? '?'} cuerpos`),
        m.telas.map((t) => h('td', { class: 'centro' }, h('input', {
          type: 'checkbox', 'data-combinacion': '', checked: !desactivada(o, t),
          'aria-label': `${o.cuerpos ?? '?'} cuerpos con ${t.nombre || 'tela sin nombre'}: se vende`,
          onchange: (e) => {
            m.desactivadas = m.desactivadas.filter((d) => !(d.opcionId === o.id && d.telaId === t.id));
            if (!e.target.checked) m.desactivadas.push({ opcionId: o.id, telaId: t.id });
          },
        }))))))));
  }

  // ── Acciones ──
  async function guardar() {
    if (m.tipo !== 'esquinero') m.opciones.forEach((o) => { o.chaise = null; });   // el chaise solo existe en esquineros
    const errores = validarModelo(m);
    if (errores.length) { decir('error', 'Revisá estos datos antes de guardar:', ...errores); return false; }
    if (m.publicado && validarParaPublicar(m).length) {
      decir('error', 'Este producto está publicado, pero le falta:', ...validarParaPublicar(m).map(textoErrorPublicar), 'Completalo o ocultalo para poder guardar.');
      return false;
    }
    try {
      const eraNuevo = !m.id;
      m = await datos.guardarModelo(m);
      foto = JSON.stringify(m);
      titulo.textContent = m.nombre;
      if (eraNuevo) ctx.reemplazarHash(`#producto/${m.id}`);
      decir('ok', 'Guardado ✓');
      refrescarPublicar();
      return true;
    } catch (err) {
      decir('error', ctx.textoError(err));
      return false;
    }
  }

  async function alternarPublicacion() {
    if (m.publicado) {
      // Ocultar siempre se puede, aunque el producto haya quedado incompleto: se oculta primero y después se guarda.
      try { await datos.publicar(m.id, false); } catch (err) { decir('error', ctx.textoError(err)); return; }
      m.publicado = false;
      const antes = foto ? JSON.parse(foto) : null;
      if (antes) { antes.publicado = false; foto = JSON.stringify(antes); }
      if (await guardar()) decir('ok', 'Guardado ✓ El producto quedó oculto.');
      else refrescarPublicar();
      return;
    }
    if (validarParaPublicar(m).length) return;
    if (!(await guardar())) return;           // guarda primero lo que se editó
    try {
      await datos.publicar(m.id, true);
      m.publicado = true; foto = JSON.stringify(m);
      decir('ok', 'Guardado ✓ Ya se ve en la tienda.');
    } catch (err) {
      decir('error', ctx.textoError(err));
    }
    refrescarPublicar();
  }

  async function duplicar() {
    if (!m.id) { decir('error', 'Primero guardá el producto para poder duplicarlo.'); return; }
    if (sucio() && !confirm('Tenés cambios sin guardar. La copia se hace con lo último guardado. ¿Seguir?')) return;
    try {
      const g = await datos.guardarModelo(await copiaConSlugLibre(datos, m.id));
      foto = JSON.stringify(m);               // los cambios sin guardar se descartan a propósito
      ctx.navegar(`#producto/${g.id}`);
    } catch (err) { decir('error', ctx.textoError(err)); }
  }

  async function borrar() {
    if (!m.id) { foto = JSON.stringify(m); ctx.navegar('#productos'); return; }
    if (!confirm(`¿Borrar "${m.nombre}" para siempre? No se puede deshacer. Si solo querés que no se vea, usá "Ocultar de la tienda".`)) return;
    try { await datos.borrarModelo(m.id); foto = JSON.stringify(m); ctx.navegar('#productos'); }
    catch (err) { decir('error', ctx.textoError(err)); }
  }

  vaciar(raiz).append(
    h('p', { class: 'migas' }, h('a', { href: '#productos' }, 'Productos'), ' › ', esNuevo ? 'Nuevo' : 'Editar'),
    titulo,
    h('form', { class: 'editor', novalidate: true, onsubmit: (e) => { e.preventDefault(); guardar(); } },
      datosGenerales,
      h('section', { class: 'bloque' },
        h('h2', {}, 'Opciones de cuerpos'),
        h('p', { class: 'ayuda' }, 'Cada fila es un tamaño, con su precio y medidas. Los precios van en pesos, sin puntos ni decimales (por ejemplo 895000).'),
        contOpciones,
        h('button', { type: 'button', class: 'btn', onclick: () => { m.opciones.push(opcionNueva()); dibujarOpciones(); dibujarGrilla(); refrescarPublicar(); } }, 'Agregar opción')),
      h('section', { class: 'bloque' },
        h('h2', {}, 'Telas'),
        h('p', { class: 'ayuda' }, 'El recargo se suma al precio de la opción. Si la tela no cuesta más, dejá 0.'),
        contTelas,
        h('button', { type: 'button', class: 'btn', onclick: () => { m.telas.push(telaNueva()); dibujarTelas(); dibujarGrilla(); refrescarPublicar(); } }, 'Agregar tela')),
      h('section', { class: 'bloque' },
        h('h2', {}, 'Combinaciones que se venden'),
        h('p', { class: 'ayuda' }, 'Tildado = se vende. Destildá las combinaciones que no fabricás.'),
        contGrilla),
      h('section', { class: 'bloque' },
        h('h2', {}, 'Fotos'),
        esNuevo
          ? h('p', { class: 'ayuda' }, 'Guardá el producto para poder cargarle fotos.')
          : h('p', { class: 'ayuda' }, m.fotos?.length ? `Este producto tiene ${m.fotos.length} foto(s) cargada(s).` : 'Todavía no tiene fotos.'),
        esNuevo ? null : h('a', { class: 'btn', href: `#producto/${m.id}/fotos` }, 'Cargar y ordenar fotos')),
      mensaje,
      h('div', { class: 'barra-acciones' },
        h('button', { type: 'submit', class: 'btn btn--primario' }, 'Guardar'),
        botonPublicar,
        h('button', { type: 'button', class: 'btn', onclick: duplicar }, 'Duplicar'),
        h('button', { type: 'button', class: 'btn btn--peligro', onclick: borrar }, esNuevo ? 'Descartar' : 'Borrar')),
      ayudaPublicar));
  dibujarOpciones(); dibujarTelas(); dibujarGrilla(); refrescarPublicar();
}
