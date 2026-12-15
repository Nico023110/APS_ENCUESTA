/* =========================================================================
   Encuesta_APS — Un paciente no se registra dos veces en el mismo EBS (RN-063)
   -------------------------------------------------------------------------
   En diciembre de 2026 la revisión de la base encontró 40 pacientes en dos
   o más fichas del mismo EBS (34 pares de fichas): la misma visita guardada
   otra vez desde otro celular o con otra fecha, dos funcionarios que
   caracterizaron a la misma persona y personas anotadas en dos familias. El
   freno de visitaYaRegistrada (guardar_encuesta.js) sólo veía el mismo
   celular, el mismo responsable y la misma fecha. Decisión del usuario del
   2026-12-15: «no deje guardar a un paciente ya registrado por el mismo EBS».

   Una persona está registrada en el EBS si su número de documento aparece en
   otra ficha de ese EBS cuya fecha de caracterización (ítem 16) queda a menos
   de DIAS_PACIENTE_REPETIDO días de la de esta ficha, antes o después. Se
   cruza por número sin importar el tipo, como _antecedentes.js: una tarjeta
   de identidad que pasó a cédula conserva el número.

   Fuera de la ventana, volver a caracterizar es una visita más (RN-230,
   CF002), y otro EBS puede caracterizarla (RN-233 trae esa visita).

   No cuentan:
     - la misma ficha (una corrección o un reenvío);
     - las personas que ya están en esta ficha en la base: corregir una ficha
       que ya quedó repetida no se bloquea por lo que ya tenía;
     - las fichas reemplazadas por otra versión (RN-225).
   ========================================================================= */

'use strict';

/* Seis meses. Cambiarlo aquí cambia el freno del servidor y el aviso del
   ítem 63 (traer_visita.js lo recibe en la respuesta). */
const DIAS_PACIENTE_REPETIDO = 180;

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;

function texto(valor) {
  if (valor === undefined || valor === null) return null;
  const t = String(valor).trim();
  return t === '' ? null : t;
}

function numeroDeCruce(valor) {
  const t = texto(valor);
  return t ? t.toUpperCase() : null;
}

/* Los documentos de la ficha, con la ruta de su campo para señalarlo. */
function documentosDeLaFicha(cuerpo) {
  const personas = [];
  (Array.isArray(cuerpo && cuerpo.familias) ? cuerpo.familias : []).forEach(function (familia, fi) {
    (Array.isArray(familia && familia.integrantes) ? familia.integrantes : []).forEach(function (integrante, ii) {
      const numero = numeroDeCruce(integrante && integrante.numeroId);
      if (numero) personas.push({ numero: numero, ruta: 'familias[' + fi + '].integrantes[' + ii + '].numeroId' });
    });
  });
  return personas;
}

const SQL_PACIENTE_EN_EL_EBS = `
  SELECT f.codigo, to_char(f.fecha_diligenciamiento, 'YYYY-MM-DD') AS fecha, e.codigo AS equipo,
         upper(p.numero_id) AS numero, r.nombre_completo AS responsable
    FROM aps.ficha f
    JOIN aps.equipo_salud e   ON e.id = f.equipo_salud_id
    JOIN aps.familia_ficha ff ON ff.ficha_id = f.id
    JOIN aps.integrante i     ON i.familia_ficha_id = ff.id
    JOIN aps.persona p        ON p.id = i.persona_id
    LEFT JOIN aps.funcionario r ON r.id = f.responsable_id
   WHERE upper(e.codigo) = upper($1)
     AND upper(p.numero_id) = ANY($2::text[])
     AND f.codigo <> $3
     AND abs(f.fecha_diligenciamiento - $4::date) <= $5
     AND NOT EXISTS (SELECT 1 FROM aps.ficha n WHERE n.ficha_reemplazada_id = f.id)
     AND NOT EXISTS (
           SELECT 1
             FROM aps.ficha g
             JOIN aps.familia_ficha gf ON gf.ficha_id = g.id
             JOIN aps.integrante gi    ON gi.familia_ficha_id = gf.id
             JOIN aps.persona gp       ON gp.id = gi.persona_id
            WHERE g.codigo = $3 AND upper(gp.numero_id) = upper(p.numero_id))
   ORDER BY f.fecha_diligenciamiento, f.id
   LIMIT 1
`;

/**
 * ¿Alguna persona de la ficha ya está registrada en otra ficha del mismo EBS?
 * @param cliente  conexión o pool (con .query)
 * @param datos    { equipo, fecha, codigoFicha, personas: [{ numero, ruta }] }
 * @returns {Promise<null | { codigo, fecha, equipo, numero, ruta, responsable }>}
 */
async function pacienteRegistradoEnElEbs(cliente, datos) {
  const equipo = texto(datos && datos.equipo);
  const fecha = texto(datos && datos.fecha);
  const personas = (datos && Array.isArray(datos.personas) ? datos.personas : []).filter(function (p) { return p && p.numero; });
  if (!equipo || !fecha || !FECHA_ISO.test(fecha) || personas.length === 0) return null;

  const numeros = Array.from(new Set(personas.map(function (p) { return p.numero; })));
  const r = await cliente.query(SQL_PACIENTE_EN_EL_EBS,
    [equipo, numeros, texto(datos.codigoFicha) || '', fecha, DIAS_PACIENTE_REPETIDO]);
  const fila = r.rows[0];
  if (!fila) return null;
  const persona = personas.find(function (p) { return p.numero === fila.numero; }) || personas[0];
  return {
    codigo: fila.codigo, fecha: fila.fecha, equipo: fila.equipo, numero: persona.numero,
    ruta: persona.ruta, responsable: fila.responsable || null
  };
}

function fechaLegible(iso) {
  const p = String(iso || '').split('-');
  return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(iso || '');
}

function mensajeDePacienteRepetido(repetido) {
  return 'La persona con documento ' + repetido.numero + ' ya está registrada en el ' + repetido.equipo +
    ': ficha ' + repetido.codigo + ', visita del ' + fechaLegible(repetido.fecha) +
    (repetido.responsable ? ' (caracterizó ' + repetido.responsable + ')' : '') + '. ' +
    'No se guardó para no repetir al paciente. Si es la misma familia, descarte esta ficha; si algo cambió o falta, ' +
    'corrija la ficha ' + repetido.codigo + ' desde el Historial (o pídalo al líder del EBS). ' +
    'Si la persona está en esta ficha por error, quítela.';
}

function respuestaDePacienteRepetido(repetido) {
  const mensaje = mensajeDePacienteRepetido(repetido);
  return {
    error: mensaje,
    codigo: 'paciente_repetido',
    fichaRegistrada: repetido.codigo,
    total: 1,
    bloqueos: [{
      codigo: 'RN-063', ruta: repetido.ruta, campo: 'numeroId', severidad: 'bloqueo', mensaje: mensaje,
      recibido: repetido.numero
    }],
    advertencias: []
  };
}

module.exports = {
  DIAS_PACIENTE_REPETIDO,
  documentosDeLaFicha,
  pacienteRegistradoEnElEbs,
  mensajeDePacienteRepetido,
  respuestaDePacienteRepetido,
  SQL_PACIENTE_EN_EL_EBS
};
