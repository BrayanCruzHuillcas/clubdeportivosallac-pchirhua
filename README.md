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
Worker Cloudflare (ESM), D1 SQLite persistente y R2 privado. Roles comprobados en todas las API. Importes en céntimos enteros. Mutaciones y auditoría se registran mediante lote transaccional. Versionado optimista en ediciones; archivos privados sin URL pública; cadenas Excel como celdas de texto, no fórmulas. Las tablas iniciales se crean mediante migración. Visitantes anónimos reciben datos explícitamente públicos. El proveedor de identidad del alojamiento valida al usuario; nunca confiar en esos encabezados fuera de su proxy autenticado.

## Compilar y probar
Requisitos: Node.js 24+, Python 3.
    bash scripts/build.sh
    node scripts/validate-artifact.mjs
    node tests/integration.mjs

Las pruebas usan SQLite en memoria y un bucket simulado, sin tocar producción. No incluir claves, datos reales, firmas, DNI, teléfonos ni bases de datos en Git. La clave de activación está fuera del proyecto; solo su hash se utiliza para comprobarla. Si se pierde antes de activar, rotar el hash mediante nueva compilación. Después de activar, la cuenta de administrador está fijada a su identidad verificada.

## Publicación
Alojamiento Worker con D1 y R2. Se aplican los SQL de drizzle/ en orden antes de publicar. Para un dominio personalizado, registra clubdeportivosallac-pchirhua.com en un registrador, vincúlalo en el alojamiento y configura los registros DNS indicados. GitHub Pages no proporciona un backend de base de datos seguro.
No se incluyen copias de las antiguas aplicaciones de práctica o ejecutables. El ZIP original no contiene una base exportada verificable; si existen registros en MySQL, prepara una exportación privada para migrarlos previa revisión.
