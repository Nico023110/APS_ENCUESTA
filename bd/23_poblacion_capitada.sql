/* =========================================================================
   APS APP — POBLACIÓN CAPITADA: ¿CAPITA CON LA RED LADERA?
   Archivo 23 — se aplica con npm run bd:crear y con npm run bd:migrar
   =========================================================================

   QUÉ ES

   Cada mes las EAPB envían la base de su población capitada con la E.S.E.
   (Emssanar, SOS, Mallamas, Nueva EPS, Coosalud, Asmet Salud y AIC). Se
   guarda aparte, en el esquema cap, para una sola cosa (decisión del
   2026-11-24): decir en Inicio si una persona capita con la Red Ladera, con
   su número de documento. Lo consulta api/poblacion_capitada.js (RN-231).

   QUÉ NO ES

   - No son fichas ni personas de la app: no se relaciona con aps.* ni va al
     historial, al archivo plano o a los tableros. La única excepción
     (04/12/2026, RN-234) es contar, en Inicio, cuántas personas
     caracterizadas de cada EAPB están aquí: sólo cifras, ningún documento.
   - Sólo se guarda lo que hace falta para responder: el documento, la EAPB,
     el régimen, el mes de la base y la novedad que anota la EAPB (causa de
     retiro, fin de la vigencia, estado). Ni nombres, ni nacimientos, ni
     direcciones, ni teléfonos, ni grupo poblacional o condición de víctima
     (Ley 1581: finalidad y minimización). Los archivos originales siguen
     siendo la fuente completa.

   SÓLO LA ÚLTIMA

   De cada EAPB y régimen hay una sola base: la más reciente. Cargar la del
   mes siguiente reemplaza la anterior, porque a quien salió de la capita no
   se le puede seguir diciendo que capita. Van por régimen porque hay meses
   en que llega sólo uno (Mallamas, noviembre de 2026: sólo contributivo).

   La carga la hace bd/cargar_poblacion_capitada.js (ensayo por defecto).

   Idempotente: una segunda pasada no encuentra nada que cambiar.
   ========================================================================= */

BEGIN;

CREATE SCHEMA IF NOT EXISTS cap;

COMMENT ON SCHEMA cap IS
  'Población capitada con la E.S.E. según la base mensual de cada EAPB, sólo para consultar si una persona capita. '
  'Sin nombres ni datos de salud; no se relaciona con aps.*.';

/* La base vigente de una EAPB y un régimen. */
CREATE TABLE IF NOT EXISTS cap.base (
  id          serial PRIMARY KEY,
  eapb        text NOT NULL,                     -- código de api/_poblacion_capitada.js: EMSSANAR, SOS…
  regimen     char(1) NOT NULL,                  -- S subsidiado, C contributivo, N la base no lo dice
  mes         date NOT NULL,                     -- primer día del mes de la base
  archivo     text NOT NULL,
  huella      text NOT NULL,                     -- SHA-256 del archivo
  personas    int  NOT NULL,
  cargada_en  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (eapb, regimen),
  CONSTRAINT cap_base_regimen CHECK (regimen IN ('S', 'C', 'N')),
  CONSTRAINT cap_base_mes CHECK (extract(day FROM mes) = 1)
);

/* Quién está en ella. Sin nombres: basta el número de documento para
   responder por la persona que se tiene enfrente. */
CREATE TABLE IF NOT EXISTS cap.afiliado (
  numero_id   text NOT NULL,                     -- cruce.js documentoDeCruce
  base_id     int  NOT NULL REFERENCES cap.base(id) ON DELETE CASCADE,
  tipo_id     text NOT NULL,                     -- CC, TI, RC, PT…
  novedad     text,                              -- lo que anota la EAPB: «Terminacion Laboral»
  /* El número va primero: es por lo que se busca. */
  PRIMARY KEY (numero_id, base_id, tipo_id)
);

/* Para reemplazar una base completa. */
CREATE INDEX IF NOT EXISTS ix_cap_afiliado_base ON cap.afiliado (base_id);

COMMIT;
