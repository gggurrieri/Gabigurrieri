// Validación de la tabla de zonas de envío. Función pura: devuelve la lista de errores en español.
const cpValido = (v) => Number.isInteger(v);
const enteroNoNegativo = (v) => Number.isInteger(v) && v >= 0;

// Zona: { nombre, cpDesde, cpHasta, costo, plazoDias }.
export function validarZonas(zonas) {
  const errores = [];
  const buenas = [];
  zonas.forEach((z, i) => {
    const n = String(z.nombre ?? '').trim();
    const etiqueta = n ? `"${n}"` : `La zona ${i + 1}`;
    let bien = true;
    const mal = (t) => { errores.push(t); bien = false; };
    if (!n) mal(`La zona ${i + 1} no tiene nombre.`);
    if (!cpValido(z.cpDesde) || !cpValido(z.cpHasta)) mal(`${etiqueta}: completá el código postal desde y hasta con números enteros.`);
    else if (z.cpDesde < 1000 || z.cpDesde > 9999 || z.cpHasta < 1000 || z.cpHasta > 9999) mal(`${etiqueta}: los códigos postales tienen que estar entre 1000 y 9999.`);
    else if (z.cpDesde > z.cpHasta) mal(`${etiqueta}: el código postal desde (${z.cpDesde}) no puede ser mayor que el hasta (${z.cpHasta}).`);
    if (!enteroNoNegativo(z.costo)) mal(`${etiqueta}: el costo tiene que ser un número entero de pesos, sin decimales.`);
    if (!enteroNoNegativo(z.plazoDias)) mal(`${etiqueta}: el plazo tiene que ser un número entero de días.`);
    if (bien) buenas.push({ ...z, nombre: n });
  });
  const ordenadas = buenas.slice().sort((a, b) => a.cpDesde - b.cpDesde);
  for (let i = 0; i < ordenadas.length; i++) {
    for (let j = i + 1; j < ordenadas.length && ordenadas[j].cpDesde <= ordenadas[i].cpHasta; j++) {
      const a = ordenadas[i], b = ordenadas[j];
      errores.push(`Las zonas "${a.nombre}" y "${b.nombre}" se pisan (${a.cpDesde}–${a.cpHasta} y ${b.cpDesde}–${b.cpHasta}). Cada código postal tiene que estar en una sola zona.`);
    }
  }
  return errores;
}
