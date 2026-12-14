import test from 'node:test';
import assert from 'node:assert/strict';
import { textoError } from '../js/admin/mensajes.mjs';

test('sin_espacio tiene un mensaje claro en español', () => {
  const t = textoError(new Error('sin_espacio'));
  assert.match(t, /espacio/);
  assert.doesNotMatch(t, /Algo salió mal/);
});

// comprimirImagen con un navegador simulado: createImageBitmap + canvas.
function simular({ tipos }) {
  const pedidos = [];
  globalThis.createImageBitmap = async () => ({ width: 4000, height: 3000, close() {} });
  globalThis.document = { createElement: () => {
    const c = { width: 0, height: 0, getContext: () => ({ drawImage() {} }),
      toBlob(cb, tipo, q) { pedidos.push([tipo, q, c.width, c.height]); cb(new Blob(['x'], { type: tipos(tipo) })); } };
    return c;
  } };
  return pedidos;
}
test('comprimirImagen: webp si el navegador lo codifica; máximo 2000 px', async () => {
  const { comprimirImagen } = await import('../js/admin/fotos.mjs');
  const pedidos = simular({ tipos: (t) => t });
  const b = await comprimirImagen({ type: 'image/jpeg', name: 'a.jpg' });
  assert.equal(b.type, 'image/webp');
  assert.deepEqual(pedidos, [['image/webp', 0.85, 2000, 1500]]);
});
test('comprimirImagen: si el navegador devuelve PNG (Safari/iOS), recodifica en JPEG con la misma calidad', async () => {
  const { comprimirImagen } = await import('../js/admin/fotos.mjs');
  const pedidos = simular({ tipos: (t) => (t === 'image/webp' ? 'image/png' : t) });
  const b = await comprimirImagen({ type: 'image/jpeg', name: 'a.jpg' }, { calidad: 0.7 });
  assert.equal(b.type, 'image/jpeg');
  assert.deepEqual(pedidos.map((p) => [p[0], p[1]]), [['image/webp', 0.7], ['image/jpeg', 0.7]]);
});
test('comprimirImagen rechaza lo que no es imagen', async () => {
  const { comprimirImagen } = await import('../js/admin/fotos.mjs');
  await assert.rejects(() => comprimirImagen({ type: 'text/plain', name: 'nota.txt' }), /no es una imagen/);
});
