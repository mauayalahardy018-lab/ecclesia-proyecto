# Operación y entrega de Ecclesia

## Despliegue académico de la API en Render

`render.yaml` define un servicio Node y una base PostgreSQL en el plan gratuito. Es una plantilla de despliegue, no una constancia de que el servicio ya esté publicado. El usuario debe vincular su cuenta de Render con el repositorio público y crear un Blueprint desde `render.yaml`. Render asignará la dirección `https://...onrender.com`; no se debe inventar esa URL antes de que aparezca en el panel.

El arranque ejecuta las migraciones versionadas y luego inicia Express. `DATABASE_URL` viene de la base administrada, `JWT_SECRET` se genera en el servicio y `.env` sigue fuera de Git. No ejecutar `db:seed` en este entorno: contiene cuentas y datos ficticios del curso. Hasta preparar una carga pública específica, las tablas recién migradas estarán vacías. La API puede verificarse con `GET /health` (proceso) y `GET /ready` (proceso y PostgreSQL); el segundo devuelve HTTP 503 si la base no responde.

Esta opción gratuita sirve para una demostración temporal: la base gratuita de Render caduca a los 30 días, no incluye respaldos y el servicio web puede detenerse por inactividad. Antes de guardar datos que haya que conservar, elegir una base duradera, establecer respaldos y revisar las decisiones pendientes del cliente. El despliegue del panel y su conexión a esta URL pertenece a la siguiente etapa.

Después de crear el Blueprint, verificar `GET /ready`, una consulta pública como `GET /api/v1/geo/states`, los logs de migración y una operación privada con una cuenta creada de forma autorizada. Registrar la URL y los resultados reales en esta guía.

**Resultado del 26 de noviembre de 2026:** servicio `https://ecclesia-api-ffkg.onrender.com` activo; `GET /health` y `GET /ready` devolvieron 200. `GET /api/v1/geo/states` devolvió 200 con `[]`, como corresponde a la base aún sin catálogo. Los logs confirmaron la aplicación de las migraciones 001 a 004. La base gratuita vence el 26 de diciembre de 2026. No se ha probado una operación privada en el entorno remoto porque no se han creado usuarios allí.

En esta demo, el arranque con `NODE_ENV=production` ejecuta la carga académica solo si se define `ECCLESIA_DEMO_COORDINATOR_HASH` con un hash bcrypt de costo 12. La carga escribe solo cuando no hay iglesias y usa una transacción con un bloqueo para evitar dos cargas simultáneas. Las contraseñas de desarrollo no se usan. `ECCLESIA_BROWSER_ORIGIN` contiene el origen HTTPS permitido para llamadas de frontend desde Sites. La aplicación servida por Render conserva acceso del mismo origen.

## Ambiente local verificable

Instalar Node.js compatible con las dependencias del proyecto y PostgreSQL 17. Copiar `.env.example` a `.env`, sustituir `JWT_SECRET` por un secreto largo generado para el ambiente y ajustar `DATABASE_URL`. `.env` y `data/` quedan fuera de Git. Para la base PostgreSQL embebida del desarrollo, usar `DB_POOL_MAX=1`; para un servidor normal, comenzar con 10 y ajustar según capacidad y pruebas de carga.

```powershell
docker compose up -d db
npm ci
npm run db:migrate
npm run db:seed
npm run check
npm run test:integration
npm start
```

La semilla crea datos y credenciales **de demostración**. No ejecutar `db:seed` en un ambiente con datos reales. `GET /health` comprueba que el proceso HTTP responde; la verificación de base requiere una consulta real, por ejemplo el directorio.

## Antes de exponer un servidor

- Aprobar con el cliente las decisiones P-01–P-10 de `docs/requerimientos.md`, en especial permisos, reglas de cotización y retención de datos.
- Sustituir usuarios y contraseñas de demostración, usar secretos fuera del repositorio y limitar el acceso a la base.
- Servir HTTPS mediante proxy, restringir CORS y habilitar registros operativos sin claves, importes ni datos personales.
- Probar migraciones, autorización por iglesia, concurrencia de sacerdotes y restauración sobre PostgreSQL de servidor. El uso de PGlite local no sustituye esa prueba.
- Configurar monitoreo del proceso y de la tarea de caducidad de cotizaciones. El proceso HTTP la ejecuta al iniciar y cada minuto.

## Respaldo y restauración de PostgreSQL de servidor

Con un `DATABASE_URL` del ambiente de destino y las herramientas oficiales `pg_dump` y `pg_restore`, crear un respaldo en formato custom y guardarlo cifrado en una ubicación autorizada:

```powershell
pg_dump --format=custom --no-owner --file=ecclesia.backup "$env:DATABASE_URL"
```

Ensayar la restauración **en una base de prueba vacía**, nunca sobre la base activa:

```powershell
pg_restore --no-owner --dbname="$env:DATABASE_URL_PRUEBA" ecclesia.backup
```

Comprobar tablas, conteos, acceso por rol y una ficha pública tras restaurar. Definir frecuencia y retención de respaldos con el responsable de datos; todavía no hay una política aprobada para datos reales.
