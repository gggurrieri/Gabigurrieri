import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

// Supabase solo empaqueta supabase/functions: cada copia compartida debe ser idéntica a su original en lib/.
const archivos = ['precio', 'envio', 'pedido', 'pagos', 'arrepentimiento', 'consulta', 'validacion', 'carrito', 'filas', 'email', 'servidor-pago', 'servidor-arrepentimiento', 'db-pedidos'];
const existentes = archivos.filter(n => existsSync(new URL(`../lib/${n}.mjs`, import.meta.url)));

test('hay archivos compartidos que comprobar', () => assert.ok(existentes.length >= 5));
for (const n of existentes) {
  test(`_shared/${n}.mjs es copia exacta de lib/${n}.mjs`, () => {
    const a = readFileSync(new URL(`../lib/${n}.mjs`, import.meta.url));
    const b = readFileSync(new URL(`../supabase/functions/_shared/${n}.mjs`, import.meta.url));
    assert.ok(a.equals(b), 'ejecutar sillones/tools/copiar-compartido.sh');
  });
}

test('_shared no tiene copias huérfanas de archivos ya borrados de lib/', () => {
  for (const n of archivos) {
    const enShared = existsSync(new URL(`../supabase/functions/_shared/${n}.mjs`, import.meta.url));
    const enLib = existentes.includes(n);
    assert.ok(!enShared || enLib, `_shared/${n}.mjs sin original en lib/`);
  }
});
