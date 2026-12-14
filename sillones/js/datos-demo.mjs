// Datos de demostración: lee el JSON de demo/catalogo.json (ya cargado). Sin fetch ni window.
// Misma interfaz que datos-supabase.mjs.
import { validarConsulta } from '../lib/consulta.mjs';
import { generarCodigo } from '../lib/arrepentimiento.mjs';

const copiar = (x) => structuredClone(x);

export function crearDatosDemo(json, {
  baseFotos = new URL('../demo/fotos/', import.meta.url).href,
  storage = globalThis.localStorage,
} = {}) {
  // Si el panel demo (js/admin/datos-admin-demo.mjs) guardó cambios, el catálogo los muestra:
  // un modelo editado reemplaza al del JSON (mismo id) y los creados en el panel se suman.
  function modelos() {
    let admin = [];
    try {
      const g = JSON.parse(storage?.getItem('dem-admin-v1') ?? 'null');
      if (Array.isArray(g?.modelos)) admin = g.modelos;
    } catch { /* se ignora: se usa el JSON */ }
    if (!admin.length) return json.modelos;
    const editados = new Map(admin.map((m) => [m.id, m]));
    const base = json.modelos.map((m) => editados.get(m.id) ?? m);
    return [...base, ...admin.filter((m) => !json.modelos.some((x) => x.id === m.id))];
  }
  const publicados = () => modelos().filter((m) => m.publicado);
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
    // Demo: sin servidor ni búsqueda de pedidos; la solicitud queda en localStorage['dem-arrepentimientos'].
    async solicitarArrepentimiento({ numero, email, motivo = '' }) {
      const codigo = generarCodigo();
      let lista = [];
      try { lista = JSON.parse(storage.getItem('dem-arrepentimientos') ?? '[]'); } catch { lista = []; }
      lista.push({ codigo, numero, email, motivo, creadoEn: new Date().toISOString() });
      storage.setItem('dem-arrepentimientos', JSON.stringify(lista));
      return { status: 200, cuerpo: { codigo, fueraDePlazo: false } };
    },
    urlFoto(path) {
      return /^(data|blob):/.test(path) ? path : baseFotos + path;
    },
  };
}
