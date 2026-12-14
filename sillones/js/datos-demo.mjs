// Datos de demostración: lee el JSON de demo/catalogo.json (ya cargado). Sin fetch ni window.
// Misma interfaz que datos-supabase.mjs.

const copiar = (x) => structuredClone(x);

export function crearDatosDemo(json, baseFotos = new URL('../demo/fotos/', import.meta.url).href) {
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
    urlFoto(path) {
      return baseFotos + path;
    },
  };
}
