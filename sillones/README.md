# Tienda online DEM (sillones)

## Qué es

Tienda propia de DEM — Hogar, deco y confort para vender sillones, con catálogo configurable, ficha con "¿entra en mi living?", consultas a medida, checkout con Nave y panel de administración. Reemplaza a Tiendanube.

Es un sitio estático (HTML, CSS y módulos JS `.mjs`, sin framework ni `package.json`) que lee datos de Supabase (base, fotos, login del panel). La lógica de dinero vive en `lib/*.mjs`, se prueba con Node y se comparte con las funciones del servidor (`supabase/functions`). El servidor recalcula todo precio antes de cobrar: el navegador nunca define el monto.

## Cómo probar

Desde la raíz del repo:

```
node --test "sillones/tests/*.test.mjs"     # lógica (las comillas son obligatorias)
node sillones/tests/e2e.js                  # recorrido en iPhone simulado, modo demo
node sillones/tests/e2e-admin.js            # panel de administración, modo demo
node sillones/tests/e2e-pago-local.js       # pago completo con funciones simuladas en memoria, sin Supabase
```

Los recorridos usan Playwright y levantan su propio servidor en `http://localhost:8130` (también se puede usar `sillones/tools/servir.sh`).

`tests/e2e-pago.js` corre contra un Supabase de desarrollo y solo actúa con variables de entorno: `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY`. Sin `SUPABASE_URL` imprime "omitido" y sale con 0. Los requisitos del proyecto están en el encabezado del archivo. `e2e-admin.js` tiene una sección Supabase extra con `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `ADMIN_EMAIL` y `ADMIN_CLAVE`.

## Modo demo

Con `supabaseUrl` vacío en `config.js` el sitio corre con los datos de `demo/catalogo.json`, sin servidor. También se activa con `?demo=1` en la URL (se recuerda en la sesión). Con `entorno: 'produccion'` el `?demo=1` se ignora: el demo solo queda si `supabaseUrl` está vacío.

## Cómo publicar

1. **Sitio**: GitHub Pages, servido bajo `/sillones/`. Completar `config.js` con `supabaseUrl`, `supabaseAnonKey` (la clave pública) y `entorno: 'produccion'`. Las claves secretas nunca van en archivos del sitio.
2. **Supabase**: crear el proyecto (en plan pago, ver Pendientes), aplicar `supabase/migrations/0001_esquema.sql` y desactivar los registros públicos de Auth. Crear el usuario del panel y registrarlo: `insert into public.admins (user_id) values ('<id del usuario en auth.users>');`.
3. **Funciones**: correr `sillones/tools/copiar-compartido.sh` (copia `lib/` a `supabase/functions/_shared/`) y desplegar `crear-pago`, `webhook-pago`, `estado-pedido`, `arrepentimiento` y `consulta-a-medida`. `webhook-pago` se despliega **sin verificación de JWT** (`verify_jwt = false`): el proveedor no manda la clave de Supabase y la autenticidad la da la firma. Ya está fijado en `supabase/config.toml` (`[functions.webhook-pago]`), que la CLI lee si se despliega desde `sillones/` (`cd sillones && supabase functions deploy webhook-pago`); si se despliega de otra forma, usar `--no-verify-jwt`.
4. **Secretos de las funciones**: `ENTORNO` (`produccion`), `PAGOS_MODO` (`nave`), `SITIO_URL` (URL pública del sitio), `EMAIL_API_KEY` y `EMAIL_REMITENTE` (email con Resend, ver abajo) y `EMAIL_COMERCIO` (opcional: recibe los avisos de pedidos y las respuestas de los clientes). `SIMULADO_SECRETO` y `SIMULADO_URL_PANTALLA` solo existen con `PAGOS_MODO=simulado`, que **nunca** funciona con `ENTORNO=produccion`. `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los pone Supabase.
   - **Email (Resend)**: crear la cuenta en resend.com, verificar el dominio de DEM (Resend da los registros DNS: SPF, DKIM), crear una API key con permiso *Sending access* y cargarla como `EMAIL_API_KEY`. `EMAIL_REMITENTE` usa ese dominio, p. ej. `DEM <pedidos@dominio-de-dem>`. Con clave y remitente el email sale de verdad en cualquier `ENTORNO` (sirve para probar en desarrollo); sin ellos, en desarrollo solo se registra en los logs y en producción no sale y `estado-pedido?salud=1` informa `email: false`. Sin dominio verificado, Resend solo permite mandar desde `onboarding@resend.dev` al email del dueño de la cuenta.
5. **Verificar**: `node sillones/tools/verificar-publicacion.mjs` lista lo que falta con ✓/✗ y sale con 1 si algo falla. Usa `supabaseUrl` y `supabaseAnonKey` de `config.js`; se pueden reemplazar con `--supabase-url`, `--anon-key` y `--url-funciones <base>` (la base incluye `/functions/v1`). Las consultas a las funciones y a la base mandan `apikey` y `Authorization: Bearer <anon>`, igual que el sitio, así que `estado-pedido` puede quedar con la verificación de JWT por defecto. Controla:
   - `config.js` con URL, clave y `entorno: 'produccion'`;
   - `estado-pedido?salud=1` responde `entorno: produccion`, `pagosModo: nave` y `email: true`;
   - ningún `.html` (legales incluidos) con `[COMPLETAR`;
   - QR de Data Fiscal: con `supabaseUrl` cargado, lee la fila `legales` de la tabla `config` (`GET <supabaseUrl>/rest/v1/config`, lectura pública) y exige `dataFiscalQr` y `dataFiscalUrl` sin vacíos ni `[COMPLETAR`. Si el QR es una URL (p. ej. la pública de Storage) se acepta; si es una ruta relativa (p. ej. `assets/img/data-fiscal.png`), el archivo debe existir bajo `sillones/`. Con `supabaseUrl` vacío usa `config.legales` de `demo/catalogo.json`. Esos datos se cargan en el panel (Contenido, legales);
   - conector Nave implementado: `elegirConector` de `lib/pagos.mjs` no lanza con `PAGOS_MODO=nave`.

## Nave

Lo que sabemos:

- Las cuotas las define y configura Nave; la tienda solo muestra "Hasta N cuotas sin interés" (N viene de `cuotas_sin_interes` en la configuración) y nunca un importe por cuota.
- Falta abrir la cuenta de Nave, y todavía no hay documentación de su API.
- Nave no tiene sandbox: en desarrollo se usa el conector `simulado` (`lib/pagos.mjs`, pantalla en `dev/pago-simulado.html`) y antes de abrir se hace una prueba real controlada.

Pendiente (Task 16, bloqueada): implementar el conector `nave` en `lib/pagos.mjs` (hoy `elegirConector` lanza `nave_no_configurado`): crear pago, verificar la firma del aviso y registrar en Nave las URLs de retorno y de aviso (`webhook-pago`) con el dominio final. Después, `copiar-compartido.sh` y volver a desplegar.

## Pendientes antes de salir

Bloquean la salida a producción:

- Cuenta de Nave y conector `nave` (Task 16).
- Proveedor de email: `emailConfigurado` en `lib/email.mjs` es siempre `false`; sin eso `estado-pedido?salud=1` informa `email: false` y la verificación falla.
- Supabase de producción en plan pago (el gratuito se pausa por inactividad).
- Textos legales, CUIT, razón social y QR de Data Fiscal.
- Dominio propio.
- Límite de pedidos por IP o similar (rate limiting) en `crear-pago`, consulta a medida y arrepentimiento: hoy no existe.
- Los pedidos pendientes nunca vencen: un pedido sin pagar queda pendiente para siempre.
- Email al cliente cuando se confirma una transferencia (o un pago marcado a mano en el panel): hoy el panel corre en el navegador y no manda emails, así que la dueña contacta al cliente por WhatsApp o email (los textos de la tienda dicen eso, sin prometer avisos automáticos). Con el proveedor de email, sumar una función solo para administradores (p. ej. `notificar-estado`) que el panel llame al pasar a pagado, en fabricación o enviado.

## Checklist de salida

Para la dueña de la tienda, en este orden. Lo termina cuando `node sillones/tools/verificar-publicacion.mjs` sale en verde.

- [ ] Cargué los textos legales (términos, privacidad, garantía) y los datos fiscales (razón social, CUIT, dirección y QR de Data Fiscal).
- [ ] El proyecto de Supabase de producción está en plan pago y las funciones están desplegadas.
- [ ] En Nave están registradas las URLs de retorno y de aviso con el dominio final.
- [ ] Cargué el catálogo completo en el panel.
- [ ] Prueba real controlada: creé en el panel un producto de monto mínimo, **publicado** y con la tilde "No listar en el catálogo ni en el inicio", y lo pagué con una tarjeta del equipo entrando por el link directo a su página (`producto.html?m=<slug>`). Un producto sin publicar no se puede comprar; uno no listado sí, pero no aparece en el catálogo ni en el inicio. Al terminar, lo despubliqué.
  - [ ] El pedido quedó `pagado`.
  - [ ] Llegaron los dos emails (cliente y comercio).
  - [ ] El aviso de Nave se registró una sola vez.
  - [ ] Devolví el dinero desde el panel de Nave.
- [ ] `node sillones/tools/verificar-publicacion.mjs` sale con código 0.
- [ ] Corte: cerré la tienda de Tiendanube, puse el aviso con el link a la tienda nueva y terminé allí los pedidos en curso.
