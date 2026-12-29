# Club Deportivo Sallac · Pchirhua
Sistema web de transparencia, tesorería y gestión deportiva. Conserva el escudo y los colores originales azul marino/naranja. Interfaz web responsiva sin dependencias CDN.

## Módulos
- Tesorería: ingresos/egresos, monto unitario × cantidad, historial, filtros, balance por mes, impresión/PDF y enlace para compartir.
- Apoyos y patrocinadores: registro público independiente; cuando se recibe efectivo debe registrarse en tesorería para reflejarlo en el saldo. Evita duplicación contable.
- Jugadores: plantel público sin DNI ni teléfono; datos personales solo administrador.
- Asistencia, préstamos a jugadores y ventas de actividades: privados, con permisos por módulo; abonos, pendiente y cobro calculados.
- Fondo préstamo y Auquibamba: presupuestos separados con ingresos y egresos reales (no se presume el efectivo inicial). Los montos fijos originales eran referencias de interfaz, no transacciones verificables.
- Comprobantes JPG/PNG/PDF privados; fondos pueden incluir documento si se registra como administrador.
- Administración exclusiva: activación única por clave de alta entropía con cuenta autenticada, autorización/revocación individual por correo, auditoría y archivado.
- Excel público y privado XLSX generado en el momento a partir de la base; copia privada versionada en R2 tras cada modificación. Abrir el Excel descargado no cambia la base, que sigue siendo fuente de verdad.

## Arquitectura
Worker Cloudflare (ESM) o servidor Node.js 24 con SQLite y almacenamiento local persistente, D1 SQLite persistente y R2 privado. Roles comprobados en todas las API. Importes en céntimos enteros. Mutaciones y auditoría se registran mediante lote transaccional. Versionado optimista en ediciones; archivos privados sin URL pública; cadenas Excel como celdas de texto, no fórmulas. Las tablas iniciales se crean mediante migración. Visitantes anónimos reciben datos explícitamente públicos. El proveedor de identidad del alojamiento valida al usuario; nunca confiar en esos encabezados fuera de su proxy autenticado.

## Compilar y probar
Requisitos: Node.js 24+, Python 3.
    bash scripts/build.sh
    node scripts/validate-artifact.mjs
    node tests/integration.mjs

Las pruebas usan SQLite en memoria y un bucket simulado, sin tocar producción. No incluir claves, datos reales, firmas, DNI, teléfonos ni bases de datos en Git. En el alojamiento Worker, configura ADMIN_BOOTSTRAP_HASH como secreto de runtime con el SHA-256 de una clave de alta entropía. La clave y su hash no se incluyen en código ni en Git. En el modo Docker, la cuenta propietaria se configura mediante ADMIN_EMAIL y ADMIN_PASSWORD. Después de activar, la cuenta de administrador está fijada a su identidad verificada.

## Publicación
Alojamiento Worker con D1 y R2. Se aplican los SQL de drizzle/ en orden antes de publicar. Para un dominio personalizado, registra clubdeportivosallac-pchirhua.com en un registrador, vincúlalo en el alojamiento y configura los registros DNS indicados. GitHub Pages no proporciona un backend de base de datos seguro.
No se incluyen copias de las antiguas aplicaciones de práctica o ejecutables. El ZIP original no contiene una base exportada verificable; si existen registros en MySQL, prepara una exportación privada para migrarlos previa revisión.

## Servidor independiente con Docker (sin cuentas de ChatGPT)
1. Instala Docker y Docker Compose. Copia .env.example a .env y establece ADMIN_EMAIL y ADMIN_PASSWORD (contraseña fuerte de al menos 14 caracteres).
2. Ejecuta docker compose up -d --build desde la carpeta del proyecto. Abre http://localhost:8000 en tu computadora. El administrador se inicializa una sola vez. Para colaboradores, ingresa a Administración, concede módulos y genera una contraseña individual; compártela en privado.
3. Para un VPS público, configura un reverse proxy HTTPS (por ejemplo Caddy) que reenvíe al puerto 8000 local y establece PUBLIC_ORIGIN=https://clubdeportivosallac-pchirhua.com. Registra el dominio y apunta su DNS al VPS. Mantén el puerto 8000 sin acceso público; el proxy debe terminar TLS. Nunca publiques por HTTP.
4. Conserva el volumen club-data y realiza copias externas cifradas periódicas; conserva también los Excel y documentos privados. No ejecutes docker compose down -v porque elimina el volumen de datos.
5. En producción, usa un único servicio/instancia con su almacenamiento persistente. El modo independiente valida sesiones locales con cookies HttpOnly, SameSite y Secure bajo HTTPS, hashes scrypt y limitación de intentos. Ignora los encabezados de identidad enviados por visitantes.
