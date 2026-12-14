// Base de pedidos en memoria para probar lib/servidor-pago.mjs (misma semántica que lib/db-pedidos.mjs).
// Usada por tests/servidor-pago.test.mjs y tests/e2e-pago-local.js. `modelos` se lee en cada pedido:
// cambiarlo simula un cambio de precio en la base.
export function crearDbMemoria({ modelos, zonas, config }) {
  const pedidos = [];
  const eventos = new Map();
  let numero = 100;
  const db = {
    pedidos, eventos, fallosDeActualizacion: 0, alActualizar: null, fallarTrasActualizar: 0,
    async cargarCatalogo(slugs) {
      return { modelos: structuredClone(modelos.filter((m) => slugs.includes(m.slug))), zonas: structuredClone(zonas), config: structuredClone(config) };
    },
    async cargarConfig() { return structuredClone(config); },
    async insertarPedido(fila) {
      const p = { ...structuredClone(fila), id: `id-${numero}`, numero: ++numero, pago_ref: null, pago_ref_aprobado: null, alerta: null, resultado_pago: null, email_pagado_enviado: false, version: 0 };
      pedidos.push(p);
      return { id: p.id, numero: p.numero };
    },
    async guardarPagoRef(id, pagoRef) { const p = pedidos.find((x) => x.id === id); p.pago_ref = pagoRef; p.version++; },
    async marcarPedido(id, campos) { Object.assign(pedidos.find((x) => x.id === id), campos); },
    async pedidoPorPagoRef(ref) { const p = pedidos.find((x) => x.pago_ref === ref); return p ? structuredClone(p) : null; },
    async pedidoPorNumero(n) { const p = pedidos.find((x) => x.numero === n); return p ? structuredClone(p) : null; },
    async insertarEvento({ eventoId, pedidoId, payload }) {
      if (eventos.has(eventoId)) return false;
      eventos.set(eventoId, { pedidoId, payload });
      return true;
    },
    async borrarEvento(eventoId) { eventos.delete(eventoId); },
    async actualizarPagoCondicional(id, version, campos) {
      if (db.alActualizar) { const f = db.alActualizar; db.alActualizar = null; await f(); }
      if (db.fallosDeActualizacion > 0) { db.fallosDeActualizacion--; return 0; }
      const p = pedidos.find((x) => x.id === id && x.version === version);
      if (!p) return 0;
      Object.assign(p, campos); p.version++;
      // Commit ambiguo: el update quedó guardado pero la respuesta de la base falla.
      if (db.fallarTrasActualizar > 0) { db.fallarTrasActualizar--; throw new Error('respuesta perdida tras el commit'); }
      return 1;
    },
    async marcarEmailPagado(id) {
      const p = pedidos.find((x) => x.id === id && x.email_pagado_enviado === false);
      if (!p) return false;
      p.email_pagado_enviado = true; p.version++;
      return true;
    },
  };
  return db;
}

