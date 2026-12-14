// Botón de arrepentimiento: reglas puras (sin red ni base), compartidas con el servidor.
const DIA_MS = 24 * 60 * 60 * 1000;
const PLAZO_DIAS = 10;

// Nunca rechaza por plazo: acepta y marca `fueraDePlazo` si pasaron más de 10 días corridos desde la
// entrega (o desde la compra si todavía no se entregó). Solo rechaza si el pedido ya está cancelado.
export function evaluarArrepentimiento({ estado, entregadoEn = null, creadoEn }, hoy = new Date()) {
  if (estado === 'cancelado' || estado === 'arrepentido') return { acepta: false, fueraDePlazo: false, motivo: 'ya_cancelado' };
  const desde = new Date(entregadoEn ?? creadoEn).getTime();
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
