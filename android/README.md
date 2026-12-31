# CD Sallac · Android
Versión 1.0.2. Tesorería integrada: los apoyos económicos y los patrocinios entregados se reflejan automáticamente en el portal. Lanzador Android que abre el portal oficial mediante Custom Tabs del navegador compatible; si falla, abre el navegador estándar y ofrece botones de recuperación. Se eliminó la actividad TWA anterior para evitar fallos de inicio y bucles de apertura. No utiliza WebView ni intercepta credenciales: el navegador administra autenticación, sesión, descargas y selección de archivos. No incluye base de datos local ni operaciones financieras independientes. Se requiere internet.

- Paquete: pe.clubdeportivosallac.pchirhua (mismo paquete y certificado de producción).
- URL: https://clubdeportivosallac-pchirhua.nl0.net/
- Android 7.0 (API 24) o superior; navegador actualizado.
- Desarrollado por Brayan Cruz.
- Compilación: JDK 17, Gradle 8.13, Android SDK/API 36 y Build Tools 36.0.0, o workflow de GitHub Actions.
- El APK de CI se entrega sin firmar; firmar localmente con la clave de lanzamiento privada del club. El archivo de firma nunca se publica.
- Pruebas: CI compila release, verifica lint/zipalign, instala debug en emulador Android y comprueba apertura sin cierres; la firma real se verifica localmente. Las pruebas de servidor verifican permisos, clave privada, movimientos, archivos y copias de seguridad con datos aislados.
- Instalar la nueva versión sobre la anterior; el código de versión aumentó a 3. Si el navegador no está instalado, se muestra una alternativa. Requiere iniciar sesión con la cuenta autorizada y desbloquear el área privada como en la web.
