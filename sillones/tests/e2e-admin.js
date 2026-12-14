/* Recorrido del panel DEM (escritorio). Corre contra el modo DEMO, sin variables de entorno.
   Uso:  node sillones/tests/e2e-admin.js   (sale con código 1 si algo falla)
   Sección Supabase: solo con SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_EMAIL y ADMIN_CLAVE.        */
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const BASE = 'http://localhost:8130/';
let ok = 0, fail = 0;
const check = (n, c, d = '') => {
  if (c) { ok++; console.log('  ✓ ' + n); }
  else { fail++; console.log('  ✗ ' + n + (d ? ' → ' + d : '')); }
};
const seccion = (t) => console.log('\n' + t);

function puertoAbierto(port) {
  return new Promise((res) => {
    const s = net.connect(port, '127.0.0.1');
    s.on('connect', () => { s.destroy(); res(true); });
    s.on('error', () => res(false));
  });
}

async function crearModeloYDuplicar(p, nombre) {
  await p.getByRole('link', { name: 'Nuevo producto' }).first().click();
  await p.waitForSelector('h1:has-text("Nuevo producto")');
  await p.getByLabel('Nombre del producto').fill(nombre);
  check('el slug se completa solo', (await p.getByLabel('Dirección (slug)').inputValue()) === nombre.toLowerCase().replace(/ /g, '-'));
  await p.getByLabel('Precio, opción 1', { exact: true }).fill('500000');
  check('muestra el precio en pesos', (await p.locator('body').innerText()).includes('$500.000'));
  await p.getByLabel('Ancho (cm), opción 1').fill('150');
  await p.getByLabel('Profundidad (cm), opción 1').fill('90');
  await p.getByLabel('Alto (cm), opción 1').fill('85');
  await p.getByLabel('Nombre, tela 1').fill('Lino beige');
  const pub = p.getByRole('button', { name: 'Publicar' });
  check('Publicar deshabilitado sin foto', await pub.isDisabled());
  check('dice "Falta al menos una foto"', (await p.locator('body').innerText()).includes('Falta al menos una foto'));
  await p.getByRole('button', { name: 'Guardar' }).click();
  await p.waitForSelector('text=Guardado ✓');
  check('Guardado ✓', true);
  await p.getByRole('link', { name: 'Productos', exact: true }).first().click();
  await p.waitForSelector('h1:has-text("Productos")');
  const fila = p.locator('tr', { hasText: nombre }).first();
  check('el nuevo aparece en la lista como Oculto', (await fila.innerText()).includes('Oculto'));
  await fila.getByRole('button', { name: 'Duplicar' }).click();
  await p.waitForSelector(`h1:has-text("${nombre} (copia)")`);
  check('duplicar abre la copia', true);
  check('la copia tiene la dirección -copia', (await p.getByLabel('Dirección (slug)').inputValue()) === nombre.toLowerCase().replace(/ /g, '-') + '-copia');
  return fila;
}

(async () => {
  let servidor = null;
  if (!(await puertoAbierto(8130))) {
    servidor = spawn(path.resolve(__dirname, '..', 'tools', 'servir.sh'), { stdio: 'ignore' });
    for (let i = 0; i < 50 && !(await puertoAbierto(8130)); i++) await new Promise(r => setTimeout(r, 100));
  }
  const opciones = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
  const b = await chromium.launch(opciones);
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(4000);
  let errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  let dialogo = 'accept';
  p.on('dialog', d => (dialogo === 'accept' ? d.accept() : d.dismiss()));

  try {
    seccion('Demo: lista');
    await p.goto(BASE + 'admin/index.html');
    await p.waitForSelector('h1:has-text("Productos")');
    check('sin errores de consola', errs.length === 0, errs.join(' | '));
    check('banner de modo demostración', (await p.locator('body').innerText()).includes('Modo demostración: los cambios quedan solo en este navegador'));
    const filas = await p.locator('tbody tr').count();
    check('lista todos los modelos, incluso ocultos', filas >= 5, String(filas));
    check('muestra Publicado y Oculto', /Publicado/.test(await p.locator('tbody').innerText()) && /Oculto/.test(await p.locator('tbody').innerText()));
    await p.getByLabel('Buscar').fill('esquinero');
    const filtradas = await p.locator('tbody tr').count();
    check('el buscador filtra', filtradas >= 1 && filtradas < filas, `${filtradas}/${filas}`);
    await p.getByLabel('Buscar').fill('');

    seccion('Demo: crear, no publicar sin foto, duplicar');
    await crearModeloYDuplicar(p, 'Sillon Prueba');

    seccion('Demo: números inválidos');
    await p.getByLabel('Precio, opción 1', { exact: true }).fill('-5');
    await p.getByRole('button', { name: 'Guardar' }).click();
    check('rechaza precio negativo con mensaje claro', /precio: no puede ser negativo/.test(await p.locator('[role=alert]').innerText()));
    await p.getByLabel('Precio, opción 1', { exact: true }).fill('1000.5');
    await p.getByRole('button', { name: 'Guardar' }).click();
    check('rechaza decimales con mensaje claro', /sin decimales/.test(await p.locator('[role=alert]').innerText()));
    await p.getByLabel('Precio, opción 1', { exact: true }).fill('600000');

    seccion('Demo: cambios sin guardar');
    dialogo = 'dismiss';
    await p.getByRole('link', { name: 'Productos', exact: true }).first().click();
    await p.waitForTimeout(300);
    check('si cancela, se queda en el editor', (await p.locator('h1').innerText()).includes('(copia)'));
    dialogo = 'accept';
    await p.getByRole('link', { name: 'Productos', exact: true }).first().click();
    await p.waitForSelector('h1:has-text("Productos")');
    check('si acepta, vuelve a la lista', true);

    seccion('Demo: combinaciones y chaise');
    await p.locator('tr', { hasText: 'Esquinero Roma' }).getByRole('link', { name: 'Editar' }).click();
    await p.waitForSelector('h1:has-text("Esquinero Roma")');
    check('esquinero muestra chaise', await p.getByLabel('Chaise (cm), opción 1').count() === 1);
    await p.getByLabel('Tipo').selectOption('sofa');
    check('sofá no muestra chaise', await p.getByLabel('Chaise (cm), opción 1').count() === 0);
    await p.getByLabel('Tipo').selectOption('esquinero');
    const casilla = p.locator('[data-combinacion]').first();
    check('hay grilla de combinaciones', await casilla.count() === 1);
    await casilla.uncheck();
    await p.getByRole('button', { name: 'Guardar' }).click();
    await p.waitForSelector('text=Guardado ✓');
    await p.reload();
    await p.waitForSelector('h1:has-text("Esquinero Roma")');
    check('la combinación desactivada persiste', !(await p.locator('[data-combinacion]').first().isChecked()));

    seccion('Demo: ocultar un publicado que quedó incompleto');
    await p.getByLabel('Activa, opción 1').uncheck();
    check('Ocultar disponible aunque falte una opción activa', await p.getByRole('button', { name: 'Ocultar de la tienda' }).isEnabled());
    await p.getByRole('button', { name: 'Ocultar de la tienda' }).click();
    await p.waitForSelector('text=El producto quedó oculto');
    check('queda oculto y guardado', true);
    await p.getByRole('link', { name: 'Productos', exact: true }).first().click();
    await p.waitForSelector('h1:has-text("Productos")');
    check('la lista lo muestra Oculto', (await p.locator('tr', { hasText: 'Esquinero Roma' }).innerText()).includes('Oculto'));

    if (process.env.CAPTURA_ADMIN) await p.screenshot({ path: process.env.CAPTURA_ADMIN, fullPage: true });
  } catch (e) {
    fail++; console.log('  ✗ excepción: ' + e.message);
  }

  /* ---------- Supabase de desarrollo (opcional) ---------- */
  seccion('Supabase');
  const { SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_EMAIL, ADMIN_CLAVE } = process.env;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !ADMIN_EMAIL || !ADMIN_CLAVE) {
    console.log('  omitido: sin Supabase de desarrollo');
  } else {
    try {
      const c2 = await b.newContext({ viewport: { width: 1280, height: 900 } });
      await c2.route('**/config.js', (r) => r.fulfill({
        contentType: 'text/javascript',
        body: `window.DEM_CONFIG=${JSON.stringify({ supabaseUrl: SUPABASE_URL, supabaseAnonKey: SUPABASE_ANON_KEY, entorno: 'desarrollo' })};`,
      }));
      const q = await c2.newPage();
      q.setDefaultTimeout(8000);
      q.on('dialog', d => d.accept());
      await q.goto(BASE + 'admin/index.html');
      await q.waitForSelector('#login-email');
      check('sin sesión solo se ve el login', (await q.locator('h1').innerText()).includes('Ingresar') && await q.locator('tbody').count() === 0);
      await q.locator('#login-email').fill(ADMIN_EMAIL);
      await q.locator('#login-clave').fill(ADMIN_CLAVE);
      await q.getByRole('button', { name: 'Ingresar' }).click();
      await q.waitForSelector('h1:has-text("Productos")');
      check('login correcto', true);
      const nombre = 'Prueba E2E ' + Date.now();
      await crearModeloYDuplicar(q, nombre);
      await c2.close();
    } catch (e) { fail++; console.log('  ✗ excepción Supabase: ' + e.message); }
  }

  await b.close();
  if (servidor) servidor.kill();
  console.log(`\n${ok} ok, ${fail} fallan`);
  process.exit(fail ? 1 : 0);
})();
