// Datos del panel contra Supabase (Auth con email y contraseña). Recibe un cliente supabase-js v2.
// Las escrituras exigen que el usuario esté en la tabla `admins` (RLS: public.es_admin()).
// Misma interfaz que datos-admin-demo.mjs.
import { modeloDesdeFila, fotoDesdeFila, SELECT_MODELO } from '../../lib/filas.mjs';
import { validarModelo, validarParaPublicar } from '../../lib/modelos-admin.mjs';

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
      publicado: !!m.publicado, a_medida: !!m.aMedida, tiene_orientacion: !!m.tieneOrientacion,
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

export function crearDatosAdminSupabase(cliente) {
  async function esAdmin() {
    const { data, error } = await cliente.rpc('es_admin');
    return !error && data === true;
  }
  async function leer(id) {
    const fila = comprobar(await cliente.from('modelos').select(SELECT_MODELO).eq('id', id).maybeSingle());
    return fila ? modeloDesdeFila(fila) : null;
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
  };
}
