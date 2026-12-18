# Catálogos digitales de Multi Ideas SV

## Crear y entregar un catálogo

1. Abrí **Catálogos digitales** en el menú de administración o entrá por `/admin/catalogos/`. Iniciá sesión con la cuenta de Google administradora.
2. Elegí **Nuevo**, escribí el nombre y pulsá **Guardar borrador**. Esto reserva una dirección permanente aunque todavía falten las imágenes.
3. Pegá un enlace de archivo de Drive por línea y pulsá **Agregar páginas**. Cada imagen debe tener permiso de lectura para cualquier persona con el enlace. También podés elegir **Subir a mi Drive** y confirmar el lote. El editor usa la sesión del panel y ordena las imágenes por nombre. En la primera subida se crea la carpeta `catalogos` dentro de la carpeta de Multi Ideas SV en Drive y una subcarpeta por catálogo. La subcarpeta mantiene el nombre inicial y un identificador estable aunque cambies el título.
4. Ordená con las flechas. La primera página es la portada. Para ocupar toda la hoja sin márgenes, diseñá en proporción 17:22, por ejemplo 1700 × 2200 píxeles. El visor conserva completa cada imagen. Hay espacio para 100 páginas.
5. Probá **Vista previa**, guardá y publicá. Copiá el enlace y abrilo en una ventana privada antes de entregarlo. Si alguna imagen falla, comprobá en Drive los permisos del archivo y usá **Reintentar**. El administrador podría tener acceso a un archivo privado que el cliente no puede ver.
6. **Guardar cambios** actualiza el catálogo publicado en la misma dirección. **Retirar publicación** lo vuelve a guardar como borrador y desactiva futuras consultas públicas. Al republicarlo se conserva el enlace.
7. Para suspender el servicio de un cliente, elegí su catálogo publicado y pulsá **Deshabilitar enlace**. El acceso público se bloquea sin guardar ediciones pendientes ni eliminar páginas. Guardar cambios no levanta la suspensión. **Habilitar enlace** devuelve el acceso en la dirección original si el catálogo sigue publicado.

Los archivos que se suben se comparten individualmente para lectura por enlace desde la subida, incluso en borrador. Retirar el catálogo, quitar páginas o descartar cambios no elimina los archivos ni revoca sus permisos de Drive. Si hace falta retirar también una imagen, cambiá su acceso en Drive. El enlace público se puede reenviar. No hay control de acceso por comprador.

## Lectura en el teléfono

Deslizá hacia la izquierda para avanzar o hacia la derecha para retroceder. También podés tocar los lados de la hoja o usar las flechas. Al ampliar, arrastrar mueve la página para leer los detalles. Salí del zoom para volver a hojear.

El visor pide a Drive imágenes adaptadas a la pantalla y reserva la versión de 2000 píxeles para el zoom. Una vez visible la página actual, prepara hasta dos páginas a cada lado, salvo cuando el navegador indica que se deben ahorrar datos. Los archivos originales y las direcciones de los catálogos no cambian.

## Puesta en servicio

- Publicar el sitio con las carpetas `admin/catalogos/` y `catalogo/`. El enlace `https://multiideassv.com/catalogo/?id=<identificador>` funciona como una página estática con parámetro en GitHub Pages. El build de Cloudflare y Firebase Hosting incluye el editor independiente y el visor. Mantiene fuera de `dist` las dos pantallas antiguas del panel.
- En el proyecto Firebase `sensunshopweb`, verificar el proveedor Google, el dominio autorizado y el permiso personalizado `admin: true` para la cuenta administradora. El editor verifica ese permiso con Firebase Auth. La contraseña local del panel antiguo no concede acceso.
- Aplicar el bloque `rules.catalogos` de `database.production.rules.json` a Realtime Database. Si se utiliza `firebase deploy --only database`, revisar primero las diferencias del archivo completo con las reglas activas, porque el comando publica todo el archivo. Solo un administrador puede listar y escribir catálogos. El visitante puede leer un registro publicado si conoce su identificador.
- Configurar `CATALOG_DRIVE_ENDPOINT` en `functions/.env` con la URL de ejecución del gestor de Drive del proyecto y desplegar con `firebase deploy --only functions:uploadCatalogPage`. La función exige una sesión de administrador y nunca entrega la credencial al gestor. El gestor compartido de Apps Script mantiene sus propios permisos y permite consultar archivos por carpeta. Usá solo imágenes destinadas a distribución pública.
- Se aceptan JPG, PNG y WebP. La aplicación no rechaza archivos por peso. Para respetar los [límites de transporte de Firebase](https://firebase.google.com/docs/functions/quotas), por encima de 28 MB o ante una respuesta HTTP 413 se guarda en Drive una copia WebP de hasta 3600 píxeles de lado mayor. El original local queda intacto. Para conservar el original de una imagen muy grande, subilo directamente a Drive y pegá su enlace.
- En Firebase se guardan título, publicación, revisión, fecha e identificadores de las imágenes. Drive sirve las imágenes, por lo que la disponibilidad depende de los permisos y de sus límites de uso. Para un catálogo de alto tráfico, comprobar la carga con el volumen esperado antes de vender disponibilidad garantizada.

## Verificación local

`npm run test:catalogos` prueba los enlaces, la paginación y la correspondencia entre reglas. Con el emulador local de Realtime Database activo, definir `FIREBASE_DATABASE_EMULATOR_HOST=127.0.0.1:9000` ajustando el puerto para ejecutar además la prueba de permisos en el espacio `demo-catalogos-test`. La prueba rechaza hosts externos.

`npm run test:cloudflare` reconstruye el sitio y verifica las rutas del editor y del visor con el runtime local.
