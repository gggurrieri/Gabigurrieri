# Tienda online de sillones — Diseño

Fecha: 2026-12-14 · Estado: aprobado en conversación, pendiente de revisión del documento

## Intención

Una tienda online **nueva y propia** para vender sillones (sofás, esquineros, sillones individuales),
que reemplace o supere a la tienda actual en Tiendanube de DEM — Hogar, deco y confort
(`demdecohogar.mitiendanube.com`). La tienda actual es una plantilla estándar: lista de productos sin
cuotas visibles, sin ordenamiento, con fotos inconsistentes y sin información de envío o medidas
clara. La nueva tiene que **diferenciarse** (que no se vea "como todas") y **vender más online**,
cobrando con tarjeta de crédito en cuotas.

La dueña del proyecto es Analista de Producto en Nave Negocios. Nave es el medio de cobro elegido, y
la tienda funciona además como caso de uso real del producto de Nave desde el lado del comercio.

## Marca

La tienda es para **DEM — Hogar, deco y confort**: mismo nombre y mismo logo (círculo con "DEM" y
el dibujo de un sofá). El diseño visual parte de esa identidad: blanco/negro con tipografía serif
para títulos, y la tienda debe verse como la evolución de la marca, no como otra.

## Cobro con Nave: lo que ya se sabe

- **Las cuotas se configuran en la cuenta de DEM en Nave**, no en la tienda. Nave es la fuente de
  verdad. La tienda no inventa planes: muestra los que Nave tiene activos. Si la API de Nave permite
  consultarlos, se leen de ahí. Si no, el panel tiene un campo "cuotas sin interés activas en Nave"
  con el aviso de que debe coincidir con la configuración de Nave, y la ficha de producto dice
  "Hasta X cuotas sin interés" (sin prometer importes que Nave podría calcular distinto).
- **DEM todavía no tiene cuenta de comercio en Nave: hay que abrirla.** Es un bloqueante para salir a
  vender, no para construir. La tienda se arma con el cobro detrás de una pieza intercambiable
  ("conector de pago"), de modo que todo lo demás se pueda desarrollar y probar antes de tener las
  credenciales.
- **Nave no tiene sandbox (entorno de pruebas).** Por eso:
  - durante el desarrollo, el conector de pago tiene un **modo simulado** que imita las respuestas
    de Nave (aprobado, rechazado, pendiente, webhook repetido, webhook que no llega);
  - antes de abrir al público se hace una **prueba real controlada**: un producto oculto de monto
    mínimo, pagado con una tarjeta real del equipo y devuelto después desde el panel de Nave;
  - el modo simulado nunca puede estar activo en el sitio publicado (se verifica al publicar).

## Reemplazo de Tiendanube

- La tienda nueva **reemplaza** a la de Tiendanube; no conviven vendiendo al mismo tiempo, así que no
  hay sincronización de stock entre ambas.
- **El catálogo se carga de cero** desde el panel nuevo: no hay importación desde Tiendanube. El
  panel tiene que hacer cómoda la carga inicial de muchos productos (subir varias fotos de una vez,
  duplicar un producto para crear otro parecido).
- Corte (decisión de Claude): la tienda de Tiendanube sigue abierta hasta que la nueva esté
  cargada y haya pasado la prueba real de cobro; ese día se cierra Tiendanube y su página de inicio
  pasa a mostrar un aviso con link a la tienda nueva. Pedidos que estén en curso en Tiendanube se
  terminan de gestionar allí.

## Objetivos

- Catálogo de sillones con fotos subidas por el comercio desde un panel propio.
- Cobro online con tarjeta de crédito (en cuotas) a través de Nave, más transferencia con descuento.
- Secciones pedidas: **Productos** y **Quiénes somos**.
- Una ficha de producto que resuelva las dudas que frenan la compra de un mueble caro: medidas,
  telas, plazo y costo de envío.
- Cumplir los requisitos legales de venta online en Argentina.

## No objetivos (fuera de esta etapa)

- Realidad aumentada ("ver el sillón en tu casa con la cámara").
- Cuentas de cliente / login de compradores (se compra como invitado).
- Reseñas de clientes.
- Facturación electrónica automática (el comercio factura por fuera, como hoy).
- Marketplace o múltiples vendedores.

## Antiobjetivos (cosas que harían fracasar el proyecto aunque "funcione")

- Que cargar o editar un sillón sea más difícil que en el panel de Tiendanube: lo usa gente no
  técnica en el día a día.
- Que el precio que ve el cliente en el listado no sea el que paga en el checkout (variantes de tela
  más caras ocultas, cuotas que no coinciden).
- Que un pago aprobado en Nave no quede registrado como pedido pagado, o que un pedido figure pagado
  sin que el pago se haya acreditado.
- Que la tienda se vea como una plantilla genérica.

## Restricciones

- **Moneda y mercado:** pesos argentinos, clientes en Argentina, mayoría desde el celular
  (mobile-first).
- **Medio de pago:** Nave (checkout / link de pago con tarjeta y cuotas). Requiere una cuenta de
  comercio en Nave con credenciales de API; las claves secretas nunca van en el navegador.
- **Legales Argentina:** Botón de Arrepentimiento visible (Res. 424/2020), link a Defensa del
  Consumidor, QR de Data Fiscal (ARCA), términos y condiciones y política de privacidad.
- **Repositorio:** vive como una carpeta nueva (`sillones/`) del repo `gabigurrieri`, siguiendo el
  estilo de las otras apps: HTML/CSS/JS sin framework pesado, publicable como sitio estático.
- **Operación:** el panel de administración lo usa una persona no técnica (decisión tomada por
  Claude al no haber respuesta explícita: se diseña para el usuario menos técnico posible).

## Enfoques considerados

1. **Tiendanube con un tema a medida.** Pagos, envíos, stock y panel ya resueltos; Nave ya tiene
   integración con Tiendanube. Pero la "innovación" queda limitada a lo que permite el tema
   (el configurador de telas y el "¿entra en mi living?" son difíciles o imposibles), se sigue
   pagando la plataforma y no se cumple el pedido de "totalmente nueva".
2. **Sitio propio estático + Supabase + Nave (elegido).** Frente liviano como el resto del repo,
   Supabase para base de datos, fotos, login del panel y funciones del lado del servidor
   (crear el pago en Nave y recibir su confirmación). Libertad total de diseño y experiencia, costo
   de infraestructura bajo o nulo al inicio. A cambio, hay que construir el panel, el flujo de pedido
   y los legales.
3. **Framework completo (Next.js / Shopify Hydrogen) con servidor propio.** Más potencia de la que
   esta tienda necesita, rompe con el estilo del repo y suma mantenimiento.

**Elegido: 2**, por decisión de Claude (la usuaria habló de resultados, no de tecnología). Es el único
que permite la ficha de producto diferencial sin pagar una plataforma ni sumar un framework pesado.

## Diseño

### Sitio público

**Inicio**
- Foto grande de ambiente, promesa de valor (p. ej. "Sillones a medida, entrega en X días"),
  más vendidos, accesos a categorías, banda de confianza (cuotas, envío, garantía).

**Productos (catálogo)**
- Grilla mobile-first: foto, nombre, precio "desde", **precio en cuotas** y **precio por
  transferencia**. Badge de descuento cuando hay precio anterior.
- Filtros: tipo (sofá, esquinero, sillón), cantidad de cuerpos, material, rango de precio.
- Ordenar por: destacados, precio ascendente/descendente, novedades.
- Contador de resultados. Productos sin stock: se muestran como "A pedido" o "Agotado" según
  configure el comercio por producto.

**Ficha de producto** (el diferencial)
- Galería de fotos (ambiente + recorte), zoom.
- **Configurador** con las opciones que tenga cada modelo (no todos tienen todas):
  - **Cuerpos** (p. ej. 2 / 3 / 4): cambia precio y medidas.
  - **Tela y color**: cambia foto y precio (recargo por tela, ver "Opciones y precio").
  - **Orientación** (solo esquineros: izquierda / derecha, vista de frente): cambia el dibujo de
    medidas y la foto si hay; no cambia el precio.
  El precio, las cuotas, la foto y las medidas se actualizan al instante con cada elección.
- **Medidas** con dibujo acotado de la combinación elegida (ancho, profundidad, alto, alto de
  asiento; para esquineros, ambos lados y el lado del chaise según la orientación).
- **"¿Entra en mi living?":** el cliente ingresa el ancho y profundidad disponibles (y el ancho de
  puerta/ascensor) y la ficha le dice si entra la combinación elegida, con margen. Si no entra,
  sugiere la cantidad de cuerpos que sí entra o la opción "A medida".
- **"¿Lo querés a medida?"**: las medidas especiales **no se compran online, se cotizan.** Un
  formulario corto (medidas deseadas, tela/color de interés, código postal, nombre, teléfono/email,
  foto opcional del espacio) crea una **consulta** en el panel y ofrece seguir por WhatsApp con el
  mensaje precargado. El cliente ve "Te respondemos en 24/48 h hábiles".
- Plazo de fabricación/entrega y **costo de envío por código postal** (tabla de zonas cargada por el
  comercio).
- Cuotas detalladas y precio por transferencia.
- Botón "Agregar al carrito" y botón de **WhatsApp** con el producto y la variante precargados.

**Carrito y checkout (compra como invitado)**
- Datos de contacto y entrega, envío a domicilio o retiro.
- Medio de pago: tarjeta en cuotas (Nave) o transferencia con descuento (muestra CBU/alias y
  deja el pedido "pendiente de pago").
- Al pagar con tarjeta se redirige al checkout de Nave; al volver se muestra el resultado
  (aprobado / rechazado / pendiente). El estado real del pedido lo define la **notificación del
  servidor de Nave (webhook)**, no la vuelta del navegador.
- Email de confirmación al cliente y aviso al comercio.

**Quiénes somos**
- Historia, taller/fábrica, fotos reales de clientes, datos de contacto y showroom si existe.

**Siempre presentes**
- Botón flotante de WhatsApp.
- **Preguntas frecuentes:** envíos, plazos, garantía, cuidado de telas, cambios y devoluciones.
- Pie con legales: Botón de Arrepentimiento, Defensa del Consumidor, Data Fiscal, términos y
  privacidad.

### Panel de administración (privado, con login)

- **Productos:** crear/editar/ocultar; nombre, descripción, categoría, cuerpos, material, medidas,
  plazo de fabricación, destacados. Subir fotos arrastrando, reordenarlas, elegir portada.
- **Opciones del modelo:** qué cantidades de cuerpos ofrece (cada una con su precio base y sus
  medidas), qué telas/colores (cada tela con su recargo y foto opcional), si tiene orientación, y si
  acepta consulta "a medida". Stock o "a pedido" por combinación cuando haga falta; por defecto,
  todo "a pedido" con el plazo de fabricación del modelo.
- **Consultas a medida:** bandeja con estado (nueva, cotizada, ganada, perdida), datos del cliente
  y lo que pidió; botón para responder por WhatsApp.
- **Precios:** precio de lista, precio anterior (para el badge), descuento por transferencia
  (global, en %), cuotas sin interés activas (deben coincidir con lo configurado en Nave).
- **Envíos:** zonas por código postal con su costo y plazo; retiro sí/no.
- **Pedidos:** lista con estado (pendiente de pago, pagado, en fabricación, enviado, entregado,
  cancelado/arrepentido), detalle, cambio de estado manual, filtro y búsqueda.
- **Contenido:** textos de Inicio, Quiénes somos y Preguntas frecuentes; datos de contacto y
  WhatsApp.
- Validaciones pensadas para usuarios no técnicos: no se puede publicar un producto sin foto ni
  precio; avisos claros al guardar.

### Datos y servicios (decisión de Claude)

- **Supabase:** base de datos (productos, variantes, fotos, zonas de envío, pedidos, contenido),
  almacenamiento de fotos, login del panel, y funciones del lado del servidor para:
  - crear el pago en Nave con el total **recalculado en el servidor** (nunca confiar en el precio
    que manda el navegador);
  - recibir el webhook de Nave, verificarlo y marcar el pedido como pagado;
  - enviar los emails.
- **Sitio:** estático, en `sillones/` dentro del repo, publicable en GitHub Pages o similar.

### Casos borde a cubrir

- Pago aprobado pero el cliente cierra el navegador antes de volver: el webhook igual marca el
  pedido pagado y envía el email.
- Webhook repetido o fuera de orden: procesarlo una sola vez por pago.
- El precio o el stock cambian entre que se agrega al carrito y se paga: el servidor recalcula y
  avisa antes de cobrar.
- Variante sin foto propia: se usa la foto de portada del producto.
- Código postal fuera de zona: se ofrece retiro o consulta por WhatsApp, no se bloquea en silencio.
- Pedido arrepentido dentro de los 10 días: queda registrado desde el Botón de Arrepentimiento con
  código de trámite para el cliente.

### Opciones y precio (decisión de Claude, corregible)

- Precio = **precio base según cuerpos** + **recargo de la tela** (en $ por categoría de tela, p. ej.
  "Tela estándar $0", "Símil cuero +$80.000"). La orientación no suma.
- El listado muestra el precio "desde" (la combinación más barata) y lo dice ("Desde $…").
- El servidor recalcula el precio de la combinación al crear el pago; el navegador nunca define el
  precio.
- Las combinaciones son libres (cualquier cuerpo con cualquier tela del modelo); si un modelo tiene
  una combinación que no se fabrica, se puede desactivar desde el panel.

## Pendientes (a confirmar con la usuaria)

- Dominio propio.

## Decisiones tomadas por Claude tras la revisión (corregibles)

- **Devoluciones y arrepentimiento:** en esta etapa se devuelve el dinero **a mano** desde el panel
  de Nave (o por transferencia). La tienda solo registra el estado "arrepentido/cancelado", le da al
  cliente un código de trámite y le avisa al comercio. Reembolso automático por API: segunda etapa.
- **Legales y datos fiscales:** la tienda trae las páginas armadas como plantillas (términos,
  privacidad, garantía, arrepentimiento) y el comercio aporta el texto final, razón social, CUIT y QR
  de Data Fiscal. El checkout pide DNI/CUIT y tiene una casilla "Necesito factura A" con CUIT y
  condición frente al IVA.
- **Hosting:** mientras no haya dominio, se publica en GitHub Pages bajo `/sillones/`. El proyecto de
  Supabase en plan gratuito se pausa si no tiene uso; antes de salir a vender de verdad se pasa a
  plan pago o se usa un dominio y plan definitivos. Las URLs de retorno y webhook se registran en Nave
  recién con el dominio final.

## Queda en manos de quien construya

- Estructura de archivos dentro de `sillones/`, esquema exacto de tablas y nombres.
- Librerías puntuales (p. ej. para zoom de fotos o compresión de imágenes al subir).
- Proveedor de email transaccional.
- Diseño visual final, siguiendo la guía de diseño del repo (skill ui-ux-pro-max).
