/* =========================================================================
   APS APP — Respuestas del instrumento 2025 en los catálogos de la ficha
   -------------------------------------------------------------------------
   La base 2025 – primer semestre 2026 (bd/cargar_base_previa.js) viene de la
   herramienta anterior: «2- Mujer», «1- Subsidiado», «ESS118-EMSSANAR E.S.S.».
   Para traer esos datos a una ficha nueva (RN-233) hay que escribirlos como
   los guarda la ficha: «mujer», «subsidiado», «ESS118».

   Se traduce por el texto de la respuesta, no por su número: la numeración
   del instrumento 2025 no siempre coincide con la de la ficha (en el agua,
   «11- Aguas lluvias» es la 12 de la ficha) y hay filas con el número
   cambiado («5- Subsidiado»). Lo que no tiene una respuesta equivalente
   queda vacío, para preguntarlo en la visita:
     - «Otro» donde la ficha no lo tiene o pide ¿cuál?;
     - el techo de fibrocemento (la ficha pregunta si tiene asbesto);
     - «Negro(a) Mulato(a) Afrocolombiano(a)» (la ficha separa negro y
       afrocolombiano);
     - «Río, quebrada, manantial o nacimiento» (la ficha los separa).
   ========================================================================= */

'use strict';

function normal(texto) {
  return String(texto === null || texto === undefined ? '' : texto)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/ /g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}

/* «2- Básica Primaria;» → «basica primaria». */
function sinCodigo(texto) {
  return normal(texto).replace(/;$/, '').replace(/^\d{1,2}\s*-\s*/, '').trim();
}

const SEXO = { hombre: 'hombre', mujer: 'mujer', indeterminado: 'intersexual' };

const ROL = {
  'jefe(a) de familia': 'responsable_economico', 'conyuge o companero(a)': 'conyuge', 'hijo(a)': 'hijo',
  'hermano(a)': 'hermano', 'padre o madre': 'padre_madre', otros: 'otros'
};

const NIVEL = {
  preescolar: 'preescolar', 'basica primaria': 'basica_primaria', 'basica secundaria': 'basica_secundaria',
  'media academica o clasica': 'media_academica', 'media tecnica (bachillerato tecnico)': 'media_tecnica',
  normalista: 'normalista', 'tecnica profesional': 'tecnica_profesional', tecnologica: 'tecnologica',
  profesional: 'profesional', especializacion: 'especializacion', maestria: 'maestria', doctorado: 'doctorado',
  ninguno: 'ninguno'
};

const REGIMEN = {
  subsidiado: 'subsidiado', contributivo: 'contributivo', contibutivo: 'contributivo', especial: 'especial',
  excepcion: 'excepcion', 'no afiliado': 'no_afiliado'
};

const ETNIA = {
  indigena: 'indigena', 'rom(gitano)': 'rrom', 'raizal(archipielago de san andres y providencia)': 'raizal',
  'palanquero de san basilio': 'palenquero', 'ninguna de las anteriores': 'ninguna'
};

const DISCAPACIDAD = {
  fisica: 'fisica', auditiva: 'auditiva', visual: 'visual', sordoceguera: 'sordoceguera', intelectual: 'intelectual',
  'psicosocial (mental)': 'psicosocial', multiple: 'multiple', ninguna: 'sin_discapacidad'
};

const ESTRATO = {
  'bajo-bajo': 'bajo_bajo', bajo: 'bajo', 'medio-bajo': 'medio_bajo', medio: 'medio', 'medio-alto': 'medio_alto', alto: 'alto'
};

const TIPO_FAMILIA = {
  'nuclear biparental': 'nuclear_biparental', 'nuclear monoparental': 'nuclear_monoparental',
  'extenso biparental': 'extenso_biparental', 'extenso monoparental': 'extenso_monoparental',
  'compuesto biparental': 'compuesto_biparental', 'compuesto monoparental': 'compuesto_monoparental',
  unipersonal: 'unipersonal'
};

const TIPO_VIVIENDA = {
  casa: 'casa', apartamento: 'apartamento', 'pieza/ cuarto en inquilinato': 'cuarto', 'casa indigena': 'tradicional_indigena',
  carpa: 'carpa', contenedor: 'contenedor', 'refugio natural': 'refugio_natural'
};

const TECHO = {
  concreto: 'concreto', 'tejas de barro': 'tejas_barro', zinc: 'zinc', 'palma o paja': 'palma_paja', plastico: 'plastico',
  'desechos (carton, lata, tela, sacos, etc)': 'desechos'
};

const AGUA = {
  'acueducto administrado por empresa prestadora (esp)': 'acueducto_esp', 'agua embotellada o en bolsa': 'agua_embotellada',
  'acueducto veredal o comunitario': 'acueducto_veredal', 'pila publica': 'pila_publica', 'carro tanque': 'carro_tanque',
  'abasto con distribucion comunitaria': 'distribucion_comunitaria', 'pozo con bomba': 'pozo_con_bomba',
  'pozo sin bomba, aljibe, jaguey o barreno': 'pozo_sin_bomba', 'aguas lluvias': 'aguas_lluvias', aguatero: 'aguatero'
};

const EXCRETAS = {
  'sanitario conectado al alcantarillado': 'alcantarillado', 'sanitario y letrina': 'letrina',
  'sanitario conectado a pozo septico': 'pozo_septico', 'sanitario ecologico seco': 'ecologico_seco',
  'sanitario sin conexion': 'sin_conexion', 'sanitario con disposicion a fuente hidrica': 'fuente_hidrica',
  'campo abierto': 'campo_abierto'
};

const AGUAS_RESIDUALES = {
  alcantarillado: 'alcantarillado', 'pozo septico': 'pozo_septico', 'campo de oxidacion': 'campo_oxidacion',
  biofiltro: 'biofiltro', 'fuente hidrica': 'fuente_hidrica', 'campo abierto': 'campo_abierto'
};

const RESIDUOS = {
  'recoleccion por parte del servicio de aseo distrital o municipal': 'servicio_aseo', enterramiento: 'enterramiento',
  'quema a campo abierto': 'quema', 'disposicion en fuentes de agua cercana': 'fuentes_agua',
  'disposicion a campo abierto': 'campo_abierto'
};

function una(tabla) {
  return function (texto) {
    const clave = sinCodigo(texto);
    return Object.prototype.hasOwnProperty.call(tabla, clave) ? tabla[clave] : null;
  };
}

/* Selección múltiple: «1- Acueducto…;2- Agua embotellada…;». Lo que no se
   reconoce se deja; si nada se reconoce, vacía. */
function varias(tabla) {
  const leer = una(tabla);
  return function (texto) {
    const lista = String(texto === null || texto === undefined ? '' : texto).split(';')
      .map(leer).filter(Boolean)
      .filter(function (v, i, todos) { return todos.indexOf(v) === i; });
    return lista.length ? lista : null;
  };
}

/* «CC-Cédula de Ciudadanía» → CC; el certificado de nacido vivo es NV en la ficha. */
function tipoDeDocumento(texto) {
  const m = /^\s*([A-Za-z]{2})\s*-/.exec(String(texto || ''));
  if (!m) return null;
  const codigo = m[1].toUpperCase();
  return codigo === 'CN' ? 'NV' : codigo;
}

/* «ESS118-EMSSANAR E.S.S.» → ESS118. Si no es un código, vacía: la lista de la
   ficha sólo admite los que tiene. */
function eapb(texto) {
  const m = /^\s*([A-Z]{3}[A-Z0-9]{3})\s*-/.exec(String(texto || '').toUpperCase());
  return m ? m[1] : null;
}

/* «9629- Otras ocupaciones…» → 9629 (CIUO de cuatro dígitos). */
function ocupacion(texto) {
  const m = /^\s*(\d{3,4})\s*-/.exec(String(texto || ''));
  return m ? m[1].padStart(4, '0') : null;
}

/* Un número de teléfono de 7 a 10 dígitos; lo demás no es un teléfono. */
function telefono(texto) {
  const digitos = String(texto === null || texto === undefined ? '' : texto).replace(/\.0+$/, '').replace(/\D/g, '');
  return digitos.length >= 7 && digitos.length <= 10 ? digitos : null;
}

/* Un entero razonable (hogares, cuartos, personas de la familia). */
function entero(texto, maximo) {
  const n = Number(String(texto === null || texto === undefined ? '' : texto).trim());
  return Number.isInteger(n) && n >= 1 && n <= (maximo || 99) ? n : null;
}

module.exports = {
  sexo: una(SEXO),
  rolFamiliar: una(ROL),
  nivelEducativo: una(NIVEL),
  regimenAfiliacion: una(REGIMEN),
  pertenenciaEtnica: una(ETNIA),
  discapacidad: varias(DISCAPACIDAD),
  estrato: una(ESTRATO),
  tipoFamilia: una(TIPO_FAMILIA),
  tipoVivienda: una(TIPO_VIVIENDA),
  materialTecho: una(TECHO),
  fuenteAgua: varias(AGUA),
  disposicionExcretas: varias(EXCRETAS),
  aguasResiduales: varias(AGUAS_RESIDUALES),
  residuosSolidos: varias(RESIDUOS),
  tipoDeDocumento: tipoDeDocumento,
  eapb: eapb,
  ocupacion: ocupacion,
  telefono: telefono,
  entero: entero
};
