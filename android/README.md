# CD Sallac · Android
Aplicación Trusted Web Activity (TWA) que abre el portal oficial del club en el navegador compatible del dispositivo, usando su sesión y mecanismos de seguridad. No incluye base de datos local, credenciales, ni operaciones financieras independientes. Sin una conexión a internet no se puede registrar información.

- Paquete: pe.clubdeportivosallac.pchirhua
- URL: https://clubdeportivosallac-pchirhua.nl0.net/
- Android: 7.0 (API 24) o superior; navegador compatible con TWA
- Desarrollado por Brayan Cruz.
- Para compilar, usar JDK 17, Gradle 8.13, Android SDK/API 36 y Build Tools 36.0.0, o ejecutar el workflow de GitHub Actions.
- El APK de CI se entrega sin firmar; firmar localmente con la clave de lanzamiento privada del club, nunca con clave de depuración. El archivo assetlinks.json del servidor debe contener la huella SHA-256 de ese certificado.
- Validar con apksigner verify --verbose --print-certs y probar inicio de sesión, archivos, Excel y respaldos en un dispositivo Android real antes de publicar en una tienda.
