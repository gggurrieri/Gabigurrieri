// Datos del panel en modo demostración: todo queda en localStorage['dem-admin-v1'].
// Misma interfaz que datos-admin-supabase.mjs. Sin login.
import { validarModelo, validarParaPublicar } from '../../lib/modelos-admin.mjs';

const CLAVE = 'dem-admin-v1';
const copiar = (x) => structuredClone(x);

export function crearDatosAdminDemo(json, { storage = globalThis.localStorage } = {}) {
  function leer() {
    try {
      const guardado = JSON.parse(storage.getItem(CLAVE));
      if (guardado && Array.isArray(guardado.modelos)) return guardado;
    } catch { /* se siembra de nuevo */ }
    return { modelos: copiar(json.modelos) };
  }
  const escribir = (estado) => storage.setItem(CLAVE, JSON.stringify(estado));
  const nuevoId = () => (globalThis.crypto?.randomUUID?.() ?? `m-${Date.now()}-${Math.random().toString(16).slice(2)}`);

  return {
    modo: 'demo',
    async sesion() { return { email: 'demostración' }; },
    async ingresar() { return { email: 'demostración' }; },
    async salir() {},
    async listarModelos() { return copiar(leer().modelos); },
    async obtenerModelo(id) {
      const m = leer().modelos.find((x) => x.id === id);
      return m ? copiar(m) : null;
    },
    async guardarModelo(modelo) {
      if (validarModelo(modelo).length) throw new Error('datos_invalidos');
      const estado = leer();
      const id = modelo.id ?? nuevoId();
      if (estado.modelos.some((x) => x.slug === modelo.slug && x.id !== id)) throw new Error('slug_repetido');
      const previo = estado.modelos.find((x) => x.id === id);
      const nuevo = {
        ...copiar(modelo), id,
        fotos: previo ? previo.fotos : [],       // las fotos se manejan en otra pantalla
        creadoEn: previo?.creadoEn ?? new Date().toISOString(),
      };
      if (previo) estado.modelos[estado.modelos.indexOf(previo)] = nuevo;
      else estado.modelos.unshift(nuevo);
      escribir(estado);
      return copiar(nuevo);
    },
    async borrarModelo(id) {
      const estado = leer();
      estado.modelos = estado.modelos.filter((x) => x.id !== id);
      escribir(estado);
    },
    async publicar(id, valor) {
      const estado = leer();
      const m = estado.modelos.find((x) => x.id === id);
      if (!m) throw new Error('no_encontrado');
      if (valor && validarParaPublicar(m).length) throw new Error('no_publicable');
      m.publicado = !!valor;
      escribir(estado);
    },
  };
}
