# Freno

Una pausa antes de abrir Slack, Gmail o Teams cuando estás de vacaciones. Se configura una vez y se
apaga sola el día que volvés. No tiene servidor ni cuenta: todo queda en el teléfono.

## Cómo funciona

1. Una automatización de **Atajos** detecta que abriste una app del trabajo y lee `freno.txt`.
2. Si no hay un pase vigente y todavía no volviste, abre esta página.
3. La página te hace esperar (20, 40 y 60 segundos según el intento del día) y pregunta a qué venís.
4. Si es urgente, el atajo **Freno regla** guarda un pase de 10 minutos y abre la app.

La configuración está paso a paso dentro de la app. Abrila en **Safari** y no la agregues a la
pantalla de inicio: iOS guarda los datos de esa versión por separado y el resumen quedaría vacío.

## Límites

- Las notificaciones siguen llegando. Silenciarlas pide una app nativa.
- Es fricción, no un candado: se puede desactivar desde Atajos.
- Gmail se frena entero, también para tu cuenta personal.
- Safari puede borrar los datos de un sitio que no usás por varios días. El freno sigue
  funcionando, porque la regla vive en Atajos, pero se pierde el historial.

## Si algo no anda

- **No aparece la pausa:** revisá que la automatización diga "Ejecutar inmediatamente" y que exista
  `freno.txt` en la carpeta Atajos de iCloud Drive.
- **Vuelve a frenar después de elegir "Es urgente":** el atajo no está sobrescribiendo `freno.txt`.
  Si apareció un `freno 2.txt`, falta prender "Sobrescribir si existe".
- **Frena a cualquier hora o nunca:** el paso "Formatear fecha" tiene que dar 12 dígitos, sin "a. m.".

## Pruebas

```
node freno/tests/reglas.js
node freno/tests/e2e.js
```

Cubren la web. Los atajos se prueban en el iPhone.
