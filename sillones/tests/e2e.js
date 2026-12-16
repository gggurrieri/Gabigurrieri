/* Recorrido de la tienda DEM en un iPhone simulado (modo demo).
   Uso:  node sillones/tests/e2e.js   (sale con código 1 si algo falla)
   Levanta su propio servidor en :8130 si no hay uno.                      */
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const { chromium, devices } = require('playwright');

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

(async () => {
  let servidor = null;
  if (!(await puertoAbierto(8130))) {
    servidor = spawn(path.resolve(__dirname, '..', 'tools', 'servir.sh'), { stdio: 'ignore' });
    for (let i = 0; i < 50 && !(await puertoAbierto(8130)); i++) await new Promise(r => setTimeout(r, 100));
  }
  const opciones = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
  const b = await chromium.launch(opciones);
  const ctx = await b.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3,
    isMobile: true, hasTouch: true, userAgent: devices['iPhone 13'].userAgent,
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(4000);
  let errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text() + ' @ ' + ((m.location() || {}).url || '')); });

  try {
    /* ---------- Layout ---------- */
    seccion('Layout');
    const paginas = ['index.html', 'quienes-somos.html', 'preguntas.html',
      'legales/terminos.html', 'legales/privacidad.html', 'legales/garantia.html'];
    for (const pg of paginas) {
      errs = [];
      await p.goto(BASE + pg + '?demo=1');
      await p.waitForSelector('footer a', { timeout: 5000 }).catch(() => {});
      check(pg + ': sin errores', errs.length === 0, errs.join(' | '));
      const pie = await p.locator('footer').innerText().catch(() => '');
      check(pg + ': footer "Botón de arrepentimiento"', pie.includes('Botón de arrepentimiento'));
      check(pg + ': footer "Defensa de las y los consumidores"', pie.includes('Defensa de las y los consumidores'));
      const wa = await p.locator('a[href^="https://wa.me/"]').first().getAttribute('href').catch(() => null);
      check(pg + ': botón de WhatsApp', !!wa, String(wa));
      check(pg + ': header con carrito y contador 0',
        (await p.locator('header a[href$="carrito.html"] [data-carrito-contador]').innerText().catch(() => 'x')).trim() === '0');
      const scrollX = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      check(pg + ': sin scroll horizontal', !scrollX);
    }

    errs = [];
    await p.goto(BASE + 'index.html?demo=1');
    await p.waitForSelector('[data-destacado]', { timeout: 5000 }).catch(() => {});
    const dest = await p.locator('[data-destacado]').count();
    check('Inicio: hay destacados', dest >= 1, String(dest));
    const txt = await p.locator('[data-destacado]').first().innerText().catch(() => '');
    check('Inicio: destacado con precio $', /\$\s?\d/.test(txt), txt);
    check('Inicio: título de config', (await p.locator('h1').innerText()).includes('Sillones hechos a pedido, a la medida de tu casa'));
    check('Inicio: banda de confianza con cuotas', /cuotas sin interés/i.test(await p.locator('[data-confianza]').innerText().catch(() => '')));
    check('Inicio: no lista el producto no listado', (await p.locator('[data-destacado="prueba-no-listada"]').count()) === 0);
    const hrefDestacado = await p.locator('[data-destacado] a').first().getAttribute('href').catch(() => null);
    check('Inicio: la tarjeta lleva a producto.html?m=', /^producto\.html\?m=[a-z0-9-]+$/.test(hrefDestacado || ''), String(hrefDestacado));
    await p.locator('[data-destacado] a').first().click();
    await p.waitForSelector('[data-precio], [data-no-disponible]', { timeout: 5000 }).catch(() => {});
    check('Inicio: la tarjeta abre una ficha con precio', (await p.locator('[data-precio]').count()) === 1
      && (await p.locator('[data-no-disponible]').count()) === 0, p.url());

    /* ---------- Producto publicado y no listado (prueba real controlada) ---------- */
    seccion('Producto no listado');
    errs = [];
    await p.goto(BASE + 'productos.html?demo=1');
    await p.waitForSelector('[data-producto]', { timeout: 5000 }).catch(() => {});
    check('No listado: no aparece en el catálogo', (await p.locator('[data-producto="prueba-no-listada"]').count()) === 0);
    await p.goto(BASE + 'carrito.html?demo=1');
    await p.evaluate(() => localStorage.clear());
    await p.goto(BASE + 'producto.html?m=prueba-no-listada&demo=1');
    await p.waitForSelector('[data-precio], [data-no-disponible]', { timeout: 5000 }).catch(() => {});
    check('No listado: la ficha abre con el enlace directo', (await p.locator('[data-precio]').innerText().catch(() => '')).includes('$1.000'));
    await p.getByRole('button', { name: 'Agregar al carrito' }).click();
    await p.waitForSelector('[data-agregado]');
    await p.goto(BASE + 'carrito.html?demo=1');
    await p.waitForSelector('[data-item]');
    const filaNoListado = await p.locator('[data-item]').first().innerText();
    check('No listado: se puede comprar (queda en el carrito con precio)', filaNoListado.includes('Producto de prueba') && filaNoListado.includes('$1.000') && !filaNoListado.includes('Ya no está disponible'), filaNoListado);
    check('No listado: pagar habilitado', (await p.locator('[data-ir-pagar]').getAttribute('aria-disabled')) !== 'true');
    await p.evaluate(() => localStorage.clear());
    check('No listado: sin errores', errs.length === 0, errs.join(' | '));

    /* ---------- Cuotas en 0: no se promete ninguna ---------- */
    seccion('Cuotas en 0');
    errs = [];
    await p.evaluate(() => localStorage.setItem('dem-admin-v1', JSON.stringify({ config: { cuotas_sin_interes: 0 } })));
    await p.goto(BASE + 'index.html?demo=1');
    await p.waitForSelector('[data-confianza] li', { timeout: 5000 }).catch(() => {});
    const banda0 = await p.locator('[data-confianza]').innerText().catch(() => '');
    check('Cuotas 0: el inicio no promete cuotas', !/cuotas/i.test(banda0) && /Envío a domicilio/.test(banda0), banda0);
    await p.goto(BASE + 'productos.html?demo=1');
    await p.waitForSelector('[data-producto]', { timeout: 5000 }).catch(() => {});
    check('Cuotas 0: el catálogo no promete cuotas', !/cuotas/i.test(await p.locator('main').innerText()));
    await p.goto(BASE + 'producto.html?m=sofa-roma&demo=1');
    await p.waitForSelector('[data-bloque-precio]', { timeout: 5000 }).catch(() => {});
    check('Cuotas 0: la ficha no promete cuotas', !/cuotas/i.test(await p.locator('[data-bloque-precio]').innerText().catch(() => 'cuotas')));
    await p.evaluate(() => localStorage.clear());
    check('Cuotas 0: sin errores', errs.length === 0, errs.join(' | '));

    await p.goto(BASE + 'preguntas.html?demo=1');
    await p.waitForSelector('details summary', { timeout: 5000 }).catch(() => {});
    check('Preguntas: details/summary', (await p.locator('details summary').count()) >= 3);
    await p.goto(BASE + 'quienes-somos.html?demo=1');
    await p.waitForSelector('main p', { timeout: 5000 }).catch(() => {});
    check('Quiénes somos: contenido de config', (await p.locator('main').innerText()).includes('Fabricamos sillones'));
    await p.goto(BASE + 'legales/terminos.html?demo=1');
    check('Legales: marcador [COMPLETAR', (await p.locator('main').innerText()).includes('[COMPLETAR'));

    /* ---------- Catálogo ---------- */
    seccion('Catálogo');
    errs = [];
    await p.goto(BASE + 'productos.html?demo=1');
    await p.waitForSelector('[data-producto]', { timeout: 5000 }).catch(() => {});
    const total = await p.locator('[data-producto]').count();
    check('Catálogo: hay tarjetas', total >= 3, String(total));
    check('Catálogo: contador "N productos"', (await p.locator('[data-contador]').innerText()).trim() === total + ' productos');
    check('Catálogo: no muestra modelo oculto', (await p.locator('[data-producto="modelo-oculto"]').count()) === 0);
    const esq = await p.locator('[data-producto="esquinero-roma"]').innerText().catch(() => '');
    check('Catálogo: esquinero 22% OFF', esq.includes('22% OFF'), esq);
    check('Catálogo: esquinero $1.050.000', esq.includes('$1.050.000'), esq);
    check('Catálogo: cuotas', /Hasta 6 cuotas sin interés/.test(esq), esq);
    check('Catálogo: transferencia', /\$945\.000 por transferencia/.test(esq), esq);
    check('Catálogo: link a producto.html?m=', (await p.locator('[data-producto="esquinero-roma"] a').first().getAttribute('href')) === 'producto.html?m=esquinero-roma');
    await p.getByRole('button', { name: 'Filtrar' }).click();
    await p.locator('[name="tipo"]').selectOption('esquinero');
    await p.waitForFunction(() => document.querySelectorAll('[data-producto]').length === 1);
    check('Catálogo: filtro tipo cambia contador', (await p.locator('[data-contador]').innerText()).trim() === '1 productos' || (await p.locator('[data-contador]').innerText()).trim() === '1 producto');
    check('Catálogo: URL tiene tipo=esquinero', p.url().includes('tipo=esquinero'), p.url());
    await p.locator('[name="orden"]').selectOption('precio_desc');
    check('Catálogo: URL tiene orden=precio_desc', p.url().includes('orden=precio_desc'), p.url());
    await p.goto(BASE + 'productos.html?demo=1&tipo=sofa&orden=precio_asc');
    await p.waitForSelector('[data-producto]');
    const slugs = await p.locator('[data-producto]').evaluateAll(e => e.map(x => x.dataset.producto));
    check('Catálogo: URL compartida aplica filtros', slugs.length >= 1 && !slugs.includes('esquinero-roma'), slugs.join());
    check('Catálogo: orden precio_asc desde URL', (await p.locator('[name="orden"]').inputValue()) === 'precio_asc');
    await p.goto(BASE + 'productos.html?demo=1&precioMin=99999999');
    await p.waitForSelector('[data-vacio]');
    check('Catálogo: sin resultados', (await p.locator('[data-vacio]').innerText()).includes('No hay sillones con esos filtros'));
    await p.locator('[data-vacio]').getByRole('button', { name: 'Limpiar filtros' }).click();
    await p.waitForSelector('[data-producto]');
    check('Catálogo: limpiar filtros', !p.url().includes('precioMin') && (await p.locator('[data-producto]').count()) === total, p.url());
    check('Catálogo: sin errores', errs.length === 0, errs.join(' | '));
    check('Catálogo: sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));

    /* ---------- Ficha ---------- */
    seccion('Ficha');
    errs = [];
    await p.goto(BASE + 'producto.html?m=sofa-roma&demo=1');
    await p.waitForSelector('[data-precio]');
    check('Ficha: precio inicial = desde $720.000', (await p.locator('[data-precio]').innerText()).includes('$720.000'));
    check('Ficha: título', (await p.locator('h1').innerText()).includes('Sofá Roma'));
    check('Ficha: sin selector de orientación', (await p.locator('[name="ori"]').count()) === 0);
    await p.getByLabel('3 cuerpos').check({ force: true });
    await p.getByLabel('Símil cuero negro', { exact: false }).check({ force: true });
    check('Ficha: 3 cuerpos + cuero = $975.000', (await p.locator('[data-precio]').innerText()).includes('$975.000'), await p.locator('[data-precio]').innerText());
    check('Ficha: URL o=o3&t=cuero', /o=o3/.test(p.url()) && /t=cuero/.test(p.url()) && p.url().includes('demo=1') && p.url().includes('m=sofa-roma'), p.url());
    check('Ficha: cuotas', /Hasta 6 cuotas sin interés/.test(await p.locator('[data-bloque-precio]').innerText()));
    check('Ficha: transferencia', /\$877\.500 por transferencia/.test(await p.locator('[data-bloque-precio]').innerText()));
    check('Ficha: foto de la tela cuero primero', ((await p.locator('[data-foto-principal]').getAttribute('src')) || '').includes('sofa-roma-cuero'));
    check('Ficha: dibujo de medidas', (await p.locator('[data-dibujo] svg').count()) === 1);
    check('Ficha: radios con objetivo táctil >= 44px', await p.locator('.opcion-radio').evaluateAll(e => e.every(x => x.getBoundingClientRect().height >= 44)));
    // URL compartida
    await p.goto(BASE + 'producto.html?m=sofa-roma&o=o3&t=cuero&demo=1');
    await p.waitForSelector('[data-precio]');
    check('Ficha: URL compartida restaura combinación', (await p.locator('[data-precio]').innerText()).includes('$975.000'));
    await p.goto(BASE + 'producto.html?m=sofa-roma&o=xx&t=yy&demo=1');
    await p.waitForSelector('[data-precio]');
    check('Ficha: URL inválida vuelve al default', (await p.locator('[data-precio]').innerText()).includes('$720.000'));
    // ¿Entra?
    await p.goto(BASE + 'producto.html?m=sofa-roma&o=o3&t=pana&demo=1');
    await p.waitForSelector('[data-precio]');
    await p.locator('[name="espacio-ancho"]').fill('204');
    await p.locator('[name="espacio-profundidad"]').fill('95');
    await p.getByRole('button', { name: '¿Entra?' }).click();
    const ent = await p.locator('[data-entra]').innerText();
    check('Ficha: No entra', ent.includes('No entra: falta espacio de ancho'), ent);
    check('Ficha: Probá con 2 cuerpos', ent.includes('Probá con 2 cuerpos'), ent);
    await p.locator('[name="espacio-ancho"]').fill('300');
    await p.getByRole('button', { name: '¿Entra?' }).click();
    check('Ficha: Entra ✓', (await p.locator('[data-entra]').innerText()).includes('Entra ✓'));
    // Envío
    await p.locator('[name="cp"]').fill('C1425ABC');
    await p.getByRole('button', { name: 'Calcular envío' }).click();
    const env = await p.locator('[data-envio]').innerText();
    check('Ficha: CPA C1425ABC → $25.000', env.includes('$25.000') && /3 días hábiles/.test(env) && /30 días/.test(env), env);
    await p.locator('[name="cp"]').fill('5000');
    await p.getByRole('button', { name: 'Calcular envío' }).click();
    check('Ficha: CP 5000 fuera de zona', (await p.locator('[data-envio]').innerText()).includes('No llegamos a ese código postal con envío propio'));
    const waf = await p.locator('[data-envio] a[href^="https://wa.me/"]').getAttribute('href').catch(() => null);
    check('Ficha: fuera de zona con WhatsApp', !!waf, String(waf));
    check('Ficha: fuera de zona ofrece retiro', /retiro/i.test(await p.locator('[data-envio]').innerText()));
    await p.locator('[name="cp"]').fill('12');
    await p.getByRole('button', { name: 'Calcular envío' }).click();
    check('Ficha: CP inválido', (await p.locator('[data-envio]').innerText()).includes('Revisá el código postal'));
    // WhatsApp de consulta
    const wl = decodeURIComponent((await p.locator('[data-whatsapp-ficha]').getAttribute('href')) || '');
    check('Ficha: WhatsApp texto', wl.includes('Hola! Me interesa Sofá Roma – 3 cuerpos – Pana gris (') && wl.includes('producto.html'), wl);
    // Esquinero
    await p.goto(BASE + 'producto.html?m=esquinero-roma&demo=1');
    await p.waitForSelector('[data-precio]');
    check('Ficha: esquinero 22% OFF', (await p.locator('[data-bloque-precio]').innerText()).includes('22% OFF'));
    await p.getByRole('button', { name: 'Agregar al carrito' }).click();
    check('Ficha: Elegí la orientación', (await p.locator('[data-aviso]').innerText()).includes('Elegí la orientación'));
    await p.getByLabel('Izquierda').check({ force: true });
    check('Ficha: URL con ori=izquierda', p.url().includes('ori=izquierda'), p.url());
    check('Ficha: aviso se borra', (await p.locator('[data-aviso]').innerText()).trim() === '');
    check('Ficha: dibujo con chaise izquierda', (await p.locator('[data-dibujo] svg').getAttribute('data-chaise')) === 'izquierda');
    // A medida
    seccion('A medida');
    await p.goto(BASE + 'producto.html?m=sofa-roma&t=pana&demo=1');
    await p.waitForSelector('[data-precio]');
    check('A medida: panel oculto al inicio', !(await p.locator('#a-medida').isVisible()));
    await p.locator('.ficha__info [name="cp"]').fill('1425');
    await p.locator('a[href="#a-medida"]').first().click();
    await p.waitForSelector('#a-medida form', { state: 'visible' });
    check('A medida: se abre con el link', await p.locator('#a-medida').isVisible());
    check('A medida: tela precargada', (await p.locator('#a-medida [name="tela"]').inputValue()).includes('Pana'));
    check('A medida: cp precargado', (await p.locator('#a-medida [name="cp-consulta"]').inputValue()) === '1425');
    await p.getByRole('button', { name: 'Enviar consulta' }).click();
    for (const campo of ['nombre', 'telefono', 'ancho', 'profundidad']) {
      check(`A medida: error en ${campo}`, (await p.locator(`#a-medida [data-error="${campo}"]`).innerText()).trim().length > 0);
    }
    check('A medida: nada guardado con errores', (await p.evaluate(() => localStorage.getItem('dem-consultas'))) === null);
    await p.locator('#a-medida [name="ancho"]').fill('230');
    await p.locator('#a-medida [name="profundidad"]').fill('100');
    await p.locator('#a-medida [name="nombre"]').fill('Ana Pérez');
    await p.locator('#a-medida [name="telefono"]').fill('11 5555 1234');
    await p.getByRole('button', { name: 'Enviar consulta' }).click();
    await p.waitForSelector('#a-medida [data-consulta-ok]');
    check('A medida: confirmación', (await p.locator('#a-medida [data-consulta-ok]').innerText()).includes('¡Listo! Te respondemos en 24/48 h hábiles'));
    const guardadas = JSON.parse(await p.evaluate(() => localStorage.getItem('dem-consultas')));
    check('A medida: 1 consulta guardada', guardadas.length === 1 && guardadas[0].medidas.ancho === 230 && typeof guardadas[0].medidas.ancho === 'number', JSON.stringify(guardadas));
    const waM = decodeURIComponent((await p.locator('#a-medida a[href^="https://wa.me/"]').getAttribute('href')) || '');
    check('A medida: Seguir por WhatsApp con medidas', waM.includes('230') && waM.includes('100'), waM);
    check('A medida: botón Seguir por WhatsApp', /seguir por whatsapp/i.test(await p.locator('#a-medida').innerText()));
    await p.goto(BASE + 'producto.html?m=sofa-roma&demo=1#a-medida');
    await p.waitForSelector('#a-medida form', { state: 'visible' });
    check('A medida: se abre con #a-medida en la URL', true);
    await p.goto(BASE + 'producto.html?m=sillon-nube&demo=1');
    await p.waitForSelector('[data-precio]');
    check('A medida: sin link si el modelo no es a medida', (await p.locator('a[href="#a-medida"]').count()) === 0);

    // No existe
    await p.goto(BASE + 'producto.html?m=no-existe&demo=1');
    await p.waitForSelector('[data-no-disponible]');
    check('Ficha: modelo inexistente', (await p.locator('main').innerText()).includes('Este sillón ya no está disponible'));
    check('Ficha: link al catálogo', (await p.locator('main a[href^="productos.html"]').count()) >= 1);
    check('Ficha: sin errores', errs.length === 0, errs.join(' | '));
    await p.goto(BASE + 'producto.html?m=sofa-roma&demo=1');
    await p.waitForSelector('[data-precio]');
    check('Ficha: sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    // Compra demo
    seccion('Compra demo');
    errs = [];
    await p.goto(BASE + 'carrito.html?demo=1');
    await p.evaluate(() => localStorage.clear());
    await p.goto(BASE + 'producto.html?m=sofa-roma&o=o3&t=pana&demo=1');
    await p.waitForSelector('[data-precio]');
    await p.getByRole('button', { name: 'Agregar al carrito' }).click();
    await p.waitForSelector('[data-agregado]');
    check('Compra: confirmación con Ver carrito', (await p.locator('[data-agregado]').innerText()).includes('Ver carrito'));
    check('Compra: contador del header en 1', (await p.locator('[data-carrito-contador]').first().innerText()).trim() === '1');
    // carrito
    await p.goto(BASE + 'carrito.html?demo=1');
    await p.waitForSelector('[data-item]');
    const fila = await p.locator('[data-item]').first().innerText();
    check('Carrito: ítem con combinación y precio', fila.includes('Sofá Roma') && fila.includes('3 cuerpos') && fila.includes('Pana gris') && fila.includes('$895.000'), fila);
    check('Carrito: contador 1 tras recargar', (await p.locator('[data-carrito-contador]').first().innerText()).trim() === '1');
    await p.getByRole('button', { name: 'Más' }).click();
    await p.waitForFunction(() => document.querySelector('[data-carrito-contador]').textContent.trim() === '2');
    check('Carrito: stepper suma y actualiza contador', (await p.locator('[data-subtotal]').innerText()).includes('$1.790.000'));
    await p.getByRole('button', { name: 'Menos' }).click();
    await p.waitForFunction(() => document.querySelector('[data-carrito-contador]').textContent.trim() === '1');
    // ítem de un producto despublicado en un carrito viejo
    await p.evaluate(() => {
      const l = JSON.parse(localStorage.getItem('dem-carrito-v1'));
      l.push({ modeloSlug: 'modelo-oculto', opcionId: 'o1', telaId: 't1', orientacion: null, cantidad: 1 });
      localStorage.setItem('dem-carrito-v1', JSON.stringify(l));
    });
    await p.goto(BASE + 'carrito.html?demo=1');
    await p.waitForSelector('[data-item]');
    check('Carrito: no disponible marcado', (await p.locator('[data-item]').nth(1).innerText()).includes('Ya no está disponible'));
    check('Carrito: subtotal sin el no disponible', (await p.locator('[data-subtotal]').innerText()).includes('$895.000'));
    check('Carrito: pagar bloqueado con no disponible', (await p.locator('[data-ir-pagar]').getAttribute('aria-disabled')) === 'true');
    await p.locator('[data-item]').nth(1).getByRole('button', { name: 'Quitar' }).click();
    await p.waitForFunction(() => document.querySelectorAll('[data-item]').length === 1);
    check('Carrito: quitar deja 1 ítem', true);
    check('Carrito: pagar habilitado', (await p.locator('[data-ir-pagar]').getAttribute('aria-disabled')) !== 'true');
    await p.locator('[data-ir-pagar]').click();
    await p.waitForSelector('form[data-checkout]');
    check('Checkout: URL', p.url().includes('checkout.html'), p.url());
    // validación
    await p.getByRole('button', { name: 'Pagar' }).click();
    check('Checkout: errores de contacto', (await p.locator('[data-error="nombre"]').innerText()).trim().length > 0 && (await p.locator('[data-error="email"]').innerText()).trim().length > 0);
    // transferencia + domicilio
    await p.locator('[name="medio"][value="transferencia"]').check({ force: true });
    await p.locator('[name="cp"]').fill('C1425ABC');
    await p.waitForFunction(() => document.querySelector('[data-resumen]').innerText.includes('$25.000'));
    const res = await p.locator('[data-resumen]').innerText();
    check('Checkout: subtotal', res.includes('$895.000'), res);
    check('Checkout: descuento 10% solo sobre subtotal', res.includes('-$89.500'), res);
    check('Checkout: total con descuento y envío', (await p.locator('[data-total]').innerText()).includes('$830.500'), await p.locator('[data-total]').innerText());
    await p.locator('[name="medio"][value="tarjeta"]').check({ force: true });
    check('Checkout: tarjeta muestra cuotas', (await p.locator('[data-checkout]').innerText()).includes('Hasta 6 cuotas sin interés'));
    check('Checkout: tarjeta total sin descuento', (await p.locator('[data-total]').innerText()).includes('$920.000'));
    await p.locator('[name="cp"]').fill('5000');
    await p.waitForFunction(() => document.querySelector('[data-envio-estado]').innerText.includes('No llegamos'));
    check('Checkout: fuera de zona deshabilita pagar', await p.getByRole('button', { name: 'Pagar' }).isDisabled());
    check('Checkout: fuera de zona ofrece retiro', /retiro/i.test(await p.locator('[data-envio-estado]').innerText()));
    await p.locator('[name="entrega"][value="retiro"]').check({ force: true });
    check('Checkout: retiro envío $0 y dirección', (await p.locator('[data-resumen]').innerText()).includes('$0') && (await p.locator('[data-retiro-info]').innerText()).includes('[COMPLETAR: dirección de retiro]'));
    check('Checkout: retiro habilita pagar', await p.getByRole('button', { name: 'Pagar' }).isEnabled());
    await p.locator('[name="nombre"]').fill('Ana Pérez');
    await p.locator('[name="email"]').fill('ana@example.com');
    await p.locator('[name="telefono"]').fill('11 5555 6666');
    await p.locator('[name="documento"]').fill('30123456');
    await p.locator('[name="facturaA"]').check({ force: true });
    await p.getByRole('button', { name: 'Pagar' }).click();
    check('Checkout: factura A exige CUIT', (await p.locator('[data-error="cuit"]').innerText()).trim().length > 0 && (await p.locator('[data-error="condicionIva"]').innerText()).trim().length > 0);
    check('Checkout: sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    await p.screenshot({ path: process.env.CAPTURA_CHECKOUT || '/tmp/checkout-390.png', fullPage: true });
    await p.locator('[name="cuit"]').fill('20-12345678-6');
    await p.locator('[name="condicionIva"]').selectOption({ index: 1 });
    await p.getByRole('button', { name: 'Pagar' }).click();
    await p.waitForURL(/gracias\.html\?demo=1/);
    check('Gracias: modo demostración', (await p.locator('main').innerText()).includes('Modo demostración: no se cobró nada'));
    check('Gracias: carrito vacío', (await p.evaluate(() => JSON.parse(localStorage.getItem('dem-carrito-v1') || '[]').length)) === 0);
    check('Gracias: contador en 0', (await p.locator('[data-carrito-contador]').first().innerText()).trim() === '0');
    await p.goto(BASE + 'carrito.html?demo=1');
    check('Carrito vacío: mensaje', (await p.locator('main').innerText()).includes('Tu carrito está vacío'));
    check('Compra: sin errores de consola', errs.length === 0, errs.join(' | '));

    /* ---------- Arrepentimiento ---------- */
    seccion('Arrepentimiento');
    errs = [];
    await p.goto(BASE + 'arrepentimiento.html?demo=1');
    await p.waitForSelector('form [name="numero"]');
    await p.getByRole('button', { name: 'Arrepentirme de la compra' }).click();
    check('Arrepentimiento: valida campos vacíos', (await p.locator('[data-error="numero"]').innerText()).trim().length > 0 && (await p.locator('[data-error="email"]').innerText()).trim().length > 0);
    await p.locator('[name="numero"]').fill('1001');
    await p.locator('[name="email"]').fill('ana@example.com');
    await p.locator('[name="motivo"]').fill('No me convence el color');
    await p.getByRole('button', { name: 'Arrepentirme de la compra' }).click();
    await p.waitForSelector('[data-codigo]');
    const codigoArr = (await p.locator('[data-codigo]').innerText()).trim();
    check('Arrepentimiento: muestra código ARR-', /^ARR-[A-Z0-9]{6}$/.test(codigoArr), codigoArr);
    check('Arrepentimiento: explica los próximos pasos', (await p.locator('main').innerText()).includes('Te contactaremos para coordinar la devolución'));
    const guardado = await p.evaluate(() => JSON.parse(localStorage.getItem('dem-arrepentimientos') || '[]'));
    check('Arrepentimiento: queda en localStorage', guardado.length === 1 && guardado[0].codigo === codigoArr && guardado[0].numero === 1001);
    check('Arrepentimiento: sin scroll horizontal', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    check('Arrepentimiento: sin errores de consola', errs.length === 0, errs.join(' | '));

  } catch (e) {
    check('el recorrido no se cae', false, e.message);
  }

  await b.close();
  if (servidor) servidor.kill();
  console.log(`\n${ok} ok, ${fail} fallan`);
  process.exit(fail ? 1 : 0);
})();
