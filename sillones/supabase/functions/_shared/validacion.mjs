// Validación de los datos del comprador. Módulo puro, compartido con el servidor.

const PREFIJOS = ['20', '23', '24', '27', '30', '33', '34'];
const PESOS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];

export function cuitValido(texto) {
  const d = String(texto ?? '').replace(/[-.\s]/g, '');
  if (!/^\d{11}$/.test(d) || !PREFIJOS.includes(d.slice(0, 2))) return false;
  const suma = PESOS.reduce((a, p, i) => a + p * Number(d[i]), 0);
  let v = 11 - (suma % 11);
  if (v === 11) v = 0;
  if (v === 10) return false;
  return v === Number(d[10]);
}

export function validarCliente(datos = {}) {
  const e = {};
  const txt = (k) => String(datos[k] ?? '').trim();
  if (txt('nombre').length < 3) e.nombre = 'Ingresá tu nombre y apellido';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(txt('email'))) e.email = 'Ingresá un email válido';
  if (txt('telefono').replace(/\D/g, '').length < 8) e.telefono = 'Ingresá un teléfono de al menos 8 dígitos';
  const doc = txt('documento').replace(/[.\-\s]/g, '');
  if (!(/^\d{7,8}$/.test(doc) || cuitValido(txt('documento')))) e.documento = 'Ingresá un DNI (7 u 8 dígitos) o un CUIT válido';
  if (datos.facturaA) {
    if (!cuitValido(txt('cuit'))) e.cuit = 'Ingresá un CUIT válido para la factura A';
    if (!txt('condicionIva')) e.condicionIva = 'Elegí la condición frente al IVA';
  }
  return e;
}
