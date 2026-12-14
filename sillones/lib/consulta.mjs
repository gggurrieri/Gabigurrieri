// Validación de la consulta "a medida". Pura: la usan el navegador y la función del servidor
// (supabase/functions/_shared/consulta.mjs es una copia exacta de este archivo).

export const FOTO_MAX_BYTES = 5 * 1024 * 1024;
const MEDIDA_MAX_CM = 1000;
const LIMITES = { nombre: 100, telefono: 30, email: 120, tela: 80, cp: 10, mensaje: 1000 };
const FOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]*={0,2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const texto = (v) => (typeof v === 'string' ? v.trim() : '');
const esMedida = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 1 && v <= MEDIDA_MAX_CM;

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
  for (const [campo, max] of Object.entries(LIMITES)) {
    const v = c[campo];
    if (v != null && typeof v !== 'string') errores[campo] = 'Dato inválido';
    else if (!errores[campo] && texto(v).length > max) errores[campo] = `Máximo ${max} caracteres`;
  }
  if (c.foto != null && c.foto !== '') {
    if (typeof c.foto !== 'string' || !FOTO_RE.test(c.foto)) errores.foto = 'La foto tiene que ser JPG, PNG o WebP';
    else if (bytesDeDataUrl(c.foto) > FOTO_MAX_BYTES) errores.foto = 'La foto pesa más de 5 MB';
  }
  return errores;
}

// Fila de la tabla `consultas` a partir de una consulta ya validada. Solo copia campos conocidos.
export function consultaAFila(consulta, fotoPath = null) {
  const c = consulta;
  const vacio = (v) => { const t = texto(v); return t === '' ? null : t; };
  const medidas = { ancho: c.medidas.ancho, profundidad: c.medidas.profundidad };
  if (c.medidas.alto != null && c.medidas.alto !== '') medidas.alto = c.medidas.alto;
  return {
    modelo_id: vacio(c.modeloId),
    nombre: texto(c.nombre),
    telefono: texto(c.telefono),
    email: vacio(c.email),
    tela: vacio(c.tela),
    cp: vacio(c.cp),
    mensaje: texto(c.mensaje),
    medidas,
    foto_path: fotoPath,
    estado: 'nueva',
  };
}
