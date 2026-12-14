// Modelos de ejemplo compartidos por las pruebas (forma completa del modelo).

export const sofaRoma = {
  id: 'm-sofa-roma',
  slug: 'sofa-roma',
  nombre: 'Sofá Roma',
  tipo: 'sofa',
  material: 'Pana',
  descripcion: 'Sofá de líneas simples y asiento profundo.',
  plazoDias: 30,
  destacado: true,
  publicado: true,
  noListado: false,
  aMedida: false,
  tieneOrientacion: false,
  creadoEn: '2026-12-01T12:00:00Z',
  opciones: [
    { id: 'o2', cuerpos: 2, precio: 720000, precioAnterior: null, ancho: 160, profundidad: 90, alto: 85, altoAsiento: 45, chaise: null, activo: true },
    { id: 'o3', cuerpos: 3, precio: 895000, precioAnterior: null, ancho: 200, profundidad: 90, alto: 85, altoAsiento: 45, chaise: null, activo: true },
  ],
  telas: [
    { id: 'pana', nombre: 'Pana gris', colorHex: '#8a8a8a', recargo: 0, fotoPath: null, activo: true },
    { id: 'cuero', nombre: 'Símil cuero negro', colorHex: '#1a1a1a', recargo: 80000, fotoPath: null, activo: true },
  ],
  desactivadas: [],
  fotos: [{ id: 'f1', path: 'sofa-roma/portada.jpg', orden: 0, esPortada: true, telaId: null }],
};

export const esquineroRoma = {
  id: 'm-esquinero-roma',
  slug: 'esquinero-roma',
  nombre: 'Esquinero Roma',
  tipo: 'esquinero',
  material: 'Pana',
  descripcion: 'Esquinero con chaise.',
  plazoDias: 40,
  destacado: false,
  publicado: true,
  noListado: false,
  aMedida: false,
  tieneOrientacion: true,
  creadoEn: '2026-12-02T12:00:00Z',
  opciones: [
    { id: 'e1', cuerpos: 3, precio: 1050000, precioAnterior: 1350000, ancho: 250, profundidad: 90, alto: 85, altoAsiento: 45, chaise: 160, activo: true },
  ],
  telas: [
    { id: 'pana', nombre: 'Pana gris', colorHex: '#8a8a8a', recargo: 0, fotoPath: null, activo: true },
  ],
  desactivadas: [],
  fotos: [],
};

// Zonas de envío de ejemplo (códigos postales argentinos).
export const zonasEjemplo = [
  { id: 'z1', nombre: 'CABA', cpDesde: 1000, cpHasta: 1499, costo: 25000, plazoDias: 3 },
  { id: 'z2', nombre: 'GBA', cpDesde: 1600, cpHasta: 1999, costo: 40000, plazoDias: 5 },
];
