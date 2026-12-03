/* =========================================================================
   APS APP — BASE 2025 – 1.er SEM. 2026: DATOS PARA TRAER A LA FICHA (RN-233)
   Archivo 24 — se aplica con npm run bd:crear y con npm run bd:migrar
   =========================================================================

   QUÉ CAMBIA (decisión del 2026-12-03)

   Hasta aquí la base anterior sólo servía para reconocer una vivienda o una
   persona ya caracterizada (20_base_previa.sql): documentos y ubicación, sin
   nombres. El usuario pidió que, al digitar en una ficha nueva el documento
   de alguien que está en esa base, se puedan traer sus datos y los de la
   vivienda, como ya se traen los de una ficha de la app. Para eso se guardan,
   traducidos a los catálogos de la ficha (bd/respuestas_2025.js):

     - de cada persona: nombres, apellidos, fecha de nacimiento, sexo, rol en
       la familia, ocupación, nivel educativo, régimen, EAPB, pertenencia
       étnica y discapacidad, y a qué familia de la vivienda pertenece, con su
       tipo y cuántos la conforman;
     - de la vivienda: teléfono, estrato, hogares, cuartos, tipo de vivienda,
       techo, agua, excretas, aguas residuales y residuos.

   Nada de salud (peso, talla, enfermedades, nutrición): el Excel lo trae y no
   se carga. Lo que no tiene una respuesta equivalente en la ficha queda
   vacío. Lo lee sólo la acción «traer» de api/ficha_completa.js, con
   auditoría y tope; la copia para buscar sin señal (api/_base_previa.js,
   armarCopia) sigue llevando sólo documentos.

   Idempotente: una segunda pasada no encuentra nada que cambiar.
   ========================================================================= */

BEGIN;

ALTER TABLE hist.vivienda
  ADD COLUMN IF NOT EXISTS telefono              text,
  ADD COLUMN IF NOT EXISTS estrato               text,
  ADD COLUMN IF NOT EXISTS hogares               int,
  ADD COLUMN IF NOT EXISTS habitaciones          int,
  ADD COLUMN IF NOT EXISTS tipo_vivienda         text,
  ADD COLUMN IF NOT EXISTS material_techo        text,
  ADD COLUMN IF NOT EXISTS fuente_agua           text[],
  ADD COLUMN IF NOT EXISTS disposicion_excretas  text[],
  ADD COLUMN IF NOT EXISTS aguas_residuales      text[],
  ADD COLUMN IF NOT EXISTS residuos_solidos      text[];

ALTER TABLE hist.persona
  ADD COLUMN IF NOT EXISTS orden                 int,
  ADD COLUMN IF NOT EXISTS familia               text,
  ADD COLUMN IF NOT EXISTS tipo_familia          text,
  ADD COLUMN IF NOT EXISTS integrantes_familia   int,
  ADD COLUMN IF NOT EXISTS primer_nombre         text,
  ADD COLUMN IF NOT EXISTS segundo_nombre        text,
  ADD COLUMN IF NOT EXISTS primer_apellido       text,
  ADD COLUMN IF NOT EXISTS segundo_apellido      text,
  ADD COLUMN IF NOT EXISTS fecha_nacimiento      date,
  ADD COLUMN IF NOT EXISTS sexo                  text,
  ADD COLUMN IF NOT EXISTS rol_familiar          text,
  ADD COLUMN IF NOT EXISTS ocupacion             text,
  ADD COLUMN IF NOT EXISTS nivel_educativo       text,
  ADD COLUMN IF NOT EXISTS regimen_afiliacion    text,
  ADD COLUMN IF NOT EXISTS eapb                  text,
  ADD COLUMN IF NOT EXISTS pertenencia_etnica    text,
  ADD COLUMN IF NOT EXISTS discapacidad          text[];

COMMENT ON SCHEMA hist IS
  'Caracterizaciones hechas antes de la app: para reconocer viviendas y personas ya caracterizadas y, desde el '
  '2026-12-03, para traer a una ficha nueva la identificación, los datos socioeconómicos y la vivienda (RN-233). '
  'No son fichas: no van al historial, al archivo plano ni a los tableros. Sin datos de salud.';

COMMENT ON TABLE hist.persona IS
  'Personas de la base anterior: documento para reconocerlas y, traducidos a los catálogos de la ficha, sus datos '
  'de identificación y socioeconómicos para traerlos a una ficha nueva (RN-233). Sin datos de salud.';

COMMIT;
