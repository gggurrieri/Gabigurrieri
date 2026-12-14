// Lógica pura de la lista de fotos de un producto (sin DOM): orden, portada única, borrado.
// Una foto: { id, path, orden, esPortada, telaId }.

const renumerar = (lista) => lista.map((f, i) => ({ ...f, orden: i }));

// Ordena por `orden`, deja exactamente una portada (la primera marcada, o la primera foto) y renumera.
export function normalizarFotos(lista) {
  const ord = [...lista].sort((a, b) => a.orden - b.orden);
  const idPortada = (ord.find((f) => f.esPortada) ?? ord[0])?.id;
  return renumerar(ord.map((f) => ({ ...f, esPortada: f.id === idPortada })));
}

export function moverFoto(lista, id, delta) {
  const i = lista.findIndex((f) => f.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= lista.length) return renumerar(lista);
  const copia = [...lista];
  [copia[i], copia[j]] = [copia[j], copia[i]];
  return renumerar(copia);
}

// Arrastrar: la foto `idOrigen` queda en la posición que tenía `idDestino`.
export function reordenarA(lista, idOrigen, idDestino) {
  const i = lista.findIndex((f) => f.id === idOrigen);
  const j = lista.findIndex((f) => f.id === idDestino);
  if (i < 0 || j < 0 || i === j) return renumerar(lista);
  const copia = [...lista];
  const [f] = copia.splice(i, 1);
  copia.splice(j, 0, f);
  return renumerar(copia);
}

export const marcarPortada = (lista, id) => lista.map((f) => ({ ...f, esPortada: f.id === id }));

// Si se borra la portada, la primera que queda pasa a serlo.
export const quitarFoto = (lista, id) => normalizarFotos(lista.filter((f) => f.id !== id));

// Tamaño final de la imagen: cabe en maxLado, conserva la proporción y nunca agranda.
export function ladoMaximo(ancho, alto, maxLado) {
  const k = Math.min(1, maxLado / Math.max(ancho, alto));
  return { ancho: Math.round(ancho * k), alto: Math.round(alto * k) };
}
