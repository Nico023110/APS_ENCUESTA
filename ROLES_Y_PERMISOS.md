# Roles, permisos y acceso — Encuesta APS

Referencia del control de acceso de la aplicación. Complementa a
`REGLAS_DE_NEGOCIO.md` (RN‑223.6, RN‑224 y RN‑225) y al lineamiento de Equipos
Básicos de Salud 2026. La implementación vive en `roles.js` (matriz, compartida
por navegador y servidor), `api/_auth.js` (claves, sesiones, guardia) y
`sesion.js` (puerta, bloqueo por inactividad y firma del formulario).

## 1. Quién es un usuario

Un usuario es un **funcionario** (`aps.funcionario`: tipo y número de documento,
nombre, perfil profesional, equipo) con una cuenta de acceso (`aps.usuario`).
Inicia sesión con su **número de documento** —el mismo del ítem 13 del
instrumento— y una contraseña.

El **rol** es su perfil asistencial del ítem 14, un rol de coordinación del
EBS, «administrador» o «maestro»:

| Rol (`usuario.rol`) | Etiqueta | Nivel |
|---|---|---|
| `medicina` | Medicina | profesional |
| `enfermeria` | Enfermería (profesional) | profesional |
| `psicologia` | Psicología | profesional |
| `trabajo_social` | Trabajo social | profesional |
| `odontologia` | Odontología | profesional |
| `nutricion` | Nutrición y dietética | profesional |
| `fisioterapia` | Fisioterapia | profesional |
| `terapia_ocupacional` | Terapia ocupacional | profesional |
| `auxiliar_enfermeria` | Auxiliar de enfermería | técnico |
| `gestor_comunitario` | Gestor / Promotor comunitario en salud | técnico |
| `tecnico_saneamiento` | Técnico en salud pública / saneamiento | técnico |
| `otro` | Otro perfil del EBS (exige aclaración, RN‑014) | técnico |
| `coordinador_ebs` | Coordinación EBS | coordinación |
| `lider_ebs` | Líder de zona EBS | coordinación |
| `administrador` | Administrador | administrador |
| `maestro` | Usuario maestro | maestro |

El instrumento no distingue permisos entre profesiones; lo que distingue es el
**nivel**:

- **Profesional y técnico** (el personal asistencial): crean fichas, las ven y
  evolucionan su plan de cuidado —el profesional, el de las fichas de su
  equipo; el técnico, el de las suyas—. Una ficha **ya guardada no la
  corrigen** sin una autorización de la coordinación o del maestro, ni la
  propia. No ven usuarios ni el reporte.
- **Coordinación** (la coordinadora del EBS y los líderes de zona): todo lo de
  la captura sobre cualquier ficha —verla, corregirla, evolucionarla, cambiar
  lo registrado en su plan y autorizar a otros a corregirla—, el reporte SI‑APS
  y **crear** cuentas del personal asistencial. **No modifica** cuentas, **no
  restablece** claves y **no elimina** fichas. No pertenece a un EBS: lidera
  zonas, y cada zona agrupa varios EBS. Se crea **sin equipo** y con su zona
  como cargo; al diligenciar una ficha indica en el ítem 10 el EBS de esa
  visita, que debe estar registrado. Firma el ítem 14 con el perfil que se le
  indique al crearla (si no, «Otro: su cargo»).
- **Personal de apoyo a varios EBS** (enfoque diferencial, 2026‑11‑03): es
  personal asistencial —médico, enfermera, auxiliar, psicóloga, trabajadora
  social— que no pertenece a un EBS sino que apoya a los de determinadas
  comunas. Se crea **sin equipo** y con la lista de **EBS que apoya**
  (`aps.funcionario_apoyo_ebs`), que tienen que estar registrados. En el ítem
  10 elige uno de ellos, de una lista desplegable, para cada visita (con uno
  solo, queda fijo) y el servidor rechaza cualquier otro, porque el anexo SI‑APS exige en la variable
  25 del tipo 2 un EBS parametrizado en gestión técnica. Sus permisos son los
  de su nivel, y «su equipo» son todos los EBS que apoya: ve sus fichas y,
  como profesional, evoluciona el plan de cualquiera de ellas. El equipo de
  enfoque diferencial apoya a EBS006 (comuna 3), EBS074 (comuna 18), EBS064
  (comuna 20) y EBS035 (El Hormiguero), según la distribución de EBS de la
  E.S.E.
- **Personal en varios EBS** (2026‑11‑17): un profesional o técnico puede
  trabajar en más de un EBS. En «Usuarios» el campo *Equipos Básicos de
  Salud* recibe uno o varios, elegidos de los EBS registrados: el primero es
  el **principal** (`aps.funcionario.equipo_salud_id`, su equipo de base) y
  los demás van a `aps.funcionario_apoyo_ebs`; la estrella cambia cuál es el
  principal. Con la casilla *No pertenece a ninguno: sólo los apoya* no hay
  principal (enfoque diferencial). Igual que arriba: con más de uno elige en el
  ítem 10 el EBS de cada visita, ve las fichas de todos y en productividad
  cuenta en cada uno. Un código aún no registrado sólo puede ser el principal
  (el servidor crea sólo ese equipo). Cada cambio de EBS de una cuenta queda en
  `aud.evento` (campo `ebs`) con el antes y el después.
- **Personal que apoya a cualquier EBS** (enfoque diferencial, 2026‑12‑09):
  para quien va a apoyar a varios EBS sin que se sepa de antemano a cuáles.
  En «Usuarios», con la casilla *Apoya a cualquier EBS* (sólo profesionales
  y técnicos) la cuenta queda sin EBS fijos
  (`aps.funcionario.apoya_cualquier_ebs`, archivo 25). En el ítem 10 elige,
  de la lista de **todos los EBS registrados**, el de cada visita; el
  servidor sólo exige que esté registrado. La ficha se firma con ese EBS y
  cuenta para él en todos los reportes. «Su equipo» son los EBS en que ya
  registró alguna ficha: ve, completa y evoluciona las fichas de esos EBS
  (las de sus compañeros también), y en productividad aparece en cada uno.
  Con lote o Excel se pide con `"apoyaCualquierEbs": true` o con
  `"CUALQUIERA"` en `apoyo`. Queda en `aud.evento` como «apoya cualquier
  EBS».
- **Administrador**: administra (cuentas, equipos, catálogos) y consulta y
  corrige cualquier ficha; no captura.
- **Maestro**: lo hace todo y es el **único que elimina una ficha** de la
  base. Es la cuenta de quien responde por el proyecto entero: debería existir
  una sola y su perfil del ítem 14 se indica al crearla (`--perfil
  enfermeria`; si no, «Otro: Usuario maestro»).

Cada cuenta guarda además, de forma opcional, el **cargo** o zona a cargo
(«Líder Zona Norte»), el **correo** y el **teléfono** de la persona. Son datos
de contacto: no van en la ficha ni en el reporte, y no sirven para iniciar
sesión.

## 2. Matriz de permisos

| Permiso | Técnico | Profesional | Coordinación | Administrador | Maestro |
|---|:-:|:-:|:-:|:-:|:-:|
| `ficha.crear` — registrar fichas nuevas | Sí | Sí | Sí | No | Sí |
| `ficha.ver.equipo` — historial e indicadores de su equipo | Sí | Sí | — | — | Sí |
| `ficha.ver.todas` — historial e indicadores globales | — | — | Sí | Sí | Sí |
| `ficha.evolucionar.propias` — completar el plan pendiente de las fichas que él mismo diligenció | Sí | — | — | — | — |
| `ficha.evolucionar.equipo` — completar el plan pendiente de las fichas de su equipo | — | Sí | — | — | — |
| `ficha.evolucionar.todas` — completar el plan pendiente de cualquier ficha | — | — | Sí | — | Sí |
| `ficha.corregir.todas` — corregir cualquier ficha guardada sin pedir autorización | — | — | Sí | Sí | Sí |
| `ficha.autorizar` — autorizar a una persona a corregir una ficha guardada, incluido lo registrado en su plan (RN‑228) | — | — | Sí | — | Sí |
| `plan.modificar_registrado` — cambiar lo registrado en un plan de cuidado sin autorización (RN‑228) | — | — | Sí | — | Sí |
| `ficha.eliminar` — eliminar una ficha de la base, con motivo (RN‑225) | — | — | — | — | Sí |
| `catalogos.consultar` — territorios, acciones, CUPS | Sí | Sí | Sí | Sí | Sí |
| `base_previa.consultar` — «¿Ya fue caracterizada?»: buscar en la base 2025 – primer semestre 2026 y en las fichas de la app; sólo avisa, no muestra la ficha (RN‑230) | Sí | Sí | Sí | Sí | Sí |
| `capita.consultar` — «¿Capita con la Red Ladera?»: si una persona está en la población capitada de las EAPB, por su documento; sin nombres (RN‑231). Y en Inicio, la población por EAPB y cuánta capita, sólo cifras y de las fichas que el rol ve (RN‑234) | Sí | Sí | Sí | Sí | Sí |
| `usuarios.ver` — la vista de usuarios | — | — | Sí | Sí | Sí |
| `usuarios.crear` — crear cuentas (la coordinación, sólo del personal asistencial) | — | — | Sí | Sí | Sí |
| `usuarios.modificar` — cambiar nombre, rol, equipo, contacto y estado | — | — | — | Sí | Sí |
| `usuarios.restablecer` — dar una contraseña temporal nueva | — | — | — | Sí | Sí |
| `equipos.gestionar` — equipos y su composición | — | — | — | Sí | Sí |
| `auditoria.ver` — `aud.evento`, `aud.acceso_sensible`, `aps.intento_acceso` | — | — | Sí | Sí | Sí |
| `reporte.generar` — archivo plano APS124CCFP para PISIS (RN‑227) | — | — | Sí | Sí | Sí |
| `fichas.excel` — las fichas de un período en Excel; el personal asistencial, sólo las de su EBS y los que apoya (2026-12-16) | Sí | Sí | Sí | Sí | Sí |
| `fichas.pdf` — fichas en PDF en lote, una por integrante o la ficha completa; sólo las que el rol ya imprime una a una (RN‑235, 2026-12-21) | Sí | Sí | Sí | Sí | Sí |
| `productividad.ver` — reportes de productividad: cuentas por EBS, comuna, persona y fecha | — | — | Sí | Sí | Sí |
| `productividad.ver.propia` — la misma vista acotada: sus fichas y el total de su EBS | Sí | Sí | — | — | — |

El maestro tiene además `ficha.corregir.propias` y `ficha.corregir.equipo`,
que hoy no tiene ningún otro rol.

Consecuencias en la interfaz:

- Al **administrador** no se le muestra «Nueva Encuesta», el botón principal de
  Inicio ni «Sincronizar a la nube».
- Para los roles asistenciales los ítems **10, 12, 13 y 14** se rellenan desde la
  sesión y quedan fijos. La coordinación sin EBS propio deja el ítem 10 abierto,
  con la lista de los EBS registrados, para indicar el de cada visita; el
  servidor rechaza un EBS que no exista. Quien apoya a varios EBS elige el de la
  visita entre los suyos. El servidor los impone de todos modos: una ficha nueva
  se firma con el equipo y el responsable de quien la envía; al corregir una
  ficha existente se conservan el equipo y el responsable originales y la
  corrección queda en `aud.evento` a nombre de quien la hizo (RN‑225).
- El historial y el detalle sólo devuelven fichas del equipo del usuario
  (RN‑224.3). Una ficha ajena responde 404, no 403: el código de ficha no se
  confirma a quien no le corresponde.
- Cada consulta del detalle de una ficha queda en `aud.acceso_sensible`
  (RN‑224.2).
- El detalle (**Ver**) muestra cada familia de la vivienda con lo que identifica
  a sus integrantes —nombre, documento, fecha de nacimiento, sexo y rol—,
  también a quien puede ver la ficha pero no corregirla. Los grupos sensibles de
  RN‑224 (salud, etnia, orientación sexual, violencias) sólo llegan con la ficha
  completa de **Corregir**.
- **Imprimir** (RN‑232) da la ficha completa, lista para papel o PDF, a quien ya
  la recibe entera para corregirla o evolucionar su plan: la coordinación, el
  administrador y el maestro, cualquiera; el profesional, las de su equipo y las
  de los EBS que apoya; el técnico, las suyas; y quien tenga una autorización
  vigente. No hay un permiso aparte: la misma decisión de `/api/ficha_completa`
  (`decidirAcceso`), en la acción `imprimir` (POST). Cada una queda en
  `aud.acceso_sensible` con el grupo `impresion`, y sin ese registro no se
  entrega. La ficha que no ha subido la imprime quien la capturó, desde su
  equipo y sin pasar por el servidor.
- **Traer la visita anterior** (RN‑233): al digitar el ítem 63 en una ficha
  nueva, quien diligencia fichas (`ficha.crear`: profesional, técnico,
  coordinación y maestro) recibe la visita más reciente de esa persona,
  **de cualquier EBS** —excepción expresa a RN‑224.3, decidida el
  03/12/2026—, sin lo que queda en blanco (mediciones, violencias y salud
  mental, orientación y género, lo que cambia entre visitas y lo propio de
  cada visita). Sólo se llega con el documento exacto de la persona. No hay
  un permiso aparte: lo decide `/api/ficha_completa` (acción `traer`, POST),
  con tope de 40 entregas cada 10 minutos, y cada entrega queda en
  `aud.acceso_sensible` con el grupo `prellenado`, o `prellenado_otro_ebs`
  cuando la ficha no es de su EBS ni de uno que apoya; sin ese registro no
  se entrega. Desde el 03/12/2026 también de la base 2025 – primer
  semestre 2026 (identificación, datos socioeconómicos y vivienda, sin
  salud), anotado como `prellenado_base_anterior` y con la vivienda en
  `aud.evento`. El administrador no diligencia fichas y no la recibe.
- **Corregir** una ficha que ya está en la base es de la coordinación, el
  administrador y el maestro. El personal asistencial la corrige sólo con una
  **autorización vigente** sobre esa ficha; sin ella el botón aparece
  deshabilitado y el servidor responde 403 `requiere_autorizacion`. Una ficha
  que todavía no sube (sigue sólo en el dispositivo) se corrige libremente:
  aún no está registrada. El reenvío automático de la captura original —cuando
  el dispositivo no alcanzó a recibir la respuesta— se acepta sin autorización:
  lo envía su mismo autor, sin la marca de corrección y con el mismo instante
  de diligenciamiento que quedó guardado. Corregir funciona desde cualquier
  dispositivo: si la ficha no está en el equipo, se trae completa de la base
  (`/api/ficha_completa`), que dice si es `corregible`. Fuera del alcance de
  lectura responde 404. Cada lectura queda en `aud.acceso_sensible` (grupo
  `ficha_completa`). Una ficha que ya está en la base se corrige aunque la
  visita tenga más de 30 días (RN‑016).
- **Evolucionar plan** aparece en el historial cuando el plan de cuidado de una
  ficha de la base está pendiente: para el profesional, en las fichas de su
  equipo; para el técnico, en las suyas; para la coordinación y el maestro, en
  todas. Sólo deja completar el plan: la visita queda intocable y el servidor
  escribe únicamente los planes (RN‑228).
- **Completar integrantes** aparece en el historial cuando una familia tiene
  menos integrantes caracterizados que los declarados en el ítem 51 —quien no
  estaba en la visita—, con el mismo alcance que Evolucionar plan y sin pedir
  autorización: sólo agrega. Lo registrado queda intocable; se diligencian los
  integrantes que faltaban y su plan de cuidado, y el ítem 51 puede subir
  (apareció alguien que no se declaró), no bajar. El servidor compara con la
  base y escribe sólo los integrantes nuevos, su plan y sus alertas: cambiar o
  quitar un integrante registrado, o bajar el ítem 51, responde 409
  `integrantes_registrados`. Queda en `aud.evento` (campo `integrantes`). Una
  ficha que todavía no sube se completa como corrección libre (RN‑051).
- **Autorizar** (coordinación y maestro) aparece en las fichas de la base:
  elige a la persona —entre quienes ven la ficha en su historial y no pueden
  corregirla por sí mismos— y un motivo. La autorización le deja corregir la
  ficha, incluido lo registrado en su plan de cuidado, **en un guardado**; se
  puede revocar antes de usarla. Todo queda en `aps.permiso_plan` y en
  `aud.evento` (RN‑228).
- **Lo registrado en el plan de cuidado** sólo se completa, por cualquier vía
  (Evolucionar plan, Corregir o sincronizar), salvo para la coordinación, el
  maestro o quien tenga una autorización vigente.
- **Eliminar** sólo lo ve el maestro. Una ficha que sigue en el dispositivo se
  borra de ahí; una que ya está en la base se elimina de la base, para todos,
  con un **motivo obligatorio**. Se borran la ficha y lo que cuelga de ella
  (familias de la visita, integrantes, planes, alertas, autorizaciones); la
  vivienda y la familia como identidades se conservan, para que sus códigos y
  el NUV no se reutilicen. El borrado queda en `aud.evento` (tipo
  `eliminacion`) con el motivo y el resumen de la ficha (RN‑225).

La gestión de cuentas se hace desde la aplicación: el chip del usuario en la
cabecera despliega un menú con **Modificar usuarios** (administrador y
maestro) o **Crear usuarios** (coordinación), **Bloquear pantalla** y **Cerrar
sesión**. La vista de usuarios lista las cuentas con búsqueda y filtros —con su
cargo y contacto—, permite crear (muestra la clave temporal una sola vez) y,
con el permiso respectivo, modificar nombre, rol, equipo, contacto y estado, y
restablecer la clave. Para la coordinación cada fila dice «Sólo consulta».
Reglas que aplica `/api/usuarios` además de los permisos: cada rol crea sólo
los roles que `roles.rolesQuePuedeCrear` le deja (la coordinación, los del
personal asistencial; el administrador, todos menos maestro); nadie se
desactiva ni se cambia el rol a sí mismo; sólo un maestro crea, modifica o
restablece cuentas de maestro; cada acción queda en `aud.evento` a nombre de
quien la hizo. La línea de comandos (`npm run usuario:crear`) sigue disponible
para el primer administrador o maestro y usa el mismo módulo
(`api/_usuarios.js`).

El apartado **Reportes** se abre desde el mismo menú («Reportes») para quien
tiene `productividad.ver`, `productividad.ver.propia`, `reporte.generar`,
`fichas.excel` o `fichas.pdf`: la coordinación, el administrador y el maestro, y desde
2026-11-12 todo el personal asistencial, que ve allí su productividad y, desde
2026-12-16, las fichas en Excel de su EBS. Su menú lateral lleva al tablero de población,
a la productividad y a las descargas, y sólo muestra lo que el rol puede ver.

Las **Fichas en PDF** (`fichas.pdf`, RN‑235) son para todos los roles desde
el 2026-12-21, a pedido: la hoja de «Imprimir» (RN‑232) de muchas fichas a la
vez, un PDF por integrante —con su documento y la fecha de su caracterización
por nombre, para subirlo a su historia clínica— o uno por ficha completa. Cada
rol baja sólo las fichas que ya imprime una a una: la misma regla
(`roles.accesoAFichaCompleta`) decide las dos, en el servidor
(`/api/fichas_pdf`). Cada persona incluida queda en `aud.acceso_sensible`
(grupo `impresion_lote`) antes de entregar nada, y la descarga en `aud.evento`.
«Quién caracterizó» nombra a los colegas sólo a quien tiene `productividad.ver`.

Las **Fichas en Excel** (`fichas.excel`) son para todos los roles desde el
2026-12-16, a pedido. Quien ve todas las fichas (`ficha.ver.todas`) baja todas
las del período; el personal asistencial, sólo las de su EBS y los que apoya,
lo mismo que ya ve en el Historial (RN‑224.3). Lo decide el servidor
(`/api/reporte_sispro`, formato `excel`), no la pantalla; una cuenta asistencial
sin EBS recibe 403. Cada descarga queda en `aud.evento` con el período, el
número de fichas y personas y los EBS que trae.

El **Reporte SI-APS** (`reporte.generar`) es la otra descarga del
apartado, para la coordinación, el administrador y el maestro. Genera el archivo plano del anexo
técnico con los datos de todas las personas del período —violencias y salud
mental incluidas—, por eso no lo tiene el personal asistencial.
`/api/reporte_sispro` sólo acepta `POST` con sesión y cabecera anti‑CSRF (un
enlace o una imagen de otro sitio no pueden dispararlo), valida el período (un
año como máximo) y deja cada generación en `aud.evento` con el período, el
formato y el número de registros. El resumen previo a la descarga sólo trae
códigos de ficha, no datos personales.

Los **Reportes de productividad** (`productividad.ver`) también están en el
apartado, para la coordinación (la coordinadora y los líderes de zona), el
administrador y el maestro. `/api/productividad` (`GET`, con sesión) devuelve
sólo cuentas —fichas, viviendas, hogares, familias, personas, plan pendiente—
agrupadas por EBS, comuna, territorio, barrio, persona que diligenció o fecha,
en un período de un año como máximo. El único nombre que trae es el del
personal que diligenció, que es lo que la coordinación necesita ver; ningún
dato de la población. La agrupación sale de una lista fija del código y los
filtros van como parámetros. Por EBS y por persona aparecen en cero los
equipos y las cuentas activas sin fichas en el período.

El personal asistencial (técnico y profesional) tiene
`productividad.ver.propia` (2026-11-12): la misma vista con dos opciones,
«Mi productividad» (sus fichas) y «Mi EBS» (el total de su equipo, o de los
EBS que apoya). El servidor lo hace cumplir: sólo cuenta fichas de sus EBS,
rechaza (403) agrupar por persona o filtrar por otra persona, no devuelve la
lista del personal y no le da el tablero de población.

El **tablero de población** usa el mismo permiso y el mismo endpoint, con
`tablero=1` (`api/_tablero.js`): cuentas por categoría —sólo las que muestra
el tablero— de la población caracterizada en un período de hasta cinco años
—de cada vivienda, su visita más reciente, sólo con consentimiento—, con
filtros de EBS, comuna y territorio como parámetros. Nunca trae personas, y
no cuenta los datos sensibles (orientación sexual, violencias).

## 3. Cómo se crean los usuarios

```bash
# Primer administrador (una sola vez)
npm run usuario:crear -- --documento 1144000000 --nombre "Nombre Apellido" --rol administrador

# Usuario maestro (todo: captura + administración); el equipo es el que firmará sus fichas
npm run usuario:crear -- --documento 1144000001 --nombre "Nombre Apellido" --rol maestro --equipo EBS001 --perfil enfermeria

# Coordinación del EBS (equipo opcional; cargo, correo y teléfono opcionales)
npm run usuario:crear -- --documento 1144000002 --nombre "Nombre Apellido" --rol coordinador_ebs --cargo "Coordinadora EBS" --correo nombre@dominio.com --telefono 3001234567
npm run usuario:crear -- --documento 1144000003 --nombre "Nombre Apellido" --rol lider_ebs --cargo "Líder Zona Norte"

# Integrante de un EBS (el equipo es obligatorio para roles asistenciales)
npm run usuario:crear -- --documento 1144012345 --nombre "María Pérez" --rol enfermeria --equipo EBS001

# Documento distinto de cédula
npm run usuario:crear -- --documento AB12345 --tipo CE --nombre "..." --rol auxiliar_enfermeria --equipo EBS001

# Restablecer la contraseña (cierra todas sus sesiones)
npm run usuario:crear -- --documento 1144012345 --restablecer
```

El comando imprime **una sola vez** una contraseña temporal. Se entrega en
persona; en el primer ingreso la aplicación exige reemplazarla por una propia.
No hay restablecimiento por correo: quien olvida su contraseña acude al
administrador.

Olvidarla no pierde lo que no ha subido. Las fichas del dispositivo van cifradas con
una llave que sale de la contraseña (`boveda.js`), y el dispositivo guarda esa llave
también con una de custodia, que el servidor sólo entrega tras verificar una contraseña,
nunca a quien sólo trae la cookie (`api/_auth.js`). Al entrar con señal y crear la
contraseña nueva, las fichas vuelven solas.

La llave de custodia sale de la variable `CUSTODIA_SECRETO` del despliegue, que no
está en la base. Se genera una vez, de al menos 32 caracteres:

```
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Sin ella todo funciona igual, pero quien olvide la contraseña sólo recupera sus fichas
si recuerda la anterior: quedan selladas en el dispositivo, sin borrarse, y Inicio
ofrece abrirlas. Quien tenga a la vez el teléfono y este secreto puede abrir lo que hay
en ese teléfono: se guarda como se guardan las credenciales de la base.

Política de contraseñas (`api/_auth.js`, `requisitosIncumplidos`): mínimo 10
caracteres, al menos una letra y un número, no contiene el número de documento,
máximo 128, y al cambiarla debe ser distinta de la anterior.

## 4. Sesión y protecciones

| Medida | Detalle |
|---|---|
| Derivación de la clave | scrypt (N = 2¹⁵, r = 8, p = 1, 64 bytes) con sal de 16 bytes por usuario; comparación en tiempo constante. La clave nunca se guarda ni se registra. |
| Enumeración de cuentas | Mismo mensaje y mismo tiempo de respuesta para «documento inexistente» y «clave incorrecta» (se deriva contra un hash señuelo). |
| Fuerza bruta | 5 fallos seguidos bloquean la cuenta 15 minutos; más de 30 fallos desde una misma IP en 15 minutos responden 429. Ambos contadores viven en la base (`aps.usuario`, `aps.intento_acceso`), no en memoria: en Vercel cada petición puede caer en un proceso distinto. |
| Token de sesión | 32 bytes aleatorios; en la base sólo su SHA‑256 (`aps.sesion.id`). Cookie `aps_sesion` con `HttpOnly`, `SameSite=Strict`, `Path=/` y `Secure` fuera de localhost. |
| Vigencia | Tope absoluto 12 h; caduca a las 4 h sin uso de la API. Cerrar sesión y cambiar la contraseña revocan en la base (la segunda cierra además las otras sesiones del usuario). |
| Sesión vencida | Un 401 cierra la sesión local y lleva al acceso. La excepción es la renovación automática de la copia de RN‑230 (`segundoPlano` en `sesion.js`): nadie la pidió, así que falla sin interrumpir una ficha y el acceso lo pide el siguiente paso de la persona. El servidor no entrega nada sin sesión en ningún caso. |
| Bloqueo por inactividad (RN‑223.6) | A los 20 minutos sin actividad la aplicación se cubre, borra de la memoria la llave de las fichas y pide la contraseña de nuevo; la ficha en curso no se pierde. Abrir la aplicación desde cero también la pide, salvo recién ingresada: la llave sólo vive en la memoria de la página. |
| Fichas en el dispositivo (RN‑223.1, RN‑224.2) | Cifradas ficha por ficha con XChaCha20‑Poly1305 y una llave al azar por persona y dispositivo (`boveda.js`). Esa llave queda envuelta con una derivada de la contraseña (PBKDF2‑SHA‑256, 600 000 rondas, sal propia) y con la de custodia; sin envolver sólo existe en memoria. En claro sólo queda de quién es cada ficha y si subió. Lo que otra persona dejó antes de esta versión sigue en claro hasta que esa persona entre: nadie puede cifrarlo sin su contraseña. |
| Sin red (RN‑223) | El perfil público (nombre, rol, equipo; nunca el token) queda en `localStorage` para abrir la aplicación sin señal; el servidor confirma o cierra la sesión cuando vuelve la red. |
| Contraseña sin red (RN‑223.6) | Cuando el servidor confirma una contraseña, en el dispositivo queda una derivación de ella (PBKDF2‑SHA‑256, 600 000 rondas, sal propia), nunca la contraseña, con la que se desbloquea o se vuelve a entrar sin señal (`acceso_local.js`). Sólo deja seguir capturando: sin sesión válida la API sigue respondiendo 401. Vale 30 días desde la última confirmación del servidor (era 7 hasta el 2026-11-19; una cuenta desactivada sigue abriendo sin señal, a lo sumo, ese tiempo en un teléfono que no se conecta); 5 fallos esperan 15 minutos; una cuenta desactivada la pierde al primer intento con señal. Sin señal sólo entra quien tiene la sesión abierta en ese equipo: la cookie no se puede leer desde JavaScript, y otra persona firmaría con la sesión ajena. Un cierre de sesión hecho sin señal se completa en el servidor apenas haya red, antes de dejar entrar a nadie. Riesgo aceptado: quien extraiga el almacenamiento de un teléfono podría probar contraseñas contra esa derivación sin límite de intentos. |
| Equipo compartido (RN‑223) | Cada ficha del dispositivo es de quien la capturó (`capturadaPor`, y en las anteriores a esa marca el ítem 13): sólo esa persona la ve y la sube, porque el servidor firma con la sesión. El servidor rechaza con 409 la ficha que llega con una sesión que no es la de su dueño. Una pestaña abierta vuelve al acceso si en otra se cierra la sesión o entra otra persona. El aviso de pendientes ajenas nombra a la persona, o da sólo los últimos cuatro dígitos de su documento si nunca entró en ese equipo; el acceso, antes de ingresar, sólo dice cuántas hay. |
| CSRF | Toda petición que muta exige la cabecera `X-Requested-With: fetch`; con `SameSite=Strict` la cookie no viaja desde otro origen. |
| Cabeceras | CSP sin ningún CDN (todo se sirve desde la aplicación; lo único externo es la geocodificación), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: same-origin`, HSTS en producción, `Cache-Control: no-store` en la API (`servidor.js` y `vercel.json`). |
| Publicación | `.vercelignore` deja fuera `bd/`, `pruebas/`, documentos y configuración de agentes; el servidor local tampoco los sirve. |
| Auditoría (RN‑225) | Creación y corrección de fichas en `aud.evento` con el funcionario, el dispositivo y las coordenadas; consultas del detalle en `aud.acceso_sensible`; todos los intentos de acceso en `aps.intento_acceso`. |

## 5. Límites conocidos

- Una ficha pendiente sólo la sube quien la capturó (RN‑223). Si esa persona no
  vuelve al dispositivo —dejó la entidad, le desactivaron la cuenta—, la ficha se
  queda allí, a salvo y avisada en Inicio y en el acceso, pero hoy nadie más
  tiene cómo subirla.
- Una corrección que estaba sin subir antes de la marca de dueño (`capturadaPor`)
  queda a nombre de quien firmó la ficha original, porque no hay dato de quién la
  corrigió. Si esa persona no puede corregirla por su rol, el servidor la rechaza
  y sigue pendiente en su cola.
- La asignación de **territorios** a un equipo (RN‑224.3 habla de territorios
  asignados) todavía no se modela; el alcance se aplica por equipo, que es la
  unidad que la ficha registra.
- El rol «consulta» (lectura anonimizada, RN‑224.4) y la gestión de equipos
  como entidad propia (`equipos.gestionar`) quedan para una siguiente entrega;
  el modelo ya los admite sin cambios de esquema.
