/* =========================================================================
   Encuesta_APS — ¿Capita con la Red Ladera? (RN-231)
   -------------------------------------------------------------------------
   Con el número de documento, dice si la persona está en la población
   capitada que las EAPB le reportan a la E.S.E. (esquema cap,
   bd/23_poblacion_capitada.sql): en qué EAPB, con qué régimen y según la
   base de qué mes. Nunca nombres ni otros datos: la base no los tiene.

   NO ESTAR NO SIEMPRE ES «NO CAPITA»

   Las bases no llegan todas a la vez: en noviembre de 2026 sólo habían
   llegado las de Emssanar, SOS y Mallamas contributivo. A quien no aparece
   sólo se le dice que no capita si están cargadas las de todas las EAPB; si
   falta alguna, la respuesta dice cuáles, porque la persona puede ser de
   ahí.

   Cada consulta queda en aud.evento (consulta_sensible), y hay un tope por
   persona para que nadie recorra la base a fuerza de consultas.
   ========================================================================= */

'use strict';

const path = require('path');
const CRUCE = require(path.join(__dirname, '..', 'cruce.js'));

const TOPE_CONSULTAS = 40;        // por persona
const VENTANA_TOPE_MIN = 10;      // en estos minutos

const ENTIDAD_AUDITORIA = 'poblacion_capitada';

/* Las EAPB con población capitada en la E.S.E. y los regímenes que trae la
   base de cada una (S subsidiado, C contributivo, N: la base no lo dice). Es
   lo que se espera tener: lo que falte se avisa en pantalla. */
const EAPB = [
  { codigo: 'EMSSANAR', nombre: 'Emssanar', regimenes: ['S', 'C'] },
  { codigo: 'SOS', nombre: 'SOS', regimenes: ['S', 'C'] },
  { codigo: 'MALLAMAS', nombre: 'Mallamas', regimenes: ['S', 'C'] },
  { codigo: 'NUEVA_EPS', nombre: 'Nueva EPS', regimenes: ['N'] },
  { codigo: 'COOSALUD', nombre: 'Coosalud', regimenes: ['S', 'C'] },
  { codigo: 'ASMET_SALUD', nombre: 'Asmet Salud', regimenes: ['S'] },
  { codigo: 'AIC', nombre: 'AIC', regimenes: ['S', 'C'] }
];

const REGIMENES = { S: 'Subsidiado', C: 'Contributivo', N: null };

class ErrorDeConsulta extends Error {
  constructor(mensaje, codigo) {
    super(mensaje);
    this.codigo = codigo;
  }
}

function nombreDeEapb(codigo) {
  const eapb = EAPB.find(function (e) { return e.codigo === codigo; });
  return eapb ? eapb.nombre : codigo;
}

/** @throws ErrorDeConsulta si el documento no sirve para buscar. */
function prepararConsulta(cuerpo) {
  const documento = CRUCE.documentoDeCruce(cuerpo && cuerpo.documento);
  if (!documento) {
    throw new ErrorDeConsulta('Escriba el número de documento completo, sin puntos (5 caracteres o más).', 'documento');
  }
  return documento;
}

/* ---------- Qué bases hay ---------- */

async function leerBases(db) {
  return (await db.query(`
    SELECT eapb, regimen, to_char(mes, 'YYYY-MM') AS mes,
           to_char(now() AT TIME ZONE 'America/Bogota', 'YYYY-MM') AS mes_actual
      FROM cap.base
     ORDER BY eapb, regimen
  `)).rows;
}

/**
 * Las EAPB con lo que hay y lo que falta de cada una.
 * @param {{eapb:string, regimen:string, mes:string, mes_actual:string}[]} filas
 * @returns {{mesActual:string|null, completas:boolean, eapbs:object[]}} por
 *   cada EAPB: nombre, bases [{regimen, mes}] y faltan (regímenes sin base).
 */
function resumirBases(filas) {
  const eapbs = EAPB.map(function (e) {
    const propias = filas.filter(function (f) { return f.eapb === e.codigo; });
    const tiene = propias.map(function (f) { return f.regimen; });
    return {
      eapb: e.codigo,
      nombre: e.nombre,
      bases: propias.map(function (f) { return { regimen: REGIMENES[f.regimen] || null, mes: f.mes }; }),
      faltan: e.regimenes.filter(function (r) { return tiene.indexOf(r) < 0; })
        .map(function (r) { return REGIMENES[r] || null; })
    };
  });
  return {
    mesActual: filas.length ? filas[0].mes_actual : null,
    completas: eapbs.every(function (e) { return e.faltan.length === 0; }),
    eapbs: eapbs
  };
}

async function consultarBases(db) {
  return resumirBases(await leerBases(db));
}

/* ---------- Consultar a una persona ---------- */

/* El tope y el registro van en una sola ida y vuelta: cuenta lo de la
   ventana y, si cabe, anota esta consulta. */
async function anotarConsulta(db, usuario, documento) {
  const r = (await db.query(`
    WITH recientes AS (
      SELECT count(*) AS n FROM aud.evento
       WHERE funcionario_id = $1 AND entidad = $2
         AND ocurrido_en > now() - ($3 || ' minutes')::interval
    ), anotada AS (
      INSERT INTO aud.evento (entidad, tipo, campo, valor_nuevo, funcionario_id)
      SELECT $2, 'consulta_sensible', 'consultar_documento', $4, $1
       WHERE (SELECT n FROM recientes) < $5
      RETURNING id
    )
    SELECT (SELECT count(*) FROM anotada) AS anotada
  `, [usuario.funcionarioId, ENTIDAD_AUDITORIA, String(VENTANA_TOPE_MIN), documento, TOPE_CONSULTAS])).rows[0];
  return Number(r.anotada) > 0;
}

async function buscarAfiliado(db, documento) {
  return (await db.query(`
    SELECT b.eapb, b.regimen, to_char(b.mes, 'YYYY-MM') AS mes, a.tipo_id, a.novedad
      FROM cap.afiliado a
      JOIN cap.base b ON b.id = a.base_id
     WHERE a.numero_id = $1
     ORDER BY b.mes DESC, b.eapb, b.regimen, a.tipo_id
  `, [documento])).rows;
}

/**
 * @returns {Promise<object>} lo que va al navegador: capita ('si', 'no' o
 *   'sin_confirmar' si no aparece pero faltan bases), dónde aparece y qué
 *   bases hay.
 * @throws ErrorDeConsulta (codigo 'tope' si pasó el tope).
 */
async function consultar(db, usuario, cuerpo) {
  const documento = prepararConsulta(cuerpo);
  const permitida = await anotarConsulta(db, usuario, documento);
  if (!permitida) {
    throw new ErrorDeConsulta('Hizo muchas consultas seguidas. Espere unos minutos y vuelva a intentarlo.', 'tope');
  }
  const [filas, bases] = await Promise.all([buscarAfiliado(db, documento), consultarBases(db)]);
  return {
    documento: documento,
    capita: filas.length ? 'si' : (bases.completas ? 'no' : 'sin_confirmar'),
    afiliaciones: filas.map(function (f) {
      return {
        eapb: nombreDeEapb(f.eapb),
        regimen: REGIMENES[f.regimen] || null,
        mes: f.mes,
        tipoDocumento: f.tipo_id,
        novedad: f.novedad || null
      };
    }),
    bases: bases
  };
}

module.exports = {
  EAPB, REGIMENES, TOPE_CONSULTAS, ErrorDeConsulta,
  prepararConsulta, resumirBases, consultarBases, consultar
};
