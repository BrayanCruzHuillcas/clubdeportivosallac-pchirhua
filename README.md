# Club Deportivo Sallac · Pchirhua
**Desarrollado por Brayan Cruz · Versión 3.3**

Portal público: https://clubdeportivosallac-pchirhua.nl0.net

Sistema web de transparencia, tesorería y gestión deportiva. Conserva el escudo y los colores originales azul marino/naranja. Interfaz web responsiva sin dependencias CDN.

## Módulos
- Tesorería: ingresos/egresos, monto unitario × cantidad, historial, filtros, balance por mes, impresión/PDF y enlace para compartir.
- Apoyos y patrocinadores: registros públicos de origen. Los apoyos económicos y los patrocinios en estado Entregado aparecen automáticamente como ingresos de tesorería, vinculados al registro original; no se vuelven a registrar manualmente. Apoyos en especie y patrocinio Pendiente o Confirmado no afectan caja. Edición, archivo y restauración se reflejan inmediatamente; Excel y respaldos usan la misma proyección sin duplicar la base de datos.
- Jugadores: plantel público sin DNI ni teléfono; datos personales solo administrador.
- Ventas y actividades: privadas, con permisos por módulo; totales, cobros y pendientes calculados.
- Comprobantes JPG/PNG/PDF privados; tesorería puede incluir documento si se registra como administrador.
- Auquibamba, Asistencia, Préstamos a jugadores y Fondo de préstamo se retiraron de la navegación, consultas, permisos nuevos y edición. Los registros, auditoría, archivos y esquemas antiguos se conservan en la copia histórica privada y nunca se eliminan.
- Administración exclusiva: activación única por clave de alta entropía con cuenta autenticada, autorización/revocación individual por correo, auditoría y archivado.
- Excel público y privado XLSX generado en el momento a partir de la base; copia privada versionada en R2 tras cada modificación. Abrir el Excel descargado no cambia la base, que sigue siendo fuente de verdad.

## Seguridad de las áreas privadas (v2.0)
1. Inicia sesión con tu cuenta autorizada. Si todavía no existe un administrador, usa su clave de activación privada una sola vez.
2. Abre Acceso privado / Desbloquear y configura una frase personal de al menos 16 caracteres, diferente de tu contraseña de inicio de sesión; guárdala en un gestor de contraseñas. Cada colaborador autorizado configura su propia frase.
3. La sesión privada dura 15 minutos; puedes bloquearla antes desde Mi cuenta. Cinco errores consecutivos bloquean temporalmente la verificación durante 15 minutos. Cambia la frase dentro de Mi cuenta mientras la sesión esté desbloqueada, ingresando la clave actual.
4. Se comprueba la identidad, el permiso de módulo y la sesión privada en el servidor. Las claves se almacenan como derivaciones PBKDF2-SHA256 con sal aleatoria, nunca en texto plano. Los tokens de sesión se almacenan como hashes; la cookie de desbloqueo es HttpOnly, SameSite=Strict y Secure en HTTPS.
5. Si olvidas la frase, debe intervenir un operador autorizado con acceso al servidor/base de datos; no existe un restablecimiento público. No borres el administrador ni compartas la clave de activación. Revocar un colaborador impide sus accesos de inmediato.
6. Las vistas públicas, Excel general y Excel por módulo público permanecen disponibles sin desbloqueo. Los DNI, teléfonos, comprobantes y respaldos privados no se exportan en el Excel público. Excel por módulo privado solo se ofrece cuando ese módulo está autorizado; la exportación privada completa es exclusiva del administrador.

## Uso de los informes
Los indicadores por módulo responden a la búsqueda, estado/tipo, categoría/posición y rango de fechas. Se puede ordenar por fecha, importe o nombre y abrir el detalle de un registro. La tabla muestra 15 filas por página. El Excel del módulo contiene todos sus registros autorizados, no únicamente la página o selección filtrada; el Excel general conserva los módulos públicos.

## Respaldo integral y Google Drive (v3.0)
Cada registro creado, editado, archivado o restaurado y cada cambio de permisos crea una copia lógica exacta junto a la transacción en D1. La cola y las filas de la copia se conservan hasta generar los objetos inmutables en el bucket privado. Cuando R2 está disponible se genera un JSON con registros activos y archivados, auditoría completa, administrador y permisos; un XLSX histórico; y un manifiesto de los comprobantes de R2. Los documentos originales e históricos se incluyen por referencia inmutable y se copian una vez por ID en Drive. No se exportan hashes/sales de claves ni tokens de sesión, claves de sincronización o credenciales locales: al recuperar datos se configuran accesos nuevos. El JSON es una copia lógica restaurable, no una imagen física de D1.

### Configuración inicial (una vez, propietario de la carpeta)
1. Restringe la carpeta destinada a respaldos a solo el propietario (sin acceso por enlace, dominio, colaboradores o grupos). No se envía nada a una carpeta compartida. Conserva los documentos existentes.
2. Inicia sesión en el sistema con la cuenta administradora, desbloquea el área privada, abre Administración → Respaldo integral a Google Drive → Vincular Google Drive. Copia la clave de sincronización (64 caracteres) y guárdala en privado. Se genera una primera copia completa al vincular.
3. Descarga el instalador `integrations/google-drive/Code.gs` desde el mismo panel o GitHub. Abre https://script.google.com/ con la cuenta propietaria de la carpeta, crea un nuevo proyecto y pega el código. No lo publiques como aplicación web. En Configuración del proyecto → Propiedades del script añade `SALLAC_BACKUP_KEY` (clave generada) y `SALLAC_FOLDER_ID` (ID de la carpeta, no URL). No pegues la clave en el código.
4. Guarda, selecciona la función `instalarRespaldo` y ejecútala. Revisa y acepta los permisos de Drive y peticiones web de tu propio script. El instalador realiza una primera sincronización y un activador cada cinco minutos. El script verifica privacidad, tamaño/integridad de archivos, conserva las copias existentes y no confirma una copia hasta completar sus archivos.
5. Verifica la carpeta «Respaldos - Sallac», con una subcarpeta fechada por movimiento, y «Comprobantes - Sallac», con los originales referenciados por todos los manifiestos. Administración muestra "En servidor" o "En Drive" según confirmación. Si falla Drive, los trabajos quedan pendientes y se reintentan. Rotar la clave o desvincular no borra datos; actualiza la propiedad si rotas.
6. El activador consume cuotas de Google Apps Script y Drive. Si se alcanza un límite, comprueba Ejecuciones y el espacio disponible; la copia transaccional se mantiene en el servidor, sin eliminación automática. Los respaldos completos crecen con el historial, revisa capacidad de D1/R2 y Drive. Evita compartir o borrar carpetas de respaldos.
7. Para recuperar, descarga una subcarpeta fechada y la carpeta de comprobantes. Usa `scripts/restore_backup.py` para verificar y reconstruir una base SQLite **nueva**, sin sobrescribir una existente. Las credenciales privadas deben configurarse de nuevo; para migrar a servidor independiente, vincula la cuenta admin local antes de servir los datos. No ejecutes recuperación directamente en producción.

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

## Android (APK)
Lanzador Android con Custom Tabs de CD Sallac: conserva el portal, la misma base de datos, roles, sesiones, Excel y copias de seguridad. Código en `android/`; compilación mediante GitHub Actions. No se almacena una base privada en el dispositivo. El APK firmado se publica en `android/release/CD-Sallac.apk` y se descarga desde `/descargar-app`. La firma privada nunca se versiona. El dominio publica el certificado público mediante Digital Asset Links.
