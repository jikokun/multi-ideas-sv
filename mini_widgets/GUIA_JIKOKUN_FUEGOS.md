# Fuegos de la Manada en OBS

Widget independiente alojado en `mini_widgets/jikokun_fuegos.html`. Incluye 12
animaciones, sonidos de respaldo incluidos, límites de rendimiento, ajustes por
evento y conexión opcional al WebSocket local de Streamer.bot. Al conectarse,
escucha `Kick.ChatMessage` y `Command.Triggered`, así acepta mensajes directos y
comandos registrados en Streamer.bot. Detecta `bum1` hasta `bum12` en cualquier
parte del mensaje, con o sin `!`, y usa el primer efecto encontrado. Un número
inmediato después del efecto define la ráfaga, limitado de 1 a 5 (por ejemplo,
`!bum1 5`). Se pueden combinar hasta tres efectos distintos por mensaje, por
ejemplo `!bun2 bum4 bum6` o `bum3 5 bum7 5`. Cada ráfaga llega hasta cinco.
`bum6` a `bum12` tienen un cooldown global de 30 segundos por efecto; `bum1` a
`bum5` no tienen cooldown. Las combinaciones y ráfagas con multiplicador ignoran
el límite de estallidos simultáneos y salen con 95 ms de separación; el máximo
de objetos en pantalla sigue aplicando.

## Añadirlo como fuente de navegador

1. Abrí la página del widget y configurá los efectos que querés usar.
2. En **Guardar / exportar**, elegí **Copiar URL OBS**.
3. En OBS agregá una **Fuente de navegador**, pegá la URL y usá 1920 × 1080.
4. Activá el control de audio de la fuente si querés escuchar sus efectos.

La URL usa `overlay=1` y es transparente. Para una prueba sin Streamer.bot,
**Vista transparente** abre una demo de los efectos. Los ajustes incluidos en la
URL se actualizan al volver a copiarla desde el panel.

## Streamer.bot

El overlay se conecta al WebSocket de `127.0.0.1` con el puerto configurado en el
panel (8080 por defecto). Activá el servidor WebSocket en Streamer.bot y mantené
el puerto accesible solo desde la PC local; no lo expongás a Internet. Si el
servidor requiere autenticación, revisá la compatibilidad del overlay antes de
usarlo: la contraseña no se guarda en la URL OBS.

En Streamer.bot, confirmá que Kick esté conectado y que el servidor WebSocket
esté activo. El chat de Kick puede tener retrasos propios en la entrega de
eventos a Streamer.bot. Para simular desde la sección Commands, registrá los
comandos `!bum1` a `!bum12`; el widget escucha el evento `Command.Triggered`.

## Enlace público

`https://multiideassv.com/mini_widgets/jikokun_fuegos.html`

El enlace queda activo después de publicar la actualización del sitio.
