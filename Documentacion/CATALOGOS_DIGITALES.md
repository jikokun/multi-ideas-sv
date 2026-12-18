# Catálogos digitales de Multi Ideas SV

## Crear y entregar un catálogo

1. Abrí **Catálogos digitales** en el menú de administración o entrá por `/admin/catalogos/`. Iniciá sesión con la cuenta de Google administradora.
2. Elegí **Nuevo**, escribí el nombre y pulsá **Guardar borrador**. Esto reserva una dirección permanente aunque todavía falten las imágenes.
3. Pegá un enlace de archivo de Drive por línea y pulsá **Agregar páginas**. Cada imagen debe tener permiso de lectura para cualquier persona con el enlace. También podés elegir **Subir a mi Drive** y confirmar el lote con la misma cuenta. El editor ordena la subida por nombre de archivo y crea una carpeta por catálogo. Admite JPG, PNG y WebP de hasta 5 MB cada uno.
4. Ordená con las flechas. La primera página es la portada. Para ocupar toda la hoja sin márgenes, diseñá en proporción 17:22, por ejemplo 1700 × 2200 píxeles. El visor conserva completa cada imagen. Hay espacio para 100 páginas.
5. Probá **Vista previa**, guardá y publicá. Copiá el enlace y abrilo en una ventana privada antes de entregarlo. Si alguna imagen falla, comprobá en Drive los permisos del archivo y usá **Reintentar**. El administrador podría tener acceso a un archivo privado que el cliente no puede ver.
6. **Guardar cambios** actualiza el catálogo publicado en la misma dirección. **Retirar publicación** lo vuelve a guardar como borrador y desactiva futuras consultas públicas. Al republicarlo se conserva el enlace.

Los archivos que se suben se comparten individualmente para lectura por enlace desde la subida, incluso en borrador. Retirar el catálogo, quitar páginas o descartar cambios no elimina los archivos ni revoca sus permisos de Drive. Si hace falta retirar también una imagen, cambiá su acceso en Drive. El enlace público se puede reenviar. No hay control de acceso por comprador.

## Puesta en servicio

- Publicar el sitio con las carpetas `admin/catalogos/` y `catalogo/`. El enlace `https://multiideassv.com/catalogo/?id=<identificador>` funciona como una página estática con parámetro en GitHub Pages. El build de Cloudflare y Firebase Hosting incluye el editor independiente y el visor. Mantiene fuera de `dist` las dos pantallas antiguas del panel.
- En el proyecto Firebase `sensunshopweb`, verificar el proveedor Google, el dominio autorizado y el permiso personalizado `admin: true` para la cuenta administradora. El editor verifica ese permiso con Firebase Auth. La contraseña local del panel antiguo no concede acceso.
- Aplicar el bloque `rules.catalogos` de `database.production.rules.json` a Realtime Database. Si se utiliza `firebase deploy --only database`, revisar primero las diferencias del archivo completo con las reglas activas, porque el comando publica todo el archivo. Solo un administrador puede listar y escribir catálogos. El visitante puede leer un registro publicado si conoce su identificador.
- Para subir desde el equipo, habilitar Google Drive API en el proyecto de Google Cloud del inicio de sesión y permitir [el alcance drive.file](https://developers.google.com/workspace/drive/api/guides/api-specific-auth). La [subida multipart](https://developers.google.com/workspace/drive/api/guides/manage-uploads) utiliza el permiso de Google solicitado al confirmar. El token queda en memoria durante el lote. Pegar enlaces existentes funciona independientemente de esta autorización.
- En Firebase se guardan título, publicación, revisión, fecha e identificadores de las imágenes. Drive sirve las imágenes, por lo que la disponibilidad depende de los permisos y de sus límites de uso. Para un catálogo de alto tráfico, comprobar la carga con el volumen esperado antes de vender disponibilidad garantizada.

## Verificación local

`npm run test:catalogos` prueba los enlaces, la paginación y la correspondencia entre reglas. Con el emulador local de Realtime Database activo, definir `FIREBASE_DATABASE_EMULATOR_HOST=127.0.0.1:9000` ajustando el puerto para ejecutar además la prueba de permisos en el espacio `demo-catalogos-test`. La prueba rechaza hosts externos.

`npm run test:cloudflare` reconstruye el sitio y verifica las rutas del editor y del visor con el runtime local.
