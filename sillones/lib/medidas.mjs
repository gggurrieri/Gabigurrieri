// Medidas y chequeo de espacio ("¿entra en mi living?"). Medidas en centímetros enteros.
// Módulo puro, compartido con el servidor.

const MARGEN_DEFAULT = 5;

export function entraEnEspacio(opcion, espacio, margenCm = MARGEN_DEFAULT) {
  if (opcion.ancho + margenCm > espacio.ancho) return { entra: false, motivo: 'ancho' };
  const profundidadNecesaria = (opcion.chaise ?? opcion.profundidad) + margenCm;
  if (profundidadNecesaria > espacio.profundidad) return { entra: false, motivo: 'profundidad' };
  if (espacio.puerta !== undefined && Math.min(opcion.profundidad, opcion.alto) > espacio.puerta) {
    return { entra: false, motivo: 'puerta' };
  }
  return { entra: true, motivo: null };
}

export function sugerirOpcion(modelo, espacio) {
  const entran = modelo.opciones
    .filter(o => o.activo && entraEnEspacio(o, espacio).entra)
    .sort((a, b) => b.cuerpos - a.cuerpos);
  return entran.length ? entran[0].id : null;
}

// Profundidad en vertical, dentro del margen izquierdo: en horizontal no entra en 30 px y se cortaba.
const etiquetaProfundidad = (pad, D, cm) => {
  const x = pad - 10;
  const y = pad + D / 2;
  return `<text x="${x}" y="${y}" text-anchor="middle" font-size="12" transform="rotate(-90 ${x} ${y})">${cm} cm</text>`;
};

export function dibujoMedidas(opcion, orientacion) {
  const { ancho, profundidad, chaise } = opcion;
  const escala = 0.5; // px por cm
  const pad = 30;
  const attrChaise = chaise ? ` data-chaise="${orientacion ?? 'derecha'}"` : '';
  let cuerpo;
  let w;
  let h;
  if (chaise) {
    // Forma en L: cuerpo principal + chaise sobre el lado indicado.
    const W = ancho * escala;
    const D = profundidad * escala;
    const C = chaise * escala;
    const izq = (orientacion ?? 'derecha') === 'izquierda';
    const x0 = izq ? pad + D : pad;
    const xChaise = izq ? pad : pad + W - D;
    const yChaise = pad;
    w = W + 2 * pad;
    h = 2 * pad + C;
    cuerpo = `<rect x="${x0}" y="${pad}" width="${W - D}" height="${D}" fill="#e5e5e5" stroke="#000"/>` +
      `<rect x="${xChaise}" y="${yChaise}" width="${D}" height="${C}" fill="#e5e5e5" stroke="#000"/>` +
      `<text x="${pad + W / 2}" y="${h - 6}" text-anchor="middle" font-size="12">${ancho} cm</text>` +
      `<text x="${xChaise + D / 2}" y="${yChaise + C / 2}" text-anchor="middle" font-size="11">${chaise} cm</text>` +
      etiquetaProfundidad(pad, D, profundidad);
  } else {
    const W = ancho * escala;
    const D = profundidad * escala;
    w = W + 2 * pad;
    h = D + 2 * pad;
    cuerpo = `<rect x="${pad}" y="${pad}" width="${W}" height="${D}" fill="#e5e5e5" stroke="#000"/>` +
      `<text x="${pad + W / 2}" y="${h - 6}" text-anchor="middle" font-size="12">${ancho} cm</text>` +
      etiquetaProfundidad(pad, D, profundidad);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"${attrChaise}>${cuerpo}</svg>`;
}
