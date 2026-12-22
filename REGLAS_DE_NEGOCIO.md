# REGLAS DE NEGOCIO – APS APP

**Instrumento fuente:** SI-APS – Formulario para identificación APS – Equipos Básicos de Salud
**Versión del instrumento:** v2 – 2025 (Ministerio de Salud y Protección Social)
**Ámbito de despliegue:** Santiago de Cali, Valle del Cauca
**Anexo técnico de reporte:** SI-APS – Fuente APS124CCFP, versión 7 – junio de 2026 (PISIS / SISPRO)
**Versión del documento:** 2.1
**Fecha:** 23 de septiembre de 2026

---

## 1. Introducción

### 1.1 Propósito

Las reglas de negocio establecen las validaciones, restricciones y comportamientos obligatorios que debe cumplir la aplicación APS APP durante la captura, almacenamiento, análisis y sincronización de información, en el contexto de la salud familiar y comunitaria en Colombia.

Este documento cumple dos funciones distintas y complementarias:

1. **Reglas de captura (RN-000 a RN-140).** Gobiernan qué se puede registrar, en qué formato y bajo qué condiciones. Garantizan la calidad del dato.
2. **Reglas de decisión (RN-200 a RN-226).** Gobiernan qué debe ocurrir cuando el instrumento detecta un riesgo. Convierten el dato en atención en salud.

La caracterización poblacional no es un fin en sí misma: su propósito es identificar riesgos y desencadenar atenciones. Un instrumento que sólo captura información sin producir decisiones no cumple su objeto.

### 1.2 Marco normativo

| Norma | Materia |
|---|---|
| Ley 1581 de 2012 | Protección de datos personales |
| Decreto 1377 de 2013 | Reglamentario de protección de datos |
| Ley 1751 de 2015 | Estatutaria del derecho fundamental a la salud |
| Resolución 3280 de 2018 | RIAS – Promoción y Mantenimiento de la Salud y Materno Perinatal |
| Resolución 459 de 2012 | Protocolo de atención a víctimas de violencia sexual |
| Ley 1098 de 2006 | Código de Infancia y Adolescencia |
| Resolución 2626 de 2019 | Modelo de Acción Integral Territorial |
| Decreto 1011 de 2006 | Sistema Obligatorio de Garantía de Calidad |
| Protocolos INS – SIVIGILA | Notificación de eventos de interés en salud pública |

### 1.3 Convenciones del documento

| Marca | Significado |
|---|---|
| **Obligatorio** | El sistema impide avanzar sin el dato |
| **Condicionado** | Se habilita según la respuesta a otro ítem |
| **Calculado** | Derivado automáticamente, de sólo lectura |
| **Heredado** | Tomado de otro ítem de la misma ficha, de sólo lectura |
| **Bloqueo** | Impide continuar o sincronizar |
| **Advertencia** | Solicita confirmación pero permite continuar |
| 🔴 | Prioridad INMEDIATA |
| 🟠 | Prioridad PRIORITARIA |
| 🟡 | Prioridad REGULAR |

Cada regla referencia el **ítem** del formulario impreso que le da origen. Las reglas sin ítem asociado corresponden a requisitos transversales de arquitectura, seguridad o decisión clínica.

---

## 2. Bloque 0: Modelo estructural del instrumento

### RN-000 — Modelo de cardinalidad y repetición

El instrumento no es un formulario plano: es una estructura jerárquica de bloques repetibles. Toda implementación debe respetar la siguiente cardinalidad:

| Nivel | Ítems | Cardinalidad | Se repite por |
|---|---|---|---|
| Ficha / Entorno | 1 – 20 | **1 por visita** | — |
| Vivienda | 21 – 49 | **1 por ficha** | — |
| **Familia** | 50 – 57 | **N por vivienda** | Cada familia declarada en el ítem 28 |
| **Integrante** | 58 – 110 | **N por familia** | Cada integrante declarado en el ítem 51 |
| Plan — Vivienda | 111 – 119 | 1 por vivienda | — |
| Plan — Familia | 120 – 129 | N por vivienda | Cada familia |
| Plan — Persona | 130 – 140 | N por familia | Cada integrante intervenido |

Los bloques de Familia e Integrante son **repetibles y navegables de forma independiente**: el encuestador debe poder capturar, editar y revisar cada instancia por separado, y el sistema debe mostrar en todo momento el avance de la captura (por ejemplo, "Integrante 3 de 5"). Ninguna instancia puede sobrescribir a otra.

---

## 3. Bloque 1: Autorización y seguridad inicial

### RN-001 — Consentimiento informado

**Ítem 1.** Toda captura de datos requiere el consentimiento informado registrado obligatoriamente según la Ley 1581 de 2012 y el Decreto 1377 de 2013, mediante una opción binaria exclusiva ("SÍ" / "NO").

Si el usuario selecciona **"NO"**, el sistema bloquea la captura de datos subsiguiente por razones de protección de datos y cierra la ficha registrando únicamente la novedad de no aceptación, sin datos identificables. Ver RN-224.

### RN-002 — Identificación de situaciones inminentes que ponen en peligro la vida

**Ítem 2.** Al inicio de la interacción, el sistema exige clasificar el estado de riesgo inmediato del entorno o de los individuos. Desde el anexo técnico (variable 23 del registro tipo 2) es de **selección múltiple**: "Física (urgencia vital)", "Psicológica (urgencia vital en salud mental)" y "Situación de emergencia o desastre" pueden marcarse juntas; "No aplica" es **excluyente**.

Si se selecciona cualquiera de las tres primeras, el sistema dispara una alerta visual de atención prioritaria, aplica el procedimiento de **RN-201** y exige describir la situación atendida en **Observaciones de la situación** (A2.24, hasta 200 caracteres).

---

## 4. Bloque 2: Identificación geográfica y del equipo de salud

### RN-003 — Departamento

**Ítem 3.** Campo de selección obligatoria contra el catálogo DIVIPOLA del DANE. Para el despliegue actual queda **fijado y de sólo lectura** en `76 – Valle del Cauca`. El sistema almacena código y nombre por separado.

Si un futuro despliegue habilita otro departamento, la restricción se administra por **parámetro de configuración** y no por código fuente.

### RN-004 — Unidad Zonal de Planeación y Evaluación (UZPE)

**Ítem 4.** Campo de selección obligatoria del catálogo parametrizado de unidades zonales definidas por la Secretaría de Salud Pública Municipal. Su valor debe ser coherente con el municipio del ítem 5 y determina el agrupamiento territorial para los reportes de gestión del riesgo poblacional. No admite texto libre.

### RN-005 — Municipio / Área no municipalizada

**Ítem 5.** Campo de selección obligatoria del catálogo DIVIPOLA **filtrado por el departamento del ítem 3**. Para el despliegue actual queda fijado y de sólo lectura en `76001 – Santiago de Cali`.

El sistema debe rechazar cualquier municipio cuyo código no inicie con el código del departamento seleccionado (coherencia jerárquica DIVIPOLA).

### RN-006 — Área de ubicación de la vivienda

**Ítem 6.** Selección única y obligatoria del área geográfica de la vivienda: "Área Urbana" o "Área rural" (variable 10 del registro tipo 2: 1 y 2). El anexo retiró "Centro poblado" de esta lista: ahora es un **tipo de ubicación** (A2.8: corregimiento, centro poblado, vereda, localidad, barrio o resguardo indígena), que se pregunta aparte. Las fichas anteriores con "Centro poblado" se conservan y se reportan como rurales.

### RN-007 — Territorio

**Ítem 7.** Selección única obligatoria del catálogo parametrizado de territorios de salud. **Sólo se ofrecen los territorios vigentes: `T48` a `T84` y `T163` a `T224`**, los que atiende la E.S.E. según su listado de territorios y microterritorios (octubre de 2026): la continuidad, con cuatro microterritorios por territorio, y la ampliación, con tres; todos con nombre y comuna (**Anexo A**).

Los identificadores `T01`…`T47` y `T85`…`T110` permanecen en el catálogo marcados como no vigentes (`cat.territorio.vigente = false`, sin nombre ni comuna): no se eligen en una ficha nueva, pero una ficha antigua que los tenga se sigue leyendo, corrigiendo y aceptando en el servidor.

El territorio seleccionado determina la lista de microterritorios habilitados en el ítem 8 y debe ser coherente con el área de ubicación del ítem 6: los territorios marcados como `Rural` en el catálogo sólo son seleccionables cuando el ítem 6 es "Área rural" o "Centro poblado", y un territorio urbano no admite "Área rural". La incoherencia **bloquea** en los dos sentidos, igual que la base (`aps.trg_hogar_territorio_area`). Un territorio es rural cuando todos sus microterritorios llevan comuna "Rural" (hoy, `T55` a `T84` y 32 de la ampliación); sin comuna cuenta como urbano.

### RN-008 — Microterritorio

**Ítem 8.** Selección única obligatoria, **dependiente y en cascada** del territorio del ítem 7. El sistema sólo habilita los microterritorios (`MT01`–`MT04`) asociados al territorio elegido según el **Anexo A**.

Si se modifica el territorio, el microterritorio previamente seleccionado se limpia automáticamente. El registro almacena el código del microterritorio y la **comuna asociada**, que se hereda como campo derivado de sólo lectura.

### RN-009 — División territorial menor

**Ítem 9.** Campo de texto alfanumérico libre y obligatorio que detalla la micro-localización de la vivienda dentro del microterritorio: Corregimiento, Centro poblado, Vereda, Localidad, Barrio o Resguardo Indígena. Al escribir, el formulario ofrece los barrios de Cali —sin importar tildes y en cualquier orden—; elegir uno es opcional y lo que no esté en la lista se guarda tal como se escribió.

Cuando el ítem 6 es "Área Urbana" el contenido esperado es barrio o localidad; cuando es "Área rural" o "Centro poblado", corregimiento, vereda o resguardo.

### RN-010 — Identificación del Equipo de Salud

**Ítem 10.** Campo alfanumérico obligatorio y único que identifica el código asignado al Equipo Básico de Salud (EBS) que realiza la caracterización. Formato: 3 a 20 caracteres alfanuméricos. Se hereda a los ítems 111, 120 y 130.

**Estructura de la ficha técnica APS124CCFP (variable 15):** las letras EBS seguidas de un consecutivo de 3 dígitos (`EBS001`). Se verifica como **advertencia**, no como bloqueo: hay equipos registrados con otra forma y sus fichas cuelgan de ese código. La gestión de usuarios lo advierte al guardar un equipo que no la sigue.

**Quién lo firma.** El personal asistencial y el maestro firman el ítem 10 con el EBS de su cuenta, fijo en el formulario. Quien trabaja en **varios EBS** lo **elige de una lista desplegable con los suyos** (sin ninguno elegido de antemano: el EBS forma parte del código de la ficha); el servidor rechaza cualquier otro. La coordinación del EBS y los líderes de zona no pertenecen a un EBS —cada zona agrupa varios—: al diligenciar una ficha indican el EBS de esa visita, con la lista de los EBS registrados, y el servidor rechaza un código que no corresponda a un EBS registrado y activo.

### RN-011 — Prestador primario / Organismo de adscripción

**Ítem 11.** Campo obligatorio para registrar la Institución Prestadora de Servicios de Salud (IPS) pública o entidad de adscripción legal a la que pertenece el EBS.

**Valor fijo.** La ficha la diligencian únicamente los EBS de la **E.S.E. Red de Salud de Ladera**, así que el ítem queda prediligenciado y sin otras opciones (mismo tratamiento que el departamento y el municipio en RN-005). El catálogo de prestadores se conserva en la base por si otra entidad llega a usar la herramienta.

### RN-012 — Tipo de identificación del responsable

**Ítem 12.** Selección única y obligatoria del documento de identidad de quien aplica la ficha, restringido a: **CC** (Cédula de Ciudadanía), **CD** (Carné Diplomático), **CE** (Cédula de Extranjería) y **PT** (Permiso por Protección Temporal).

### RN-013 — Número de identificación del responsable

**Ítem 13.** Campo alfanumérico obligatorio, ligado al tipo de documento seleccionado, que identifica de forma unívoca al profesional o técnico a cargo de la recolección.

| Tipo | Formato |
|---|---|
| CC | 6 a 10 dígitos numéricos |
| CD, CE, PT | 5 a 16 caracteres alfanuméricos |

### RN-014 — Perfil profesional del responsable

**Ítem 14.** Campo de selección obligatoria para registrar la disciplina o rol formal en salud del encuestador (médico, enfermero, psicólogo, auxiliar de enfermería, gestor comunitario, entre otros). Si se selecciona "Otro", se exige el campo aclaratorio.

### RN-015 — Código de la ficha

**Ítem 15.** Identificador **alfanumérico único, generado automáticamente por el sistema y de sólo lectura**. Se compone de: código de municipio + código de EBS + consecutivo + fecha de captura.

Es la llave primaria de trazabilidad de la caracterización y no puede ser modificado ni reutilizado. En captura sin conexión, el código se genera localmente con un prefijo de dispositivo que garantice unicidad al sincronizar.

**Relación con la ficha técnica APS124CCFP (variable 19).** La ficha técnica numera las visitas `CF001`, `CF002`… y reinicia el consecutivo con cada familia. Aquí el consecutivo de la ficha va dentro del código generado, junto con el municipio, el equipo y el dispositivo, para que no se repita entre equipos.

**Código de la visita a la familia (CF).** Además, cada familia de cada ficha recibe su código `CFnnn` (`aps.familia_ficha.codigo_cf`): `CF001` en la primera visita a esa familia, `CF002` en la siguiente, y así. Lo asigna el servidor al guardar —el dispositivo no conoce las visitas de otros equipos—, no se digita, y una corrección o un reenvío conservan el que ya tenía. **La visita que completa integrantes (RN-051) sube el CF de todas las familias de la vivienda** (2026-11-19): es la misma ficha en una segunda visita. **Y la familia que ya se había caracterizado antes** —alguna de sus personas está, por número de documento, en la base anterior a la app (RN-230) o en otra ficha de la app de fecha anterior— no empieza en CF001: su CF cuenta esas caracterizaciones (`aps.familia_ficha.visitas_anteriores`), así que queda en CF002 si hubo una (2026-11-19). Lo calcula el servidor al guardar (`api/_antecedentes.js`); las fichas que ya estaban se marcaron con `bd/marcar_antecedentes.js`. Cada cambio de CF queda en `aud.evento` con su motivo. Los datos vigentes son los de la ficha; lo anterior queda como antecedente (`aps.familia_antecedente`) y el detalle de la ficha lo muestra («Ya caracterizada antes: …»). El archivo plano no cambia: el CF no se reporta. El formulario lo muestra de sólo lectura en el bloque de la familia y el detalle de la ficha lo enseña junto al código de la familia.

**Fichas sin terminar.** Una ficha que se deja a medias en el equipo («Guardar avance» o «Empezar otra») conserva su código, y su consecutivo queda usado: la siguiente ficha nace con el que sigue. Si después se descarta, el consecutivo no se reutiliza. «Empezar otra» pregunta antes en un solo diálogo: guardar la ficha como borrador y empezar otra, descartarla y empezar otra, o seguir en ella. Una ficha en blanco no pregunta.

**Código repetido en otra vivienda.** Una visita nueva cuyo código ya pertenece a la ficha de **otra vivienda** —por ejemplo, una ficha antigua con código digitado a mano— se rechaza con bloqueo sobre el ítem 15, en lugar de tomarse como corrección de la ficha ajena y reescribirla. Una corrección (marcada por el formulario) o el reenvío de la misma visita —mismo hogar— no se rechazan.

### RN-016 — Fecha de diligenciamiento de la ficha

**Ítem 16 — fecha de caracterización.** Campo tipo fecha obligatorio en formato `AAAA/MM/DD`. Lo escribe a mano quien caracteriza: es el día de la visita. No se prediligencia (2026-11-10): cuando la ficha se pasa después, la fecha del sistema no es la de la visita. La **fecha de subida** es otra y es automática: la fija el servidor al recibir la ficha (`aps.ficha.capturada_en`), no cambia al corregirla y se ve en el historial («Subida»), en el detalle y en el Excel.

- **No admite fechas futuras.**
- No admite fechas anteriores en más de **30 días** a la fecha de sincronización.
- El tope de antigüedad se evalúa al registrar la ficha en la base, no al corregirla: una ficha que ya está en la base puede corregirse aunque la visita tenga más de 30 días. Lo decide el servidor contra la base, no el dispositivo; la fecha futura se rechaza siempre.
- Toda fecha de seguimiento del Plan de Cuidado (ítems 118, 119, 128, 129, 139, 140) debe ser cronológicamente igual o posterior a esta fecha.
- **Fecha y hora de diligenciamiento (control).** El ítem 16 es sólo fecha y así sigue en el formulario y en el archivo plano. Aparte, cada ficha guarda el instante exacto en que se diligenció (`aps.ficha.diligenciada_en`), tomado del dispositivo al guardar: una visita tomada sin señal se sincroniza después y esa demora no cuenta como hora de la visita. Un reloj adelantado (más de cinco minutos en el futuro) o ilegible se sustituye por la hora del servidor. El instante se fija con el primer envío: reenviar o corregir la ficha no lo mueve. El servidor conserva además cuándo la recibió (`capturada_en`, la fecha de subida). El historial muestra la fecha de caracterización y la de subida; el detalle, las tres. Sólo el ítem 16 va al reporte.

### RN-017 — Entorno de identificación

**Ítem 17.** Campo de selección obligatoria para determinar el ámbito donde se realiza la identificación: "Hogar", "Comunitario", "Institucional", "Educativo" o "Laboral".

### RN-018 — Nombre de la institución o entidad

**Ítem 18.** Campo de texto alfanumérico **condicionado**, obligatorio únicamente si el entorno del ítem 17 corresponde a Institucional, Educativo, Laboral o Comunitario estructurado. Cuando el entorno es **Hogar** el campo se bloquea y se vacía: no hay institución que nombrar.

### RN-019 — Líder o representante del entorno

**Ítem 19.** Campo de texto para capturar el nombre de la cabeza de familia, líder comunitario, rector o representante legal, según el tipo de entorno seleccionado.

- En los entornos **Comunitario, Institucional, Educativo y Laboral** es obligatorio.
- En entorno **Hogar** es opcional: la cabeza de familia es el integrante con rol «Responsable económico de la familia» (ítem 72), y si el campo se deja vacío el sistema lo toma de allí al guardar (nombres y apellidos). Pedirlo dos veces bloqueaba la ficha antes de llegar a la sección 5.

### RN-020 — Programa Jóvenes en Paz

**Ítem 20.** Selección excluyente obligatoria ("Sí" / "No") para identificar si algún miembro que habita la vivienda se encuentra activo en dicho programa estatal de protección.

---

## 5. Bloque 3: Datos de la vivienda y caracterización del entorno

### RN-021 — Dirección

**Ítem 21.** Campo de texto alfanumérico obligatorio para registrar la dirección exacta de la vivienda, estructurada bajo nomenclatura urbana o rural. La captura se realiza por componentes y la regla se cumple cuando la nomenclatura queda completa y puede componerse la cadena normalizada.

**Vivienda sin dirección (ficha técnica, variable 7).** La nomenclatura «Sin dirección» registra `SIN DIRECCION` y da la regla por cumplida; la vivienda se ubica por el punto de referencia (ítem 24), que sigue siendo obligatorio. En ese modo no se buscan coordenadas automáticamente: se toman del GPS.

### RN-022 — Coordenada geográfica de latitud

**Ítem 22.** Campo numérico decimal obligatorio en toda vivienda, urbana o rural (PISIS exige las variables 12 y 13 y no acepta un motivo en su lugar). Se toma de la dirección, del GPS del dispositivo o se digita (por ejemplo, desde Google Maps). Rango válido de captura: **−90 a 90**, con mínimo 6 decimales.

El sistema **advierte sin bloquear** cuando el valor quede fuera del recuadro municipal de Santiago de Cali: **3.24 a 3.56**, rango que comprende tanto la zona urbana como la totalidad del área rural, desde el límite sur en Pance y los Farallones hasta el límite norte en Golondrinas y Montebello.

Si el dispositivo no obtiene señal GPS —situación frecuente en zona de ladera y corregimientos—, la ficha puede continuar pero queda marcada como **georreferenciación pendiente** y no puede cerrarse hasta capturarla o registrar el motivo de imposibilidad.

### RN-023 — Coordenada geográfica de longitud

**Ítem 23.** Campo numérico decimal obligatorio con las mismas condiciones de captura de RN-022. Rango válido: **−180 a 180**, con mínimo 6 decimales.

El sistema advierte sin bloquear cuando el valor quede fuera del recuadro municipal: **−76.78 a −76.40**, que abarca desde el límite occidental en la cordillera (Kilómetro 18, El Saladito, Felidia, Pichindé) hasta el límite oriental sobre el río Cauca (Navarro, Cascajal).

Latitud y longitud deben registrarse siempre **como par**: no se admite una sin la otra.

> El recuadro municipal es un **parámetro de configuración**, no un valor fijo en código, para permitir su ajuste sin nueva versión de la aplicación.

### RN-024 — Punto de referencia

**Ítem 24.** Campo de texto alfanumérico para consignar descripciones geográficas o hitos visuales que faciliten la localización exacta del hogar en territorio. Máximo **200 caracteres**, escritos de manera clara y concreta (ficha técnica, variable 9).

**Cuándo es obligatorio (2026-11-24, a pedido de los EBS).** Es **opcional en zona urbana con dirección** y **obligatorio en zona rural** —aunque tenga dirección— y en toda vivienda **sin dirección**. La columna no admite nulos: si queda vacío se guarda vacío. Como PISIS exige la variable 11 del anexo, el archivo plano lleva **la dirección** cuando no hay punto de referencia.

### RN-025 — Número de identificación del hogar

**Ítem 25.** **Llave alfanumérica única asignada por el sistema**, de sólo lectura, que identifica de forma unívoca la unidad de vivienda física caracterizada. **No se digita**: el servidor la asigna al guardar la ficha.

Estructura (anexo técnico SI-APS, variable 123): territorio + microterritorio + **H** + consecutivo de **4 dígitos que reinicia en `0001` en cada microterritorio**. Ejemplo: la quinta vivienda de T53/MT03 es `T53MT03H0005`; la primera de T53/MT04 es `T53MT04H0001`. El archivo plano antepone departamento, subregión y municipio.

El consecutivo se toma del microterritorio en el momento de guardar, bajo bloqueo, para que dos fichas guardadas a la vez no reciban el mismo número ni queden huecos. Por eso lo asigna el servidor y no el dispositivo: una ficha capturada sin conexión recibe sus códigos al sincronizarse.

Una corrección o el reenvío de la misma visita conservan los códigos. Si la corrección cambia el microterritorio, la vivienda recibe el consecutivo siguiente del nuevo microterritorio. Es la llave que se hereda en los ítems 112, 121 y 131: el servidor completa esas llaves con el código asignado.

**NUV — número único de vivienda.** Cada vivienda recibe además un consecutivo global, `NUV0001`, `NUV0002`…, que **no se reinicia nunca** (ni por territorio ni por microterritorio). Es interno: se muestra en la ficha y en el historial, pero no va en el archivo plano.

> Las viviendas registradas antes de este cambio (con el código digitado a mano) se pasaron al formato automático con `bd/08_codigos_vivienda.sql`, que también les asignó su NUV en orden de creación y actualizó las llaves de los planes de cuidado.

### RN-026 — Número de identificación de la familia

**Ítem 26.** **Llave alfanumérica única asignada por el sistema**, de sólo lectura, subordinada al código de la vivienda (RN-025). Una vivienda puede contener varias familias; cada una recibe su propio identificador.

Estructura (anexo técnico SI-APS, variable 124): código de la vivienda + **F** + consecutivo de **4 dígitos que reinicia en `0001` en cada vivienda**. Ejemplo: `T53MT03H0005F0001`; una segunda familia de esa vivienda es `T53MT03H0005F0002`. La ficha técnica (variable 10) numeraba las familias por microterritorio; se sigue el anexo, que es el que valida el archivo plano.

Es la llave que se hereda en los ítems 122 y 132. El consecutivo es por vivienda aunque varias familias compartan hogar (RN-028): el anexo no tiene un nivel de hogar.

### RN-027 — Estrato socioeconómico

**Ítem 27.** Selección única obligatoria estructurada en seis categorías ordinales excluyentes: "Bajo - Bajo", "Bajo", "Medio - Bajo", "Medio", "Medio - Alto" y "Alto".

### RN-028 — Número de hogares familiares en la vivienda

**Ítem 28.** Campo numérico entero obligatorio, **mayor o igual a 1**. Determina cuántos hogares comparten la vivienda.

**Un hogar puede reunir varias familias.** La estructura es vivienda → hogares → familias → integrantes. Cada familia de la sección 4 indica **a qué hogar pertenece** (campo «Hogar al que pertenece», del 1 al valor del ítem 28); mientras el encuestador no lo cambie, la familia N queda en el hogar N. Es obligatorio y no admite un hogar mayor que el ítem 28. Se guarda en `aps.familia_ficha.hogar_numero` (`bd/09_hogar_de_familia.sql`) y es interno: el anexo técnico no tiene un nivel de hogar, así que el archivo plano no lo lleva y el código de la familia (RN-026) sigue numerándose por vivienda.

Cuando algún hogar declarado no tiene ninguna familia caracterizada (se cuentan hogares distintos, no familias: dos familias en el único hogar declarado no faltan a nada):
- **Sólo advierte** (desde el 2026-11-19, por instrucción de los EBS; del 18 al 19 de noviembre bloqueaba una ficha nueva): la ficha sube y va al archivo plano con los hogares que estaban en la visita. El hogar que faltaba se caracteriza después desde *Historial → Corregir*; si se declaró de más, se corrige el ítem 28.

Las fichas capturadas antes de este campo no lo traen y se leen como un hogar por familia, en su orden de captura.

### RN-029 — Número de personas en la vivienda

**Ítem 29.** Campo numérico entero obligatorio, **mayor a 0**: las personas que **se encuentran en la vivienda en el momento de la caracterización** y pueden dar sus datos (2026-11-24, precisión de los EBS; variable 18 del anexo, «número de personas en la vivienda»). **No** es el tamaño de la familia: eso lo dice el ítem 51, que puede ser mayor.

- **Las hojas de integrante salen de aquí.** En una ficha nueva con **una sola familia** se abre una hoja por cada persona presente, sin pasar de las que declara el ítem 51. Al cambiar el ítem se abren las que falten y se quitan sólo las **vacías**: ninguna con información se pierde. Con **varias familias** el ítem no dice cuántos presentes hay de cada una, así que las hojas salen del ítem 51, y quien no estaba se quita a mano («No estaba en la visita · quitar»).
- **Quién falta se sabe por el ítem 51** (RN-051), con una advertencia que no impide guardar; se caracteriza en la segunda visita, que **no cambia** el ítem 29.
- **En una ficha nueva** no puede haber más integrantes caracterizados que personas presentes (bloqueo). En una ficha ya registrada esto no se exige: los de la segunda visita no estaban en la primera.
- **El riesgo del entorno no baja porque alguien no estuviera:** las alertas de hacinamiento y de elementos para dormir usan el mayor entre el ítem 29 y la suma del ítem 51. Los ítems 32 y 33 se siguen calculando con el 29, que es lo que se reporta.

Valores superiores a 20 exigen confirmación explícita del encuestador.

### RN-030 — Número de habitaciones por vivienda

**Ítem 30.** Campo numérico entero obligatorio, **mayor a 0**, que cuenta exclusivamente los espacios usados para dormir, excluyendo cocina, baños, garajes y espacios de uso comercial. Es el denominador del cálculo de hacinamiento (RN-032).

### RN-031 — Elementos para dormir

**Ítem 31.** Campo numérico entero obligatorio, **mayor o igual a 0**, que suma camas, colchones, colchonetas, hamacas, camarotes y sofacamas disponibles en el hogar.

El sistema genera **alerta de riesgo por déficit de elementos para dormir** cuando el valor es menor que el número de personas de la vivienda (ítem 29) dividido en 2, por su asociación con hacinamiento crítico y transmisión de enfermedades respiratorias.

### RN-032 — Personas por habitación *(calculado)*

**Ítem 32.** Campo de **cálculo automático y de sólo lectura**:

```
Personas por habitación = Personas en la vivienda (ítem 29) / Habitaciones (ítem 30)
```

El resultado se expresa con un decimal y se recalcula automáticamente ante cualquier cambio en los ítems 29 o 30. No es editable por el encuestador.

### RN-033 — Hacinamiento *(calculado, con efecto en decisión)*

**Ítem 33.** Clasificación binaria ("Sí" / "No") **derivada automáticamente** de RN-032, según el criterio DANE:

| Personas por habitación | Hacinamiento | Efecto |
|---|---|---|
| ≤ 2.0 | No | Sin alerta |
| > 2.0 y ≤ 3.0 | **Sí** | Alerta 🟡 REGULAR |
| > 3.0 | **Sí (crítico)** | Alerta 🟠 PRIORITARIA |

El campo no es editable manualmente. Cuando el resultado es "Sí", el sistema activa de forma obligatoria la alerta de **riesgo de transmisión respiratoria (TB, ERA)** y exige al menos una acción de intervención en el Plan de Cuidado de la Vivienda (ítem 114). Ver **RN-211**.

### RN-034 — Tipo de vivienda

**Ítem 34.** Selección única obligatoria de la lista cerrada: "Casa", "Apartamento", "Tipo Cuarto", "Vivienda tradicional Indígena", "Carpa", "Vivienda tradicional étnica", "Contenedor", "Embarcación", "Vagón", "Refugio Natural", "Cueva" y "Puente".

### RN-035 — Material predominante del techo

**Ítem 35.** Selección única y obligatoria del material de cubierta entre: "Concreto", "Tejas de barro", "Fibrocemento sin asbesto", "Zinc", "Plástico", "Teja o lámina de fibrocemento con asbesto", "Palma o paja" o "Desechos (cartón, lata, etc.)".

La opción **con asbesto** activa alerta de riesgo ambiental conforme a RN-211.

### RN-036 — Escenarios de riesgo de accidente en la vivienda

**Ítem 36.** Campo de selección múltiple no excluyente. Si se selecciona **"Ninguno"**, se desmarcan automáticamente el resto de opciones de riesgo físico o locativo.

La presencia de riesgos eleva la prioridad únicamente cuando la ficha registra menores de 5 años o adultos mayores de 70 entre los integrantes (RN-211).

### RN-037 — Criaderos o reservorios de vectores

**Ítem 37.** Selección única **obligatoria** entre "Sí", "No" o "No aplica", para registrar factores de riesgo que favorezcan enfermedades de transmisión vectorial cercanas a la vivienda. El anexo la marca opcional, pero PISIS exige la variable 84 del registro tipo 2 (ver RN-227).

### RN-038 — Factores de contaminación y entorno peridomiciliario

**Ítem 38.** Selección múltiple de elementos circundantes que afectan la salud ambiental (porquerizas, cultivos, ruido, asbesto, industrias, extracción minera, entre otros). La selección de **"Ninguno"** anula las demás selecciones.

---

## 6. Bloque 4: Actividades económicas, zoonosis y saneamiento ambiental

> **Siempre exigido.** El bloque se valida en toda ficha nueva o corregida aunque llegue vacío (antes sólo se activaba si venía el ítem 39 o el 46); «Evolucionar plan» y «Completar integrantes» no lo exigen, porque no reescriben la vivienda. El servidor ya rechazaba la ficha sin este bloque al guardarla (validación contra la base, código «BD»); el cambio hace que el formulario lo señale mientras se diligencia, también sin conexión, en vez de descubrirlo al guardar o al sincronizar.

### RN-039 — Actividad económica interna

**Ítem 39.** Opción binaria exclusiva ("Sí" / "No") para validar si se ejecutan microempresas, talleres, comercios u otras actividades productivas dentro del domicilio.

### RN-040 — Animales en la vivienda o entorno

**Ítem 40.** Selección múltiple de especies animales que conviven en el predio (perros, gatos, porcinos, bovinos, equinos, ovinos/caprinos, aves de producción, aves ornamentales, peces ornamentales, hámster, cobayos, conejos, animales silvestres, otro).

Si se selecciona **"Ninguno"**, se inactiva el resto. Si se selecciona **"Otro"**, se habilita un campo de texto aclaratorio.

### RN-041 — Número de perros en la vivienda

**Ítem 41.** Campo numérico entero **condicionado**, obligatorio y mayor a 0 únicamente si en el ítem 40 se marcó "Perros". Si no se marcó, el campo se inactiva y se almacena en 0.

Valores superiores a 10 exigen confirmación explícita y activan alerta de **posible tenencia irregular o criadero no declarado**, que debe verificarse contra el ítem 39.

### RN-042 — Cantidad de perros con vacuna antirrábica

**Ítem 42.** Campo numérico entero condicionado, obligatorio si el ítem 41 es mayor a 0. Su valor debe ser **mayor o igual a 0 y menor o igual al ítem 41**; el sistema rechaza cualquier valor superior por inconsistencia lógica.

Cuando el valor es **menor** que el ítem 41, el sistema calcula el déficit de cobertura y activa la alerta de **riesgo de rabia por canino no inmunizado**, que obliga a registrar acción de canalización a vacunación antirrábica en el Plan de Cuidado de la Vivienda (ítem 114).

### RN-043 — Número de gatos en la vivienda

**Ítem 43.** Campo numérico entero condicionado, obligatorio y mayor a 0 únicamente si en el ítem 40 se marcó "Gatos". Si no se marcó, se inactiva y se almacena en 0. Aplican las mismas condiciones de confirmación por valores atípicos de RN-041.

### RN-044 — Cantidad de gatos con vacuna antirrábica

**Ítem 44.** Campo numérico entero condicionado, obligatorio si el ítem 43 es mayor a 0. Su valor debe ser **mayor o igual a 0 y menor o igual al ítem 43**. Cuando es menor, activa la alerta de **riesgo de rabia por felino no inmunizado** con la misma obligación de canalización de RN-042.

### RN-045 — Vigencia del carné de vacunación antirrábica

**Ítem 45.** Selección única condicionada ("Sí" / "No" / "No aplica"). Se activa como **obligatoria** cuando la suma de los ítems 41 y 43 es mayor a 0; en caso contrario se autoasigna "No aplica" y queda de sólo lectura.

La pregunta valida específicamente que el carné tenga una **vigencia inferior a 3 años**, conforme al esquema nacional de vacunación antirrábica animal. Un carné con más de 3 años se registra como "No", aunque exista físicamente.

**Coherencia obligatoria:** si el ítem 42 es igual al ítem 41 y el ítem 44 es igual al ítem 43 (cobertura total declarada), la respuesta esperada es "Sí"; si el encuestador registra "No", el sistema solicita confirmación por contradicción entre la cobertura declarada y la vigencia del carné.

Toda respuesta "No" activa la alerta de **riesgo de rabia** y obliga a registrar la canalización correspondiente.

### RN-046 — Fuente de agua para consumo humano

**Ítem 46.** Selección **múltiple** obligatoria (desde el anexo técnico, variable 53) de las fuentes de abasto de agua, a partir de las opciones del instrumento más "Otro": acueducto administrado por ESP, acueducto veredal o comunitario, pila pública, agua embotellada o en bolsa, carro tanque, abasto con distribución comunitaria, pozo con bomba, pozo sin bomba/aljibe/jagüey/barreno, laguna o jagüey, río o quebrada, manantial o nacimiento, aguas lluvias, aguatero.

Las fuentes no tratadas activan alerta de **agua no apta para consumo humano** conforme a RN-211.

### RN-047 — Sistema de disposición de excretas

**Ítem 47.** Selección **múltiple** obligatoria (anexo, variable 58): sanitario conectado al alcantarillado, sanitario y letrina, sanitario conectado a pozo séptico, sanitario ecológico seco, sanitario sin conexión, sanitario con disposición a fuente hídrica, o campo abierto.

### RN-048 — Disposición de aguas residuales domésticas

**Ítem 48.** Selección **múltiple** obligatoria (anexo, variable 59) entre seis opciones: Alcantarillado, Pozo séptico, Campo de oxidación, Biofiltro, Fuente hídrica o Campo abierto.

### RN-049 — Disposición final de residuos sólidos

**Ítem 49.** Selección **múltiple** obligatoria (anexo, variable 62): recolección por servicio de aseo distrital o municipal, enterramiento, quema a campo abierto, disposición en fuentes de agua cercana, o disposición a campo abierto.

> **Ítems 2 y 46 a 49 en la base.** La lista completa va a su tabla puente (`aps.ficha_situacion_inminente`, `aps.vivienda_fuente_agua`, …) y la columna de siempre conserva una opción principal —en el ítem 2, la primera que exige atención prioritaria—, para que las consultas y vistas anteriores sigan funcionando.

---

## 7. Bloque 5: Estructura, contexto familiar y cuidado del cuidador

### RN-050 — Tipo de familia

**Ítem 50.** Selección única obligatoria que clasifica la estructura del hogar: Nuclear biparental, Nuclear monoparental, Extenso biparental, Extenso monoparental, Compuesto biparental, Compuesto monoparental o Unipersonal.

### RN-051 — Número de integrantes de la familia

**Ítem 51.** Campo numérico entero obligatorio y **mayor a 0**, que declara cuántas personas conforman la familia.

**Este valor determina cuántas veces debe diligenciarse la sección 5 completa (ítems 58 a 110): una instancia por cada integrante, sin excepción.** El sistema genera automáticamente los formularios individuales correspondientes al valor declarado.

**Condiciones de integridad:**

1. El número de registros individuales creados debe corresponder al valor del ítem 51. Si el encuestador reduce el número, el sistema advierte qué registros se eliminarán; si lo aumenta, genera las instancias faltantes. Si un integrante declarado **no estaba en la visita**, su bloque se quita («No estaba en la visita · quitar», que no baja el ítem 51).
   - **La diferencia con el ítem 51 sólo advierte** (desde el 2026-11-19, por instrucción de los EBS; del 18 al 19 de noviembre bloqueaba una ficha nueva): si se declararon 5 y estaban 2, la ficha sube y va al archivo plano de su mes con esas 2 (la variable 110 cuenta los registros tipo 3, RN-227).
   - **Quien faltaba se caracteriza en una segunda visita**, desde *Historial → Completar integrantes*: lo registrado queda intocable, sólo se agregan los integrantes que faltaban (y su plan de cuidado), y el ítem 51 puede aumentar —apareció alguien que no se declaró—, no disminuir. Lo puede hacer quien evoluciona el plan de esa ficha, sin autorización; el servidor escribe sólo lo nuevo y rechaza cambiar o quitar a un integrante registrado. **Agregar personas es otra visita de la misma ficha** (`aps.visita_ficha`, `bd/21_segunda_visita.sql`): tiene su número (2, 3…), su día —el del dispositivo al guardar, sin pasar de hoy ni ser anterior a la primera visita— y su responsable —quien completa—; cada integrante dice en qué visita se caracterizó, y el **CF de todas las familias de la vivienda sube uno** (CF002, CF003…, RN-015). Subir sólo el ítem 51 sin agregar a nadie no es una visita.
2. **Ningún integrante capturado puede quedar incompleto.** Una instancia se considera completa cuando se han diligenciado todos los campos obligatorios *habilitados para ese individuo* según su edad y sexo. Un menor de 6 meses no responde tensión arterial y eso no lo hace incompleto; un adulto sin peso ni talla, sí.
3. Debe existir **exactamente un** integrante con rol "Responsable económico de la familia" (ítem 72) por cada familia. El aviso nombra lo que falta o lo que sobra y se muestra sobre el integrante que hay que cambiar: si ninguno tiene el rol, sobre el primero («Ningún integrante de esta familia tiene el rol…»); si hay más de uno, sobre cada responsable adicional, citando al que ya lo tiene.
4. En una ficha nueva, los integrantes caracterizados de todas las familias no pueden superar a las personas presentes del ítem 29 (RN-029). En una ficha ya registrada no se exige: los de una segunda visita no estaban en la primera.
5. Un integrante declarado sin caracterizar no impide subir la ficha (punto 1). Entre el 2026-11-18 y el 2026-11-19 sí lo impedía en una ficha nueva.

### RN-052 — Identificación de cuidador principal

**Ítem 52.** Opción excluyente obligatoria ("Sí" / "No") para determinar la presencia de un actor principal encargado de niños, niñas, personas con discapacidad, adulto mayor o persona enferma.

### RN-053 — Puntaje Escala de Zarit

**Ítem 53.** Campo condicionado y obligatorio únicamente si el ítem 52 fue "Sí". Desde el anexo técnico (variable 115) se registra el **puntaje** de la escala, entero de **0 a 100**, y la clasificación se **calcula** a partir de él, de sólo lectura: "Ausencia de sobrecarga (≤ 46)", "Sobrecarga ligera (47–55)" o "Sobrecarga intensa (≥ 56)". El servidor recalcula la clasificación desde el puntaje y no acepta la que envíe el dispositivo.

El resultado determina la conducta definida en **RN-212**.

### RN-054 — Situaciones familiares de riesgo en salud mental o física

**Ítem 54.** Selección múltiple de acontecimientos vitales estresantes o condiciones de vulnerabilidad: inicio de la convivencia en pareja, llegada de un nuevo integrante, ingreso a estudiar, pérdida del año escolar, embarazo temprano o adolescente, independencia de los hijos, separación, jubilación, duelo, desempleo o pérdida abrupta del trabajo, pérdidas o crisis económicas, muerte inesperada, migración, enfermedad terminal u orfandad, accidente o situación que genera discapacidad, antecedentes de intento o muerte por suicidio, vivencia de alguna forma de violencia, persona en situación de abandono, consumo problemático de SPA incluyendo alcohol, trastorno de salud mental.

Si no aplica ninguna, se selecciona la opción excluyente **"Ninguna"**.

Los ítems relacionados con violencia, suicidio y abandono activan las reglas de decisión **RN-202**, **RN-206** y **RN-212**.

---

## 8. Bloque 6: Prácticas protectoras y redes de apoyo

### RN-055 — Prácticas de vínculo familiar

**Ítem 55.** Selección múltiple de dinámicas saludables observables o referidas de convivencia interna (manejo pacífico de tensiones, decisiones concertadas, resolución de conflictos, comunicación basada en escucha activa, acompañamiento a niños y adolescentes, consideración de las personas mayores). **Obligatoria**: el anexo la exige (variable 117, «Requerido» SI) y no trae opción de exclusión, así que la aplicación añade **«Ninguna»**, excluyente, que en el archivo plano va vacía.

La **ausencia total de prácticas protectoras** constituye factor de riesgo familiar y debe considerarse en la semaforización de RN-221.

### RN-056 — Redes de apoyo social

**Ítem 56.** Selección única obligatoria estructurada en tres niveles jerárquicos de percepción de soporte comunitario o institucional: cuenta con redes protectoras; cuenta con redes pero podría ampliarlas; no identifica o no cuenta con redes.

La tercera opción constituye determinante social de aislamiento y se cruza con el ítem 105.

### RN-057 — Prácticas de cuidado de la salud en el hogar

**Ítem 57.** Selección múltiple de conductas higiénicas, sanitarias y ambientales protectoras: tratamiento casero del agua, ventilación, evitar tabaco y leña, manejo de residuos sólidos, limpieza de pisos y paredes, uso de toldillos y trampas, limpieza del peridomicilio, almacenamiento seguro de productos químicos. **Obligatoria**: el anexo la exige (variable 119, «Requerido» SI) y no trae opción de exclusión, así que la aplicación añade **«Ninguna»**, excluyente, que en el archivo plano va vacía.

---

## 9. Bloque 7: Identificación individual de los integrantes de la familia

> Este bloque se repite por cada integrante declarado en el ítem 51 (RN-000, RN-051).

### RN-058 — Primer nombre

**Ítem 58.** Campo de texto obligatorio. Sólo permite caracteres alfabéticos y espacios.

### RN-059 — Segundo nombre

**Ítem 59.** Campo de texto alfabético opcional.

### RN-060 — Primer apellido

**Ítem 60.** Campo de texto alfabético obligatorio.

### RN-061 — Segundo apellido

**Ítem 61.** Campo de texto alfabético opcional.

### RN-062 — Tipo de identificación del integrante

**Ítem 62.** Selección obligatoria restrictiva de la tabla **TipoIDAfiliado** de SISPRO, que es la que exige el anexo técnico (variable 6 del registro tipo 3):

| Código | Documento |
|---|---|
| AS | Adulto sin Identificación |
| CC | Cédula de Ciudadanía |
| CD | Carné Diplomático |
| CE | Cédula de Extranjería |
| MS | Menor sin Identificación |
| PA | Pasaporte |
| PE | Permiso Especial de Permanencia |
| PT | Permiso por Protección Temporal |
| RC | Registro Civil |
| TI | Tarjeta de Identidad |

**NV (Certificado de Nacido Vivo) quedó retirado:** no existe en TipoIDAfiliado, así que no puede reportarse. Un recién nacido se registra con RC o, mientras se tramita, con MS. Las fichas anteriores con NV se conservan y el reporte las señala como incidencia para corregirlas.

### RN-063 — Número de identificación del integrante

**Ítem 63.** Campo alfanumérico obligatorio, **ligado al tipo de documento del ítem 62**:

| Tipo | Formato exigido |
|---|---|
| CC, TI | 6 a 10 dígitos numéricos |
| RC | 8 a 11 dígitos numéricos |
| CE, PE, PT, CD | 5 a 16 caracteres alfanuméricos |
| PA | 5 a 16 caracteres alfanuméricos |
| MS, AS | Identificador temporal autogenerado por el sistema |

El número va **sin puntos, comas ni guiones** (ficha técnica, variable 54): el formulario los retira al salir del campo («1.144.000.000» se registra como `1144000000`) y los formatos alfanuméricos no admiten guion, igual que la base.

El número **debe ser único dentro de la ficha**: dos integrantes de la misma familia no pueden compartir tipo y número de documento.

Al sincronizar, la combinación **tipo + número** es la llave de deduplicación de personas entre visitas y entre hogares, de modo que una misma persona caracterizada dos veces no se contabilice como dos individuos en los indicadores poblacionales.

Los tipos **MS** y **AS** activan de forma obligatoria la alerta de **barrera de identificación**, que exige registrar en el Plan de Cuidado la canalización a Registraduría, por ser condición previa para la afiliación al SGSSS (ver RN-209).

### RN-064 — Fecha de nacimiento y edad calculada

**Ítem 64.** Campo tipo fecha obligatorio en formato `AAAA/MM/DD`. **No admite fechas futuras** ni fechas que impliquen una edad superior a 120 años.

A partir de ella el sistema calcula automáticamente un campo derivado de sólo lectura, **Edad**, expresado en **años, meses y días**, tomando como referencia la fecha de diligenciamiento del ítem 16. La precisión en meses y días es obligatoria porque de ella dependen dos reglas de habilitación fina: lactancia materna exclusiva en menores de 6 meses (RN-091) y signos de desnutrición aguda entre 3 meses y 5 años (RN-097).

> La edad calculada es la **única fuente válida** para habilitar o inhabilitar las preguntas condicionadas por edad. Ninguna de esas preguntas puede depender de una edad digitada manualmente.

**Coherencia obligatoria entre tipo de documento y edad:**

| Tipo | Documento | Edad esperada | Por debajo del mínimo | Por encima del máximo |
|---|---|---|---|---|
| **RC** | Registro Civil | 0 a 6 años | — | Advertencia |
| **TI** | Tarjeta de Identidad | 7 a 17 años | **Bloqueo** | Advertencia |
| **CC** | Cédula de Ciudadanía | ≥ 18 años | **Bloqueo** | — |
| **MS** | Menor sin Identificación | < 18 años | — | **Bloqueo** |
| **AS** | Adulto sin Identificación | ≥ 18 años | **Bloqueo** | — |
| **CE** | Cédula de Extranjería | Cualquier edad | Exige nacionalidad ≠ Colombia | |
| **CD** | Carné Diplomático | Cualquier edad | Exige nacionalidad ≠ Colombia | |
| **PE** | Permiso Especial de Permanencia | Cualquier edad | Exige nacionalidad ≠ Colombia | |
| **PT** | Permiso por Protección Temporal | Cualquier edad | Exige nacionalidad ≠ Colombia | |
| **PA** | Pasaporte | Cualquier edad | — | — |

**Criterio de severidad.** Un documento no puede existir antes de la edad a la que se expide: una **cédula en un menor de 18 años** o una **TI en un menor de 7** no es un trámite pendiente sino un dato mal digitado (el tipo o la fecha de nacimiento), y por eso **bloquea**. Por encima del rango sí existen casos legítimos de trámite pendiente —un niño de 8 años que aún no ha tramitado la TI, o un joven de 18 que no ha renovado la CC— y se resuelven con **advertencia y confirmación**, sin impedir la caracterización.

Las inconsistencias de **MS y AS bloquean en ambos sentidos**, porque el rango de edad forma parte de la definición misma del tipo.

**Validación en tiempo real.** Los datos de los integrantes (sección 5) se validan mientras se diligencian, con el mismo motor de reglas que corre al guardar: el aviso aparece al confirmar cada dato —al elegir una opción o salir del campo— y desaparece en cuanto se corrige. Los errores se muestran en rojo bajo el campo y las advertencias en ámbar. Los campos que aún no se han tocado no se marcan hasta que se intenta guardar.

Los tipos **PE y PT** activan automáticamente la alerta de **población migrante** (RN-065), por corresponder al Estatuto Temporal de Protección para Migrantes Venezolanos.

### RN-065 — Nacionalidad

**Ítem 65.** Selección única obligatoria del **país de origen** de la tabla **Pais** de SISPRO (variable 9 del registro tipo 3, que se reporta con el código numérico de la tabla: 170 para Colombia). Colombia y Venezuela van primero en la lista. En la base se guarda el código ISO de dos letras (`CO`, `VE`, `EC`…).

La opción «Otra» y el ítem 65.1 (país escrito) quedaron retirados: el anexo no admite texto libre. Una ficha anterior con «Otra» se conserva, pero al corregirla el sistema pide elegir el país y muestra el que se había escrito.

**Estatus migratorio** (A3.10). Obligatorio cuando el país es distinto de Colombia: "Regular" o "Sin autorización de permanencia". Para colombianos no se pregunta y se reporta "No aplica".

Cuando la nacionalidad es distinta de Colombia, el sistema debe:

1. Exigir coherencia con el tipo de documento del ítem 62 (se esperan CE, PE, PT o CD; el uso de CC o TI genera advertencia).
2. Activar la alerta de **población migrante**, que se cruza con el ítem 77 ("Migrantes") y con el régimen de afiliación del ítem 75, dado que la condición migratoria es la principal barrera de acceso efectivo a los servicios de salud. La alerta (código RN-210, barreras de acceso) nace de la nacionalidad extranjera, del documento PE o PT o de "Migrantes" en el ítem 77; es **REGULAR**, y **PRIORITARIA** cuando el estatus migratorio es "Sin autorización de permanencia", porque sin regularizarse la persona no puede afiliarse. Si el ítem 77 no tiene "Migrantes", la alerta pide marcarlo.

### RN-066 — Sexo

**Ítem 66.** Selección única y obligatoria entre tres opciones excluyentes: **"Hombre", "Mujer" o "Intersexual (Indeterminado)"**.

Este campo, combinado con la edad calculada de RN-064, **determina la matriz de tamizajes exigibles del ítem 87** (tamizaje de cuello uterino, mama, próstata, anemia en mujeres) y habilita las preguntas de gestación de los ítems 84, 85 y 88.

> Es un campo distinto e independiente del género (ítem 67) y de la autoidentificación de género (ítem 68). El sistema no debe inferir ninguno de ellos a partir de este campo, ni usar el género para determinar tamizajes de base biológica.

### RN-067 — Género

**Ítem 67.** Selección exclusiva y obligatoria entre "Femenino" o "Masculino".

### RN-068 — Autoidentificación de género ampliada

**Ítem 68.** Selección obligatoria de autorreconocimiento: "Femenino", "Masculino", "Transexual", "Transgenero", "No responde" u "Otro". Si se escoge "Otro", el sistema exige diligenciar el campo "¿Cuál?".

### RN-069 — Orientación sexual

**Ítem 69.** Selección única obligatoria para personas dentro del rango de edad correspondiente: Heterosexual, Lesbiana, Gay, Bisexual, No responde u Otro (con campo obligatorio "¿Cuál?" si se selecciona).

Este dato es **sensible** y tiene tratamiento reforzado conforme a RN-224.

### RN-070 — Teléfono 1

**Ítem 70.** Campo numérico **opcional**: el anexo técnico no lo exige (variable 15 del registro tipo 3, «Requerido» NO). Si se registra, son **10 dígitos** exactos (numérico de hasta 20 en el anexo). Los fijos de 7 dígitos ya no se aceptan: desde la marcación nacional los fijos de Cali también tienen 10 (60 2 + número). El sistema rechaza secuencias repetidas o consecutivas evidentemente falsas.

Conviene registrar al menos un teléfono por familia, porque las derivaciones del Plan de Cuidado y los seguimientos de los ítems 118, 119, 128, 129, 139 y 140 dependen de poder contactar al hogar; pero desde el 30-10-2026 su ausencia **no impide cerrar la ficha**. Si el hogar carece de teléfono, puede registrarse la novedad **"sin medio de contacto telefónico"**.

**Cómo se guarda (2026-11-25).** Los teléfonos de los ítems 70 y 71 y el de la vivienda (A2.15) se guardan con los **10 dígitos seguidos**: la aplicación y el servidor quitan espacios, guiones y el 57. Si no quedan exactamente 10 —un dígito de más, dos números juntos— la regla lo señala; antes se aceptaban hasta 20 dígitos y la base rechazaba la ficha al subirla.

### RN-071 — Teléfono 2

**Ítem 71.** Campo numérico **opcional** de contacto alternativo, con las mismas validaciones de formato de RN-070. No puede ser idéntico al teléfono 1 del mismo integrante.

Se recomienda su diligenciamiento en hogares con alertas de prioridad INMEDIATA o PRIORITARIA, donde la continuidad del contacto es crítica.

### RN-072 — Rol dentro de la familia

**Ítem 72.** Selección única obligatoria para determinar el parentesco del individuo dentro de la unidad de análisis del hogar: Responsable económico de la familia, Cónyuge o compañero(a), Hijo(a), Hermano(a), Padre o madre, u Otros.

Debe existir exactamente un "Responsable económico" por familia (RN-051). Excepción (2026-11-10): por ley sólo se caracteriza a quien está presente, así que si la familia tiene integrantes declarados en el ítem 51 sin caracterizar, la falta de responsable económico es una advertencia —puede ser quien no estaba— y se exige al completar los integrantes. Más de un responsable siempre bloquea.

---

## 10. Bloque 8: Características socioeconómicas y de vulnerabilidad individual

### RN-073 — Ocupación

**Ítem 73.** Código **CIUO** obligatorio de la tabla **SGDCIUO** de SISPRO (variable 18 del registro tipo 3), que registra la actividad u oficio principal desempeñado. Se busca por nombre o por código —sin importar tildes, género ni plural, y también por palabras de uso común como «vigilante» o «taxista»— y el formulario muestra el nombre de la ocupación elegida; no admite texto libre. **9998 — Sin ocupación** cubre a quien no trabaja; para menores de 15 años sin ocupación registrada el reporte envía 9998.

Las fichas de cuando la ocupación era texto libre conservan el texto; al corregirlas, el sistema pide cambiarlo por un código y el reporte lo señala como incidencia.

El registro de una ocupación en personas **entre 15 y 17 años** debe cruzarse con el ítem 39 y activa la alerta de **posible trabajo infantil o adolescente**, que exige verificación de las condiciones de protección laboral conforme al Código de Infancia y Adolescencia.

Las ocupaciones asociadas a exposición a agroquímicos, minería, construcción o manejo de asbesto deben cruzarse con el ítem 38 para caracterizar riesgo ocupacional del hogar.

### RN-074 — Nivel educativo

**Ítem 74.** Selección única obligatoria para personas de **5 años o más**, con las trece categorías del formulario: Preescolar, Básica Primaria, Básica Secundaria, Media Académica o Clásica, Media Técnica, Normalista, Técnica Profesional, Tecnológica, Profesional, Especialización, Maestría, Doctorado o Ninguno (tabla SGDNivEducativo, variable 19). **"Técnica Laboral" quedó retirada**: no está en el anexo. A quien tiene menos de 5 años no se le pregunta; como PISIS exige la variable 19, en el archivo plano va **13 — Ninguno**.

**Coherencia con la edad:** el sistema advierte cuando el nivel declarado es incompatible con la edad calculada (por ejemplo, "Profesional" en un menor de 17 años, o "Doctorado" antes de los 24).

La opción **"Ninguno" en personas entre 5 y 17 años** activa la alerta de **desescolarización**, determinante social de primer orden, y exige registrar la canalización a la Secretaría de Educación en el Plan de Cuidado de la Persona.

En personas de 18 años o más, "Ninguno" se registra como determinante social de **analfabetismo**, que condiciona la comprensión de instrucciones terapéuticas y debe considerarse al concertar las acciones de cuidado del ítem 138.

### RN-075 — Régimen de afiliación

**Ítem 75.** Selección única obligatoria ligada al SGSSS: "Subsidiado", "Contributivo", "Especial", "Excepción" o "No afiliado". La opción "No afiliado" activa **RN-209**.

### RN-076 — EAPB

**Ítem 76.** Selección **opcional** de la Entidad Administradora de Planes de Beneficios a la que está afiliado el individuo, de la tabla oficial **SGDCodigoEAPB** de SISPRO (variable 21 del registro tipo 3; 91 entidades habilitadas). El anexo técnico no la exige («Requerido» NO): un afiliado puede guardarse sin EAPB. Se desactiva automáticamente y queda vacía si en el ítem 75 se seleccionó "No afiliado"; un no afiliado con EAPB se bloquea, en la aplicación y en la base.

Los códigos salen de la tabla oficial y no se escriben a mano: la carga manual anterior tenía errores (Coosalud figuraba como `EPS026`, que no existe —es `ESS024`, `ESSC24` o `EPSS42`— y Mallamas como `EPSI01`, que es Dusakawi —Mallamas es `EPSI05`—). Se ofrecen sólo las habilitadas: en noviembre de 2026 SISPRO deshabilitó `ESSS24` (Coosalud subsidiado), que pasó a `EPSS42`, y agregó `EPS042` y `ESSC18`. Una ficha guardada con una EAPB que dejó de estar habilitada se avisa como incidencia del reporte y se corrige eligiendo la vigente.

### RN-077 — Sujeto de especial protección constitucional

**Ítem 77.** Selección múltiple aplicable para identificar vulnerabilidades específicas: Niñas, niños o adolescentes; Gestante; Persona adulta mayor; Personas con orientación sexual diversa; Campesina o campesino; Migrantes; Madre cabeza de familia; Personas con enfermedades huérfanas; Víctima del conflicto armado; Víctima de violencia interpersonal; Persona privada de la libertad (medida domiciliaria); Personas en el sistema de responsabilidad penal adolescente; Persona con condición de discapacidad; Otro (con campo "¿Cuál?" obligatorio). Es la tabla APSGrupoPoblacionEspecial del anexo (variable 22).

"Víctima de violencia de género e intrafamiliar" quedó retirada: el anexo la reúne en "Víctima de violencia interpersonal" (código 10), y las fichas anteriores se migraron a esa opción.

Admite la opción excluyente **"Ninguna"**. Las opciones de violencia activan **RN-206**; "Gestante" activa **RN-205**; "Migrantes" se cruza con RN-065.

### RN-078 — Modalidad de la violencia

**Ítem 78.** Campo de selección múltiple **condicionado**, obligatorio únicamente si en el ítem 77 se marcó "Víctima de violencia interpersonal" (variable 23 del anexo, que se habilita con la opción 10 de la variable 22). Opciones válidas: **Física, Psicológica, Negligencia y abandono, Sexual, Patrimonial o económica**.

> **Corrección documental.** El formulario impreso presenta la opción *"Negligencia y abandono" duplicada*. El sistema debe registrarla **una sola vez**; la duplicación es un defecto de diagramación del instrumento y debe reportarse al Ministerio para su corrección (ver **Anexo C**).

La selección de la modalidad **Sexual**, o de cualquier modalidad en un menor de 18 años, activa la alerta de **prioridad INMEDIATA** y desencadena las obligaciones de **RN-206**.

### RN-079 — Pertenencia étnica

**Ítem 79.** Selección única obligatoria de la tabla **MDECEtnia** (variable 24, códigos de dos dígitos): 01 Indígena, 02 Rrom (Gitanos), 03 Raizal (San Andrés y Providencia), 04 Palenquero de San Basilio de Palenque, 05 Negro(a), 06 Afrocolombiano, 07 Ninguna de las anteriores.

### RN-080 — Pueblo o comunidad étnica

**Ítem 80.** Campo condicionado de texto, **opcional**: se muestra si la respuesta del ítem 79 fue diferente a "Ninguna", pero el anexo técnico no lo exige (variable 25 del registro tipo 3, «Requerido» NO).

---

## 11. Bloque 9: Situación de salud, acceso y prácticas de cuidado individual

### RN-081 — Prácticas de saberes ancestrales

**Ítem 81.** Selección múltiple de mecanismos culturales de salud tradicional indígena o afro: prácticas de protección ante posibles daños, prácticas de acompañamiento en momentos de transición, prácticas tradicionales para el cuidado de la salud, prácticas de armonización, acompañamiento de partera o sabedor, prácticas de cuidado con el entorno. Incluye la opción **"Ninguna"** como bandera de exclusión.

### RN-082 — Discapacidad reconocida

**Ítem 82.** Selección múltiple de tipos de discapacidad según baremo oficial: Física, Auditiva, Visual, Sordoceguera, Intelectual, Psicosocial (mental), Múltiple, o **"Sin discapacidad"** como opción excluyente.

### RN-083 — Certificación y registro de discapacidad (RLCPD)

**Ítem 83.** Campo condicionado. Si en el ítem 82 se seleccionó alguna discapacidad, se vuelve obligatoria la selección binaria ("Sí" / "No"). Si se marcó "Sin discapacidad", se autoasigna "No aplica".

La respuesta "No" activa alerta de **barrera de acceso a certificación de discapacidad** y obliga a canalización al RLCPD.

### RN-084 — Intención reproductiva a corto plazo

**Ítem 84.** Selección única binaria obligatoria ("Sí" / "No") para orientar servicios de planificación familiar o ruta materno-perinatal. Se pregunta **desde los 10 años**, el inicio de la edad fértil que usa el Ministerio de Salud; a menores no se muestra ni se exige, y la variable 32 del reporte va vacía (condicional).

### RN-085 — Gestación actual confirmada

**Ítem 85.** Campo obligatorio para personas con capacidad de gestar **desde los 10 años** (mismo umbral de RN-084). Selección binaria ("Sí" / "No"). Una gestación en una niña menor de esa edad se registra con "Gestante" en el ítem 77, que también activa RN-205 y RN-206. Si se marca "Sí", el sistema activa obligatoriamente las alertas de la **Ruta Materno Perinatal** conforme a **RN-205**.

### RN-086 — Prácticas rutinarias de cuidado integral

**Ítem 86.** Selección múltiple de hábitos de vida saludable: alimentación en cantidad y calidad suficiente, actividad física, higiene oral diaria, lavado de manos, sueño suficiente (6 a 8 horas), control del tiempo de pantalla (menos de 2 horas al día), actividades en tiempo libre u ocio, participación en actividades culturales o sociales. Contiene la opción excluyente **"Ninguna"**.

### RN-087 — Atenciones pendientes de promoción y mantenimiento

**Ítem 87.** Selección múltiple obligatoria que registra los vacíos de atención del individuo frente a la Ruta de Promoción y Mantenimiento de la Salud (Resolución 3280 de 2018).

**El sistema debe habilitar únicamente las atenciones exigibles según la edad calculada (RN-064) y el sexo (RN-066)**, conforme a la siguiente matriz:

| Atención | Edad | Sexo |
|---|---|---|
| Valoración Integral para la PYMS | Todas | Ambos |
| Valoración integral en salud bucal por odontología | Todas | Ambos |
| Promoción y apoyo a lactancia materna | 0 a 2 años y gestantes | — |
| Aplicación de flúor | 1 a 17 años | Ambos |
| Profilaxis y remoción de placa bacteriana | ≥ 2 años | Ambos |
| Vacunación de acuerdo con el esquema | 0 a 17 años y gestantes; ≥ 60 años | Ambos |
| Fortificación casera con micronutrientes en polvo | 6 a 23 meses | Ambos |
| Suplementación con micronutrientes | 6 meses a 12 años y gestantes | — |
| Desparasitación intestinal antihelmíntica | 1 a 17 años | Ambos |
| Tamizaje para anemia (Hb y Hto) | 6 meses a 5 años; mujeres en edad fértil y gestantes | — |
| Asesoría en anticoncepción (planificación familiar) | ≥ 13 años | Ambos |
| Suministro de anticonceptivos | ≥ 13 años | Ambos |
| Tamizaje de riesgo cardiovascular | ≥ 18 años | Ambos |
| Prueba rápida treponémica | ≥ 13 años y gestantes | Ambos |
| Prueba rápida y asesoría pre y post test VIH | ≥ 13 años y gestantes | Ambos |
| Prueba rápida Hepatitis B (18–28) y C (22–28) | 18 a 28 años | Ambos |
| Prueba de embarazo por retraso menstrual | ≥ 10 años | **Mujer / Intersexual** |
| Tamizaje para cáncer de cuello uterino | 20 a 28 años | **Mujer / Intersexual** |
| Colposcopia y biopsia cérvico uterina | ≥ 20 años | **Mujer / Intersexual** |
| Tamizaje para cáncer de mama | ≥ 40 años | **Mujer / Intersexual** |
| Tamizaje para cáncer de próstata | ≥ 50 años | **Hombre / Intersexual** |
| Tamizaje para cáncer de colon y recto | ≥ 50 años | Ambos |
| Educación para la salud | Todas | Ambos |

Las atenciones no exigibles para el perfil del individuo **no se muestran**, evitando que se registren pendientes que no le corresponden. Si el individuo está al día en todas las atenciones habilitadas, se marca la opción excluyente **"Ninguna"**.

**Enfoque diferencial.** En personas **intersexuales** el sistema habilita los tamizajes de ambos sexos y deja al criterio del profesional la selección según los órganos presentes. El mismo criterio aplica a personas cuya autoidentificación de género (ítem 68) sea "Transexual" o "Transgenero": la decisión de tamizaje se fundamenta en el **órgano presente**, no en el sexo registrado al nacer ni en el género declarado.

Toda atención marcada como pendiente **obliga** a registrar la barrera correspondiente en el ítem 89 (RN-089) y al menos una acción de canalización en el Plan de Cuidado de la Persona (ítem 136).

### RN-088 — Atenciones pendientes de la ruta materno perinatal

**Ítem 88.** Campo condicionado, obligatorio si en el ítem 77 se seleccionó "Gestante" o si la gestación actual del ítem 85 fue marcada "Sí". Lista: atención para el cuidado preconcepcional, Interrupción Voluntaria del Embarazo (IVE), atención para el cuidado prenatal, preparación para la maternidad y paternidad, atención del puerperio, provisión del método anticonceptivo post parto inmediato, atención y seguimiento del recién nacido, educación para la salud. Si no aplica, se marca **"Ninguna"**.

### RN-089 — Barreras de acceso a RPMS o ruta materno perinatal

**Ítem 89.** Campo condicionado, obligatorio si en los ítems 87 u 88 se marcó alguna atención pendiente (distinta de "Ninguna"). Captura los motivos administrativos, geográficos, de información o culturales. Si no había pendientes, se marca "Ninguna".

La clasificación y gestión de la barrera se define en **RN-210**.

### RN-090 — Conocimiento del derecho a la salud

**Ítem 90.** Selección múltiple **obligatoria** (anexo, variable 27) de los niveles de empoderamiento y conocimiento normativo del usuario respecto al SGSSS: conoce los derechos y deberes en salud; tiene información sobre las atenciones y servicios a los que tiene derecho; conoce los lugares donde pueden prestar los servicios de salud; conoce cómo resolver las dificultades de acceso. El anexo añadió dos opciones **excluyentes**: "No registra" y "Ninguna".

La ausencia de conocimiento se cruza con el ítem 89 como barrera de información (RN-210).

### RN-091 — Lactancia materna exclusiva

**Ítem 91.** Campo condicionado por edad, obligatorio únicamente si el integrante es menor de **6 meses**. Opciones: "Sí" o "No". Para mayor edad se autoasigna "No aplica".

La respuesta "No" en un menor de 6 meses activa canalización a apoyo en lactancia materna (ítem 87).

### RN-092 — Peso

**Ítem 92.** Campo numérico obligatorio con decimales, expresado en **kilogramos (kg)**, mayor a cero y **hasta 500 kg**. Un valor mayor se rechaza como unidad equivocada (peso en gramos) antes de guardar. Usado para las validaciones de estado nutricional de RN-095 y RN-096.

### RN-093 — Talla

**Ítem 93.** Campo numérico obligatorio, expresado en **centímetros (cm)**, **entre 20 y 250 cm**. Un valor fuera de ese rango se rechaza como unidad equivocada (talla en metros o con un dígito de menos) antes de guardar.

### RN-094 — Circunferencia de cintura

**Ítem 94.** Campo condicionado por edad, obligatorio únicamente para personas de **18 años o más**, registrado en centímetros. Para menores se autoasigna "No aplica".

### RN-095 — Resultado IMC *(calculado)*

**Ítem 95.** Campo de cálculo automático del Índice de Masa Corporal:

```
IMC = Peso (kg) / (Talla (cm) / 100)²
```

Este cálculo se ejecuta obligatoriamente en individuos **mayores de 5 años**. Se recalcula automáticamente ante cualquier cambio en los ítems 92 o 93.

Un par peso/talla que produzca un **IMC de 200 o más** se rechaza antes de guardar: no corresponde a una persona real y delata un error de captura en alguno de los dos ítems.

### RN-096 — Clasificación antropométrica

**Ítem 96.** Desde el 2026-11-24 **la calcula la aplicación** con el peso, la talla, la edad y el sexo según la **Resolución 2465 de 2016** (`antropometria.js`), y **se puede cambiar**: lo que elige quien caracteriza no se vuelve a tocar, la pantalla dice cuál daba el cálculo y «Usar la calculada» la devuelve. Una ficha guardada se respeta tal como está.

| Grupo | Indicador | Cortes |
|---|---|---|
| Menores de 5 años | Peso para la talla (longitud antes de los 24 meses), tablas OMS | Cuadro 2: > +3 obesidad; > +2 a ≤ +3 sobrepeso; > +1 a ≤ +2 riesgo de sobrepeso; ≥ −1 a ≤ +1 adecuado; ≥ −2 a < −1 riesgo de desnutrición aguda; < −2 a ≥ −3 moderada; < −3 severa |
| 5 a 17 años | IMC para la edad, tablas OMS 2007 | Cuadro 3: > +2 obesidad; > +1 a ≤ +2 sobrepeso; ≥ −1 a ≤ +1 adecuado; ≥ −2 a < −1 riesgo de delgadez; < −2 delgadez |
| 18 a 64 años | IMC | Cuadro 7: < 18,5 delgadez; 18,5 a < 25 normal; 25 a < 30 sobrepeso; ≥ 30 obesidad |
| Gestantes de 18 a 64 años | IMC para la edad gestacional (Atalah) | Cuadro 12, semanas 6 a 42; las semanas salen de la fecha probable de parto |

**Se elige a mano** cuando la norma no alcanza: **65 años o más**, gestantes sin fecha probable de parto o menores de 18 años, sexo intersexual en menores de 18, y tallas fuera de las tablas. El servidor no exige el cálculo: un teléfono con la versión anterior manda lo marcado a mano. Los resultados extremos (más de ±5 DE, o IMC fuera de 10 a 70) avisan que se verifiquen las medidas.

Selección obligatoria, según indicador Peso para la Talla (P/T) o IMC para la edad, teniendo en cuenta el grupo de edad y la condición de gestación: Obesidad, Sobrepeso, Riesgo de Sobrepeso, Peso adecuado para la talla o IMC adecuado para la edad, Riesgo de Desnutrición Aguda (< 5 años) o Riesgo de delgadez (> 4 años), Desnutrición Aguda Moderada, Desnutrición Aguda Severa, Riesgo de Delgadez, Delgadez, Bajo Peso para la Edad Gestacional, Normal.

La clasificación determina la conducta definida en **RN-204**.

### RN-097 — Signos físicos de desnutrición aguda en la infancia

**Ítem 97.** Campo condicionado por edad, obligatorio únicamente para niños y niñas entre **3 meses y 5 años**. Permite selección múltiple de zonas con signos clínicos: Cabeza, Cara, Piel, Tórax y abdomen, Extremidades, Comportamiento, Edema. Si no hay signos: "Ninguna". Si no cumple edad: "No aplica".

La presencia de **edema** constituye signo de desnutrición aguda severa y activa prioridad INMEDIATA conforme a RN-204.

### RN-098 — Medición de tensión arterial

**Ítem 98.** Campo condicionado por edad, obligatorio de forma numérica (Sistólica / Diastólica, en mmHg) únicamente para personas de **18 años o más**. Para menores: "No aplica".

### RN-099 — Clasificación de tensión arterial (AHA 2024)

**Ítem 99.** Campo de asignación condicionado por el resultado del ítem 98. Clasifica de forma exclusiva:

| Clasificación | Criterio |
|---|---|
| Crisis hipertensiva | Sistólica > 180 mmHg y/o diastólica > 120 mmHg |
| Alta – Hipertensión nivel 2 | Sistólica ≥ 140 mmHg o diastólica ≥ 90 mmHg |
| Alta – Hipertensión nivel 1 | Sistólica 130–139 mmHg o diastólica 80–89 mmHg |
| Elevada | Sistólica 120–129 mmHg y diastólica < 80 mmHg |
| Normal | Sistólica < 120 mmHg y diastólica < 80 mmHg |

Para menores de 18 años: "No aplica". La conducta asociada se define en **RN-203**.

Los límites no se cruzan: 120 de sistólica ya es «Elevada» y 80 de diastólica ya es «Hipertensión nivel 1»; ante dos criterios, gana la categoría más alta (150/55 es nivel 2). La hipotensión (menos de 90/60) no es una categoría de esta clasificación ni de la tabla de SISPRO: se reporta «Normal» y genera la alerta de RN-203.

### RN-100 — Diagnóstico de enfermedades no transmisibles

**Ítem 100.** Selección múltiple de patologías crónicas diagnosticadas previamente: enfermedad obstétrica (trastornos hipertensivos, hemorragias, sepsis, diabetes gestacional, otra), enfermedades cardiovasculares (hipertensión, enfermedad cardiaca), diabetes, cáncer, EPOC, enfermedades raras y huérfanas, trastorno mental, epilepsia, secuelas de lesiones por causa externa. Si no padece ninguna: **"Ninguna"**.

### RN-101 — Situaciones o condiciones de salud transmisible

**Ítem 101.** Selección múltiple de eventos de interés en salud pública activos: enfermedades prevalentes de la infancia (EDA, ERA), tuberculosis, lepra, rabia, dengue, chikunguña, zika, chagas, leishmaniasis visceral, leishmaniasis cutánea, tungiasis, enfermedades transmitidas por alimentos (cólera, hepatitis A, parasitosis intestinal), enfermedad respiratoria aguda (ERA), enfermedad diarreica aguda (EDA). Si no presenta sintomatología: **"Ninguna"**.

La conducta y notificación se definen en **RN-208**.

### RN-102 — Zona endémica y sintomatología específica

**Ítem 102.** Selección **única** (el anexo la define así, variable 60) de riesgos por vectores o parásitos ligados a la geografía: Geohelmintiasis, Teniasis/cisticercosis, Tracoma, Escabiosis, Pian, Malaria. En ausencia de síntomas: **"Ninguna"**.

### RN-103 — Adherencia a tratamiento de salud actual

**Ítem 103.** Campo condicionado. Si en los ítems 100, 101 o 102 se seleccionó alguna patología o condición activa (distinta de "Ninguna"), se activa de manera obligatoria con opciones: "Sí", "No" o "No aplica".

La respuesta "No" eleva un nivel la prioridad de las alertas clínicas concurrentes (RN-203, RN-207).

### RN-104 — Motivo de inasistencia o no tratamiento

**Ítem 104.** Campo condicionado, obligatorio si el ítem 103 fue "No". Almacena barreras específicas: persona no afiliada, servicio lejano, dificultades con trámites administrativos, "no hay agenda", no sabe cómo solicitar la cita, no puede pagar el copago, horarios restringidos, largos tiempos de espera, no se siente cómodo con el personal, persona enferma que no puede acudir, no tiene adherencia al tratamiento, no hay disponibilidad de medicamentos, falta de tiempo del cuidador, falta de adecuación sociocultural. Si el paciente recibe tratamiento: "No aplica".

La clasificación y gestión se definen en **RN-210**.

### RN-105 — Riesgos en salud mental de jóvenes y adolescentes

**Ítem 105.** Obligatorio para **todos los integrantes** desde el anexo técnico (variable 54, "Identifica riesgos para su salud física o mental"); antes sólo se preguntaba entre los 14 y los 28 años. Usa la tabla APSRiesgoFisicoMental del anexo, de 21 opciones: inicio de la convivencia en pareja, llegada de un nuevo integrante, ingreso a estudiar, pérdida del año escolar, embarazo temprano o adolescente, independencia o salida del hogar, separación de pareja, jubilación, duelo, desempleo, pérdidas o crisis económicas, enfermedad terminal u orfandad, antecedentes de intento o muerte por suicidio, accidente o situación que genera discapacidad, muerte inesperada, vivencia de violencia, abandono, migración, consumo problemático de SPA, trastorno de salud mental en la familia. Opción excluyente: **"Ninguna"**. Las opciones anteriores que el anexo no trae (conflictos familiares, ausencia de redes de apoyo, estigma y discriminación, conflictos por la orientación sexual) quedaron retiradas.

### RN-106 — Tamizaje de sintomatología depresiva y ansiosa

**Ítem 106.** Campo condicionado por edad, obligatorio para personas de **14 años o más**. Permite selección múltiple de estados de ánimo alterados por más de dos semanas: se ha sentido triste todos los días la mayor parte del día; ha perdido el interés en actividades que antes disfrutaba; se ha sentido inquieto o nervioso todos los días la mayor parte del día. Si no presenta síntomas: "Ninguno". Para menores de 14: "No aplica".

La conducta se define en **RN-207**.

### RN-107 — Ideación o riesgo de suicidio

**Ítem 107.** Campo condicionado por edad, obligatorio para personas de **14 años o más**. Exige validación estricta sobre pensamientos de autolesión o de no querer seguir viviendo en los **últimos 8 días**. Si no hay riesgo: "Ninguno". Para menores de 14: "No aplica".

> Si se marca riesgo, se activa de forma obligatoria el protocolo prioritario de **RN-202**, que es la única regla del instrumento que **bloquea la sincronización** sin conducta registrada.

### RN-108 — Consumo de sustancias psicoactivas

**Ítem 108.** Selección única condicionada por edad, obligatoria para personas de **14 años o más**. Para menores de 14 se autoasigna "No aplica".

**El período de indagación varía según la edad**, conforme al enunciado del formulario:

| Edad | Período indagado |
|---|---|
| 14 a 17 años | Consumo **alguna vez en la vida** |
| 18 años o más | Consumo en los **últimos tres meses** |

La pregunta abarca sustancias psicoactivas **incluyendo alcohol y tabaco**. La respuesta "Sí" habilita el ítem 109 y exige la aplicación del instrumento de tamizaje correspondiente.

### RN-109 — Puntajes de riesgo de consumo

**Ítem 109.** Campos numéricos **no obligatorios**, habilitados únicamente cuando el ítem 108 es "Sí". El instrumento aplicable se determina por la edad:

| Instrumento | Población | Umbral de riesgo |
|---|---|---|
| **CRAFFT** | 14 a 17 años | ≥ 2 puntos: riesgo — requiere valoración especializada |
| **AUDIT** | ≥ 18 años, consumo de alcohol | ≥ 8: consumo de riesgo; ≥ 20: probable dependencia |
| **ASSIST** | ≥ 18 años, otras sustancias | 4 a 26: riesgo moderado; ≥ 27: riesgo alto |

Aunque el registro del puntaje no es obligatorio, **cuando se registra un puntaje que supera el umbral de riesgo la canalización sí lo es**: el sistema activa la alerta de **consumo problemático de SPA** y exige registrar la derivación a valoración por salud mental en el Plan de Cuidado de la Persona.

> El formulario nombra el instrumento como "Carlos CRAFFT"; la denominación técnica correcta es **CRAFFT**, y así debe figurar en el sistema (ver **Anexo C**).

### RN-110 — Limitación cotidiana reciente

**Ítem 110.** Selección única binaria obligatoria ("Sí" / "No") para validar si alguna situación de salud limitó las actividades cotidianas en la última semana.

---

## 12. Bloque 10: Plan de cuidado

> Esta sección se rige por el modelo de cardinalidad de RN-000 y por la obligación de trazabilidad de RN-220.

### 12.1 Cuidado de la vivienda

#### RN-111 — Código de EBS en Cuidado de la Vivienda

**Ítem 111.** Campo alfanumérico obligatorio de **sólo lectura, heredado automáticamente** del ítem 10 (RN-010). No es digitable por el encuestador.

Su presencia garantiza que toda intervención sobre la vivienda quede atribuida al equipo que realizó la caracterización, condición necesaria para la liquidación y auditoría de las acciones ejecutadas.

#### RN-112 — Código de vivienda en Cuidado de la Vivienda

**Ítem 112.** Llave relacional alfanumérica obligatoria de **sólo lectura, heredada automáticamente** del ítem 25 (RN-025). Vincula el plan de cuidado con la unidad de vivienda caracterizada. El sistema no permite registrar acciones de cuidado de la vivienda sin una vivienda previamente identificada.

#### RN-113 — Identificación del ejecutor en vivienda

**Ítem 113.** Entrada obligatoria del tipo (CC, DE, PT) y número de identificación del miembro del EBS que prescribe u opera la acción sobre el entorno de la vivienda.

#### RN-114 — Acción / Intervención en vivienda (CUPS / NoCUPS)

**Ítem 114.** Campo obligatorio para registrar los códigos de procedimientos en salud bajo la codificación oficial **CUPS**, o códigos internos aprobados (**NoCUPS**) de salud ambiental.

> **Cómo se captura.** El campo se escribe y lo tecleado se busca contra `cat.cups` en el momento: por prefijo del código («876» ofrece los que empiezan así) y por el nombre. La búsqueda por nombre tolera tildes, palabras en cualquier orden y en medio del nombre («consulta odontologia» encuentra «CONSULTA DE PRIMERA VEZ POR ODONTOLOGÍA GENERAL») y errores de digitación («odontolojia»). Primero se ofrecen los procedimientos del **portafolio de la E.S.E.** (`cat.cups.en_portafolio`, marcados «Portafolio»), después los demás. Los 10.044 procedimientos del catálogo oficial no se descargan al dispositivo; la consulta viaja y vuelve sólo con lo pedido. Bajo el campo se muestra el nombre del procedimiento elegido, como confirmación, y se advierte en el acto si el código no existe. Sin señal la búsqueda se restringe a las acciones de APS ya descargadas, con la misma tolerancia a tildes y orden, y se avisa de que es parcial. Lo que se guarda es siempre el **código**, nunca el nombre; un código que el servidor no reconoce no impide guardar: se advierte y lo digitado queda como texto en el procedimiento realizado.

> **Procedimiento realizado (complemento).** Junto al código se captura un campo de texto libre donde el profesional describe en sus palabras el procedimiento que efectivamente realizó. Es complemento y no reemplazo: el código sigue siendo obligatorio, porque de él dependen la integridad referencial contra `cat.cups` y el cruce alerta ↔ acción que exige **RN-220**. El texto es opcional y no participa en ninguna decisión automática.

#### RN-115 — Tipo de respuesta en vivienda

**Ítem 115.** Selección única obligatoria para definir la naturaleza operativa: ejecutada en el momento (**"En sitio"**) o canalizada a otra institución (**"Derivada"**).

> **Derivada (ítems 115, 125 y 136).** Al elegir «Derivada» aparecen, en la misma celda, la **institución de destino** y la **fecha de la cita**; al volver a «En sitio» se ocultan y se vacían. La institución se pide (advertencia, RN-222) porque sin ella la derivación no se puede verificar; la fecha de la cita es opcional.

#### RN-116 — Identificación del seguimiento en vivienda

**Ítem 116.** Registro del tipo y número de documento del integrante del EBS encargado de verificar la evolución del acuerdo ambiental del hogar.

#### RN-117 — Acción de cuidado concertada para la vivienda

**Ítem 117.** Campo de texto obligatorio para documentar los compromisos de mejora locativa o de higiene acordados con la familia, junto con la fecha de concertación.

#### RN-118 — Primer seguimiento de vivienda

**Ítem 118.** Requiere obligatoriamente el ingreso de una fecha válida (`AAAA/MM/DD`) junto con el estado del compromiso: **C** (Cumple), **CP** (Cumple Parcial) o **NC** (No cumple). Ver **RN-226**.

#### RN-119 — Segundo seguimiento de vivienda

**Ítem 119.** Estructura idéntica y obligatoria para registrar la evolución posterior del entorno físico, en una fecha cronológicamente posterior a la del ítem 118. Ver **RN-226**.

### 12.2 Cuidado de la familia

#### RN-120 — Código de EBS en Cuidado de la Familia

**Ítem 120.** Campo alfanumérico obligatorio de sólo lectura, heredado del ítem 10, con las mismas condiciones de RN-111. Debe ser idéntico al valor de los ítems 111 y 130 dentro de la misma ficha.

#### RN-121 — Código de vivienda en Cuidado de la Familia

**Ítem 121.** Llave relacional obligatoria de sólo lectura, heredada del ítem 25, con las mismas condiciones de RN-112. Debe ser idéntica al valor de los ítems 112 y 131 dentro de la misma ficha.

#### RN-122 — Código de Familia / Hogar en Cuidado de la Familia

**Ítem 122.** Llave relacional alfanumérica obligatoria de **sólo lectura, heredada automáticamente** del ítem 26 (RN-026), subordinada al código de vivienda del ítem 121.

Cuando la vivienda alberga **más de una familia** (ítem 28 mayor a 1), el sistema exige un plan de cuidado familiar **independiente por cada familia registrada**. No se admite un único plan familiar que agrupe a varios núcleos que cohabitan, porque sus dinámicas relacionales (ítem 55), su estructura (ítem 50) y sus factores de riesgo (ítem 54) se caracterizaron por separado.

#### RN-123 — Identificación del ejecutor en familia

**Ítem 123.** Registro obligatorio del tipo y número de documento del profesional del EBS que asigna la intervención familiar.

#### RN-124 — Acción / Intervención familiar (CUPS / NoCUPS)

**Ítem 124.** Captura obligatoria de códigos CUPS o NoCUPS enfocados en dinámicas relacionales, comunitarias o de salud familiar.

> **Cómo se captura.** El campo se escribe y lo tecleado se busca contra `cat.cups` en el momento: por prefijo del código («876» ofrece los que empiezan así) y por el nombre. La búsqueda por nombre tolera tildes, palabras en cualquier orden y en medio del nombre («consulta odontologia» encuentra «CONSULTA DE PRIMERA VEZ POR ODONTOLOGÍA GENERAL») y errores de digitación («odontolojia»). Primero se ofrecen los procedimientos del **portafolio de la E.S.E.** (`cat.cups.en_portafolio`, marcados «Portafolio»), después los demás. Los 10.044 procedimientos del catálogo oficial no se descargan al dispositivo; la consulta viaja y vuelve sólo con lo pedido. Bajo el campo se muestra el nombre del procedimiento elegido, como confirmación, y se advierte en el acto si el código no existe. Sin señal la búsqueda se restringe a las acciones de APS ya descargadas, con la misma tolerancia a tildes y orden, y se avisa de que es parcial. Lo que se guarda es siempre el **código**, nunca el nombre; un código que el servidor no reconoce no impide guardar: se advierte y lo digitado queda como texto en el procedimiento realizado.

> **Procedimiento realizado (complemento).** Junto al código se captura un campo de texto libre donde el profesional describe en sus palabras el procedimiento que efectivamente realizó. Es complemento y no reemplazo: el código sigue siendo obligatorio, porque de él dependen la integridad referencial contra `cat.cups` y el cruce alerta ↔ acción que exige **RN-220**. El texto es opcional y no participa en ninguna decisión automática.

#### RN-125 — Tipo de respuesta familiar

**Ítem 125.** Selección exclusiva entre "En sitio" o "Derivada" para determinar la resolución de la intervención del núcleo familiar.

#### RN-126 — Identificación del seguimiento familiar

**Ítem 126.** Registro de identificación del funcionario que verifica el acuerdo colectivo familiar.

#### RN-127 — Acción de cuidado concertada familiar

**Ítem 127.** Campo obligatorio de texto para detallar el plan de cuidado mutuo establecido con el núcleo doméstico, junto con la fecha de concertación.

#### RN-128 — Primer seguimiento familiar

**Ítem 128.** Captura obligatoria de la fecha de evaluación y el estado de cumplimiento: **C**, **CP** o **NC**. Ver **RN-226**.

#### RN-129 — Segundo seguimiento familiar

**Ítem 129.** Registro posterior obligatorio de verificación temporal, exigiendo fecha válida y estado de cumplimiento. Ver **RN-226**.

### 12.3 Cuidado de la persona

#### RN-130, RN-131 y RN-132 — Llaves relacionales del cuidado individual

**Ítems 130, 131 y 132.** Los tres códigos —EBS, vivienda y familia— son campos de **sólo lectura heredados** de los ítems 10, 25 y 26 respectivamente, y no llaves generadas de forma independiente.

**Regla de integridad transversal.** Dentro de una misma ficha:

- Los ítems **111, 120 y 130** deben contener el mismo valor.
- Los ítems **112, 121 y 131** deben contener el mismo valor.
- Los ítems **122 y 132** deben contener el mismo valor.

Cualquier divergencia constituye una inconsistencia que **bloquea la sincronización** de la ficha.

#### RN-133 — Tipo de identificación del integrante intervenido

**Ítem 133.** Campo de selección obligatoria cerrada (AS, CC, CD, CE, MS, NV, PE, PT, RC, TI) que debe **heredar o validar de forma exacta** el tipo registrado en el ítem 62 para ese integrante.

#### RN-134 — Número de identificación del integrante intervenido

**Ítem 134.** Campo alfanumérico obligatorio que debe coincidir con el documento registrado en el ítem 63 para el respectivo integrante.

> Los ítems 133 y 134 deben corresponder **exactamente** a un integrante ya registrado en la sección 5 bajo la familia del ítem 132. El sistema debe ofrecerlos como **selección desde la lista de integrantes capturados**, nunca como digitación libre, para impedir que se registre una intervención sobre una persona inexistente en la ficha.

#### RN-135 — Identificación del ejecutor de la intervención individual

**Ítem 135.** Campo obligatorio de tipo y número de identificación del miembro del EBS que asigna el procedimiento clínico o educativo individual.

#### RN-136a — Acción / Intervención individual (CUPS / NoCUPS)

**Ítem 136 (primera columna).** Campo de codificación obligatorio que cruza las alertas de atenciones pendientes detectadas con procedimientos estándar resueltos o programados.

> **Cómo se captura.** El campo se escribe y lo tecleado se busca contra `cat.cups` en el momento: por prefijo del código («876» ofrece los que empiezan así) y por el nombre. La búsqueda por nombre tolera tildes, palabras en cualquier orden y en medio del nombre («consulta odontologia» encuentra «CONSULTA DE PRIMERA VEZ POR ODONTOLOGÍA GENERAL») y errores de digitación («odontolojia»). Primero se ofrecen los procedimientos del **portafolio de la E.S.E.** (`cat.cups.en_portafolio`, marcados «Portafolio»), después los demás. Los 10.044 procedimientos del catálogo oficial no se descargan al dispositivo; la consulta viaja y vuelve sólo con lo pedido. Bajo el campo se muestra el nombre del procedimiento elegido, como confirmación, y se advierte en el acto si el código no existe. Sin señal la búsqueda se restringe a las acciones de APS ya descargadas, con la misma tolerancia a tildes y orden, y se avisa de que es parcial. Lo que se guarda es siempre el **código**, nunca el nombre; un código que el servidor no reconoce no impide guardar: se advierte y lo digitado queda como texto en el procedimiento realizado.

> **Procedimiento realizado (complemento).** Junto al código se captura un campo de texto libre donde el profesional describe en sus palabras el procedimiento que efectivamente realizó. Es complemento y no reemplazo: el código sigue siendo obligatorio, porque de él dependen la integridad referencial contra `cat.cups` y el cruce alerta ↔ acción que exige **RN-220**. El texto es opcional y no participa en ninguna decisión automática.

#### RN-136b — Tipo de respuesta individual

**Ítem 136 (segunda columna).** Selección obligatoria y excluyente que define si la atención individual se realizó **"En sitio"** por el equipo o fue **"Derivada"** a la red prestadora (IPS Primaria o Especializada).

> **Corrección documental.** El formulario impreso numera con **136** dos columnas distintas de la subsección 6.3. Se trata de un error de diagramación; el sistema conserva la desagregación en RN-136a y RN-136b (ver **Anexo C**).

#### RN-137 — Identificación del seguimiento individual

**Ítem 137.** Registro de identificación del integrante del EBS asignado para verificar el proceso de restablecimiento o cuidado del individuo.

#### RN-138 — Acción de cuidado concertada individual

**Ítem 138.** Campo de texto obligatorio donde se describe de forma concisa el compromiso clínico o de autocuidado adquirido voluntariamente por la persona, junto con la fecha de concertación.

Debe considerar el nivel educativo del ítem 74: en personas con analfabetismo, la acción concertada debe formularse en términos verificables sin lectura.

#### RN-139 — Primer seguimiento individual

**Ítem 139.** Validación obligatoria que exige la fecha real de la primera visita de control y el estado del compromiso: **C**, **CP** o **NC**. Ver **RN-226**.

#### RN-140 — Segundo seguimiento individual

**Ítem 140.** Registro obligatorio de control final que documenta la fecha y el estado definitivo de la intervención individual, programado posteriormente al ítem 139. Ver **RN-226**.

---

## 13. Bloque 11: Reglas de decisión clínica y canalización

> Estas reglas no corresponden a un ítem específico del formulario: derivan de la lectura conjunta de varios ítems y determinan **qué debe hacer el EBS** ante cada hallazgo. Son las que convierten la caracterización en atención en salud.

### RN-200 — Niveles de prioridad y canalización *(marco)*

Todo hallazgo de riesgo detectado por las reglas RN-201 a RN-212 debe clasificarse en uno de tres niveles, que determinan el tiempo máximo de respuesta y la conducta del EBS:

| Nivel | Distintivo | Tiempo máximo | Conducta obligatoria |
|---|---|---|---|
| **INMEDIATA** | 🔴 Rojo | **En el momento de la visita** | Activación de ruta de urgencias, traslado o línea de emergencia. No admite diferimiento. |
| **PRIORITARIA** | 🟠 Naranja | **72 horas** | Derivación con cita asignada y verificación de asistencia en el primer seguimiento. |
| **REGULAR** | 🟡 Amarillo | **30 días** | Canalización a la ruta correspondiente y verificación en el segundo seguimiento. |

El nivel asignado se calcula automáticamente y **no es editable a la baja** por el encuestador. Cuando un individuo acumula varias alertas, prevalece el nivel más alto. Toda alerta debe quedar visible en el resumen de la ficha antes del cierre.

### RN-201 — 🔴 Urgencia vital detectada al inicio

Cuando el **ítem 2** registre "Física (urgencia vital)", "Psicológica (urgencia vital en salud mental)" o "Situación de emergencia o desastre", el sistema debe:

1. Asignar **prioridad INMEDIATA** y mostrar alerta bloqueante antes de continuar.
2. **Suspender la captura del instrumento.** La atención de la urgencia precede a la caracterización; no se pide al EBS terminar una encuesta frente a una persona en riesgo vital.
3. Exigir el registro de la conducta adoptada: activación de línea 123, traslado a urgencias o notificación a organismo de socorro.
4. Permitir reanudar la ficha posteriormente conservando lo capturado, con la novedad **"visita interrumpida por urgencia vital"**.

### RN-202 — 🔴 Riesgo de suicidio

Cuando el **ítem 107** registre "Ha pensado en lastimarse o en no querer seguir viviendo", el sistema debe:

1. Asignar **prioridad INMEDIATA**, sin excepción y sin considerar la edad.
2. Activar el protocolo de conducta ante riesgo suicida: no dejar a la persona sola, contactar la línea de salud mental y notificar al profesional del EBS presente en la visita.
3. Exigir derivación a **valoración por psicología o psiquiatría en el mismo día**, registrada en el Plan de Cuidado de la Persona (ítem 136) con respuesta "Derivada".
4. Exigir **notificación obligatoria a SIVIGILA** por intento o ideación suicida, evento de notificación individual inmediata.
5. Cruzar con el ítem 54 ("Antecedentes de intento o muerte por suicidio en algún integrante"): si coexisten, el nivel de riesgo familiar se eleva y la intervención se extiende al núcleo.

> Esta regla **no admite que la ficha quede sin acción registrada**. La conducta se exige por la vía del plan diferido (RN-222): la ficha se guarda, pero permanece marcada como *plan de cuidado pendiente* —con la alerta INMEDIATA a la vista en el historial— hasta que se registre la conducta en el Plan de Cuidado de la Persona.

### RN-203 — 🔴 Crisis hipertensiva y riesgo cardiovascular

Con base en la clasificación del **ítem 99**:

| Clasificación | Prioridad | Conducta |
|---|---|---|
| Crisis hipertensiva | 🔴 INMEDIATA | Traslado o remisión a urgencias en el momento de la visita |
| Hipertensión nivel 2 | 🟠 PRIORITARIA | Consulta médica en 72 horas |
| Hipertensión nivel 1 | 🟡 REGULAR | Ruta de riesgo cardiovascular |
| Elevada | 🟡 REGULAR | Educación y control en 30 días |
| Normal | — | Sin alerta |
| Normal con hipotensión (sistólica < 90 o diastólica < 60) | 🟡 REGULAR | Preguntar por mareo, desmayo, visión borrosa o caídas; con síntomas, valoración médica (decisión de la E.S.E., 2026-11-09) |

Toda clasificación distinta de "Normal" debe cruzarse con el ítem 100 (enfermedades no transmisibles) y el ítem 103 (adherencia): un hipertenso **ya diagnosticado y sin adherencia eleva su prioridad un nivel**.

### RN-204 — 🔴 Desnutrición aguda y riesgo nutricional

Con base en la clasificación antropométrica del **ítem 96** y los signos físicos del **ítem 97**:

| Hallazgo | Prioridad | Conducta |
|---|---|---|
| Desnutrición Aguda Severa | 🔴 INMEDIATA | Remisión el mismo día; en menores de 5 años, hospitalaria |
| Desnutrición Aguda Moderada | 🟠 PRIORITARIA | Valoración médica y nutricional en 72 horas |
| Riesgo de desnutrición aguda / Riesgo de delgadez | 🟡 REGULAR | Ruta materno-infantil, suplementación |
| Bajo peso para la edad gestacional | 🟠 PRIORITARIA | Ruta materno perinatal |
| Obesidad / Sobrepeso | 🟡 REGULAR | Ruta de riesgo cardiovascular |

**La presencia de cualquier signo físico del ítem 97** en un menor de 5 años eleva la prioridad a **INMEDIATA**, con independencia de la clasificación antropométrica. El **edema** es signo de desnutrición aguda severa y obliga a remisión hospitalaria inmediata.

Toda desnutrición aguda en menores de 5 años exige **notificación a SIVIGILA**.

### RN-205 — 🟠 Gestación y ruta materno perinatal

Cuando el **ítem 85** registre "Sí", o el ítem 77 marque "Gestante", el sistema debe:

1. Activar de forma obligatoria la **Ruta Integral de Atención Materno Perinatal** y habilitar el ítem 88.
2. Asignar **prioridad PRIORITARIA** como mínimo.
3. Exigir el diligenciamiento del ítem 88; toda atención pendiente allí obliga a canalización con cita asignada.
4. **Elevar a INMEDIATA** si concurre alguna de estas condiciones: gestante menor de 15 años, ausencia total de controles prenatales, hipertensión de cualquier nivel (ítem 99), desnutrición (ítem 96) o violencia registrada en el ítem 78.
5. Inhabilitar por incoherencia el registro de gestación en integrantes con sexo "Hombre" (ítem 66), salvo que la autoidentificación de género del ítem 68 sea "Transexual" o "Transgenero", caso en el cual se permite con confirmación explícita.

> **Toda gestante menor de 14 años** activa además la alerta de presunto delito sexual conforme a **RN-206**, por presunción legal de no consentimiento.

### RN-206 — 🔴 Violencias

Cuando el **ítem 77** registre "Víctima de violencia de género e intrafamiliar", "Víctima de violencia interpersonal" o "Víctima del conflicto armado", o el **ítem 54** registre "Vivencia de alguna forma de violencia":

1. Se habilita obligatoriamente el ítem 78 (modalidad).
2. Se asigna **prioridad PRIORITARIA** como mínimo, elevada a **INMEDIATA** cuando la modalidad sea **Sexual**, cuando la víctima sea **menor de 18 años**, o cuando la violencia sea actual y continuada.
3. Se activa la **Ruta de Atención Integral para Víctimas de Violencias de Género** (Resolución 459 de 2012), con atención en las primeras 72 horas.
4. Se exige **notificación a SIVIGILA** por violencia de género e intrafamiliar.
5. En menores de 18 años, se exige además el reporte al **ICBF** por presunta vulneración de derechos.
6. El sistema debe advertir al encuestador que **no debe indagar sobre la violencia en presencia del presunto agresor** y permitir diferir el registro a una entrevista privada.

### RN-207 — 🟠 Sintomatología depresiva y ansiosa

Cuando el **ítem 106** registre uno o más síntomas sostenidos por más de dos semanas:

| Hallazgo | Prioridad | Conducta |
|---|---|---|
| Un síntoma | 🟡 REGULAR | Canalización a valoración por psicología en 30 días |
| Dos o más síntomas | 🟠 PRIORITARIA | Valoración en 72 horas |
| Cualquier síntoma concurrente con ideación (ítem 107) | 🔴 INMEDIATA | Conforme a RN-202 |

Se cruza obligatoriamente con el ítem 105 (riesgos en salud mental de 14 a 28 años) y con el ítem 100 ("Trastorno mental" diagnosticado): un diagnóstico previo sin adherencia (ítem 103) eleva la prioridad un nivel.

### RN-208 — 🟠 Enfermedades transmisibles de notificación obligatoria

Cuando el **ítem 101** o el **ítem 102** registren un evento de interés en salud pública:

| Evento | Prioridad | Notificación SIVIGILA |
|---|---|---|
| Tuberculosis | 🟠 PRIORITARIA | Sí — estudio de contactos del hogar obligatorio |
| Lepra | 🟠 PRIORITARIA | Sí |
| Rabia | 🔴 INMEDIATA | Sí — inmediata |
| Dengue, Chikunguña, Zika | 🟠 PRIORITARIA | Sí |
| Malaria | 🟠 PRIORITARIA | Sí |
| Chagas | 🟠 PRIORITARIA | Sí |
| Leishmaniasis visceral | 🔴 INMEDIATA | Sí |
| Leishmaniasis cutánea | 🟠 PRIORITARIA | Sí |
| Cólera, hepatitis A, parasitosis intestinal | 🟠 PRIORITARIA | Sí |
| EDA / ERA en menores de 5 años | 🟠 PRIORITARIA | Según severidad |
| Geohelmintiasis, teniasis, tracoma, escabiosis, pian, tungiasis | 🟡 REGULAR | Según lineamiento |

**Regla de extensión familiar.** La detección de **tuberculosis** obliga a marcar a todos los integrantes de la vivienda como contactos y a generar acción de tamizaje para cada uno en el Plan de Cuidado de la Persona. Si además existe hacinamiento (RN-033), la prioridad de los contactos se eleva a PRIORITARIA.

La detección de **dengue, Zika o Chikunguña** se cruza con el ítem 37 (criaderos de vectores) y obliga a acción de control vectorial en el Plan de Cuidado de la Vivienda.

### RN-209 — 🟠 Ausencia de afiliación al SGSSS

Cuando el **ítem 75** registre "No afiliado", el sistema debe:

1. Asignar **prioridad PRIORITARIA**, por ser la barrera estructural que impide el acceso a todas las demás atenciones.
2. Inhabilitar el ítem 76 (EAPB) y autoasignarlo como "No aplica".
3. Exigir acción de **gestión de afiliación** en el Plan de Cuidado de la Persona, con verificación en el primer seguimiento.
4. **Elevar a INMEDIATA** cuando el no afiliado presente además cualquier alerta clínica de RN-202 a RN-208, porque la falta de afiliación no puede diferir una atención urgente: en ese caso debe registrarse la atención inicial de urgencias, obligatoria por ley con independencia del aseguramiento.
5. Cruzar con RN-063: si la persona carece de documento (MS o AS), la gestión de afiliación se condiciona a la canalización previa a Registraduría.

### RN-210 — 🟠 Barreras de acceso efectivo

Cuando el **ítem 89** o el **ítem 104** registren un motivo distinto de "Ninguna" / "No aplica", el sistema clasifica la barrera y asigna la gestión responsable:

| Tipo de barrera | Ejemplos (ítems 89 y 104) | Gestión | Prioridad |
|---|---|---|---|
| **Administrativa** | Trámites, "no hay agenda", no sabe solicitar cita, copago, medicamentos no disponibles | Gestión ante EAPB | 🟠 |
| **Geográfica** | Servicio lejano, sin personal en centro cercano | Extramural o telesalud | 🟡 |
| **De información** | Desconoce el derecho, desconoce la gratuidad | Educación en salud | 🟡 |
| **Cultural o de trato** | No se siente cómodo con el personal, falta de adecuación sociocultural | Enfoque diferencial | 🟡 |
| **Del cuidador o dependencia** | Persona enferma que no puede acudir, falta de tiempo del cuidador | Atención domiciliaria | 🟠 |
| **De aseguramiento** | No afiliado | Conforme a RN-209 | 🟠 |

Toda barrera de tipo administrativo o de aseguramiento obliga a registrar la gestión ante la EAPB con número de radicado, cuando exista.

### RN-211 — 🟠 Riesgo del entorno y la vivienda

El sistema consolida los hallazgos del entorno físico y asigna prioridad al **Plan de Cuidado de la Vivienda**:

| Hallazgo | Ítems | Prioridad |
|---|---|---|
| Hacinamiento crítico (> 3 personas/habitación) | 32, 33 | 🟠 |
| Hacinamiento (> 2 personas/habitación) | 32, 33 | 🟡 |
| Agua no apta para consumo humano | 46 | 🟠 |
| Disposición de excretas a campo abierto o fuente hídrica | 47 | 🟠 |
| Aguas residuales a campo abierto o fuente hídrica | 48 | 🟡 |
| Residuos sólidos quemados, enterrados o a campo abierto | 49 | 🟡 |
| Criaderos de vectores | 37 | 🟠 |
| Techo de desechos, palma o paja | 35 | 🟡 |
| Techo con **asbesto** | 35 | 🟠 |
| Riesgos de accidente con menores de 5 años o adultos > 70 años | 36 | 🟠 |
| Caninos o felinos sin vacuna antirrábica vigente | 42, 44, 45 | 🟡 |
| Déficit de elementos para dormir | 31 | 🟡 |

**Regla de concurrencia.** Cuando el hogar acumule **tres o más hallazgos** de esta tabla, la vivienda se clasifica como **entorno de alto riesgo sanitario**, la prioridad global asciende a PRIORITARIA y se programa visita de seguimiento obligatoria dentro de los 30 días.

La presencia de riesgos de accidente (ítem 36) sólo eleva la prioridad cuando la ficha registra **menores de 5 años o adultos mayores de 70** entre los integrantes, dado que el riesgo locativo se materializa principalmente en esos grupos.

### RN-212 — 🟡 Sobrecarga del cuidador y dependencia

Cuando el **ítem 52** registre la existencia de un cuidador principal, el resultado de la escala Zarit del **ítem 53** determina:

| Resultado Zarit | Prioridad | Conducta |
|---|---|---|
| Ausencia de sobrecarga (≤ 46) | — | Educación en autocuidado del cuidador |
| Sobrecarga ligera (47–55) | 🟡 REGULAR | Canalización a apoyo psicosocial |
| Sobrecarga intensa (≥ 56) | 🟠 PRIORITARIA | Valoración por psicología y evaluación de relevo del cuidado |

La sobrecarga intensa se eleva a **INMEDIATA** cuando concurre con sintomatología depresiva del cuidador (ítem 106) o con ideación suicida (ítem 107), conforme a RN-202.

**Regla de protección de la persona cuidada.** La sobrecarga intensa constituye factor de riesgo de negligencia y maltrato. Cuando coexista con el registro de "Persona en situación de abandono" o "Negligencia y abandono" en los ítems 54 o 78, se activa la ruta de violencias de **RN-206**.

---

## 14. Bloque 12: Cierre, integridad y trazabilidad

### RN-220 — Trazabilidad obligatoria entre alerta y acción

**Toda alerta activada por las reglas RN-201 a RN-212 debe generar al menos una acción registrada en el Plan de Cuidado (sección 6)**, en el nivel que le corresponda:

| Origen de la alerta | Plan que recibe la acción | Ítems |
|---|---|---|
| Entorno y vivienda (RN-211) | Cuidado de la Vivienda | 114 – 119 |
| Estructura y dinámica familiar (RN-212, ítem 54) | Cuidado de la Familia | 124 – 129 |
| Individuo (RN-202 a RN-210) | Cuidado de la Persona | 136 – 140 |

El sistema debe mantener un **vínculo explícito y auditable** entre cada alerta y la acción que la resuelve, de modo que sea posible responder, para cualquier ficha, la pregunta: *¿qué se hizo frente a este hallazgo?*

Ninguna alerta puede quedar sin acción. Cuando el EBS considere que un hallazgo no requiere intervención, debe registrarlo de forma expresa como **"No procede"** con justificación escrita — el silencio no es una opción válida de cierre.

> Se recomienda monitorear en los reportes de supervisión la frecuencia de uso de la opción "No procede", para detectar su uso rutinario como mecanismo de evasión.

Las acciones se codifican en **CUPS** cuando corresponden a procedimientos del plan de beneficios, y en **NoCUPS** cuando son acciones educativas, de gestión o de salud ambiental sin código CUPS asignado.

### RN-221 — Semaforización del riesgo familiar

Al finalizar la caracterización, el sistema calcula y muestra una **clasificación de riesgo consolidada por familia**, resultado de la agregación de todas las alertas de sus integrantes y de su vivienda:

| Clasificación | Criterio | Consecuencia operativa |
|---|---|---|
| 🔴 **Riesgo alto** | Al menos una alerta INMEDIATA, o tres o más alertas PRIORITARIAS | Seguimiento en 30 días; asignación a gestor de caso |
| 🟠 **Riesgo medio** | Entre una y dos alertas PRIORITARIAS | Seguimiento en 90 días |
| 🟡 **Riesgo bajo** | Sólo alertas REGULARES | Seguimiento en 180 días |
| 🟢 **Sin riesgo identificado** | Ninguna alerta activa | Nueva caracterización anual |

Esta clasificación es el insumo para la **priorización de la agenda del EBS**: determina el orden de las visitas de seguimiento y la asignación de cupos de atención domiciliaria. Es un campo calculado, de sólo lectura, y se recalcula ante cualquier modificación de la ficha.

### RN-222 — Validación de completitud para el cierre

El sistema **no permite cerrar una ficha** mientras exista alguna de las siguientes condiciones:

1. Consentimiento informado no registrado (RN-001).
2. Campos obligatorios sin diligenciar en el nivel de vivienda o entorno.
3. Hogares declarados en el ítem 28 sin ninguna familia caracterizada: sólo advierten (RN-028; bloquearon una ficha nueva del 2026-11-18 al 2026-11-19).
4. Integrantes capturados con instancias incompletas (RN-051). Los declarados en el ítem 51 sin caracterizar sólo advierten: se agregan en una segunda visita (RN-051; bloquearon una ficha nueva del 2026-11-18 al 2026-11-19).
5. ~~Alertas de prioridad INMEDIATA sin conducta registrada (RN-220).~~ Pasa al plan diferido (ver abajo).
6. Vivienda sin latitud y longitud (RN-022). Desde el 30-10-2026 no se admite un motivo de imposibilidad en su lugar: PISIS exige las coordenadas en toda vivienda, también en zona rural.
7. ~~Ausencia de medio de contacto en la familia sin la novedad correspondiente (RN-070).~~ Ya no impide el cierre: el anexo no exige el teléfono (RN-070).
8. Inconsistencia de llaves relacionales del Plan de Cuidado (RN-130 / RN-131 / RN-132).

El sistema debe presentar un **resumen de validación previo al cierre** que liste los incumplimientos agrupados por bloque, indicando el ítem y la regla incumplida, y permitiendo navegar directamente al campo. No se admite un mensaje genérico de error.

**Plan de cuidado diferido.** El Plan de Cuidado (sección 6) **no es requisito para guardar la ficha**: la ficha se guarda sólo con la caracterización, y el plan puede diligenciarse durante la visita o después, desde *Historial → Evolucionar plan*, sin afectar lo ya registrado (RN-228). **Nada del plan bloquea el guardado** (observaciones de la E.S.E., 19-10-2026). En consecuencia:

1. Las filas del plan en las que no se escribió nada no cuentan como acción ni como seguimiento. Una fila con algún dato se guarda tal como está, aunque esté a medias, y lo que le falta se **advierte** —en vivo y en el resumen previo al guardado— sin impedir guardar (RN-113 a RN-119, RN-123 a RN-129, RN-135 a RN-140); se completa después con «Evolucionar plan». Una acción sin código no cuenta como conducta para RN-220.
2. La ficha lleva consigo la marca **plan de cuidado pendiente**, que se muestra en el historial y en el detalle como distintivo —no como error— mientras no exista ninguna acción registrada en ningún plan, o mientras alguna alerta siga sin conducta (RN-220).
3. Las alertas sin conducta, incluida la de riesgo de suicidio (RN-202), se listan en el cierre bajo *Plan de cuidado* como pendientes y no impiden guardar ni sincronizar.
4. La marca desaparece sola al completar el plan y volver a guardar la ficha.

**Excepción de campo.** Una visita puede cerrarse como **"incompleta por causa externa"** —rechazo del informante, ausencia de los integrantes, condición de inseguridad en el territorio o urgencia vital conforme a RN-201— siempre que se registre el motivo. Estas fichas se sincronizan marcadas como incompletas, **no ingresan al denominador de cobertura** y quedan en cola para nueva visita.

### RN-223 — Sincronización y operación sin conexión

La aplicación debe operar **de forma autónoma sin conexión a internet**, condición indispensable para la caracterización en zona rural dispersa y ladera.

1. Toda la información se almacena localmente **cifrada** hasta su sincronización.
2. La sincronización se ejecuta al recuperar conectividad, con reintentos automáticos y sin intervención del usuario.
3. Ninguna ficha se elimina del dispositivo hasta confirmar su recepción exitosa en el servidor.
4. Ante conflicto entre una ficha local y una del servidor, **prevalece la de fecha de captura más reciente**, conservando la anterior en el histórico. Bajo ninguna circunstancia se sobrescribe información sin dejar traza.
5. Las alertas de prioridad INMEDIATA (RN-201 a RN-204, RN-206) deben notificarse por el canal disponible más rápido **sin esperar la sincronización completa** de la ficha.
6. El dispositivo debe **bloquearse automáticamente por inactividad** y exigir autenticación del responsable para reanudar.

> **Cómo se cumple hoy.** La aplicación se instala en el teléfono y abre sin señal (`sw.js`). Las fichas, los borradores y las fichas sin terminar quedan cifrados en el dispositivo (punto 1): cada persona tiene una llave que se abre con su contraseña y sólo existe en la memoria de la página (`boveda.js`), y en claro sólo queda de quién es cada ficha y si ya subió. Bloquear (punto 6) borra esa llave de la memoria, y abrir la aplicación desde cero siempre pide la contraseña, salvo recién ingresada. Sin señal, la contraseña se verifica contra una derivación que queda en el dispositivo al ingresar con señal, vigente 30 días desde la última confirmación del servidor (7 hasta el 19/11/2026). Olvidar la contraseña no pierde lo que no ha subido: tras el restablecimiento, al entrar con señal, el dispositivo recupera las fichas con una llave de custodia que el servidor sólo entrega al verificar la contraseña (variable `CUSTODIA_SECRETO`); sin ella quedan selladas, sin borrarse, hasta que la persona recuerde la contraseña anterior. **Límite del cifrado:** nadie puede cifrar lo de otra persona sin su contraseña, así que en un equipo compartido lo que otra persona dejó antes de esta versión sigue en claro hasta que esa persona vuelva a entrar. **Sigue abierto** el punto 2: la sincronización es manual, con «Sincronizar ahora». Si el dispositivo se queda sin espacio se sueltan las copias más antiguas de lo ya subido, nunca lo pendiente (punto 3). Un equipo se puede compartir, y el servidor firma con la sesión de quien sube: por eso cada ficha es de quien la capturó (`capturadaPor`; en las anteriores a esa marca, el ítem 13), sólo esa persona la ve y la sube, y el servidor rechaza la que llega con una sesión que no es la suya. Si en el equipo quedan pendientes de otra persona, Inicio dice de quién son —su nombre, o el final de su documento si nunca entró en ese equipo— y el acceso, sólo cuántas hay. Una corrección sin subir es de quien corrige, y el ítem 13 sigue siendo el de la ficha original.

### RN-224 — Protección de datos y confidencialidad

Conforme a la Ley 1581 de 2012, el Decreto 1377 de 2013 y la Ley 1751 de 2015:

1. Sin el consentimiento del ítem 1 **no puede almacenarse ningún dato personal**. La negativa cierra la ficha registrando únicamente la novedad de no aceptación, sin datos identificables.
2. Los datos de salud, orientación sexual, identidad de género, pertenencia étnica y condición de víctima son **datos sensibles** y tienen tratamiento reforzado: se cifran en reposo y en tránsito, y su consulta queda registrada en auditoría.
3. El acceso a la información se limita al EBS responsable de la caracterización y a los perfiles institucionales expresamente autorizados. Ningún miembro del equipo accede a fichas de territorios que no le fueron asignados. Traer la visita anterior a una ficha nueva (RN-233) es una excepción expresa, con sus controles.
4. **Está prohibida la exportación de datos identificables** a archivos locales, hojas de cálculo o mensajería. Los reportes analíticos se generan anonimizados o seudonimizados. La ficha impresa (RN-232) y las fichas en PDF en lote (RN-235) son una excepción expresa, con sus controles.
5. El titular puede ejercer sus derechos de conocer, actualizar, rectificar y suprimir sus datos; el sistema debe registrar y trazar estas solicitudes.
6. La información sobre violencias (ítems 77 y 78) y salud mental (ítems 105 a 109) tiene **restricción adicional de visibilidad**: no se muestra en pantallas compartidas ni en presencia de terceros, conforme a la advertencia de RN-206.

### RN-225 — Auditoría y trazabilidad de la ficha

El sistema debe conservar un **registro de auditoría inalterable** de toda la vida de la ficha, con: identificación del responsable (ítems 12 y 13), fecha y hora de cada evento, valor anterior y nuevo en cada modificación, y coordenadas del dispositivo al momento de la captura.

**Eventos de registro obligatorio:** creación, modificación de cualquier campo, activación de alerta, registro de conducta ante alerta, cierre, sincronización, consulta de datos sensibles y ejercicio de derechos del titular.

> **Ninguna ficha cerrada y sincronizada puede modificarse ni eliminarse.** Las correcciones se realizan mediante una nueva versión que conserva íntegro el histórico, dado que la ficha soporta decisiones clínicas y puede ser requerida como prueba en procesos de auditoría, vigilancia epidemiológica o investigación de eventos adversos.

**Corrección y eliminación.** Una ficha guardada en la base sólo la corrigen la coordinación del EBS, el administrador y el maestro, o el personal asistencial con una autorización vigente (RN-228). **Sólo el usuario maestro elimina una ficha de la base**, con un motivo obligatorio: se borran la ficha y lo que cuelga de ella (familias de la visita, integrantes, planes, alertas y autorizaciones), y la vivienda y la familia como identidades se conservan para que sus códigos y el NUV no se reutilicen. El registro de auditoría no depende de la ficha y conserva el borrado (evento `eliminacion`) con quién, cuándo, el motivo y el resumen de la ficha eliminada.

### RN-226 — Seguimientos del Plan de Cuidado

Los seguimientos de los ítems **118, 119, 128, 129, 139 y 140** se rigen por:

1. La fecha del **primer seguimiento** debe ser posterior a la fecha de diligenciamiento (ítem 16) y **no exceder el plazo del nivel de prioridad** asignado por RN-200: 48 horas para INMEDIATA, 72 horas para PRIORITARIA, 30 días para REGULAR. Una fecha **anterior a la visita bloquea** el guardado aunque el resto del plan sólo advierta (RN-222): la base no la admite, y el aviso debe salir junto al campo y no como un fallo al guardar.
2. La fecha del **segundo seguimiento** debe ser cronológicamente posterior a la del primero. Si las dos están y la segunda es **igual o anterior**, **bloquea** el guardado como el punto 1: la base no la admite (restricción `seg2_posterior`) y la ficha entera no subiría. El aviso dice el plan, la fila y los ítems, porque también se lee al sincronizar; si el segundo seguimiento aún no se ha hecho, se dejan en blanco su fecha y su estado y se registra después con «Evolucionar plan» (RN-228.2).
3. El estado se registra como **C** (Cumple), **CP** (Cumple Parcial) o **NC** (No cumple), en selección única obligatoria por cada acción concertada.
4. Un estado **NC en el primer seguimiento** obliga a registrar el motivo y a programar el segundo seguimiento; **NC en el segundo** obliga a reformular la acción concertada o a escalar el caso al gestor de la EAPB. El motivo se escribe en el campo que aparece junto al estado al elegir «No cumple» (y se oculta y vacía con otro estado); si falta, se advierte sin impedir guardar (RN-222).
5. Un estado **NC sobre una acción derivada de alerta INMEDIATA o PRIORITARIA** eleva la clasificación de riesgo familiar de RN-221 y **reactiva la alerta original**: el incumplimiento de una atención urgente no puede darse por cerrado.
6. El sistema debe generar **notificación automática al EBS** cuando un seguimiento programado esté próximo a vencer o vencido.

### RN-228 — Evolución del plan de cuidado y bloqueo de lo registrado

El plan de cuidado se diligencia en la visita o después (RN-222, plan diferido). Lo que se registra en él **no se modifica: sólo se completa**.

1. **Evolucionar plan.** En el historial, una ficha de la base cuyo plan está **pendiente** ofrece «Evolucionar plan»: al profesional, en las fichas de su equipo; al técnico, en las suyas; a la coordinación del EBS y al maestro, en todas. No requiere autorización. Abre la ficha tal como está en la base con todo lo de la visita —secciones 1 a 5 y el cierre— intocable, y deja trabajar sólo la sección 6. Al guardar, el servidor escribe **únicamente los planes**, sobre las familias e integrantes ya registrados: lo demás que llegue en la petición se ignora, y sólo bloquean las reglas del propio plan. Necesita conexión, porque parte de lo registrado en la base.
2. **Qué se puede completar.** Acciones nuevas; seguimientos nuevos; en un seguimiento registrado, el primero o el segundo seguimiento que aún estén vacíos (por ejemplo, el segundo cuando llega su fecha); y, como el plan se puede guardar a medias (RN-222), cualquier dato que una acción o un seguimiento registrados tengan todavía **vacío**.
3. **Qué queda bloqueado.** Todo dato **escrito** de una acción registrada (ejecutor, código, procedimiento, tipo de respuesta, destino y cita) y la propia fila, que no se quita; en cada seguimiento registrado, su responsable y la acción concertada, y el primero o el segundo seguimiento una vez registrados; y el plan de una familia o una persona que ya tenga algo registrado, que no se quita ni cambia de dueño. La regla vale para **toda** forma de volver a guardar una ficha existente —Evolucionar plan, Corregir o reenviarla al sincronizar—, y la decide el servidor comparando con la base (`api/_plan_bloqueo.js`). Un intento de cambiar lo registrado se rechaza con el campo exacto señalado.
4. **Corregir una ficha guardada.** Una vez guardada en la base, la ficha **no la corrige el personal asistencial** —ni quien la diligenció— sin autorización: sólo la completa con «Evolucionar plan». La corrigen la coordinación del EBS (coordinadora y líderes de zona), el administrador y el maestro. Una ficha que aún no ha subido a la base se corrige libremente en el dispositivo. El reenvío automático de la captura original, cuando el dispositivo no alcanzó a recibir la respuesta del servidor, no es una corrección: lo envía su autor, sin la marca de corrección y con el mismo instante de diligenciamiento guardado, y se acepta.
5. **Autorización de un rol superior.** La **coordinación del EBS o el usuario maestro** le dan permiso a una persona determinada sobre una ficha determinada, con un motivo. El permiso le deja **corregir la ficha, incluido lo registrado en su plan de cuidado**, y **sirve para un guardado**: al usarlo, la ficha vuelve a quedar bloqueada. Sólo puede recibirlo quien ve la ficha en su historial y no puede corregirla por sí mismo. Se puede revocar antes de usarlo. La coordinación y el maestro cambian lo registrado ellos mismos.
6. **Trazabilidad (RN-225).** Cada permiso queda en `aps.permiso_plan` (quién lo dio, a quién, cuándo, por qué, y cuándo se usó o se revocó). Cada guardado hecho con un permiso, y cada cambio del plan, quedan en `aud.evento`, distinguiendo si sólo se completó, si se usó una autorización o si lo hizo el maestro o la coordinación.

---

## 15. Bloque 13: Anexo técnico SI-APS (fuente APS124CCFP)

El Ministerio publica el **anexo técnico de reporte** (versión 7, junio de 2026) que dice cómo debe ir cada dato en el archivo plano que se carga en PISIS: registro tipo 1 (control), tipo 2 (entorno, EBS, vivienda y familia, 125 variables) y tipo 3 (integrante, 119 variables). La copia de trabajo está en `bd/sispro/anexo_APS124CCFP_v7.md`. Este bloque recoge lo que el anexo cambia en la captura y cómo se genera el archivo.

### 15.1 Códigos del anexo en los catálogos

Cada opción de catálogo conserva su valor interno (el que se guarda en la base) y lleva además el **código con que se reporta** (`sispro`). Los catálogos que el anexo remite a tablas de SISPRO —país (Pais), ocupación (SGDCIUO), EAPB (SGDCodigoEAPB)— se generan desde las tablas oficiales (`bd/sispro/`), no se escriben a mano.

Una opción que el anexo ya no admite queda **retirada** (`vigente: false`): el formulario no la ofrece, una ficha nueva que la envíe se rechaza, y las fichas anteriores la conservan para poder leerse. Si una opción retirada no tiene equivalente en el anexo, el reporte la señala como incidencia en vez de inventar un código.

### 15.2 Variables nuevas del anexo

El anexo añade 129 preguntas que el instrumento impreso no tenía. Se declaran una sola vez en `anexo.js` —nivel, registro y variable, catálogo, condición de visibilidad y obligatoriedad— y de esa declaración salen el formulario, las reglas, la estructura de la base y la columna del archivo plano.

| Nivel | Variables |
|---|---|
| Ficha y hogar | Tipo de ubicación (A2.8); observaciones de la situación inminente (A2.24) |
| Vivienda | Teléfono (A2.15); ambientes con luz y ventilación, elementos, alumbrado, acceso, transporte y desplazamiento (A2.34–49); área de trabajo y afectación por la actividad económica (A2.51–52); suministro, tanque y limpieza del agua (A2.54–57); almacenamiento, reducción, aprovechamiento y residuos peligrosos (A2.60–75); limpieza de superficies, energía para cocinar, humo, calidad del aire y estufa (A2.76–83); vectores y animales ponzoñosos (A2.85–91); tenencia de animales (A2.97–102); productos químicos (A2.104–109) |
| Familia | Alias (A2.111), Apgar familiar (A2.113), puntaje de Zarit (A2.115), medidas ante enfermedades respiratorias e higiene compartida (A2.120–122) |
| Integrante | Estatus migratorio (A3.10); lavado de manos (A3.43); urgencias, enfermedades del último mes y qué hizo (A3.47–51); diagnóstico y síntomas sin diagnóstico (A3.56–57); tabaco (A3.64–66); módulo materno y perinatal (A3.70–91); historial laboral (A3.92–102) y exposición a asbesto (A3.103–116) |

Los módulos materno, laboral y de asbesto son **opcionales** en el anexo (su obligatoriedad es "NO"): se ofrecen a quien aplican y la ficha se guarda sin ellos. Las variables 71 (mujer en edad fértil) y 72 (¿se encuentra en embarazo?) no se preguntan: se derivan del sexo, la edad y el ítem 85.

**Reglas generadas (A{registro}.{variable}).** Cada pregunta del anexo produce dos reglas con el código de su variable (por ejemplo, A2.37 para el alumbrado), que se muestra también junto a la pregunta en el formulario:

1. **Obligatoriedad**, sólo cuando la pregunta aplica y la columna «Requerido» del anexo dice **SI**: bloquea el cierre. Las que dicen **NO** son opcionales, entre ellas el «¿cuál?» de cada opción «Otro», los cigarrillos y años de fumador (A3.65–66) y el detalle del asbesto (A3.105, 107, 110, 111 y 115). Siete listas obligatorias que el anexo no cierra con una opción de exclusión (A2.36, A2.48, A2.82, A2.85, A2.87, A2.91 y A3.48) traen una opción **«Ninguno»/«Ninguna»** propia de la aplicación: responde la pregunta, no tiene código en el anexo y en el archivo plano el campo va vacío, sin incidencia. Lo mismo los ítems 55 y 57 del instrumento (variables 117 y 119; RN-055 y RN-057).
2. **Dominio**: la opción pertenece a su catálogo vigente (y una opción excluyente va sola), los enteros están en su rango, las fechas no son posteriores a la visita cuando así se declara, el texto no supera su longitud ni lleva el carácter `|`, y el teléfono tiene 10 dígitos.

Una pregunta que no aplica se guarda **vacía** aunque el dispositivo envíe un valor: el servidor evalúa la condición con los mismos datos y descarta la respuesta. Su "No aplica" (por ejemplo, la limpieza del tanque cuando no hay tanque) sólo se escribe en el archivo plano.

### 15.3 Identificadores de vivienda, familia e integrante

- **Vivienda (A2.123):** departamento + subregión + municipio + territorio + microterritorio + `H` + consecutivo de 4 dígitos. El consecutivo se asigna al hogar la primera vez que se guarda una ficha suya, reinicia en 0001 en cada microterritorio y no cambia después; si el hogar cambia de territorio o microterritorio, recibe uno nuevo en el destino. La asignación es atómica: dos fichas guardadas a la vez en el mismo microterritorio no pueden recibir el mismo número.
- **Familia (A2.124):** identificador de la vivienda + `F` + consecutivo de la familia dentro del hogar.
- **Integrante (A3.118):** identificador de la familia + tipo + número de documento.
- **Territorio (A2.6):** tres caracteres. El anexo reserva `T99` y continúa con `U01`, `U02`… y luego con `V`, así que `T99` a `T110` se reportan como `U01` a `U12`, y la ampliación `T163` a `T224` como `U65` a `V28`.
- **No. Familias de la vivienda (A2.17):** cuenta familias, no hogares. El ítem 28 cuenta hogares y un hogar puede reunir varias familias (RN-028); como cada hogar declarado tiene al menos una familia, se reporta el mayor entre los hogares declarados y las familias caracterizadas.
- **Subregión (A2.4):** tres dígitos. En el Distrito la subregión es la **UZPE de la vivienda** (ítem 4): `UZPE006` se reporta `006` (confirmado por la E.S.E., octubre de 2026). Para la ficha que no traiga UZPE se usa el parámetro `subregion_sispro` de `cat.parametro`; si tampoco hay, el reporte deja vacías las variables 4, 123 y 124 y lo advierte.

### RN-227 — Archivo plano APS124CCFP para PISIS

1. **Quién.** Sólo los roles con el permiso `reporte.generar` (coordinación del EBS, administrador y maestro), porque el archivo reúne los datos de todas las personas del período, sensibles incluidos. La generación se pide por `POST` con sesión y cabecera anti-CSRF, y cada generación queda en `aud.evento` (quién, cuándo, período y volumen) conforme a RN-225.
2. **Qué fichas.** Las visitas del período de fichas **con consentimiento** y **cerradas**, **aunque les falten integrantes u hogares** (2026-11-19): van con quienes estaban en la visita. La visita que completa integrantes (RN-051, CF002…) va en el archivo de **su** mes con la ficha completa —todas sus familias y personas— y con su fecha (variable 30) y su responsable (27 a 29); el archivo del mes de la primera visita lleva sólo a quienes se caracterizaron en ella, así que no cambia aunque se genere después (`api/_visitas.js`). De cada hogar entra sólo la **visita más reciente** del período, porque el identificador de la familia es llave primaria del anexo. Las demás se cuentan en el resumen como excluidas, con su motivo; el resumen lista también las segundas visitas del período y las fichas que todavía esperan integrantes u hogares.
3. **Estructura.** El registro de control (tipo 1) es la primera línea; después van todos los tipo 2 (uno por familia) y luego todos los tipo 3 (uno por integrante). El consecutivo de registro (variable 1) es uno solo en todo el archivo: empieza en 1 con el primer tipo 2 y sigue de 1 en 1 «hasta el final del archivo», de modo que los tipo 3 continúan donde terminan los tipo 2, como en los archivos ya cargados en PISIS. El tipo 3 se une a su familia por la variable 117, igual a la 124 del tipo 2. El campo 5 del control es la suma de los tipo 2 y tipo 3.
4. **Formato.** Un registro por línea, separados por `CRLF`; el último registro no lleva salto de línea, porque el anexo pide que el archivo no traiga ningún carácter de fin de archivo; campos separados por `|`; texto en mayúsculas, sin tildes (la Ñ se reporta como N), sin comillas ni `|`; selección múltiple como códigos separados por coma; fechas `AAAA-MM-DD`; peso y talla con un decimal; IMC con un decimal y sólo desde los 5 años; cintura y tensión arterial desde los 18. Un ítem del instrumento que no aplica por edad lleva el código "No aplica" del anexo. Un campo que no se diligenció va **vacío**: nada entre los dos `|` (por ejemplo, las observaciones de la situación inminente cuando no hay situación, o el ítem 37 sin responder).
4b. **Lo que valida PISIS manda sobre el anexo.** La estructura que muestra PISIS Cliente Neo 2.0.0.16 está en `bd/sispro/estructura_pisis.json` y el diccionario toma de ella longitud, obligatoriedad, formato y rango. Difiere del anexo en: variable 4 = la UZPE completa (`UZPE006`, 7 caracteres; con ella los identificadores miden 26, 31 y 53); PISIS exige la 84 del tipo 2 y la 23 y de la 65 a la 69 del tipo 3, y no exige la 36 ni la 41. Los códigos de las listas de una sola respuesta son los de las tablas de SISPRO (estado nutricional 1 a 7, tipo de vivienda y material del techo con su numeración, «Ninguna» 7 y 9 en las variables 117 y 119). PISIS no acepta vacía ninguna obligatoria aunque no aplique: entonces va su «no aplica» (el código de la lista, «2» en Sí/No, «NO APLICA» en texto, 0 en números), y donde el formato no admite 0 va 1 (variables 57, 103 y 115 del tipo 2 y 50 del tipo 3; supuestos por confirmar con el Ministerio). El texto sólo lleva letras, números, guion, espacio y punto (el «#» va como «NO»). Lo que sí aplicaba y quedó sin responder no se rellena: es incidencia y se corrige en la ficha.
5. **Nombre.** `APS124CCFP` + fecha de corte (`AAAAMMDD`) + tipo y número de la entidad (`NI` + NIT a 12 dígitos) + `.TXT`, a partir del parámetro `entidad_reportante`.
6. **Incidencias.** Antes de descargar se revisa un resumen con las variables obligatorias vacías, las respuestas sin código en el anexo y los textos recortados, agrupados por variable y con los códigos de las fichas a corregir. El resumen no contiene datos personales. Nada se rellena para cuadrar el archivo: lo que falta se corrige en la ficha.
7. **Firma.** El archivo debe firmarse digitalmente con el certificado de la entidad antes de cargarlo en PISIS; la firma no la hace la aplicación.

### RN-229 — Fichas de caracterización en Excel

En Reportes → Descargas → «Fichas en Excel» se descargan las fichas de un período en un libro de Excel, para consultarlas y analizarlas. Desde el 2026-12-03 tiene su propio ítem en el menú lateral, el primero de Descargas, separado de «Archivo plano SI-APS» (RN-227): cada uno abre su pantalla. La de Excel ofrece «Este mes» y «Mes anterior» (por defecto), dice qué hojas trae y con qué nombre se guardará el libro.

1. **Quién y cómo.** Los mismos roles y controles de RN-227: permiso `reporte.generar`, `POST` con sesión y cabecera anti-CSRF, período de hasta un año, y cada descarga en `aud.evento` (quién, período, cuántas fichas y personas).
2. **Qué fichas.** Todas las diligenciadas en el período **con consentimiento**, en cualquier estado y con todas sus visitas: es la caracterización para consultar, no el reporte al Ministerio.
3. **Hojas.** *Resumen* (período, quién lo generó, totales y aviso de datos sensibles), *Fichas* (una fila por ficha: entorno, equipo y vivienda, con un resumen de alertas, riesgo familiar y plan), *Familias*, *Integrantes*, *Acciones* y *Seguimientos* del plan de cuidado, y *Alertas*. El código de la ficha encabeza cada hoja para cruzarlas. *Integrantes* trae además, en la segunda columna, el territorio de la ficha (ítem 7) escrito igual que en *Fichas*, para filtrar a las personas por territorio sin pasar por la otra hoja (22/12/2026).
4. **Columnas.** Una por pregunta, en el orden del formulario, con el número del ítem y su nombre (las del anexo con su código, «A3.10»), agrupadas por sección. La lista sale del propio formulario (`bd/gen_campos_ficha.js` → `campos_ficha.js`), así que una pregunta nueva aparece en el Excel al regenerarla. Las respuestas van escritas (la opción, no su código); la selección múltiple, separada por «; »; los documentos y teléfonos, como texto. No lleva códigos de regla.
5. **Sin dependencias.** El libro lo arma la aplicación (`api/_xlsx.js`), sin librerías de terceros que procesen los datos.

### RN-230 — Caracterizaciones anteriores a la app: «¿Ya fue caracterizada?»

Antes de la app, los EBS caracterizaban con las plantillas de la herramienta anterior. La base unificada de **2025 y del primer semestre de 2026** (10.836 viviendas y 14.624 personas) se carga en el sistema para saber, **antes de la visita**, si una vivienda o una persona ya fue caracterizada y no repetir el trabajo.

1. **Base de consulta aparte.** Se guarda en el esquema `hist` (`bd/20_base_previa.sql`), no como fichas: no entra al historial, al archivo plano (RN-227: ya se reportó con la herramienta anterior y es otro instrumento) ni a los tableros. Sólo se guarda lo que sirve para reconocer la vivienda: territorio, microterritorio, barrio o vereda, dirección, coordenadas, fechas, EBS, quién caracterizó, cuántas familias y personas, y los documentos. Ni nombres, ni fechas de nacimiento, ni datos de salud (RN-224: finalidad y minimización). **Desde el 03/12/2026** se guarda además, para traerlo a una ficha nueva (RN-233), la identificación y los datos socioeconómicos de cada persona (nombres, nacimiento, sexo, rol, ocupación, nivel educativo, régimen, EAPB, etnia, discapacidad, su familia) y las condiciones de la vivienda, traducidos a los catálogos de la ficha (`bd/24_base_previa_datos.sql`, `bd/respuestas_2025.js`); sigue sin datos de salud, y la búsqueda y la copia del teléfono siguen sin nombres. El Excel original sigue siendo la fuente completa.
2. **Carga.** `bd/cargar_base_previa.js`: por defecto sólo ensaya y cuenta; con `--cargar` escribe en una transacción, y volver a cargar el mismo archivo lo reemplaza. Al leer corrige las coordenadas que perdieron el punto decimal, las fechas escritas como texto mes/día/año y las que caen fuera del período (con día y mes cruzados o, si no, con la fecha en que se digitó), el territorio y el microterritorio mal escritos («T82 », «MTO2») y los documentos con puntos. Un documento de menos de 5 caracteres no identifica a nadie y no se toma.
3. **Búsqueda.** En Inicio, «¿Ya fue caracterizada?», de tres maneras: por el **documento** de cualquier persona del hogar (exacto, sin importar el tipo); por la **dirección**, que se normaliza («Cra 14 # 14-14» es «KR 14 # 14 - 14») sin contar los complementos, así que también avisa de los apartamentos del mismo edificio; o **cerca de mí**, con el GPS del teléfono (30 m, ampliable a 100), para veredas y casas sin nomenclatura. Busca en la base anterior y en las fichas de la app (la última visita de cada vivienda; por documento, la última en que estuvo la persona).
4. **Sólo avisa.** Dice cuándo, qué EBS, quién caracterizó, dónde y cuántas personas; quien visita decide, porque puede ser un seguimiento o la casa vecina. No muestra nombres, datos de salud ni coordenadas. Dentro de una ficha nueva, el ítem 63 hace la misma consulta y puede traer la visita anterior, de cualquier EBS (RN-233).
5. **Sin señal.** Se consulta todo sin importar el EBS, con y sin señal (decisión del 19/11/2026). El teléfono guarda una copia de **toda la base** —la anterior y las viviendas de la app, de cualquier EBS y territorio—, también para quien no tiene EBS propio. Va cifrada con la llave de la persona (RN-223.1), en IndexedDB para no quitarle espacio a las fichas, y se renueva cada 12 horas con señal —en segundo plano: con la sesión vencida no saca al acceso a quien está a mitad de una ficha (25/11/2026)— (unos 2,3 MB, cerca de 0,5 MB al descargarla comprimida). Si el servidor no responde en 8 segundos, la búsqueda usa la copia y lo dice en pantalla.
6. **Familia ya caracterizada: segunda visita.** Si al guardar una ficha alguna de sus personas está en la base anterior (o en otra ficha anterior de la app), la familia queda en su segunda visita —CF002, o el que corresponda (RN-015)— con el vínculo a esa caracterización, y el teléfono lo dice al guardar. Los datos de la ficha son los vigentes. Al 2026-11-19 había 52 fichas en esa situación (30 con todas sus personas ya caracterizadas, 22 con parte), marcadas con `bd/marcar_antecedentes.js`. Queda por confirmar con PISIS si la segunda visita debe llevar el mismo código de vivienda y familia (variables 123 y 124) que reportó la herramienta anterior; hoy lleva el de la app.
7. **Trazabilidad y límites.** Cada búsqueda y cada copia descargada quedan en `aud.evento` como `consulta_sensible`, con quién, qué se buscó y desde dónde; hay un tope de 40 búsquedas cada 10 minutos por persona. Permiso `base_previa.consultar`, de todos los roles.

> **Qué tan bien se reconoce.** De las 10.836 viviendas de la base anterior, 6.219 tienen una dirección que se puede normalizar, 9.526 coordenadas en Cali y 14.597 de las personas un documento útil; todas tienen al menos una de las tres cosas. La dirección escrita a mano sin nomenclatura («Vereda la reforma», «casa 34») sólo se encuentra por documento o por cercanía.

### RN-231 — Población capitada: «¿Capita con la Red Ladera?»

Cada mes las EAPB envían la base de su población capitada con la E.S.E. Se carga en el sistema para consultar, con el número de documento, si una persona capita con la Red Ladera (decisión del 24/11/2026).

1. **Dónde.** En Inicio, en el lugar que ocupaba «Población caracterizada», que queda en **Reportes**. Consulta directo en la base de datos, así que necesita internet: no hay copia en el teléfono. Al volver la señal no pide nada por su cuenta (25/11/2026): con la sesión vencida sacaría al acceso a quien está a mitad de una ficha; las bases que falten se piden al ir a consultar.
2. **Qué dice.** Si la persona aparece: la EAPB, el régimen, el mes de la base y la novedad que anote la EAPB (causa de retiro, fin de la vigencia, estado), que se avisa en ámbar. Nunca nombres: la base no los tiene. Se busca por el número, sin importar el tipo de documento.
3. **No aparecer no siempre es «no capita».** Las bases no llegan todas a la vez. Sólo se dice «No capita» si están cargadas las de todas las EAPB obligatorias (Emssanar, SOS, Nueva EPS, Coosalud y Asmet Salud, cada una con sus regímenes); si falta alguna, la respuesta nombra cuáles, porque la persona puede ser de ahí. Bajo la consulta se ve siempre de qué EAPB hay base y de qué mes. **Mallamas y AIC no son obligatorias** (21/12/2026): no tienen población capitada con la Red, así que su base no se espera ni se avisa que falta; si llega, se carga y se busca en ella como en las demás (en diciembre de 2026 hay base de Mallamas contributivo).
4. **Qué se guarda.** En el esquema `cap` (`bd/23_poblacion_capitada.sql`): tipo y número de documento, EAPB, régimen, mes y novedad. Ni nombres, ni nacimientos, ni direcciones o teléfonos, ni grupo poblacional o condición de víctima (RN-224: finalidad y minimización). No se relaciona con las fichas, salvo para contar la población por EAPB de RN-234, que sólo devuelve cifras. Los archivos originales siguen siendo la fuente completa.
5. **Sólo la última.** De cada EAPB y régimen hay una sola base: cargar la del mes siguiente reemplaza la anterior, y una de un mes anterior se rechaza. Va por régimen porque hay meses en que llega sólo uno (Mallamas, noviembre de 2026: sólo contributivo).
6. **Carga.** `bd/cargar_poblacion_capitada.js --carpeta "<BASES_POBLACION_EAPB>" --mes AAAA-MM`: por defecto sólo ensaya y cuenta; con `--cargar` escribe en una transacción. Reconoce los archivos por su nombre (`SOS_2026-11.xlsx`, `MALLAMAS_2026-11_CONTRIBUTIVO.xlsx`). De Emssanar toma todas sus hojas, que son población capitada; de Nueva EPS, sólo los activos; quien tiene otra IPS primaria no entra.
   **Automática** (`bd/capita_automatica.ps1`, tarea programada): toma lo que la persona baja de Outlook web o de los portales autorizados en su carpeta Descargas (que sólo se lee) o, si su cuenta lo permite, los adjuntos del Outlook de escritorio; reconoce cada base por sus columnas, la archiva y la carga. Sólo carga sola la que viene de un remitente autorizado, con el mes sin contradicciones, los regímenes completos y sin caer más del 20 % ni subir más del 35 % frente a la vigente; lo demás queda en `_AUTOMATICO\por_revisar` con su motivo y se avisa. Quien no está en la base nueva deja de aparecer como capitado.
7. **Trazabilidad y límites.** Cada consulta queda en `aud.evento` como `consulta_sensible`, con quién y qué documento; hay un tope de 40 cada 10 minutos por persona. Permiso `capita.consultar`, de todos los roles.

> **Noviembre de 2026.** Al 24/11/2026 habían llegado Emssanar (94.197 personas), SOS (12.861) y Mallamas contributivo (373): 107.430 documentos, ninguno repetido entre EAPB. Faltan Nueva EPS, Coosalud, Asmet Salud, AIC y Mallamas subsidiado.

### RN-232 — Ficha impresa o en PDF

«Imprimir», en el Historial y en el detalle, muestra la ficha completa lista para imprimirla o guardarla como PDF (decisión del 25/11/2026). Es para el personal que usa la aplicación.

1. **Quién.** Exactamente quien hoy recibe la ficha entera (RN-228): la coordinación, el administrador y el maestro, cualquiera; el profesional, las de su equipo y las de los EBS que apoya; el técnico, las que diligenció; y quien tenga una autorización vigente sobre esa ficha. Quien sólo ve el resumen encuentra el botón apagado y por qué. No hay un permiso nuevo: lo decide el servidor con la misma comprobación de «Corregir» y «Evolucionar plan» (`api/ficha_completa.js`), y fuera del alcance responde 404.
2. **Qué trae.** Toda la ficha, en el orden y con los números de ítem del instrumento del Ministerio (los del anexo, con su código «A3.10»): encabezado con logo, código, fecha de la visita, CF, EBS, responsable y estado; al lado del código interno, el código con que la ficha va en el archivo plano (variable 123, la vivienda; y en cada familia el de la variable 124), calculado con la misma función del plano (`identificadoresSispro`, RN-227); quiénes están en la ficha; secciones 1 a 3 (entorno y vivienda); por cada familia, la 4, y por cada persona, la 5; las alertas con su plazo y si tienen conducta; y la 6, el plan de cuidado de la vivienda, las familias y las personas con sus acciones y seguimientos. Trae también la segunda visita (RN-051) y las caracterizaciones anteriores (RN-230).
3. **En palabras.** Las respuestas van escritas, nunca en códigos, con la misma traducción del Excel (`respuestas_ficha.js`, RN-229) y la misma lista de preguntas (`campos_ficha.js`, que sale del formulario). Ninguna respuesta se queda sin imprimir. Lo que no se preguntó por edad, sexo o respuesta previa no llena la hoja: se nombra por su número al pie de la subsección. Una obligatoria sin responder sale como «Sin respuesta», y el encabezado dice cuántas son, qué integrantes y hogares faltan, si la visita se cerró por causa externa y si el plan está pendiente.
4. **El papel.** Tamaño carta, con encabezado y «Página N de M» en cada hoja. Ningún renglón ni fila se parte. **Cada persona empieza en hoja nueva** y sus datos quedan sólo en sus hojas, para poder separarlas. No usa librerías: la imprime el navegador (`window.print`, `impresion.css`). Safari (iPhone y iPad) no admite aún el número de página ni el encabezado en el margen; ahí cada bloque se identifica por su título. En computador, tableta y celular el PDF es el mismo; en pantalla angosta la vista previa se lee a una columna.
5. **De dónde sale.** Con conexión, de la base, aunque el equipo tenga copia: es la que trae los códigos, las visitas y lo corregido en otro lado. **Sin conexión**, la copia del equipo, si la hay, y la hoja lo dice; la que sólo está en la base no se puede. **La que no ha subido**, la del equipo, que es de quien la capturó, y la hoja dice que aún no está en la base. Si el servidor responde que no, **no se imprime la copia local**.
6. **Excepción a RN-224.4 y sus controles.** El PDF es un archivo local con datos identificables y sensibles. Trae también violencias (77 y 78) y salud mental (105 a 109), que RN-224.6 restringe: se dejan en la hoja por decisión del usuario (25/11/2026). Por eso: cada impresión pedida a la base queda en `aud.acceso_sensible` con el grupo `impresion` —distinto de abrirla para corregir— y, si no se puede registrar, no se entrega; va por `POST` con sesión y cabecera anti-CSRF, con el código fuera de la dirección; el nombre que propone el navegador es el código de la ficha, sin datos de personas; cada hoja dice quién la imprimió y cuándo y recuerda la Ley 1581; y al cerrar la vista, o al bloquearse la pantalla, lo pintado se borra. La copia del equipo, impresa sin conexión o antes de subir, no deja registro en la base.

### RN-233 — Traer la visita anterior a la ficha

Al digitar, en una ficha nueva, el número de identificación (ítem 63) de una persona que ya fue caracterizada, la ficha ofrece traer su visita más reciente, para que quien caracteriza sólo actualice lo que cambió (decisión del 02/12/2026).

1. **Cuándo.** En el ítem 63 de cualquier integrante de una ficha nueva —no al corregir, evolucionar el plan ni completar integrantes— y sólo para quien diligencia fichas (`ficha.crear`). Es la misma consulta por documento de «¿Ya fue caracterizada?» (RN-230), con su tope y su auditoría: en `aud.evento` queda con el campo `ficha_documento`. Un documento que ya está en otro integrante de la misma ficha no consulta.
2. **El aviso.** En el bloque de la persona, bajo el ítem 63, en ámbar: cuándo, qué EBS —con «(otro EBS)» si no es el suyo ni uno que apoya—, quién caracterizó y dónde. Si la visita se puede traer, tres salidas: **«Traer sus datos»** llena su bloque y, de la vivienda (secciones 2 y 3), sólo lo que todavía está en blanco, sin tocar la familia ni a los demás integrantes ni lo ya escrito; **«Traer toda la visita»** trae la vivienda, las familias y sus integrantes —si ya hay algo escrito, pregunta antes de reemplazarlo— y conserva lo propio de esta visita (consentimiento, situación inminente, EBS, fecha, personas presentes) y lo escrito de esa persona; **«Seguir en blanco»** no trae nada y no vuelve a preguntar por ese documento. Lo traído se cambia como cualquier respuesta, y el bloque lo recuerda: «Confírmelos con la persona y actualice lo que cambió».
3. **Es una visita nueva.** La ficha conserva su código, su fecha y su firma, y la anterior no cambia. Como sus personas ya estaban caracterizadas, el servidor marca a la familia como caracterizada antes (CF002, RN-015 y RN-230.6). Como toda ficha nueva, recibe su propio código de vivienda y NUV.
4. **Qué queda en blanco**, para preguntarlo o medirlo de nuevo: lo de cada visita (consentimiento, situación inminente, ítems 10 a 16, NUV y códigos, personas presentes del ítem 29, el cierre y el plan de cuidado); las mediciones (92 a 99); violencias y salud mental (77, 78 y 105 a 109, con el tabaco del anexo que detalla el 108, y el ítem 54 de la familia, que también pregunta por violencia, suicidio, consumo y trastorno mental: RN-224.6 no deja verlos delante de terceros); orientación sexual y género (67 a 69); y lo que cambia entre visitas: gestación (85), atenciones de la ruta materna (88), lactancia (91), urgencias y enfermedades del último mes (A3.47 a A3.51) y la salud materna y perinatal (5.4). Lo decide `visita_anterior.js`, el mismo en el servidor y en el teléfono, con una lista blanca de lo que el formulario pregunta: el servidor no envía lo que queda en blanco.
5. **De dónde.** De la visita más reciente de la persona: una ficha de la app o una vivienda de la base 2025 – primer semestre 2026 (decisión del 03/12/2026; antes ésta sólo avisaba); a igual fecha, la de la app. De la base anterior se traen la identificación y los datos socioeconómicos de las personas y la vivienda (RN-230.1), con los mismos dos botones; las respuestas sin equivalente en la ficha quedan en blanco (el techo de fibrocemento, que la ficha separa por asbesto; «Negro(a) Mulato(a) Afrocolombiano», que la ficha separa; «río o manantial»; los «Otro»), y el aviso dice «(base 2025 – 1.er sem. 2026)». Una carga de esa base sin esos datos sólo avisa.
6. **Quién recibe los datos: de cualquier EBS.** Quien diligencia fichas (`ficha.crear`: el personal asistencial, profesional y técnico, la coordinación y el maestro; no el administrador) recibe la visita más reciente de la persona aunque la haya caracterizado otro EBS (decisión del 03/12/2026; el 02/12 se había decidido sólo de su EBS). Es una **excepción expresa a RN-224.3**, con estos controles: se llega a la visita sólo con el documento exacto de una persona que está en ella, nunca listando ni buscando por otros datos; lo sensible y lo de cada visita no viaja (punto 4); sólo va a una ficha nueva; cada entrega queda en la auditoría, la de otro EBS con su propio grupo, y tiene tope (punto 8). Si la más reciente es de una base anterior cargada sin datos de las personas, se ofrece la ficha de la app y se dice que no es la última.
7. **Sin internet.** Avisa con la copia cifrada del teléfono (RN-230.5) y trae sólo si la visita anterior está guardada en ese teléfono (las fichas de quien entró, RN-223); si no, dice que hace falta internet. Una ficha del teléfono aún sin subir, más reciente que la de la base, es la que se ofrece.
8. **Trazabilidad y límites.** Cada entrega desde la base queda en `aud.acceso_sensible` con el grupo `prellenado`, o `prellenado_otro_ebs` si la ficha no es de su EBS ni de uno que apoya (para la coordinación y el maestro, que leen todas, no cuenta como otro), para poder revisar esas entregas aparte, o `prellenado_base_anterior` si viene de la base 2025 – primer semestre 2026, con la vivienda que se trajo en `aud.evento` (entidad `base_previa_datos`); si no se puede registrar, no se entrega. Tiene el mismo tope que las búsquedas: 40 entregas cada 10 minutos por persona, sumando las tres. Va por `POST` (`api/ficha_completa.js`, acción `traer`; el aviso, `api/base_previa.js`, acción `visita_anterior`), con sesión y cabecera anti-CSRF y el documento fuera de la dirección. La consulta del aviso, que nadie pidió, va en segundo plano: con la sesión vencida no saca al acceso a mitad de la ficha. Traer los datos lo pide la persona con un botón: con la sesión vencida se le pide entrar de nuevo, como en cualquier acción, y la ficha queda en el borrador. Lo que se pinta va como texto.

### RN-234 — Población por EAPB en Inicio

En Inicio, en el lugar de «Viviendas por territorio» —que pasó a Productividad, donde es lo primero que se ve—, un reporte de cuánta población caracterizada hay de cada EAPB, qué porcentaje es del total y cuánta de ella capita con la Red Ladera (decisión del 04/12/2026).

1. **Qué cuenta.** Las personas de las fichas con consentimiento, de cada vivienda su última visita (como el tablero de población) y cada persona una sola vez, según su EAPB (ítem 76). Las EAPB se agrupan por entidad, con su nombre corto: un código por régimen es la misma EAPB, y Coosalud reúne sus dos NIT. Quien no está afiliado va al final, como «Sin afiliación».
2. **Tres estados, nunca sólo con color.** **Capita**: su documento está en la base capitada de alguna EAPB (RN-231). **No capita**: su EAPB tiene base cargada y no está en ella, o su EAPB no tiene contrato de capitación con la Red. **Por confirmar**: falta la base de su EAPB o de su régimen; como en RN-231.3, no aparecer cuando falta la base no es «no capita». De Mallamas y AIC, que no son obligatorias (RN-231.3), nadie queda por confirmar: sin base suya cuentan como una EAPB sin contrato, y con base, quien no está en ella no capita. Quien es de una EAPB sin contrato y aparece en la base de otra cuenta como capita, y se dice así: la EAPB de la ficha puede haber cambiado.
3. **Quién y qué ve.** Todos los roles (`capita.consultar`), cada uno con las fichas que puede ver (RN-224.3): las de su EBS y de los que apoya, o todas si su rol las ve todas. Sólo cifras: ningún documento ni nombre sale de la base, y nada queda en el teléfono. Es la única vez que las fichas se cruzan con la población capitada (RN-231.4).
4. **Cómo se ve.** Arriba, el porcentaje que capita, una barra partida en los tres estados, la leyenda con la cifra de cada uno y qué bases faltan. Debajo, una barra por EAPB —su largo es su población, partida en los mismos tres estados— con las personas, su porcentaje y en palabras cuántas capitan; las seis con más personas y «Ver las N EAPB» («Sin afiliación» va en la lista, pero no se cuenta como EAPB). «Tabla» muestra lo mismo en una tabla con el total.
5. **Con internet.** Lo cuenta la base (`api/poblacion_capitada.js`, acción `por_eapb`, por `POST` con sesión y cabecera anti-CSRF), en segundo plano: con la sesión vencida no saca al acceso. Se pide al abrir Inicio y al volver a él, como mucho una vez por minuto. Sin internet lo dice. Si falla, «Reintentar» lo pide la persona, y ese pedido sí lleva al acceso si la sesión venció.

### RN-235 — Fichas en PDF, en lote

En Reportes → Descargas, «Fichas en PDF» genera de una vez los PDF de muchas fichas, para subir a la historia clínica de cada persona el archivo con su caracterización (decisión del 21/12/2026). Es la misma hoja de «Imprimir» (RN-232), con sus números de ítem y las respuestas en palabras, generada en el servidor (`api/_ficha_pdf.js`, sin librerías).

1. **Dos modos.** **Un PDF por integrante**, el que se propone: la vivienda (secciones 1 a 3), su familia (sección 4) y sólo esa persona (sección 5), con las alertas de su vivienda, de su familia y suyas, y su plan de cuidado. No trae datos ni nombres de los demás integrantes. **Un PDF por ficha completa**: la ficha entera, como RN-232.
2. **El nombre del archivo.** Por integrante, `<número de documento>_<AAAAMMDD>.pdf`, con la fecha de la visita en que se caracterizó esa persona: la de la ficha o, si llegó en una visita posterior (RN-051), la de esa visita. Sin número de documento, `SIN-DOCUMENTO_<código de la ficha>_I<n>_<fecha>.pdf`; si la misma persona sale dos veces con la misma fecha, el segundo lleva `_2`. Por ficha, su código. Varios archivos llegan en un ZIP (`Fichas_PDF_por_integrante_<desde>_<hasta>.zip`, o `Fichas_PDF_completas_…`); uno solo, como el PDF mismo.
3. **Los filtros.** El período, de hasta un año: por integrante entra la persona si la visita en que se caracterizó cae en él; por ficha, la ficha si alguna de sus visitas cae en él. Además, el EBS, el territorio, la EAPB, quién caracterizó, y el documento de una persona o el código de una ficha. La EAPB es la que tenía cada persona en esa visita (ítem 76), agrupada por entidad y con su nombre corto, como en RN-234.1, y «Sin afiliación» para quien no está afiliado; por ficha, entran las fichas con alguien de esa EAPB. Antes de descargar, la pantalla dice cuántos PDF salen, de cuántas fichas, cuántas personas no tienen documento y cuántas fichas del período no puede imprimir; cada filtro ofrece lo que hay con los demás puestos. «Quién caracterizó» muestra a los colegas sólo a quien tiene `productividad.ver`; los demás se ven sólo a sí mismos.
4. **Quién y cuáles.** Todos los roles (`fichas.pdf`), cada uno con las fichas que ya imprime una a una (RN-232.1). Lo decide la misma regla para las dos (`roles.accesoAFichaCompleta`), en el servidor. Una cuenta asistencial sin EBS no descarga nada.
5. **Excepción a RN-224.4 y sus controles.** La de RN-232.6, para muchas fichas a la vez: los PDF traen violencias y salud mental. Por eso va por `POST` con sesión y cabecera anti-CSRF (`api/fichas_pdf.js`), con los filtros fuera de la dirección. Antes de enviar el primer byte, cada persona que entra queda en `aud.acceso_sensible` con el grupo `impresion_lote`, y la descarga en `aud.evento` (entidad `fichas_pdf`) con el modo, el período, los filtros y las cuentas, sin documentos ni nombres; si no se puede registrar, no se entrega nada. El resumen previo sólo devuelve cifras y las opciones de los filtros. Cada hoja dice quién la imprimió y cuándo y recuerda la Ley 1581.
6. **Límites.** Hasta 2.000 archivos por descarga (si son más, la pantalla pide acotar los filtros), dos descargas a la vez en el servidor y una por persona. El ZIP se envía mientras se genera: si se cancela o se corta la conexión, el servidor deja de generar. Al bloquearse la pantalla (RN-223.6) la descarga se cancela y no se guarda nada. Una ficha que no se pudo generar no frena las demás: el ZIP trae `NO_GENERADOS.txt` con su código.

---

## 16. Notas sobre aplicación de las reglas

- Todas las reglas deben validarse antes de permitir el cierre o sincronización de una visita (RN-222).
- El sistema debe mantener un registro de auditoría de todas las transacciones y cambios realizados (RN-225).
- Los campos condicionados deben habilitarse o deshabilitarse automáticamente según la lógica especificada, sin intervención del usuario.
- Las opciones excluyentes ("Ninguna", "Ninguno", "No aplica") deben desmarcar automáticamente el resto de opciones de su grupo.
- Los valores calculados (edad, IMC, personas por habitación, hacinamiento, semaforización) deben actualizarse automáticamente cuando cambien los valores base, y no son editables manualmente.
- Las reglas de decisión (RN-200 a RN-212) se evalúan de forma continua durante la captura, no sólo al cierre, para que el EBS pueda actuar durante la visita.
- Los catálogos parametrizados (territorios, EAPB, UZPE, ocupaciones CIUO, CUPS) deben administrarse por configuración y ser actualizables sin nueva versión de la aplicación.

---

## Anexo A — Catálogo de territorios y microterritorios

Catálogo parametrizado que soporta las reglas **RN-007** (Territorio, ítem 7) y **RN-008** (Microterritorio, ítem 8). La selección del microterritorio se filtra en cascada a partir del territorio elegido. El campo `comuna` se hereda como dato derivado de sólo lectura.

**Nombre de los territorios.** El anexo los identifica sólo por código. El listado de la E.S.E. nombra cada uno por la comuna o el corregimiento que cubre, y el ítem 7 los muestra así: «T48 · Comuna 3», «T55 · Montebello 1 (rural)»; los urbanos de la ampliación, nombrados por el barrio, llevan su comuna: «T168 · Valle del Lili 1 (comuna 17)». La lista va agrupada: primero las comunas (1, 3, 17, 18, 19, 20; la 1.1, la 18.1 y la 20.1 con la suya) y luego los corregimientos en orden alfabético, cada grupo en orden de código, para que la continuidad y la ampliación de una misma comuna queden juntas. Se guardan en `cat.territorio.nombre`. Los corregimientos llevan su nombre completo y número arábigo en la continuidad y en la ampliación (La Buitrera 1 a 7, El Saladito 1 a 5), aunque la hoja de ampliación los numere en romano.

**Continuidad (T48 a T84).**

| Código | Territorio | Código | Territorio | Código | Territorio |
|---|---|---|---|---|---|
| T48 | Comuna 3 | T61 | La Paz 2 | T74 | Los Andes 1 |
| T49 | Comuna 1 | T62 | La Castilla 1 | T75 | Los Andes 2 |
| T50 | Comuna 1.1 | T63 | La Castilla 2 | T76 | La Buitrera 1 |
| T51 | Comuna 18 | T64 | La Elvira 1 | T77 | La Buitrera 2 |
| T52 | Comuna 18.1 | T65 | La Elvira 2 | T78 | El Hormiguero 1 |
| T53 | Comuna 20 | T66 | El Saladito 1 | T79 | El Hormiguero 2 |
| T54 | Comuna 20.1 | T67 | El Saladito 2 | T80 | El Hormiguero 3 |
| T55 | Montebello 1 | T68 | Felidia 1 | T81 | Villa Carmelo 1 |
| T56 | Montebello 2 | T69 | Felidia 2 | T82 | Villa Carmelo 2 |
| T57 | Montebello 3 | T70 | La Leonera 1 | T83 | Pance 1 |
| T58 | Golondrinas 1 | T71 | La Leonera 2 | T84 | Pance 2 |
| T59 | Golondrinas 2 | T72 | Pichindé 1 | | |
| T60 | La Paz 1 | T73 | Pichindé 2 | | |

**Ampliación (T163 a T224).** Hoja «Ty MT AMPLIACION» del listado de la E.S.E. (Resoluciones 1397, 1976 y 2225 de 2024): 62 territorios —30 urbanos y 32 rurales— con tres microterritorios cada uno. Al cargarla se corrigieron los códigos escritos con la letra O (`MTO2` → `MT02`), una fila de Caney codificada con el territorio de Pichindé (`T187` → `T167`) y la ortografía de los nombres (tildes, «San Pacual», «Felodia», «Saladiito»). Pichindé 3 (`T174`) viene sin número en la hoja. La hoja repite «El Saladito sector 11» en `T176 MT03` y `T209 MT01`; se conserva como viene hasta que la E.S.E. lo corrija, porque el código del microterritorio es lo que se reporta.

| Código | Territorio | Zona | MT01 | MT02 | MT03 |
|---|---|---|---|---|---|
| T163 | Terrón Colorado 2 | Comuna 1 | Terrón Colorado sector 5 | Terrón Colorado sector 6 | Terrón Colorado sector 7 |
| T164 | Terrón Colorado 3 | Comuna 1 | Terrón Colorado sector 8 | Terrón Colorado sector 9 | Terrón Colorado sector 10 |
| T165 | Vista Hermosa 1 | Comuna 1 | Vista Hermosa sector 1 | Vista Hermosa sector 2 | Vista Hermosa sector 3 |
| T166 | Libertadores y La Chanca | Comuna 3 | Libertadores sector 1 | Libertadores sector 2 | Navarro La Chanca |
| T167 | Caney | Comuna 17 | Caney sector 1 | Caney sector 2 | Caney sector 3 |
| T168 | Valle del Lili 1 | Comuna 17 | Valle del Lili sector 1 | Valle del Lili sector 2 | Valle del Lili sector 3 |
| T169 | El Jordán | Comuna 18 | El Jordán sector 1 | El Jordán sector 2 | El Jordán sector 3 |
| T170 | Belén | Comuna 20 | Belén sector 1 | Belén sector 2 | Belén sector 3 |
| T171 | Lleras Camargo 1 | Comuna 20 | Lleras Camargo sector 1 | Lleras Camargo sector 2 | Lleras Camargo sector 3 |
| T172 | Brisas de Mayo 1 | Comuna 20 | Brisas de Mayo sector 1 | Brisas de Mayo sector 2 | Brisas de Mayo sector 3 |
| T173 | La Buitrera 3 | Rural | La Buitrera sector 9 | La Buitrera sector 10 | La Buitrera sector 11 |
| T174 | Pichindé 3 | Rural | Pichindé sector 9 | Pichindé sector 10 | Pichindé sector 11 |
| T175 | El Hormiguero 4 | Rural | El Hormiguero sector 13 | El Hormiguero sector 14 | El Hormiguero sector 15 |
| T176 | El Saladito 3 | Rural | El Saladito sector 9 | El Saladito sector 10 | El Saladito sector 11 |
| T177 | Felidia 3 | Rural | Felidia sector 9 | Felidia sector 10 | Felidia sector 11 |
| T178 | Golondrinas 3 | Rural | Golondrinas sector 9 | Golondrinas sector 10 | Golondrinas sector 11 |
| T179 | La Buitrera 4 | Rural | La Buitrera sector 12 | La Buitrera sector 13 | La Buitrera sector 14 |
| T180 | La Castilla 3 | Rural | La Castilla sector 9 | La Castilla sector 10 | La Castilla sector 11 |
| T181 | La Elvira 3 | Rural | La Elvira sector 9 | La Elvira sector 10 | La Elvira sector 11 |
| T182 | La Leonera 3 | Rural | La Leonera sector 9 | La Leonera sector 10 | La Leonera sector 11 |
| T183 | La Paz 3 | Rural | La Paz sector 9 | La Paz sector 10 | La Paz sector 11 |
| T184 | Los Andes 3 | Rural | Los Andes sector 9 | Los Andes sector 10 | Los Andes sector 11 |
| T185 | Montebello 4 | Rural | Montebello sector 13 | Montebello sector 14 | Montebello sector 15 |
| T186 | Pance 3 | Rural | Pance sector 9 | Pance sector 10 | Pance sector 11 |
| T187 | Pichindé 4 | Rural | Pichindé sector 12 | Pichindé sector 13 | Pichindé sector 14 |
| T188 | Villa Carmelo 3 | Rural | Villa Carmelo sector 9 | Villa Carmelo sector 10 | Villa Carmelo sector 11 |
| T189 | Patio Bonito | Comuna 1 | Patio Bonito sector 1 | Patio Bonito sector 2 | Patio Bonito sector 3 |
| T190 | Aguacatal 1 | Comuna 1 | Aguacatal sector 1 | Aguacatal sector 2 | Aguacatal sector 3 |
| T191 | Aguacatal 2 | Comuna 1 | Aguacatal sector 4 | Aguacatal sector 5 | Aguacatal sector 6 |
| T192 | Vista Hermosa 2 | Comuna 1 | Vista Hermosa sector 4 | Vista Hermosa sector 5 | Vista Hermosa sector 6 |
| T193 | Terrón Colorado 4 | Comuna 1 | Terrón Colorado sector 11 | Terrón Colorado sector 12 | Terrón Colorado sector 13 |
| T194 | San Pascual y San Antonio | Comuna 3 | San Pascual sector 1 | San Pascual sector 2 | San Antonio sector 1 |
| T195 | Ciudadela Comfandi | Comuna 17 | Ciudadela Comfandi sector 1 | Ciudadela Comfandi sector 2 | Ciudadela Comfandi sector 3 |
| T196 | Valle del Lili 2 | Comuna 17 | Valle del Lili sector 4 | Valle del Lili sector 5 | Valle del Lili sector 6 |
| T197 | Alto Jordán 1 | Comuna 18 | Alto Jordán sector 1 | Alto Jordán sector 2 | Alto Jordán sector 3 |
| T198 | Alto Jordán 2 | Comuna 18 | Alto Jordán sector 4 | Alto Jordán sector 5 | Alto Jordán sector 6 |
| T199 | Bellavista | Comuna 19 | Bellavista sector 1 | Bellavista sector 2 | Bellavista sector 3 |
| T200 | Brisas de Mayo 2 | Comuna 20 | Brisas de Mayo sector 4 | Brisas de Mayo sector 5 | Brisas de Mayo sector 6 |
| T201 | Belisario Caicedo y Cañaveralejo | Comuna 20 | Belisario Caicedo sector 1 | Belisario Caicedo sector 2 | Cañaveralejo sector 1 |
| T202 | Cañaveralejo y La Sultana | Comuna 20 | Cañaveralejo sector 2 | La Sultana sector 1 | La Sultana sector 2 |
| T203 | Lleras Camargo 2 | Comuna 20 | Lleras Camargo sector 4 | Lleras Camargo sector 5 | Lleras Camargo sector 6 |
| T204 | Alto Jordán 3 | Comuna 18 | Alto Jordán sector 7 | Alto Jordán sector 8 | Alto Jordán sector 9 |
| T205 | Mario Correa | Comuna 18 | Mario Correa sector 1 | Mario Correa sector 2 | Mario Correa sector 3 |
| T206 | Polvorines | Comuna 18 | Polvorines sector 1 | Polvorines sector 2 | Polvorines sector 3 |
| T207 | Nápoles y Meléndez | Comuna 18 | Nápoles sector 1 | Nápoles sector 2 | Meléndez sector 1 |
| T208 | Los Chorros y Lourdes | Comuna 18 | Los Chorros sector 1 | Los Chorros sector 2 | Lourdes sector 1 |
| T209 | El Saladito 4 | Rural | El Saladito sector 11 | El Saladito sector 12 | El Saladito sector 13 |
| T210 | El Saladito 5 | Rural | El Saladito sector 14 | El Saladito sector 15 | El Saladito sector 16 |
| T211 | Felidia 4 | Rural | Felidia sector 12 | Felidia sector 13 | Felidia sector 14 |
| T212 | Felidia 5 | Rural | Felidia sector 15 | Felidia sector 16 | Felidia sector 17 |
| T213 | Golondrinas 4 | Rural | Golondrinas sector 12 | Golondrinas sector 13 | Golondrinas sector 14 |
| T214 | La Buitrera 5 | Rural | La Buitrera sector 15 | La Buitrera sector 16 | La Buitrera sector 17 |
| T215 | La Buitrera 6 | Rural | La Buitrera sector 18 | La Buitrera sector 19 | La Buitrera sector 20 |
| T216 | La Buitrera 7 | Rural | La Buitrera sector 21 | La Buitrera sector 22 | La Buitrera sector 23 |
| T217 | La Castilla 4 | Rural | La Castilla sector 12 | La Castilla sector 13 | La Castilla sector 14 |
| T218 | La Elvira 4 | Rural | La Elvira sector 12 | La Elvira sector 13 | La Elvira sector 14 |
| T219 | La Leonera 4 | Rural | La Leonera sector 12 | La Leonera sector 13 | La Leonera sector 14 |
| T220 | La Paz 4 | Rural | La Paz sector 12 | La Paz sector 13 | La Paz sector 14 |
| T221 | Los Andes 4 | Rural | Los Andes sector 12 | Los Andes sector 13 | Los Andes sector 14 |
| T222 | Pance 4 | Rural | Pance sector 12 | Pance sector 13 | Pance sector 14 |
| T223 | Pichindé 5 | Rural | Pichindé sector 15 | Pichindé sector 16 | Pichindé sector 17 |
| T224 | Villa Carmelo 4 | Rural | Villa Carmelo sector 12 | Villa Carmelo sector 13 | Villa Carmelo sector 14 |

```json
{
  "T48": [
    { "codigo": "MT01", "nombre": "San Cayetano", "comuna": "3" },
    { "codigo": "MT02", "nombre": "Libertadores", "comuna": "3" },
    { "codigo": "MT03", "nombre": "Nacional", "comuna": "3" },
    { "codigo": "MT04", "nombre": "La Chanca", "comuna": "3" }
  ],
  "T49": [
    { "codigo": "MT01", "nombre": "Terrón Cabecera", "comuna": "1" },
    { "codigo": "MT02", "nombre": "Malvinas", "comuna": "1" },
    { "codigo": "MT03", "nombre": "Portada", "comuna": "1" },
    { "codigo": "MT04", "nombre": "Palermo", "comuna": "1" }
  ],
  "T50": [
    { "codigo": "MT01", "nombre": "Legua", "comuna": "1.1" },
    { "codigo": "MT02", "nombre": "Vista Hermosa", "comuna": "1.1" },
    { "codigo": "MT03", "nombre": "Patio Bonito", "comuna": "1.1" },
    { "codigo": "MT04", "nombre": "Aguacatal", "comuna": "1.1" }
  ],
  "T51": [
    { "codigo": "MT01", "nombre": "Los Comedores", "comuna": "18" },
    { "codigo": "MT02", "nombre": "Cuatro Esquinas", "comuna": "18" },
    { "codigo": "MT03", "nombre": "La Esperanza", "comuna": "18" },
    { "codigo": "MT04", "nombre": "Cesoles", "comuna": "18" }
  ],
  "T52": [
    { "codigo": "MT01", "nombre": "Oasis", "comuna": "18.1" },
    { "codigo": "MT02", "nombre": "Las Minas", "comuna": "18.1" },
    { "codigo": "MT03", "nombre": "La Cañada", "comuna": "18.1" },
    { "codigo": "MT04", "nombre": "La Piedra Brisas de la Chorrera", "comuna": "18.1" }
  ],
  "T53": [
    { "codigo": "MT01", "nombre": "Belèn", "comuna": "20" },
    { "codigo": "MT02", "nombre": "Corea", "comuna": "20" },
    { "codigo": "MT03", "nombre": "Siloé", "comuna": "20" },
    { "codigo": "MT04", "nombre": "Quebrada Isabel Pérez", "comuna": "20" }
  ],
  "T54": [
    { "codigo": "MT01", "nombre": "Cortijo", "comuna": "20.1" },
    { "codigo": "MT02", "nombre": "Lleras Camargo", "comuna": "20.1" },
    { "codigo": "MT03", "nombre": "Brisas de Mayo", "comuna": "20.1" },
    { "codigo": "MT04", "nombre": "Pueblo Joven", "comuna": "20.1" }
  ],
  "T55": [
    { "codigo": "MT01", "nombre": "Brisas de Montebello", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Montecitos", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Arrayanes", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "La Piscina", "comuna": "Rural" }
  ],
  "T56": [
    { "codigo": "MT01", "nombre": "Colinas", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Centro Puesto de Salud", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Hora Cero", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Las Guacas 107", "comuna": "Rural" }
  ],
  "T57": [
    { "codigo": "MT01", "nombre": "Campo Alegre Cabecera", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Campo Alegre Berlyn", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Centro sector 4 y 5", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Estadero Mi Rey", "comuna": "Rural" }
  ],
  "T58": [
    { "codigo": "MT01", "nombre": "Cabecera", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Normandía los Mangos", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Normandía las Minas", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "El Filo", "comuna": "Rural" }
  ],
  "T59": [
    { "codigo": "MT01", "nombre": "La María", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "La Fragua", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Entre Ríos", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "San Isidro", "comuna": "Rural" }
  ],
  "T60": [
    { "codigo": "MT01", "nombre": "Cabecera Alta", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Vergel", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Lomitas", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Villa del Rosario", "comuna": "Rural" }
  ],
  "T61": [
    { "codigo": "MT01", "nombre": "Cabecera Baja", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Vista Hermosa", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "La Virgen", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Tres Cruces", "comuna": "Rural" }
  ],
  "T62": [
    { "codigo": "MT01", "nombre": "Las Palmas", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Las Brisas", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Las Victorias", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Las Granjas", "comuna": "Rural" }
  ],
  "T63": [
    { "codigo": "MT01", "nombre": "Montañitas parte Alta", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "El Filo", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Los Limones", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Montañitas parte Baja", "comuna": "Rural" }
  ],
  "T64": [
    { "codigo": "MT01", "nombre": "Laureles", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Alto Aguacatal Cabecera", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "El Silencio", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Alto Aguacatal", "comuna": "Rural" }
  ],
  "T65": [
    { "codigo": "MT01", "nombre": "Kilómetro 18", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "San Miguel Alto", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "San Miguel Bajo", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Las Peñas", "comuna": "Rural" }
  ],
  "T66": [
    { "codigo": "MT01", "nombre": "Cerezo", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Palomar", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "San Miguel", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Las Nieves Altas", "comuna": "Rural" }
  ],
  "T67": [
    { "codigo": "MT01", "nombre": "San Pablo", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "San Antonio", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Las Nieves Bajas", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Cabecera", "comuna": "Rural" }
  ],
  "T68": [
    { "codigo": "MT01", "nombre": "La Esperanza", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "La Ascensión", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "El Diamante", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "La Soledad", "comuna": "Rural" }
  ],
  "T69": [
    { "codigo": "MT01", "nombre": "Cabecera", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Las Nieves", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Santa Elena Baja", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Santa Elena Alta", "comuna": "Rural" }
  ],
  "T70": [
    { "codigo": "MT01", "nombre": "Paujil parte Baja", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Paujil parte Alta", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Cabecera", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "El Bosque", "comuna": "Rural" }
  ],
  "T71": [
    { "codigo": "MT01", "nombre": "El Porvenir", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "La Vega", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Fincas los Sierra", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "El Pato", "comuna": "Rural" }
  ],
  "T72": [
    { "codigo": "MT01", "nombre": "Loma de la Cajita", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "El Castillo", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "La Esmeralda", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Cabecera", "comuna": "Rural" }
  ],
  "T73": [
    { "codigo": "MT01", "nombre": "Peñas", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Plan de Vivienda", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Casa Blanca", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Cabecera Baja Andes", "comuna": "Rural" }
  ],
  "T74": [
    { "codigo": "MT01", "nombre": "Cabecera Alta", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Yanaconas", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "La Emisora", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Atenas", "comuna": "Rural" }
  ],
  "T75": [
    { "codigo": "MT01", "nombre": "Los Cristales", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Pueblo Nuevo", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Quebrada Honda", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "La Reforma", "comuna": "Rural" }
  ],
  "T76": [
    { "codigo": "MT01", "nombre": "Cabecera", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "El Otoño", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Sirena - Sector Arrayanes", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Sirena Santa Barbara", "comuna": "Rural" }
  ],
  "T77": [
    { "codigo": "MT01", "nombre": "El Crucero Sector Alto", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "El Crucero Sector Bajo", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "El Rosario parte Alta", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "El Rosario parte Baja", "comuna": "Rural" }
  ],
  "T78": [
    { "codigo": "MT01", "nombre": "Cabecera parte Baja", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Cabecera Sector Oasis", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Cabecera sector Areneros", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Cabecera", "comuna": "Rural" }
  ],
  "T79": [
    { "codigo": "MT01", "nombre": "Cascajal Sector Guayacal", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Cascajal Sector Flamenco", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Cauca Viejo", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Cascajal Cabecera", "comuna": "Rural" }
  ],
  "T80": [
    { "codigo": "MT01", "nombre": "La Pailita 1", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Morgan", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "La Pailita 2", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Morgan parte Alta", "comuna": "Rural" }
  ],
  "T81": [
    { "codigo": "MT01", "nombre": "Cabecera", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "El Carmen", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Sector Edén Alto", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Sector Edén Bajo", "comuna": "Rural" }
  ],
  "T82": [
    { "codigo": "MT01", "nombre": "Fonda", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "Fonda Sector la Rochela", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Fonda Sector Bocatoma", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Dosquebradas", "comuna": "Rural" }
  ],
  "T83": [
    { "codigo": "MT01", "nombre": "La Cabecera", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "San Francisco", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "Alto San Pablo", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Pico de Águila", "comuna": "Rural" }
  ],
  "T84": [
    { "codigo": "MT01", "nombre": "San Pablo", "comuna": "Rural" },
    { "codigo": "MT02", "nombre": "La Vorágine", "comuna": "Rural" },
    { "codigo": "MT03", "nombre": "El Porvenir", "comuna": "Rural" },
    { "codigo": "MT04", "nombre": "Peón", "comuna": "Rural" }
  ]
}
```

---

## Anexo B — Matriz de trazabilidad ítem → regla

| Ítems | Sección del formulario | Reglas |
|---|---|---|
| 1 | Tratamiento y uso de datos | RN-001, RN-224 |
| 2 | Situaciones inminentes | RN-002, RN-201 |
| 3 – 9 | Datos generales del entorno | RN-003 a RN-009 |
| 10 – 16 | Equipo de salud y ficha | RN-010 a RN-016 |
| 17 – 20 | Datos de abordaje | RN-017 a RN-020 |
| 21 – 33 | Datos generales de la vivienda | RN-021 a RN-033 |
| 34 – 38 | Condiciones del entorno y la vivienda | RN-034 a RN-038, RN-211 |
| 39 – 45 | Oficios, zoonosis y peridomicilio | RN-039 a RN-045, RN-211 |
| 46 – 49 | Agua y saneamiento básico | RN-046 a RN-049, RN-211 |
| 50 – 54 | Estructura y contexto familiar | RN-050 a RN-054, RN-212 |
| 55 – 57 | Prácticas protectoras familiares | RN-055 a RN-057 |
| 58 – 72 | Identificación de integrantes | RN-058 a RN-072 |
| 73 – 80 | Características socioeconómicas | RN-073 a RN-080, RN-206, RN-209 |
| 81 – 90 | Situación de salud y acceso | RN-081 a RN-090, RN-205, RN-210 |
| 91 – 99 | Antropometría y signos vitales | RN-091 a RN-099, RN-203, RN-204 |
| 100 – 104 | Morbilidad y adherencia | RN-100 a RN-104, RN-208, RN-210 |
| 105 – 110 | Salud mental y consumo de SPA | RN-105 a RN-110, RN-202, RN-207 |
| 111 – 119 | Plan de cuidado — Vivienda | RN-111 a RN-119, RN-220, RN-226 |
| 120 – 129 | Plan de cuidado — Familia | RN-120 a RN-129, RN-220, RN-226, RN-228 |
| 130 – 140 | Plan de cuidado — Persona | RN-130 a RN-140, RN-220, RN-226, RN-228 |
| — | Cardinalidad y estructura | RN-000, RN-051 |
| — | Decisión clínica y canalización | RN-200 a RN-212 |
| — | Cierre, integridad y seguridad | RN-220 a RN-226, RN-228 |

---

## Anexo C — Observaciones al instrumento reportables al MSPS

Durante la elaboración de estas reglas se identificaron tres inconsistencias en el formulario impreso *SI-APS – Poblacional instrumento identificación v2 – 2025*. Se recomienda su reporte al Ministerio de Salud y Protección Social para corrección en la próxima versión:

| # | Ítem | Observación | Tratamiento en el sistema |
|---|---|---|---|
| 1 | **78** | La opción *"Negligencia y abandono"* aparece **duplicada** en la lista de modalidades de violencia. | Se registra una sola vez (RN-078). |
| 2 | **136** | El número **136** se asigna a **dos columnas distintas** de la subsección 6.3: "Acción / Intervención (CUPS / NoCUPS)" y "Respuesta". | Se desagrega en RN-136a y RN-136b. |
| 3 | **109** | El instrumento de tamizaje se nombra *"Carlos CRAFFT"*; la denominación técnica correcta es **CRAFFT**. | Se usa la denominación correcta (RN-109). |

---

## Control de versiones

| Versión | Fecha | Cambios |
|---|---|---|
| 1.0 | — | Documento inicial con 105 reglas de captura (RN-001 a RN-140, con vacíos). |
| **2.0** | **12/08/2026** | Cobertura completa de los 140 ítems del instrumento. Se agregan 32 reglas de captura faltantes; se corrigen 12 reglas existentes; se incorporan las familias nuevas **RN-200 a RN-212** (decisión clínica y canalización) y **RN-220 a RN-226** (cierre, integridad, seguridad y seguimiento); se agrega **RN-000** (modelo de cardinalidad). El catálogo de territorios se traslada al **Anexo A**. Se incorporan los anexos B y C. |
| **2.1** | **23/09/2026** | Aplicación del **anexo técnico SI-APS APS124CCFP v7**: códigos del anexo en todos los catálogos y opciones retiradas; ítems 2 y 46 a 49 pasan a selección múltiple; ítem 102 a respuesta única; ítem 105 para todas las edades; Zarit por puntaje; país, ocupación y EAPB desde las tablas de SISPRO; estatus migratorio; NV y Técnica Laboral retirados. Nuevo **Bloque 13** con las 129 variables del anexo, sus reglas A{registro}.{variable}, los identificadores de vivienda, familia e integrante, y **RN-227** (archivo plano para PISIS). |
| **2.3** | **15/10/2026** | **RN-016**: fecha y hora exactas de diligenciamiento de cada ficha, visibles en el historial y el detalle, sin cambiar el ítem 16 ni el archivo plano. |
| **2.4** | **15/10/2026** | Roles de **coordinación del EBS** (coordinadora y líderes de zona). **RN-228**: una ficha guardada sólo la corrige el personal asistencial con autorización de la coordinación o del maestro; «Evolucionar plan» no la requiere. **RN-225**: sólo el usuario maestro elimina una ficha de la base, con motivo y en la auditoría. |
| **2.2** | **14/10/2026** | **RN-028**: un hogar puede reunir varias familias; cada familia indica a qué hogar de la vivienda pertenece. **RN-228**: «Evolucionar plan» desde el historial y bloqueo de lo registrado en el plan de cuidado, que sólo se completa; cambiarlo exige autorización del usuario maestro. |
| **2.5** | **20/10/2026** | Observaciones de la E.S.E. del 19/10/2026. **RN-222**: nada del plan de cuidado bloquea el guardado; lo que le falta a una fila se advierte y se completa con «Evolucionar plan». **RN-228**: en una fila registrada a medias sólo queda bloqueado lo escrito. **RN-115/125/136**: «Derivada» pide institución de destino y fecha de cita. **RN-226**: campo de motivo del «No cumple». **RN-015**: código `CFnnn` por familia (variable 19) y consecutivo reservado para las fichas sin terminar. **RN-114/124/136**: búsqueda CUPS tolerante y portafolio de la E.S.E. primero. |
| **2.7** | **30/10/2026** | **RN-227** según la estructura de PISIS Cliente Neo (leída de su ventana «Estructura»): UZPE completa en la variable 4, códigos de las tablas de SISPRO, «no aplica» en toda obligatoria y texto sin signos. Vuelven a ser obligatorios el ítem 37 y los cigarrillos y años de fumador (A3.65–66); las preguntas de asbesto A3.103, 104 y 106 pasan a Sí/No. |
| **2.19** | **22/12/2026** | **RN-229.3**: en «Fichas en Excel», la hoja *Integrantes* trae el territorio de cada persona (ítem 7 de su ficha), para filtrarla por territorio. |
| **2.18** | **21/12/2026** | **RN-235.3**: «Fichas en PDF» filtra también por EAPB: la de cada persona en esa visita (ítem 76), agrupada por entidad como el reporte por EAPB de Inicio (RN-234.1), con «Sin afiliación»; por ficha, las fichas con alguien de esa EAPB. |
| **2.17** | **21/12/2026** | **RN-235**: en Reportes → Descargas, «Fichas en PDF» genera en lote un PDF por integrante —con su número de documento y la fecha de su caracterización por nombre, para la historia clínica— o uno por ficha completa, con filtros por período, EBS, territorio, quién caracterizó y documento o código. Las mismas fichas que cada rol imprime una a una (RN-232); excepción expresa a RN-224.4, con auditoría de cada persona antes de entregar. |
| **2.16** | **21/12/2026** | **RN-231.3** y **RN-234.2**: las bases de Mallamas y AIC dejan de ser obligatorias, porque no tienen población capitada con la Red. Ya no se avisa que faltan ni frenan el «No capita»; si llegan, se usan. |
| **2.15** | **04/12/2026** | **RN-234**: en Inicio, la población caracterizada por EAPB, su porcentaje y cuánta capita con la Red (capita, no capita o por confirmar si falta la base), en el lugar de «Viviendas por territorio», que pasa a Productividad como lo primero que se ve. |
| **2.14** | **03/12/2026** | **RN-233** y **RN-230.1**: la base 2025 – primer semestre 2026 guarda también la identificación y los datos socioeconómicos de cada persona y las condiciones de la vivienda, traducidos a los catálogos de la ficha y sin datos de salud, para traerlos a una ficha nueva igual que una ficha de la app (persona o toda la visita). Auditoría `prellenado_base_anterior`. |
| **2.13** | **02/12/2026** | **RN-233**: al digitar en una ficha nueva el documento de una persona ya caracterizada (ítem 63), la ficha ofrece traer su visita más reciente —la persona y lo de la vivienda que esté en blanco, o toda la visita— como una visita nueva, sin mediciones, violencias y salud mental, orientación y género ni lo que cambia entre visitas. De cualquier EBS (03/12/2026): excepción expresa a **RN-224.3**, con auditoría aparte (`prellenado_otro_ebs`) y tope; de la base anterior, sólo el aviso. Sin internet, de las fichas del teléfono. |
| **2.12** | **25/11/2026** | **RN-232**: ficha completa para imprimir o guardar en PDF, desde el Historial y el detalle, con los números del instrumento y las respuestas en palabras. Excepción expresa a RN-224.4, con sus controles. |
| **2.11** | **24/11/2026** | **RN-231**: «¿Capita con la Red Ladera?» en Inicio consulta, por documento, la población capitada que envía cada EAPB. Ocupa el lugar de «Población caracterizada», que queda en Reportes. |
| **2.10** | **24/11/2026** | Observaciones de los EBS. **RN-010**: quien trabaja en varios EBS elige el de la visita de una lista. **RN-024**: el punto de referencia es opcional en zona urbana con dirección (el plano lleva la dirección). **RN-029**: son las personas presentes al momento de la caracterización y mandan cuántas hojas se abren; quien falta se sabe por el ítem 51. **RN-096**: la clasificación nutricional se calcula según la Resolución 2465 de 2016 y se puede cambiar. |
| **2.9** | **19/11/2026** | Por instrucción de los EBS: **RN-051** y **RN-028** vuelven a sólo advertir, y la ficha va al archivo plano con quienes estaban. **«Completar integrantes» es una segunda visita** de la misma ficha (`aps.visita_ficha`): sube el **CF** de todas las familias (RN-015) y va en el plano de su mes con la ficha completa, su fecha y su responsable (**RN-227**). **RN-230**: la copia sin internet trae toda la base, y la familia que ya estaba en la base anterior (o en otra ficha) queda en su segunda visita (CF002) con el vínculo a la anterior. |
| **2.8** | **18/11/2026** | **RN-230**: la base de caracterizaciones de 2025 y del primer semestre de 2026 entra al sistema como consulta aparte (no como fichas), y el buscador «¿Ya fue caracterizada?» de Inicio avisa, con y sin señal, si una vivienda o una persona ya fue caracterizada. |
| **2.6** | **30/10/2026** | Obligatoriedad según la columna «Requerido» del anexo SI-APS: 25 preguntas del anexo y los ítems **37, 70, 76 y 80** pasan a opcionales (**RN-222.7** ya no bloquea); las 7 listas obligatorias sin opción de exclusión reciben «Ninguno»/«Ninguna» y dejan de ser advertencia; los ítems **55 y 57** (RN-055, RN-057) pasan a obligatorios, también con «Ninguna». **RN-227**: un solo consecutivo en todo el archivo y lo no diligenciado va vacío entre `|` (sin «NO APLICA» en la variable 24 ni «No aplica» en la 84). |

### Resumen de la versión 2.0

| Concepto | Cantidad |
|---|---|
| Ítems del instrumento cubiertos | **140 de 140** |
| Reglas de captura (RN-000 a RN-140) | 142 |
| Reglas de decisión clínica (RN-200 a RN-212) | 13 |
| Reglas de cierre e integridad (RN-220 a RN-226) | 7 |
| **Total de reglas** | **162** |
| Reglas nuevas en esta versión | 44 |
| Reglas corregidas en esta versión | 20 |
