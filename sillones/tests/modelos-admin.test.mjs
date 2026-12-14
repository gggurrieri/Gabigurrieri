import test from 'node:test';
import assert from 'node:assert/strict';
import { slugify, validarParaPublicar, duplicarModelo, validarModelo, textoErrorPublicar, modeloNuevo } from '../lib/modelos-admin.mjs';
import { sofaRoma, esquineroRoma } from './fixtures.mjs';

test('slugify quita tildes y símbolos', () => {
  assert.equal(slugify('Sofá Roma 3 cuerpos Símil Cuero'), 'sofa-roma-3-cuerpos-simil-cuero');
  assert.equal(slugify('  ¡Ñandú  &  Co.! '), 'nandu-co');
  assert.equal(slugify(''), '');
});

test('validarParaPublicar: modelo completo no tiene errores', () => {
  assert.deepEqual(validarParaPublicar(sofaRoma), []);
});
test('validarParaPublicar: sin foto, opciones, precio ni telas', () => {
  assert.ok(validarParaPublicar({ ...sofaRoma, fotos: [] }).includes('sin_foto'));
  assert.ok(validarParaPublicar({ ...sofaRoma, opciones: [] }).includes('sin_opciones'));
  assert.ok(validarParaPublicar({ ...sofaRoma, opciones: sofaRoma.opciones.map((o) => ({ ...o, activo: false })) }).includes('sin_opciones'));
  assert.ok(validarParaPublicar({ ...sofaRoma, opciones: [{ ...sofaRoma.opciones[0], precio: 0 }] }).includes('sin_precio'));
  assert.ok(validarParaPublicar({ ...sofaRoma, telas: [] }).includes('sin_telas'));
  assert.ok(validarParaPublicar({ ...sofaRoma, telas: sofaRoma.telas.map((t) => ({ ...t, activo: false })) }).includes('sin_telas'));
});
test('textoErrorPublicar usa lenguaje simple', () => {
  assert.equal(textoErrorPublicar('sin_foto'), 'Falta al menos una foto');
  assert.match(textoErrorPublicar('sin_opciones'), /opción/);
  assert.match(textoErrorPublicar('sin_precio'), /precio/);
  assert.match(textoErrorPublicar('sin_telas'), /tela/);
});

test('duplicarModelo', () => {
  const orig = { ...sofaRoma, desactivadas: [{ opcionId: 'o2', telaId: 'cuero' }] };
  const copia = duplicarModelo(orig);
  assert.equal(copia.id, undefined);
  assert.equal(copia.nombre, 'Sofá Roma (copia)');
  assert.equal(copia.slug, 'sofa-roma-copia');
  assert.equal(copia.publicado, false);
  assert.equal(copia.fotos.length, 0);
  assert.equal(copia.opciones.length, 2);
  assert.equal(copia.telas.length, 2);
  // ids nuevos y combinaciones desactivadas reapuntadas
  assert.ok(copia.opciones.every((o) => !['o2', 'o3'].includes(o.id)));
  const o2 = copia.opciones[0].id, cuero = copia.telas[1].id;
  assert.deepEqual(copia.desactivadas, [{ opcionId: o2, telaId: cuero }]);
  // el original no se toca
  assert.equal(orig.publicado, true);
  assert.equal(orig.opciones[0].id, 'o2');
});

test('modeloNuevo es un borrador válido de editar', () => {
  const m = modeloNuevo();
  assert.equal(m.publicado, false);
  assert.equal(m.noListado, false);
  assert.equal(m.id, undefined);
  assert.ok(m.opciones.length >= 1 && m.telas.length >= 1);
});

test('validarModelo acepta fixtures', () => {
  assert.deepEqual(validarModelo(sofaRoma), []);
  assert.deepEqual(validarModelo(esquineroRoma), []);
});
test('validarModelo rechaza negativos y decimales con mensajes claros', () => {
  const m = structuredClone(sofaRoma);
  m.opciones[0].precio = -5;
  m.opciones[1].precio = 1000.5;
  m.telas[0].recargo = -1;
  const e = validarModelo(m);
  assert.ok(e.some((t) => /Opción 1/.test(t) && /precio/.test(t) && /negativo/.test(t)), e.join('|'));
  assert.ok(e.some((t) => /Opción 2/.test(t) && /precio/.test(t) && /entero/.test(t)), e.join('|'));
  assert.ok(e.some((t) => /Tela 1/.test(t) && /recargo/.test(t)), e.join('|'));
});
test('validarModelo pide nombre, slug y medidas', () => {
  const m = structuredClone(sofaRoma);
  m.nombre = ' '; m.slug = ''; m.opciones[0].ancho = null; m.opciones[0].cuerpos = 0;
  const e = validarModelo(m);
  assert.ok(e.some((t) => /nombre/i.test(t)));
  assert.ok(e.some((t) => /dirección|slug/i.test(t)));
  assert.ok(e.some((t) => /Opción 1/.test(t) && /ancho/.test(t)));
  assert.ok(e.some((t) => /Opción 1/.test(t) && /cuerpos/.test(t)));
});
test('validarModelo: precio anterior opcional pero no negativo', () => {
  const m = structuredClone(sofaRoma);
  m.opciones[0].precioAnterior = null;
  assert.deepEqual(validarModelo(m), []);
  m.opciones[0].precioAnterior = -1;
  assert.ok(validarModelo(m).some((t) => /precio anterior/i.test(t)));
});
