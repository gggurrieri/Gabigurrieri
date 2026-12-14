import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parsearConfig, revisarConfig, revisarSalud, revisarHtmls, revisarQr, revisarConectorNave, formatearInforme, verificar, leerArgs,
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

// ── verificar() con fetch y archivos falsos ──
const CONFIG_JS = "window.DEM_CONFIG = { supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'anon123', entorno: 'produccion' };";
function armar({ legales, salud }) {
  const pedidos = [];
  const fetchFn = async (url, opts) => {
    pedidos.push({ url, headers: opts.headers });
    if (url.includes('/estado-pedido')) return { ok: true, json: async () => salud };
    if (url.includes('/rest/v1/config')) return { ok: true, json: async () => [{ clave: 'cuotas_sin_interes', valor: 6 }, { clave: 'legales', valor: legales }] };
    throw new Error('url inesperada');
  };
  const deps = { fetchFn, leer: (r) => { if (r === 'config.js') return CONFIG_JS; throw new Error('sin ' + r); }, existe: () => true, htmls: () => [] };
  return { pedidos, deps };
}

test('verificar usa la config remota (no el demo) y manda apikey/Authorization', async () => {
  const { pedidos, deps } = armar({
    legales: { dataFiscalQr: 'https://x.supabase.co/storage/v1/object/public/fotos/qr.png', dataFiscalUrl: 'https://qr.afip.gob.ar/x' },
    salud: { entorno: 'produccion', pagosModo: 'nave', email: true },
  });
  const r = await verificar({}, deps);
  assert.deepEqual(r.map((i) => i.ok), [true, true, true, true, false]); // solo falta el conector Nave
  assert.equal(pedidos.length, 2);
  for (const p of pedidos) {
    assert.equal(p.headers.apikey, 'anon123');
    assert.equal(p.headers.Authorization, 'Bearer anon123');
  }
  assert.ok(pedidos.some((p) => p.url === 'https://x.supabase.co/functions/v1/estado-pedido?salud=1'));
});

test('verificar: QR remoto con marcador falla; error de red se informa sin lanzar', async () => {
  const a = armar({ legales: { dataFiscalQr: '[COMPLETAR: x]', dataFiscalUrl: 'https://q' }, salud: {} });
  assert.equal((await verificar({}, a.deps))[3].ok, false);
  const deps = { ...a.deps, fetchFn: async () => { throw new Error('caído'); } };
  const r = await verificar({}, deps);
  assert.match(r[1].detalle, /caído/);
  assert.match(r[3].detalle, /caído/);
});

test('leerArgs y salida del CLI: sale con 1 en el estado actual del repo', async () => {
  assert.deepEqual(leerArgs(['n', 's', '--url-funciones', 'u', '--anon-key', 'k']), { urlFunciones: 'u', supabaseUrl: '', anonKey: 'k' });
  const { spawnSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../tools/verificar-publicacion.mjs', import.meta.url))], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /✗/);
});
