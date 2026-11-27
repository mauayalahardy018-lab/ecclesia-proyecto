# Ecclesia · Guía de entrega y demostración

Demostración académica publicada el 26 de noviembre de 2026.

| Entrega | Dirección |
| --- | --- |
| Página pública | [Ecclesia en Sites](https://ecclesia-demo-nacional-mexico.mauayalahardy018.chatgpt.site/) |
| Panel de gestión | [Acceso del personal](https://ecclesia-demo-nacional-mexico.mauayalahardy018.chatgpt.site/#gestion) |
| API · consulta de ejemplo | [Directorio en JSON](https://ecclesia-api-ffkg.onrender.com/api/v1/churches?limit=5) |
| API · conexión con la base | [Comprobación de disponibilidad](https://ecclesia-api-ffkg.onrender.com/ready) |
| Código | [Repositorio de Ecclesia](https://github.com/mauayalahardy018-lab/ecclesia-proyecto) |

## Qué hicimos, paso a paso

1. **Preparamos Express para el alojamiento.** El servidor y las migraciones leen las variables del entorno. `/health` comprueba el proceso y `/ready` ejecuta una consulta en PostgreSQL y responde 503 si la conexión falla.
2. **Creamos el servicio y la base en Render.** La plantilla `render.yaml` define el servicio web y la base privada. Render genera el secreto de sesión, entrega la conexión a la aplicación y usa HTTPS. En el arranque se ejecutan las migraciones 001 a 004.
3. **Cargamos la demostración.** La base incluye 32 entidades y 40 templos con nombre y ubicación documentados. Los datos de operación, incluyendo capacidades de ejemplo, servicios, patrimonio y solicitudes, son simulados. La carga inicial usa una transacción y un bloqueo para evitar duplicados al reiniciar. El hash de acceso de Coordinación se configura en Render y la credencial se entrega por separado.
4. **Conectamos la interfaz a Express.** `api-config.js` fija la dirección de la API. Sites sirve HTML, CSS y JavaScript. Express permite el acceso desde el origen publicado, verifica las sesiones y aplica los permisos. PostgreSQL guarda los cambios para que se puedan ver desde otro navegador.
5. **Publicamos página y panel en Sites.** La versión 2 mantiene el enlace público. El botón «Panel de gestión» abre el acceso dentro de la aplicación. La misma API atiende la búsqueda, las fichas y las operaciones de gestión.
6. **Verificamos el entorno público.** La página, la configuración y el HTML del panel respondieron 200. La petición previa de navegador respondió 204 con el origen autorizado. La API devolvió 40 templos, rechazó con 401 una consulta privada sin sesión y autenticó a Coordinación. Creamos una solicitud con datos inventados, la consultamos con su folio y clave, la encontramos en gestión y la cancelamos. En local también pasó `npm run check`.

## Cómo mostrarlo al docente

1. Abre la página pública y busca un templo. Abre su ficha para ver la dirección y el enlace a Google Maps.
2. En una ficha con espacios, envía una solicitud con un nombre ficticio y un correo como `visita@example.test`. Guarda el folio y la clave que devuelve el sistema.
3. En «Seguimiento de espacios», usa el folio y la clave para consultar el estado.
4. Abre «Panel de gestión» e inicia sesión con el acceso privado de Coordinación. Selecciona el mismo templo y carga las solicitudes para encontrar tu registro.
5. Abre la consulta JSON del directorio para enseñar la respuesta de la API y visita `/ready` para comprobar PostgreSQL.

La base gratuita está programada para vencer el **26 de diciembre de 2026**. Render puede suspender el servicio web cuando pasa un periodo sin tráfico, por lo que la primera carga puede tardar. [Condiciones del plan gratuito](https://render.com/docs/free).
