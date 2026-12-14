import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parsearConfig, revisarConfig, revisarSalud, revisarHtmls, revisarQr, revisarConectorNave, formatearInforme,
} from '../tools/verificar-publicacion.mjs';

const CFG_OK = { supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'k', entorno: 'produccion' };

test('parsearConfig lee window.DEM_CONFIG sin evaluar código', () => {
  const t = `// c\nwindow.DEM_CONFIG = {\n  supabaseUrl: 'https://x.supabase.co', // url\n  supabaseAnonKey: "abc",\n  entorno: 'produccion',\n};`;
  assert.deepEqual(parsearConfig(t), { supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'abc', entorno: 'produccion' });
  assert.equal(parsearConfig('process.exit(1)'), null);
  assert.deepEqual(parsearConfig("window.DEM_CONFIG = { supabaseUrl: '', entorno: 'desarrollo' };"), { supabaseUrl: '', entorno: 'desarrollo' });
});

test('revisarConfig falla con url/clave vacías o entorno distinto de produccion', () => {
  assert.equal(revisarConfig(CFG_OK).ok, true);
  assert.equal(revisarConfig({ ...CFG_OK, supabaseUrl: '' }).ok, false);
  assert.equal(revisarConfig({ ...CFG_OK, supabaseAnonKey: ' ' }).ok, false);
  assert.equal(revisarConfig({ ...CFG_OK, entorno: 'desarrollo' }).ok, false);
  assert.equal(revisarConfig(null).ok, false);
});

test('revisarSalud: solo pasa con produccion, nave y email true', () => {
  assert.equal(revisarSalud({ entorno: 'produccion', pagosModo: 'nave', email: true }).ok, true);
  for (const mal of [
    { entorno: 'desarrollo', pagosModo: 'nave', email: true },
    { entorno: 'produccion', pagosModo: 'simulado', email: true },
    { entorno: 'produccion', pagosModo: 'nave', email: false },
    {}, null,
  ]) assert.equal(revisarSalud(mal).ok, false);
  const r = revisarSalud({ error: 'sin_url' });
  assert.equal(r.ok, false);
  assert.match(r.detalle, /sin_url/);
});

test('revisarHtmls lista los archivos con [COMPLETAR', () => {
  const r = revisarHtmls([{ archivo: 'a.html', texto: 'hola' }, { archivo: 'legales/b.html', texto: 'x [COMPLETAR: y]' }]);
  assert.equal(r.ok, false);
  assert.match(r.detalle, /legales\/b\.html/);
  assert.doesNotMatch(r.detalle, /a\.html/);
  assert.equal(revisarHtmls([{ archivo: 'a.html', texto: 'ok' }]).ok, true);
});

test('revisarQr: vacío o marcador falla; archivo relativo debe existir; URL absoluta pasa', () => {
  const existe = (p) => p === 'assets/img/data-fiscal.png';
  assert.equal(revisarQr({ dataFiscalQr: '', dataFiscalUrl: 'https://x' }, existe).ok, false);
  assert.equal(revisarQr({ dataFiscalQr: '[COMPLETAR: imagen QR de Data Fiscal]', dataFiscalUrl: 'https://x' }, existe).ok, false);
  assert.equal(revisarQr({ dataFiscalQr: 'assets/img/falta.png', dataFiscalUrl: 'https://x' }, existe).ok, false);
  assert.equal(revisarQr({ dataFiscalQr: 'assets/img/data-fiscal.png', dataFiscalUrl: '[COMPLETAR: URL]' }, existe).ok, false);
  assert.equal(revisarQr({ dataFiscalQr: 'assets/img/data-fiscal.png', dataFiscalUrl: 'https://www.afip.gob.ar/x' }, existe).ok, true);
  assert.equal(revisarQr({ dataFiscalQr: 'https://cdn/qr.png', dataFiscalUrl: 'https://x' }, existe).ok, true);
  assert.equal(revisarQr(null, existe).ok, false);
});

test('revisarConectorNave falla si elegirConector lanza nave_no_configurado', () => {
  assert.equal(revisarConectorNave(() => { throw new Error('nave_no_configurado'); }).ok, false);
  assert.equal(revisarConectorNave(() => ({ crearPago() {} })).ok, true);
});

test('formatearInforme marca ✓/✗ y cuenta pendientes', () => {
  const { texto, pendientes } = formatearInforme([
    { ok: true, titulo: 'A', detalle: '' }, { ok: false, titulo: 'B', detalle: 'falta' },
  ]);
  assert.equal(pendientes, 1);
  assert.match(texto, /✓ A/);
  assert.match(texto, /✗ B/);
  assert.match(texto, /falta/);
});
