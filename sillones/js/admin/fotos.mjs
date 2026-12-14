// Pantalla de fotos de un producto (#producto/<id>/fotos) y compresión de imágenes en el navegador.
import { h, vaciar } from './dom.mjs';
import { ladoMaximo, moverFoto, reordenarA, marcarPortada, quitarFoto, normalizarFotos } from './fotos-logica.mjs';

// File → Blob webp (o jpeg si el navegador no codifica webp) de hasta `maxLado` px de lado, con la misma proporción; nunca agranda.
export async function comprimirImagen(file, { maxLado = 2000, calidad = 0.85 } = {}) {
  if (!file?.type?.startsWith('image/')) throw new Error(`"${file?.name ?? 'archivo'}" no es una imagen.`);
  let origen, liberar = () => {};
  try {
    origen = await createImageBitmap(file);
    liberar = () => origen.close?.();
  } catch {
    const url = URL.createObjectURL(file);
    try {
      origen = await new Promise((res, rej) => {
        const img = new Image();
        img.onload = () => res(img); img.onerror = () => rej(new Error('decodificar'));
        img.src = url;
      });
    } catch { throw new Error(`No pudimos leer "${file.name}". Probá con otra foto (JPG, PNG o WebP).`); }
    finally { URL.revokeObjectURL(url); }
  }
  try {
    const ancho0 = origen.width ?? origen.naturalWidth, alto0 = origen.height ?? origen.naturalHeight;
    const { ancho, alto } = ladoMaximo(ancho0, alto0, maxLado);
    const canvas = document.createElement('canvas');
    canvas.width = ancho; canvas.height = alto;
    canvas.getContext('2d').drawImage(origen, 0, 0, ancho, alto);
    const codificar = (tipo) => new Promise((res) => canvas.toBlob(res, tipo, calidad));
    let blob = await codificar('image/webp');
    // Safari/iOS no codifica WebP: devuelve PNG. Se vuelve a codificar como JPEG (mucho más liviano).
    if (!blob || blob.type !== 'image/webp') blob = await codificar('image/jpeg');
    if (!blob || (blob.type !== 'image/webp' && blob.type !== 'image/jpeg')) throw new Error('Este navegador no puede reducir las fotos. Probá con otro navegador.');
    return blob;
  } finally { liberar(); }
}

const kb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export async function pantallaFotos(ctx, modeloId) {
  const { datos, raiz } = ctx;
  const modelo = await datos.obtenerModelo(modeloId);
  if (!modelo) throw new Error('no_encontrado');
  let fotos = normalizarFotos(await datos.listarFotos(modeloId));
  let cadena = Promise.resolve();                     // los guardados van de a uno, en orden
  let arrastrada = null;

  const errores = h('div', { class: 'aviso aviso--error', role: 'alert', hidden: true });
  const estado = h('p', { class: 'ayuda', role: 'status' });
  const progreso = h('ul', { class: 'subidas', 'aria-live': 'polite' });
  const lista = h('ul', { class: 'fotos', 'aria-label': 'Fotos del producto' });

  function mostrarErrores(lineas) {
    vaciar(errores);
    errores.hidden = !lineas.length;
    if (lineas.length) errores.append(h('ul', {}, lineas.map((l) => h('li', {}, l))));
  }

  // Guarda orden, portada y tela de todas las fotos. Si falla, vuelve a lo que hay en el servidor.
  function guardar() {
    const cambios = fotos.map(({ id, orden, esPortada, telaId }) => ({ id, orden, esPortada, telaId }));
    cadena = cadena.then(async () => {
      try { await datos.actualizarFotos(modeloId, cambios); estado.textContent = 'Cambios guardados ✓'; }
      catch (err) {
        mostrarErrores([ctx.textoError(err)]);
        fotos = normalizarFotos(await datos.listarFotos(modeloId));
        dibujar();
      }
    });
    return cadena;
  }
  function cambiar(nuevas, foco) {
    fotos = nuevas; dibujar(); estado.textContent = 'Guardando…'; mostrarErrores([]);
    if (foco) lista.querySelector(foco)?.focus();
    return guardar();
  }

  async function borrar(f, n) {
    if (!confirm(`¿Borrar la foto ${n}? No se puede deshacer.`)) return;
    mostrarErrores([]);
    try { await datos.borrarFoto(f.id); }
    catch (err) { mostrarErrores([ctx.textoError(err)]); return; }
    cambiar(quitarFoto(fotos, f.id));
  }

  function tarjeta(f, i) {
    const n = i + 1;
    const nombreTela = h('select', { id: `tela-${f.id}`, 'aria-label': `Tela de la foto ${n}`, onchange: (e) => {
      cambiar(fotos.map((x) => (x.id === f.id ? { ...x, telaId: e.target.value || null } : x)));
    } }, h('option', { value: '' }, 'Todas las telas'),
      modelo.telas.map((t) => h('option', { value: t.id, selected: t.id === f.telaId }, t.nombre || 'Tela sin nombre')));
    const li = h('li', {
      class: 'foto', draggable: true, 'data-foto': f.id, 'data-portada': String(f.esPortada),
      ondragstart: (e) => { arrastrada = f.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', f.id); },
      ondragover: (e) => { if (arrastrada) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } },
      ondrop: (e) => { if (!arrastrada) return; e.preventDefault(); const o = arrastrada; arrastrada = null; if (o !== f.id) cambiar(reordenarA(fotos, o, f.id)); },
      ondragend: () => { arrastrada = null; },
    },
      h('img', { src: datos.urlFoto(f.path), alt: `Foto ${n} de ${modelo.nombre}`, class: 'foto__img', draggable: false }),
      h('div', { class: 'foto__datos' },
        h('p', { class: 'foto__titulo' }, `Foto ${n}`, f.esPortada ? h('span', { class: 'estado estado--si' }, 'Portada') : null),
        h('label', { class: 'foto__tela' }, 'Tela', nombreTela),
        h('div', { class: 'foto__botones' },
          h('button', { type: 'button', class: 'btn btn--chico', 'aria-label': `Subir la foto ${n}`, 'data-subir': f.id, disabled: i === 0,
            onclick: () => cambiar(moverFoto(fotos, f.id, -1), `[data-foto="${f.id}"] [data-subir]:not(:disabled), [data-foto="${f.id}"] [data-bajar]`) }, '↑'),
          h('button', { type: 'button', class: 'btn btn--chico', 'aria-label': `Bajar la foto ${n}`, 'data-bajar': f.id, disabled: i === fotos.length - 1,
            onclick: () => cambiar(moverFoto(fotos, f.id, 1), `[data-foto="${f.id}"] [data-bajar]:not(:disabled), [data-foto="${f.id}"] [data-subir]`) }, '↓'),
          h('button', { type: 'button', class: 'btn btn--chico', 'aria-pressed': String(f.esPortada), disabled: f.esPortada,
            'aria-label': `Marcar la foto ${n} como portada`, onclick: () => cambiar(marcarPortada(fotos, f.id)) }, f.esPortada ? 'Es la portada' : 'Marcar portada'),
          h('button', { type: 'button', class: 'btn btn--chico btn--peligro', 'aria-label': `Borrar la foto ${n}`, onclick: () => borrar(f, n) }, 'Borrar'))));
    return li;
  }

  function dibujar() {
    vaciar(lista).append(...fotos.map(tarjeta));
    vacio.hidden = fotos.length > 0;
  }

  // Cada archivo se comprime y sube por separado; un error en uno no frena a los demás.
  async function subir(archivos) {
    const errs = [];
    estado.textContent = '';
    for (const file of archivos) {
      const fila = h('li', {}, h('span', { class: 'subida__nombre' }, file.name), ' — ', h('span', {}, 'Esperando…'));
      progreso.append(fila);
      const texto = fila.lastChild;
      try {
        texto.textContent = 'Reduciendo tamaño…';
        const blob = await comprimirImagen(file);
        texto.textContent = `Subiendo (${kb(blob.size)})…`;
        const nueva = await datos.subirFoto(modeloId, blob, { telaId: null });
        fotos = normalizarFotos([...fotos, nueva]);
        dibujar();
        texto.textContent = 'Lista ✓';
      } catch (err) {
        const msg = /^(sin_|no_|credenciales|datos_|slug_)/.test(err.message) ? ctx.textoError(err) : err.message;
        texto.textContent = 'No se pudo subir';
        errs.push(msg.includes(file.name) ? msg : `"${file.name}": ${msg}`);
      }
    }
    mostrarErrores(errs);
    if (!errs.length) estado.textContent = 'Fotos cargadas ✓';
  }

  const entrada = h('input', { type: 'file', id: 'elegir-fotos', accept: 'image/*', multiple: true, class: 'zona__input',
    onchange: async (e) => { const a = [...e.target.files]; e.target.value = ''; if (a.length) await subir(a); } });
  const zona = h('div', { class: 'zona',
    ondragover: (e) => { if (!arrastrada) { e.preventDefault(); zona.classList.add('zona--sobre'); } },
    ondragleave: () => zona.classList.remove('zona--sobre'),
    ondrop: (e) => { if (arrastrada) return; e.preventDefault(); zona.classList.remove('zona--sobre'); const a = [...e.dataTransfer.files]; if (a.length) subir(a); },
  }, h('label', { for: 'elegir-fotos', class: 'zona__texto' }, 'Elegí las fotos o arrastralas hasta acá', h('small', {}, 'Podés cargar varias a la vez. Se reducen solas a un tamaño liviano para la web.')), entrada);
  const vacio = h('p', { class: 'vacio' }, 'Todavía no hay fotos. La primera que cargues será la portada.');

  vaciar(raiz).append(
    h('p', { class: 'migas' }, h('a', { href: '#productos' }, 'Productos'), ' › ',
      h('a', { href: `#producto/${modeloId}` }, modelo.nombre), ' › Fotos'),
    h('div', { class: 'titulo-fila' }, h('h1', {}, `Fotos de ${modelo.nombre}`),
      h('a', { class: 'btn', href: `#producto/${modeloId}` }, 'Volver al producto')),
    h('section', { class: 'bloque' },
      h('p', { class: 'ayuda' }, 'La portada es la foto que se ve en el catálogo. Cambiá el orden con las flechas o arrastrando. Si una foto es de una tela puntual, elegila en "Tela".'),
      zona, progreso, errores, estado, vacio, lista));
  dibujar();
}
