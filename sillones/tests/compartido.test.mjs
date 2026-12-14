import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

// Supabase solo empaqueta supabase/functions: cada copia compartida debe ser idéntica a su original en lib/.
const archivos = ['precio', 'envio', 'pedido', 'pagos', 'arrepentimiento', 'consulta', 'validacion', 'carrito'];
const existentes = archivos.filter(n => existsSync(new URL(`../lib/${n}.mjs`, import.meta.url)));

test('hay archivos compartidos que comprobar', () => assert.ok(existentes.length >= 5));
for (const n of existentes) {
  test(`_shared/${n}.mjs es copia exacta de lib/${n}.mjs`, () => {
    const a = readFileSync(new URL(`../lib/${n}.mjs`, import.meta.url));
    const b = readFileSync(new URL(`../supabase/functions/_shared/${n}.mjs`, import.meta.url));
    assert.ok(a.equals(b), 'ejecutar sillones/tools/copiar-compartido.sh');
  });
}
