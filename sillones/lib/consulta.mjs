// Validación de la consulta "a medida". Pura: la usan el navegador y la función del servidor
// (supabase/functions/_shared/consulta.mjs es una copia exacta de este archivo).

export const FOTO_MAX_BYTES = 5 * 1024 * 1024;
const MEDIDA_MAX_CM = 1000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const texto = (v) => (typeof v === 'string' ? v.trim() : '');
const esMedida = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= MEDIDA_MAX_CM;

// Tamaño aproximado en bytes de una foto enviada como data URL base64.
export function bytesDeDataUrl(dataUrl) {
  const coma = String(dataUrl).indexOf(',');
  const b64 = String(dataUrl).slice(coma + 1);
  const relleno = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - relleno;
}

// Devuelve { campo: mensaje }; vacío si la consulta es válida.
export function validarConsulta(consulta) {
  const c = consulta ?? {};
  const errores = {};
  if (!texto(c.nombre)) errores.nombre = 'Escribí tu nombre';
  if (String(c.telefono ?? '').replace(/\D/g, '').length < 8) errores.telefono = 'Escribí un teléfono con al menos 8 números';
  const m = c.medidas ?? {};
  if (!esMedida(m.ancho)) errores.ancho = 'Escribí el ancho en cm';
  if (!esMedida(m.profundidad)) errores.profundidad = 'Escribí la profundidad en cm';
  if (m.alto != null && m.alto !== '' && !esMedida(m.alto)) errores.alto = 'El alto tiene que ser un número en cm';
  if (texto(c.email) && !EMAIL.test(texto(c.email))) errores.email = 'Revisá el email';
  if (c.foto != null && c.foto !== '') {
    if (typeof c.foto !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(c.foto)) errores.foto = 'La foto tiene que ser JPG, PNG o WebP';
    else if (bytesDeDataUrl(c.foto) > FOTO_MAX_BYTES) errores.foto = 'La foto pesa más de 5 MB';
  }
  return errores;
}
