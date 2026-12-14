// Adaptador de base para lib/servidor-pago.mjs sobre un cliente supabase-js v2 con la service role
// (saltea RLS: solo se usa en las funciones del servidor, nunca en el navegador).
// Módulo puro (no importa supabase-js), compartido con el servidor.
import { modeloDesdeFila, zonaDesdeFila, configDesdeFilas, SELECT_MODELO } from './filas.mjs';

const CAMPOS_PEDIDO = 'id, numero, token_consulta, estado, medio, cliente, total, pago_ref, pago_ref_aprobado, alerta, resultado_pago, email_pagado_enviado, version, entregado_en, creado_en';

function comprobar({ data, error }) {
  if (error) throw new Error(`supabase: ${error.message ?? error.code ?? 'error'}`);
  return data;
}

export function crearDbPedidos(db) {
  return {
    // Modelos pedidos (publicados o no: recalcularPedido rechaza los no publicados), zonas y config.
    async cargarCatalogo(slugs) {
      const [modelos, zonas, config] = await Promise.all([
        slugs.length ? db.from('modelos').select(SELECT_MODELO).in('slug', slugs) : Promise.resolve({ data: [], error: null }),
        db.from('zonas_envio').select('*'),
        db.from('config').select('clave, valor'),
      ]);
      return {
        modelos: comprobar(modelos).map(modeloDesdeFila),
        zonas: comprobar(zonas).map(zonaDesdeFila),
        config: configDesdeFilas(comprobar(config)),
      };
    },
    async cargarConfig() {
      return configDesdeFilas(comprobar(await db.from('config').select('clave, valor')));
    },
    async insertarPedido(fila) {
      return comprobar(await db.from('pedidos').insert(fila).select('id, numero').single());
    },
    async guardarPagoRef(id, pagoRef) {
      const filas = comprobar(await db.from('pedidos').update({ pago_ref: pagoRef }).eq('id', id).select('id'));
      if (filas.length !== 1) throw new Error('pago_ref no guardado');
    },
    async marcarPedido(id, campos) {
      comprobar(await db.from('pedidos').update(campos).eq('id', id).select('id'));
    },
    async pedidoPorPagoRef(pagoRef) {
      return comprobar(await db.from('pedidos').select(CAMPOS_PEDIDO).eq('pago_ref', pagoRef).maybeSingle());
    },
    async pedidoPorNumero(numero) {
      return comprobar(await db.from('pedidos').select(CAMPOS_PEDIDO).eq('numero', numero).maybeSingle());
    },
    // insert ... on conflict (evento_id) do nothing returning id → true si se insertó (no estaba procesado).
    async insertarEvento({ eventoId, pedidoId, payload }) {
      const filas = comprobar(await db.from('eventos_pago')
        .upsert({ evento_id: eventoId, pedido_id: pedidoId, payload }, { onConflict: 'evento_id', ignoreDuplicates: true })
        .select('id'));
      return filas.length === 1;
    },
    async borrarEvento(eventoId) {
      comprobar(await db.from('eventos_pago').delete().eq('evento_id', eventoId));
    },
    // update ... where id = ? and version = ? → cantidad de filas actualizadas (0 si alguien lo cambió antes).
    async actualizarPagoCondicional(id, version, campos) {
      const filas = comprobar(await db.from('pedidos').update(campos).eq('id', id).eq('version', version).select('id'));
      return filas.length;
    },
    // update ... set email_pagado_enviado = true where id = ? and email_pagado_enviado = false
    // → true solo para quien lo cambió (así los emails de pago se mandan una sola vez).
    async marcarEmailPagado(id) {
      const filas = comprobar(await db.from('pedidos').update({ email_pagado_enviado: true }).eq('id', id).eq('email_pagado_enviado', false).select('id'));
      return filas.length === 1;
    },
    // ── arrepentimiento ──
    // insert ... on conflict (codigo) do nothing → true si se insertó (false: el código ya existía).
    async insertarArrepentimiento(fila) {
      const filas = comprobar(await db.from('arrepentimientos')
        .upsert(fila, { onConflict: 'codigo', ignoreDuplicates: true }).select('id'));
      return filas.length === 1;
    },
    async borrarArrepentimiento(codigo) {
      comprobar(await db.from('arrepentimientos').delete().eq('codigo', codigo));
    },
    // update estado = 'arrepentido' (y el estado que tenía, para poder revertirlo desde el panel)
    // where id = ? and version = ? and estado not in (cancelado, arrepentido)
    // → cantidad de filas actualizadas (0 si cambió en el medio o ya estaba cancelado).
    async arrepentirPedido(id, version, estadoPrevio) {
      const filas = comprobar(await db.from('pedidos').update({
        estado: 'arrepentido', estado_antes_arrepentimiento: estadoPrevio,
        arrepentimiento_revertido_en: null, arrepentimiento_revertido_por: null,
      })
        .eq('id', id).eq('version', version).not('estado', 'in', '("cancelado","arrepentido")').select('id'));
      return filas.length;
    },
  };
}
