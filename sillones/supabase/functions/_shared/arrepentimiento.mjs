// Botón de arrepentimiento: reglas puras (sin red ni base), compartidas con el servidor.
const DIA_MS = 24 * 60 * 60 * 1000;
const PLAZO_DIAS = 10;

// Nunca rechaza por plazo: acepta y marca `fueraDePlazo` si pasaron más de 10 días corridos desde la
// entrega (Ley 24.240 art. 34: el plazo corre desde la entrega del producto). Un pedido que todavía no se
// entregó siempre está en plazo. Solo rechaza si el pedido ya está cancelado o arrepentido.
// `creadoEn` se acepta por compatibilidad pero no cuenta para el plazo.
export function evaluarArrepentimiento({ estado, entregadoEn = null }, hoy = new Date()) {
  if (estado === 'cancelado' || estado === 'arrepentido') return { acepta: false, fueraDePlazo: false, motivo: 'ya_cancelado' };
  const desde = entregadoEn ? new Date(entregadoEn).getTime() : NaN;
  const fueraDePlazo = Number.isFinite(desde) && hoy.getTime() - desde > PLAZO_DIAS * DIA_MS;
  return { acepta: true, fueraDePlazo, motivo: null };
}

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

// ARR-XXXXXX con letras mayúsculas y dígitos. Sin sesgo: se descartan bytes ≥ 252 (252 = 36 × 7).
export function generarCodigo() {
  let s = '';
  while (s.length < 6) {
    for (const b of crypto.getRandomValues(new Uint8Array(12))) {
      if (b < 252 && s.length < 6) s += ALFABETO[b % 36];
    }
  }
  return `ARR-${s}`;
}
