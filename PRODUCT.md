# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Integrantes de los Equipos Básicos de Salud (EBS) de la Red de Salud de Ladera E.S.E. (Cali): enfermería, auxiliares, promotores y otros perfiles que visitan viviendas en los territorios de ladera y diligencian la ficha de caracterización poblacional SI-APS durante la visita. Usan principalmente tablet o celular en terreno —dentro de la vivienda o en la puerta, con luz de día y conexión intermitente— y en menor medida un computador para revisar o corregir fichas después.

Un segundo público, no confirmado como usuario directo, son los supervisores que revisan fichas, alertas y planes de cuidado desde el historial.

## Product Purpose

Encuesta APS captura la ficha de caracterización SI-APS (instrumento imprimible 2025 del Ministerio de Salud) por vivienda, familia e integrante; aplica las 160+ reglas de negocio del instrumento en el momento de la captura; deriva alertas clínicas y de entorno con prioridad (inmediata / prioritaria / regular) y el semáforo de riesgo familiar; y guarda cada ficha en la base de datos de la entidad, con cola local cuando no hay red. El éxito es una ficha completa, coherente y guardada al terminar la visita, con sus alertas convertidas en acciones del plan de cuidado.

## Positioning

La única herramienta que valida el instrumento SI-APS completo mientras se diligencia —en el dispositivo, sin red— con el mismo motor de reglas que corre el servidor, de modo que lo que el encuestador ve en la vivienda es exactamente lo que la base va a aceptar.

## Operating Context

- **Inicio de sesión** (`login.html`): acceso por número de documento y contraseña; en el primer ingreso se exige crear una contraseña propia. El rol es el perfil asistencial del ítem 14 o administrador; los ítems 10 y 12‑14 se firman desde la sesión. Tras 20 minutos sin actividad la aplicación se bloquea y pide la contraseña de nuevo (RN‑223.6). Ver `ROLES_Y_PERMISOS.md`.
- Vista **Inicio**: total de fichas; «¿Ya fue caracterizada?» (RN-230); «¿Capita con la Red Ladera?», que consulta por documento la población capitada que envía cada EAPB (RN-231); la población caracterizada por EAPB, con su porcentaje y cuánta capita con la Red, en barras (RN-234; con internet, cada quien con las fichas que ve); fichas que requieren atención (situación inminente, hacinamiento, plan pendiente), que llevan al historial filtrado; y accesos rápidos.
- Vista **Nueva Encuesta**: el instrumento completo en una sola página larga, en el orden impreso (secciones 1 a 6 y cierre), con bloques repetibles por familia e integrante, índice de secciones, navegador de pendientes al intentar guardar y validación en vivo campo a campo. Al comienzo del plan de cuidado, un **resumen de alertas** se actualiza mientras se diligencia (sin pulsar «Guardar»): riesgo familiar y alertas agrupadas por plan (vivienda, familia, persona) con su prioridad. Las coordenadas se capturan con el GPS o, con el botón «Digitar coordenadas», a mano (se puede pegar «lat, lon» de Google Maps), en zona urbana y rural. «Guardar avance» deja la ficha a medias en el equipo y «Empezar otra» abre una nueva sin perderla; el plan de cuidado nunca impide guardar (RN‑222).
- Vista **Historial**: fichas locales y de la base, con estado de sincronización, estado del plan de cuidado, el EBS y quien la diligenció, familias y personas de la vivienda, búsqueda por número de ficha o por documento del funcionario del EBS que la diligenció (ítem 13), filtros, detalle, la ficha completa para imprimir o guardar en PDF (RN-232), corrección y evolución del plan de cuidado: lo registrado en el plan sólo se completa, y cambiarlo exige autorización del usuario maestro (RN-228). «Completar integrantes» agrega después a los integrantes declarados en el ítem 51 que no estaban en la visita, sin tocar lo registrado (RN-051). Arriba, **Sin terminar** lista las fichas dejadas a medias en este equipo —aún no cargadas a la base— con «Continuar» y «Descartar».
- Flujo de trabajo real: consentimiento → situación inminente → vivienda → familias → integrantes → plan de cuidado (puede diferirse) → cierre → guardar. Una visita puede cerrarse como incompleta por causa externa.
- **Instalación** (`instalar.html`): una página pública con los pasos de Android o de iPhone según el equipo, enlazada desde el acceso y el menú del usuario sólo en teléfono o tableta y mientras no esté instalada. Una versión nueva se guarda sola al abrir con señal y se avisa abajo, sin recargar nada en mitad de una visita; queda aplicada la próxima vez que se abra.
- Sin conexión la ficha queda en el dispositivo y se sincroniza después con «Sincronizar ahora», en el módulo de sincronización de Inicio (junto al total de fichas): dice cuántas fichas faltan, si hay señal, el avance de la subida y cuándo se sincronizó por última vez; al terminar trae también lo que otros dispositivos guardaron en la base. No hay subida automática al volver la red.
- Corregir una ficha reusa el mismo formulario y reemplaza el registro, desde cualquier dispositivo: si la ficha no está en el equipo se trae de la base, según los permisos del rol.
- El formulario incluye las variables del **anexo técnico SI-APS APS124CCFP v7** (junio 2026), con su código A{registro}.{variable} junto a cada pregunta; los módulos materno, laboral y de asbesto son opcionales.
- Apartado **Reportes** (coordinación —la coordinadora y los líderes de zona—, administrador y maestro, con «Reportes» en el menú del usuario): un menú lateral reúne el tablero de población, la productividad y las descargas. Su estructura sigue los tableros SI-APS del Ministerio; su aspecto, el de la aplicación.
- **Tablero de población**: una sola página con lo esencial para el seguimiento de la población caracterizada en un período —de cada vivienda, su visita más reciente, sólo con consentimiento—, con filtros de período, EBS, comuna y territorio. Siete paneles: la cadena viviendas → hogares → familias → personas (con los hogares declarados sin caracterizar), los grupos de atención prioritaria (gestantes, discapacidad, primera infancia, personas mayores, víctimas del conflicto), personas por curso de vida y sexo, el riesgo familiar, las necesidades por atender (sin afiliación, con barreras de acceso, con una condición de salud sin atención ni tratamiento, con alerta nutricional, menores de 6 meses sin lactancia exclusiva y viviendas con hacinamiento), las enfermedades crónicas diagnosticadas y las viviendas por comuna (por territorio al elegir una comuna). Cada panel se lee como tabla y el tablero se descarga como CSV; el detalle de cada ficha sale en las descargas. Sólo cuentas, nunca personas; sin mapa, porque la ubicación de las viviendas es un dato sensible.
- **Productividad**: cifras de un período (fichas, viviendas, hogares, familias, personas, días con fichas, promedio por día, plan pendiente), fichas por día o por semana, y las viviendas por territorio en barras (lo que se ve al abrir; estaba en Inicio hasta el 04/12/2026), con «Tabla» para verlas en tabla; «Agrupar por» cambia a una tabla ordenable por EBS, comuna, barrio, persona que diligenció, día, semana o mes, con filtros de EBS, comuna y persona; quien no tiene fichas aparece en cero. Se descarga como CSV para Excel.
- **Descargas**: revisa las incidencias de un período y descarga el archivo plano APS124CCFP para PISIS, que se firma digitalmente fuera de la aplicación, y las fichas del período en Excel.

## Capabilities and Constraints

- Stack: HTML, CSS y JavaScript sin framework (scripts globales), servidor Node en desarrollo y funciones serverless en Vercel; PostgreSQL (Neon). Sin bundler: los estilos viven en `styles.css` y el marcado en `index.html`.
- Dependencias de interfaz servidas desde la propia aplicación (`vendor/`), para que abra sin señal: Phosphor Icons (`ph ph-*`), SweetAlert2 para avisos, Plus Jakarta Sans y JetBrains Mono. Ningún CDN.
- Se instala como aplicación web (PWA) en Android e iOS, sin tienda, cuenta ni firma: `manifest.webmanifest`, `sw.js` (guarda los archivos de la aplicación, nunca `/api/`; la versión es el contenido de los archivos, no hay número que subir), `pwa.js` y la guía `instalar.html`. Toda página o script nuevo va también en la lista de `sw.js`; `pruebas/pwa.test.js` falla si falta. Recorrido sin red en teléfono emulado: `npm run e2e:pwa`.
- Terminología fija del instrumento: ficha, vivienda, hogar, familia, integrante, plan de cuidado, alerta, impedimento, RN-### (código de regla), EBS, UZPE, territorio y microterritorio, CUPS/NoCUPS.
- Los textos de los ítems, las etiquetas de catálogo y los mensajes de las reglas son parte del instrumento: no se reescriben con criterio de diseño.
- Ids y atributos `data-*` del formulario son contrato con `formulario.js`, `reglas.js`, `correccion.js` y las pruebas jsdom; un rediseño cambia clases y estilos, no ese contrato.
- Pruebas: `npm test` (jsdom) y `npm run test:bd` (contra la base) deben seguir pasando.
- Pendiente / no decidido: paginación del historial.

## Brand Commitments

- Entidad: **Red de Salud de Ladera E.S.E.**; su logo (`logo ladera.jpg`, tres figuras entrelazadas en azul, rojo y verde con el nombre en azul) es la referencia obligatoria de identidad y de paleta. El usuario pidió que la interfaz se base en él y en sus colores, retirando el fondo de la imagen si hace falta.
- Nombre de la herramienta: **Encuesta APS** (se mantiene junto al logo de la entidad).
- Colores medidos del logo: azul `#0060a0`, rojo `#e02828`, verde `#009858`, sobre blanco.
- Voz: institucional, clara, en español de Colombia, sin anglicismos ni exclamaciones; los mensajes nombran el problema y la corrección.

## Evidence on Hand

- `logo ladera.jpg` (750×415, JPG con fondo blanco).
- `SI-APS - Poblacional instrumento identificación v2-imprimible 2025.pdf`: el instrumento oficial que la ficha reproduce.
- `lineamiento-equipos-basicos-territorios-atencion-primaria-salud-2026.pdf`: lineamiento de los EBS.
- `REGLAS_DE_NEGOCIO.md`: las reglas RN-001 a RN-228 con su justificación, y el bloque 13 del anexo técnico.
- `bd/sispro/anexo_APS124CCFP_v7.md`: el anexo técnico de reporte SI-APS (fuente APS124CCFP) y `bd/sispro/tablas/`: las tablas de referencia de SISPRO que usan los catálogos.
- No hay fotografías, testimonios, cifras de cobertura ni material de comunicación de la entidad: no se inventan.

## Product Principles

1. Lo que se ve en la vivienda es lo que acepta la base: una sola fuente de reglas, aplicada en vivo.
2. La ficha primero, el plan después: nada impide guardar lo que ya se capturó; lo pendiente se muestra, no se bloquea.
3. Cada aviso nombra el campo, el problema y la corrección, y lleva al campo.
4. Terreno ante todo: legible a plena luz, operable con el pulgar, tolerante a la falta de red.
5. El instrumento manda: orden, numeración y textos oficiales se respetan.

## Accessibility & Inclusion

Uso en exteriores y en viviendas con poca luz: contraste alto y objetivos táctiles amplios. Los textos de error y advertencia se diferencian por color y por texto, nunca sólo por color. Se respeta `prefers-reduced-motion`.
