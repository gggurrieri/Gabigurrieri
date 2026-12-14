// Mensajes de resultado de las pantallas del panel (verde "Guardado ✓" / rojo con lista de errores).
import { h, vaciar } from './dom.mjs';

export function decir(cont, tipo, texto, lista = []) {
  vaciar(cont);
  if (!texto) return;
  cont.append(h('div', { class: `aviso aviso--${tipo === 'ok' ? 'ok' : 'error'}`, role: tipo === 'ok' ? 'status' : 'alert' },
    texto, lista.length ? h('ul', {}, lista.map((t) => h('li', {}, t))) : null));
}
