/* =========================================================================
   APS APP — PERSONAL QUE APOYA A CUALQUIER EBS
   Archivo 25 — se aplica con npm run bd:crear y con npm run bd:migrar
   =========================================================================

   QUÉ CAMBIA

   El equipo de enfoque diferencial va a apoyar a varios EBS, pero no se sabe
   de antemano a cuáles (2026-12-09). Con la lista fija de
   aps.funcionario_apoyo_ebs (archivo 19) había que saberlos al crear la
   cuenta. Con apoya_cualquier_ebs:
     · en el ítem 10 elige cualquier EBS registrado, el de esa visita, y la
       ficha se firma con él: cuenta para ese EBS en todos los reportes;
     · ve y gestiona las fichas de los EBS en que ya registró alguna, como si
       fuera parte de ellos (api/_auth.js los suma a los que apoya).

   El índice sirve para eso último: los EBS de las fichas de un responsable
   se buscan en cada sesión de estas cuentas.

   Idempotente: una segunda pasada no encuentra nada que cambiar.
   ========================================================================= */

BEGIN;

ALTER TABLE aps.funcionario
  ADD COLUMN IF NOT EXISTS apoya_cualquier_ebs boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN aps.funcionario.apoya_cualquier_ebs IS
  'Apoya a cualquier EBS sin saber de antemano a cuáles (enfoque diferencial): elige el del ítem 10 entre los '
  'registrados y ve las fichas de los EBS en que ya registró alguna.';

CREATE INDEX IF NOT EXISTS idx_ficha_responsable_equipo ON aps.ficha (responsable_id, equipo_salud_id);

COMMIT;
