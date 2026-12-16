// Datos del panel contra Supabase (Auth con email y contraseña). Recibe un cliente supabase-js v2.
// Las escrituras exigen que el usuario esté en la tabla `admins` (RLS: public.es_admin()).
// Misma interfaz que datos-admin-demo.mjs.
import { modeloDesdeFila, fotoDesdeFila, SELECT_MODELO } from '../../lib/filas.mjs';
import { validarModelo, validarParaPublicar } from '../../lib/modelos-admin.mjs';
import { zonaDesdeFila, configDesdeFilas } from '../../lib/filas.mjs';
import { esTransicionValida, puedeRevertirArrepentimiento } from './pedidos-logica.mjs';
import { ESTADOS_CONSULTA } from './consultas-logica.mjs';
import { validarZonas } from './envios-logica.mjs';
import { validarContenido } from './contenido-logica.mjs';

function comprobar({ data, error }) {
  if (error) {
    if (error.code === '42501' || /row-level security|permission denied/i.test(error.message ?? '')) throw new Error('sin_permiso');
    if (error.code === '23505') throw new Error('slug_repetido');
    throw new Error(error.message || 'error_supabase');
  }
  return data;
}
const nuevoId = () => globalThis.crypto.randomUUID();

// Modelo camelCase → payload snake_case de public.guardar_modelo(p jsonb). Función pura.
export function payloadGuardarModelo(m) {
  return {
    modelo: {
      id: m.id, slug: m.slug, nombre: m.nombre, tipo: m.tipo, material: m.material ?? '',
      descripcion: m.descripcion ?? '', plazo_dias: m.plazoDias, destacado: !!m.destacado,
      publicado: !!m.publicado, no_listado: !!m.noListado, a_medida: !!m.aMedida, tiene_orientacion: !!m.tieneOrientacion,
    },
    opciones: m.opciones.map((o, i) => ({
      id: o.id, cuerpos: o.cuerpos, precio: o.precio, precio_anterior: o.precioAnterior ?? null,
      ancho: o.ancho, profundidad: o.profundidad, alto: o.alto, alto_asiento: o.altoAsiento ?? null,
      chaise: o.chaise ?? null, activo: !!o.activo, orden: i,
    })),
    telas: m.telas.map((t, i) => ({
      id: t.id, nombre: t.nombre, color_hex: t.colorHex, recargo: t.recargo,
      foto_path: t.fotoPath ?? null, activo: !!t.activo, orden: i,
    })),
    desactivadas: (m.desactivadas ?? [])
      .filter((d) => m.opciones.some((o) => o.id === d.opcionId) && m.telas.some((t) => t.id === d.telaId))
      .map((d) => ({ opcion_id: d.opcionId, tela_id: d.telaId })),
  };
}

// Filas de pedidos / arrepentimientos / consultas (snake_case) → objetos del panel (camelCase).
export function pedidoDesdeFila(f, arrepentimiento = null) {
  return {
    id: f.id, numero: f.numero, estado: f.estado, medio: f.medio, cliente: f.cliente ?? {}, entrega: f.entrega ?? {},
    items: f.items ?? [], subtotal: f.subtotal, envio: f.envio, descuento: f.descuento, total: f.total,
    pagoRef: f.pago_ref ?? null, alerta: f.alerta ?? null, resultadoPago: f.resultado_pago ?? null,
    entregadoEn: f.entregado_en ?? null, creadoEn: f.creado_en, arrepentimiento,
    alertaRevisadaEn: f.alerta_revisada_en ?? null, alertaRevisadaPor: f.alerta_revisada_por ?? null,
    pagoManualEn: f.pago_manual_en ?? null, pagoManualPor: f.pago_manual_por ?? null,
    estadoAntesArrepentimiento: f.estado_antes_arrepentimiento ?? null,
    arrepentimientoRevertidoEn: f.arrepentimiento_revertido_en ?? null, arrepentimientoRevertidoPor: f.arrepentimiento_revertido_por ?? null,
  };
}
export const arrepentimientoDesdeFila = (a) => ({
  codigo: a.codigo, fueraDePlazo: !!a.fuera_de_plazo, motivo: a.motivo ?? '', atendido: !!a.atendido,
  atendidoEn: a.atendido_en ?? null, atendidoPor: a.atendido_por ?? null, creadoEn: a.creado_en,
});
// Si el pedido tiene más de una solicitud (p. ej. se revirtió una y el cliente volvió a pedir), vale la más reciente.
const ultimoArrepentimiento = (filas) => (filas ?? []).slice().sort((a, b) => String(b.creado_en).localeCompare(String(a.creado_en)))[0] ?? null;
export function consultaDesdeFila(f) {
  return {
    id: f.id, modeloId: f.modelo_id ?? null, modeloNombre: f.modelos?.nombre ?? null, nombre: f.nombre, telefono: f.telefono,
    email: f.email ?? null, tela: f.tela ?? null, cp: f.cp ?? null, mensaje: f.mensaje ?? '', medidas: f.medidas ?? null,
    fotoPath: f.foto_path ?? null, estado: f.estado, creadoEn: f.creado_en,
  };
}
const SELECT_PEDIDO = '*, arrepentimientos(*)';
const limpiarBusqueda = (q) => String(q ?? '').replace(/[,()*%\\:]/g, ' ').trim();
const filaZona = (z) => ({ id: z.id, nombre: z.nombre.trim(), cp_desde: z.cpDesde, cp_hasta: z.cpHasta, costo: z.costo, plazo_dias: z.plazoDias });

export function crearDatosAdminSupabase(cliente) {
  async function esAdmin() {
    const { data, error } = await cliente.rpc('es_admin');
    return !error && data === true;
  }
  async function leer(id) {
    const fila = comprobar(await cliente.from('modelos').select(SELECT_MODELO).eq('id', id).maybeSingle());
    return fila ? modeloDesdeFila(fila) : null;
  }
  async function pedidoPorId(id) {
    const fila = comprobar(await cliente.from('pedidos').select(SELECT_PEDIDO).eq('id', id).maybeSingle());
    if (!fila) return null;
    return pedidoDesdeEmbebido(fila);
  }
  const pedidoDesdeEmbebido = (f) => {
    const a = ultimoArrepentimiento(f.arrepentimientos);
    return pedidoDesdeFila(f, a ? arrepentimientoDesdeFila(a) : null);
  };
  async function emailActual() {
    try {
      const { data } = await cliente.auth.getSession();
      return data?.session?.user?.email ?? null;
    } catch { return null; }
  }
  return {
    modo: 'supabase',
    async sesion() {
      const { data } = await cliente.auth.getSession();
      const s = data?.session;
      if (!s) return null;
      if (!(await esAdmin())) { await cliente.auth.signOut(); return null; }
      return { email: s.user.email };
    },
    async ingresar(email, clave) {
      const { data, error } = await cliente.auth.signInWithPassword({ email, password: clave });
      if (error) throw new Error('credenciales');
      if (!(await esAdmin())) { await cliente.auth.signOut(); throw new Error('sin_permiso'); }
      return { email: data.user.email };
    },
    async salir() { await cliente.auth.signOut(); },
    async listarModelos() {
      const filas = comprobar(await cliente.from('modelos').select(SELECT_MODELO).order('creado_en', { ascending: false }));
      return filas.map(modeloDesdeFila);
    },
    obtenerModelo: (id) => leer(id),
    // Una sola llamada a la función SQL guardar_modelo (transacción): si algo falla, nada cambia.
    async guardarModelo(modelo) {
      if (validarModelo(modelo).length) throw new Error('datos_invalidos');
      const p = payloadGuardarModelo({ ...modelo, id: modelo.id ?? nuevoId() });
      comprobar(await cliente.rpc('guardar_modelo', { p }));
      return leer(p.modelo.id);
    },
    // ───── Fotos: archivo en el bucket `fotos` (modelos/<modeloId>/<uuid>.webp) + fila en public.fotos ─────
    urlFoto: (path) => cliente.storage.from('fotos').getPublicUrl(path).data.publicUrl,
    async listarFotos(modeloId) {
      const filas = comprobar(await cliente.from('fotos').select('*').eq('modelo_id', modeloId).order('orden', { ascending: true }));
      return filas.map(fotoDesdeFila);
    },
    async subirFoto(modeloId, blob, { telaId = null } = {}) {
      const ext = blob.type === 'image/jpeg' ? 'jpg' : 'webp';
      const path = `modelos/${modeloId}/${nuevoId()}.${ext}`;
      const { error } = await cliente.storage.from('fotos').upload(path, blob, { contentType: ext === 'jpg' ? 'image/jpeg' : 'image/webp', upsert: false });
      if (error) comprobar({ data: null, error });
      try {
        const previas = comprobar(await cliente.from('fotos').select('id,orden').eq('modelo_id', modeloId));
        const orden = previas.reduce((mx, f) => Math.max(mx, f.orden + 1), 0);
        const fila = comprobar(await cliente.from('fotos')
          .insert({ modelo_id: modeloId, tela_id: telaId, path, orden, es_portada: previas.length === 0 })
          .select('*').single());
        return fotoDesdeFila(fila);
      } catch (err) {
        await cliente.storage.from('fotos').remove([path]);   // no dejar el archivo huérfano
        throw err;
      }
    },
    // Primero se apaga la portada vieja y después se enciende la nueva: el índice único
    // fotos_una_portada_por_modelo nunca ve dos portadas a la vez.
    async actualizarFotos(modeloId, cambios) {
      const una = async (c) => {
        const filas = comprobar(await cliente.from('fotos')
          .update({ orden: c.orden, tela_id: c.telaId ?? null, es_portada: !!c.esPortada })
          .eq('id', c.id).eq('modelo_id', modeloId).select('id'));
        if (!filas?.length) throw new Error('sin_permiso');
      };
      for (const c of cambios.filter((x) => !x.esPortada)) await una(c);
      for (const c of cambios.filter((x) => x.esPortada)) await una(c);
    },
    async borrarFoto(id) {
      const fila = comprobar(await cliente.from('fotos').select('id,path').eq('id', id).maybeSingle());
      if (!fila) return;
      // Primero la fila (si falla, la foto sigue entera); el archivo huérfano que pudiera quedar es inofensivo.
      const borradas = comprobar(await cliente.from('fotos').delete().eq('id', id).select('id'));
      if (!borradas?.length) throw new Error('sin_permiso');
      try { await cliente.storage.from('fotos').remove([fila.path]); }
      catch (err) { console.warn('No se pudo borrar el archivo de la foto', fila.path, err); }
    },
    async borrarModelo(id) {
      const borradas = comprobar(await cliente.from('modelos').delete().eq('id', id).select('id'));
      if (!borradas?.length) throw new Error('sin_permiso');
    },
    async publicar(id, valor) {
      if (valor) {
        const m = await leer(id);
        if (!m) throw new Error('no_encontrado');
        if (validarParaPublicar(m).length) throw new Error('no_publicable');
      }
      const filas = comprobar(await cliente.from('modelos').update({ publicado: !!valor }).eq('id', id).select('id'));
      if (!filas?.length) throw new Error('sin_permiso');
    },
    // ───── Pedidos ─────
    // Una página de `tamano` pedidos (más nuevos primero), con el arrepentimiento embebido: una sola consulta, sin
    // listas de ids. Pide uno de más para saber si hay otra página. Filtros en el servidor.
    async listarPedidos({ estado = 'todos', q = '', pagina = 0, tamano = 50 } = {}) {
      let consulta = cliente.from('pedidos').select(SELECT_PEDIDO).order('creado_en', { ascending: false });
      if (estado && estado !== 'todos') consulta = consulta.eq('estado', estado);
      const t = limpiarBusqueda(q).replace(/^#/, '');
      if (t) {
        const campos = [`cliente->>nombre.ilike.*${t}*`, `cliente->>email.ilike.*${t}*`];
        if (/^\d{1,9}$/.test(t)) campos.unshift(`numero.eq.${t}`);
        consulta = consulta.or(campos.join(','));
      }
      const filas = comprobar(await consulta.range(pagina * tamano, pagina * tamano + tamano));
      return { pedidos: filas.slice(0, tamano).map(pedidoDesdeEmbebido), hayMas: filas.length > tamano };
    },
    // Alertas que nadie revisó: siempre se piden aparte para que no queden escondidas en otra página.
    async listarAlertasPendientes() {
      const filas = comprobar(await cliente.from('pedidos').select(SELECT_PEDIDO)
        .not('alerta', 'is', null).is('alerta_revisada_en', null).order('creado_en', { ascending: false }).limit(100));
      return filas.map(pedidoDesdeEmbebido);
    },
    obtenerPedido: (id) => pedidoPorId(id),
    // `cambios`: { estado } (solo el paso siguiente o cancelado) y/o { revisarAlerta: '<código que vio el admin>' }.
    // Marcar la alerta como revisada no la borra (guarda quién y cuándo) y solo vale si sigue siendo esa alerta y sin
    // revisar. El update lleva además `estado = <el que leímos>`: si el webhook movió el pedido, no pisa nada.
    async actualizarPedido(id, cambios) {
      if ('alerta' in cambios) throw new Error('datos_invalidos');
      const actual = comprobar(await cliente.from('pedidos').select('id, estado, alerta, alerta_revisada_en').eq('id', id).maybeSingle());
      if (!actual) throw new Error('no_encontrado');
      const campos = {};
      const ahora = new Date().toISOString();
      if (cambios.estado !== undefined) {
        if (!esTransicionValida(actual.estado, cambios.estado)) throw new Error('transicion_invalida');
        campos.estado = cambios.estado;
        if (cambios.estado === 'entregado') campos.entregado_en = ahora;
        if (cambios.estado === 'pagado') { campos.pago_manual_en = ahora; campos.pago_manual_por = await emailActual(); }
      }
      const revisa = cambios.revisarAlerta !== undefined;
      if (revisa) {
        if (!actual.alerta || actual.alerta_revisada_en || actual.alerta !== cambios.revisarAlerta) throw new Error('pedido_modificado');
        campos.alerta_revisada_en = ahora; campos.alerta_revisada_por = await emailActual();
      }
      let consulta = cliente.from('pedidos').update(campos).eq('id', id).eq('estado', actual.estado);
      if (revisa) consulta = consulta.eq('alerta', cambios.revisarAlerta).is('alerta_revisada_en', null);
      const filas = comprobar(await consulta.select('id'));
      if (!filas?.length) throw new Error('pedido_modificado');
      return pedidoPorId(id);
    },
    // ───── Arrepentimientos ─────
    // Marca atendida la solicitud (cuándo y quién), solo si es de este pedido y sigue sin atender.
    async atenderArrepentimiento(pedidoId, codigo) {
      const filas = comprobar(await cliente.from('arrepentimientos')
        .update({ atendido: true, atendido_en: new Date().toISOString(), atendido_por: await emailActual() })
        .eq('pedido_id', pedidoId).eq('codigo', codigo).eq('atendido', false).select('id'));
      if (!filas?.length) throw new Error('pedido_modificado');
      return pedidoPorId(pedidoId);
    },
    // Arrepentimiento cargado por error: el pedido vuelve al estado que tenía (lo guardó la función al aplicarlo).
    // El update lleva las guardas del estado y del estado anterior que leímos; la solicitud no se borra.
    async revertirArrepentimiento(id) {
      const actual = comprobar(await cliente.from('pedidos').select('id, estado, estado_antes_arrepentimiento').eq('id', id).maybeSingle());
      if (!actual) throw new Error('no_encontrado');
      const previo = actual.estado_antes_arrepentimiento;
      if (!puedeRevertirArrepentimiento({ estado: actual.estado, estadoAntesArrepentimiento: previo })) throw new Error('transicion_invalida');
      const filas = comprobar(await cliente.from('pedidos')
        .update({ estado: previo, estado_antes_arrepentimiento: null, arrepentimiento_revertido_en: new Date().toISOString(), arrepentimiento_revertido_por: await emailActual() })
        .eq('id', id).eq('estado', 'arrepentido').eq('estado_antes_arrepentimiento', previo).select('id'));
      if (!filas?.length) throw new Error('pedido_modificado');
      return pedidoPorId(id);
    },
    // ───── Consultas ─────
    async listarConsultas() {
      const filas = comprobar(await cliente.from('consultas').select('*, modelos(nombre)').order('creado_en', { ascending: false }));
      return filas.map(consultaDesdeFila);
    },
    async actualizarConsulta(id, { estado }) {
      if (!(estado in ESTADOS_CONSULTA)) throw new Error('datos_invalidos');
      const filas = comprobar(await cliente.from('consultas').update({ estado }).eq('id', id).select('*, modelos(nombre)'));
      if (!filas?.length) throw new Error('sin_permiso');
      return consultaDesdeFila(filas[0]);
    },
    // El bucket `consultas` es privado: la foto se ve con un enlace firmado que vence en una hora.
    async urlFotoConsulta(path) {
      if (!path) return null;
      const { data, error } = await cliente.storage.from('consultas').createSignedUrl(path, 3600);
      if (error) throw new Error(error.message || 'error_supabase');
      return data?.signedUrl ?? null;
    },
    // ───── Envíos y contenido ─────
    async listarZonas() {
      return comprobar(await cliente.from('zonas_envio').select('*').order('cp_desde')).map(zonaDesdeFila);
    },
    // Primero se guardan las zonas (upsert) y después se borran las que ya no están: si algo falla a la
    // mitad quedan zonas de más, nunca de menos. La base no impide solapamientos: lo valida validarZonas.
    async guardarZonas(zonas) {
      const errores = validarZonas(zonas);
      if (errores.length) throw Object.assign(new Error('zonas_invalidas'), { errores });
      const previas = comprobar(await cliente.from('zonas_envio').select('id'));
      const filas = zonas.map((z) => filaZona({ ...z, id: z.id ?? nuevoId() }));
      if (filas.length) comprobar(await cliente.from('zonas_envio').upsert(filas, { onConflict: 'id' }).select('id'));
      const quedan = new Set(filas.map((f) => f.id));
      const sobran = (previas ?? []).map((p) => p.id).filter((i) => !quedan.has(i));
      if (sobran.length) comprobar(await cliente.from('zonas_envio').delete().in('id', sobran).select('id'));
      return this.listarZonas();
    },
    async obtenerConfig() {
      return configDesdeFilas(comprobar(await cliente.from('config').select('clave, valor')));
    },
    async guardarConfig(parcial) {
      if (validarContenido(parcial).length) throw new Error('datos_invalidos');
      const filas = Object.entries(parcial).map(([clave, valor]) => ({ clave, valor }));
      if (filas.length) comprobar(await cliente.from('config').upsert(filas, { onConflict: 'clave' }).select('clave'));
      return this.obtenerConfig();
    },
  };
}
