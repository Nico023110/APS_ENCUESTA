/* =========================================================================
   Encuesta_APS — Traer la visita anterior: qué se trae y qué no (RN-233)
   -------------------------------------------------------------------------
   Al digitar en una ficha nueva el documento de una persona ya caracterizada
   (ítem 63), el formulario ofrece traer su visita más reciente, para que
   quien caracteriza sólo actualice lo que cambió (decisión del 2026-12-02).
   Este archivo decide qué viaja de esa visita al formulario, y lo usan las
   dos puntas para que no puedan diferir:

     - api/ficha_completa.js (acción «traer»): lo que queda en blanco ni
       siquiera sale del servidor;
     - traer_visita.js, en el teléfono, cuando la visita anterior está
       guardada en él (sin internet).

   QUÉ SE TRAE

     «Sólo esta persona»  su bloque de integrante, y la vivienda (secciones 2
                          y 3), de la que el formulario sólo llena lo que
                          todavía está en blanco;
     «Toda la visita»     la vivienda, las familias y sus integrantes.

   Sólo viaja lo que el formulario pregunta (campos_ficha.js, que sale del
   propio formulario) en esas secciones: nunca los códigos, la firma, la
   fecha, el plan de cuidado, los cálculos ni los metadatos de la otra ficha.
   Una pregunta nueva del formulario en esas secciones se trae; si no debe
   traerse, se agrega aquí a lo que queda en blanco.

   QUÉ QUEDA EN BLANCO, para preguntarlo o medirlo de nuevo

     lo de cada visita     consentimiento (1), situación inminente (2), EBS y
                           responsable (10 a 14), código (15), fecha (16),
                           NUV y códigos (25 y 26), personas presentes (29),
                           el cierre de la visita y el plan de cuidado;
     mediciones            92 a 99: peso, talla, cintura, IMC, clasificación,
                           signos de desnutrición y tensión arterial;
     violencias y salud    77 y 78, 105 a 109 (con el tabaco del anexo, que
     mental                detalla el 108) y el 54 de la familia, que también
                           pregunta por violencia, suicidio, consumo y
                           trastorno mental: RN-224.6 no deja verlos delante
                           de terceros, y la ficha se llena en la casa;
     orientación y género  67 a 69;
     lo que cambia entre   gestación (85), atenciones de la ruta materna (88),
     visitas               lactancia (91), urgencias y enfermedades del último
                           mes (A3.47 a A3.51) y la salud materna y perinatal
                           (5.4).

   Sin dependencias más allá de campos_ficha.js y cruce.js: sirve igual en el
   navegador y en el servidor.
   ========================================================================= */

(function (raiz) {
  'use strict';

  const EN_NODE = typeof module !== 'undefined' && Boolean(module.exports);

  function campos() {
    /* global CAMPOS_FICHA */
    if (EN_NODE) return require('./campos_ficha.js').CAMPOS_FICHA;
    return typeof CAMPOS_FICHA !== 'undefined' ? CAMPOS_FICHA : null;
  }

  function cruce() {
    return EN_NODE ? require('./cruce.js') : raiz.CRUCE;
  }

  /* De la sección 2.4 sólo lo del hogar: entorno (17), institución (18),
     cabeza de familia (19) y Jóvenes en Paz (20). Lo demás es la firma. */
  const DEL_HOGAR_EN_LA_2_4 = ['entornoAbordaje', 'nombreInstitucion', 'cabezaFamilia', 'jovenesEnPaz'];

  /* Lo de la vivienda que no es una pregunta pero hace falta para reponerla:
     la dirección viaja por partes, y sin coordenadas hay un motivo (RN-022). */
  const EXTRAS_DE_LA_VIVIENDA = ['direccionComponentes', 'motivoSinGeorreferenciacion'];

  /* Lo que queda en blanco dentro de las secciones que se traen. */
  const EN_BLANCO = {
    vivienda: [
      'departamento', 'municipio', 'comuna',               // fijos o derivados
      'nuv', 'idHogar', 'idFamilia',                       // los asigna el servidor
      'personasEnVivienda',                                 // 29: quienes están hoy
      'personasPorHabitacion'                               // 32: cálculo
    ],
    familia: [
      'idFamiliaBloque', 'codigoCf',                        // los asigna el servidor
      'situacionesRiesgo'                                   // 54: violencia, suicidio, consumo, salud mental
    ],
    integrante: [
      'edadCalculada',
      /* Mediciones, 92 a 99. */
      'peso', 'talla', 'circunferenciaCintura', 'imc', 'clasificacionAntropometrica', 'signosDesnutricion',
      'tensionSistolica', 'tensionDiastolica', 'clasificacionTension',
      /* Violencias, 77 y 78. */
      'sujetoEspecialProteccion', 'sujetoEspecialProteccionOtro', 'modalidadViolencia',
      /* Salud mental, 105 a 109, con el tabaco del anexo (detalle del 108). */
      'riesgosSaludMentalJoven', 'sintomatologiaDepresiva', 'ideacionSuicida', 'consumoSpa',
      'consumoTabaco', 'cigarrillosDiarios', 'aniosFumando', 'puntajeAssist', 'puntajeAudit', 'puntajeCrafft',
      /* Orientación sexual y género, 67 a 69. */
      'genero', 'autoidentificacionGenero', 'autoidentificacionGeneroOtro', 'orientacionSexual', 'orientacionSexualOtro',
      /* Lo que cambia entre visitas. */
      'gestacionActual', 'atencionesPendientesMaterno', 'lactanciaExclusiva',
      'urgenciasAccidente', 'enfermedadesUltimoMes', 'enfermedadesUltimoMesOtra', 'accionAfeccion', 'accionAfeccionOtra'
    ]
  };

  /* Secciones de la persona que quedan enteras en blanco: la salud materna y
     perinatal (5.4) es de cada gestación. */
  const SECCIONES_EN_BLANCO = ['5.4 '];

  /* Lo que se le dice a quien caracteriza, en el aviso del formulario. */
  const QUEDA_EN_BLANCO = 'Quedan en blanco, para preguntarlos o medirlos de nuevo: las mediciones, ' +
    'violencias y salud mental, orientación sexual y género, la gestación y lo del último mes, ' +
    'y lo de esta visita (personas presentes, fecha y plan de cuidado).';

  function seccionDe(campo) {
    return String(campo && campo.seccion || '');
  }

  function empiezaPor(texto, prefijos) {
    return prefijos.some(function (p) { return texto.indexOf(p) === 0; });
  }

  function unicos(lista) {
    return lista.filter(function (v, i) { return lista.indexOf(v) === i; });
  }

  let permitidosCalculados = null;

  /** Los campos que se traen de cada nivel (lista blanca). */
  function permitidos() {
    if (permitidosCalculados) return permitidosCalculados;
    const C = campos();
    if (!C) throw new Error('Falta campos_ficha.js');

    const vivienda = C.ficha.filter(function (c) {
      const s = seccionDe(c);
      const deLaVivienda = empiezaPor(s, ['2.2 ', '2.5 ', '3.']) || DEL_HOGAR_EN_LA_2_4.indexOf(c.campo) !== -1;
      return deLaVivienda && EN_BLANCO.vivienda.indexOf(c.campo) === -1;
    }).map(function (c) { return c.campo; }).concat(EXTRAS_DE_LA_VIVIENDA);

    const familia = C.familia.filter(function (c) {
      return EN_BLANCO.familia.indexOf(c.campo) === -1;
    }).map(function (c) { return c.campo; });

    const integrante = C.integrante.filter(function (c) {
      return EN_BLANCO.integrante.indexOf(c.campo) === -1 && !empiezaPor(seccionDe(c), SECCIONES_EN_BLANCO);
    }).map(function (c) { return c.campo; });

    permitidosCalculados = { vivienda: unicos(vivienda), familia: unicos(familia), integrante: unicos(integrante) };
    return permitidosCalculados;
  }

  function copiaDe(valor) {
    if (Array.isArray(valor)) return valor.map(copiaDe);
    if (valor && typeof valor === 'object') return JSON.parse(JSON.stringify(valor));
    return valor;
  }

  /* Sólo las claves permitidas y con algo: lo vacío no se trae. */
  function tomar(objeto, claves) {
    const salida = {};
    if (!objeto || typeof objeto !== 'object') return salida;
    claves.forEach(function (clave) {
      if (!Object.prototype.hasOwnProperty.call(objeto, clave)) return;
      const valor = objeto[clave];
      if (valor === null || valor === undefined || valor === '') return;
      if (Array.isArray(valor) && valor.length === 0) return;
      salida[clave] = copiaDe(valor);
    });
    return salida;
  }

  /** Dónde está la persona en la ficha: { familia, integrante } o null. */
  function encontrarPersona(encuesta, documento) {
    const C = cruce();
    const buscado = C.documentoDeCruce(documento);
    if (!buscado || !encuesta) return null;
    const familias = Array.isArray(encuesta.familias) ? encuesta.familias : [];
    for (let fi = 0; fi < familias.length; fi++) {
      const integrantes = familias[fi] && Array.isArray(familias[fi].integrantes) ? familias[fi].integrantes : [];
      for (let ii = 0; ii < integrantes.length; ii++) {
        if (integrantes[ii] && C.documentoDeCruce(integrantes[ii].numeroId) === buscado) {
          return { familia: fi, integrante: ii };
        }
      }
    }
    return null;
  }

  /**
   * Lo que se trae de una ficha para la persona de ese documento.
   * @param alcance 'persona' (la persona y la vivienda) o 'visita' (todo).
   * @returns null si la persona no está en la ficha; si no,
   *   { alcance, posicion: {familia, integrante}, vivienda, integrante,
   *     familias (sólo con 'visita') }
   */
  function extraer(encuesta, documento, alcance) {
    if (alcance !== 'persona' && alcance !== 'visita') return null;
    const posicion = encontrarPersona(encuesta, documento);
    if (!posicion) return null;

    const p = permitidos();
    const familias = encuesta.familias;
    const datos = {
      alcance: alcance,
      posicion: posicion,
      vivienda: tomar(encuesta, p.vivienda),
      integrante: tomar(familias[posicion.familia].integrantes[posicion.integrante], p.integrante)
    };
    if (alcance === 'visita') {
      datos.familias = familias.map(function (familia) {
        return Object.assign(tomar(familia, p.familia), {
          integrantes: (familia && Array.isArray(familia.integrantes) ? familia.integrantes : [])
            .map(function (integrante) { return tomar(integrante, p.integrante); })
        });
      });
    }
    return datos;
  }

  /* Qué visita es más reciente: la fecha de la visita y, a igual fecha, el
     instante en que se diligenció. */
  function compararVisitas(a, b) {
    const fa = String(a && a.fechaDiligenciamiento || '');
    const fb = String(b && b.fechaDiligenciamiento || '');
    if (fa !== fb) return fa < fb ? -1 : 1;
    const ra = String(a && a.fechaRegistro || '');
    const rb = String(b && b.fechaRegistro || '');
    if (ra === rb) return 0;
    return ra < rb ? -1 : 1;
  }

  /** La ficha más reciente de la lista donde está la persona, o null. */
  function masRecienteCon(fichas, documento) {
    let mejor = null;
    (Array.isArray(fichas) ? fichas : []).forEach(function (ficha) {
      if (!ficha || !encontrarPersona(ficha, documento)) return;
      if (!mejor || compararVisitas(ficha, mejor) > 0) mejor = ficha;
    });
    return mejor;
  }

  const VISITA_ANTERIOR = {
    extraer: extraer,
    encontrarPersona: encontrarPersona,
    masRecienteCon: masRecienteCon,
    compararVisitas: compararVisitas,
    permitidos: permitidos,
    EN_BLANCO: EN_BLANCO,
    SECCIONES_EN_BLANCO: SECCIONES_EN_BLANCO,
    QUEDA_EN_BLANCO: QUEDA_EN_BLANCO
  };

  if (EN_NODE) module.exports = VISITA_ANTERIOR;
  else raiz.VISITA_ANTERIOR = VISITA_ANTERIOR;
})(typeof window !== 'undefined' ? window : this);
