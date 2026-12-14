// Mensajes de error del panel, en español, por código.
const MENSAJES = {
  credenciales: 'El email o la contraseña no son correctos.',
  sin_permiso: 'Tu usuario no tiene permiso de administrador.',
  slug_repetido: 'Ya hay otro producto con esa dirección (slug). Cambiala para poder guardar.',
  no_publicable: 'Todavía no se puede publicar: faltan datos.',
  datos_invalidos: 'Hay datos que corregir antes de guardar.',
  no_encontrado: 'No encontramos ese producto.',
  sin_espacio: 'Se llenó el espacio de este navegador en modo demostración. Borrá alguna foto o usá el panel con el servidor real.',
};
export const textoError = (err) => MENSAJES[err?.message] ?? 'Algo salió mal. Probá de nuevo y, si sigue, avisá a quien administra el sitio.';
