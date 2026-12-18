# Despacho · Visor de incidencias de ATGO

Aplicación de Windows (PWA) para dispatchers y coordinación de Tier1. Lee las incidencias de ATGO en tiempo real, avisa de lo importante y ayuda a planificar técnicos. Solo escribe en ATGO desde acciones que el usuario confirma (comentar, cambiar estado, asignar técnico y visita), y comprueba cada cambio después.

Web: **https://angriogon.github.io/VISOR-INCIDENCIAS/**. Son archivos estáticos: no hay que compilar nada ni instalar dependencias.

## Puesta en marcha

1. **Instalar:** abre la web en Edge o Chrome y pulsa **Instalar app** (o *⋯ › Aplicaciones › Instalar este sitio como aplicación*). Queda en el menú Inicio como **Despacho**, funciona sin conexión con los últimos datos y se actualiza sola cuando no estás haciendo nada.
2. **Conectar con ATGO:** la lectura se hace dentro de tu pestaña de ATGO, con tu sesión. El token nunca sale de ella.
   - **Extensión (recomendado):**
     1. Descarga y descomprime `despacho-extension.zip`.
     2. Abre `edge://extensions` (o `chrome://extensions`), activa *Modo de desarrollador* y pulsa *Cargar desempaquetada* sobre esa carpeta.
     3. Pulsa el icono de la extensión (o *Detalles › Opciones de extensiones*), escribe tu usuario y contraseña de ATGO y pulsa **Guardar**.
     4. Listo: la extensión abre ATGO en una pestaña **fijada y en segundo plano** y la vigila cada minuto. Si se cierra, se congela o deja de enviar datos durante 6 minutos, la recarga o la reabre; si la sesión caduca, inicia sesión sola. No hace falta abrir ATGO ni dejarlo a la vista.
     - La contraseña se queda solo en ese navegador (dentro de la extensión). Si un inicio de sesión falla, no se reintenta en 6 horas, para no bloquear la cuenta, y avisa con una notificación de Windows. Sin contraseña guardada funciona igual, pero cuando caduque la sesión tendrás que iniciarla tú.
     - Chrome o Edge tienen que estar abiertos (basta con la ventana de Despacho). Si no hay ninguna ventana normal, la pestaña de ATGO se abre en una ventana minimizada.
     - El botón **ATGO** de la cabecera enseña esa pestaña, y **Forzar reconexión** la recarga desde cero.
   - **Favorito** (si la empresa no permite extensiones): arrastra **⟳ Despacho ATGO** desde la pantalla inicial a la barra de favoritos y púlsalo en la pestaña de ATGO.
3. Con el favorito, deja la pestaña de ATGO abierta, aunque sea en segundo plano. Se actualiza cada **2 minutos**.
4. **Elegir perfil:** usa el botón del perfil en la cabecera. El primer día te guía un asistente.

**Si se queda pillado:** ⚙ › General › **Forzar reconexión**, o pulsa el punto de estado de la cabecera. Recarga ATGO desde cero y, si no conecta, explica qué revisar. Si una pestaña de ATGO antigua da error, Despacho avisa para cerrarla.

## Perfiles

- **DSP1–DSP5:** cada dispatcher ve y sincroniza solo sus técnicos y zonas.
  - DSP1: Andalucía y Extremadura.
  - DSP2: Cataluña y Levante.
  - DSP3: Madrid-Centro.
  - DSP4: Norte.
  - DSP5: Baleares y Portugal.

  Se puede asignar a cualquier técnico de cualquier perfil.
- **COORD (control):** pestañas **CONTROL · INCIDENCIAS · PLANIFICACIÓN**, con todos los DSP. Ver [Control](#control-perfil-coord).
- **Ventana de Perfiles** (botón del perfil o ⚙ › Perfiles):
  - Añade técnicos por código, por zonas o copiándolos de otro perfil, y quítalos con ×.
  - **Restablecer** vuelve a la lista matriz.
  - **Exportar e importar** los pasa a otro equipo.
- **Técnicos (nómina)** (⚙ › Técnicos):
  - Lista por zonas: pulsa un técnico para editar su nombre, zona, habilidades, si está de baja y sus vacaciones, o para quitarlo de la nómina. **+ Añadir técnico** da de alta uno nuevo en su zona; entra en ese perfil y en COORD.
  - Desde un DSP solo se editan sus técnicos (los demás se ven con un candado); desde COORD, todos.
  - Marca a un técnico **de baja** o pon sus **vacaciones** (fechas de inicio y fin). Mientras dure, no sale en Incidencias y no se propone al asignar; vuelve solo al acabar las vacaciones.
  - Si le quedan incidencias, un aviso en Incidencias las cuenta y permite verlas para reasignarlas. Al asignar a alguien de vacaciones ese día, la confirmación lo avisa.
  - Las altas, las bajas de la nómina y los cambios de zona se aplican al recargar.
  - **Despacho móvil (app Android)** usa estos mismos técnicos y DSP (altas, quitados, cambios de zona, y no propone a los de baja o de vacaciones) si en su menú › **Servidor** pones la misma dirección y clave que en ⚙ › Servidor. Los pide al servidor en cada carga (como mucho una vez por minuto); si no responde, sigue con la última lista. Sin servidor, usa los del código.

## Pestañas

### Mi día

Arriba, la fecha y cuántas cosas quedan pendientes (y cuántas urgentes). Debajo, las **cifras del día**, que se pueden pulsar: visitas de hoy hechas (con barra), Sin asignar de tu zona, Caducidades, Asignadas sin revisar (con servidor) y Mañana.

En pantallas anchas, tres columnas (dos en portátil, una en tablet). Cada columna y cada bloque se pliegan pulsando su título, y los botones de plegar/desplegar de arriba lo hacen con todo a la vez:
- **Ahora:** primero **Por asignar** (Sin asignar de tu zona con su ★ recomendado y **Asignar a…**, que pide confirmación como siempre y, si el técnico ya va cerca otro día, pone ese día) y después **Riesgos** (lo de «Qué hacer ahora»). Con ✓ un riesgo queda **visto**: no vuelve a salir hasta mañana si sigue igual (si a esa incidencia le sale otro riesgo distinto, aparece). «N vistos hoy · Mostrar» los enseña. Debajo, **Pendiente por tipo** con sus listas.
- **Tu equipo:** arriba, **Libres ahora**: técnicos de tu perfil sin visitas pendientes hoy, con la etiqueta LIBRE (pulsa para ir a Sin asignar; en Incidencias la etiqueta sale junto a su nombre). Después, solo lo que pide atención: técnicos sin actividad a la hora del aviso, no disponibles con incidencias, sobrecargas y solapes de hoy. Si no hay nada, «Equipo en orden». Y **Mañana**: técnicos sin ruta, visitas sin hora y lo que falta de «Mañana listo».
- **Seguimiento:** el **piloto** (acierto de hoy del modo sombra, propuestas abiertas y asignadas sin revisar) y **Novedades** (solo las del dispatcher seleccionado: tickets de sus técnicos y Sin asignar de sus zonas; los comentarios cuentan por el técnico del ticket; COORD las ve todas), con botones por tipo (nuevas, reasignadas, de estado…) para filtrar. Con todo visto, enseña lo último de hoy atenuado.

**Herramientas** (en el diseño nuevo, en el menú lateral; en el clásico, botones encima de las cifras; el número dice cuántas tiene y se ponen en rojo si hay algo que atender):
- **Qué hacer ahora:** lo que corre más riesgo, de más a menos urgente.
- **Revisión de la mañana** (también en Control): incidencias sin cerrar, en cualquier estado, con fecha de visita de los últimos 7 días, agrupadas por día y con lo que hizo el técnico según el hilo. En cada DSP, las de sus técnicos; en COORD, todas, asignadas o no. Se pueden abrir, marcar como revisadas (vuelven mañana si siguen abiertas), replanificar en bloque o recordar por WhatsApp.
- **Mañana listo:** lo que falta por dejar resuelto para el próximo laborable (en rojo a partir de las 15:00).
- **Sin cerrar hoy** (solo si hay): visitas de hoy sin finalizar, con «Recordar» por WhatsApp.
- **Informe semanal**, con histórico de 8 semanas.
- **Mis cambios** (abajo en el menú lateral, discreto; en rojo si algo falló): todo lo hecho en ATGO desde Despacho, con su resultado.

**Pendiente por tipo:** solo sale lo que tiene algo, de más a menos urgente (rojo, ámbar, gris). Las que tienen lista se despliegan al pulsarlas; las demás llevan a donde se resuelven:
- Caducidades vencidas y de las próximas 48 h, solo de PRESENCIAL, PTE. MOVER MATERIAL y MATERIAL PTE. FABRICANTE (en el resto de estados la caducidad no cuenta).
- Sin asignar de tu zona (→ Sin asignar). Las rutas no hace falta enviarlas: los técnicos las ven en ATGO desde el móvil.
- **Sedes con 2 técnicos:** una misma sede o dirección con incidencias en PRESENCIAL de dos técnicos distintos; las del mismo día, primero.
- Conflictos del próximo laborable (dos citas a la misma hora en la misma sede no cuentan como solape).
- Material movido (listas para visita) o pendiente de mover.
- Tickets a tu nombre (→ Incidencias).

**Seguimiento:** Novedades desde la última carga.

### Sin asignar
Visitas en PRESENCIAL que siguen en un operario comodín «PENDIENTE ASIGNAR». Van ordenadas por urgencia: primero las que caducan antes y después las más antiguas.
- **Cliente en corto** y destacado delante de la sede (CARREFOUR, TRANSGOURMET, EMO, SEPHORA…); el nombre completo, al pasar el ratón. Si llega un cliente con nombre largo, un aviso arriba te pide ponerle un nombre corto; también se cambia pulsando el nombre. Se guarda en este equipo y va en la copia de seguridad.
- **Técnico recomendado ★:** el que ya tiene otra incidencia en esa sede (📍) o el de su zona con menos carga. Cuenta mucho que ya vaya **cerca**: otra visita suya en la misma población o a menos de 25 km en los próximos 7 días («va a ALGECIRAS (10 km) el mié 2/12»); entonces se le propone para ese día y, al elegirlo, se pone esa fecha. Las distancias salen de las ubicaciones que guarda el mapa.
- **Misma sede con visita:** si otra incidencia de esa sede ya tiene fecha, el aviso 📍 muestra técnico y día (p. ej. «DSG · vie 20/11»). Un clic pone ese técnico y esa fecha; si al confirmar eliges otro día, lo avisa en ámbar.
- **Zona y sitio real:** la bolsa de Sevilla también trae tickets de Córdoba o Badajoz; manda la provincia y se proponen sus técnicos. Si la sede es genérica (la del cliente, como Carrefour en San Sebastián de los Reyes), Despacho lee el hilo y usa el sitio real (código de centro o pueblo que se nombra): sale como «📍 PUEBLO (según el hilo)». En Extremadura, los cuatro técnicos de Sevilla salen como apoyo.
- **En Despacho móvil (app Android e iPhone):** en Sin asignar, la etiqueta 📍 dice quién ya va a esa sede o a ese pueblo (p. ej. «ILG misma sede · va el mar 15/12» o «ILG en Nerja (2 abiertas)»). Al asignar, esos técnicos salen arriba en **Recomendados · ya van allí** y, si la incidencia no tiene fecha, se propone el día en que ya va (se puede cambiar).
- **Despacho móvil 1.13:** lupa 🔍 junto a ⟳ para buscar por número, sede, cliente, pueblo, referencia o técnico (el técnico abre su bloque en Incidencias). En Hoy, el botón **Mañana** revisa el enrutado del siguiente laborable: rutas por técnico con horas, visitas sin hora, solapes (misma hora en sedes distintas) y las que caducan antes de la visita; debajo, quién no tiene ruta. En Incidencias, lo enrutado para hoy va en un recuadro destacado con la hora («Hoy 10:00») y cada estado lleva su banda de color. Ajustes renovado, con el estado del servidor a la vista.
- **Despacho móvil 1.17:** en la ficha, **Estado / comentar**: eliges un estado (los mismos que en la PWA), un comentario (respuestas rápidas o texto libre) o ambos; tras confirmar, se envía a ATGO y se comprueba que el estado cambió y el comentario está en el hilo; si algo falla lo dice y no lo reintenta. Botón de teléfono para llamar al técnico en la ficha y en su bloque de Incidencias. Los teléfonos y las respuestas rápidas son los de la PWA y llegan por el servidor (abre la PWA en el PC una vez para enviarlos).
- Los técnicos de Cádiz hacen **apoyo** en Ceuta y los de Málaga en Melilla.
- **Asignar en masivo:** marca varias, cada una con su técnico y fecha.
- Las de otras zonas se pueden **archivar en el buzón**.
- ⏰ marca las de tu zona que llevan más de 4 h sin técnico (se cambia en ⚙ › General).
- **Asignadas:** lo que ha salido de «PENDIENTE ASIGNAR» hoy o en los últimos 7 días, para revisarlo. Cada una dice a qué técnico y para qué día fue (o si salió de la lista: técnico de otro perfil o cerrada), si la asignaste tú desde Despacho o se hizo en ATGO, y qué proponía el piloto (✓, su 2.º/3.º o el que proponía). Con ✓ la marcas revisada; el número de la pestaña son las de hoy de tu zona sin revisar. Sale del historial del servidor (⚙ › Servidor).

### Incidencias

El botón de tabla, junto a la leyenda, cambia a una vista densa con una fila por incidencia y columnas ordenables.

**Nueva incidencia** crea un ticket en ATGO con los campos del alta rápida. Pide confirmación, comprueba el ticket creado y no se reintenta sola. Un ticket creado por error no se anula: se cierra en ATGO. Necesita la extensión 2.3 o posterior.
Un bloque por técnico, agrupados por zona:
- **Cabecera limpia con el color del técnico** (franja arriba y punto): siglas, nombre y estado (EN RUTA, LIBRE, BAJA o VACACIONES); el resumen sale al pasar el ratón. Al abrirla, los botones Replanificar, Ruta de hoy y Seleccionar. Igual en Despacho móvil.
- **Barra de progreso de su ruta de hoy:** terminada, en trámite, en curso o pendiente, con retrasos.
- Dentro, las incidencias van **agrupadas por estado**, cada línea con el color de su estado. En cada estado, de la visita más próxima a la más lejana; debajo, las que no tienen fecha y, al final, las de fechas pasadas. Justo detrás del Nº salen **VISITA** y **CADUCA**: naranja si quedan menos de 3 días; rojo si quedan menos de 24 h o ya caducó.
- **Filtros:** por zona, DSP, estado, «caducan en 24 h o vencidas» y texto. Los filtros se pueden guardar.
- **🔁 Reincidencia:** el mismo equipo vuelve a fallar en 10 días, abierto o ya cerrado. El equipo se reconoce por el IT de la balanza, el elemento de ATGO o «caja N» con su aparato.
- **Cerradas · últimos 15 días** en cada técnico.
- **Replanificar** (con ATGO conectado): si un técnico no sale o solo trabaja media jornada, el botón de su tarjeta (también en el aviso de no disponibles y en Tu equipo de Mi día) abre sus visitas de hoy o del siguiente laborable y propone a quién pasar cada una: zona, carga, misma sede, material y lo que ya lleva cada uno en ese reparto. La fecha y la hora de la cita no cambian. Puedes cambiar el técnico o quitar visitas, y marcarlo como no disponible o ausente por la mañana o por la tarde (se anota en ⚙ › Técnicos). Se guarda con confirmación y comprobación.
- **Seleccionar** (con ATGO conectado): marca varias incidencias pulsando la línea, por estado («Marcar todas») o todas las de un técnico, y abajo elige otro técnico y, si quieres, otra fecha de visita (vacía = cada una conserva la suya). Pide confirmación y comprueba cada ficha.

### Almacén
El stock **en positivo** de los almacenes de ATGO, como un pequeño ERP de consulta (no cambia nada en ATGO).
- **A la izquierda**, por provincia: primero sus almacenes de operaciones y debajo, con sangría, sus técnicos (cada uno con todos sus almacenes juntos: vankit, genérico…). Los técnicos que no son de ningún DSP (ASSDA y otros sin perfil) y Enlaza no salen. **Mi perfil** muestra tus zonas; **Todos**, el resto de España. Los almacenes de consumido, destruido o averías no salen. Arriba, **Siglas del técnico** filtra la lista (y la búsqueda).
- **A la derecha**, lo que tiene el elegido, por categoría según el código del artículo:
  - **Herramientas y vestuario:** HERRA… (van kit básico), pesas PSA… y ropa de trabajo RL-….
  - **Onsite Carrefour:** CRF….
  - **Balanzas:** Bizerba (B + cifras), Epelsa (E + cifras) y Dibal (D…).
  - **Vuela · Guadalinfo:** VUELA… · **VEIASA · ITV:** VEI… · **Amaya:** AMAYA…: artículos de los clientes Puntos Vuela, VEIASA y Amaya, solo de Andalucía. Estas categorías solo salen en **DSP1**; en los demás perfiles van a Otros.
  - **Otros:** el resto.
- **Arriba**, tres vistas: **Stock** (técnicos y almacenes), **Sin asignar** (cada incidencia sin asignar con su modelo, si hay material y quién lo tiene más cerca; las que no tienen, arriba) y **Sin cobertura** (modelos de incidencias abiertas o sin asignar de los que nadie de tu perfil tiene equipo ni recambios, con quién los tiene fuera: lo que habría que pedir o mover). Sin nada elegido, un resumen con esas cifras.
- **En cada técnico**, encima de la tabla: sus **incidencias** con modelo (si lleva el material o le falta) y las sin asignar de su zona que podría atender con lo que lleva; y los **cambios** desde la lectura del día anterior (lo que ha salido y entrado; Despacho guarda una foto al día en este equipo, 4 días).
- **Filtros** de la tabla y de la búsqueda: por tipo (equipos, recambios, cables), por marca o modelo (chips con lo que lleva) y **Lo que piden las incidencias**.
- **Reponer:** con el **stock mínimo** que tiene cada artículo en ATGO, Despacho ve lo que está por debajo (también lo que está a 0). El botón **Reponer** de arriba lista los técnicos y almacenes de tu perfil con lo que les falta; en la lista, un número en ámbar; en cada técnico, el filtro **Reponer** con Uds, Mín y Falta (hasta el máximo, si lo tiene). Pulsa un artículo para ver quién lo tiene.
- La tabla se ordena pulsando **Artículo**, **Código**, **Almacén** o **Uds** (otro clic invierte el orden). Pulsa un artículo para ver quién más lo tiene.
- **Buscar** un artículo, un código o un modelo (con o sin guiones: «4610-1NR» o «46101nr»): ves cada artículo y qué técnicos y almacenes lo tienen.
- **Cruce con las incidencias:** Despacho lee del motivo de apertura y de los comentarios del hilo la marca y el modelo (p. ej. «Pistola Datalogic GD4430» o «Balizadora Zebra, modelo ZD620») y lo busca en el **catálogo de ATGO** (todos los artículos dados de alta, tengan stock o no). En la **ficha › Resumen › Material**, por cada modelo:
  - **Equipo completo**, **Recambios** (cabezal, cristal, carcasa…) y **Cables y alimentación** (también los que citan el código del equipo, como «CABLE USB PARA CRF00054»), cada uno con sus unidades y quién lo tiene, del más cercano al más lejano. «Por la avería» marca el recambio que encaja con lo que describe el ticket.
  - **Genéricos de la marca · comprobar:** cables de esa marca sin modelo concreto.
  - Lo que no tiene stock sale con **Sin stock** en rojo. Si de ese modelo no hay nada, la ficha avisa con **SIN MATERIAL**: la incidencia se atiende igual (el técnico va a diagnosticar o a reparar sin cambiar el equipo). Si falta el equipo completo pero hay recambios, avisa en ámbar.
  - Si el ticket no concreta la versión («TM-T88», «IBM 4610»), salen todas con «otra versión» para que lo compruebes. Si del modelo exacto no hay stock, las otras versiones salen como «alternativa».
  - En **Sin asignar**, una etiqueta con el modelo y quién tiene el equipo más cerca (en rojo «Sin material» si no hay); al pulsarla se abre la ficha. **Al asignar**, los técnicos con el equipo o un recambio de ese modelo salen con «tiene material».
  - En la búsqueda de Almacén, debajo de quién lo tiene, salen también los artículos dados de alta **sin stock**.
- **En Despacho móvil (app Android):** pestaña **Almacén** (Buscar un artículo y ver quién lo tiene y cuántas unidades, o **Por técnico** lo que lleva cada uno, por equipos, recambios y cables); en Sin asignar, una etiqueta con el modelo y quién lo tiene (o «Sin material en tu perfil», en rojo); en los tickets de los técnicos, «Sin material» cuando nadie lo tiene; en la ficha, un bloque Material; al asignar, «tiene material». El móvil solo lee los almacenes del perfil elegido, cada 3 horas y en segundo plano; si los datos tienen más de 3 horas no enseña nada hasta tenerlos al día. El detalle completo (recambios, cables, sin stock) está en la PWA.
- El stock se lee con la pestaña de ATGO (o el servidor) al abrir Almacén si tiene más de 3 horas, y tarda alrededor de un minuto. El servidor lo refresca solo cada 3 horas los laborables de 7 a 20 h.

### Control (perfil COORD)

Los botones de arriba abren los informes por cliente y proyecto, las tendencias (una foto por día, solo en ese equipo), los indicadores por técnico, el equilibrio de carga y el mapa nacional.

Incluye semáforo y carga por DSP, antigüedad de lo abierto (pulsa una barra para filtrar), las listas **Caducarán** (72 h) y **Estancadas** (7 días sin movimiento en el hilo), y un informe diario opcional que se descarga solo a la hora elegida si Despacho está abierto (Ajustes › General).
- **Cinco cifras** que se pueden pulsar: **Presencial** (con el total de abiertas debajo), **Sin asignar**, **Caducadas**, **Caducan hoy** (sin las de FUERA DE MANTENIMIENTO, que no tienen SLA) y **En ruta hoy** (hechas/total y retrasos).
- **Filtros:** DSP, cliente, **proyecto** (los del cliente elegido, con cuántas incidencias tiene cada uno) y búsqueda.
- **Dos listas:** *Pendientes de asignar* (caducidad, zona y tiempo esperando) y *Presencial · Caducadas · Caducan hoy · En ruta hoy · Todas*. Pulsar una cifra abre su lista ahí mismo, y elegir un cliente muestra todas sus incidencias abiertas, también las asignadas.
- **Ordenar:** pulsa la cabecera de cualquier columna (por ejemplo, Estado agrupa los PRESENCIAL, los PTE. MOVER MATERIAL…); otra vez, al revés.
- **Excel de cada lista** e **Informe completo**: un Excel con un resumen por DSP, el desglose por estado y una hoja por lista, respetando los filtros puestos.
- Al pulsar una incidencia se abre su ficha, desde donde se puede reasignar.

## Ficha del ticket
Se abre con clic en cualquier ticket y tiene tres pestañas:
- **Resumen:** datos (con el **proyecto**) y contacto (llamar o escribir), duración estimada, caducidad (corregible a mano), motivo de apertura y último comentario, material con su seguimiento de GLS, **Esta sede** (sus otras incidencias) y tu **nota con fecha de seguimiento**.
- **Actuar:**
  - Comentario en el hilo (con respuestas rápidas) y nuevo estado, juntos o por separado, con un solo **Enviar a ATGO**: primero el comentario y, si sale bien, el estado.
  - **Planificar en ATGO:** técnico, fecha y horas, con el técnico sugerido. Con **Mover también otras de…** se marcan otras incidencias abiertas del mismo técnico (las de la misma sede, primero) y pasan con esta al nuevo técnico o fecha. ATGO no deja quitar la fecha de visita (tampoco desde su web): se puede cambiar a otro día.
  - WhatsApp al técnico con plantillas.
  - El resultado de cada cambio sale arriba (✓ o ✕).
  - Tras asignar, **Deshacer** durante 10 s.
- **Historial:** el hilo completo de ATGO y los cambios vistos.

**Cómo se guarda en ATGO:** ATGO guarda la ficha completa, así que Despacho la lee justo antes, cambia solo lo pedido y después la vuelve a leer y la compara campo a campo. Si cambiara cualquier otro campo, restaura la ficha original. Nunca reintenta solo.

## Duración, caducidad y progreso

- **Duración:** sale del hilo («duración estimada 2 h», «de 7 a 15 horas», «jornada completa»…). Si no, de lo que duraron visitas reales a la misma sede o del mismo tipo. Si no se sabe, no se estima y solo cuenta la hora de inicio.
- **Caducidad:** el comentario más reciente del hilo que habla de caducidad, vencimiento, fecha límite o SLA, o la fecha de ATGO.
- **Progreso de la ruta:**
  - *Terminada:* el ticket está en un estado de cierre (CERRADO, PUESTO OPERATIVO y sus variantes de presupuesto).
  - *En trámite:* salió de PRESENCIAL hacia otro estado.
  - *En curso:* el técnico asignado la inició en ATGO.
  - *Pendiente:* el resto.

## Avisos de Windows
⚙ › Avisos:
- Tickets nuevos o reasignados a tu nombre.
- Escalados a TIER1.
- Cambios en rutas ya enviadas.
- Material.
- Caducidad en menos de 4 h.
- Sin asignar nuevos en tu zona.
- Comentarios de técnicos.
- ATGO sin actualizar más de 10 minutos.

⚙ › General:
- **Resumen matinal**, por defecto a las 8:00.
- **Técnico sin actividad**, por defecto a las 11:00.
- **Visitas sin cerrar**, por defecto a las 19:00.

No se avisa en fines de semana ni en festivos.

## Ajustes (⚙)

Ventana propia con las secciones a la izquierda; cada opción va en una fila con su explicación y un interruptor. Se cierra con ✕, Escape o pulsando fuera.

- **Conexión:** estado de ATGO, **Actualizar ahora** (trae los datos sin esperar a los 2 minutos y busca versión nueva), *Abrir ATGO*, *Forzar reconexión*, descarga de la extensión, importar Excel y asistente de inicio.
- **Servidor:** estado del motor que mantiene ATGO abierto en tu servidor día y noche: sesión, última carga e historial de cambios. Pon la dirección y la clave que da `servidor/instalar.sh` y guarda una vez la instancia, el usuario y la contraseña de ATGO (se quedan en el servidor, no en este equipo; no hay que volver a iniciar sesión). El piloto está en modo sombra (abajo); es la base del piloto automático, que solo actuará de lunes a viernes. En el diseño nuevo, debajo de «ATGO conectado» (la pestaña de este equipo) sale **Servidor** con su color: verde al día, ámbar cargando, rojo sin conexión o sin sesión.
  - **Modo sombra (fase 1 del piloto):** el servidor propone un técnico para cada incidencia sin asignar, con la misma recomendación de Sin asignar y tus perfiles y nómina, pero no asigna nada. Cuando asignas tú, compara y muestra el acierto de hoy y de los últimos 7 días, y las últimas comparaciones. Solo de lunes a viernes.
- **Despacho en la tablet, el móvil u otro PC (sin extensión):** abre la PWA en Chrome (⋮ › Añadir a pantalla de inicio), pon en ⚙ › Servidor la misma dirección y clave, y elige tu perfil. Las incidencias, Sin asignar, hilos y estados llegan del servidor cada 30 s (arriba sale «Desde el servidor»). También se puede comentar, cambiar el estado, asignar y crear incidencias: los cambios pasan por el servidor con tu usuario de ATGO, se confirman, se comprueban campo a campo y nunca se repiten solos. En el PC con la extensión manda su pestaña de ATGO; si deja de sincronizar 6 min, el servidor hace de respaldo.
- **Avisos:** avisos de Windows y recordatorios del día (resumen matinal, técnico sin actividad, visitas sin cerrar, horas para marcar sin asignar olvidadas e informe de control en COORD).
- **Apariencia:**
  - **Menú lateral** (diseño nuevo): **Solo iconos** (no se abre solo; el nombre sale al dejar el ratón sobre el icono), **Al pasar el ratón** (se abre tras medio segundo encima) o **Con texto**. El botón »/« de arriba del menú cambia entre iconos y texto.
  - **Diseño nuevo (prueba):** menú lateral con las secciones y las herramientas del día, tonos claros, Mi día en dos columnas e Incidencias con cada línea sombreada del color de su estado.
  - **Tema** (como Windows, claro u oscuro), **color** (naranja, azul ATGO, verde, morado o grafito), **densidad** y **zoom** (100–150 %).
  - **Accesibilidad:** **modo accesible**, que activa de una vez el alto contraste, el foco visible, los botones grandes, los enlaces subrayados y quita las animaciones; cada opción se puede activar por separado y hay una letra de lectura fácil. Siempre activo: «Saltar al contenido», foco dentro de las ventanas y nombres para lectores de pantalla.
- **Equipo:** perfil activo y gestión de perfiles, elegir el perfil según el usuario de ATGO y nómina de técnicos.
- **Festivos** (nacionales incluidos; se añaden los autonómicos y locales) · **WhatsApp** (plantillas de la ficha y teléfonos de los técnicos).
- **Datos:** copia automática en **OneDrive** (cada 10 minutos y una por día de los últimos 7) y manual, **exportar a Excel** (incidencias), informe semanal, espacio usado y **diagnóstico**.
- **Atajos:**
  - `1`–`4`: pestañas.
  - `J` / `K`: moverse por la lista; `Enter`: abrir la ficha.
  - `A`: asignar; `C`: comentar.
  - `Ctrl+K` o `/`: buscador de tickets y acciones.
  - Clic derecho sobre un ticket: menú rápido.
  - `?`: chuleta de atajos.

## Tus datos
Las incidencias vienen de ATGO y no se guardan fuera del navegador. Las notas, la nómina y los perfiles, las preferencias, las cerradas y los informes se guardan **solo en este equipo**. Para no perderlos o pasarlos a otro equipo: ⚙ › Datos › Copia de seguridad (o la copia automática en OneDrive). Lo antiguo se limpia solo para no llenar el navegador; nunca notas, perfiles ni ajustes.

## Para desarrollo

| Archivo | Contiene |
|---|---|
| `index.html`, `styles.css` | Estructura y estilos |
| `dia.js` | Mi día, novedades, avisos, ficha, notas, hilos, buscador y copia de seguridad |
| `herramientas.js` | Cerradas, material, caducidad, ruta y GLS, técnico sugerido, informe semanal y OneDrive |
| `edicion.js` | Escrituras en ATGO (comentario, estado, asignar, lote) con su comprobación |
| `panel.js` | Sin asignar, recomendación, duración, reincidencias, asignación en bloque y coordenadas |
| `coord.js` | Panel de Control de COORD, informes en Excel y tabla densa de Incidencias |
| `prioridades.js` | Qué hacer ahora y Mañana listo |
| `almacen.js` | Almacén: stock de técnicos y operaciones, búsqueda y cruce del material con las incidencias |
| `app.js` | Configuración (`ZONAS_BASE`, perfiles, estados), Incidencias, WhatsApp de la ficha y recepción de ATGO |
| `ajustes.js` | Ajustes, perfiles y nómina, apariencia y accesibilidad, novedades, atajos, avisos del día y Excel |
| `atgo-sync.js` | Sincronización que corre dentro de la pestaña de ATGO (la extensión lleva su copia; el favorito carga esta) |
| `sw.js`, `manifest.webmanifest`, iconos | Instalación y funcionamiento sin conexión |
| `extension/`, `despacho-extension.zip` | Extensión de Edge/Chrome |
| `tests/` | `pruebas.js` (sin dependencias) y `arranque.mjs` (navegador sin pantalla). GitHub Actions las ejecuta en cada cambio |
| `docs/` | Estado del proyecto, implantación en empresa y propuestas pendientes |

- **Publicar:** sube los cambios a `main`; GitHub Actions ejecuta las pruebas y, solo si pasan, publica los archivos de la aplicación. Antes, sube a la vez `VERSION` en `sw.js` y `APP_VERSION` en `ajustes.js` y añade la versión a `NOVEDADES`. Si cambia `atgo-sync.js`, sube también `SYNC_VERSION` (en ese archivo y en `app.js`).
- **Configuración:**
  - `ZONAS_BASE` (`app.js`): zonas, técnicos, `dsp` y `apoyo`. `OPERARIOS` de `atgo-sync.js` es solo un respaldo y debe coincidir.
  - `ESTADOS`: por nombre en `app.js` y por código en `atgo-sync.js`.
  - `REFRESCO_MIN`: minutos entre cargas.
  - `CARGA_ALTA` y `CARGA_MUY` (`app.js`): número de visitas a partir del cual la carga sale en naranja o en rojo.
- **Reglas para cambiar el código:** en `CLAUDE.md`.
