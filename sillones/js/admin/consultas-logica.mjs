// Reglas puras de la bandeja de consultas: estados, orden y link de WhatsApp.
export const ESTADOS_CONSULTA = { nueva: 'Nueva', cotizada: 'Cotizada', ganada: 'Ganada', perdida: 'Perdida' };

export function ordenarConsultas(lista) {
  return lista.slice().sort((a, b) =>
    (b.estado === 'nueva' ? 1 : 0) - (a.estado === 'nueva' ? 1 : 0) || String(b.creadoEn).localeCompare(String(a.creadoEn)));
}

// Teléfono escrito como sea → número de WhatsApp solo con dígitos y código de país, o null.
// Argentina: 54 + 9 (celular) + código de área + número, sin 0 inicial ni 15. Si no se puede
// saber el código de área (p. ej. "15 5555 1234") devuelve null en vez de adivinar.
export function numeroWhatsapp(texto) {
  const crudo = String(texto ?? '').trim();
  let d = crudo.replace(/\D/g, '');
  if (d.length < 8) return null;
  const conMas = crudo.startsWith('+') || d.startsWith('00');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('54')) d = d.slice(2);
  else if (conMas) return d.length >= 8 && d.length <= 15 ? d : null;   // otro país: se respeta
  d = d.replace(/^0+/, '');                                                // 0 de larga distancia
  if (d.startsWith('9') && d.length === 11) return `54${d}`;
  if (d.length === 12) {                                                    // área + 15 + número
    for (const area of [2, 3, 4]) {
      if (d.slice(area, area + 2) === '15') return `549${d.slice(0, area)}${d.slice(area + 2)}`;
    }
    return null;
  }
  if (d.length === 10 && !d.startsWith('15')) return `549${d}`;
  return null;
}

export function linkWhatsapp(telefono, texto = '') {
  const n = numeroWhatsapp(telefono);
  if (!n) return null;
  return `https://wa.me/${n}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
}
