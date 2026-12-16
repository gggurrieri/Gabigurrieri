// Lógica pura del panel de productos: slug, validación, duplicado. Sin DOM ni red.

export function slugify(nombre) {
  return String(nombre ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const TEXTOS_PUBLICAR = {
  sin_foto: 'Falta al menos una foto',
  sin_opciones: 'Falta al menos una opción de cuerpos activa',
  sin_precio: 'Falta cargar el precio de las opciones activas',
  sin_telas: 'Falta al menos una tela activa',
};
export const textoErrorPublicar = (codigo) => TEXTOS_PUBLICAR[codigo] ?? codigo;

// Códigos: 'sin_foto' | 'sin_opciones' | 'sin_precio' | 'sin_telas'.
export function validarParaPublicar(modelo) {
  const errores = [];
  if (!(modelo.fotos ?? []).length) errores.push('sin_foto');
  const opciones = (modelo.opciones ?? []).filter((o) => o.activo);
  if (!opciones.length) errores.push('sin_opciones');
  else if (opciones.some((o) => !(o.precio > 0))) errores.push('sin_precio');
  if (!(modelo.telas ?? []).some((t) => t.activo)) errores.push('sin_telas');
  return errores;
}

const idNuevo = () => globalThis.crypto.randomUUID();

// Copia sin id, oculta y sin fotos. Opciones y telas reciben ids nuevos; las combinaciones se reapuntan.
export function duplicarModelo(modelo, { nuevoId = idNuevo } = {}) {
  const copia = structuredClone(modelo);
  delete copia.id;
  delete copia.creadoEn;
  copia.nombre = `${modelo.nombre} (copia)`;
  copia.slug = `${modelo.slug}-copia`;
  copia.publicado = false;
  copia.fotos = [];
  const mapaO = new Map(), mapaT = new Map();
  for (const o of copia.opciones ?? []) { const n = nuevoId(); mapaO.set(o.id, n); o.id = n; }
  for (const t of copia.telas ?? []) { const n = nuevoId(); mapaT.set(t.id, n); t.id = n; t.fotoPath = null; }
  copia.desactivadas = (copia.desactivadas ?? [])
    .filter((d) => mapaO.has(d.opcionId) && mapaT.has(d.telaId))
    .map((d) => ({ opcionId: mapaO.get(d.opcionId), telaId: mapaT.get(d.telaId) }));
  return copia;
}

export function opcionNueva() {
  return { id: idNuevo(), cuerpos: 2, precio: null, precioAnterior: null, ancho: null, profundidad: null, alto: null, altoAsiento: null, chaise: null, activo: true };
}
export function telaNueva() {
  return { id: idNuevo(), nombre: '', colorHex: '#cccccc', recargo: 0, fotoPath: null, activo: true };
}
export function modeloNuevo() {
  return {
    nombre: '', slug: '', tipo: 'sofa', material: '', descripcion: '', plazoDias: 30,
    destacado: false, publicado: false, noListado: false, aMedida: false, tieneOrientacion: false,
    opciones: [opcionNueva()], telas: [telaNueva()], desactivadas: [], fotos: [],
  };
}

// Mensajes en lenguaje simple. Un número vacío cuenta como "falta".
function numero(errores, etiqueta, valor, { min = 0, requerido = true, entero = true } = {}) {
  if (valor === null || valor === undefined || valor === '') {
    if (requerido) errores.push(`${etiqueta}: falta completar`);
    return;
  }
  if (typeof valor !== 'number' || !Number.isFinite(valor)) { errores.push(`${etiqueta}: tiene que ser un número`); return; }
  if (valor < 0) { errores.push(`${etiqueta}: no puede ser negativo`); return; }
  if (entero && !Number.isInteger(valor)) { errores.push(`${etiqueta}: tiene que ser un número entero, sin decimales`); return; }
  if (valor < min) errores.push(`${etiqueta}: tiene que ser mayor que cero`);
}

export function validarModelo(m) {
  const e = [];
  if (!String(m.nombre ?? '').trim()) e.push('Falta el nombre del producto');
  if (!String(m.slug ?? '').trim()) e.push('Falta la dirección (slug) del producto');
  else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(m.slug)) e.push('La dirección (slug) solo puede tener letras minúsculas, números y guiones');
  numero(e, 'Plazo de entrega (días)', m.plazoDias);
  (m.opciones ?? []).forEach((o, i) => {
    const p = `Opción ${i + 1}`;
    numero(e, `${p}, cuerpos`, o.cuerpos, { min: 1 });
    numero(e, `${p}, precio`, o.precio);
    numero(e, `${p}, precio anterior`, o.precioAnterior, { requerido: false });
    numero(e, `${p}, ancho`, o.ancho, { min: 1 });
    numero(e, `${p}, profundidad`, o.profundidad, { min: 1 });
    numero(e, `${p}, alto`, o.alto, { min: 1 });
    numero(e, `${p}, alto de asiento`, o.altoAsiento, { requerido: false, min: 1 });
    if (m.tipo === 'esquinero') numero(e, `${p}, chaise`, o.chaise, { requerido: false, min: 1 });
  });
  (m.telas ?? []).forEach((t, i) => {
    const p = `Tela ${i + 1}`;
    if (!String(t.nombre ?? '').trim()) e.push(`${p}: falta el nombre`);
    numero(e, `${p}, recargo`, t.recargo);
    if (!/^#[0-9a-fA-F]{6}$/.test(t.colorHex ?? '')) e.push(`${p}: el color no es válido`);
  });
  return e;
}
