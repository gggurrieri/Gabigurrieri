// Ficha de producto: configurador (cuerpos, tela, orientación), precio, "¿entra?" y envío.
// La URL refleja la combinación elegida: producto.html?m=<slug>&o=<opcion>&t=<tela>&ori=<izquierda|derecha>
import { montarLayout } from './layout.mjs';
import { precioCombinacion, precioDesde, precioTransferencia, textoCuotas, formatoPesos, porcentajeDescuento } from '../lib/precio.mjs';
import { entraEnEspacio, sugerirOpcion, dibujoMedidas } from '../lib/medidas.mjs';
import { cotizarEnvio } from '../lib/envio.mjs';
import { validarConsulta, FOTO_MAX_BYTES } from '../lib/consulta.mjs';
import { crearCarrito } from '../lib/carrito.mjs';

function el(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto != null) e.textContent = texto;
  return e;
}

const cuerpos = (n) => (n === 1 ? '1 cuerpo' : `${n} cuerpos`);
const MOTIVOS = { ancho: 'ancho', profundidad: 'profundidad', puerta: 'puerta' };

// Agrega la combinación elegida al carrito (localStorage) y devuelve el ítem agregado.
export function alAgregar(seleccion, storage = globalThis.localStorage) {
  const item = { modeloSlug: seleccion.modeloSlug, opcionId: seleccion.opcionId, telaId: seleccion.telaId,
    orientacion: seleccion.orientacion ?? null, cantidad: 1 };
  crearCarrito(storage).agregar(item);
  return item;
}

function disponible(modelo, opcionId, telaId) {
  try { precioCombinacion(modelo, { opcionId, telaId }); return true; } catch { return false; }
}

// Combinación inicial: la del precio "desde".
function combinacionDesde(modelo) {
  const desde = precioDesde(modelo);
  for (const o of modelo.opciones) {
    for (const t of modelo.telas) {
      if (disponible(modelo, o.id, t.id) && precioCombinacion(modelo, { opcionId: o.id, telaId: t.id }).precio === desde) {
        return { opcionId: o.id, telaId: t.id };
      }
    }
  }
  return null;
}

function seleccionInicial(modelo, params) {
  const base = combinacionDesde(modelo);
  const o = params.get('o');
  const t = params.get('t');
  let sel = base;
  if (o && t && disponible(modelo, o, t)) sel = { opcionId: o, telaId: t };
  const ori = params.get('ori');
  return { ...sel, ori: modelo.tieneOrientacion && (ori === 'izquierda' || ori === 'derecha') ? ori : null };
}

// Fotos de la tela elegida primero, después las generales; si no hay, la portada.
function fotosDe(modelo, telaId) {
  const todas = [...(modelo.fotos ?? [])].sort((a, b) => a.orden - b.orden);
  const lista = [...todas.filter((f) => f.telaId === telaId), ...todas.filter((f) => !f.telaId)];
  if (lista.length) return lista;
  const portada = todas.find((f) => f.esPortada) ?? todas[0];
  return portada ? [portada] : [];
}

function noDisponible() {
  const cont = document.getElementById('ficha');
  const d = el('div', 'ficha-vacia');
  d.dataset.noDisponible = '';
  d.append(el('h1', null, 'Este sillón ya no está disponible'));
  const a = el('a', 'boton', 'Ver el catálogo');
  a.href = `productos.html${location.search.includes('demo=1') ? '?demo=1' : ''}`;
  d.append(a);
  cont.replaceChildren(d);
}

function radioGrupo({ nombre, legend, items, valor, alCambiar }) {
  const fs = el('fieldset', 'grupo');
  fs.append(el('legend', 'grupo__titulo', legend));
  const fila = el('div', 'grupo__fila');
  for (const it of items) {
    const label = el('label', 'opcion-radio');
    const input = document.createElement('input');
    input.type = 'radio'; input.name = nombre; input.value = it.valor;
    input.checked = it.valor === valor;
    input.disabled = !!it.deshabilitado;
    input.addEventListener('change', () => alCambiar(it.valor));
    label.append(input);
    if (it.color) {
      const m = el('span', 'opcion-radio__muestra');
      m.style.background = it.color;
      m.setAttribute('aria-hidden', 'true');
      label.append(m);
    }
    label.append(el('span', null, it.texto));
    if (it.extra) label.append(el('small', null, it.extra));
    fila.append(label);
  }
  fs.append(fila);
  return fs;
}

function leerFoto(archivo) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(new Error('No pudimos leer la foto'));
    r.readAsDataURL(archivo);
  });
}

export async function iniciar() {
  const { datos, config } = await montarLayout({ titulo: 'Producto' });
  const params = new URLSearchParams(location.search);
  const modelo = await datos.obtenerModelo(params.get('m') ?? '');
  if (!modelo || !combinacionDesde(modelo)) { noDisponible(); return; }
  const zonas = await datos.listarZonas();
  document.title = `${modelo.nombre} — DEM Hogar, deco y confort`;

  const sel = seleccionInicial(modelo, params);
  let espacio = null;
  const cont = document.getElementById('ficha');

  const opcionesActivas = modelo.opciones.filter((o) => o.activo);
  const telasActivas = modelo.telas.filter((t) => t.activo);

  // Estructura fija; cada cambio repinta solo las partes que dependen de la selección.
  const galeria = el('div', 'ficha__galeria');
  const foto = el('div', 'ficha__foto');
  const miniaturas = el('div', 'ficha__miniaturas');
  galeria.append(foto, miniaturas);

  const info = el('div', 'ficha__info');
  const titulo = el('h1', null, modelo.nombre);
  const desc = modelo.descripcion ? el('p', 'ficha__desc', modelo.descripcion) : null;
  const bloquePrecio = el('div', 'ficha__precio'); bloquePrecio.dataset.bloquePrecio = '';
  const selectores = el('div', 'ficha__selectores');
  const medidas = el('p', 'ficha__medidas');
  const dibujo = el('div', 'ficha__dibujo'); dibujo.dataset.dibujo = '';
  const aviso = el('p', 'ficha__aviso'); aviso.dataset.aviso = ''; aviso.setAttribute('role', 'alert');
  const agregar = el('button', 'boton', 'Agregar al carrito'); agregar.type = 'button';
  const agregado = el('p', 'ficha__agregado'); agregado.dataset.agregado = ''; agregado.setAttribute('role', 'status'); agregado.hidden = true;
  const consulta = el('a', 'boton boton--claro', 'Consultar por WhatsApp');
  consulta.dataset.whatsappFicha = ''; consulta.target = '_blank'; consulta.rel = 'noopener';
  const plazo = el('p', 'ficha__plazo', `Fabricación a pedido: ${modelo.plazoDias} días.`);

  // ¿Entra en mi living?
  const entraSec = el('section', 'ficha__bloque');
  entraSec.append(el('h2', null, '¿Entra en mi living?'));
  const formEntra = el('form', 'ficha__form');
  const campo = (nombre, etiqueta, req) => {
    const l = el('label', null, etiqueta);
    const i = document.createElement('input');
    i.name = nombre; i.type = 'number'; i.inputMode = 'numeric'; i.min = '1'; i.step = '1';
    if (req) i.required = true;
    l.append(i);
    return l;
  };
  const botonEntra = el('button', 'boton boton--claro', '¿Entra?'); botonEntra.type = 'submit';
  formEntra.append(campo('espacio-ancho', 'Ancho (cm)', true), campo('espacio-profundidad', 'Profundidad (cm)', true),
    campo('espacio-puerta', 'Puerta (cm, opcional)', false), botonEntra);
  const resultadoEntra = el('div', 'ficha__resultado'); resultadoEntra.dataset.entra = ''; resultadoEntra.setAttribute('aria-live', 'polite');
  entraSec.append(formEntra, resultadoEntra);

  // Envío
  const envioSec = el('section', 'ficha__bloque');
  envioSec.append(el('h2', null, 'Envío'));
  const formEnvio = el('form', 'ficha__form');
  const lcp = el('label', null, 'Código postal');
  const icp = document.createElement('input');
  icp.name = 'cp'; icp.type = 'text'; icp.autocomplete = 'postal-code'; icp.maxLength = 8;
  lcp.append(icp);
  const botonEnvio = el('button', 'boton boton--claro', 'Calcular envío'); botonEnvio.type = 'submit';
  formEnvio.append(lcp, botonEnvio);
  const resultadoEnvio = el('div', 'ficha__resultado'); resultadoEnvio.dataset.envio = ''; resultadoEnvio.setAttribute('aria-live', 'polite');
  envioSec.append(formEnvio, resultadoEnvio);

  info.append(titulo);
  if (desc) info.append(desc);
  info.append(bloquePrecio, selectores, medidas, dibujo, aviso, agregar, agregado, consulta, plazo);
  if (modelo.aMedida) {
    const a = el('a', 'ficha__medida', 'Pedilo a medida');
    a.href = '#a-medida';
    info.append(a);
  }
  info.append(entraSec, envioSec);
  const caja = el('div', 'ficha');
  caja.append(galeria, info);
  cont.replaceChildren(caja);

  const opcionActual = () => modelo.opciones.find((o) => o.id === sel.opcionId);
  const telaActual = () => modelo.telas.find((t) => t.id === sel.telaId);
  const urlFicha = () => location.href;

  function textoConsulta() {
    const partes = [modelo.nombre, cuerpos(opcionActual().cuerpos), telaActual().nombre];
    if (sel.ori) partes.push(sel.ori);
    return `Hola! Me interesa ${partes.join(' – ')} (${urlFicha()})`;
  }
  const linkWa = (texto) => `https://wa.me/${String(config.whatsapp ?? '').replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`;

  function pintarGaleria() {
    const fotos = fotosDe(modelo, sel.telaId);
    foto.replaceChildren();
    miniaturas.replaceChildren();
    if (!fotos.length) return;
    const img = document.createElement('img');
    img.dataset.fotoPrincipal = '';
    img.src = datos.urlFoto(fotos[0].path);
    img.alt = `${modelo.nombre} en ${telaActual().nombre}`;
    foto.append(img);
    if (fotos.length > 1) {
      for (const f of fotos) {
        const b = el('button', 'ficha__mini'); b.type = 'button';
        b.setAttribute('aria-label', 'Ver foto');
        const m = document.createElement('img');
        m.src = datos.urlFoto(f.path); m.alt = '';
        b.append(m);
        b.addEventListener('click', () => { img.src = datos.urlFoto(f.path); });
        miniaturas.append(b);
      }
    }
  }

  function pintarPrecio() {
    const c = precioCombinacion(modelo, { opcionId: sel.opcionId, telaId: sel.telaId });
    const nodos = [];
    const linea = el('p', 'ficha__precio-linea');
    const p = el('strong', 'ficha__precio-valor', formatoPesos(c.precio)); p.dataset.precio = '';
    linea.append(p);
    if (c.precioAnterior && c.precioAnterior > c.precio) {
      linea.append(' ', el('s', 'ficha__precio-anterior', formatoPesos(c.precioAnterior)),
        ' ', el('span', 'tarjeta__badge ficha__badge', `${porcentajeDescuento(c.precio, c.precioAnterior)}% OFF`));
    }
    nodos.push(linea);
    const cuotas = textoCuotas(config.cuotas_sin_interes ?? 0);
    if (cuotas) nodos.push(el('p', 'ficha__extra', cuotas));
    if (config.descuento_transferencia_pct > 0) {
      nodos.push(el('p', 'ficha__extra', `${formatoPesos(precioTransferencia(c.precio, config.descuento_transferencia_pct))} por transferencia`));
    }
    bloquePrecio.replaceChildren(...nodos);
  }

  function pintarSelectores() {
    const grupos = [];
    if (opcionesActivas.length > 1) {
      grupos.push(radioGrupo({
        nombre: 'opcion', legend: 'Cuerpos', valor: sel.opcionId,
        items: opcionesActivas.map((o) => ({ valor: o.id, texto: cuerpos(o.cuerpos), extra: `${o.ancho} cm`, deshabilitado: !disponible(modelo, o.id, sel.telaId) })),
        alCambiar: (v) => cambiar({ opcionId: v }),
      }));
    }
    if (telasActivas.length > 1) {
      grupos.push(radioGrupo({
        nombre: 'tela', legend: 'Tela', valor: sel.telaId,
        items: telasActivas.map((t) => ({ valor: t.id, texto: t.nombre, color: t.colorHex, deshabilitado: !disponible(modelo, sel.opcionId, t.id) })),
        alCambiar: (v) => cambiar({ telaId: v }),
      }));
    }
    if (modelo.tieneOrientacion) {
      grupos.push(radioGrupo({
        nombre: 'ori', legend: 'Orientación', valor: sel.ori,
        items: [{ valor: 'izquierda', texto: 'Izquierda' }, { valor: 'derecha', texto: 'Derecha' }],
        alCambiar: (v) => cambiar({ ori: v }),
      }));
    }
    selectores.replaceChildren(...grupos);
  }

  function pintarMedidas() {
    const o = opcionActual();
    medidas.textContent = `Medidas: ${o.ancho} cm de ancho × ${o.profundidad} cm de profundidad × ${o.alto} cm de alto` +
      (o.chaise ? ` · chaise ${o.chaise} cm` : '');
    dibujo.innerHTML = dibujoMedidas(o, sel.ori); // SVG armado por nuestro código solo con números
  }

  function pintarEntra() {
    resultadoEntra.replaceChildren();
    if (!espacio) return;
    const r = entraEnEspacio(opcionActual(), espacio);
    if (r.entra) { resultadoEntra.append(el('p', 'ficha__ok', 'Entra ✓')); return; }
    resultadoEntra.append(el('p', 'ficha__no', `No entra: falta espacio de ${MOTIVOS[r.motivo] ?? r.motivo}`));
    const otra = sugerirOpcion(modelo, espacio);
    if (otra && otra !== sel.opcionId) {
      const n = modelo.opciones.find((o) => o.id === otra).cuerpos;
      resultadoEntra.append(el('p', null, `Probá con ${cuerpos(n)}`));
    }
    if (modelo.aMedida) {
      const a = el('a', null, 'Pedilo a medida'); a.href = '#a-medida';
      resultadoEntra.append(el('p', null), a);
    }
  }

  function actualizarUrl() {
    const q = new URLSearchParams(location.search);
    q.set('o', sel.opcionId); q.set('t', sel.telaId);
    if (sel.ori) q.set('ori', sel.ori); else q.delete('ori');
    history.replaceState(null, '', `${location.pathname}?${q}${location.hash}`);
  }

  function pintar() {
    actualizarUrl();
    pintarGaleria(); pintarPrecio(); pintarSelectores(); pintarMedidas(); pintarEntra();
    consulta.href = linkWa(textoConsulta());
  }

  function cambiar(parcial) {
    Object.assign(sel, parcial);
    if (sel.ori) aviso.textContent = '';
    pintar();
    // el foco se pierde al repintar los selectores: lo devolvemos al radio elegido
    const grupo = Object.keys(parcial)[0];
    const nombre = { opcionId: 'opcion', telaId: 'tela', ori: 'ori' }[grupo];
    selectores.querySelector(`input[name="${nombre}"]:checked`)?.focus();
    if (resultadoEnvio.dataset.cp) mostrarEnvio(resultadoEnvio.dataset.cp);
  }

  function mostrarEnvio(texto) {
    resultadoEnvio.dataset.cp = texto;
    const r = cotizarEnvio(texto, zonas);
    resultadoEnvio.replaceChildren();
    if (r.tipo === 'cp_invalido') {
      resultadoEnvio.append(el('p', 'ficha__no', 'Revisá el código postal'));
    } else if (r.tipo === 'zona') {
      resultadoEnvio.append(el('p', 'ficha__ok',
        `Envío ${formatoPesos(r.zona.costo)} · llega en ${r.zona.plazoDias} días hábiles + fabricación (${modelo.plazoDias} días)`));
    } else {
      resultadoEnvio.append(el('p', 'ficha__no', 'No llegamos a ese código postal con envío propio'));
      if (config.retiro_habilitado) {
        resultadoEnvio.append(el('p', null, `Podés retirar por ${config.retiro_direccion}`));
      }
      const wa = el('a', 'boton boton--claro', 'Consultar envío por WhatsApp');
      wa.href = linkWa(`Hola! Quiero consultar el envío de ${modelo.nombre} al código postal ${texto.trim()} (${urlFicha()})`);
      wa.target = '_blank'; wa.rel = 'noopener';
      resultadoEnvio.append(wa);
    }
  }

  formEntra.addEventListener('submit', (e) => {
    e.preventDefault();
    const n = (k) => Number(formEntra.elements[k].value);
    espacio = { ancho: n('espacio-ancho'), profundidad: n('espacio-profundidad') };
    if (formEntra.elements['espacio-puerta'].value !== '') espacio.puerta = n('espacio-puerta');
    pintarEntra();
  });
  formEnvio.addEventListener('submit', (e) => { e.preventDefault(); mostrarEnvio(icp.value); });

  agregar.addEventListener('click', () => {
    if (modelo.tieneOrientacion && !sel.ori) {
      aviso.textContent = 'Elegí la orientación';
      return;
    }
    aviso.textContent = '';
    try {
      alAgregar({ modeloSlug: modelo.slug, opcionId: sel.opcionId, telaId: sel.telaId, orientacion: sel.ori });
    } catch {
      aviso.textContent = 'No pudimos guardar el carrito en este navegador. Revisá que no esté en modo privado o sin espacio, o consultanos por WhatsApp.';
      agregado.hidden = true;
      return;
    }
    agregado.replaceChildren(document.createTextNode('Agregado al carrito. '), Object.assign(el('a', null, 'Ver carrito'), { href: 'carrito.html' }));
    agregado.hidden = false;
  });

  pintar();
  if (modelo.aMedida) montarAMedida({ modelo, datos, telaActual, icp, linkWa });
}

// Formulario "Pedilo a medida": panel que se abre con el link o con #a-medida.
function montarAMedida({ modelo, datos, telaActual, icp, linkWa }) {
  const panel = document.getElementById('a-medida');
  if (!panel) return;
  const form = el('form', 'ficha__form');
  form.noValidate = true;
  const tocados = new Set();
  const errores = {};
  const campo = (nombre, etiqueta, { tipo = 'text', numero = false, ancho = false, area = false } = {}) => {
    const l = el('label', null, etiqueta);
    if (ancho) l.className = 'ficha__campo-ancho';
    const i = document.createElement(area ? 'textarea' : 'input');
    i.name = nombre;
    if (!area) i.type = numero ? 'number' : tipo;
    if (numero) { i.inputMode = 'numeric'; i.min = '1'; i.step = '1'; }
    if (area) i.rows = 3;
    i.addEventListener('input', () => tocados.add(nombre));
    const e = el('small', 'ficha__error'); e.dataset.error = nombre; e.setAttribute('role', 'alert');
    errores[nombre] = e;
    l.append(i, e);
    return l;
  };
  const foto = campo('foto', 'Foto del espacio o de un sillón de referencia (opcional, hasta 5 MB)', { tipo: 'file', ancho: true });
  foto.querySelector('input').accept = 'image/jpeg,image/png,image/webp';
  const trampa = campo('sitio_web', 'No completar este campo');
  trampa.hidden = true; trampa.setAttribute('aria-hidden', 'true');
  trampa.querySelector('input').tabIndex = -1; trampa.querySelector('input').autocomplete = 'off';
  const enviar = el('button', 'boton', 'Enviar consulta'); enviar.type = 'submit';
  form.append(
    campo('ancho', 'Ancho (cm)', { numero: true }), campo('profundidad', 'Profundidad (cm)', { numero: true }),
    campo('alto', 'Alto (cm, opcional)', { numero: true }), campo('tela', 'Tela'),
    campo('cp-consulta', 'Código postal'), campo('nombre', 'Nombre'),
    campo('telefono', 'Teléfono', { tipo: 'tel' }), campo('email', 'Email (opcional)', { tipo: 'email' }),
    campo('mensaje', 'Mensaje (opcional)', { area: true, ancho: true }), foto, trampa, enviar);
  const estado = el('div', 'ficha__resultado'); estado.setAttribute('aria-live', 'polite');
  panel.replaceChildren(el('h2', null, 'Pedilo a medida'),
    el('p', null, 'Contanos las medidas que necesitás y te cotizamos. No se vende online: lo respondemos nosotros.'), form, estado);

  const c = (n) => form.elements[n];
  function abrir() {
    panel.hidden = false;
    if (!tocados.has('tela')) c('tela').value = telaActual().nombre;
    if (!tocados.has('cp-consulta') && icp.value.trim()) c('cp-consulta').value = icp.value.trim();
    panel.scrollIntoView?.({ block: 'start' });
  }
  const num = (n) => (c(n).value.trim() === '' ? undefined : Number(c(n).value));
  const mostrarErrores = (errs) => {
    for (const [n, e] of Object.entries(errores)) e.textContent = errs[n] ?? '';
  };

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    estado.replaceChildren();
    const archivo = c('foto').files?.[0];
    const consulta = {
      modeloId: modelo.id,
      medidas: { ancho: num('ancho'), profundidad: num('profundidad') },
      tela: c('tela').value.trim(), cp: c('cp-consulta').value.trim(),
      nombre: c('nombre').value, telefono: c('telefono').value,
    };
    if (num('alto') !== undefined) consulta.medidas.alto = num('alto');
    if (c('email').value.trim()) consulta.email = c('email').value.trim();
    if (c('sitio_web').value) consulta.sitio_web = c('sitio_web').value; // honeypot: lo completan solo los bots
    if (c('mensaje').value.trim()) consulta.mensaje = c('mensaje').value.trim();
    let errs;
    if (archivo && !/^image\/(jpeg|png|webp)$/.test(archivo.type)) {
      errs = { ...validarConsulta(consulta), foto: 'La foto tiene que ser JPG, PNG o WebP' };
    } else if (archivo && archivo.size > FOTO_MAX_BYTES) {
      errs = { ...validarConsulta(consulta), foto: 'La foto pesa más de 5 MB' };
    } else {
      if (archivo) consulta.foto = await leerFoto(archivo);
      errs = validarConsulta(consulta);
    }
    mostrarErrores(errs);
    if (Object.keys(errs).length) { form.querySelector('[data-error]:not(:empty)')?.closest('label')?.querySelector('input,textarea')?.focus(); return; }
    enviar.disabled = true;
    try {
      await datos.enviarConsulta(consulta);
    } catch {
      enviar.disabled = false;
      estado.append(el('p', 'ficha__no', 'No pudimos enviar la consulta. Probá de nuevo o escribinos por WhatsApp.'));
      return;
    }
    const m = consulta.medidas;
    const texto = `Hola! Te dejé una consulta a medida de ${modelo.nombre}: ${m.ancho} cm de ancho × ${m.profundidad} cm de profundidad` +
      `${m.alto ? ` × ${m.alto} cm de alto` : ''}${consulta.tela ? `, tela ${consulta.tela}` : ''}. Soy ${consulta.nombre.trim()}.`;
    const wa = el('a', 'boton boton--claro', 'Seguir por WhatsApp');
    wa.href = linkWa(texto); wa.target = '_blank'; wa.rel = 'noopener';
    const ok = el('div'); ok.dataset.consultaOk = '';
    ok.append(el('p', 'ficha__ok', '¡Listo! Te respondemos en 24/48 h hábiles'), wa);
    form.hidden = true;
    estado.replaceChildren(ok);
  });

  document.addEventListener('click', (ev) => {
    const a = ev.target.closest?.('a[href="#a-medida"]');
    if (a) { ev.preventDefault(); history.replaceState(null, '', '#a-medida'); abrir(); }
  });
  addEventListener('hashchange', () => { if (location.hash === '#a-medida') abrir(); });
  if (location.hash === '#a-medida') abrir();
}
