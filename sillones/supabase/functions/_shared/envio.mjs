// Costo de envío por código postal. Módulo puro, compartido con el servidor.

// Acepta "1425" (4 dígitos) o CPA "C1425ABC" (letra + 4 dígitos + 3 letras), sin distinguir mayúsculas.
// Devuelve los 4 dígitos como número, o null si el texto no es un CP válido.
export function normalizarCP(texto) {
  const t = String(texto ?? '').trim();
  if (/^\d{4}$/.test(t)) return Number(t);
  const m = /^[A-Za-z](\d{4})[A-Za-z]{3}$/.exec(t);
  return m ? Number(m[1]) : null;
}

// Zona: { id, nombre, cpDesde, cpHasta, costo, plazoDias }. Los bordes cpDesde y cpHasta incluyen la zona.
export function cotizarEnvio(texto, zonas) {
  const cp = normalizarCP(texto);
  if (cp === null) return { tipo: 'cp_invalido' };
  const zona = zonas.find(z => cp >= z.cpDesde && cp <= z.cpHasta);
  return zona ? { tipo: 'zona', zona } : { tipo: 'fuera_de_zona', cp };
}
