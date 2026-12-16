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

// El servidor usa la misma versión de supabase-js que el navegador (js/datos.mjs fija @2.45).
test('las funciones fijan supabase-js en la misma versión que el navegador', () => {
  const navegador = readFileSync(new URL('../js/datos.mjs', import.meta.url), 'utf8').match(/supabase-js@([\d.]+)/)[1];
  assert.equal(navegador, '2.45');
  for (const f of ['_shared/deps.mjs', 'consulta-a-medida/index.js']) {
    const versiones = [...readFileSync(new URL(`../supabase/functions/${f}`, import.meta.url), 'utf8').matchAll(/npm:@supabase\/supabase-js@([\d.]+)/g)].map((m) => m[1]);
    assert.deepEqual(versiones, [navegador], f);
  }
});

// webhook-pago tiene que desplegarse sin verificación de JWT (Nave no manda la clave de Supabase).
test('supabase/config.toml despliega webhook-pago con verify_jwt = false', () => {
  const toml = readFileSync(new URL('../supabase/config.toml', import.meta.url), 'utf8');
  assert.match(toml, /^\[functions\.webhook-pago\]\s*\nverify_jwt = false$/m);
});
