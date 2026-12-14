import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Supabase solo empaqueta supabase/functions: la copia compartida debe ser idéntica a lib/.
test('_shared/consulta.mjs es copia exacta de lib/consulta.mjs', () => {
  const a = readFileSync(new URL('../lib/consulta.mjs', import.meta.url));
  const b = readFileSync(new URL('../supabase/functions/_shared/consulta.mjs', import.meta.url));
  assert.ok(a.equals(b));
});
