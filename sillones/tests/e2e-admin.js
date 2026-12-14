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
  let ultimoDialogo = '';
  p.on('dialog', d => { ultimoDialogo = d.message(); return dialogo === 'accept' ? d.accept() : d.dismiss(); });
  const filasEsperadas = (n) => p.waitForFunction((k) => document.querySelectorAll('tbody tr[data-pedido]').length === k, n);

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

    seccion('Demo: fotos');
    // Dos JPG de 4000×3000 generados en la propia página (uno naranja, otro azul).
    const jpgs = await p.evaluate(async () => {
      const hacer = (color) => {
        const c = document.createElement('canvas'); c.width = 4000; c.height = 3000;
        const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 4000, 3000);
        g.fillStyle = '#fff'; g.fillRect(200, 200, 1200, 800);
        return c.toDataURL('image/jpeg', 0.8).split(',')[1];
      };
      return [hacer('#d2691e'), hacer('#1e69d2')];
    });
    await p.locator('tr', { hasText: 'Sillon Prueba (copia)' }).getByRole('link', { name: 'Editar' }).click();
    await p.waitForSelector('h1:has-text("Sillon Prueba (copia)")');
    check('Publicar sigue deshabilitado sin fotos', await p.getByRole('button', { name: 'Publicar' }).isDisabled());
    await p.getByRole('link', { name: 'Cargar y ordenar fotos' }).click();
    await p.waitForSelector('h1:has-text("Fotos")');
    check('sin fotos al empezar', await p.locator('[data-foto]').count() === 0);
    // Un archivo que no es imagen no frena a las demás.
    await p.locator('input[type=file]').setInputFiles([
      { name: 'foto-1.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpgs[0], 'base64') },
      { name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') },
      { name: 'foto-2.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpgs[1], 'base64') },
    ]);
    await p.waitForSelector('[data-foto]:nth-of-type(2)');
    check('quedan 2 fotos listadas', await p.locator('[data-foto]').count() === 2);
    check('el archivo que no es imagen da un error claro', /nota\.txt.*no es una imagen/s.test(await p.locator('[role=alert]').innerText()));
    const guardadas = await p.evaluate(() => {
      const m = JSON.parse(localStorage.getItem('dem-admin-v1')).modelos.find((x) => x.slug === 'sillon-prueba-copia');
      return m.fotos.map((f) => ({ path: f.path, esPortada: f.esPortada, orden: f.orden }));
    });
    check('hay 2 filas de fotos guardadas', guardadas.length === 2);
    check('la guardada es webp', guardadas.every((f) => f.path.startsWith('data:image/webp')));
    const medidas = await p.evaluate(async (paths) => Promise.all(paths.map((src) => new Promise((res) => {
      const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.src = src;
    }))), guardadas.map((f) => f.path));
    check('mide como máximo 2000 px de lado, con la misma proporción', medidas.every(([w, hh]) => Math.max(w, hh) <= 2000 && Math.abs(w / hh - 4 / 3) < 0.01), JSON.stringify(medidas));
    check('la primera es portada y la segunda no', guardadas[0].esPortada && !guardadas[1].esPortada);
    await p.getByRole('button', { name: 'Marcar la foto 2 como portada' }).click();
    await p.waitForSelector('[data-foto]:nth-of-type(2)[data-portada="true"]');
    check('solo la segunda es portada', await p.locator('[data-portada="true"]').count() === 1);
    // Orden con flechas
    await p.getByRole('button', { name: 'Subir la foto 2' }).click();
    await p.waitForSelector('[data-foto]:nth-of-type(1)[data-portada="true"]');
    check('subir con la flecha cambia el orden (la portada pasa a ser la primera)', true);
    check('la primera no se puede subir', await p.getByRole('button', { name: 'Subir la foto 1' }).isDisabled());
    // Borrar: pide confirmación
    dialogo = 'dismiss';
    await p.getByRole('button', { name: 'Borrar la foto 2' }).click();
    await p.waitForTimeout(200);
    check('si cancela, no se borra', await p.locator('[data-foto]').count() === 2);
    dialogo = 'accept';
    // Publicar con foto y mirar el catálogo público
    await p.getByRole('link', { name: 'Volver al producto' }).click();
    await p.waitForSelector('h2:has-text("Opciones de cuerpos")');
    check('el editor cuenta las fotos', /2 foto/.test(await p.locator('body').innerText()));
    await p.getByRole('button', { name: 'Publicar' }).click();
    await p.waitForSelector('text=Ya se ve en la tienda');
    const portadaGuardada = await p.evaluate(() => {
      const m = JSON.parse(localStorage.getItem('dem-admin-v1')).modelos.find((x) => x.slug === 'sillon-prueba-copia');
      return m.fotos.find((f) => f.esPortada).path;
    });
    check('la portada es la foto azul (la 2.ª subida)', portadaGuardada === guardadas[1].path);
    const pub = await ctx.newPage();
    await pub.goto(BASE + 'productos.html?demo=1');
    await pub.waitForSelector('[data-producto="sillon-prueba-copia"] img');
    const srcPub = await pub.locator('[data-producto="sillon-prueba-copia"] img').getAttribute('src');
    check('el catálogo público muestra esa portada', srcPub === guardadas[1].path);
    await pub.close();

    seccion('Demo: pedidos');
    const nav = await p.locator('nav[aria-label="Secciones"]').innerText();
    check('el menú tiene Pedidos, Consultas, Envíos y Contenido', ['Pedidos', 'Consultas', 'Envíos', 'Contenido'].every((t) => nav.includes(t)), nav);
    await p.getByRole('link', { name: 'Pedidos', exact: true }).first().click();
    await p.waitForSelector('h1:has-text("Pedidos")');
    const numeros = await p.locator('tbody tr[data-pedido]').evaluateAll((trs) => trs.map((t) => t.dataset.pedido));
    check('la lista trae los pedidos de ejemplo', numeros.length === 5, numeros.join(','));
    check('el pedido con alerta aparece arriba', numeros[0] === '1003', numeros.join(','));
    const alerta = await p.locator('tr[data-pedido="1003"]').innerText();
    check('la alerta se explica en lenguaje simple', /Revisar/.test(alerta) && /no coincide con el total/.test(alerta) && !/monto_distinto/.test(alerta), alerta);
    check('no hay botón "Ver más" con una sola página', await p.locator('#ver-mas').isHidden());
    await p.getByLabel('Estado', { exact: true }).selectOption('arrepentido');
    await filasEsperadas(1);
    check('el filtro por estado funciona', await p.locator('tbody tr[data-pedido]').count() === 1);
    await p.getByLabel('Estado', { exact: true }).selectOption('todos');
    await filasEsperadas(5);
    await p.getByLabel('Buscar', { exact: true }).fill('romero');
    await filasEsperadas(1);
    check('la búsqueda encuentra por nombre', (await p.locator('tbody').innerText()).includes('1005'));
    await p.getByLabel('Buscar', { exact: true }).fill('juan.perez@');
    await filasEsperadas(1);
    check('la búsqueda encuentra por email', (await p.locator('tbody').innerText()).includes('1002'));
    await p.getByLabel('Buscar', { exact: true }).fill('1004');
    await filasEsperadas(1);
    check('la búsqueda encuentra por número', (await p.locator('tbody').innerText()).includes('1004'));
    await p.getByLabel('Buscar', { exact: true }).fill('zzzz');
    await p.waitForSelector('[data-vacio]');
    check('sin resultados dice que no encontró', /No encontramos pedidos/.test(await p.locator('[data-vacio]').innerText()));
    await p.getByLabel('Buscar', { exact: true }).fill('');
    await filasEsperadas(5);
    await p.locator('tr[data-pedido="1004"]').getByRole('link', { name: '#1004' }).click();
    await p.waitForSelector('h1:has-text("Pedido #1004")');
    const arr = await p.locator('[data-arrepentimiento]').innerText();
    check('el arrepentido muestra el código y el recordatorio', arr.includes('ARR-K7M2QX') && arr.includes('Devolver el dinero desde el panel de Nave o por transferencia'), arr);
    check('un arrepentido no tiene botones de estado', await p.getByRole('button', { name: /Pasar a|Cancelar pedido/ }).count() === 0);

    seccion('Demo: atender y revertir un arrepentimiento');
    await p.getByRole('button', { name: 'Marcar como atendido' }).click();
    await p.waitForSelector('[data-arrepentimiento-atendido]');
    check('marcar atendido pide confirmar y deja cuándo y quién', ultimoDialogo.includes('ARR-K7M2QX')
      && /Atendido el .* por demostración/.test(await p.locator('[data-arrepentimiento-atendido]').innerText()));
    check('ya atendido no muestra el botón', await p.getByRole('button', { name: 'Marcar como atendido' }).count() === 0);
    const botonRevertir = p.getByRole('button', { name: 'Revertir el arrepentimiento (vuelve a "Pagado")' });
    check('ofrece revertir al estado anterior', await botonRevertir.count() === 1);
    dialogo = 'dismiss';
    await botonRevertir.click();
    await p.waitForTimeout(200);
    check('revertir pide confirmar; si dice que no, sigue arrepentido', ultimoDialogo.includes('vuelve a "Pagado"') && ultimoDialogo.includes('ARR-K7M2QX')
      && (await p.locator('[data-estado]').getAttribute('data-estado')) === 'arrepentido', ultimoDialogo);
    dialogo = 'accept';
    await botonRevertir.click();
    await p.waitForSelector('text=Revertiste el arrepentimiento');
    check('al revertir vuelve a Pagado', (await p.locator('[data-estado]').getAttribute('data-estado')) === 'pagado');
    check('queda anotado que se revirtió, con el código', /Arrepentimiento revertido el .* por demostración/.test(await p.locator('[data-arrepentimiento-revertido]').innerText())
      && (await p.locator('[data-arrepentimiento]').innerText()).includes('ARR-K7M2QX'));
    check('ya no hay botón de revertir y vuelve a tener pasos', await p.getByRole('button', { name: /Revertir el arrepentimiento/ }).count() === 0
      && await p.getByRole('button', { name: 'Pasar a En fabricación' }).count() === 1);
    const g1004 = await p.evaluate(() => JSON.parse(localStorage.getItem('dem-admin-v1')).pedidos.find((x) => x.numero === 1004));
    check('se guarda en los datos', g1004.estado === 'pagado' && g1004.arrepentimientoRevertidoPor === 'demostración' && g1004.arrepentimiento.atendido === true);

    seccion('Demo: cambiar el estado de un pedido');
    await p.goto(BASE + 'admin/index.html#pedidos');
    await p.locator('tr[data-pedido="1001"]').getByRole('link', { name: '#1001' }).click();
    await p.waitForSelector('h1:has-text("Pedido #1001")');
    check('un pendiente solo puede pasar a Pagado (o cancelarse)', await p.getByRole('button', { name: /Pasar a/ }).count() === 1 && await p.getByRole('button', { name: 'Pasar a Pagado' }).count() === 1);
    await p.getByRole('button', { name: 'Pasar a Pagado' }).click();
    await p.waitForSelector('text=El pedido pasó a "Pagado"');
    check('pasar a pagado pide confirmar con el total y avisa lo de la tarjeta', ultimoDialogo.includes('$920.000') && ultimoDialogo.includes('Los pagos con tarjeta se confirman solos cuando Nave avisa; marcalo a mano solo si verificaste el cobro.'), ultimoDialogo);
    check('el detalle dice que el pago se marcó a mano', /Pago marcado a mano/.test(await p.locator('[data-pago-manual]').innerText()));
    check('ahora el siguiente paso es En fabricación', await p.getByRole('button', { name: 'Pasar a En fabricación' }).count() === 1);
    dialogo = 'dismiss';
    await p.getByRole('button', { name: 'Cancelar pedido' }).click();
    await p.waitForTimeout(200);
    check('cancelar pide confirmación; si dice que no, queda igual', (await p.locator('[data-estado]').getAttribute('data-estado')) === 'pagado');
    dialogo = 'accept';
    await p.goto(BASE + 'admin/index.html#pedidos');
    await p.locator('tr[data-pedido="1005"]').getByRole('link', { name: '#1005' }).click();
    await p.waitForSelector('h1:has-text("Pedido #1005")');
    check('un enviado todavía no tiene fecha de entrega', await p.locator('[data-entregado]').count() === 0);
    await p.getByRole('button', { name: 'Pasar a Entregado' }).click();
    await p.waitForSelector('[data-entregado]');
    const g = await p.evaluate(() => JSON.parse(localStorage.getItem('dem-admin-v1')).pedidos.find((x) => x.numero === 1005));
    check('al pasar a entregado se guarda entregado_en', g.estado === 'entregado' && /^\d{4}-\d\d-\d\dT/.test(g.entregadoEn ?? ''), JSON.stringify(g.entregadoEn));
    check('un entregado ya no se puede mover', await p.getByRole('button', { name: /Pasar a|Cancelar pedido/ }).count() === 0);
    await p.goto(BASE + 'admin/index.html#pedido/demo-p-1003');
    await p.waitForSelector('[data-alerta]');
    dialogo = 'dismiss';
    await p.getByRole('button', { name: 'Ya lo revisé' }).click();
    await p.waitForTimeout(200);
    check('revisar pide confirmar y muestra el texto de la alerta', ultimoDialogo.includes('no coincide con el total del pedido') && await p.locator('[data-alerta]').count() === 1, ultimoDialogo);
    dialogo = 'accept';
    await p.getByRole('button', { name: 'Ya lo revisé' }).click();
    await p.waitForSelector('text=Marcaste el aviso como revisado');
    check('la alerta revisada ya no es roja', await p.locator('[data-alerta]').count() === 0);
    const rev = await p.locator('[data-alerta-revisada]').innerText();
    check('queda el aviso "Alerta revisada el…" con el texto original', /Alerta revisada el/.test(rev) && /no coincide con el total/.test(rev), rev);
    const guardadoRev = await p.evaluate(() => JSON.parse(localStorage.getItem('dem-admin-v1')).pedidos.find((x) => x.numero === 1003));
    check('la alerta no se borra de los datos: queda con fecha y quién', guardadoRev.alerta === 'monto_distinto' && !!guardadoRev.alertaRevisadaEn && !!guardadoRev.alertaRevisadaPor);
    await p.goto(BASE + 'admin/index.html#pedidos');
    await p.waitForSelector('tbody tr[data-pedido]');
    check('después de revisarla, el pedido ya no sube arriba', (await p.locator('tbody tr[data-pedido]').first().getAttribute('data-pedido')) !== '1003');
    await p.goto(BASE + 'admin/index.html#pedido/no-existe');
    await p.waitForSelector('text=No encontramos ese pedido');
    check('un pedido inexistente da un mensaje claro', true);

    seccion('Demo: "Ver más" no saltea una página si la carga falla');
    const estadoGuardado = await p.evaluate(() => localStorage.getItem('dem-admin-v1'));
    await p.evaluate(() => {
      const e = JSON.parse(localStorage.getItem('dem-admin-v1'));
      const base = e.pedidos[0];
      for (let i = 0; i < 60; i++) {
        e.pedidos.push({ ...base, id: `extra-${i}`, numero: 2000 + i, alerta: null, arrepentimiento: null,
          creadoEn: new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString() });
      }
      localStorage.setItem('dem-admin-v1', JSON.stringify(e));
    });
    await p.goto(BASE + 'admin/index.html#pedidos');
    await p.waitForSelector('#ver-mas:not([hidden])');
    // La próxima lectura de los datos sale rota (un pedido null): la carga de la página 2 falla una vez.
    await p.evaluate(() => {
      const original = Storage.prototype.getItem;
      Storage.prototype.getItem = function (k) {
        Storage.prototype.getItem = original;
        const e = JSON.parse(original.call(this, k));
        e.pedidos.push(null);
        return JSON.stringify(e);
      };
    });
    await p.locator('#ver-mas').click();
    await p.waitForSelector('.mensajes [role=alert], .mensajes .aviso--error', { timeout: 3000 }).catch(() => {});
    const antesReintento = await p.locator('tbody tr[data-pedido]').count();
    await p.locator('#ver-mas').click();
    await p.waitForFunction((n) => document.querySelectorAll('tbody tr[data-pedido]').length > n, antesReintento, { timeout: 3000 }).catch(() => {});
    const todos = await p.locator('tbody tr[data-pedido]').evaluateAll((trs) => trs.map((t) => t.dataset.pedido));
    check('tras un error, "Ver más" trae la página que faltaba (no la siguiente)', todos.length === 65 && todos.includes('2000') && todos.includes('2009'), `${todos.length} filas`);
    await p.evaluate((s) => localStorage.setItem('dem-admin-v1', s), estadoGuardado);

    seccion('Demo: consultas');
    await p.goto(BASE + 'admin/index.html#consultas');
    await p.waitForSelector('h1:has-text("Consultas")');
    check('la bandeja muestra las consultas, la nueva primero', await p.locator('tbody tr[data-consulta]').count() === 3 && (await p.locator('tbody tr').first().innerText()).includes('Ana Torres'));
    await p.locator('tbody').getByRole('link', { name: 'Ana Torres' }).click();
    await p.waitForSelector('h1:has-text("Consulta de Ana Torres")');
    const wa = await p.getByRole('link', { name: 'Responder por WhatsApp' }).getAttribute('href');
    check('el botón de WhatsApp usa wa.me con el número normalizado', wa.startsWith('https://wa.me/5491151234567?text='), wa);
    await p.getByLabel('Estado de la consulta').selectOption('cotizada');
    await p.waitForSelector('text=La consulta quedó "Cotizada"');
    const est = await p.evaluate(() => JSON.parse(localStorage.getItem('dem-admin-v1')).consultas.find((x) => x.id === 'demo-c-1').estado);
    check('el estado de la consulta se guarda', est === 'cotizada', est);

    seccion('Demo: envíos');
    await p.goto(BASE + 'admin/index.html#envios');
    await p.waitForSelector('h1:has-text("Envíos")');
    check('la tabla muestra las 3 zonas', await p.locator('tr[data-zona]').count() === 3);
    await p.getByLabel('CP desde, zona 2', { exact: true }).fill('1400');   // se pisa con CABA (1000–1499)
    await p.getByRole('button', { name: 'Guardar' }).click();
    const errZona = await p.locator('[role=alert]').innerText();
    check('una zona solapada muestra un error claro', /se pisan/.test(errZona) && /CABA/.test(errZona) && /GBA/.test(errZona), errZona);
    const zg = await p.evaluate(() => JSON.parse(localStorage.getItem('dem-admin-v1')).zonas.map((z) => z.cpDesde));
    check('la zona solapada no se guardó', zg.join() === '1000,1600,2000', zg.join());
    await p.getByLabel('CP desde, zona 2', { exact: true }).fill('1500');
    await p.getByLabel('CP hasta, zona 2', { exact: true }).fill('1300');
    await p.getByRole('button', { name: 'Guardar' }).click();
    check('desde mayor que hasta también se rechaza', /no puede ser mayor/.test(await p.locator('[role=alert]').innerText()));
    await p.getByLabel('CP hasta, zona 2', { exact: true }).fill('1999');
    await p.getByLabel('Costo ($), zona 2', { exact: true }).fill('45000');
    await p.getByRole('button', { name: 'Agregar zona' }).click();
    await p.getByLabel('Nombre, zona 4', { exact: true }).fill('Córdoba');
    await p.getByLabel('CP desde, zona 4', { exact: true }).fill('5000');
    await p.getByLabel('CP hasta, zona 4', { exact: true }).fill('5199');
    await p.getByLabel('Costo ($), zona 4', { exact: true }).fill('120000');
    await p.getByLabel('Plazo (días), zona 4', { exact: true }).fill('12');
    await p.locator('#retiro-habilitado').uncheck();
    await p.getByRole('button', { name: 'Guardar' }).click();
    await p.waitForSelector('text=Guardado ✓');
    const est2 = await p.evaluate(() => { const g = JSON.parse(localStorage.getItem('dem-admin-v1')); return { z: g.zonas.map((z) => `${z.cpDesde}-${z.cpHasta}-${z.costo}`), r: g.config.retiro_habilitado }; });
    check('con datos correctos se guarda, y el interruptor de retiro también', est2.z.join() === '1000-1499-25000,1500-1999-45000,2000-2099-90000,5000-5199-120000' && est2.r === false, JSON.stringify(est2));
    await p.reload();
    await p.waitForSelector('tr[data-zona]');
    check('al recargar siguen las 4 zonas y el retiro apagado', await p.locator('tr[data-zona]').count() === 4 && !(await p.locator('#retiro-habilitado').isChecked()));
    await p.locator('#retiro-habilitado').check();
    await p.getByRole('button', { name: 'Guardar' }).click();
    await p.waitForSelector('text=Guardado ✓');

    seccion('Demo: contenido y cuotas');
    await p.goto(BASE + 'admin/index.html#contenido');
    await p.waitForSelector('h1:has-text("Contenido")');
    check('junto a las cuotas está el aviso de Nave', (await p.locator('[data-aviso-cuotas]').innerText()) === 'Tiene que coincidir con lo configurado en Nave');
    check('hay 5 preguntas frecuentes', await p.locator('[data-pregunta]').count() === 5);
    await p.getByLabel('Cuotas sin interés').fill('1');
    await p.getByRole('button', { name: 'Guardar' }).click();
    check('cuotas inválidas muestran error y no se guardan', /cuotas/i.test(await p.locator('[role=alert]').innerText()) && (await p.evaluate(() => JSON.parse(localStorage.getItem('dem-admin-v1')).config.cuotas_sin_interes)) === 6);
    await p.getByLabel('Cuotas sin interés').fill('3');
    await p.getByRole('button', { name: 'Bajar la pregunta 1' }).click();
    await p.getByRole('button', { name: 'Quitar la pregunta 5' }).click();
    await p.getByRole('button', { name: 'Agregar pregunta' }).click();
    await p.getByLabel('Pregunta 5', { exact: true }).fill('¿Hacen entregas los sábados?');
    await p.getByLabel('Respuesta 5', { exact: true }).fill('Sí, coordinamos el día por WhatsApp.');
    await p.getByLabel('Título').fill('Sillones hechos a tu medida');
    await p.getByLabel('WhatsApp').fill('011 15 5555-1234');
    await p.getByRole('button', { name: 'Guardar' }).click();
    await p.waitForSelector('text=Guardado ✓');
    const cfg = await p.evaluate(() => JSON.parse(localStorage.getItem('dem-admin-v1')).config);
    check('se guardan las cuotas, el orden de las preguntas, el WhatsApp normalizado y el título', cfg.cuotas_sin_interes === 3 && cfg.preguntas.length === 5
      && cfg.preguntas[1].pregunta === '¿Hacen envíos a todo el país?' && cfg.preguntas[4].pregunta.includes('sábados') && cfg.whatsapp === '5491155551234'
      && cfg.contenido_inicio.titulo === 'Sillones hechos a tu medida', JSON.stringify(cfg).slice(0, 300));
    check('queda el resto de la configuración (descuento, CBU)', cfg.descuento_transferencia_pct === 10 && 'cbu_alias' in cfg);
    const pub2 = await ctx.newPage();
    pub2.on('pageerror', (e) => errs.push(e.message));
    await pub2.goto(BASE + 'producto.html?m=sofa-roma&demo=1');
    await pub2.waitForSelector('[data-bloque-precio]');
    const bloque = await pub2.locator('[data-bloque-precio]').innerText();
    check('la ficha pública dice "Hasta 3 cuotas sin interés"', /Hasta 3 cuotas sin interés/.test(bloque) && !/Hasta 6 cuotas/.test(bloque), bloque);
    await pub2.goto(BASE + 'productos.html?demo=1');
    await pub2.waitForSelector('[data-producto]');
    check('el catálogo público también', /Hasta 3 cuotas sin interés/.test(await pub2.locator('body').innerText()));
    await pub2.goto(BASE + 'index.html?demo=1');
    await pub2.waitForSelector('h1');
    check('el inicio público muestra el título nuevo', (await pub2.locator('body').innerText()).includes('Sillones hechos a tu medida'));
    await pub2.goto(BASE + 'preguntas.html?demo=1');
    await pub2.waitForSelector('main');
    check('la página de preguntas muestra el nuevo orden', (await pub2.locator('main').innerText()).includes('sábados'));
    await pub2.goto(BASE + 'producto.html?m=sofa-roma&demo=1');
    await pub2.waitForSelector('[data-bloque-precio]');
    await pub2.close();
    check('sin errores de consola en las pantallas nuevas', errs.length === 0, errs.join(' | '));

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
      // Pedidos, envíos y contenido contra la base real (un pedido de e2e-pago aparece en la lista).
      await q.getByRole('link', { name: 'Pedidos', exact: true }).first().click();
      await q.waitForSelector('h1:has-text("Pedidos")');
      check('Supabase: la lista de pedidos carga', await q.locator('[role=alert]').count() === 0);
      const hayPedidos = await q.locator('tbody tr[data-pedido]').count();
      const vacio = await q.locator('[data-vacio]').count();
      check('Supabase: la lista muestra filas de pedidos o el mensaje de que no hay', hayPedidos > 0 || vacio === 1, `filas=${hayPedidos} vacio=${vacio}`);
      if (hayPedidos) {
        await q.locator('tbody tr[data-pedido] a').first().click();
        await q.waitForSelector('h1:has-text("Pedido #")');
        check('Supabase: el detalle del pedido carga', await q.locator('[data-estado]').count() === 1);
      }
      await q.goto(BASE + 'admin/index.html#envios');
      await q.waitForSelector('h1:has-text("Envíos")');
      check('Supabase: envíos carga', await q.locator('[role=alert]').count() === 0);
      await q.goto(BASE + 'admin/index.html#contenido');
      await q.waitForSelector('h1:has-text("Contenido")');
      check('Supabase: contenido carga con el aviso de Nave', (await q.locator('body').innerText()).includes('Tiene que coincidir con lo configurado en Nave'));
      await q.goto(BASE + 'admin/index.html#consultas');
      await q.waitForSelector('h1:has-text("Consultas")');
      check('Supabase: la bandeja de consultas carga', await q.locator('[role=alert]').count() === 0);
      await c2.close();
    } catch (e) { fail++; console.log('  ✗ excepción Supabase: ' + e.message); }
  }

  await b.close();
  if (servidor) servidor.kill();
  console.log(`\n${ok} ok, ${fail} fallan`);
  process.exit(fail ? 1 : 0);
})();
