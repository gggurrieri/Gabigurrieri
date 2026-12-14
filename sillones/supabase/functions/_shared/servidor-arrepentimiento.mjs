// POST arrepentimiento: registra el pedido de arrepentimiento de una compra (sin login: número de pedido +
// email). Módulo puro, de Request a Response; la Edge Function solo arma `deps` (como lib/servidor-pago.mjs).
//
// deps = {
//   db: adaptador (lib/db-pedidos.mjs): pedidoPorNumero, insertarArrepentimiento, borrarArrepentimiento, arrepentirPedido,
//   env: { EMAIL_COMERCIO? },
//   enviarEmail: ({ para, asunto, html }) => Promise<void>,
//   ahora?: () => Date,
// }
import { evaluarArrepentimiento, generarCodigo } from './arrepentimiento.mjs';

const MAX_CUERPO = 8 * 1024;
const MAX_MOTIVO = 500;
const MAX_EMAIL = 254;
const MENSAJE_404 = 'No encontramos un pedido con esos datos';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const responder = (cuerpo, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const normalizar = (e) => String(e ?? '').trim().toLowerCase();

async function mandarEmail(deps, mensaje) {
  try {
    await deps.enviarEmail(mensaje);
  } catch (e) {
    console.error('arrepentimiento: email no enviado:', e?.message ?? e);
  }
}

export async function manejarArrepentimiento(req, deps) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return responder({ error: 'metodo_no_permitido' }, 405);
  const invalido = (campos) => responder({ error: 'datos_invalidos', campos }, 400);
  const { db } = deps;
  let codigo = null;
  let aplicado = false;

  try {
    if (Number(req.headers.get('content-length') ?? 0) > MAX_CUERPO) return invalido({ cuerpo: 'Demasiado grande' });
    const crudo = await req.text();
    if (new TextEncoder().encode(crudo).length > MAX_CUERPO) return invalido({ cuerpo: 'Demasiado grande' });
    let c;
    try { c = JSON.parse(crudo); } catch { return invalido({ cuerpo: 'JSON inválido' }); }
    if (!c || typeof c !== 'object' || Array.isArray(c)) return invalido({ cuerpo: 'JSON inválido' });

    const campos = {};
    if (!Number.isInteger(c.numero) || c.numero < 1 || c.numero > 2147483647) campos.numero = 'Ingresá el número de pedido';
    const email = typeof c.email === 'string' ? c.email.trim() : '';
    if (!email || email.length > MAX_EMAIL || !email.includes('@')) campos.email = 'Ingresá el email de tu compra';
    if (c.motivo != null && (typeof c.motivo !== 'string' || c.motivo.length > MAX_MOTIVO)) campos.motivo = 'Hasta 500 caracteres';
    if (Object.keys(campos).length) return invalido(campos);
    const motivo = typeof c.motivo === 'string' ? c.motivo.trim() : '';

    // Mismo 404 si el número no existe o el email no coincide: no se revela si el pedido existe.
    let pedido = await db.pedidoPorNumero(c.numero);
    if (!pedido || normalizar(pedido.cliente?.email) !== normalizar(email)) {
      return responder({ error: 'no_encontrado', mensaje: MENSAJE_404 }, 404);
    }
    const ahora = deps.ahora?.() ?? new Date();
    const evalPedido = (p) => evaluarArrepentimiento({ estado: p.estado, entregadoEn: p.entregado_en ?? null, creadoEn: p.creado_en }, ahora);
    const ev = evalPedido(pedido);
    if (!ev.acepta) return responder({ error: 'ya_cancelado' }, 409);

    // 1) se guarda la solicitud (código único; si choca se prueba otro), 2) se pasa el pedido a 'arrepentido'
    // con concurrencia optimista, guardando el estado que tenía (el panel puede revertir un arrepentimiento por error). Si el pedido ya no puede arrepentirse, se deshace la solicitud.
    let insertado = false;
    for (let i = 0; i < 5 && !insertado; i++) {
      codigo = generarCodigo();
      insertado = await db.insertarArrepentimiento({
        codigo, pedido_id: pedido.id, numero_pedido: pedido.numero, email, motivo, fuera_de_plazo: ev.fueraDePlazo,
      });
    }
    if (!insertado) { codigo = null; throw new Error('codigo_no_generado'); }

    for (let intento = 0; intento < 2 && !aplicado; intento++) {
      if (intento > 0) {
        pedido = await db.pedidoPorNumero(c.numero);
        if (!pedido || !evalPedido(pedido).acepta) {
          await db.borrarArrepentimiento(codigo);
          return responder({ error: 'ya_cancelado' }, 409);
        }
      }
      aplicado = (await db.arrepentirPedido(pedido.id, pedido.version, pedido.estado)) === 1;
    }
    if (!aplicado) throw new Error('pedido_modificado_en_paralelo');

    const n = pedido.numero;
    const plazo = ev.fueraDePlazo ? '<p>Tené en cuenta que pasaron más de 10 días desde que recibiste el pedido, así que vamos a analizar tu caso.</p>' : '';
    await mandarEmail(deps, {
      para: pedido.cliente.email,
      asunto: `Recibimos tu arrepentimiento — Pedido #${n} — DEM`,
      html: `<p>Hola ${escapar(pedido.cliente.nombre)}, registramos tu arrepentimiento del pedido #${n}.</p>`
        + `<p>Tu código es <strong>${escapar(codigo)}</strong>. Guardalo.</p>${plazo}`
        + '<p>Te contactaremos para coordinar la devolución.</p>',
    });
    if (deps.env?.EMAIL_COMERCIO) {
      await mandarEmail(deps, {
        para: deps.env.EMAIL_COMERCIO,
        asunto: `Arrepentimiento ${codigo} — Pedido #${n}`,
        html: `<p>Arrepentimiento ${escapar(codigo)} del pedido #${n} (${escapar(pedido.cliente.nombre)}, ${escapar(pedido.cliente.email)}).`
          + `${ev.fueraDePlazo ? ' <strong>Fuera de plazo.</strong>' : ''}</p>`
          + `<p>Motivo: ${escapar(motivo) || '(sin motivo)'}</p>`,
      });
    } else {
      console.warn('arrepentimiento: EMAIL_COMERCIO sin configurar; no se avisó al comercio de', codigo);
    }
    return responder({ codigo, fueraDePlazo: ev.fueraDePlazo });
  } catch (e) {
    console.error('arrepentimiento', e);
    if (codigo && !aplicado) await db.borrarArrepentimiento(codigo).catch(() => {});
    return responder({ error: 'error_interno' }, 500);
  }
}
