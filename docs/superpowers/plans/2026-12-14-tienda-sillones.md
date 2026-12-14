# Tienda online DEM — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Una tienda online propia para DEM (sillones) con catálogo configurable, ficha con "¿entra en mi living?", consultas a medida, checkout con Nave y panel de administración, que reemplace a Tiendanube.

**Architecture:** Sitio estático multipágina en `sillones/` (HTML + CSS + módulos JS sin framework, como el resto del repo), que lee datos de Supabase (base de datos, fotos, login del panel). La lógica de dinero (precios, envío, recálculo de pedido, estado de pago) vive en módulos puros `.mjs` que se prueban con Node y se comparten con las funciones del servidor (Supabase Edge Functions, en JS). El cobro pasa por un "conector de pago" intercambiable: `simulado` (desarrollo y pruebas) y `nave` (producción, bloqueado hasta tener la cuenta).

**Tech Stack:** HTML/CSS/JS (módulos ES), `@supabase/supabase-js` v2 desde CDN, Supabase (Postgres + RLS + Storage + Auth + Edge Functions en Deno), Node 22 `node --test` para lógica, Playwright para recorridos e2e (ya instalado en el entorno).

**Spec:** `docs/superpowers/specs/2026-12-14-tienda-sillones-design.md`

## Global Constraints

- Marca: **DEM — Hogar, deco y confort**, mismo nombre y logo; blanco/negro, serif en títulos. Diseño siguiendo la skill `ui-ux-pro-max` del repo.
- Mobile-first: todo se prueba primero en viewport de iPhone (390×844, táctil), como `perfumario/tests/e2e.js`.
- Moneda: pesos argentinos, **montos siempre en pesos enteros** (`number` entero). Se muestran sin decimales: `$1.050.000`.
- Precio = precio base de la opción de cuerpos + recargo de la tela. La orientación no suma. El listado dice "Desde $…".
- **El servidor recalcula todo precio antes de cobrar**; el navegador nunca define el monto.
- Cuotas: las define Nave. La tienda solo muestra "Hasta N cuotas sin interés" (N de configuración), nunca un importe por cuota.
- Medidas especiales no se venden online: se cotizan por consulta.
- Legales visibles en todas las páginas públicas: Botón de Arrepentimiento, link a Defensa del Consumidor, QR de Data Fiscal, términos y privacidad.
- Pago `simulado` **nunca** puede funcionar con `ENTORNO=produccion`.
- Código y textos en español, como el resto del repo. Módulos compartidos con extensión `.mjs` (el `.gitignore` del repo excluye `package.json`, así que no hay `"type": "module"`).
- Claves secretas (Nave, service role de Supabase) solo en secretos de Supabase, nunca en archivos del sitio.

## Review Focus

1. **Monto manipulado desde el navegador** (alguien edita el precio en la página antes de pagar) → el servidor cobra el precio recalculado. Test: Task 10 `recalcularPedido ignora precios del cliente`.
2. **Aviso de pago repetido, desordenado o que nunca llega** → un pago se aplica una sola vez, un "rechazado" tardío no despaga, y si el aviso no llega la página de gracias dice "estamos confirmando". Tests: Task 10 tabla de `aplicarNotificacion`; Task 11 e2e de espera.
3. **El precio cambia entre el carrito y el pago** → se avisa y se pide confirmar, no se cobra distinto en silencio. Test: Task 11 `crear-pago responde 409 precio_cambio`.
4. **Código postal fuera de zona o mal escrito (incluido formato CPA `C1425ABC`)** → se ofrece retiro/WhatsApp, no se bloquea en silencio. Test: Task 3.
5. **Combinación desactivada o producto despublicado que quedó en un carrito viejo** → el carrito lo marca como no disponible y el servidor lo rechaza. Tests: Task 1 `combinacion_no_disponible`, Task 9 carrito, Task 10 `producto_no_disponible`.

---

## Estructura de archivos

```
sillones/
  index.html  productos.html  producto.html  carrito.html  checkout.html  gracias.html
  quienes-somos.html  preguntas.html  arrepentimiento.html
  legales/terminos.html  legales/privacidad.html  legales/garantia.html
  admin/index.html                         panel (una página, rutas con #)
  dev/pago-simulado.html                   pantalla del conector simulado
  config.js                                window.DEM_CONFIG (URL y clave pública de Supabase, ENTORNO)
  assets/css/tienda.css  assets/css/admin.css  assets/img/logo.svg
  lib/                                     lógica pura, compartida con el servidor
    precio.mjs  medidas.mjs  envio.mjs  catalogo-filtros.mjs  carrito.mjs  validacion.mjs
    modelos-admin.mjs  pedido.mjs  pagos.mjs  arrepentimiento.mjs
  js/                                      cada página: un módulo
    layout.mjs  datos.mjs  datos-demo.mjs  datos-supabase.mjs
    inicio.mjs  catalogo.mjs  ficha.mjs  carrito-pagina.mjs  checkout.mjs  gracias.mjs
    arrepentimiento-pagina.mjs  admin/*.mjs
  demo/catalogo.json                       datos de demostración (modelos reales de DEM)
  supabase/migrations/0001_esquema.sql
  supabase/functions/_shared/              copia de lib/*.mjs (tools/copiar-compartido.sh)
  supabase/functions/crear-pago/index.js  webhook-pago/index.js  estado-pedido/index.js
  supabase/functions/arrepentimiento/index.js  consulta-a-medida/index.js
  tests/*.test.mjs                         node --test
  tests/e2e.js                             recorrido en iPhone simulado (modo demo)
  tests/e2e-pago.js                        recorrido de pago contra Supabase de desarrollo
  tools/copiar-compartido.sh  tools/servir.sh  tools/verificar-publicacion.mjs
  README.md
```

Comandos:
- Lógica: `node --test "sillones/tests/*.test.mjs"` (sale ≠ 0 si algo falla)
- Recorrido: `sillones/tools/servir.sh &` (sirve `sillones/` en `http://localhost:8130` con `python3 -m http.server`) y `node sillones/tests/e2e.js`

---

## Etapa 1 — Lógica de dinero y medidas (sin pantallas)

### Task 1: Precios

**Files:**
- Create: `sillones/lib/precio.mjs`
- Test: `sillones/tests/precio.test.mjs`, `sillones/tests/fixtures.mjs`

**Interfaces:**
- Produces (todas exportadas desde `lib/precio.mjs`):
  - Forma de un modelo (la misma en demo, Supabase y servidor):
    `{ id, slug, nombre, tipo: 'sofa'|'esquinero'|'sillon', material, descripcion, plazoDias, destacado, publicado, aMedida, tieneOrientacion, creadoEn, opciones: [{ id, cuerpos, precio, precioAnterior|null, ancho, profundidad, alto, altoAsiento, chaise|null, activo }], telas: [{ id, nombre, colorHex, recargo, fotoPath|null, activo }], desactivadas: [{ opcionId, telaId }], fotos: [{ id, path, orden, esPortada, telaId|null }] }` (medidas en cm, montos en pesos enteros)
  - `precioCombinacion(modelo, { opcionId, telaId }) -> { precio: number, precioAnterior: number|null }` — lanza `Error('combinacion_no_disponible')` si la opción o tela no existe, está inactiva o la combinación está en `desactivadas`.
  - `precioDesde(modelo) -> number` — mínimo entre combinaciones disponibles.
  - `precioTransferencia(precio: number, descuentoPct: number) -> number` — `Math.round(precio * (1 - pct/100))`.
  - `formatoPesos(n: number) -> string` — `"$1.050.000"`, punto de miles, sin decimales, sin espacio.
  - `textoCuotas(n: number) -> string` — `"Hasta 6 cuotas sin interés"`; `""` si `n < 2`.
  - `porcentajeDescuento(precio, precioAnterior) -> number` — entero redondeado (`22` para 1.050.000 vs 1.350.000).
- `tests/fixtures.mjs` exporta `sofaRoma` y `esquineroRoma` con estos valores, usados en todas las pruebas:
  - Sofá Roma (`tipo 'sofa'`): opciones `o2` (2 cuerpos, $720.000, 160×90×85) y `o3` (3 cuerpos, $895.000, 200×90×85); telas `pana` (Pana gris, +$0) y `cuero` (Símil cuero negro, +$80.000).
  - Esquinero Roma (`tipo 'esquinero'`, `tieneOrientacion: true`): opción `e1` (3 cuerpos, $1.050.000, anterior $1.350.000, 250×90×85, chaise 160); tela `pana`; `desactivadas: []`.

- [ ] **Step 1: Escribir las pruebas que fallan**

```js
test('precio de combinación', () => {
  assert.deepEqual(precioCombinacion(sofaRoma, { opcionId: 'o3', telaId: 'pana' }), { precio: 895000, precioAnterior: null });
  assert.equal(precioCombinacion(sofaRoma, { opcionId: 'o3', telaId: 'cuero' }).precio, 975000);
  assert.deepEqual(precioCombinacion(esquineroRoma, { opcionId: 'e1', telaId: 'pana' }), { precio: 1050000, precioAnterior: 1350000 });
});
test('combinación desactivada o inactiva', () => {
  const m = { ...sofaRoma, desactivadas: [{ opcionId: 'o2', telaId: 'cuero' }] };
  assert.throws(() => precioCombinacion(m, { opcionId: 'o2', telaId: 'cuero' }), /combinacion_no_disponible/);
  assert.throws(() => precioCombinacion(sofaRoma, { opcionId: 'zz', telaId: 'pana' }), /combinacion_no_disponible/);
});
test('precio desde', () => assert.equal(precioDesde(sofaRoma), 720000));
test('transferencia redondea al peso', () => {
  assert.equal(precioTransferencia(895000, 10), 805500);
  assert.equal(precioTransferencia(895001, 10), 805501);
});
test('formato', () => {
  assert.equal(formatoPesos(1050000), '$1.050.000');
  assert.equal(formatoPesos(950), '$950');
  assert.equal(textoCuotas(6), 'Hasta 6 cuotas sin interés');
  assert.equal(textoCuotas(1), '');
  assert.equal(porcentajeDescuento(1050000, 1350000), 22);
});
```

- [ ] **Step 2:** `node --test sillones/tests/precio.test.mjs` → FAIL (módulo no existe)
- [ ] **Step 3:** Implementar las funciones de `lib/precio.mjs` con las firmas de arriba.
- [ ] **Step 4:** `node --test sillones/tests/precio.test.mjs` → PASS
- [ ] **Step 5:** Commit `sillones: lógica de precios`

### Task 2: Medidas y "¿entra en mi living?"

**Files:**
- Create: `sillones/lib/medidas.mjs`
- Test: `sillones/tests/medidas.test.mjs`

**Interfaces:**
- Consumes: forma de modelo y fixtures de Task 1.
- Produces:
  - `entraEnEspacio(opcion, espacio: { ancho, profundidad, puerta? }, margenCm = 5) -> { entra: boolean, motivo: null|'ancho'|'profundidad'|'puerta' }` — ancho necesario `opcion.ancho + margen`; profundidad necesaria `(opcion.chaise ?? opcion.profundidad) + margen`; puerta (si viene): `Math.min(opcion.profundidad, opcion.alto) <= puerta`, sin margen. Se chequea en ese orden y devuelve el primer motivo.
  - `sugerirOpcion(modelo, espacio) -> string|null` — id de la opción activa con más cuerpos que entra; `null` si ninguna.
  - `dibujoMedidas(opcion, orientacion: 'izquierda'|'derecha'|null) -> string` — SVG con las cotas en texto (`"200 cm"`); si hay chaise, el `<svg>` lleva `data-chaise="izquierda"|"derecha"`.

- [ ] **Step 1: Pruebas que fallan**

```js
const o3 = sofaRoma.opciones.find(o => o.id === 'o3');
const e1 = esquineroRoma.opciones[0];
test('entra justo con margen', () => assert.deepEqual(entraEnEspacio(o3, { ancho: 205, profundidad: 95, puerta: 90 }), { entra: true, motivo: null }));
test('no entra por ancho', () => assert.equal(entraEnEspacio(o3, { ancho: 204, profundidad: 95 }).motivo, 'ancho'));
test('no pasa por la puerta', () => assert.equal(entraEnEspacio(o3, { ancho: 300, profundidad: 300, puerta: 80 }).motivo, 'puerta'));
test('sin puerta no se chequea puerta', () => assert.equal(entraEnEspacio(o3, { ancho: 300, profundidad: 300 }).entra, true));
test('esquinero usa el chaise como profundidad', () => {
  assert.equal(entraEnEspacio(e1, { ancho: 255, profundidad: 165 }).entra, true);
  assert.equal(entraEnEspacio(e1, { ancho: 255, profundidad: 160 }).motivo, 'profundidad');
});
test('sugiere la opción más grande que entra', () => {
  assert.equal(sugerirOpcion(sofaRoma, { ancho: 180, profundidad: 100 }), 'o2');
  assert.equal(sugerirOpcion(sofaRoma, { ancho: 150, profundidad: 100 }), null);
});
test('dibujo', () => {
  assert.match(dibujoMedidas(o3, null), /200 cm/);
  assert.match(dibujoMedidas(e1, 'izquierda'), /data-chaise="izquierda"/);
});
```

- [ ] **Step 2:** correr → FAIL
- [ ] **Step 3:** Implementar `lib/medidas.mjs`.
- [ ] **Step 4:** correr → PASS
- [ ] **Step 5:** Commit `sillones: medidas y chequeo de espacio`

### Task 3: Costo de envío por código postal

**Files:**
- Create: `sillones/lib/envio.mjs`
- Test: `sillones/tests/envio.test.mjs`

**Interfaces:**
- Produces:
  - Zona: `{ id, nombre, cpDesde: number, cpHasta: number, costo: number, plazoDias: number }`
  - `normalizarCP(texto: string) -> number|null` — acepta `"1425"` y CPA `"C1425ABC"` (toma los 4 dígitos); `null` si no hay exactamente 4 dígitos.
  - `cotizarEnvio(texto: string, zonas: Zona[]) -> { tipo: 'zona', zona: Zona } | { tipo: 'fuera_de_zona', cp: number } | { tipo: 'cp_invalido' }`

- [ ] **Step 1: Pruebas que fallan**

```js
const zonas = [
  { id: 'z1', nombre: 'CABA', cpDesde: 1000, cpHasta: 1499, costo: 25000, plazoDias: 3 },
  { id: 'z2', nombre: 'GBA', cpDesde: 1600, cpHasta: 1999, costo: 40000, plazoDias: 5 },
];
test('zona', () => assert.equal(cotizarEnvio('1425', zonas).zona.costo, 25000));
test('CPA', () => assert.equal(cotizarEnvio('C1425ABC', zonas).zona.nombre, 'CABA'));
test('fuera de zona', () => assert.deepEqual(cotizarEnvio('5000', zonas), { tipo: 'fuera_de_zona', cp: 5000 }));
test('inválido', () => {
  for (const t of ['', 'abc', '123', '12345']) assert.deepEqual(cotizarEnvio(t, zonas), { tipo: 'cp_invalido' });
});
```

- [ ] **Step 2–4:** FAIL → implementar → PASS
- [ ] **Step 5:** Commit `sillones: envío por código postal`

---

## Etapa 2 — Datos y sitio público (modo demo)

### Task 4: Esquema de Supabase, datos demo y capa de datos

**Files:**
- Create: `sillones/supabase/migrations/0001_esquema.sql`, `sillones/demo/catalogo.json`, `sillones/js/datos.mjs`, `sillones/js/datos-demo.mjs`, `sillones/js/datos-supabase.mjs`, `sillones/config.js`
- Test: `sillones/tests/datos-demo.test.mjs`

**Interfaces:**
- Produces:
  - Tablas (snake_case en SQL; `datos-supabase.mjs` las convierte a la forma camelCase de Task 1): `modelos`, `opciones_cuerpos`, `telas`, `combinaciones_desactivadas`, `fotos`, `zonas_envio`, `config (clave text pk, valor jsonb)`, `pedidos`, `eventos_pago (evento_id text unique)`, `consultas`, `arrepentimientos`.
  - `pedidos`: `id uuid, numero serial, token_consulta text, estado text check in ('pendiente_pago','pagado','en_fabricacion','enviado','entregado','cancelado','arrepentido'), medio text check in ('tarjeta','transferencia'), cliente jsonb, entrega jsonb, items jsonb, subtotal int, envio int, descuento int, total int, pago_ref text, alerta text, entregado_en timestamptz, creado_en, actualizado_en`.
  - Claves de `config`: `descuento_transferencia_pct` (10), `cuotas_sin_interes` (6), `whatsapp` (`"5491100000000"` de ejemplo), `retiro_habilitado` (true), `retiro_direccion`, `cbu_alias`, `contenido_inicio`, `contenido_quienes_somos`, `preguntas` (array `{pregunta, respuesta}`), `legales` (`{razonSocial, cuit, dataFiscalUrl, dataFiscalQr}`).
  - RLS: el público (`anon`) solo puede **leer** modelos publicados y sus opciones/telas/fotos, zonas y config; **no** lee ni escribe pedidos, eventos, consultas ni arrepentimientos (eso pasa por funciones del servidor). Usuarios autenticados del panel: todo. Bucket de Storage `fotos` público de lectura, escritura solo autenticados.
  - `js/datos.mjs`: `obtenerDatos() -> Datos` con `Datos = { listarModelos(): Promise<Modelo[]>, obtenerModelo(slug): Promise<Modelo|null>, obtenerConfig(): Promise<object>, listarZonas(): Promise<Zona[]>, urlFoto(path): string }`. Usa demo si `DEM_CONFIG.supabaseUrl` está vacío o la URL tiene `?demo=1` (se recuerda en `sessionStorage`).
  - `demo/catalogo.json`: `{ modelos, zonas, config }` con al menos Sofá Roma y Esquinero Roma de Task 1, más dos modelos más (un sillón individual y un sofá de 2 cuerpos), con fotos de ejemplo en `sillones/demo/fotos/`.

- [ ] **Step 1: Prueba que falla** — `datos-demo.test.mjs` carga `demo/catalogo.json` a través de `crearDatosDemo(json)` (exportado por `datos-demo.mjs`) y comprueba: `listarModelos()` devuelve solo publicados; `obtenerModelo('sofa-roma')` trae 2 opciones y 2 telas; `obtenerModelo('no-existe')` es `null`; cada modelo pasa `precioDesde` sin lanzar error.
- [ ] **Step 2:** correr → FAIL
- [ ] **Step 3:** Implementar `datos-demo.mjs`, `datos-supabase.mjs`, `datos.mjs`, `config.js` (vacío = demo) y escribir `0001_esquema.sql`.
- [ ] **Step 4:** correr → PASS
- [ ] **Step 5: Aplicar el esquema en un proyecto Supabase de desarrollo** (`dem-tienda-dev`; pedir a la usuaria crearlo o autorizarlo, el plan gratuito alcanza). Con la herramienta `apply_migration`, y verificar con `execute_sql` como rol `anon`: `select count(*) from pedidos` falla por permisos y `select count(*) from modelos where publicado` funciona.
- [ ] **Step 6:** Commit `sillones: esquema, datos demo y capa de datos`

### Task 5: Marca, layout común, Inicio y páginas de contenido

**Files:**
- Create: `sillones/assets/css/tienda.css`, `sillones/assets/img/logo.svg`, `sillones/js/layout.mjs`, `sillones/js/inicio.mjs`, `sillones/index.html`, `sillones/quienes-somos.html`, `sillones/preguntas.html`, `sillones/legales/{terminos,privacidad,garantia}.html`, `sillones/tools/servir.sh`, `sillones/tests/e2e.js`
- Test: `sillones/tests/e2e.js` (sección "Layout")

**Interfaces:**
- Consumes: `obtenerDatos()` (Task 4), `formatoPesos`, `textoCuotas` (Task 1).
- Produces: `montarLayout({ titulo }) -> Promise<{ datos, config }>` en `layout.mjs`: inserta header (logo, menú, carrito con contador desde `carrito.mjs` de Task 9; hasta entonces, contador 0), footer con legales y el botón flotante de WhatsApp (`https://wa.me/<whatsapp>`). Cada página lo llama primero.
- Footer: links con texto exacto **"Botón de arrepentimiento"** → `arrepentimiento.html`, **"Defensa de las y los consumidores"** → `https://www.argentina.gob.ar/produccion/defensadelconsumidor/formulario`, el QR de Data Fiscal (`config.legales.dataFiscalQr`, enlazado a `dataFiscalUrl`), Términos y Privacidad.
- Inicio: foto principal, promesa de valor (`config.contenido_inicio`), destacados, banda de confianza (cuotas, envío, garantía).
- Las páginas legales son plantillas con marcadores visibles `[COMPLETAR: …]` donde va el texto de DEM.

- [ ] **Step 1: Prueba que falla** — en `tests/e2e.js` (mismo estilo `check()` que `perfumario/tests/e2e.js`, iPhone 390×844, `?demo=1`): para cada página de este task comprobar que carga sin `pageerror`, que el footer tiene "Botón de arrepentimiento" y "Defensa de las y los consumidores", que existe el botón de WhatsApp con un `href` que empieza con `https://wa.me/`, y que en Inicio aparece al menos un destacado con precio `$`.
- [ ] **Step 2:** `sillones/tools/servir.sh & node sillones/tests/e2e.js` → FAIL
- [ ] **Step 3:** Implementar. Antes de maquetar, aplicar la skill `ui-ux-pro-max` para la paleta, la tipografía y la grilla.
- [ ] **Step 4:** correr → PASS
- [ ] **Step 5:** Commit `sillones: marca, layout, inicio y contenido`

### Task 6: Catálogo

**Files:**
- Create: `sillones/lib/catalogo-filtros.mjs`, `sillones/productos.html`, `sillones/js/catalogo.mjs`
- Test: `sillones/tests/catalogo-filtros.test.mjs`, `tests/e2e.js` (sección "Catálogo")

**Interfaces:**
- Consumes: `precioDesde`, `precioTransferencia`, `textoCuotas`, `porcentajeDescuento` (Task 1).
- Produces:
  - `filtrarModelos(modelos, { tipo?, cuerpos?, material?, precioMin?, precioMax? }) -> Modelo[]` — `cuerpos` matchea si alguna opción activa tiene esa cantidad; los precios comparan contra `precioDesde`.
  - `ordenarModelos(modelos, orden: 'destacados'|'precio_asc'|'precio_desc'|'novedades') -> Modelo[]` — destacados primero y después por nombre; novedades por `creadoEn` descendente.
  - Los filtros y el orden quedan en la URL (`productos.html?tipo=sofa&orden=precio_asc`), así se pueden compartir.
- Tarjeta: foto de portada (o la primera), nombre, "Desde $…", precio anterior tachado y badge "N% OFF" si corresponde, "Hasta N cuotas sin interés", "$… por transferencia". El contador dice "N productos". Si no hay resultados, mostrar "No hay sillones con esos filtros" y un botón para limpiarlos.

- [ ] **Step 1: Pruebas que fallan** — unitarias: `filtrarModelos([sofaRoma, esquineroRoma], { tipo: 'esquinero' })` devuelve 1; `{ cuerpos: 2 }` devuelve solo el Sofá Roma; `{ precioMax: 800000 }` devuelve solo el Sofá Roma; `ordenarModelos(..., 'precio_desc')[0].id` es el esquinero. e2e: abrir `productos.html?demo=1`, filtrar por tipo, ver que el contador cambia y que la URL tiene `tipo=`; la tarjeta del esquinero muestra "22% OFF" y "$1.050.000".
- [ ] **Step 2–4:** FAIL → implementar → PASS
- [ ] **Step 5:** Commit `sillones: catálogo con filtros y orden`

### Task 7: Ficha de producto y configurador

**Files:**
- Create: `sillones/producto.html`, `sillones/js/ficha.mjs`
- Test: `tests/e2e.js` (sección "Ficha")

**Interfaces:**
- Consumes: `precioCombinacion`, `precioTransferencia`, `textoCuotas`, `formatoPesos` (Task 1); `entraEnEspacio`, `sugerirOpcion`, `dibujoMedidas` (Task 2); `cotizarEnvio` (Task 3); `crearCarrito(localStorage).agregar` (Task 9; hasta entonces el botón queda deshabilitado).
- Produces: la URL `producto.html?m=<slug>&o=<opcionId>&t=<telaId>&ori=<izquierda|derecha>` refleja la combinación elegida y se puede compartir.
- Comportamiento:
  - Galería: fotos de la tela elegida primero, después las generales. Si la tela no tiene foto, usar la portada.
  - Selectores solo para las dimensiones que tiene el modelo. Orientación solo si `tieneOrientacion`, y es obligatoria antes de agregar al carrito.
  - Las combinaciones en `desactivadas` se muestran deshabilitadas.
  - Precio, anterior, cuotas, transferencia, foto y dibujo se actualizan con cada cambio, sin recargar.
  - "¿Entra en mi living?": campos de ancho, profundidad y puerta (opcional), en cm. Resultado: "Entra ✓" o "No entra: falta espacio de <motivo>". Si no entra y `sugerirOpcion` devuelve otra opción, mostrar "Probá con N cuerpos". Si `aMedida`, mostrar el link "Pedilo a medida".
  - Envío: campo de código postal. Para una zona: "Envío $X · llega en N días hábiles + fabricación (M días)". Fuera de zona: "No llegamos a ese código postal con envío propio", más retiro (si está habilitado) y un botón de WhatsApp. Código inválido: "Revisá el código postal".
  - WhatsApp con el texto precargado: `Hola! Me interesa <nombre> – <N> cuerpos – <tela>[ – <orientación>] (<url de la ficha>)`.
  - Modelo inexistente o no publicado: "Este sillón ya no está disponible" con un link al catálogo.

- [ ] **Step 1: Pruebas e2e que fallan** — en `producto.html?m=sofa-roma&demo=1`:
  - elegir 3 cuerpos + Símil cuero → el precio muestra "$975.000" y la URL tiene `o=o3&t=cuero`;
  - "¿Entra?" con 204/95 → "No entra" y "Probá con 2 cuerpos";
  - CP "C1425ABC" → "$25.000";
  - CP "5000" → texto de fuera de zona y un botón de WhatsApp;
  - en el esquinero, "Agregar" sin orientación → aviso "Elegí la orientación";
  - `?m=no-existe` → "ya no está disponible".
- [ ] **Step 2–4:** FAIL → implementar → PASS
- [ ] **Step 5:** Commit `sillones: ficha con configurador, medidas y envío`

### Task 8: Consulta a medida

**Files:**
- Create: `sillones/supabase/functions/consulta-a-medida/index.js`; modificar `sillones/js/ficha.mjs` (formulario en un panel desplegable)
- Test: `tests/e2e.js` (sección "A medida")

**Interfaces:**
- Consumes: `Datos` (Task 4). Se suma a la interfaz `Datos`: `enviarConsulta(consulta) -> Promise<{ ok: true }>`. En demo se guarda en `localStorage['dem-consultas']`; en Supabase hace POST a la función `consulta-a-medida`, que valida e inserta usando service role.
- Consulta: `{ modeloId, medidas: { ancho, profundidad, alto? }, tela, cp, nombre, telefono, email?, fotoPath?, mensaje? }`. Son obligatorios `nombre`, `telefono` (≥ 8 dígitos) y `medidas.ancho`/`medidas.profundidad`. La foto opcional sube a Storage `consultas/` a través de la función. Estado inicial `nueva`.
- Al enviar: "¡Listo! Te respondemos en 24/48 h hábiles", más el botón "Seguir por WhatsApp" con las medidas en el texto.

- [ ] **Step 1: Prueba e2e que falla** — el formulario vacío muestra errores en los campos obligatorios. Completo, muestra la confirmación y deja 1 elemento en `localStorage['dem-consultas']` con `medidas.ancho` numérico.
- [ ] **Step 2–4:** FAIL → implementar → PASS
- [ ] **Step 5:** Commit `sillones: consulta a medida`

### Task 9: Carrito y datos del comprador

**Files:**
- Create: `sillones/lib/carrito.mjs`, `sillones/lib/validacion.mjs`, `sillones/carrito.html`, `sillones/checkout.html`, `sillones/js/carrito-pagina.mjs`, `sillones/js/checkout.mjs`
- Test: `sillones/tests/carrito.test.mjs`, `sillones/tests/validacion.test.mjs`, `tests/e2e.js` (sección "Compra demo")

**Interfaces:**
- Produces:
  - `crearCarrito(storage) -> { items(): Item[], agregar(item), quitar(indice), cambiarCantidad(indice, n), vaciar() }` con la clave `'dem-carrito-v1'`. `Item = { modeloSlug, opcionId, telaId, orientacion|null, cantidad }`. Si se agrega la misma combinación, se suma la cantidad. La cantidad va de 1 a 5.
  - `revisarCarrito(items, modelos) -> [{ item, disponible: boolean, precio|null }]`: marca como no disponibles los modelos despublicados y las combinaciones desactivadas (usa `precioCombinacion`).
  - `validarCliente(datos) -> { [campo]: mensaje }` (vacío si está todo bien). Campos: `nombre`, `email`, `telefono` (≥ 8 dígitos), `documento` (DNI de 7–8 dígitos o CUIT válido), `facturaA` (bool), `cuit`, `condicionIva`. Con `facturaA`, son obligatorios un `cuit` válido y `condicionIva`.
  - `cuitValido(texto) -> boolean`: dígito verificador módulo 11, con pesos `[5,4,3,2,7,6,5,4,3,2]`, y acepta guiones.
- Checkout: contacto, entrega (domicilio con `cotizarEnvio`, o retiro si está habilitado) y medio de pago (tarjeta con "Hasta N cuotas sin interés", o transferencia con su total con descuento). El resumen recalcula en pantalla con las mismas funciones de `lib/`. En modo demo, "Pagar" lleva a `gracias.html?demo=1` con el aviso "Modo demostración: no se cobró nada".

- [ ] **Step 1: Pruebas que fallan**

```js
test('misma combinación suma cantidad', () => {
  const c = crearCarrito(memoria());
  c.agregar({ modeloSlug: 'sofa-roma', opcionId: 'o3', telaId: 'pana', orientacion: null, cantidad: 1 });
  c.agregar({ modeloSlug: 'sofa-roma', opcionId: 'o3', telaId: 'pana', orientacion: null, cantidad: 1 });
  assert.equal(c.items().length, 1); assert.equal(c.items()[0].cantidad, 2);
});
test('combinación desactivada queda no disponible', () => {
  const m = { ...sofaRoma, desactivadas: [{ opcionId: 'o3', telaId: 'pana' }] };
  assert.equal(revisarCarrito([{ modeloSlug: 'sofa-roma', opcionId: 'o3', telaId: 'pana', orientacion: null, cantidad: 1 }], [m])[0].disponible, false);
});
test('CUIT', () => {
  assert.equal(cuitValido('20-12345678-6'), true);
  assert.equal(cuitValido('20-12345678-5'), false);
});
test('factura A exige CUIT y condición', () => {
  const e = validarCliente({ nombre: 'Ana', email: 'a@b.com', telefono: '1155556666', documento: '30123456', facturaA: true });
  assert.ok(e.cuit); assert.ok(e.condicionIva);
});
```

  e2e: agregar Sofá Roma 3 cuerpos desde la ficha, ver el contador del header en 1, ir al checkout, elegir transferencia y ver el total con 10% de descuento sobre el subtotal (el envío no se descuenta).
- [ ] **Step 2–4:** FAIL → implementar → PASS
- [ ] **Step 5:** Commit `sillones: carrito y checkout`

---

## Etapa 3 — Servidor y cobro

### Task 10: Lógica del pedido y del pago (pura)

**Files:**
- Create: `sillones/lib/pedido.mjs`, `sillones/lib/pagos.mjs`, `sillones/tools/copiar-compartido.sh`
- Test: `sillones/tests/pedido.test.mjs`, `sillones/tests/pagos.test.mjs`, `sillones/tests/compartido.test.mjs`

**Interfaces:**
- Consumes: Tasks 1 y 3.
- Produces:
  - `recalcularPedido({ items, modelos, zonas, config, entrega: { tipo: 'domicilio'|'retiro', cp? }, medio: 'tarjeta'|'transferencia' }) -> { items: [{ ...Item, precioUnit, descripcion }], subtotal, envio, descuento, total }`. Usa **solo** los precios de `modelos`, nunca los que vienen en `items`. El descuento por transferencia es `subtotal - precioTransferencia(subtotal, pct)` y no se aplica al envío. El retiro cuesta 0. Errores (`Error(codigo)`): `producto_no_disponible`, `combinacion_no_disponible`, `cantidad_invalida` (fuera de 1–5), `orientacion_requerida`, `envio_fuera_de_zona`, `cp_invalido`, `retiro_no_habilitado`, `carrito_vacio`.
  - `aplicarNotificacion(pedido: { estado, total }, evento: { resultado: 'aprobado'|'rechazado'|'pendiente', monto }, yaProcesado: boolean) -> { procesar: boolean, estado, alerta: null|'monto_distinto'|'pago_en_pedido_cancelado' }`
  - Conector de pago: `{ crearPago({ pedidoId, numero, total, descripcion, urlRetorno, urlNotificacion }) -> Promise<{ urlPago, pagoRef }>, verificarNotificacion(request: Request) -> Promise<{ valida, eventoId, pagoRef, resultado, monto }> }`
  - `crearConectorSimulado({ secreto, urlPantalla })`: `urlPago` = `<urlPantalla>?ref=…&monto=…&ret=…&not=…`. Verifica una firma HMAC-SHA256 (hex, sobre el body crudo) en el header `x-firma-simulada`, con Web Crypto (anda en Node y en Deno).
  - `elegirConector(env: { PAGOS_MODO, ENTORNO, SIMULADO_SECRETO, ... }) -> Conector`. Lanza `modo_simulado_en_produccion` si `PAGOS_MODO==='simulado' && ENTORNO==='produccion'`, y `pagos_modo_invalido` si el modo no es `simulado` ni `nave`. `nave` queda como `throw Error('nave_no_configurado')` hasta Task 16.
  - `tools/copiar-compartido.sh` copia `lib/{precio,envio,pedido,pagos,arrepentimiento}.mjs` a `supabase/functions/_shared/`.

- [ ] **Step 1: Pruebas que fallan**

```js
const base = { modelos: [sofaRoma], zonas, config: { descuento_transferencia_pct: 10, retiro_habilitado: true } };
const item = { modeloSlug: 'sofa-roma', opcionId: 'o3', telaId: 'pana', orientacion: null, cantidad: 1 };
test('tarjeta con envío CABA', () => {
  const r = recalcularPedido({ ...base, items: [item], entrega: { tipo: 'domicilio', cp: '1425' }, medio: 'tarjeta' });
  assert.deepEqual([r.subtotal, r.envio, r.descuento, r.total], [895000, 25000, 0, 920000]);
});
test('transferencia descuenta solo el subtotal', () => {
  const r = recalcularPedido({ ...base, items: [item], entrega: { tipo: 'domicilio', cp: '1425' }, medio: 'transferencia' });
  assert.deepEqual([r.descuento, r.total], [89500, 830500]);
});
test('recalcularPedido ignora precios del cliente', () => {
  const r = recalcularPedido({ ...base, items: [{ ...item, precioUnit: 1 }], entrega: { tipo: 'retiro' }, medio: 'tarjeta' });
  assert.equal(r.total, 895000);
});
test('errores', () => {
  assert.throws(() => recalcularPedido({ ...base, modelos: [{ ...sofaRoma, publicado: false }], items: [item], entrega: { tipo: 'retiro' }, medio: 'tarjeta' }), /producto_no_disponible/);
  assert.throws(() => recalcularPedido({ ...base, items: [{ ...item, cantidad: 6 }], entrega: { tipo: 'retiro' }, medio: 'tarjeta' }), /cantidad_invalida/);
  assert.throws(() => recalcularPedido({ ...base, items: [item], entrega: { tipo: 'domicilio', cp: '5000' }, medio: 'tarjeta' }), /envio_fuera_de_zona/);
  assert.throws(() => recalcularPedido({ ...base, items: [], entrega: { tipo: 'retiro' }, medio: 'tarjeta' }), /carrito_vacio/);
});
```

  Tabla de `aplicarNotificacion` (pedido con `total` 920000):

  | estado | resultado | monto | yaProcesado | → procesar, estado, alerta |
  |---|---|---|---|---|
  | pendiente_pago | aprobado | 920000 | false | true, pagado, null |
  | pendiente_pago | aprobado | 920000 | true | false, pendiente_pago, null |
  | pendiente_pago | aprobado | 900000 | false | true, pendiente_pago, monto_distinto |
  | cancelado | aprobado | 920000 | false | true, cancelado, pago_en_pedido_cancelado |
  | pagado | rechazado | 920000 | false | true, pagado, null |
  | pendiente_pago | rechazado | 920000 | false | true, pendiente_pago, null |
  | pendiente_pago | pendiente | 920000 | false | true, pendiente_pago, null |

  `pagos.test.mjs`: una firma válida da `valida: true` y una alterada `false`; `elegirConector({ PAGOS_MODO: 'simulado', ENTORNO: 'produccion' })` lanza `modo_simulado_en_produccion`; `{ PAGOS_MODO: 'otro' }` lanza `pagos_modo_invalido`.
  `compartido.test.mjs`: cada archivo de `_shared/` es idéntico byte a byte a su original en `lib/`.
- [ ] **Step 2–4:** FAIL → implementar (y correr `copiar-compartido.sh`) → PASS
- [ ] **Step 5:** Commit `sillones: lógica de pedido y conector simulado`

### Task 11: Funciones del servidor, página de gracias y recorrido de pago

**Files:**
- Create: `sillones/supabase/functions/crear-pago/index.js`, `sillones/supabase/functions/webhook-pago/index.js`, `sillones/supabase/functions/estado-pedido/index.js`, `sillones/supabase/functions/_shared/email.mjs`, `sillones/dev/pago-simulado.html`, `sillones/gracias.html`, `sillones/js/gracias.mjs`; modificar `sillones/js/checkout.mjs`
- Test: `sillones/tests/e2e-pago.js`

**Interfaces:**
- Consumes: Task 10 (todo), Task 9 (`validarCliente`), Task 4 (tablas).
- Produces:
  - `POST crear-pago` con body `{ items, cliente, entrega, medio, totalVisto }`:
    - Valida al cliente y recalcula el pedido.
    - Si `total !== totalVisto`, responde **409** `{ error: 'precio_cambio', total }` sin crear nada.
    - Si todo está bien, inserta el pedido `pendiente_pago` con su `token_consulta` aleatorio.
    - Con tarjeta, llama a `conector.crearPago` y responde `{ numero, token, urlPago }`. Con transferencia responde `{ numero, token, cbuAlias, total }` y manda el email "pendiente de pago".
    - Errores de negocio: 400 `{ error: codigo }`.
  - `POST webhook-pago`:
    - Llama a `verificarNotificacion`; si no es válida, responde 401.
    - En una transacción: inserta en `eventos_pago` (si choca el `evento_id` único, entonces `yaProcesado`), lee el pedido por `pago_ref`, aplica `aplicarNotificacion` y actualiza `estado`/`alerta`.
    - Cuando pasa a `pagado`, manda email al cliente y aviso al comercio.
    - Siempre responde 200 a avisos válidos, así el proveedor no reintenta para siempre.
  - `GET estado-pedido?numero=&token=` → `{ estado, total, medio }`. Si el token no coincide: 404.
  - `GET estado-pedido?salud=1` → `{ entorno, pagosModo }` (sin datos de pedidos), para la verificación de publicación de Task 17.
  - `email.mjs`: `enviarEmail({ para, asunto, html }) -> Promise<void>`. Fuera de producción solo hace `console.log`. En producción usa el proveedor que defina quien construya, con la clave en los secretos.
  - `gracias.html?numero=&token=` consulta `estado-pedido` cada 3 s durante 60 s como máximo. Según el resultado muestra:
    - `pagado`: "¡Pago aprobado! Pedido #N".
    - Rechazo: "El pago no se aprobó", con un botón para reintentar que vuelve al checkout con el carrito intacto.
    - Si pasan los 60 s sin novedad: "Estamos confirmando tu pago. Te avisamos por email".
    - Transferencia: CBU/alias y total.
  - `dev/pago-simulado.html`: botones Aprobar, Rechazar, Pendiente y "Aprobar dos veces". Firma con el secreto de desarrollo, avisa al webhook y vuelve a `ret`.
  - El checkout, ante un 409, muestra "El precio cambió: ahora es $X" y pide confirmar de nuevo.
- Variables de entorno de las funciones: `ENTORNO` (`desarrollo`|`produccion`), `PAGOS_MODO`, `SIMULADO_SECRETO`, `SITIO_URL`, `SUPABASE_SERVICE_ROLE_KEY` (la pone Supabase).

- [ ] **Step 1: Prueba que falla** — `tests/e2e-pago.js` corre solo si está la variable `SUPABASE_URL` (si no, imprime "omitido: sin Supabase de desarrollo" y sale con 0). Contra `dem-tienda-dev` con `PAGOS_MODO=simulado` y el catálogo demo cargado:
  - compra con tarjeta → Aprobar → gracias muestra "Pago aprobado" y el pedido queda `pagado` en la base;
  - "Aprobar dos veces" → una sola fila en `eventos_pago` con ese `evento_id` y el pedido `pagado`;
  - Rechazar → "no se aprobó" y el pedido sigue `pendiente_pago`;
  - **crear-pago responde 409 precio_cambio** si se cambia el precio en la base entre la carga del checkout y el pago;
  - con el webhook sin llamar (cerrando la pantalla simulada sin elegir), al cabo de 60 s gracias muestra "Estamos confirmando tu pago".
- [ ] **Step 2:** desplegar las funciones en `dem-tienda-dev` (herramienta `deploy_edge_function`) y correr → FAIL
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** redesplegar y correr → PASS. También correr `node --test "sillones/tests/*.test.mjs"` → PASS.
- [ ] **Step 5:** Commit `sillones: funciones de pedido y pago, página de gracias`

### Task 12: Botón de arrepentimiento

**Files:**
- Create: `sillones/lib/arrepentimiento.mjs`, `sillones/arrepentimiento.html`, `sillones/js/arrepentimiento-pagina.mjs`, `sillones/supabase/functions/arrepentimiento/index.js`
- Test: `sillones/tests/arrepentimiento.test.mjs`, `tests/e2e.js` (sección "Arrepentimiento", en modo demo)

**Interfaces:**
- Produces:
  - `evaluarArrepentimiento(pedido: { estado, entregadoEn|null, creadoEn }, hoy: Date) -> { acepta: boolean, fueraDePlazo: boolean, motivo: null|'ya_cancelado' }`. **Nunca rechaza por plazo:** acepta y marca `fueraDePlazo` si pasaron más de 10 días corridos desde `entregadoEn` (o desde `creadoEn` si no se entregó). Si el estado es `cancelado` o `arrepentido`, devuelve `acepta: false, motivo: 'ya_cancelado'`.
  - `generarCodigo() -> string` con el formato `/^ARR-[A-Z0-9]{6}$/`.
  - `POST arrepentimiento { numero, email, motivo? }`. Si el email coincide con el del pedido: inserta en `arrepentimientos`, pasa el pedido a `arrepentido`, manda el email con el código al cliente y avisa al comercio. Responde `{ codigo }`. Si no coincide: 404 genérico ("No encontramos un pedido con esos datos"), sin revelar si el número existe.
  - La página es un formulario de número de pedido + email, sin login, y muestra el código.
- [ ] **Step 1: Pruebas que fallan** — entregado hace 5 días → `{ acepta: true, fueraDePlazo: false }`; hace 11 días → `fueraDePlazo: true`; cancelado → `ya_cancelado`; el código cumple la expresión regular. e2e en demo: el formulario muestra un código `ARR-`.
- [ ] **Step 2–4:** FAIL → implementar (correr `copiar-compartido.sh`) → PASS
- [ ] **Step 5:** Commit `sillones: botón de arrepentimiento`

---

## Etapa 4 — Panel de administración

### Task 13: Panel — acceso y productos

**Files:**
- Create: `sillones/admin/index.html`, `sillones/assets/css/admin.css`, `sillones/js/admin/app.mjs`, `sillones/js/admin/productos.mjs`, `sillones/lib/modelos-admin.mjs`
- Test: `sillones/tests/modelos-admin.test.mjs`, `sillones/tests/e2e-admin.js` (corre solo con `SUPABASE_URL` y `ADMIN_EMAIL`/`ADMIN_CLAVE` de un usuario de prueba)

**Interfaces:**
- Produces:
  - `slugify(nombre) -> string`: `'Sofá Roma 3 cuerpos Símil Cuero'` → `'sofa-roma-3-cuerpos-simil-cuero'`.
  - `validarParaPublicar(modelo) -> string[]` con errores de `'sin_foto'|'sin_opciones'|'sin_precio'|'sin_telas'`. El botón Publicar queda deshabilitado y muestra los errores en lenguaje simple ("Falta al menos una foto").
  - `duplicarModelo(modelo) -> Modelo`: sin `id`, con `nombre + ' (copia)'`, `slug + '-copia'` y `publicado: false`. Copia opciones y telas; las fotos no.
  - Login con email y contraseña de Supabase Auth. Los usuarios los crea a mano quien administra Supabase. Sin sesión, solo se ve el login.
  - Rutas: `#productos` (lista con buscador y estado publicado/oculto), `#producto/<id>` (formulario de datos generales, opciones de cuerpos en tabla editable, telas, combinaciones a desactivar, orientación y a medida sí/no) y `#producto/nuevo`.
  - Todo se vende "a pedido" con el `plazoDias` del modelo. El stock por combinación queda fuera de esta versión (el spec lo deja opcional).
  - Guardar muestra "Guardado ✓". Si se sale con cambios sin guardar, pide confirmación.
- [ ] **Step 1: Pruebas que fallan** — `slugify` con el ejemplo; `validarParaPublicar({ ...sofaRoma, fotos: [] })` incluye `'sin_foto'`; `duplicarModelo(sofaRoma)` tiene `publicado === false`, `slug === 'sofa-roma-copia'` y `fotos.length === 0`. e2e-admin: login, crear un modelo, ver que Publicar está deshabilitado sin foto, duplicar.
- [ ] **Step 2–4:** FAIL → implementar → PASS
- [ ] **Step 5:** Commit `sillones: panel — acceso y productos`

### Task 14: Panel — fotos

**Files:**
- Create: `sillones/js/admin/fotos.mjs`
- Test: `sillones/tests/e2e-admin.js` (sección "Fotos")

**Interfaces:**
- Consumes: `#producto/<id>` (Task 13); bucket `fotos` (Task 4).
- Produces:
  - `comprimirImagen(file: File, { maxLado = 2000, calidad = 0.85 } = {}) -> Promise<Blob>`: canvas a `image/webp`, conservando la proporción.
  - Subida de varias fotos a la vez (arrastrando o eligiéndolas) con progreso por foto, al path `modelos/<modeloId>/<uuid>.webp`.
  - Reordenar arrastrando (y con flechas arriba/abajo, para accesibilidad). Marcar portada (una sola). Asociar a una tela. Borrar con confirmación.
- [ ] **Step 1: Prueba que falla** — e2e-admin: subir 2 imágenes JPG de 4000 px de lado (generarlas en la prueba con canvas), comprobar que quedan 2 filas en `fotos`, que el archivo guardado mide ≤ 2000 px de lado y es webp, marcar la segunda como portada y que el catálogo público la muestre.
- [ ] **Step 2–4:** FAIL → implementar → PASS
- [ ] **Step 5:** Commit `sillones: panel — fotos`

### Task 15: Panel — pedidos, consultas, envíos y contenido

**Files:**
- Create: `sillones/js/admin/pedidos.mjs`, `sillones/js/admin/consultas.mjs`, `sillones/js/admin/envios.mjs`, `sillones/js/admin/contenido.mjs`
- Test: `sillones/tests/e2e-admin.js` (secciones correspondientes)

**Interfaces:**
- Produces:
  - `#pedidos`: lista con filtros por estado y búsqueda por número, nombre o email. Los pedidos con `alerta` aparecen arriba con una marca roja y el texto de la alerta en lenguaje simple. `#pedido/<id>`: detalle y cambio de estado manual siguiendo `pendiente_pago → pagado → en_fabricacion → enviado → entregado`, más cancelado (con confirmación). Al pasar a `entregado` se guarda `entregado_en`. Un pedido arrepentido muestra el código y el recordatorio "Devolver el dinero desde el panel de Nave o por transferencia".
  - `#consultas`: bandeja con los estados `nueva | cotizada | ganada | perdida`, el detalle y un botón "Responder por WhatsApp".
  - `#envios`: tabla editable de zonas con validación (`cpDesde ≤ cpHasta`, sin solapamientos) y el interruptor de retiro.
  - `#contenido`: textos de Inicio y Quiénes somos, preguntas frecuentes (agregar, quitar, ordenar), WhatsApp, CBU/alias, legales, `descuento_transferencia_pct` y `cuotas_sin_interes`. Junto a las cuotas, el aviso fijo: **"Tiene que coincidir con lo configurado en Nave"**.
- [ ] **Step 1: Pruebas que fallan** — e2e-admin: un pedido creado con `e2e-pago` aparece en la lista; pasarlo a `entregado` guarda `entregado_en`; una zona solapada muestra un error y no se guarda; cambiar `cuotas_sin_interes` a 3 hace que la ficha pública diga "Hasta 3 cuotas sin interés".
- [ ] **Step 2–4:** FAIL → implementar → PASS
- [ ] **Step 5:** Commit `sillones: panel — pedidos, consultas, envíos y contenido`

---

## Etapa 5 — Nave y salida a producción

### Task 16: Conector Nave ⛔ bloqueado hasta tener la cuenta de comercio de DEM

**Files:**
- Create: `sillones/lib/pagos-nave.mjs`, `sillones/tests/fixtures/nave/*.json`
- Modify: `sillones/lib/pagos.mjs` (`elegirConector` devuelve `crearConectorNave(env)` con `PAGOS_MODO==='nave'`)
- Test: `sillones/tests/pagos-nave.test.mjs`

**Interfaces:**
- Consumes: la interfaz de conector de Task 10. Es la única pieza que cambia; nada más de la tienda se toca.
- Produces: `crearConectorNave({ ...credenciales de los secretos })` con `crearPago` y `verificarNotificacion` cumpliendo exactamente esa interfaz.
- Datos de entrada que hay que obtener de Nave (pedirlos por dentro, con la cuenta abierta), anotarlos en `sillones/README.md` y recién ahí escribir el código: endpoint y autenticación para crear un cobro, URL de retorno, cómo se firma o verifica el aviso de pago, campos de monto y referencia, identificador único de evento, y si la API expone las cuotas activas. Si las expone, agregar `obtenerCuotas() -> Promise<number>` al conector y usarlo en lugar de `cuotas_sin_interes` de la configuración.
- [ ] **Step 1: Pruebas que fallan** — `pagos-nave.test.mjs` con respuestas reales de Nave guardadas como fixtures (anonimizadas): `crearPago` arma el pedido con el monto en el formato de Nave y devuelve `urlPago`/`pagoRef`; `verificarNotificacion` acepta un aviso auténtico, rechaza uno con firma alterada y mapea los estados de Nave a `aprobado|rechazado|pendiente`.
- [ ] **Step 2–4:** FAIL → implementar → PASS
- [ ] **Step 5:** Commit `sillones: conector de pago Nave`

### Task 17: Verificación de publicación, prueba real y corte con Tiendanube

**Files:**
- Create: `sillones/tools/verificar-publicacion.mjs`, `sillones/README.md`
- Test: el propio `verificar-publicacion.mjs`

**Interfaces:**
- Produces: `node sillones/tools/verificar-publicacion.mjs` sale con código ≠ 0 si:
  - `config.js` está vacío (el sitio quedaría en demo);
  - la función `crear-pago` de producción responde con `ENTORNO !== 'produccion'` o con `PAGOS_MODO !== 'nave'` (lo consulta en `GET estado-pedido?salud=1`, que devuelve `{ entorno, pagosModo }`, definido en Task 11);
  - las páginas legales todavía tienen `[COMPLETAR`;
  - falta el QR de Data Fiscal.
- `README.md`: cómo correr las pruebas y cómo publicar, lo aprendido de Nave y el checklist de salida.
- [ ] **Step 1:** Escribir el script y verificar que hoy **falla** con la lista de pendientes.
- [ ] **Step 2: Checklist de salida (con la usuaria):**
  - textos legales y datos fiscales cargados;
  - proyecto Supabase de producción en plan pago (el gratuito se pausa) y funciones desplegadas;
  - URLs de retorno y aviso registradas en Nave con el dominio final;
  - catálogo completo cargado en el panel.
- [ ] **Step 3: Prueba real controlada:** producto oculto de monto mínimo, pagado con una tarjeta del equipo. Verificar que el pedido queda `pagado`, que llegan los dos emails y que el aviso de Nave se registró una vez. Después devolver el dinero desde el panel de Nave.
- [ ] **Step 4:** `verificar-publicacion.mjs` → sale con 0.
- [ ] **Step 5: Corte:** cerrar la tienda de Tiendanube, poner el aviso con el link a la tienda nueva y terminar allí los pedidos en curso.
- [ ] **Step 6:** Commit `sillones: verificación de publicación y README`
