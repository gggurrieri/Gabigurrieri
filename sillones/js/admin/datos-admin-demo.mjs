// Datos del panel en modo demostración: todo queda en localStorage['dem-admin-v1'].
// Misma interfaz que datos-admin-supabase.mjs. Sin login.
import { validarModelo, validarParaPublicar } from '../../lib/modelos-admin.mjs';
import { esTransicionValida, filtrarPedidos, ordenarPedidos, alertaPendiente, puedeRevertirArrepentimiento } from './pedidos-logica.mjs';
import { ESTADOS_CONSULTA } from './consultas-logica.mjs';
import { validarZonas } from './envios-logica.mjs';
import { validarContenido } from './contenido-logica.mjs';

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
  // Lo que no se editó se siembra del JSON (demo/catalogo.json y demo/pedidos.json); se escribe solo al editar.
  const sembrar = (estado) => ({
    zonas: copiar(json.zonas ?? []), config: copiar(json.config ?? {}),
    pedidos: copiar(json.pedidos ?? []), consultas: copiar(json.consultas ?? []), ...estado,
  });
  function leer() {
    try {
      const guardado = JSON.parse(storage.getItem(CLAVE));
      if (guardado && Array.isArray(guardado.modelos)) return sembrar(guardado);
    } catch { /* se siembra de nuevo */ }
    return sembrar({ modelos: copiar(json.modelos) });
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
    // ───── Pedidos ─────
    // Misma interfaz que Supabase: una página de `tamano` pedidos (más nuevos primero) con filtros; `hayMas`
    // dice si queda otra página. Las alertas sin revisar se piden aparte (listarAlertasPendientes).
    async listarPedidos({ estado = 'todos', q = '', pagina = 0, tamano = 50 } = {}) {
      const todos = filtrarPedidos(leer().pedidos, { estado, q })
        .sort((a, b) => String(b.creadoEn).localeCompare(String(a.creadoEn)) || b.numero - a.numero);
      return { pedidos: copiar(todos.slice(pagina * tamano, (pagina + 1) * tamano)), hayMas: todos.length > (pagina + 1) * tamano };
    },
    async listarAlertasPendientes() {
      return copiar(ordenarPedidos(leer().pedidos.filter(alertaPendiente)));
    },
    async obtenerPedido(id) {
      const p = leer().pedidos.find((x) => x.id === id);
      return p ? copiar(p) : null;
    },
    // `cambios`: { estado } (solo siguiente paso o cancelado) y/o { revisarAlerta: '<código que vio el admin>' }.
    // Marcar una alerta como revisada no la borra: guarda cuándo y quién. Pasar a pagado deja constancia de que fue a mano.
    async actualizarPedido(id, cambios) {
      const estado = leer();
      const p = estado.pedidos.find((x) => x.id === id);
      if (!p) throw new Error('no_encontrado');
      if ('alerta' in cambios) throw new Error('datos_invalidos');       // la alerta nunca se borra desde el panel
      const ahora = new Date().toISOString();
      if (cambios.revisarAlerta !== undefined) {
        if (!p.alerta || p.alertaRevisadaEn || p.alerta !== cambios.revisarAlerta) throw new Error('pedido_modificado');
        p.alertaRevisadaEn = ahora; p.alertaRevisadaPor = 'demostración';
      }
      if (cambios.estado !== undefined) {
        if (!esTransicionValida(p.estado, cambios.estado)) throw new Error('transicion_invalida');
        p.estado = cambios.estado;
        if (cambios.estado === 'entregado') p.entregadoEn = ahora;
        if (cambios.estado === 'pagado') { p.pagoManualEn = ahora; p.pagoManualPor = 'demostración'; }
      }
      escribir(estado);
      return copiar(p);
    },
    // ───── Arrepentimientos ─────
    async atenderArrepentimiento(pedidoId, codigo) {
      const estado = leer();
      const p = estado.pedidos.find((x) => x.id === pedidoId);
      if (!p) throw new Error('no_encontrado');
      const a = p.arrepentimiento;
      if (!a || a.codigo !== codigo || a.atendido) throw new Error('pedido_modificado');
      Object.assign(a, { atendido: true, atendidoEn: new Date().toISOString(), atendidoPor: 'demostración' });
      escribir(estado);
      return copiar(p);
    },
    async revertirArrepentimiento(id) {
      const estado = leer();
      const p = estado.pedidos.find((x) => x.id === id);
      if (!p) throw new Error('no_encontrado');
      if (!puedeRevertirArrepentimiento(p)) throw new Error('transicion_invalida');
      Object.assign(p, {
        estado: p.estadoAntesArrepentimiento, estadoAntesArrepentimiento: null,
        arrepentimientoRevertidoEn: new Date().toISOString(), arrepentimientoRevertidoPor: 'demostración',
      });
      escribir(estado);
      return copiar(p);
    },
    // ───── Consultas ─────
    async listarConsultas() { return copiar(leer().consultas); },
    async actualizarConsulta(id, { estado: nuevo }) {
      if (!(nuevo in ESTADOS_CONSULTA)) throw new Error('datos_invalidos');
      const estado = leer();
      const c = estado.consultas.find((x) => x.id === id);
      if (!c) throw new Error('no_encontrado');
      c.estado = nuevo;
      escribir(estado);
      return copiar(c);
    },
    async urlFotoConsulta() { return null; },     // en demo la foto de la consulta no se guarda
    // ───── Envíos y contenido ─────
    async listarZonas() { return copiar(leer().zonas.slice().sort((a, b) => a.cpDesde - b.cpDesde)); },
    async guardarZonas(zonas) {
      const errores = validarZonas(zonas);
      if (errores.length) throw Object.assign(new Error('zonas_invalidas'), { errores });
      const estado = leer();
      estado.zonas = zonas.map((z) => ({ ...copiar(z), nombre: z.nombre.trim(), id: z.id ?? nuevoId() }))
        .sort((a, b) => a.cpDesde - b.cpDesde);
      escribir(estado);
      return copiar(estado.zonas);
    },
    async obtenerConfig() { return copiar(leer().config); },
    async guardarConfig(parcial) {
      if (validarContenido(parcial).length) throw new Error('datos_invalidos');
      const estado = leer();
      estado.config = { ...estado.config, ...copiar(parcial) };
      escribir(estado);
      return copiar(estado.config);
    },
  };
}
