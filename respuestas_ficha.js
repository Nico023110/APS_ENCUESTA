/* =========================================================================
   Encuesta_APS — Las respuestas de la ficha, en palabras
   -------------------------------------------------------------------------
   La ficha guarda códigos ('nuclear_biparental', 'T48', '5223'); lo que se
   entrega a una persona —el Excel (api/_excel_fichas.js) y la ficha impresa
   (imprimir_ficha.js)— los escribe. Esta traducción vivía dentro del Excel,
   en el servidor; aquí la usan los dos y dicen exactamente lo mismo.

   Recibe el entorno en lugar de tomarlo del aire, porque en el navegador los
   catálogos son constantes de otros <script> y en el servidor viven en el
   contexto del motor de reglas:

     m                las funciones y listas que no son un catálogo simple:
                      etiquetaTerritorio, buscarMicroterritorio,
                      etiquetaMicroterritorio, comunaDeTerritorio,
                      calcularEdad, describirEdad, CAT_DEPARTAMENTO,
                      CAT_MUNICIPIO y CAT_OCUPACION_CIUO
     buscarCatalogo   nombre del catálogo → su lista de opciones, o null

   Sin DOM y sin base: se prueba sola.
   ========================================================================= */

'use strict';

function respuestaVacia(v) {
  return v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
}

function crearTraductorDeRespuestas(m, buscarCatalogo) {
  const cache = {};

  function catalogo(nombre) {
    if (!nombre) return null;
    if (cache[nombre] !== undefined) return cache[nombre];
    const lista = buscarCatalogo(nombre);
    cache[nombre] = Array.isArray(lista) ? lista : null;
    return cache[nombre];
  }

  function etiqueta(nombreCatalogo, valor) {
    const lista = catalogo(nombreCatalogo);
    if (!lista) return valor;
    const opcion = lista.find(function (o) { return o.valor === valor; });
    if (opcion) return opcion.etiqueta;
    /* Lo que la base guarda cuando la pregunta no aplica, aunque su lista sólo
       ofrezca Sí y No (asbesto, A3.103 a A3.106). */
    return valor === 'no_aplica' ? 'No aplica' : valor;
  }

  /* Las opciones marcadas, una por una. */
  function opciones(nombreCatalogo, crudo) {
    if (respuestaVacia(crudo)) return [];
    return (Array.isArray(crudo) ? crudo : [crudo]).map(function (v) { return String(etiqueta(nombreCatalogo, v)); });
  }

  /* Valor de una pregunta: texto de la opción, lista con «; », Sí/No,
     número tal cual. Los números de documento y teléfono vienen como texto
     y así se quedan (Excel no les quita ceros ni los vuelve notación). */
  function valor(nombreCatalogo, crudo) {
    if (respuestaVacia(crudo)) return null;
    if (Array.isArray(crudo)) return opciones(nombreCatalogo, crudo).join('; ');
    if (typeof crudo === 'boolean') return crudo ? 'Sí' : 'No';
    if (nombreCatalogo) return etiqueta(nombreCatalogo, crudo);
    if (typeof crudo === 'number') return crudo;
    return String(crudo);
  }

  /* Preguntas que la ficha no guarda tal cual y se calculan o se toman de
     otro lado; el resto sale de su clave con su catálogo. `ctx` lleva la
     encuesta, `meta` (lo que calcula la base: personas por habitación y
     hacinamiento) y, en el integrante, su contexto de edad. */
  const especiales = {
    ficha: {
      departamento: function (e) { return e.departamentoCodigo ? e.departamentoCodigo + ' — ' + (m.CAT_DEPARTAMENTO && m.CAT_DEPARTAMENTO.codigo === e.departamentoCodigo ? m.CAT_DEPARTAMENTO.nombre : '') : null; },
      municipio: function (e) { return e.municipioCodigo ? e.municipioCodigo + ' — ' + (m.CAT_MUNICIPIO && m.CAT_MUNICIPIO.codigo === e.municipioCodigo ? m.CAT_MUNICIPIO.nombre : '') : null; },
      territorio: function (e) { return e.territorio ? m.etiquetaTerritorio(e.territorio) : null; },
      microterritorio: function (e) {
        const mt = e.territorio && e.microterritorio ? m.buscarMicroterritorio(e.territorio, e.microterritorio) : null;
        return mt ? m.etiquetaMicroterritorio(mt) : e.microterritorio || null;
      },
      comuna: function (e) {
        const comuna = e.territorio ? m.comunaDeTerritorio(e.territorio) : null;
        return !comuna ? null : comuna === 'Rural' ? 'Zona rural' : 'Comuna ' + comuna;
      },
      prestadorPrimario: function (e) { return valor('CAT_PRESTADOR', e.prestadorPrimario); },
      personasPorHabitacion: function (e, ctx) { return respuestaVacia(ctx.meta.personasPorHabitacion) ? null : Number(ctx.meta.personasPorHabitacion); }
    },
    familia: {
      idFamiliaBloque: function (fam) { return fam.idFamilia || null; }
    },
    integrante: {
      edadCalculada: function (i, ctx) { return ctx.contexto.edadMeses === null ? null : m.describirEdad(m.calcularEdad(i.fechaNacimiento, ctx.encuesta.fechaDiligenciamiento)); },
      ocupacion: function (i) {
        if (respuestaVacia(i.ocupacion)) return null;
        const o = (m.CAT_OCUPACION_CIUO || []).find(function (x) { return x.valor === String(i.ocupacion); });
        return o ? o.valor + ' — ' + o.etiqueta : String(i.ocupacion);
      }
    }
  };

  /* Lo que va detrás de una pregunta y no es una pregunta: lo que se deriva
     de ella. `item` es su número en el instrumento. */
  const despues = {
    ficha: { personasPorHabitacion: [{ item: '33', etiqueta: 'Hacinamiento', valor: function (e, ctx) { return respuestaVacia(ctx.meta.hacinamiento) ? null : ctx.meta.hacinamiento ? 'Sí' : 'No'; } }] },
    familia: { zaritPuntaje: [{ item: '53', etiqueta: 'Clasificación ZARIT', valor: function (fam) { return valor('CAT_ZARIT', fam.zarit); } }] },
    integrante: {}
  };

  return { catalogo: catalogo, etiqueta: etiqueta, opciones: opciones, valor: valor, especiales: especiales, despues: despues };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { crearTraductorDeRespuestas, respuestaVacia };
}
