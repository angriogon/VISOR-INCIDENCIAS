# Estado del proyecto

Archivo de traspaso entre sesiones. Al empezar una sesión: «lee docs/ESTADO.md y continúa». Al terminar: «actualiza docs/ESTADO.md».
Máximo ~40 líneas: lo antiguo se resume o se borra (el detalle está en git y en `NOVEDADES` de `ajustes.js`).

## Versión actual
- `sw.js` despacho-v1.52.0 = `APP_VERSION` (ajustes.js). `SYNC_VERSION` 1.42.4 (atgo-sync.js = app.js). App Android 1.1.0 (logo nuevo). Extensión 2.3.0: descarga la sincronización firmada (`tools/firmar-sync.mjs`; clave en `%USERPROFILE%\.despacho`, si se pierde hay que generar otra y reinstalar).
- 1.35.0 (auditoría, lotes 1–5 y mejoras sin API; publicada el 2026-11-08): ver NOVEDADES. Nuevo `prioridades.js`.
  Control: `ctlPorDsp`, `CTL_EDADES`, vistas pron/esta, `revisarInformeAuto`. Nómina: `hab` y `vac[].p` ('m'/'t'). Incidencias: `tecCfg.vistaInc`.
  CSS: limpieza comprobada sin diferencias en 83.224 elementos; después, contraste AA y letra mínima de 11 px.
- Publicación: `.github/workflows/pruebas.yml` publica solo si pasan las pruebas. Pages ya usa «GitHub Actions» como fuente.

- Desarrollo en el servidor Ubuntu (`automation`, 2026-11-17): repo, claves en `~/.despacho` (comprobadas con las firmas publicadas), gh, Docker y Claude siempre abierto (`tools/sesion-permanente.sh`). Ya no hace falta el TL021A. Prueba de arranque: `NAVEGADOR=chromium` (docs/servidor-ubuntu.md).
- 1.57.0 (sync 1.44.0): Almacén por categorías de código (`almCat`: HERRA/PSA/RL- herramientas y vestuario, CRF Onsite Carrefour, B+cifra/E+cifra/D balanzas, VUELA y VEI solo en DSP1, resto Otros), tabla ordenable (`almOrden`), filtro por siglas. Reponer: cada línea trae stockMinimo/stockMaximo y atgo-sync lee además `stockMinimo.greaterThan=0,stock.lessThan=1` («,» es Y; ~1.400 líneas, +5 s); `ALM.reponer` = stock < mínimo, falta hasta el máximo.
- 1.56.0 (motor 0.5.0, sync 1.43.0): fuera Planificación (Semana, día, rutas por WhatsApp, correos del día, mapa del día, Rellenar el día, Replanificar vencidas, Excel de la semana), Propuesta del día y Copiar resumen; festivos por zona sin efecto (migración 5 limpia envíos y correos). «Mis cambios» al pie del menú (`misCambiosPie`). Nueva pestaña Almacén (`almacen.js`): atgo-sync `enviarAlmacen` lee el catálogo de los traspasos (10 páginas) + códigos conocidos y `/articulos-almacen?codAlm=X&q=stock.greaterThan=0` (~180 almacenes, ~13.600 líneas, ~35 s); el motor lo guarda (`almacen.json`), lo refresca cada 3 h (L–V 7–20 h) y lo reparte por /mensajes. Catálogo maestro con `GET /articulo` (~3.000 artículos, 0,5 s) para saber también lo dado de alta sin stock. Cruce con tickets por kits: cada modelo del motivo de apertura → equipo completo, recambios, cables (también «PARA <codArt>» y «=<codArt>»), genéricos de la marca; encaje exacto/base/variante (TM-T88V no es base de TM-T88VI; un número solo, como «4610», solo vale con el mismo tipo de equipo); alias del equipo (939404 → 9300I); «SIN MATERIAL» si no hay stock de nada del modelo. Probado con 80 aperturas reales del 3/12 y el catálogo real: 4610-1NR (impresora, cabezal, carcasa, interfaz, 2 cables), GD4400/GD4430 (pistola, cristal, «CABLE USB PARA CRF00054»), GD4590, DS4308 (escáner, cristal, 2 cables), 9300i, T120, KA21, LANE5000, AP-505.
- 1.55.0: «Libres ahora» en Mi día › Tu equipo (`libresHtml`) y etiqueta LIBRE en Incidencias (`libresInc` en render); criterio `estaLibre` (dia.js) = el de Despacho móvil (`libresHoy`).
- 1.54.0 (motor 0.4.3, sync 1.42.5): el motor sincroniza la unión de las listas `despacho-config` recibidas en 2 h (`fuentes` en config.json, `FUENTE_HORAS`); la PWA acepta una carga que cubre su perfil (`cubrePerfil`, app.js) y `setRows` quita lo ajeno. atgo-sync: `getPage` 3 intentos (4 s y 12 s) y fallo pasajero (5xx, 429, sin respuesta, red) = `atgo-status` con `lento` (ámbar, reintento en 1 min).
- 1.53.0: Novedades por perfil (`eventosPerfil`/`opDelPerfil` en dia.js: ticket actual o `e.tec`/`e.op`/de-a de reasignación en `OPERARIOS`, o comodín de `ZONAS_TEC`; COORD todo). Usado en `noVistos`, «Marcar todo visto», `notificar`, resumen de jornada y avisos de comentarios (panel.js, que guarda `tec`). 
- 1.52.0: columnas y bloques de Mi día plegables (`diaGrupo`, `.dgrupo`, en `PLIEGUE_DEF` abiertas) y riesgos vistos hasta mañana (`RIESGO_KEY`, `riesgoVisto`/`riesgoMarcar`; por incidencia y peso; en la copia; también en Qué hacer ahora y su contador).
- 1.51.0: Mi día como mesa de trabajo (dia.js: `diaCifrasHtml`, `ahoraLista`/`ahoraHtml`/`ahoraAsignar` por asignarLote, `equipoAvisos`/`equipoHtml`, `pilotoHtml`, `NOV_TIPOS`/`novTipo`). Diseño nuevo: `.herr` oculto y todas las herramientas en el menú lateral; 3/2/1 columnas.
- 1.50.0: Sin asignar › Asignadas (`sinVista` 'asig', `asigCargar`/`asigHtml` en panel.js; revisadas en `ASIG_KEY`, en la copia) desde `/asignadas?dias=` del motor 0.4.2 (eventos XXX→técnico y bajas de la bolsa, con la propuesta de `sombra`).
- 1.49.0: cercanía en `recomendar` (panel.js: `cercaDe`, `coordsDe`, `kmEntre`, `CERCA_KM` 25, `CERCA_DIAS` 7; coordenadas de `geoCache`, `precargarGeo` sitúa la población de las Sin asignar de tus zonas). Si va cerca otro día cuenta la carga de ese día; `sinSet` pone esa fecha. Menú lateral: `menuLateral` iconos (fijo, por defecto) · auto (`.abierto` tras 500 ms) · texto. Motor 0.4.1: la sombra conserva `dispatcher_geo_v1`.
- Red de la empresa: bloquea el 8443 (ERR_CONNECTION_TIMED_OUT). `servidor/funnel-despacho.sh` crea el nodo de Tailscale «despacho» (Docker, modo usuario, UDP 41642) con Funnel en su 443 hacia 127.0.0.1:8791; el 443 del servidor sigue solo en la tailnet. Estado en `~/.despacho/tailscale-despacho`. El 8443 sigue activo.
- 1.48.0: piloto fase 1 (motor 0.4.0): página sombra = la PWA servida desde el repositorio en `http://127.0.0.1:8791/app/` (solo dentro del navegador del motor, `servirApp`), con `claveSombra` de solo lectura y los perfiles que manda la PWA en /config (`perfiles`). `cicloSombra` (cada min, L–V) guarda `recomendar` de cada sin asignar en `propuesta`; `compararSombra` apunta en `sombra` cuando una XXX pasa a técnico. ⚙ › Servidor › Modo sombra. Además: Novedades (`segSnap.fuera`, sin comparar cargas de otro perfil), modal se cierra al pulsar fuera, menú lateral `dn-mini`/`menuLateral`, nómina nueva (`nomPuede`, `quitado`), «Hoy · fecha» y `recibirDeAtgo` sin `SRV_ATGO` al arrancar (`esServidor`).
- 1.47.0: escrituras desde la PWA por el servidor (motor 0.3.0: `DEL_USUARIO` en /pedir, ids `vistos` sin repetir, `/mensajes?espera` larga; PWA `SRV_MSGS`, `srvEnCurso`, error inmediato si el servidor rechaza). El piloto sigue sin escribir por su cuenta (`SOLO_LECTURA` en `aAtgo`).
- 1.46.0: PWA sin extensión lee del servidor (motor 0.2.0: cola `/mensajes?desde=n` con gzip, `/pedir` solo lecturas, `ultimo.json` privado). En la PWA `SRV_ATGO` hace de ventana de ATGO (`srvViaActiva`, `srvSondear` en ajustes.js; `recibirDeAtgo`/`atgoDirectoAt` en app.js); quita las capacidades de escritura.
- 1.45.0: ⚙ como ventana (`#cfgMenu` se mueve al body; `CFG_SEC`, `cfgIt`/`cfgSw`/`cfgCard`, `cfgIr`, `cerrarCfg`; interruptores `input.sw`). Secciones gen/srv/avi/apa/equ/fes/wa/dat (perf y tec pasan a «equ»). Servidor: `srvEditar` oculta el formulario si ya hay credenciales.
- 1.43.0 · piloto automático, fase 0 (solo lectura): `servidor/motor.mjs` (Chromium sin pantalla con ATGO, inicio de sesión con `~/.despacho/atgo.json`, atgo-sync firmado, historial SQLite en `~/.local/share/despacho-motor/historial.db`: tablas carga/ticket/evento, API en 127.0.0.1:8791 publicada con Tailscale Funnel en :8443). PWA: ⚙ › Servidor (`srvHtml`/`srvRevisar`, `tecCfg.srvUrl`/`srvClave`; 1.43.1 Instancia) y 1.44.0 píldora «Servidor» en el menú lateral (`srvPildora`, consulta cada minuto). Primera carga real del motor el 25/11 12:21 (94 + 25 sin asignar). Plan: fase 1 sombra (propone y mide acierto), fase 2 asigna sola L–V con margen de cortesía y «La llevo yo», fase 3 planificación. El usuario aceptó cambiar la regla de confirmación para el piloto y que no funcione en fin de semana.
- 1.42.7: retirada «Hoy en directo» de Mi día (`lineaTiempoHtml`, `#secTL`, CSS `.tl-*`).
- 1.42.6: Caducidades de Mi día y avisos SLA solo en `ESTADOS_CADUCIDAD` (herramientas.js): PRESENCIAL, PTE. MOVER MATERIAL, MATERIAL PTE. FABRICANTE.
- 1.42.5: logo nuevo (ruta → pin con ✓; PWA y app Android 1.1.0, APK en ../app-despacho). Ficha: comentario + estado en un solo envío (`actuarAtgo`) y «Mover también otras de…» en Planificar (`asExtra`, va por `asignarLote`).
- 1.42.1–1.42.4: quitar la fecha de visita NO es posible en ATGO (ni desde su web, comprobado por el usuario el 23/11): sin parámetro y con `fechaVisita=` vacío la conserva; con `null` da 400. En la 1.42.4 se deshizo el intento y `asignarAtgo` avisa si se borra la fecha.
- 1.42.0: «Diseño nuevo (prueba)» (`tecCfg.disenoNuevo`, ⚙ › Apariencia; `disenoNuevo`/`dnMenu` en ajustes.js): clase `html.dn`, mueve `.tabs` a un menú lateral `#dnSide` y lo devuelve al quitarlo; todo el CSS al final de styles.css. Mi día con columnas `.dia-ca`/`.dia-cb` (`display:contents` en el diseño de siempre). Maqueta aprobada: https://claude.ai/artifact/C9ZctgUJLWb5iYLz3HzcuW. Falta que el usuario lo pruebe con datos reales antes de hacerlo el diseño por defecto.
- 1.41.0: Mi día como lista de tareas (`tareaHtml`, ids `tCad`/`tSedes`/`tConf`/`tMat`, plegadas por defecto) y herramientas con icono (`herramientasDiaHtml`, dia.js). Sin tarjetas ni menú «Más». 1.41.1: las rutas ya no cuentan como pendiente (los técnicos las ven en ATGO); el envío por WhatsApp sigue en Planificación.
- 1.40.0: Incidencias con «Seleccionar» (`incSel`, `incSelAsignar` en app.js) para reasignar varias por `asignarLote`; con el modo activo, pulsar una línea la marca (dia.js).
- Despacho móvil 1.8.0: Hoy › «Libres ahora» (`libresHoy`): técnicos del perfil ya cargados sin visitas de hoy pendientes ni en curso, con la etiqueta LIBRE (también en su fila si terminó todas); al tocar, Sin asignar.
- Despacho móvil 1.7.1: Hoy, Incidencias y Caducadas solo con los técnicos del perfil elegido (`filas()` filtra por `opsDe(E.perfil)`); al cambiar de perfil a media carga, la carga anterior se corta y no escribe en el nuevo (`recargar`).
- Despacho móvil 1.7.0 (`movil.js`): sin pestaña Buscar; Sin asignar con «Seleccionar» (`selSin`, `confirmarVarias`/`hacerVarias`: una confirmación, se guardan una a una con `asignar` y su comprobación); WhatsApp de la ficha con todos los datos (Técnico a Motivo). 1.6.0: Actividad con leídas una a una (`PA.leidas`) y deslizar configurable (`PA.desliza`, ⋮ › Deslizar en Actividad). Incidencias solo con PRESENCIAL, FUERA DE MANTENIMIENTO, PTE. MOVER MATERIAL, MATERIAL PTE. FABRICANTE, EN FABRICANTE y PUESTO OPERATIVO; el hilo solo se relee si cambia el estado o el técnico, es visita de hoy o tiene más de 6 h (carga rápida: todos). Las que pasan a otro estado quedan del día en `E.fuera` para Actividad.

## Pendiente (espera al usuario)
- Contraseña de ATGO en la extensión (S2) y dominio propio (S4): decisiones de empresa.
- Repositorio público: siguen los códigos de técnico en el código (sin servidor no se pueden sacar).
- Recogida GLS de las zonas DSP2–5 y si Canarias pertenece a algún DSP.
- Propuestas con API (docs/propuestas-dsp-coord-api.md) e implantación (docs/implantacion-empresa.md).
- Deuda técnica: pasar a módulos ES (462 funciones globales, 200+ onclick) y partir las líneas largas de las plantillas: mejor en la 2.0.

## Validado con ATGO real
- El usuario confirmó el 2026-11-08 la prueba de la 1.35 y la extensión 2.1. Claude no escribe en ATGO.
- Nueva incidencia: primer alta real correcta (2026-11-08, 2026/00/102390); Sede y Proyecto solo traen lo del cliente (comprobado el 2026-11-17).

## Descartado por ahora (el usuario lo deja para el futuro)
- Avisos de Windows por DSP en COORD, plantillas de comentario por cliente.
- Mi día sin Parados/Sin planificar/Seguimientos/Rutina/Reincidencias (el usuario lo pidió: no volver a añadirlas).

## Problemas conocidos
- Horas de ATGO: escribe la hora de España marcada como UTC («Z»/«+0000»); `isoTs` (atgo-sync.js) la lee como hora local desde la 1.39.2. Pendiente de confirmar con ATGO real.
- Barras invertidas: `node -e` y heredocs desde bash las pierden. Usar Write + un script de parche o Edit.
- Probar en local: el service worker sirve caché; desregistrarlo y vaciar `caches` antes de recargar.
- Chrome de marca no admite `--load-extension`: para probar la extensión, Chromium de Playwright.
- Nominatim no encuentra muchas direcciones de polígono/carretera: el mapa las sitúa en su población.
- Un 400 «Parameterized Exception» de ATGO al guardar puede ser un ticket corrupto en ATGO (pasó con el 2026/00/98183).

## Decisiones tomadas
- Sin build ni framework: archivos estáticos.
- Sincronización por operario (6 en paralelo) cada 2 min siempre. `codOpe.in` no funciona en ATGO.
- Escrituras en ATGO solo con confirmación y comprobación campo a campo; sin reintentos automáticos.
- Perfiles y nómina locales en cada equipo (`dispatcher_perfiles_v1`); se pasan con Exportar/Importar perfiles.
