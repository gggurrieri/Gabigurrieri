// Envíos: tabla de zonas por código postal e interruptor de retiro (#envios).
import { h, vaciar } from './dom.mjs';
import { decir } from './avisos.mjs';
import { validarZonas } from './envios-logica.mjs';
import { formatoPesos } from '../../lib/precio.mjs';

const num = (v) => (v === '' ? null : Number(v));

export async function pantallaEnvios(ctx) {
  const { datos, raiz } = ctx;
  let zonas = await datos.listarZonas();
  const cfg = await datos.obtenerConfig();
  const retiro = { habilitado: !!cfg.retiro_habilitado, direccion: cfg.retiro_direccion ?? '' };
  const instantanea = () => JSON.stringify([zonas, retiro]);
  let guardado = instantanea();
  ctx.ponerGuardia(() => instantanea() !== guardado);
  const mensaje = h('div', { class: 'mensajes' });
  const cuerpo = h('tbody');

  function campo(z, clave, etiqueta, i, { texto = false } = {}) {
    const input = h('input', {
      type: texto ? 'text' : 'number', inputmode: texto ? null : 'numeric', step: texto ? null : '1', 'aria-label': `${etiqueta}, zona ${i + 1}`,
      value: z[clave] ?? '',
      oninput: () => { z[clave] = texto ? input.value : num(input.value); },
    });
    return input;
  }
  function dibujar() {
    vaciar(cuerpo);
    zonas.forEach((z, i) => cuerpo.append(h('tr', { 'data-zona': i },
      h('td', {}, campo(z, 'nombre', 'Nombre', i, { texto: true })),
      h('td', {}, campo(z, 'cpDesde', 'CP desde', i)),
      h('td', {}, campo(z, 'cpHasta', 'CP hasta', i)),
      h('td', {}, campo(z, 'costo', 'Costo ($)', i)),
      h('td', {}, campo(z, 'plazoDias', 'Plazo (días)', i)),
      h('td', { class: 'acciones' }, h('button', { type: 'button', class: 'btn btn--chico btn--peligro', 'aria-label': `Quitar la zona ${i + 1}`, onclick: () => { zonas.splice(i, 1); dibujar(); } }, 'Quitar')))));
    if (!zonas.length) cuerpo.append(h('tr', {}, h('td', { colspan: 6, class: 'vacio' }, 'No hay zonas: ningún código postal tiene envío a domicilio.')));
  }

  async function guardar() {
    const errores = validarZonas(zonas);
    if (errores.length) { decir(mensaje, 'error', 'No se guardó. Corregí estos datos:', errores); return; }
    try {
      zonas = await datos.guardarZonas(zonas);
      await datos.guardarConfig({ retiro_habilitado: retiro.habilitado, retiro_direccion: retiro.direccion });
      guardado = instantanea();
      dibujar();
      decir(mensaje, 'ok', 'Guardado ✓ Los envíos ya están actualizados en la tienda.');
    } catch (err) {
      decir(mensaje, 'error', err?.errores ? 'No se guardó. Corregí estos datos:' : ctx.textoError(err), err?.errores ?? []);
    }
  }

  const direccion = h('input', { id: 'retiro-direccion', type: 'text', value: retiro.direccion, oninput: () => { retiro.direccion = direccion.value; } });
  vaciar(raiz).append(
    h('h1', {}, 'Envíos'),
    h('form', { class: 'editor', novalidate: true, onsubmit: (e) => { e.preventDefault(); guardar(); } },
      h('section', { class: 'bloque' },
        h('h2', {}, 'Zonas de envío'),
        h('p', { class: 'ayuda' }, `Cada zona cubre un rango de códigos postales (4 dígitos) y tiene su costo en pesos (por ejemplo ${formatoPesos(25000)}). Una zona no puede pisarse con otra.`),
        h('div', { class: 'tabla-scroll' }, h('table', { class: 'tabla tabla--form' },
          h('thead', {}, h('tr', {}, ['Nombre', 'CP desde', 'CP hasta', 'Costo ($)', 'Plazo (días)', ''].map((t) => h('th', { scope: 'col' }, t)))),
          cuerpo)),
        h('button', { type: 'button', class: 'btn', onclick: () => { zonas.push({ nombre: '', cpDesde: null, cpHasta: null, costo: 0, plazoDias: 0 }); dibujar(); } }, 'Agregar zona')),
      h('section', { class: 'bloque' },
        h('h2', {}, 'Retiro en el local'),
        h('label', { class: 'tilde' }, h('input', { type: 'checkbox', id: 'retiro-habilitado', checked: retiro.habilitado, onchange: (e) => { retiro.habilitado = e.target.checked; } }),
          'Los clientes pueden retirar por el local'),
        h('label', {}, 'Dirección de retiro', direccion)),
      mensaje,
      h('div', { class: 'barra-acciones' }, h('button', { type: 'submit', class: 'btn btn--primario' }, 'Guardar'))));
  dibujar();
}
