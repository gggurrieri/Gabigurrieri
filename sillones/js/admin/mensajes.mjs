// Mensajes de error del panel, en español, por código.
const MENSAJES = {
  credenciales: 'El email o la contraseña no son correctos.',
  sin_permiso: 'Tu usuario no tiene permiso de administrador.',
  slug_repetido: 'Ya hay otro producto con esa dirección (slug). Cambiala para poder guardar.',
  no_publicable: 'Todavía no se puede publicar: faltan datos.',
  datos_invalidos: 'Hay datos que corregir antes de guardar.',
  no_encontrado: 'No encontramos ese elemento. Puede que lo hayan borrado: volvé a la lista y probá de nuevo.',
  transicion_invalida: 'Ese cambio de estado no está permitido. El pedido avanza de a un paso.',
  pedido_modificado: 'El pedido cambió mientras lo mirabas (por ejemplo, entró un pago o una alerta nueva). Recargá la pantalla y probá de nuevo.',
  zonas_invalidas: 'Las zonas de envío tienen datos que corregir antes de guardar.',
  sin_espacio: 'Se llenó el espacio de este navegador en modo demostración. Borrá alguna foto o usá el panel con el servidor real.',
};
export const textoError = (err) => MENSAJES[err?.message] ?? 'Algo salió mal. Probá de nuevo y, si sigue, avisá a quien administra el sitio.';
