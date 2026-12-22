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
   sólo se le dice que no capita si están cargadas las de todas las EAPB
   obligatorias; si falta alguna, la respuesta dice cuáles, porque la persona
   puede ser de ahí. Mallamas y AIC no son obligatorias (21/12/2026): no
   tienen población capitada con la Red, así que su base no se espera; si
   llega, se carga y se busca en ella como en las demás.

   Cada consulta queda en aud.evento (consulta_sensible), y hay un tope por
   persona para que nadie recorra la base a fuerza de consultas.
   ========================================================================= */

'use strict';

const path = require('path');
const CRUCE = require(path.join(__dirname, '..', 'cruce.js'));

const TOPE_CONSULTAS = 40;        // por persona
const VENTANA_TOPE_MIN = 10;      // en estos minutos

const ENTIDAD_AUDITORIA = 'poblacion_capitada';

/* Las EAPB cuya base se puede cargar y los regímenes que trae la base de
   cada una (S subsidiado, C contributivo, N: la base no lo dice).
   `obligatoria`: su base se espera cada mes y, mientras falte, a quien no
   aparece no se le dice «no capita» y se avisa en pantalla. Mallamas y AIC
   no tienen población capitada con la Red (21/12/2026): si no hay base suya
   no se dice nada, y en el reporte por EAPB cuentan como una EAPB sin
   contrato; si llega, se usa.
   `nits`: con qué NIT está cada una en el catálogo de EAPB de las fichas
   (cat.eapb, ítem 76), para el reporte por EAPB de Inicio. Coosalud tiene
   dos: la EPS S.A. y la antigua ESS. */
const EAPB = [
  { codigo: 'EMSSANAR', nombre: 'Emssanar', regimenes: ['S', 'C'], obligatoria: true, nits: ['814000337'] },
  { codigo: 'SOS', nombre: 'SOS', regimenes: ['S', 'C'], obligatoria: true, nits: ['805001157'] },
  { codigo: 'MALLAMAS', nombre: 'Mallamas', regimenes: ['S', 'C'], obligatoria: false, nits: ['837000084'] },
  { codigo: 'NUEVA_EPS', nombre: 'Nueva EPS', regimenes: ['N'], obligatoria: true, nits: ['900156264'] },
  { codigo: 'COOSALUD', nombre: 'Coosalud', regimenes: ['S', 'C'], obligatoria: true, nits: ['900226715', '800249241'] },
  { codigo: 'ASMET_SALUD', nombre: 'Asmet Salud', regimenes: ['S'], obligatoria: true, nits: ['817000248'] },
  { codigo: 'AIC', nombre: 'AIC', regimenes: ['S', 'C'], obligatoria: false, nits: ['817001773'] }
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
 * Las EAPB con lo que hay y lo que falta de cada una. Las no obligatorias
 * sólo van si tienen base, y de ellas nunca falta nada.
 * @param {{eapb:string, regimen:string, mes:string, mes_actual:string}[]} filas
 * @returns {{mesActual:string|null, completas:boolean, eapbs:object[]}} por
 *   cada EAPB: nombre, bases [{regimen, mes}] y faltan (regímenes sin base).
 */
function resumirBases(filas) {
  const eapbs = EAPB.map(function (e) {
    const propias = filas.filter(function (f) { return f.eapb === e.codigo; });
    if (!e.obligatoria && !propias.length) return null;
    const tiene = propias.map(function (f) { return f.regimen; });
    return {
      eapb: e.codigo,
      nombre: e.nombre,
      bases: propias.map(function (f) { return { regimen: REGIMENES[f.regimen] || null, mes: f.mes }; }),
      faltan: !e.obligatoria ? [] : e.regimenes.filter(function (r) { return tiene.indexOf(r) < 0; })
        .map(function (r) { return REGIMENES[r] || null; })
    };
  }).filter(Boolean);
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

/* ---------- Población caracterizada por EAPB (RN-234) ----------

   En Inicio: de las personas caracterizadas en las fichas que ve quien
   consulta, cuántas son de cada EAPB (ítem 76) y cuántas de ellas están en
   la población capitada con la Red. Sólo cuentas: ningún documento sale de
   la base. Es la única vez que las fichas se cruzan con el esquema cap
   (decisión del 04/12/2026).

   Como en la consulta por documento, no aparecer en la base no siempre es
   «no capita»: si falta la base de su EAPB o de su régimen, la persona
   queda «por confirmar». De una EAPB sin contrato de capitación con la Red
   (Sura, Sanitas…) nadie capita, salvo quien aparezca en la base de otra:
   la EAPB de la ficha puede haber cambiado. Una EAPB que no es obligatoria
   (Mallamas, AIC) cuenta como sin contrato mientras no haya base suya; con
   base, quien no aparece no capita: nunca queda «por confirmar». */

/* El nombre con que se conoce cada EAPB sin contrato, por NIT. Las que no
   están aquí se nombran por el catálogo. */
const NOMBRES_CORTOS = {
  '800088702': 'Sura', '800251440': 'Sanitas', '890303093': 'Comfenalco Valle', '800130907': 'Salud Total',
  '805000427': 'Coomeva', '830039670': 'Sanidad Militar', '830041314': 'Sanidad de la Policía',
  '811004055': 'Emdisalud', '860066942': 'Compensar', '830003564': 'Famisanar', '899999068': 'Ecopetrol',
  '860525148': 'Fiduprevisora (magisterio)', '890399010': 'Universidad del Valle', '900914254': 'Salud Mía',
  '830113831': 'Aliansalud', '806008394': 'Mutual Ser', '901543761': 'Familiar de Colombia', '860013570': 'Cafam',
  '900604350': 'Savia Salud', '900298372': 'Capital Salud', '800140949': 'Cafesalud', '800250119': 'Saludcoop',
  '830009783': 'Cruz Blanca', '830074184': 'Salud Vida', '830074185': 'Salud Vida', '804002105': 'Comparta',
  '832000760': 'Ecoopsos', '899999107': 'Convida', '891280008': 'Comfamiliar Nariño', '900074992': 'Golden Group',
  '899999026': 'Caprecom', '891856000': 'Capresoca', '824001398': 'Dusakawi', '812002376': 'Manexka',
  '809008362': 'Pijaos Salud', '839000495': 'Anas Wayuu', '891600091': 'Comfachocó', '860045904': 'Comfacundi',
  '800112806': 'Ferrocarriles Nacionales', '890102044': 'Cajacopi', '891080005': 'Comfacor', '892115006': 'Comfaguajira',
  '890500516': 'Comfanorte', '890500675': 'Comfaoriente', '891800213': 'Comfaboy', '8909008419': 'Comfama',
  '890480110': 'Comfamiliar Cartagena', '891180008': 'Comfamiliar Huila', '900048962': 'Comfasucre'
};

const LETRA_REGIMEN = { subsidiado: 'S', contributivo: 'C' };

/* Para las que no tienen nombre corto: lo que va antes del guion, en
   mayúscula inicial. «CAJA DE COMPENSACION FAMILIAR DE CORDOBA» → «Caja de
   Compensacion Familiar de Cordoba». */
function nombreLegible(nombre) {
  const menores = ['de', 'del', 'la', 'las', 'los', 'y', 'e', 'en'];
  const principal = String(nombre || '').split(' - ')[0];
  return principal.trim().toLowerCase().split(/\s+/).map(function (palabra, i) {
    if (i > 0 && menores.indexOf(palabra) !== -1) return palabra;
    return palabra.charAt(0).toUpperCase() + palabra.slice(1);
  }).join(' ');
}

/* La entidad de una EAPB del ítem 76, como la agrupa el reporte por EAPB:
   por NIT (una entidad tiene un código por régimen, y Coosalud dos NIT),
   con su nombre corto. `nit`: el de cat.eapb, o el código si el catálogo no
   lo tiene; vacío si la persona no está afiliada. La clave es estable para
   filtrar (api/_fichas_pdf.js): el código de las EAPB de la lista, o el NIT. */
function entidadDeEapb(nit, nombreCatalogo) {
  if (!nit) return { clave: 'SIN_AFILIACION', nombre: 'Sin afiliación' };
  const n = String(nit);
  const propia = EAPB.find(function (e) { return e.nits.indexOf(n) !== -1; });
  if (propia) return { clave: propia.codigo, nombre: propia.nombre };
  return {
    clave: n.replace(/[^A-Za-z0-9]/g, '').slice(0, 30) || 'OTRA',
    nombre: NOMBRES_CORTOS[n] || nombreLegible(nombreCatalogo) || 'EAPB ' + n
  };
}

/* La última visita de cada vivienda de las fichas del alcance —como el
   tablero y el Inicio—, y de cada persona su integrante más reciente. Por
   EAPB (agrupada por NIT: una entidad tiene un código por régimen) y
   régimen: cuántas personas y cuántas están en alguna base capitada. El
   documento se normaliza como CRUCE.documentoDeCruce para buscarlo en
   cap.afiliado. $1: los EBS del alcance, o NULL si ve todas. */
const SQL_POR_EAPB = `
  WITH sel AS (
    SELECT DISTINCT ON (f.hogar_id) f.id, f.fecha_diligenciamiento, f.capturada_en
      FROM aps.ficha f
     WHERE f.consentimiento
       AND f.estado <> 'rechazada_sin_consentimiento'
       AND ($1::bigint[] IS NULL OR f.equipo_salud_id = ANY($1::bigint[]))
     ORDER BY f.hogar_id, f.fecha_diligenciamiento DESC, f.capturada_en DESC, f.id DESC
  ), per AS (
    SELECT DISTINCT ON (i.persona_id)
           i.eapb_codigo, i.regimen_afiliacion,
           upper(regexp_replace(p.numero_id, '[^A-Za-z0-9]', '', 'g')) AS documento
      FROM aps.integrante i
      JOIN aps.familia_ficha ff ON ff.id = i.familia_ficha_id
      JOIN sel ON sel.id = ff.ficha_id
      JOIN aps.persona p ON p.id = i.persona_id
     ORDER BY i.persona_id, sel.fecha_diligenciamiento DESC, sel.capturada_en DESC, sel.id DESC
  )
  SELECT CASE WHEN per.eapb_codigo IS NULL THEN NULL ELSE coalesce(e.nit, per.eapb_codigo) END AS nit,
         min(e.nombre) AS nombre,
         per.regimen_afiliacion AS regimen,
         count(*)::int AS personas,
         count(*) FILTER (WHERE EXISTS (SELECT 1 FROM cap.afiliado a WHERE a.numero_id = per.documento))::int AS capitan
    FROM per
    LEFT JOIN cat.eapb e ON e.codigo = per.eapb_codigo
   GROUP BY 1, per.regimen_afiliacion`;

/**
 * Agrupa por EAPB lo que cuenta SQL_POR_EAPB y decide, con las bases que hay,
 * qué es «no capita» y qué está «por confirmar».
 * @param {{nit:string|null, nombre:string|null, regimen:string|null, personas:number, capitan:number}[]} filas
 * @param {{eapb:string, regimen:string, mes:string}[]} bases las de cap.base
 * @returns {object} totales y una fila por EAPB, de más a menos personas
 *   (sin afiliación al final). tipo: capitada | sin_contrato |
 *   sin_afiliacion; estado de una capitada: con_base | parcial | sin_base.
 */
function resumirPorEapb(filas, bases) {
  const cargadas = new Set((bases || []).map(function (b) { return b.eapb + ':' + b.regimen; }));
  const grupos = new Map();

  (filas || []).forEach(function (f) {
    const personas = Math.max(0, Number(f.personas) || 0);
    const capitan = Math.min(personas, Math.max(0, Number(f.capitan) || 0));
    if (!personas) return;
    const nit = f.nit ? String(f.nit) : null;
    const propia = nit ? EAPB.find(function (e) { return e.nits.indexOf(nit) !== -1; }) : null;
    const conBase = propia && (bases || []).some(function (b) { return b.eapb === propia.codigo; });
    const capitada = propia && (propia.obligatoria || conBase) ? propia : null;

    let clave, nombre, tipo;
    if (!nit) { clave = 'sin_afiliacion'; nombre = 'Sin afiliación'; tipo = 'sin_afiliacion'; }
    else if (capitada) { clave = capitada.codigo; nombre = capitada.nombre; tipo = 'capitada'; }
    else {
      nombre = entidadDeEapb(nit, f.nombre).nombre;
      clave = 'otra:' + nombre;
      tipo = 'sin_contrato';
    }

    const g = grupos.get(clave) ||
      { nombre: nombre, tipo: tipo, eapb: capitada, personas: 0, capitan: 0, noCapitan: 0, porConfirmar: 0, faltan: [] };
    g.personas += personas;
    g.capitan += capitan;
    const resto = personas - capitan;

    if (capitada) {
      const letra = LETRA_REGIMEN[f.regimen] || null;
      const tiene = function (r) { return cargadas.has(capitada.codigo + ':' + r); };
      /* La base sin régimen (Nueva EPS) cubre a todos; un régimen especial
         o de excepción, cualquier base que haya de esa EAPB. */
      const cubierta = !capitada.obligatoria || tiene('N') || (letra ? tiene(letra) : capitada.regimenes.some(tiene));
      if (cubierta) g.noCapitan += resto;
      else {
        g.porConfirmar += resto;
        const falta = letra ? REGIMENES[letra] : null;
        if (resto && falta && g.faltan.indexOf(falta) === -1) g.faltan.push(falta);
      }
    } else {
      g.noCapitan += resto;
    }
    grupos.set(clave, g);
  });

  const eapbs = Array.from(grupos.values()).map(function (g) {
    const fila = {
      nombre: g.nombre, tipo: g.tipo, personas: g.personas,
      capitan: g.capitan, noCapitan: g.noCapitan, porConfirmar: g.porConfirmar
    };
    if (g.eapb) {
      const propias = (bases || []).filter(function (b) { return b.eapb === g.eapb.codigo; });
      fila.mes = propias.map(function (b) { return b.mes; }).sort()[0] || null;
      fila.estado = !g.porConfirmar ? 'con_base' : propias.length ? 'parcial' : 'sin_base';
      fila.faltan = fila.estado === 'parcial' ? g.faltan : [];
    }
    return fila;
  }).sort(function (a, b) {
    return (a.tipo === 'sin_afiliacion') - (b.tipo === 'sin_afiliacion') ||
      b.personas - a.personas || a.nombre.localeCompare(b.nombre, 'es');
  });

  const suma = function (campo) { return eapbs.reduce(function (t, e) { return t + e[campo]; }, 0); };
  const meses = (bases || []).map(function (b) { return b.mes; }).sort();
  return {
    personas: suma('personas'),
    capitan: suma('capitan'),
    noCapitan: suma('noCapitan'),
    porConfirmar: suma('porConfirmar'),
    mesBases: meses.length ? meses[meses.length - 1] : null,
    eapbs: eapbs
  };
}

/** @param equipos los EBS del alcance de quien consulta, o null si ve todas. */
async function consultarPorEapb(db, equipos) {
  const [filas, bases] = await Promise.all([
    db.query(SQL_POR_EAPB, [equipos]),
    leerBases(db)
  ]);
  return resumirPorEapb(filas.rows, bases);
}

module.exports = {
  EAPB, REGIMENES, TOPE_CONSULTAS, ErrorDeConsulta,
  prepararConsulta, resumirBases, consultarBases, consultar,
  resumirPorEapb, consultarPorEapb, nombreLegible, entidadDeEapb
};
