# Freno — diseño

**Estado:** aprobado en la conversación el 2026-12-22.

## Para qué
Cortar el reflejo de abrir apps del trabajo (Slack, Gmail, Teams) en vacaciones, con una sola
configuración, sin tocar notificaciones app por app ni el Enfoque del iPhone.

## Qué hace
- Se eligen las apps y la fecha de regreso una vez.
- Al abrir una de esas apps aparece una pausa: días que faltan, espera y "¿Qué venís a buscar?".
- "Nada, fue reflejo" suma una desconexión lograda. Está disponible sin esperar.
- "Es urgente" se habilita al terminar la espera, pide motivo y da 10 minutos.
- La espera crece por intento del día: 20, 40 y 60 segundos (tope).
- Resumen por día: intentos, entradas y motivos.
- Se apaga solo a las 00:00 de la fecha de regreso.
- Todo queda en el teléfono.

**No hace:** silenciar notificaciones, bloquear de verdad, distinguir cuentas dentro de Gmail.
**Sería un fracaso si:** ante una falla dejara al usuario sin poder entrar a una app, o si el pase
de 10 minutos volviera a disparar la pausa en bucle.

## Enfoques
1. **Atajos + web (elegido):** sirve ya, solo necesita el iPhone. No silencia notificaciones.
2. **App nativa (Screen Time API):** bloquea de verdad. Pide Mac, cuenta paga y permiso de Apple.

## Cómo (decisiones del que construye)
- La web escribe la regla y Atajos la aplica. La regla es `freno.txt` en la carpeta de Atajos:
  `{"pase":AAAAMMDDHHmm,"vuelta":AAAAMMDDHHmm}`, en hora local.
- La automatización abre la web solo si `ahora > pase` y `ahora < vuelta`.
  Así el pase no genera bucle y el freno vence sin que la web intervenga.
- La web escribe con `shortcuts://x-callback-url/run-shortcut` sobre el atajo "Freno regla", y con
  `x-success` abre la app elegida. Si no se abre sola, el pase igual vale.
- La automatización pasa `?vuelta=`. Si Safari borró los datos del sitio, la fecha se recupera.
- Un intento cerrado sin responder cuenta como "no entró".
- Service worker propio: el de la raíz es "primero la caché" y serviría versiones viejas.
