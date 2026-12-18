# Despacho · Visor de Incidencias (PWA)

PWA para Windows del Dispatcher de Tier 1 (zona Andalucía/Extremadura). Lee incidencias de ATGO
(`https://atgo.tier1.es`), avisa y ayuda a planificar técnicos. Solo escribe en ATGO desde las
acciones confirmadas de la ficha (comentario, cambio de estado, asignar técnico/visita).
Publicada en GitHub Pages: https://angriogon.github.io/VISOR-INCIDENCIAS/

## Cómo trabajar en este repo (ahorra contexto)

- **No leas archivos enteros.** Busca con Grep el nombre de la función o la clave y lee solo ese rango.
  El índice de abajo dice en qué archivo está cada cosa.
- `index.html` solo tiene la estructura (~85 líneas). El CSS está en `styles.css` y el script principal en `app.js`:
  léelos siempre por rangos.
- No leas `README.md` ni `docs/` salvo que la tarea los necesite. Son para el usuario, no para programar.
- Para tareas largas, lee y actualiza `docs/ESTADO.md` (hecho, pendiente, problemas conocidos).
- Salidas de comandos: muestra solo errores o el final (`| tail`), nunca logs completos.

## Arquitectura

- **Sin build, sin npm, sin framework.** HTML + JS estático. GitHub Pages publica la raíz tal cual.
- **Scripts clásicos que comparten el ámbito global** (no son módulos ES). Orden de carga en `index.html`:
  `dia.js` → `herramientas.js` → `edicion.js` → `panel.js` → `coord.js` → `prioridades.js` → `alta.js` → `analisis.js` → `almacen.js` → `app.js` → `ajustes.js`. Excel (XLSX) y Leaflet se cargan
  al usarlos con `cargarLibreria` (app.js).
  El arranque de `ajustes.js` va en `DOMContentLoaded` (cuando ya existe todo).
  Las funciones se llaman entre archivos solo *en tiempo de llamada*: en el nivel superior de un archivo
  no uses nada definido en un archivo que se carga después.
- **Datos:** `rows` (incidencias cargadas) y `source` ('atgo' | 'excel'), en `app.js`.
  Cada ticket se identifica con `tkey(r)`.
- **Perfiles:** `ZONAS_BASE` (todas las zonas, con `apoyo`) → `ZONAS` = solo los técnicos del perfil activo
  (`PERFIL`, `perfilCfg` en `dispatcher_perfiles_v1`). `OPERARIOS`/`TECNICOS` salen de `ZONAS`; para la lista
  completa usa `TODOS_OPS` (todos los perfiles) o `BASE_OPS`/`ZONAS_BASE` (todas las zonas; `dsp` = perfil de la zona, sin `dsp` = DSP1), y `zonaOps(zona)` para los técnicos
  que pueden atender una zona. Los técnicos fuera de ZONAS_BASE se agrupan en una zona con el nombre de su perfil (`perfilDeOp`).
  Selector de técnico único: `opcionesTecnico` (panel.js). Ventana de perfiles: `abrirPerfiles` (ajustes.js).
  Nómina (⚙ › Técnicos, `abrirNomina` en ajustes.js): altas, zona/DSP y bajas en `perfilCfg.nomina`; se aplica sobre `ZONAS_BASE`
  al arrancar (`NOMINA`/`moverEnZonas` en app.js). Los no disponibles (`noDisponible(op, fecha)` = baja o vacaciones `nomina[op].vac`) no salen en los paneles ni se proponen al asignar (recomendar, opcionesTecnico, render).
  A atgo-sync se manda `operarios` (perfil activo, lo que se sincroniza) y `permitidos` (todos, a quién se puede asignar).
- **Persistencia:** `localStorage` con claves `dispatcher_<nombre>_v1`, siempre vía `lsGet`/`lsSet` (o `lsTexto`/`lsPonTexto`/`lsQuita` para textos sueltos; dia.js).
  Si añades datos nuevos, inclúyelos en `exportBackup`/`restoreBackup` (dia.js).
  El handle de OneDrive va en IndexedDB (`IDB`, herramientas.js).
- **Sincronización ATGO:** `atgo-sync.js` se ejecuta *dentro* de la pestaña de ATGO y habla con la PWA por `postMessage`.
  La extensión descarga la publicada, comprueba su firma (`atgo-sync.firma.json`, `syncFirmada` en background.js) y la ejecuta en su pestaña vigilada; si no es válida, usa la última válida o su copia `extension/atgo-sync.js`. El favorito carga la publicada.
  Con la extensión los mensajes van por el puente `{__despacho:'de-atgo'|'a-atgo'|'a-extension'|'puente'}` (`ATGO_PUENTE`/`puenteAtgo` en app.js; `puente-atgo.js` y `puente-despacho.js`):
  - ATGO → PWA: `atgo-data`, `atgo-hilo`, `atgo-estado`, `atgo-editado`, `atgo-status`, `atgo-hello`
    (se reciben en `app.js`, `window.addEventListener('message', …)`).
  - PWA → ATGO: `despacho-ready`, `despacho-config` (lista de técnicos = `TODOS_OPS`), `despacho-refresh`, `despacho-hilo`, `despacho-editar`, `despacho-estado`, `despacho-almacen` (→ `atgo-almacen` y `atgo-almacen-prog`, solo lectura).
  - Con un campo en uso (`ocupado()` en app.js) no se repinta: `atgo-data` queda en `atgoEnCola` y `refreshVisible` marca `refrescoPendiente`.
  - El token de ATGO nunca sale de su pestaña. No cambies eso.

## Índice de archivos

| Archivo | Contiene |
|---|---|
| `index.html` | Estructura: cabecera, pestañas y contenedores de las vistas (`viewDia`, `viewSin`, `viewInc`, `viewAlm`, `viewCtl`) |
| `styles.css` | Estilos. Al principio, el sistema de diseño: `--acento` (color elegido), `--marca` (textos), `--marca-fondo` (rellenos con texto blanco), `--warn`; letra de 11 px como mínimo; iconos con `ico()` (dia.js) |
| `app.js` | Configuración (`ZONAS_BASE`, perfiles, `ESTADOS`, `COLS`, `TEC_DEF`/`tecCfg`), carga Excel, `render()` (Incidencias), filtros (`filtroInc`, filtros guardados), `estadoPill`, festivos y `nextWorkday`, WhatsApp de la ficha (`abrirWa`, plantillas), `showTab()`, `applyAtgo` (con `cargaSospechosa`), recepción de mensajes de ATGO |
| `ajustes.js` | `APP_VERSION`, `NOVEDADES` (se ven las 5 últimas + `ANTERIORES`), ⚙ (`renderCfg` por secciones), menú lateral (`disenoNuevo`, grupos Trabajo · Almacén · Herramientas, `misCambiosPie`), perfiles, nómina, apariencia (color `ACENTOS`, densidad, accesibilidad `ACC_OPS`, foco en ventanas `vigilarVentana`), atajos de teclado, menú contextual, acciones del buscador (→), asistente, migraciones, resumen matinal y técnico sin actividad, exportar a Excel |
| `dia.js` | Diagnóstico (`diagLog`, al principio para registrar los fallos de arranque), Mi día (`renderDia`), novedades (`trackChanges`), avisos de Windows, ficha (`openTicket(key, tab)`/`renderFicha` con pestañas Resumen·Actuar·Historial), notas y seguimientos, hilos ATGO (`HILO_SISTEMA`), progreso de ruta (`rutaHoy`), buscador Ctrl+K, copia de seguridad |
| `herramientas.js` | Zona por provincia (`zonaTicket`) y sede genérica con el sitio leído del hilo (`sedeGenerica`, `lugarHilo`, `PUEBLOS`), cerradas 15 días, material (PTE. MOVER MATERIAL), caducidad/SLA, ruta Google Maps y GLS, técnico sugerido, `mailto`, informe semanal, copia en OneDrive (`IDB`) |
| `edicion.js` | Actuar en ATGO: comentario, cambio de estado, asignar y lote (`enviarLoteAtgo`) con comprobación campo a campo |
| `panel.js` | Sin asignar y buzón (`recomendar`, cliente en corto `clienteCorto` con nombres del usuario en `tecCfg.clientes`, misma sede: `mismaSede`/`sedeAvisoHtml`/`sedeConfirmHtml`), aviso de sincronización, respuestas rápidas, duración (`minutosTexto`, `duracionInfo`, `estimarMin` puede ser null) y carga en horas, conflictos, reincidencias, asignación en bloque (`asignarLote`), replanificar a un técnico ausente (`abrirReplanificar`, `replanProponer`), línea de tiempo, pliegues, coordenadas (`geocodificar`, `situar`, `kmEntre`; Leaflet para el mapa nacional) |
| `coord.js` | Perfil COORD: pestaña CONTROL (`renderControl`, `ctlListas`/`ctlFiltradas`, filtros `ctl`, `ctlPorDsp`, antigüedad), Excel por lista (`ctlExcel`), informe (`ctlInforme`, `revisarInformeAuto`) y tabla densa de Incidencias (`incTablaHtml`). `esCoord()` decide las pestañas al arrancar (app.js) |
| `prioridades.js` | Ventanas de ayuda al DSP: Qué hacer ahora (`queHacerLista`), Mañana listo y `visitaTrasCaducar` |
| `almacen.js` | Pestaña Almacén (`renderAlmacen`, estado `almVer`; categorías por código `almCat`/`ALM_CATS`, orden `almOrden`, filtro de siglas `almVer.tec`; VUELA/VEI/AMAYA solo en DSP1 `almAndalucia`; técnicos sin DSP fuera (`almSinDsp`); reponer `ALM.reponer` = stock < mínimo, vista `almVer.rep`; vistas `almVer.vista` 'sin'/'cob' con `almTk`; cambios por día `almFotos`; filtros `almVer.rol`/`mm`/`piden`): stock en positivo por técnico (`almInfo` clasifica: técnico/operaciones/otros) y búsqueda. Datos `ALM` en IndexedDB (`IDB` 'almacen'), se piden con `almPedir`/`almAuto` y llegan en `recibirAlmacen`. Catálogo maestro `ALM.cat` (`/articulo` de ATGO, con stock o sin él; `almRol`: equipo/pieza/cable, `almTokens`: modelos). Cruce con tickets: `almModelos` (modelo del motivo de apertura y los comentarios, `almTextoTicket`) → `almMaterial` → un `almKit` por modelo (`almEncaje`: exacto/base/variante; equipo, recambios, cables, genéricos de la marca; `sinMaterial` si no hay stock), `almQuien` (más cercano), `almOpsCon` (selector «tiene material»), `almFichaHtml` y `almSinHtml` |
| `alta.js` | Ventana «Nueva incidencia» (`abrirAlta`): buscadores, confirmación y resultado. El alta la hace `altaCrear` en `atgo-sync.js` |
| `analisis.js` | COORD: informes por cliente y proyecto, tendencias (`coordFotoHoy`), indicadores por técnico, equilibrio, mapa nacional. También `primeraVisitaResumen` (informe semanal) |
| `movil.js` + `movil.firma.json` | Despacho móvil: vista que se abre dentro de la página de ATGO con un favorito (`tools/movil/favorito.txt`) que comprueba la firma. Lee con `leer()` (GET); escribe solo al asignar (`guardarFicha()`) y en Estado / comentar (`escribirAtgo`: `ponerEstado`/`comentarHilo`, comprobados en `estadoYComentario`), siempre tras confirmar. Pestaña Almacén: `vistaAlm`. Teléfonos y frases rápidas de la PWA por `GET /equipos` (`telDe`, `frasesM`). Almacén (`cargarAlmacen`): catálogo y códigos una vez al día, stock en positivo de los almacenes del perfil cada 3 h (`AG` en `despachoMovilAlm_v1`); el cruce es `almCruce` de almacen.js copiado (`matM`, `etiquetaMat`, `fichaMat`, `opsConM`). Buscar: `abrirBuscar`/`buscarHtml`. Hoy | Mañana: `diaHoy`, `rutaManana`/`vistaManana`. Misma sede o pueblo al asignar: `cercanosM` (con `sedeKey` y `poblacionDe` copiados), `etiquetaSede`, «Recomendados · ya van allí». Técnicos y DSP: los de la PWA, que pide al servidor (`cargarEquipos` → `GET /equipos` del motor, con la dirección y clave de su menú › Servidor; `aplicarEquipos`, `zonasDe`/`opsDe` con `EQ.tecs`); sin servidor, `ZONAS_BASE`. **No se edita a mano:** la fuente es `tools/movil/plantilla.js` → `node tools/movil/generar.js` (pone las copias literales de la PWA, que las pruebas exigen idénticas) → `node tools/firmar-sync.mjs`. Simuladores con ATGO simulado en `tools/simuladores/` (`asig.mjs`, `act.mjs`, `app.mjs`, `sede.mjs`, `vistas.mjs`, `estado.mjs`). No forma parte de la PWA ni de `SHELL` |
| `android/` | App Android «Despacho»: ATGO en una ventana que inyecta `assets/cargador.js` (abre Despacho móvil firmado). Se genera con `sh tools/construir-app.sh` (Docker); la clave de la app está en `%USERPROFILE%\.despacho`. Solo se reinstala si cambia la propia app (sube `versionCode`/`versionName`) |
| `servidor/` | Motor del servidor «automation» (`motor.mjs`: ATGO sin pantalla + historial SQLite + API; almacén cada 3 h los laborables y bajo petición (`pedirAlmacen`, `almacen.json`); `instalar.sh`: servicio `despacho-motor` y Funnel :8443; `funnel-despacho.sh`: nodo «despacho» en Docker con Funnel :443 para la red de la empresa). No forma parte de la PWA. Fase 0: solo lectura (`SOLO_LECTURA`); da a Despacho móvil los técnicos de la PWA (`GET /equipos`, `equiposDe`; desde el origen de ATGO solo eso); también hace de pestaña de ATGO para la PWA sin extensión (`/mensajes`, `/pedir` ↔ `SRV_ATGO` en ajustes.js), incluidos los cambios que el usuario confirma (`DEL_USUARIO`, cada id una sola vez); fase 1 (modo sombra): abre la PWA en `127.0.0.1:8791/app/` (`servirApp`, `cicloSombra`) y compara `recomendar` con lo que asigna el usuario (tablas `propuesta`/`sombra`; `afinarSombra` recalcula con el técnico que tiene el ticket 1 h después); las escrituras del piloto deberán cumplir la política aprobada por el usuario (L–V, verificación, sin reintento) |
| `tests/pruebas.js` | Pruebas sin dependencias (duración, caducidad, coherencia de listas y versiones). GitHub Actions las ejecuta |
| `atgo-sync.js` | Sincronización dentro de ATGO (lista `OPERARIOS`, códigos de `ESTADOS`, `REFRESCO_MIN`, edición, lectura del almacén `enviarAlmacen`) |
| `sw.js` | Service worker: `VERSION` y lista `SHELL` de archivos cacheados |
| `extension/` + `despacho-extension.zip` | Extensión Edge/Chrome: guardián de la pestaña de ATGO (`background.js`), puentes e inicio de sesión automático. Ejecuta su copia de `atgo-sync.js` |

## Reglas al cambiar código

1. **Sube `VERSION` en `sw.js`** en cada cambio publicado; si no, la app instalada no se actualiza.
   Súbela igual en `APP_VERSION` (`ajustes.js`) y añade la versión a `NOVEDADES`: deja solo las 5 últimas (la más antigua sale y,
   si era importante, se resume en `ANTERIORES`; actualiza `ANTERIORES_HASTA`). Si cambias `atgo-sync.js`, sube `SYNC_VERSION`
   en él y en `app.js` (Despacho avisará de recargar la pestaña de ATGO).
2. Si creas un archivo nuevo que carga la app, añádelo a `SHELL` en `sw.js` y a `index.html`.
3. **Técnicos duplicados:** `ZONAS_BASE` (app.js) manda; `OPERARIOS` (atgo-sync.js) es el respaldo y debe coincidir.
   Asignar: siempre por `asignarLote` (también una sola) y técnico recomendado por `recomendar` (sugerirTecnico lo usa).
   Lo mismo con estados: por nombre en `ESTADOS` (app.js) y por código en `atgo-sync.js`.
4. Si cambias `atgo-sync.js` o `movil.js` (sube `MOVIL_VERSION`), ejecuta `node tools/firmar-sync.mjs`: la extensión lo descarga y solo lo ejecuta con firma válida, sin reinstalarse (las pruebas fallan si falta la firma). La clave privada está en `%USERPROFILE%\.despacho` y nunca va al repositorio. Si cambias la propia `extension/` (guardián, puentes, permisos), sube su versión en `manifest.json`, copia antes `atgo-sync.js` a `extension/` y regenera `despacho-extension.zip`.
5. No elimines funcionalidades existentes al añadir otras. Si retiras algo, quita también su CSS, sus textos y, si guardaba datos,
   añade su clave a la migración de limpieza (`MIGRACIONES` en ajustes.js). No dejes archivos ni código sin uso.
6. Cualquier escritura en ATGO debe pedir confirmación, verificarse después y no reintentarse sola.
7. Textos de la interfaz en español de España, cortos y claros.
8. Si cambia el comportamiento visible, actualiza solo la sección afectada del README.
9. Antes de dar algo por terminado: `for f in *.js extension/*.js; do node --check "$f"; done`, `node tests/pruebas.js` y,
   si puedes, `tests/arranque.mjs` (necesita `playwright-core`; en GitHub Actions se ejecuta solo).
   Preferencias en `tecCfg` se guardan en `dispatcher_preferencias_v1`; teléfonos y GLS en `dispatcher_tecnicos_v1` (`saveTec`).
10. Para parchear con barras invertidas (regex), usa Edit/Write o un archivo de parche: `node -e` desde bash las pierde.
11. Probar en local: `.claude/launch.json` (servidor en el puerto 8765). El service worker sirve caché: antes de recargar,
    `navigator.serviceWorker.getRegistrations()` → `unregister()` y vacía `caches`.
