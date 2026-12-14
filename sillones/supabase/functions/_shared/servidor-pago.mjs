// Lógica de las funciones del servidor de pedidos y pagos (crear-pago, webhook-pago, estado-pedido),
// de Request a Response. Módulo puro, compartido con el servidor: las Edge Functions solo arman `deps`
// (base de datos, entorno, email) y llaman a estos manejadores; así se prueban en Node con una base falsa.
//
// deps = {
//   db: adaptador de base (ver lib/db-pedidos.mjs: cargarCatalogo, cargarConfig, insertarPedido,
//       guardarPagoRef, marcarPedido, pedidoPorPagoRef, pedidoPorNumero, insertarEvento, borrarEvento,
//       actualizarPagoCondicional, marcarEmailPagado),
//   env: { ENTORNO, PAGOS_MODO, SIMULADO_SECRETO, SIMULADO_URL_PANTALLA?, SITIO_URL, SUPABASE_URL, EMAIL_COMERCIO? },
//   enviarEmail: ({ para, asunto, html }) => Promise<void>,
//   conector?: conector de pago ya armado (si falta, se elige con elegirConector(env)),
// }
import { recalcularPedido, aplicarNotificacion, esMismoPago } from './pedido.mjs';
import { elegirConector } from './pagos.mjs';
import { validarCliente } from './validacion.mjs';
import { formatoPesos } from './precio.mjs';
import { emailConfigurado } from './email.mjs';

const MAX_CUERPO = 64 * 1024;
const MAX_ITEMS = 50;
const MAX_TEXTO = 300;

const ERRORES_NEGOCIO = new Set([
  'producto_no_disponible', 'combinacion_no_disponible', 'cantidad_invalida', 'orientacion_requerida',
  'envio_fuera_de_zona', 'cp_invalido', 'retiro_no_habilitado', 'carrito_vacio', 'medio_invalido',
  'entrega_invalida', 'config_invalida',
]);

function cors(metodos, encabezados = '') {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': `authorization, apikey, content-type, x-client-info${encabezados}`,
    'Access-Control-Allow-Methods': metodos,
  };
}
const CORS_CREAR = cors('POST, OPTIONS');
const CORS_WEBHOOK = cors('POST, OPTIONS', ', x-firma-simulada');
const CORS_ESTADO = cors('GET, OPTIONS');

const responder = (headers, cuerpo, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...headers, 'Content-Type': 'application/json' } });

const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const aHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const sinBarraFinal = (u) => String(u ?? '').replace(/\/+$/, '');
const esObjeto = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

// Comparación de tiempo constante para el token de consulta.
function mismoToken(a, b) {
  const x = new TextEncoder().encode(String(a ?? '')), y = new TextEncoder().encode(String(b ?? ''));
  let d = x.length ^ y.length;
  for (let i = 0; i < y.length; i++) d |= (x[i] ?? 0) ^ y[i];
  return d === 0;
}

// Lee el cuerpo con tope de tamaño. Devuelve el texto o null si es demasiado grande.
async function leerCuerpo(req) {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_CUERPO) return null;
  const t = await req.text();
  return new TextEncoder().encode(t).length > MAX_CUERPO ? null : t;
}

// Solo los campos conocidos del cliente, como texto recortado.
function limpiarCliente(c) {
  const t = (k) => (typeof c[k] === 'string' || typeof c[k] === 'number' ? String(c[k]).trim() : '');
  const r = { nombre: t('nombre'), email: t('email'), telefono: t('telefono'), documento: t('documento'), facturaA: c.facturaA === true };
  if (r.facturaA) { r.cuit = t('cuit'); r.condicionIva = t('condicionIva'); }
  return r;
}
function limpiarEntrega(e) {
  if (!esObjeto(e)) return null;
  if (e.tipo === 'retiro') return { tipo: 'retiro' };
  const t = (k) => (typeof e[k] === 'string' || typeof e[k] === 'number' ? String(e[k]).trim() : '');
  return { tipo: e.tipo, cp: t('cp'), direccion: t('direccion') };
}
const itemValido = (it) => esObjeto(it) && ['modeloSlug', 'opcionId', 'telaId'].every((k) => typeof it[k] === 'string' && it[k].length <= MAX_TEXTO);
const limpiarItem = (it) => ({
  modeloSlug: it.modeloSlug, opcionId: it.opcionId, telaId: it.telaId,
  orientacion: it.orientacion ?? null, cantidad: it.cantidad,
});

// La pantalla del conector simulado vive en el sitio: si no se configuró otra, dev/pago-simulado.html.
const conectorDe = (deps) => deps.conector ?? elegirConector({
  ...deps.env,
  SIMULADO_URL_PANTALLA: deps.env.SIMULADO_URL_PANTALLA || `${sinBarraFinal(deps.env.SITIO_URL)}/dev/pago-simulado.html`,
});

async function mandarEmail(deps, mensaje, contexto) {
  try {
    await deps.enviarEmail(mensaje);
  } catch (e) {
    console.error(`email (${contexto}) no enviado:`, e?.message ?? e);
  }
}

// ───────── POST crear-pago ─────────
export async function manejarCrearPago(req, deps) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_CREAR });
  if (req.method !== 'POST') return responder(CORS_CREAR, { error: 'metodo_no_permitido' }, 405);
  const invalido = (campos) => responder(CORS_CREAR, { error: 'datos_invalidos', campos }, 400);
  const { db, env } = deps;

  try {
    const crudo = await leerCuerpo(req);
    if (crudo === null) return invalido({ cuerpo: 'Demasiado grande' });
    let c;
    try { c = JSON.parse(crudo); } catch { return invalido({ cuerpo: 'JSON inválido' }); }
    if (!esObjeto(c)) return invalido({ cuerpo: 'JSON inválido' });

    if (!Array.isArray(c.items) || c.items.length > MAX_ITEMS || !c.items.every(itemValido)) return invalido({ items: 'Carrito inválido' });
    if (!Number.isInteger(c.totalVisto)) return invalido({ totalVisto: 'Falta el total' });
    if (!esObjeto(c.cliente)) return invalido({ cliente: 'Faltan tus datos' });
    const cliente = limpiarCliente(c.cliente);
    const entrega = limpiarEntrega(c.entrega);
    const errores = validarCliente(cliente);
    for (const [k, v] of Object.entries(cliente)) if (typeof v === 'string' && v.length > MAX_TEXTO) errores[k] = 'Demasiado largo';
    if (entrega?.tipo === 'domicilio') {
      if (!entrega.direccion) errores.direccion = 'Ingresá tu dirección de entrega';
      else if (entrega.direccion.length > MAX_TEXTO) errores.direccion = 'Demasiado largo';
    }
    if (Object.keys(errores).length) return invalido(errores);

    // El monto sale SOLO del catálogo de la base: nada de lo que mande el navegador define el precio.
    const items = c.items.map(limpiarItem);
    const slugs = [...new Set(items.map((i) => i.modeloSlug))];
    const { modelos, zonas, config } = await db.cargarCatalogo(slugs);
    let pedido;
    try {
      pedido = recalcularPedido({ items, modelos, zonas, config, entrega, medio: c.medio });
    } catch (e) {
      if (ERRORES_NEGOCIO.has(e?.message)) return responder(CORS_CREAR, { error: e.message }, 400);
      throw e;
    }
    if (pedido.total !== c.totalVisto) return responder(CORS_CREAR, { error: 'precio_cambio', total: pedido.total }, 409);
    if (c.medio === 'transferencia' && !config.cbu_alias) throw new Error('cbu_alias sin configurar');
    const conector = c.medio === 'tarjeta' ? conectorDe(deps) : null;

    const token = aHex(crypto.getRandomValues(new Uint8Array(16)));
    const { id, numero } = await db.insertarPedido({
      token_consulta: token, estado: 'pendiente_pago', medio: c.medio, cliente, entrega,
      items: pedido.items, subtotal: pedido.subtotal, envio: pedido.envio, descuento: pedido.descuento, total: pedido.total,
    });

    if (c.medio === 'tarjeta') {
      let pago;
      try {
        pago = await conector.crearPago({
          pedidoId: id, numero, total: pedido.total, descripcion: `Pedido #${numero} — DEM`,
          urlRetorno: `${sinBarraFinal(env.SITIO_URL)}/gracias.html?numero=${numero}&token=${token}`,
          urlNotificacion: `${sinBarraFinal(env.SUPABASE_URL)}/functions/v1/webhook-pago`,
        });
        await db.guardarPagoRef(id, pago.pagoRef);
      } catch (e) {
        // Sin pago iniciado (o sin referencia guardada) el pedido no puede cobrarse: queda cancelado.
        await db.marcarPedido(id, { estado: 'cancelado', alerta: 'pago_no_iniciado' }).catch((e2) => console.error('crear-pago: no se pudo cancelar', e2));
        throw e;
      }
      return responder(CORS_CREAR, { numero, token, urlPago: pago.urlPago });
    }

    await mandarEmail(deps, {
      para: cliente.email,
      asunto: `Pedido #${numero} pendiente de pago — DEM`,
      html: `<p>Hola ${escapar(cliente.nombre)}, recibimos tu pedido #${numero}.</p>`
        + `<p>Para confirmarlo, transferí <strong>${formatoPesos(pedido.total)}</strong> a: <strong>${escapar(config.cbu_alias)}</strong>.</p>`
        + '<p>Cuando la recibamos, desde DEM te contactamos por WhatsApp o por email para coordinar la fabricación y la entrega.</p>',
    }, 'pendiente de pago');
    // Aviso al comercio: el pedido por transferencia se confirma a mano en el panel cuando llega el dinero.
    if (env.EMAIL_COMERCIO) {
      await mandarEmail(deps, {
        para: env.EMAIL_COMERCIO,
        asunto: `Nuevo pedido por transferencia #${numero}`,
        html: `<p>Pedido #${numero} por transferencia, pendiente de pago: ${formatoPesos(pedido.total)}.</p>`
          + `<p>Cliente: ${escapar(cliente.nombre)} (${escapar(cliente.email)}, ${escapar(cliente.telefono)}).</p>`
          + '<p>Cuando veas la transferencia en la cuenta, pasalo a "Pagado" en el panel y contactá al cliente.</p>',
      }, 'aviso al comercio (transferencia)');
    } else {
      console.warn('crear-pago: EMAIL_COMERCIO sin configurar; no se avisó al comercio del pedido', numero);
    }
    return responder(CORS_CREAR, { numero, token, cbuAlias: config.cbu_alias, total: pedido.total });
  } catch (e) {
    console.error('crear-pago', e);
    return responder(CORS_CREAR, { error: 'error_interno' }, 500);
  }
}

// ───────── POST webhook-pago ─────────
// Atomicidad sin transacción (PostgREST no ofrece BEGIN ni SELECT ... FOR UPDATE):
//  1) se inserta el evento con `on conflict (evento_id) do nothing`;
//  2) se calcula el nuevo estado con aplicarNotificacion sobre el pedido leído y se actualiza
//     con concurrencia optimista: `update ... where id = ? and version = <versión leída>`
//     (un trigger sube `version` en cada update). Si no actualizó ninguna fila, otro aviso cambió el
//     pedido en el medio: se relee y se reaplica una vez;
//  3) si aun así no se pudo (o algo falla después de insertar el evento), se borra el evento y se
//     responde 500 para que el proveedor reintente y el aviso no se pierda;
//  4) evento ya guardado (no se insertó): normalmente ya se procesó y no se hace nada más. Pero si el
//     proceso anterior se cortó entre el paso 1 y el 2 (el worker murió, o falló también el borrado del
//     evento) el aprobado quedaría perdido: por eso, si el pedido todavía espera ESTE pago (pendiente_pago, o
//     pagado a mano sin el pago registrado), el aviso se reaplica. Reaplicar es idempotente (paso 5);
//  5) el mismo pago (misma referencia y monto, esMismoPago) sobre un pedido ya pagado —aunque el panel ya lo
//     haya pasado a fabricación, enviado o entregado— no es un pago duplicado: no cambia nada. Si el panel lo
//     marcó pagado a mano antes del aviso, solo se registra el pago (resultado y referencia aprobada);
//  6) los emails de pago salen una sola vez gracias a `email_pagado_enviado` (ver avisarPagoUnaVez).
export async function manejarWebhook(req, deps) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_WEBHOOK });
  if (req.method !== 'POST') return responder(CORS_WEBHOOK, { error: 'metodo_no_permitido' }, 405);
  const { db } = deps;
  const error500 = () => responder(CORS_WEBHOOK, { error: 'error_interno' }, 500);

  let conector;
  try { conector = conectorDe(deps); } catch (e) {
    console.error('webhook-pago: conector', e?.message ?? e);
    return error500();
  }

  let ev;
  try {
    const crudo = await leerCuerpo(req);
    if (crudo === null) return responder(CORS_WEBHOOK, { error: 'aviso_demasiado_grande' }, 413);
    ev = await conector.verificarNotificacion(new Request(req.url, { method: 'POST', headers: req.headers, body: crudo }));
  } catch {
    ev = { valida: false };
  }
  if (!ev.valida) return responder(CORS_WEBHOOK, { error: 'aviso_invalido' }, 401);

  let insertado = false;
  try {
    let pedido = await db.pedidoPorPagoRef(ev.pagoRef);
    if (!pedido) {
      // Responder 200: si no, el proveedor reintentaría para siempre un aviso que no podemos aplicar.
      console.warn('webhook-pago: pago_ref desconocido', ev.pagoRef, ev.eventoId);
      return responder(CORS_WEBHOOK, { ok: true });
    }
    const evento = { eventoId: ev.eventoId, pagoRef: ev.pagoRef, resultado: ev.resultado, monto: ev.monto };
    insertado = await db.insertarEvento({ eventoId: ev.eventoId, pedidoId: pedido.id, payload: evento });
    if (!insertado && !esperaEstePago(pedido, evento)) {
      // yaProcesado: no se toca el estado, pero si quedaron emails sin mandar (corte tras el update), se mandan.
      await avisarPagoUnaVez(deps, pedido, evento);
      return responder(CORS_WEBHOOK, { ok: true });
    }

    let aplicado = false;
    for (let intento = 0; intento < 2 && !aplicado; intento++) {
      if (intento > 0) pedido = await db.pedidoPorPagoRef(ev.pagoRef);
      const campos = camposDelAviso(pedido, evento, { repetido: !insertado });
      if (!campos) { aplicado = true; break; } // nada que cambiar (idempotente)
      if (await db.actualizarPagoCondicional(pedido.id, pedido.version, campos) === 1) {
        pedido = { ...pedido, ...campos };
        aplicado = true;
      }
    }
    if (!aplicado) throw new Error('pedido_modificado_en_paralelo');
    await avisarPagoUnaVez(deps, pedido, evento);
    return responder(CORS_WEBHOOK, { ok: true });
  } catch (e) {
    console.error('webhook-pago', ev.eventoId, e);
    // Solo se borra el evento que insertó este intento. Si ya estaba guardado, se deja: el reintento del
    // proveedor lo reaplica (paso 4).
    if (insertado) await db.borrarEvento(ev.eventoId).catch((e2) => console.error('webhook-pago: no se pudo borrar el evento', ev.eventoId, e2));
    return error500();
  }
}

// El pago del aviso ya quedó registrado en el pedido: reaplicarlo es idempotente (y habilita los emails).
const pagoRegistrado = (pedido, evento) => esMismoPago(pedido, evento)
  && pedido.pago_ref_aprobado === evento.pagoRef && pedido.resultado_pago === 'aprobado';

// Un aprobado cuyo pago todavía no quedó registrado en el pedido: el pedido sigue pendiente de pago, o el
// panel lo marcó pagado a mano y falta registrar este pago.
const esperaEstePago = (pedido, evento) => evento.resultado === 'aprobado'
  && (pedido.estado === 'pendiente_pago' || (esMismoPago(pedido, evento) && !pagoRegistrado(pedido, evento)));

// Campos a actualizar en el pedido por este aviso, o null si no hay nada que cambiar.
// `repetido`: el evento ya estaba guardado (reaplicación tras un corte); si el resultado sería el mismo
// que ya tiene el pedido (p. ej. la misma alerta), no se toca nada, así no se borra una revisión.
function camposDelAviso(pedido, evento, { repetido }) {
  if (pagoRegistrado(pedido, evento)) return null;
  if (esMismoPago(pedido, evento)) {
    // Pagado a mano antes de que llegara el aviso: se registra el pago, sin cambiar el estado ni alertar.
    return { resultado_pago: 'aprobado', pago_ref_aprobado: evento.pagoRef };
  }
  const r = aplicarNotificacion(pedido, evento, false);
  if (repetido && r.estado === pedido.estado && (r.alerta ?? null) === (pedido.alerta ?? null)) return null;
  const pasaAPagado = pedido.estado !== 'pagado' && r.estado === 'pagado';
  const campos = {
    estado: r.estado,
    alerta: r.alerta ?? pedido.alerta ?? null,
    // El último resultado solo cuenta mientras el pedido espera el pago (un rechazo tardío no lo pisa).
    resultado_pago: pedido.estado === 'pendiente_pago' ? evento.resultado : (pedido.resultado_pago ?? null),
    pago_ref_aprobado: pasaAPagado ? evento.pagoRef : (pedido.pago_ref_aprobado ?? null),
  };
  // Una alerta nueva nunca cuenta como revisada: se borra la marca de revisión que hubiera de una alerta anterior.
  if (r.alerta) { campos.alerta_revisada_en = null; campos.alerta_revisada_por = null; }
  return campos;
}

// Emails de pago aprobado, una sola vez por pedido: se "reserva" el envío con un update condicional
// (email_pagado_enviado false → true) antes de mandar, así dos avisos en paralelo no los duplican.
async function avisarPagoUnaVez(deps, pedido, evento) {
  if (!pagoRegistrado(pedido, evento) || pedido.email_pagado_enviado) return;
  if (!(await deps.db.marcarEmailPagado(pedido.id))) return;
  await avisarPago(deps, pedido);
}

async function avisarPago(deps, pedido) {
  const n = pedido.numero;
  const nombre = escapar(pedido.cliente?.nombre);
  if (pedido.cliente?.email) {
    await mandarEmail(deps, {
      para: pedido.cliente.email,
      asunto: `¡Pago aprobado! Pedido #${n} — DEM`,
      html: `<p>Hola ${nombre}, recibimos el pago de tu pedido #${n} por ${formatoPesos(pedido.total)}.</p>`
        + '<p>Desde DEM te vamos a contactar por WhatsApp o por email para coordinar la entrega.</p>',
    }, 'pago aprobado');
  }
  if (deps.env.EMAIL_COMERCIO) {
    await mandarEmail(deps, {
      para: deps.env.EMAIL_COMERCIO,
      asunto: `Nuevo pedido pagado #${n}`,
      html: `<p>Pedido #${n} pagado por ${formatoPesos(pedido.total)} (${escapar(pedido.medio)}). Cliente: ${nombre}.</p>`,
    }, 'aviso al comercio');
  } else {
    console.warn('webhook-pago: EMAIL_COMERCIO sin configurar; no se avisó al comercio del pedido', n);
  }
}

// ───────── GET estado-pedido ─────────
export async function manejarEstado(req, deps) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_ESTADO });
  if (req.method !== 'GET') return responder(CORS_ESTADO, { error: 'metodo_no_permitido' }, 405);
  const noEncontrado = () => responder(CORS_ESTADO, { error: 'no_encontrado' }, 404);
  try {
    const q = new URL(req.url).searchParams;
    if (q.get('salud') === '1') {
      // `email` false bloquea la publicación (Task 17) mientras no haya proveedor de email configurado.
      return responder(CORS_ESTADO, { entorno: deps.env.ENTORNO ?? null, pagosModo: deps.env.PAGOS_MODO ?? null, email: emailConfigurado(deps.env) });
    }
    const numero = q.get('numero') ?? '', token = q.get('token') ?? '';
    if (!/^\d{1,9}$/.test(numero) || !/^[0-9a-f]{32}$/.test(token)) return noEncontrado();
    const p = await deps.db.pedidoPorNumero(Number(numero));
    if (!p || !mismoToken(p.token_consulta, token)) return noEncontrado();
    const r = { estado: p.estado, total: p.total, medio: p.medio, resultadoPago: p.resultado_pago ?? null };
    if (p.medio === 'transferencia') r.cbuAlias = (await deps.db.cargarConfig()).cbu_alias ?? null;
    return responder(CORS_ESTADO, r);
  } catch (e) {
    console.error('estado-pedido', e);
    return responder(CORS_ESTADO, { error: 'error_interno' }, 500);
  }
}
