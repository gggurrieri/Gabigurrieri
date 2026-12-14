// Contenido del sitio: textos, preguntas frecuentes, contacto, pagos y legales (#contenido).
import { h, vaciar } from './dom.mjs';
import { decir } from './avisos.mjs';
import { validarContenido, moverElemento } from './contenido-logica.mjs';
import { numeroWhatsapp } from './consultas-logica.mjs';

export const AVISO_CUOTAS = 'Tiene que coincidir con lo configurado en Nave';
const LEGALES = [
  ['razonSocial', 'Razón social'], ['cuit', 'CUIT'], ['dataFiscalUrl', 'Dirección (URL) de Data Fiscal'], ['dataFiscalQr', 'Imagen del QR de Data Fiscal'],
];

export async function pantallaContenido(ctx) {
  const { datos, raiz } = ctx;
  const cfg = await datos.obtenerConfig();
  // Copia de trabajo con todos los campos de esta pantalla.
  const c = {
    titulo: cfg.contenido_inicio?.titulo ?? '', bajada: cfg.contenido_inicio?.bajada ?? '',
    quienes: cfg.contenido_quienes_somos ?? '',
    preguntas: (cfg.preguntas ?? []).map((p) => ({ ...p })),
    whatsapp: cfg.whatsapp ?? '', cbu_alias: cfg.cbu_alias ?? '',
    legales: { ...(cfg.legales ?? {}) },
    descuento: cfg.descuento_transferencia_pct ?? 0, cuotas: cfg.cuotas_sin_interes ?? 0,
  };
  const foto = () => JSON.stringify(c);
  let guardado = foto();
  ctx.ponerGuardia(() => foto() !== guardado);
  const mensaje = h('div', { class: 'mensajes' });
  const contPreguntas = h('div', { class: 'preguntas' });

  const texto = (etiqueta, obj, k, { largo = false, id } = {}) => {
    const el = h(largo ? 'textarea' : 'input', { id, ...(largo ? { rows: 5 } : { type: 'text' }), value: obj[k] ?? '', oninput: () => { obj[k] = el.value; } });
    if (largo) el.value = obj[k] ?? '';
    return h('label', {}, etiqueta, el);
  };
  const numero = (etiqueta, k, id) => {
    const el = h('input', { id, type: 'number', inputmode: 'numeric', step: '1', value: c[k] ?? '', oninput: () => { c[k] = el.value === '' ? null : Number(el.value); } });
    return h('label', {}, etiqueta, el);
  };

  function dibujarPreguntas() {
    vaciar(contPreguntas);
    c.preguntas.forEach((p, i) => contPreguntas.append(h('div', { class: 'pregunta', 'data-pregunta': i },
      h('label', {}, `Pregunta ${i + 1}`, h('input', { type: 'text', 'aria-label': `Pregunta ${i + 1}`, value: p.pregunta ?? '', oninput: (e) => { p.pregunta = e.target.value; } })),
      h('label', {}, `Respuesta ${i + 1}`, (() => { const t = h('textarea', { rows: 3, 'aria-label': `Respuesta ${i + 1}`, oninput: () => { p.respuesta = t.value; } }); t.value = p.respuesta ?? ''; return t; })()),
      h('div', { class: 'barra-acciones barra-acciones--fija' },
        h('button', { type: 'button', class: 'btn btn--chico', disabled: i === 0, 'aria-label': `Subir la pregunta ${i + 1}`, onclick: () => { c.preguntas = moverElemento(c.preguntas, i, -1); dibujarPreguntas(); } }, '↑ Subir'),
        h('button', { type: 'button', class: 'btn btn--chico', disabled: i === c.preguntas.length - 1, 'aria-label': `Bajar la pregunta ${i + 1}`, onclick: () => { c.preguntas = moverElemento(c.preguntas, i, 1); dibujarPreguntas(); } }, '↓ Bajar'),
        h('button', { type: 'button', class: 'btn btn--chico btn--peligro', 'aria-label': `Quitar la pregunta ${i + 1}`, onclick: () => { c.preguntas.splice(i, 1); dibujarPreguntas(); } }, 'Quitar')))));
    if (!c.preguntas.length) contPreguntas.append(h('p', { class: 'ayuda' }, 'Todavía no hay preguntas frecuentes.'));
  }

  async function guardar() {
    const parcial = {
      contenido_inicio: { titulo: c.titulo.trim(), bajada: c.bajada.trim() },
      contenido_quienes_somos: c.quienes.trim(),
      preguntas: c.preguntas.map((p) => ({ pregunta: String(p.pregunta ?? '').trim(), respuesta: String(p.respuesta ?? '').trim() })),
      whatsapp: c.whatsapp.trim() ? numeroWhatsapp(c.whatsapp) ?? c.whatsapp.trim() : '',
      cbu_alias: c.cbu_alias.trim(),
      legales: Object.fromEntries(Object.entries(c.legales).map(([k, v]) => [k, String(v ?? '').trim()])),
      descuento_transferencia_pct: c.descuento, cuotas_sin_interes: c.cuotas,
    };
    const errores = validarContenido(parcial);
    if (errores.length) { decir(mensaje, 'error', 'No se guardó. Corregí estos datos:', errores); return; }
    try {
      await datos.guardarConfig(parcial);
      c.whatsapp = parcial.whatsapp;           // se ve cómo quedó guardado (solo dígitos, con código de país)
      guardado = foto();
      vaciar(raiz); armar();
      decir(mensaje, 'ok', 'Guardado ✓ Los cambios ya se ven en la tienda.');
    } catch (err) { decir(mensaje, 'error', ctx.textoError(err)); }
  }

  function armar() {
    raiz.append(
      h('h1', {}, 'Contenido'),
      h('form', { class: 'editor', novalidate: true, onsubmit: (e) => { e.preventDefault(); guardar(); } },
        h('section', { class: 'bloque' }, h('h2', {}, 'Página de inicio'),
          h('div', { class: 'grilla-form' }, texto('Título', c, 'titulo', { id: 'c-titulo' }), texto('Bajada', c, 'bajada', { id: 'c-bajada' }))),
        h('section', { class: 'bloque' }, h('h2', {}, 'Quiénes somos'), texto('Texto', c, 'quienes', { largo: true, id: 'c-quienes' })),
        h('section', { class: 'bloque' }, h('h2', {}, 'Preguntas frecuentes'),
          h('p', { class: 'ayuda' }, 'Se muestran en este orden. Usá las flechas para ordenarlas.'),
          contPreguntas,
          h('button', { type: 'button', class: 'btn', onclick: () => { c.preguntas.push({ pregunta: '', respuesta: '' }); dibujarPreguntas(); } }, 'Agregar pregunta')),
        h('section', { class: 'bloque' }, h('h2', {}, 'Contacto y pagos'),
          h('div', { class: 'grilla-form' },
            h('div', {}, texto('WhatsApp', c, 'whatsapp', { id: 'c-whatsapp' }), h('small', {}, 'Con código de área, por ejemplo 11 5555 1234. Se guarda con el 54 y el 9 delante.')),
            texto('CBU o alias para transferencias', c, 'cbu_alias', { id: 'c-cbu' }),
            numero('Descuento por transferencia (%)', 'descuento', 'c-descuento'),
            h('div', {}, numero('Cuotas sin interés', 'cuotas', 'c-cuotas'),
              h('small', { 'data-aviso-cuotas': true }, h('strong', {}, AVISO_CUOTAS)),
              h('small', {}, 'Poné 0 para no mostrar cuotas.')))),
        h('section', { class: 'bloque' }, h('h2', {}, 'Legales'),
          h('p', { class: 'ayuda' }, 'Datos que se muestran al pie de todas las páginas.'),
          h('div', { class: 'grilla-form' }, LEGALES.map(([k, e]) => texto(e, c.legales, k)))),
        mensaje,
        h('div', { class: 'barra-acciones' }, h('button', { type: 'submit', class: 'btn btn--primario' }, 'Guardar'))));
    dibujarPreguntas();
  }
  vaciar(raiz);
  armar();
}
