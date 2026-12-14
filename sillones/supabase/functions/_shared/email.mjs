// Envío de emails desde las funciones del servidor. Módulo puro, compartido con el servidor.
// Fuera de producción solo se registra en la consola. En producción hace falta un proveedor.
//
// TODO(proveedor de email): cuando se elija (p. ej. Resend o Brevo), agregar aquí la llamada a su API
// leyendo la clave de los secretos de Supabase (p. ej. EMAIL_API_KEY, nunca en archivos del sitio) y
// activarla solo si la clave está. Hasta entonces, en producción se lanza 'email_no_configurado' y
// quien llama lo captura y lo registra: un email que falla nunca frena un pedido ni un aviso de pago.

// ¿Hay un proveedor de email real configurado? Por ahora no hay ninguno (decisión pendiente: hace falta
// la cuenta de DEM), así que siempre es false. estado-pedido?salud=1 lo informa y la verificación de
// publicación (Task 17) debe bloquear la salida a producción mientras sea false.
// TODO(proveedor de email): devolver true cuando la clave del proveedor esté en los secretos.
export function emailConfigurado(env = {}) { // eslint-disable-line no-unused-vars -- usará env con el proveedor
  return false;
}

export function crearEnviarEmail(env = {}, { log = console.log } = {}) {
  return async function enviarEmail({ para, asunto, html }) {
    if (env.ENTORNO !== 'produccion') {
      log(`[email] para: ${para} | asunto: ${asunto}\n${html}`);
      return;
    }
    if (!emailConfigurado(env)) throw new Error('email_no_configurado');
    // TODO(proveedor de email): llamar acá a la API del proveedor (hoy inalcanzable: emailConfigurado es false).
    throw new Error('email_no_configurado');
  };
}

const entornoActual = () => globalThis.Deno?.env?.get?.('ENTORNO') ?? globalThis.process?.env?.ENTORNO;

// enviarEmail({ para, asunto, html }) -> Promise<void>, según el ENTORNO del proceso.
export function enviarEmail(mensaje) {
  return crearEnviarEmail({ ENTORNO: entornoActual() })(mensaje);
}
