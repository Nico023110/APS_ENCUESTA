# Modelo Entidad-Relación — APS APP

**Instrumento:** SI-APS · Formulario para identificación APS – Equipos Básicos de Salud (v2 – 2025)
**Fuentes:** `REGLAS_DE_NEGOCIO.md` v2.0 (RN-000 … RN-226), `reglas.js`, `catalogos.js`
**Motor:** PostgreSQL 14+
**Ámbito:** Santiago de Cali, Valle del Cauca

| Archivo | Contenido |
|---|---|
| `01_esquema.sql` | Estructura: 54 tablas, 3 esquemas, restricciones declarativas |
| `02_catalogos_seed.sql` | 54 dominios, 442 opciones, 37 territorios, 148 microterritorios — **generado** desde `catalogos.js` |
| `03_reglas.sql` | Cálculos derivados, integridad entre tablas, validación de cierre, inalterabilidad |
| `04_cups.sql` + `cups.csv` | 10.024 procedimientos CUPS con búsqueda — **generado** desde `TablaReferencia_CUPS.xlsx` |
| `05_nocups.sql` | 20 códigos NoCUPS y 53 mapeos regla → acción esperada |
| `gen_seed.js` | Regenera `02_catalogos_seed.sql` tras cualquier cambio en `catalogos.js` |
| `gen_cups.js` | Regenera `04_cups.sql` y `cups.csv` tras una nueva publicación del MSPS |

---

## 1. Las tres decisiones que gobiernan el modelo

### 1.1 La jerarquía de RN-000 es la columna vertebral

El instrumento no es un formulario plano sino una estructura de bloques repetibles. El árbol de tablas la reproduce sin desviarse:

| Nivel | Ítems | Cardinalidad | Tabla |
|---|---|---|---|
| Ficha / Entorno | 1–20 | 1 por visita | `aps.ficha` |
| Vivienda | 21–49 | 1 por ficha | `aps.vivienda` |
| Familia | 50–57 | N por vivienda | `aps.familia_ficha` |
| Integrante | 58–110 | N por familia | `aps.integrante` |
| Plan — Vivienda | 111–119 | 1 por vivienda | `aps.plan_cuidado` (ámbito `vivienda`) |
| Plan — Familia | 120–129 | N por vivienda | `aps.plan_cuidado` (ámbito `familia`) |
| Plan — Persona | 130–140 | N por familia | `aps.plan_cuidado` (ámbito `persona`) |

La cardinalidad se hace cumplir con índices únicos parciales, no por convención:

```sql
CREATE UNIQUE INDEX ux_plan_vivienda ON aps.plan_cuidado (ficha_id)         WHERE ambito = 'vivienda';
CREATE UNIQUE INDEX ux_plan_familia  ON aps.plan_cuidado (familia_ficha_id) WHERE ambito = 'familia';
CREATE UNIQUE INDEX ux_plan_persona  ON aps.plan_cuidado (integrante_id)    WHERE ambito = 'persona';
```

### 1.2 La identidad se separa de la caracterización

Ésta es la decisión de diseño con más consecuencias, y la impone el propio instrumento:

> **RN-025.** Se conserva estable entre visitas: si el EBS regresa a la misma dirección georreferenciada, el sistema debe recuperar el hogar existente en lugar de crear uno nuevo.
>
> **RN-063.** La combinación tipo + número es la llave de deduplicación de personas entre visitas y entre hogares, de modo que una misma persona caracterizada dos veces no se contabilice como dos individuos en los indicadores poblacionales.

Por eso cada nivel se parte en dos tablas:

| Identidad (persiste) | Caracterización (por visita) | Regla |
|---|---|---|
| `aps.hogar` — código, dirección, georreferenciación | `aps.vivienda` — estrato, materiales, saneamiento, zoonosis | RN-025 |
| `aps.familia` — código subordinado al hogar | `aps.familia_ficha` — tipo, Zarit, redes, riesgo | RN-026 |
| `aps.persona` — documento, nombres, nacimiento, sexo | `aps.integrante` — rol, salud, antropometría, tamizajes | RN-063 |

Sin esta separación, la segunda visita al mismo hogar crearía un hogar nuevo, una familia nueva y personas nuevas: los indicadores de cobertura contarían dos veces a la misma población, y sería imposible comparar la evolución del riesgo entre visitas.

### 1.3 Cada selección múltiple es una tabla, nunca una lista

El instrumento tiene 22 preguntas de selección múltiple. Cada una es una tabla puente con clave primaria compuesta. Guardarlas como arreglo o como cadena separada por comas impediría lo que las reglas de decisión exigen constantemente: contar (RN-207 distingue "un síntoma" de "dos o más"), cruzar (RN-208 cruza dengue con el ítem 37) y extender al hogar (RN-208 marca a todos los integrantes como contactos de tuberculosis).

---

## 2. Diagrama — Núcleo transaccional

```mermaid
erDiagram
    HOGAR ||--o{ FAMILIA : "alberga (RN-026)"
    HOGAR ||--o{ FICHA : "es visitado en"
    EQUIPO_SALUD ||--o{ FICHA : "caracteriza (RN-010)"
    FUNCIONARIO ||--o{ FICHA : "es responsable (RN-012/013)"
    EQUIPO_SALUD ||--o{ FUNCIONARIO : "integra"
    FUNCIONARIO }o--o{ EQUIPO_SALUD : "otros EBS en que trabaja o que apoya (funcionario_apoyo_ebs)"

    FICHA ||--|| VIVIENDA : "1 por ficha (RN-000)"
    FICHA ||--o{ FAMILIA_FICHA : "N familias (item 28)"
    FAMILIA ||--o{ FAMILIA_FICHA : "se caracteriza en"
    FAMILIA_FICHA ||--o{ INTEGRANTE : "N integrantes (item 51)"
    PERSONA ||--o{ INTEGRANTE : "se caracteriza como (RN-063)"

    VIVIENDA ||--o{ VIVIENDA_RIESGO_ACCIDENTE : "item 36"
    VIVIENDA ||--o{ VIVIENDA_FACTOR_CONTAMINACION : "item 38"
    VIVIENDA ||--o{ VIVIENDA_ANIMAL : "item 40"
    FAMILIA_FICHA ||--o{ FAMILIA_SITUACION_RIESGO : "item 54"
    FAMILIA_FICHA ||--o{ FAMILIA_PRACTICA_VINCULO : "item 55"
    FAMILIA_FICHA ||--o{ FAMILIA_PRACTICA_CUIDADO_HOGAR : "item 57"

    HOGAR {
        bigint id PK
        text codigo UK "item 25 - estable entre visitas"
        text territorio_codigo FK "item 7"
        text microterritorio_codigo FK "item 8"
        text direccion_normalizada "item 21"
        numeric latitud "item 22"
        numeric longitud "item 23"
        boolean geo_pendiente "RN-022"
    }
    FAMILIA {
        bigint id PK
        text codigo UK "item 26"
        bigint hogar_id FK
        int consecutivo
    }
    PERSONA {
        bigint id PK
        text tipo_id UK "item 62"
        text numero_id UK "item 63 - llave de deduplicacion"
        text primer_nombre "item 58"
        text primer_apellido "item 60"
        date fecha_nacimiento "item 64"
        text sexo "item 66"
        char nacionalidad FK "item 65"
    }
    FICHA {
        bigint id PK
        text codigo UK "item 15"
        boolean consentimiento "item 1 - RN-001"
        text situacion_inminente "item 2 - RN-201"
        bigint hogar_id FK
        bigint equipo_salud_id FK
        bigint responsable_id FK
        date fecha_diligenciamiento "item 16"
        text entorno_abordaje "item 17"
        enum estado "borrador a sincronizada"
        int version "RN-225"
    }
    VIVIENDA {
        bigint ficha_id PK "1:1 con ficha"
        text estrato "item 27"
        int hogares_en_vivienda "item 28"
        int personas_en_vivienda "item 29"
        int habitaciones_vivienda "item 30"
        numeric personas_por_habitacion "item 32 - CALCULADO"
        boolean hacinamiento "item 33 - CALCULADO"
        text material_techo "item 35"
        int perros_vacunados "item 42"
        text fuente_agua "item 46"
    }
    FAMILIA_FICHA {
        bigint id PK
        bigint ficha_id FK
        bigint familia_id FK
        text tipo_familia "item 50"
        int numero_integrantes "item 51"
        boolean cuidador_principal "item 52"
        text zarit "item 53"
        text redes_apoyo "item 56"
        enum clasificacion_riesgo "RN-221 - CALCULADO"
    }
    INTEGRANTE {
        bigint id PK
        bigint familia_ficha_id FK
        bigint persona_id FK
        text rol_familiar "item 72"
        text regimen_afiliacion "item 75"
        numeric peso "item 92"
        numeric talla "item 93"
        numeric imc "item 95 - CALCULADO"
        int tension_sistolica "item 98"
        text clasificacion_tension "item 99"
        boolean ideacion_suicida "item 107 - RN-202"
    }
```

Las 16 tablas de selección múltiple del integrante (ítems 77–106) se omiten del diagrama por legibilidad. Todas siguen el mismo patrón: `PK (integrante_id, codigo)` con `FK` a `aps.integrante` en cascada.

---

## 3. Diagrama — Plan de cuidado, alertas y trazabilidad

Éste es el subsistema que convierte la caracterización en atención en salud. RN-220 lo resume: *"debe ser posible responder, para cualquier ficha, la pregunta: ¿qué se hizo frente a este hallazgo?"*

```mermaid
erDiagram
    FICHA ||--o{ PLAN_CUIDADO : "por ambito"
    FICHA ||--o{ ALERTA : "genera (RN-201 a RN-212)"
    FAMILIA_FICHA ||--o{ PLAN_CUIDADO : "ambito familia"
    INTEGRANTE ||--o{ PLAN_CUIDADO : "ambito persona"

    PLAN_CUIDADO ||--o{ PLAN_ACCION : "items 114/124/136a"
    PLAN_CUIDADO ||--o{ PLAN_SEGUIMIENTO : "items 117-119/127-129/138-140"
    FUNCIONARIO ||--o{ PLAN_ACCION : "ejecuta"
    FUNCIONARIO ||--o{ PLAN_SEGUIMIENTO : "verifica"
    PROCEDIMIENTO ||--o{ PLAN_ACCION : "CUPS / NoCUPS"

    ALERTA ||--o{ ALERTA_ACCION : "RN-220"
    PLAN_ACCION ||--o{ ALERTA_ACCION : "resuelve"
    ALERTA ||--o{ NOTIFICACION_OBLIGATORIA : "SIVIGILA / ICBF"
    ALERTA ||--o| ALERTA : "reactivada_de (RN-226.5)"

    PLAN_CUIDADO {
        bigint id PK
        bigint ficha_id FK
        enum ambito "vivienda familia persona"
        text codigo_ebs "items 111/120/130 - HEREDADO"
        text codigo_vivienda "items 112/121/131 - HEREDADO"
        text codigo_familia "items 122/132 - HEREDADO"
        text tipo_id_integrante "item 133"
        text numero_id_integrante "item 134"
    }
    PLAN_ACCION {
        bigint id PK
        bigint plan_id FK
        bigint ejecutor_id FK
        text codigo_accion FK "CUPS o NoCUPS"
        enum tipo_respuesta "en_sitio o derivada"
        date fecha_cita
        boolean no_procede "RN-220"
        text justificacion_no_procede
    }
    PLAN_SEGUIMIENTO {
        bigint id PK
        bigint plan_id FK
        text accion_concertada "items 117/127/138"
        date seg1_fecha "items 118/128/139"
        enum seg1_estado "C CP NC"
        date seg2_fecha "items 119/129/140"
        enum seg2_estado "C CP NC"
        boolean escalado_gestor_eapb "RN-226.4"
    }
    ALERTA {
        bigint id PK
        bigint ficha_id FK
        text regla_codigo "RN-201 a RN-212"
        enum ambito
        enum prioridad "regular prioritaria inmediata"
        timestamptz vence_en "RN-200"
        enum estado "activa atendida no_procede reactivada"
        boolean bloquea_cierre "RN-202 RN-222.5"
    }
    ALERTA_ACCION {
        bigint alerta_id PK
        bigint plan_accion_id PK
    }
```

### 3.1 Por qué un solo `plan_cuidado` y no tres tablas

Las secciones 12.1, 12.2 y 12.3 del documento describen tres planes con estructura idéntica: ejecutor, código CUPS, tipo de respuesta, responsable de seguimiento, acción concertada y dos seguimientos fechados. Triplicar las tablas obligaría a triplicar también `plan_accion`, `plan_seguimiento`, la tabla puente con `alerta` y cada consulta de supervisión.

La discriminación por ámbito se conserva íntegra mediante el enum `ambito` y un `CHECK` que fuerza la combinación correcta de llaves:

```sql
CONSTRAINT plan_ambito_coherente CHECK (
     (ambito = 'vivienda' AND familia_ficha_id IS NULL AND integrante_id IS NULL ...)
  OR (ambito = 'familia'  AND familia_ficha_id IS NOT NULL AND integrante_id IS NULL ...)
  OR (ambito = 'persona'  AND familia_ficha_id IS NOT NULL AND integrante_id IS NOT NULL ...)
)
```

### 3.2 Las llaves heredadas se validan, no se confían

RN-130 declara que una divergencia entre los ítems 111/120/130, 112/121/131 y 122/132 **bloquea la sincronización**. El modelo materializa esas columnas (para poder auditarlas) pero las verifica contra su origen en cada escritura, mediante `aps.trg_plan_llaves_heredadas()`. Un plan cuyo `codigo_ebs` no coincida con el ítem 10 de su ficha no llega a insertarse.

El mismo trigger implementa RN-133/134: comprueba que el integrante intervenido exista **bajo la familia del ítem 132**, lo que impide registrar una intervención sobre una persona inexistente en la ficha.

### 3.3 Qué se codificó como NoCUPS y qué no

RN-114 admite dos codificaciones: CUPS para procedimientos del plan de beneficios, NoCUPS para acciones educativas, de gestión o de salud ambiental sin código asignado. Antes de crear cada NoCUPS se verificó que no existiera ya entre los 10.024 códigos oficiales, y esa verificación redujo la lista prevista.

El catálogo del Ministerio incluye dos anexos técnicos que cubren casi toda la acción educativa y ambiental — los prefijos `I` y `A`, 498 códigos:

| Código oficial | Cubre |
|---|---|
| `I11006` | Educación y comunicación para el saneamiento básico |
| `I10007` | Prevención de accidentes en el hogar |
| `I20202` | Intervención de formas inmaduras de vectores |
| `I30004` | Vinculación a otras redes de apoyo |
| `I30105` | Primeros auxilios psicológicos |
| `A31004` | Búsqueda, estudio y seguimiento de contactos |
| `I30001` | Caracterización del individuo y su entorno familiar |

Duplicarlos como NoCUPS habría roto la comparabilidad del reporte. Los 20 NoCUPS creados se limitan a lo que efectivamente no tiene código:

- **Gestión administrativa del caso** (7) — Registraduría, afiliación al SGSSS, radicado ante EAPB, Secretaría de Educación, RLCPD, asignación de cita, línea 123. Ninguno existe en CUPS porque son trámites, no procedimientos en salud.
- **Salud ambiental del predio** (8) — vacunación antirrábica animal, gestión ante prestadores de agua y aseo, reporte de asbesto, mejora locativa, control vectorial, visita de seguimiento, elementos para dormir. La zoonosis veterinaria no pertenece al CUPS humano.
- **Notificación a autoridad externa** (2) — SIVIGILA e ICBF.
- **Intervención familiar** (2) — ruta de violencias y relevo del cuidador.
- **Cierre sin intervención** (1) — `NC-NOP-01`. Existe por una razón estructural: `plan_accion.codigo_accion` es obligatorio, así que registrar un «No procede» exige un código con el cual hacerlo. Sin él, la única forma de cerrar un hallazgo que no requiere intervención sería el silencio, que RN-220 prohíbe.

### 3.4 De la obligación textual al mecanismo

Varias reglas nombran la conducta de forma expresa: RN-042 «obliga a registrar acción de canalización a vacunación antirrábica», RN-074 «exige registrar la canalización a la Secretaría de Educación», RN-209 «exigir acción de gestión de afiliación». `cat.accion_sugerida` convierte esas frases en datos — **53 mapeos regla → acción**, marcados `obligatoria` cuando la regla los nombra:

```sql
-- Lo que falta hacer frente a las alertas de una ficha
SELECT regla_codigo, accion, nota
  FROM aps.v_conducta_esperada
 WHERE ficha_id = 1 AND obligatoria AND NOT registrada;
```

Sin esta tabla, RN-220 depende de que el encuestador recuerde qué corresponde a cada hallazgo mientras busca entre diez mil códigos. Es una sugerencia operativa, no una restricción: el EBS puede registrar otra acción si el caso lo amerita.

---

## 4. Diagrama — Catálogos

```mermaid
erDiagram
    DOMINIO ||--o{ OPCION : "define"
    DEPARTAMENTO ||--o{ MUNICIPIO : "RN-005 DIVIPOLA"
    MUNICIPIO ||--o{ UZPE : "RN-004"
    UZPE ||--o{ TERRITORIO : "RN-007"
    TERRITORIO ||--o{ MICROTERRITORIO : "cascada RN-008"

    DOMINIO {
        text codigo PK
        text nombre
        int item "item del formulario"
        text regla "RN-xxx"
        boolean multiple
    }
    OPCION {
        text dominio_codigo PK
        text codigo PK
        text etiqueta
        int orden
        boolean es_excluyente "Ninguna / No aplica"
        boolean exige_texto "Otro - Cual"
        jsonb metadata "umbrales, edades, sexo"
    }
    MICROTERRITORIO {
        text territorio_codigo PK
        text codigo PK "MT01 a MT04"
        text nombre
        text comuna "Rural define RN-007"
    }
    CUPS {
        text codigo PK
        text nombre
        enum tipo "CUPS o NoCUPS"
        text capitulo
        text grupo
        text subgrupo
        text categoria
        char sexo_aplicable "Z F M"
        boolean apto_aps "seleccionable en campo"
        tsvector busqueda "sin tildes"
    }
```

### 4.1 Catálogo genérico frente a 54 tablas

Las listas cerradas del instrumento (estrato, tipo de vivienda, rol familiar, atenciones RPMS…) viven en `cat.dominio` + `cat.opcion` en lugar de 54 tablas de dos columnas. La razón es la nota de cierre de las reglas:

> Los catálogos parametrizados (territorios, EAPB, UZPE, ocupaciones CIUO, CUPS) deben administrarse por configuración y ser actualizables sin nueva versión de la aplicación.

Los catálogos con jerarquía o atributos propios (DIVIPOLA, territorios, EAPB, CIUO, CUPS) sí son tablas dedicadas, porque tienen relaciones que un catálogo genérico no puede expresar.

La validación se hace con `cat.es_opcion(dominio, codigo)` en un `CHECK` por columna. **Compromiso asumido y deliberado:** un `CHECK` con función no revalida las filas existentes cuando el catálogo cambia. Aquí eso es correcto, no un defecto — RN-225 exige que la ficha valga por el catálogo vigente el día de su captura.

### 4.2 La metadata del catálogo alimenta las reglas de decisión

`catalogos.js` ya marca sus opciones con banderas semánticas (`noSegura` en fuentes de agua, `critica` en disposición de excretas y residuos). El generador las preserva en `cat.opcion.metadata`, y la vista `aps.v_riesgo_vivienda` las lee para contar los hallazgos de RN-211. El umbral sanitario queda así en el catálogo y no escrito dentro de una vista.

Ese mismo campo es donde debe cargarse la matriz edad/sexo de RN-087, que hoy queda pendiente (ver sección 7).

### 4.3 El anexo técnico SI-APS: códigos, opciones retiradas y variables nuevas

El anexo de reporte APS124CCFP (v7, junio de 2026) fija cómo se reporta cada dato. En la base se refleja así (`07_anexo_sispro.sql`, generado por `bd/gen_anexo.js` desde `anexo.js`):

- **Código de reporte.** `cat.opcion.codigo_sispro` guarda el código del anexo junto al valor interno, que no cambia. `cat.pais.codigo_numerico`, `cat.eapb.nit` y las tablas de país, CIUO y EAPB salen de las tablas oficiales de SISPRO (`bd/sispro/tablas/`).
- **Opciones retiradas.** `cat.opcion.vigente = false`: el `CHECK` de la columna las sigue aceptando (las fichas anteriores valen por el catálogo del día de su captura, 4.1), pero la aplicación ya no las ofrece ni las acepta en fichas nuevas.
- **Ítems que pasaron a selección múltiple (2 y 46 a 49).** Cada uno tiene su tabla puente (`aps.ficha_situacion_inminente`, `aps.vivienda_fuente_agua`, `aps.vivienda_disposicion_excretas`, `aps.vivienda_aguas_residuales`, `aps.vivienda_residuos_solidos`); la columna original conserva la opción principal para no romper vistas ni consultas. `aps.v_riesgo_vivienda` cuenta los hallazgos desde los puentes con `aps.alguna_marca`.
- **Variables nuevas.** Las 129 preguntas del anexo agregan 102 columnas —en `aps.hogar`, `aps.ficha`, `aps.vivienda`, `aps.familia_ficha` y `aps.integrante`, cada una con su `CHECK` `ax_*` contra su dominio— y 27 tablas puente para las de selección múltiple (`aps.{nivel}_{variable}`). La misma declaración de `anexo.js` que genera esta estructura es la que usan el guardado y la lectura (`api/_anexo_bd.js`), así que el nombre de una tabla o columna nunca sale de la petición.
- **Consecutivo del hogar.** `aps.hogar.consecutivo_sispro` es el consecutivo de 4 dígitos del identificador de vivienda (variable 123): único por territorio y microterritorio (`ux_hogar_consecutivo_sispro`), asignado al primer guardado bajo un `pg_advisory_xact_lock` del microterritorio.
- **Parámetros.** `cat.parametro` guarda la entidad que reporta (`entidad_reportante`: NI 805027289), el NIT del prestador primario y el código de subregión (`subregion_sispro`), que queda pendiente de la gestión técnica del SI-APS.

---

## 5. Diagrama — Auditoría y sincronización

```mermaid
erDiagram
    FICHA ||--o{ SINCRONIZACION : "RN-223"
    FICHA ||--o{ AUD_EVENTO : "RN-225"
    FICHA ||--o| FICHA : "ficha_reemplazada (nueva version)"
    INTEGRANTE ||--o{ AUD_ACCESO_SENSIBLE : "RN-224.2"
    PERSONA ||--o{ AUD_SOLICITUD_TITULAR : "RN-224.5"
    FUNCIONARIO ||--o{ AUD_EVENTO : "responsable"

    AUD_EVENTO {
        bigint id PK
        bigint ficha_id FK
        text entidad
        enum tipo "creacion modificacion alerta cierre"
        text campo
        text valor_anterior
        text valor_nuevo
        numeric latitud "coordenadas al capturar"
        timestamptz ocurrido_en
    }
    SINCRONIZACION {
        bigint id PK
        bigint ficha_id FK
        text dispositivo_id
        enum resultado
        bigint ficha_conservada_id FK "RN-223.4"
    }
    AUD_SOLICITUD_TITULAR {
        bigint id PK
        bigint persona_id FK
        enum derecho "conocer actualizar rectificar suprimir"
        timestamptz radicada_en
        timestamptz atendida_en
    }
```

### 5.1 Visitas siguientes de una ficha (`aps.visita_ficha`, RN-051 / RN-227)

Desde el 2026-11-19, completar los integrantes que no estaban es una visita más de la misma ficha. La visita 1 es la ficha (`aps.ficha`: su fecha y su responsable, que no cambian una vez sincronizada); las siguientes viven en `aps.visita_ficha (ficha_id, numero ≥ 2, fecha, responsable_id, integrantes)`, y cada `aps.integrante.visita_numero` dice en cuál se caracterizó. Cada visita sube el `codigo_cf` de todas las familias de la ficha (CF002, CF003…). Además, `aps.familia_ficha.visitas_anteriores` cuenta las caracterizaciones de la familia antes de la ficha —en la base anterior (`hist`) o en otra ficha anterior de la app, por número de documento— y `aps.familia_antecedente` guarda con cuáles (sin llave hacia `hist`, cuyos ids cambian al recargarla). El CF es CF + (visitas anteriores + visita de la ficha) (`bd/22_visitas_anteriores.sql`, `api/_antecedentes.js`). El archivo plano toma de cada hogar la visita más reciente del período y lleva a los integrantes hasta ella, con la fecha y el responsable de esa visita (`api/_visitas.js`).

### 5.2 Caracterizaciones anteriores a la app (esquema `hist`, RN-230)

```mermaid
erDiagram
    HIST_CARGA ||--o{ HIST_VIVIENDA : "un archivo"
    HIST_VIVIENDA ||--o{ HIST_PERSONA : "documentos"

    HIST_CARGA {
        serial id PK
        text archivo
        text huella UK "SHA-256: recargar reemplaza"
        text periodo
    }
    HIST_VIVIENDA {
        bigint id PK
        text numero_anterior "NUV de la herramienta anterior"
        text territorio
        text direccion "como se escribio"
        text clave_direccion "cruce.js"
        numeric latitud
        date ultima_fecha
        text ebs_codigo
        text responsable
        int personas
    }
    HIST_PERSONA {
        bigint vivienda_id FK
        text tipo_id
        text numero_id "cruce.js"
    }
```

No se relaciona con `aps.*` por llaves: es otra herramienta y otro instrumento. El cruce con las viviendas de la app se hace al buscar (`api/_base_previa.js`), por el número de documento, por la clave de dirección (la de la app es el comienzo de `aps.hogar.direccion_normalizada`) o por cercanía. No guarda nombres, nacimientos ni datos de salud.

### 5.3 Población capitada (esquema `cap`, RN-231)

```mermaid
erDiagram
    CAP_BASE ||--o{ CAP_AFILIADO : "quién está"

    CAP_BASE {
        serial id PK
        text eapb "EMSSANAR, SOS..."
        char regimen "S, C o N (no lo dice)"
        date mes "primer dia del mes"
        text huella "SHA-256 del archivo"
        int personas
    }
    CAP_AFILIADO {
        text numero_id PK "cruce.js"
        int base_id PK, FK
        text tipo_id PK
        text novedad "lo que anota la EAPB"
    }
```

Una base por EAPB y régimen (`UNIQUE`): la del mes siguiente la reemplaza. No se relaciona con `aps.*`. La consulta es por `numero_id` (`api/_poblacion_capitada.js`) y la carga, `bd/cargar_poblacion_capitada.js`. No guarda nombres, nacimientos, contacto ni grupo poblacional.

`aud.evento` y `aud.acceso_sensible` rechazan `UPDATE` y `DELETE` por trigger. `aps.ficha` rechaza el borrado y la modificación de sus campos estructurales una vez sincronizada: las correcciones se hacen creando una versión nueva que apunta a la anterior mediante `ficha_reemplazada_id`.

---

## 6. Dónde vive cada regla

### 6.1 Reglas resueltas por estructura o restricción declarativa

| Regla | Implementación |
|---|---|
| RN-000 | Árbol de tablas + índices únicos parciales por ámbito de plan |
| RN-001 | `ficha.consentimiento` + `CHECK ficha_sin_consentimiento` |
| RN-005 | `CHECK municipio_pertenece_departamento` y `ficha_divipola_coherente` |
| RN-008 | FK compuesta a `cat.microterritorio(territorio_codigo, codigo)` |
| RN-010 | `CHECK ebs_formato_codigo` — 3 a 20 alfanuméricos |
| RN-013 / RN-063 | `CHECK` de formato por tipo de documento |
| RN-018 | `CHECK ficha_institucion_condicionada` |
| RN-022 / RN-023 | Rangos + `CHECK hogar_geo_par` (nunca una coordenada sin la otra) |
| RN-028 a RN-031 | `CHECK` de mínimos en `aps.vivienda` |
| RN-032 / RN-033 | Columnas `GENERATED ALWAYS AS ... STORED` |
| RN-042 / RN-044 | `CHECK` vacunados ≤ total |
| RN-045 | `CHECK viv_carnet_no_aplica` |
| RN-053 | `CHECK ff_zarit_condicionado` — Zarit si y sólo si hay cuidador |
| RN-076 / RN-209.2 | `CHECK int_eapb_condicionada` — el no afiliado no lleva EAPB; el afiliado puede no tenerla (18_items_opcionales_anexo.sql) |
| RN-080 | Sin restricción: el pueblo étnico es opcional en el anexo (`int_pueblo_etnico_condicionado` se retiró en 18_items_opcionales_anexo.sql) |
| RN-095 | Columna generada `imc` |
| RN-098 | `CHECK int_tension_par` y rango fisiológico |
| RN-109 | `CHECK int_puntajes_condicionados` + rangos CRAFFT/AUDIT/ASSIST |
| RN-122 | Índice único parcial de plan familiar por familia |
| RN-226.2/4 | `CHECK seg2_posterior`, `seg1_nc_motivado`, `seg2_nc_motivado` |

### 6.2 Reglas que exigen función o disparador

| Regla | Objeto |
|---|---|
| RN-016 | `aps.trg_ficha_fecha()` — no futura, no más de 30 días al sincronizar |
| RN-064 | `aps.trg_persona_fechas()` + `aps.v_integrante_edad` |
| RN-099 | `aps.clasificar_tension()` — AHA 2024 |
| RN-130/131/132/133/134 | `aps.trg_plan_llaves_heredadas()` |
| RN-200 | `aps.plazo_prioridad()`, `aps.prioridad_maxima()`, `trg_alerta_prioridad` (no editable a la baja) |
| RN-211 | `aps.v_riesgo_vivienda` — recuento de hallazgos concurrentes |
| RN-220 | `aps.alerta_accion` + `aps.v_alertas_sin_accion` |
| RN-221 | `aps.calcular_riesgo_familiar()` + recálculo automático |
| RN-222 | `aps.validar_cierre()` — devuelve bloque, regla, ítem y detalle |
| RN-225 | `trg_ficha_inalterable`, `aud.trg_solo_insercion` |
| RN-226.1/5 | `trg_seguimiento_fechas`, `trg_seguimiento_nc_reactiva` |

### 6.3 Reglas que la base deliberadamente no impone

El documento distingue **Bloqueo** de **Advertencia** (sección 1.3). La base implementa los bloqueos; las advertencias pertenecen a la capa de captura, que pide confirmación y permite continuar. Imponerlas en la base rechazaría casos que las propias reglas admiten como legítimos:

> **RN-064.** Las inconsistencias de NV, RC, TI y CC se resuelven con advertencia y confirmación, no con bloqueo, porque existen casos legítimos de trámite pendiente: un niño de 8 años que aún no ha tramitado la TI, o un joven de 18 que no ha renovado la CC, son situaciones frecuentes en territorio y no deben impedir la caracterización.

Quedan por tanto fuera de la base: la coherencia edad/documento de NV, RC, TI y CC; el recuadro municipal de RN-022/023 (advierte, no bloquea); los valores atípicos de RN-029 y RN-041; y la contradicción de carné de RN-045.

Tampoco se modelan como restricción las **habilitaciones condicionadas por edad** (ítems 91, 94, 97, 98, 105–109). La razón la da RN-051.2: *"Un menor de 6 meses no responde tensión arterial y eso no lo hace incompleto"*. Un `NULL` en esas columnas es una respuesta válida y esperada; convertirlo en error impediría capturar niños.

---

## 7. Puntos abiertos para revisión

### 7.1 Resueltos en esta revisión

| Punto | Resolución |
|---|---|
| **UZPE** | El catálogo queda sólo con `UZPE006`, la del despliegue actual. Habilitar otra es un `INSERT` en `cat.uzpe`, sin cambio de esquema. |
| **Ruralidad del territorio** | Se deriva del Anexo A: un territorio es rural cuando sus microterritorios llevan `comuna = "Rural"`. Resultado en la continuidad: **30 rurales (T55–T84), 7 urbanos (T48–T54)**; en la ampliación (T163–T224, tres microterritorios cada uno): **32 rurales y 30 urbanos**. La coherencia con el ítem 6 la impone `aps.trg_hogar_territorio_area()`. |
| **Matriz edad/sexo de RN-087** | Ya estaba en `catalogos.js` como `rangos` (en meses), `sexos`, `gestante` y `mujerEdadFertil`, y el seed la había cargado en `cat.opcion.metadata`. Ahora se aplica: `cat.atencion_rpms_exigible()`, `aps.atenciones_rpms_exigibles()` y un disparador que rechaza pendientes fuera de perfil. |
| **Catálogo CUPS** | Cargado desde `TablaReferencia_CUPS.xlsx`: **10.024 procedimientos** con jerarquía oficial y búsqueda de texto. |
| **Códigos NoCUPS** | 20 códigos creados en `05_nocups.sql`, limitados a lo que el catálogo oficial no cubre. Ver sección 3.3. |

Sobre los nombres de territorio: el instrumento no les asigna denominación propia y el Anexo A los identifica sólo por código (`T48`–`T84`); el topónimo de detalle está en los microterritorios —San Cayetano, Siloé, Kilómetro 18—. El listado de la E.S.E. (`Microterritorios ESE LADERA.xlsx`, columna «Comuna») sí nombra cada territorio por la comuna o el corregimiento que cubre —Comuna 18.1, Montebello 1, Pichindé 2—, y ése es el que queda en `cat.territorio.nombre` (`NOMBRES_TERRITORIOS` en `catalogos.js`). Los territorios que la E.S.E. no atiende conservan el código como nombre.

### 7.2 Abiertos

1. **Subconjunto de CUPS apto para campo.** Los 10.024 códigos incluyen procedimientos como «exenteración pélvica», sin sentido en una visita domiciliaria. `05_nocups.sql` deja marcados con `apto_aps` los 44 códigos que alguna regla invoca —20 NoCUPS y 24 CUPS oficiales—, que es el mínimo defendible. Falta que la Secretaría defina el resto del subconjunto; hasta entonces el selector debe ofrecer también el catálogo completo, porque 44 códigos no cubren toda la práctica de un EBS.

2. **Catálogo CIUO.** `cat.ocupacion_ciuo` está vacía. RN-073 admite texto libre como alternativa (`ocupacion_texto`), así que no bloquea la captura, pero impide el análisis de riesgo ocupacional que la regla recomienda.

3. **Cifrado de datos sensibles (RN-224.2).** El modelo marca los campos sensibles y audita su consulta, pero el cifrado en reposo no está resuelto en el DDL. Son dos caminos: `pgcrypto` a nivel de columna, que cifra sólo lo sensible pero impide indexar y buscar por esos campos; o cifrado de disco o instancia, transparente para las consultas pero menos protector frente a un acceso con credenciales válidas. **Recomiendo cifrado de instancia más el control de acceso por territorio de RN-224.3**, porque el riesgo real que describe la regla es el acceso indebido de personal autorizado a fichas de territorios que no le fueron asignados, y contra eso `pgcrypto` no protege.

---

## 8. Instalación

```bash
createdb aps_encuesta
cd bd
psql -d aps_encuesta -f 01_esquema.sql
psql -d aps_encuesta -f 02_catalogos_seed.sql
psql -d aps_encuesta -f 03_reglas.sql
psql -d aps_encuesta -f 04_cups.sql     # desde bd/: usa \copy con ruta relativa
```

(`npm run bd:crear` corre además `06_migraciones.sql` y `07_anexo_sispro.sql`; sobre una base existente, `npm run bd:migrar` aplica el seed, las migraciones y el anexo sin borrar datos.)

El orden es obligatorio: `03_reglas.sql` define disparadores sobre tablas de `01`, y el trigger `trg_ficha_fecha` lee el parámetro `dias_maximos_ficha` que siembra `02`. El paso 4 debe ejecutarse desde el directorio `bd/` porque `\copy` resuelve `cups.csv` en el directorio de trabajo del cliente.

Para regenerar los datos desde sus fuentes:

```bash
node bd/gen_seed.js    # tras editar catalogos.js
node bd/gen_cups.js    # tras una nueva publicación de CUPS del MSPS
node bd/gen_anexo.js   # tras editar anexo.js (07_anexo_sispro.sql)
NODE_USE_ENV_PROXY=1 node bd/sispro/descargar_tablas.js   # tablas de referencia de SISPRO
node bd/sispro/gen_catalogos_sispro.js   # catalogos_sispro.js desde esas tablas
node bd/sispro/gen_diccionario.js        # api/_diccionario_sispro.js desde el anexo
```

### Consultas de verificación

```sql
-- Qué falta para cerrar una ficha (RN-222)
SELECT * FROM aps.validar_cierre(1);

-- Alertas sin conducta registrada (RN-220)
SELECT * FROM aps.v_alertas_sin_accion;

-- Viviendas de alto riesgo sanitario: tres o más hallazgos (RN-211)
SELECT * FROM aps.v_riesgo_vivienda WHERE hallazgos >= 3;

-- Semaforización del riesgo familiar (RN-221)
SELECT fa.codigo, ff.clasificacion_riesgo
  FROM aps.familia_ficha ff JOIN aps.familia fa ON fa.id = ff.familia_id;

-- Selector de acciones del Plan de Cuidado: busca sin tildes ni mayúsculas
SELECT * FROM cat.buscar_cups('vacunacion antirrabica');
SELECT * FROM cat.buscar_cups('citologia', 10, 'mujer');

-- Atenciones RPMS exigibles para un integrante según su edad y sexo (RN-087)
SELECT * FROM aps.atenciones_rpms_exigibles(1);
```
