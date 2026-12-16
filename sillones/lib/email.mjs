// Envío de emails desde las funciones del servidor, con Resend (https://resend.com). Módulo puro,
// compartido con el servidor.
//
// Secretos de Supabase (nunca en archivos del sitio):
//   EMAIL_API_KEY   clave de la API de Resend (re_...)
//   EMAIL_REMITENTE remitente con dominio verificado en Resend, p. ej. 'DEM <pedidos@dominio-de-dem>'
//   EMAIL_COMERCIO  (opcional) recibe los avisos de pedidos y las respuestas de los clientes (reply_to)
//
// Con clave y remitente, el email sale por Resend en cualquier ENTORNO (así se prueba en desarrollo).
// Sin ellos: fuera de producción solo se registra en la consola; en producción lanza 'email_no_configurado'.
// Quien llama captura y registra cualquier error: un email que falla nunca frena un pedido ni un aviso de pago.

const URL_RESEND = 'https://api.resend.com/emails';
const TIMEOUT_MS = 10_000;

const tieneTexto = (v) => typeof v === 'string' && v.trim() !== '';

// ¿Hay un proveedor de email real configurado? estado-pedido?salud=1 lo informa y la verificación de
// publicación (tools/verificar-publicacion.mjs) bloquea la salida a producción mientras sea false.
export function emailConfigurado(env = {}) {
  return tieneTexto(env.EMAIL_API_KEY) && tieneTexto(env.EMAIL_REMITENTE);
}

export function crearEnviarEmail(env = {}, { log = console.log, fetch = globalThis.fetch } = {}) {
  return async function enviarEmail({ para, asunto, html }) {
    if (!emailConfigurado(env)) {
      if (env.ENTORNO !== 'produccion') {
        log(`[email] para: ${para} | asunto: ${asunto}\n${html}`);
        return;
      }
      throw new Error('email_no_configurado');
    }
    const cuerpo = { from: env.EMAIL_REMITENTE.trim(), to: [para], subject: asunto, html };
    if (tieneTexto(env.EMAIL_COMERCIO)) cuerpo.reply_to = env.EMAIL_COMERCIO.trim();
    const r = await fetch(URL_RESEND, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.EMAIL_API_KEY.trim()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
      signal: typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(TIMEOUT_MS) : undefined,
    });
    if (!r.ok) {
      // El detalle de Resend (p. ej. "domain not verified") ayuda a diagnosticar; nunca incluye la clave.
      const detalle = (await r.text().catch(() => '')).slice(0, 200);
      throw new Error(`email_error_${r.status}: ${detalle}`);
    }
  };
}

const VARIABLES = ['ENTORNO', 'EMAIL_API_KEY', 'EMAIL_REMITENTE', 'EMAIL_COMERCIO'];
const variable = (k) => globalThis.Deno?.env?.get?.(k) ?? globalThis.process?.env?.[k];

// enviarEmail({ para, asunto, html }) -> Promise<void>, según las variables del proceso.
export function enviarEmail(mensaje) {
  return crearEnviarEmail(Object.fromEntries(VARIABLES.map((k) => [k, variable(k)])))(mensaje);
}
