// Datos del panel en modo demostración: todo queda en localStorage['dem-admin-v1'].
// Misma interfaz que datos-admin-supabase.mjs. Sin login.
import { validarModelo, validarParaPublicar } from '../../lib/modelos-admin.mjs';

const CLAVE = 'dem-admin-v1';
const copiar = (x) => structuredClone(x);
const CUOTA = 'sin_espacio';

// Blob → data URL (en demo la foto vive dentro de localStorage).
async function aDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type || 'image/webp'};base64,${btoa(bin)}`;
}

export function crearDatosAdminDemo(json, { storage = globalThis.localStorage, baseFotos = new URL('../../demo/fotos/', import.meta.url).href } = {}) {
  function leer() {
    try {
      const guardado = JSON.parse(storage.getItem(CLAVE));
      if (guardado && Array.isArray(guardado.modelos)) return guardado;
    } catch { /* se siembra de nuevo */ }
    return { modelos: copiar(json.modelos) };
  }
  const escribir = (estado) => {
    try { storage.setItem(CLAVE, JSON.stringify(estado)); }
    catch { throw new Error(CUOTA); }
  };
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
    // Fotos: en demo el archivo se guarda como data URL dentro del propio modelo, y el catálogo público
    // demo lee ese mismo estado (js/datos-demo.mjs).
    urlFoto: (path) => (/^(data|blob|https?):/.test(path) ? path : baseFotos + path),
    async listarFotos(modeloId) {
      const m = leer().modelos.find((x) => x.id === modeloId);
      return m ? copiar((m.fotos ?? []).slice().sort((a, b) => a.orden - b.orden)) : [];
    },
    async subirFoto(modeloId, blob, { telaId = null } = {}) {
      const path = await aDataUrl(blob);
      const estado = leer();
      const m = estado.modelos.find((x) => x.id === modeloId);
      if (!m) throw new Error('no_encontrado');
      m.fotos = m.fotos ?? [];
      const foto = { id: nuevoId(), path, orden: m.fotos.length, esPortada: m.fotos.length === 0, telaId };
      m.fotos.push(foto);
      escribir(estado);
      return copiar(foto);
    },
    // `cambios`: [{ id, orden, esPortada, telaId }] de las fotos que cambian.
    async actualizarFotos(modeloId, cambios) {
      const estado = leer();
      const m = estado.modelos.find((x) => x.id === modeloId);
      if (!m) throw new Error('no_encontrado');
      for (const c of cambios) {
        const f = (m.fotos ?? []).find((x) => x.id === c.id);
        if (f) Object.assign(f, { orden: c.orden, esPortada: !!c.esPortada, telaId: c.telaId ?? null });
      }
      escribir(estado);
    },
    async borrarFoto(id) {
      const estado = leer();
      for (const m of estado.modelos) m.fotos = (m.fotos ?? []).filter((f) => f.id !== id);
      escribir(estado);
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
