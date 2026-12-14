// Datos de demostración: lee el JSON de demo/catalogo.json (ya cargado). Sin fetch ni window.
// Misma interfaz que datos-supabase.mjs.
import { validarConsulta } from '../lib/consulta.mjs';

const copiar = (x) => structuredClone(x);

export function crearDatosDemo(json, {
  baseFotos = new URL('../demo/fotos/', import.meta.url).href,
  storage = globalThis.localStorage,
} = {}) {
  const publicados = () => json.modelos.filter((m) => m.publicado);
  return {
    async listarModelos() {
      return copiar(publicados());
    },
    async obtenerModelo(slug) {
      const m = publicados().find((x) => x.slug === slug);
      return m ? copiar(m) : null;
    },
    async obtenerConfig() {
      return copiar(json.config);
    },
    async listarZonas() {
      return copiar(json.zonas);
    },
    // Demo: la consulta queda en localStorage['dem-consultas'] (la foto no se guarda).
    async enviarConsulta(consulta) {
      if (Object.keys(validarConsulta(consulta)).length) throw new Error('Consulta inválida');
      const { foto, ...resto } = consulta;
      let lista = [];
      try { lista = JSON.parse(storage.getItem('dem-consultas') ?? '[]'); } catch { lista = []; }
      lista.push({ ...resto, tieneFoto: !!foto, estado: 'nueva', creadoEn: new Date().toISOString() });
      storage.setItem('dem-consultas', JSON.stringify(lista));
      return { ok: true };
    },
    urlFoto(path) {
      return baseFotos + path;
    },
  };
}
