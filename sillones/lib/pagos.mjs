// Conectores de pago. Web Crypto: anda en Node y en Deno. Módulo puro, compartido con el servidor.

const enc = new TextEncoder();

const aHex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

// HMAC-SHA256 en hex sobre el cuerpo crudo.
export async function firmarSimulado(secreto, cuerpo) {
  const clave = await crypto.subtle.importKey('raw', enc.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return aHex(await crypto.subtle.sign('HMAC', clave, enc.encode(cuerpo)));
}

// Comparación de tiempo constante (sin cortar en la primera diferencia).
function iguales(a, b) {
  const x = enc.encode(a), y = enc.encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ (y[i % (y.length || 1)] ?? 0);
  return d === 0;
}

const INVALIDA = { valida: false, eventoId: null, pagoRef: null, resultado: null, monto: null };

export function crearConectorSimulado({ secreto, urlPantalla }) {
  return {
    async crearPago({ total, urlRetorno, urlNotificacion }) {
      const pagoRef = 'sim_' + aHex(crypto.getRandomValues(new Uint8Array(12)));
      const q = new URLSearchParams({ ref: pagoRef, monto: String(total), ret: urlRetorno, not: urlNotificacion });
      return { urlPago: `${urlPantalla}?${q}`, pagoRef };
    },
    async verificarNotificacion(request) {
      const cuerpo = await request.text();
      const firma = request.headers.get('x-firma-simulada');
      if (!firma) return INVALIDA;
      if (!iguales(firma, await firmarSimulado(secreto, cuerpo))) return INVALIDA;
      try {
        const { eventoId, pagoRef, resultado, monto } = JSON.parse(cuerpo);
        const ok = typeof eventoId === 'string' && typeof pagoRef === 'string'
          && ['aprobado', 'rechazado', 'pendiente'].includes(resultado)
          && Number.isInteger(monto) && monto >= 0;
        return ok ? { valida: true, eventoId, pagoRef, resultado, monto } : INVALIDA;
      } catch {
        return INVALIDA;
      }
    },
  };
}

export function elegirConector(env) {
  const modo = env.PAGOS_MODO;
  if (modo !== 'simulado' && modo !== 'nave') throw new Error('pagos_modo_invalido');
  if (modo === 'simulado') {
    // Solo con ENTORNO exactamente 'desarrollo': un ENTORNO ausente o mal escrito se trata como producción.
    if (env.ENTORNO !== 'desarrollo') throw new Error('modo_simulado_en_produccion');
    if (!env.SIMULADO_SECRETO) throw new Error('simulado_sin_secreto');
    return crearConectorSimulado({ secreto: env.SIMULADO_SECRETO, urlPantalla: env.SIMULADO_URL_PANTALLA ?? '' });
  }
  throw new Error('nave_no_configurado');
}
