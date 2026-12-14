// Datos del panel contra Supabase (Auth con email y contraseña). Recibe un cliente supabase-js v2.
// Las escrituras exigen que el usuario esté en la tabla `admins` (RLS: public.es_admin()).
// Misma interfaz que datos-admin-demo.mjs.
import { modeloDesdeFila, SELECT_MODELO } from '../../lib/filas.mjs';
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

export function crearDatosAdminSupabase(cliente) {
  async function leer(id) {
    const fila = comprobar(await cliente.from('modelos').select(SELECT_MODELO).eq('id', id).maybeSingle());
    return fila ? modeloDesdeFila(fila) : null;
  }
  async function borrarSobrantes(tabla, modeloId, idsQueQuedan) {
    let q = cliente.from(tabla).delete().eq('modelo_id', modeloId);
    if (idsQueQuedan.length) q = q.not('id', 'in', `(${idsQueQuedan.join(',')})`);
    comprobar(await q);
  }
  return {
    modo: 'supabase',
    async sesion() {
      const { data } = await cliente.auth.getSession();
      const s = data?.session;
      return s ? { email: s.user.email } : null;
    },
    async ingresar(email, clave) {
      const { data, error } = await cliente.auth.signInWithPassword({ email, password: clave });
      if (error) throw new Error('credenciales');
      return { email: data.user.email };
    },
    async salir() { await cliente.auth.signOut(); },
    async listarModelos() {
      const filas = comprobar(await cliente.from('modelos').select(SELECT_MODELO).order('creado_en', { ascending: false }));
      return filas.map(modeloDesdeFila);
    },
    obtenerModelo: (id) => leer(id),
    // No es una transacción: si algo falla a mitad, volver a guardar lo completa.
    async guardarModelo(modelo) {
      if (validarModelo(modelo).length) throw new Error('datos_invalidos');
      const id = modelo.id ?? nuevoId();
      comprobar(await cliente.from('modelos').upsert({
        id, slug: modelo.slug, nombre: modelo.nombre, tipo: modelo.tipo, material: modelo.material ?? '',
        descripcion: modelo.descripcion ?? '', plazo_dias: modelo.plazoDias, destacado: !!modelo.destacado,
        publicado: !!modelo.publicado, a_medida: !!modelo.aMedida, tiene_orientacion: !!modelo.tieneOrientacion,
      }));
      await borrarSobrantes('opciones_cuerpos', id, modelo.opciones.map((o) => o.id));
      await borrarSobrantes('telas', id, modelo.telas.map((t) => t.id));
      if (modelo.opciones.length) {
        comprobar(await cliente.from('opciones_cuerpos').upsert(modelo.opciones.map((o, i) => ({
          id: o.id, modelo_id: id, cuerpos: o.cuerpos, precio: o.precio, precio_anterior: o.precioAnterior ?? null,
          ancho: o.ancho, profundidad: o.profundidad, alto: o.alto, alto_asiento: o.altoAsiento ?? null,
          chaise: o.chaise ?? null, activo: !!o.activo, orden: i,
        }))));
      }
      if (modelo.telas.length) {
        comprobar(await cliente.from('telas').upsert(modelo.telas.map((t, i) => ({
          id: t.id, modelo_id: id, nombre: t.nombre, color_hex: t.colorHex, recargo: t.recargo,
          foto_path: t.fotoPath ?? null, activo: !!t.activo, orden: i,
        }))));
      }
      comprobar(await cliente.from('combinaciones_desactivadas').delete().eq('modelo_id', id));
      const opIds = new Set(modelo.opciones.map((o) => o.id)), teIds = new Set(modelo.telas.map((t) => t.id));
      const combos = (modelo.desactivadas ?? []).filter((d) => opIds.has(d.opcionId) && teIds.has(d.telaId));
      if (combos.length) {
        comprobar(await cliente.from('combinaciones_desactivadas').insert(
          combos.map((d) => ({ modelo_id: id, opcion_id: d.opcionId, tela_id: d.telaId }))));
      }
      return leer(id);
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
