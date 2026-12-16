// Verificación previa a la publicación. Uso (desde la raíz del repo):
//   node sillones/tools/verificar-publicacion.mjs [--url-funciones <base>]
// Imprime la lista de pendientes en español (✓ / ✗) y sale con 1 si algo falla, con 0 si todo está listo.
// Las revisiones puras (arriba) se prueban en tests/verificar-publicacion.test.mjs; la parte con
// archivos y red está al final y solo corre cuando se ejecuta el script directamente.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { elegirConector } from '../lib/pagos.mjs';

const resultado = (ok, titulo, detalle = '') => ({ ok, titulo, detalle });

// ── Revisiones puras ──────────────────────────────────────────────────────────────────────────

// Lee window.DEM_CONFIG = {...} como texto: nunca se evalúa como código. Solo reconoce pares
// clave: 'texto' (comillas simples o dobles); devuelve null si no encuentra el objeto.
export function parsearConfig(texto) {
  const sinComentarios = String(texto).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1');
  const m = sinComentarios.match(/window\.DEM_CONFIG\s*=\s*\{([\s\S]*?)\}/);
  if (!m) return null;
  const cfg = {};
  for (const p of m[1].matchAll(/([A-Za-z_]\w*)\s*:\s*(?:'([^']*)'|"([^"]*)")/g)) cfg[p[1]] = p[2] ?? p[3];
  return cfg;
}

export function revisarConfig(cfg) {
  const titulo = 'config.js apunta a Supabase de producción';
  if (!cfg) return resultado(false, titulo, 'No se pudo leer window.DEM_CONFIG en config.js.');
  const faltan = [];
  if (!String(cfg.supabaseUrl ?? '').trim()) faltan.push('supabaseUrl está vacío (el sitio quedaría en modo demo)');
  if (!String(cfg.supabaseAnonKey ?? '').trim()) faltan.push('supabaseAnonKey está vacía');
  if (cfg.entorno !== 'produccion') faltan.push(`entorno es '${cfg.entorno ?? ''}' y debe ser 'produccion'`);
  return resultado(faltan.length === 0, titulo, faltan.join('; '));
}

// `salud` es la respuesta de estado-pedido?salud=1, o { error } si no se pudo consultar.
export function revisarSalud(salud) {
  const titulo = 'Funciones desplegadas en producción con pagos Nave y email';
  if (!salud || typeof salud !== 'object') return resultado(false, titulo, 'Respuesta inválida.');
  if (salud.error) return resultado(false, titulo, `No se pudo consultar las funciones: ${salud.error}`);
  const mal = [];
  if (salud.entorno !== 'produccion') mal.push(`ENTORNO es ${JSON.stringify(salud.entorno ?? null)} (debe ser "produccion")`);
  if (salud.pagosModo !== 'nave') mal.push(`PAGOS_MODO es ${JSON.stringify(salud.pagosModo ?? null)} (debe ser "nave")`);
  if (salud.email !== true) mal.push('no hay proveedor de email configurado');
  return resultado(mal.length === 0, titulo, mal.join('; '));
}

// archivos: [{ archivo, texto }]
export function revisarHtmls(archivos) {
  const titulo = 'Páginas sin textos pendientes ([COMPLETAR)';
  const con = archivos.filter((a) => a.texto.includes('[COMPLETAR')).map((a) => a.archivo);
  return resultado(con.length === 0, titulo, con.length ? `Faltan textos en: ${con.join(', ')}` : '');
}

// Regla: legales.dataFiscalQr y legales.dataFiscalUrl (demo/catalogo.json) no pueden estar vacíos
// ni con marcador; si el QR es una ruta relativa, el archivo debe existir bajo sillones/.
export function revisarQr(legales, existeArchivo) {
  const titulo = 'QR de Data Fiscal cargado';
  if (!legales) return resultado(false, titulo, 'No se encontró la sección "legales" en demo/catalogo.json.');
  const qr = String(legales.dataFiscalQr ?? '').trim();
  const url = String(legales.dataFiscalUrl ?? '').trim();
  const mal = [];
  if (!qr || qr.startsWith('[COMPLETAR')) mal.push('falta la imagen del QR (dataFiscalQr)');
  else if (!/^(https?:|data:)/i.test(qr) && !existeArchivo(qr)) mal.push(`el archivo del QR no existe: ${qr}`);
  if (!url || url.startsWith('[COMPLETAR')) mal.push('falta la dirección de Data Fiscal (dataFiscalUrl)');
  return resultado(mal.length === 0, titulo, mal.join('; '));
}

// intentar() llama a elegirConector con PAGOS_MODO=nave; si lanza, el conector no está implementado.
export function revisarConectorNave(intentar) {
  const titulo = 'Conector de pago Nave implementado';
  try {
    intentar();
    return resultado(true, titulo);
  } catch (e) {
    return resultado(false, titulo, `elegirConector('nave') lanza ${e.message} (Task 16, bloqueada: falta cuenta y documentación de Nave).`);
  }
}

export function formatearInforme(items) {
  const pendientes = items.filter((i) => !i.ok).length;
  const lineas = items.map((i) => `${i.ok ? '✓' : '✗'} ${i.titulo}${!i.ok && i.detalle ? `\n    ${i.detalle}` : ''}`);
  lineas.push('', pendientes ? `Faltan ${pendientes} de ${items.length} puntos. No publicar todavía.` : 'Todo listo para publicar.');
  return { texto: lineas.join('\n'), pendientes };
}

// ── Parte con archivos y red ──────────────────────────────────────────────────────────────────

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

function htmlsDe(dir) {
  const salida = [];
  for (const nombre of readdirSync(dir)) {
    if (nombre === 'node_modules' || nombre.startsWith('.')) continue;
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) salida.push(...htmlsDe(ruta));
    else if (nombre.endsWith('.html')) salida.push({ archivo: relative(RAIZ, ruta), texto: readFileSync(ruta, 'utf8') });
  }
  return salida;
}

const sinBarra = (u) => String(u).replace(/\/+$/, '');
const cabeceras = (anonKey) => (anonKey ? { apikey: anonKey, Authorization: `Bearer ${anonKey}` } : {});

async function pedirJson(fetchFn, url, anonKey, tiempoMs) {
  try {
    const r = await fetchFn(url, { headers: cabeceras(anonKey), signal: AbortSignal.timeout(tiempoMs) });
    if (!r.ok) return { error: `HTTP ${r.status}` };
    return { datos: await r.json() };
  } catch (e) {
    return { error: e?.name === 'TimeoutError' ? `sin respuesta en ${tiempoMs / 1000} s` : String(e?.message ?? e) };
  }
}

export async function consultarSalud(fetchFn, base, anonKey, tiempoMs = 8000) {
  if (!base) return { error: 'no hay URL de funciones (supabaseUrl vacío en config.js y sin --url-funciones)' };
  const r = await pedirJson(fetchFn, `${sinBarra(base)}/estado-pedido?salud=1`, anonKey, tiempoMs);
  return r.error ? { error: r.error } : r.datos;
}

// Con Supabase: lee la fila "legales" de la tabla config (lectura pública para anon), como el sitio.
// Devuelve { legales } o { error }.
export async function leerLegalesRemotos(fetchFn, supabaseUrl, anonKey, tiempoMs = 8000) {
  const r = await pedirJson(fetchFn, `${sinBarra(supabaseUrl)}/rest/v1/config?select=clave,valor`, anonKey, tiempoMs);
  if (r.error) return { error: `no se pudo leer la tabla config: ${r.error}` };
  if (!Array.isArray(r.datos)) return { error: 'la tabla config devolvió algo inesperado' };
  return { legales: r.datos.find((f) => f.clave === 'legales')?.valor ?? null };
}

// Dependencias inyectables (fetch y archivos) para poder probarlo sin red ni disco.
export async function verificar({ urlFunciones, supabaseUrl, anonKey } = {}, {
  fetchFn = fetch,
  leer = (ruta) => readFileSync(join(RAIZ, ruta), 'utf8'),
  existe = (ruta) => existsSync(join(RAIZ, ruta)),
  htmls = () => htmlsDe(RAIZ),
} = {}) {
  let cfg = null;
  try { cfg = parsearConfig(leer('config.js')); } catch { /* queda null */ }
  const url = supabaseUrl || cfg?.supabaseUrl || '';
  const clave = anonKey || cfg?.supabaseAnonKey || '';
  const base = urlFunciones || (url ? `${sinBarra(url)}/functions/v1` : '');
  const salud = await consultarSalud(fetchFn, base, clave);
  let resQr;
  if (url) {
    const r = await leerLegalesRemotos(fetchFn, url, clave);
    resQr = r.error ? resultado(false, 'QR de Data Fiscal cargado', r.error) : revisarQr(r.legales, existe);
  } else {
    let legales = null;
    try { legales = JSON.parse(leer('demo/catalogo.json'))?.config?.legales ?? null; } catch { /* queda null */ }
    resQr = revisarQr(legales, existe);
  }
  return [
    revisarConfig(cfg),
    revisarSalud(salud),
    revisarHtmls(htmls()),
    resQr,
    revisarConectorNave(() => elegirConector({ PAGOS_MODO: 'nave', ENTORNO: 'produccion' })),
  ];
}

export function leerArgs(argv) {
  const v = (n) => { const i = argv.indexOf(n); return i > 0 ? argv[i + 1] ?? '' : ''; };
  return { urlFunciones: v('--url-funciones'), supabaseUrl: v('--supabase-url'), anonKey: v('--anon-key') };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { texto, pendientes } = formatearInforme(await verificar(leerArgs(process.argv)));
  console.log(texto);
  process.exit(pendientes ? 1 : 0);
}
