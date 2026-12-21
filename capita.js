/* =========================================================================
   Encuesta_APS — ¿Capita con la Red Ladera? (panel de Inicio, RN-231)
   -------------------------------------------------------------------------
   Con el número de documento, dice si la persona está en la población
   capitada que las EAPB le envían cada mes a la E.S.E.: en qué EAPB, con qué
   régimen y según la base de qué mes.

   Consulta directo en la base de datos (api/poblacion_capitada.js): necesita
   internet y no deja copia en el teléfono.

   El resultado es un veredicto que se lee de un vistazo (2026-12-17, a
   pedido: «más orientado al usuario final»): el estado en color, icono y
   palabras; qué quiere decir; y debajo, en tarjetas, la EAPB, el régimen, el
   documento y el mes de la base. Lo que pide cuidado (una novedad, una base
   de un mes anterior) va en una nota aparte, dentro del veredicto.

   Qué bases hay cargadas se dice en una línea al pie, que se despliega, y
   dentro del resultado cuando hace falta para leerlo: las EAPB no envían
   todas a la vez, y a quien no aparece no se le puede decir que no capita si
   falta la base de su EAPB.

   Lo que se pinta viene del servidor: siempre con textContent.

   Depende de: cruce.js, sesion.js (SESION y fetch con cabecera anti-CSRF).
   ========================================================================= */

(function () {
  'use strict';

  const RUTA = '/api/poblacion_capitada';
  const PERMISO = 'capita.consultar';
  const ESPERA_MS = 12000;
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre',
    'octubre', 'noviembre', 'diciembre'];

  let consulta = 0;
  let hayBases = false;
  let pidiendoBases = false;

  class ErrorVisible extends Error {}

  function $(id) { return document.getElementById(id); }

  function elemento(etiqueta, clase, texto) {
    const nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto !== undefined && texto !== null) nodo.textContent = texto;
    return nodo;
  }

  function icono(nombre) {
    const i = elemento('i', 'ph ' + nombre);
    i.setAttribute('aria-hidden', 'true');
    return i;
  }

  function puedeConsultar() {
    return Boolean(window.SESION && typeof SESION.puede === 'function' && SESION.puede(PERMISO));
  }

  /* «2026-11» → «noviembre de 2026». */
  function mesLegible(mes) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(mes || ''));
    return m && MESES[Number(m[2]) - 1] ? MESES[Number(m[2]) - 1] + ' de ' + m[1] : 'sin mes';
  }

  /* «2026-11» → «nov 2026», para la lista de bases. */
  function mesCorto(mes) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(mes || ''));
    return m && MESES[Number(m[2]) - 1] ? MESES[Number(m[2]) - 1].slice(0, 3) + ' ' + m[1] : 'sin mes';
  }

  /* ['A', 'B', 'C'] → «A, B y C»; «A, B o C» con otra conjunción. «Y» ante
     «i» es «e» y «o» ante «o», «u»; ninguna EAPB lo necesita. */
  function enumerar(lista, conjuncion) {
    if (lista.length < 2) return lista.join('');
    return lista.slice(0, -1).join(', ') + ' ' + (conjuncion || 'y') + ' ' + lista[lista.length - 1];
  }

  function minusculas(textos) {
    return textos.filter(Boolean).map(function (t) { return t.toLowerCase(); });
  }

  /* Las EAPB que faltan, o el régimen que falta de una que llegó a medias:
     «Nueva EPS», «Coosalud subsidiado». Mallamas y AIC no son obligatorias:
     el servidor no las manda si no hay base suya, y de ellas nunca falta nada. */
  function loQueFalta(bases) {
    return bases.eapbs.filter(function (e) { return e.faltan.length; }).map(function (e) {
      if (!e.bases.length) return e.nombre;
      return [e.nombre].concat(minusculas(e.faltan)).join(' ');
    });
  }

  function mesMasViejo(eapb) {
    return eapb.bases.map(function (b) { return b.mes; }).sort()[0] || null;
  }

  /* Las que tienen base, pero de un mes anterior. */
  function lasAtrasadas(bases) {
    return bases.eapbs.filter(function (e) { return e.bases.length && mesMasViejo(e) < bases.mesActual; })
      .map(function (e) { return e.nombre; });
  }

  /* ---------------------------------------------------------
     1. CONSULTAR
     --------------------------------------------------------- */

  function pedir(cuerpo) {
    const control = typeof AbortController === 'function' ? new AbortController() : null;
    const tope = control ? setTimeout(function () { control.abort(); }, ESPERA_MS) : null;
    return fetch(RUTA, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
      signal: control ? control.signal : undefined
    }).then(function (respuesta) {
      clearTimeout(tope);
      return respuesta.json().catch(function () { return {}; }).then(function (datos) {
        if (respuesta.ok) return datos;
        throw new ErrorVisible(datos.error || 'No fue posible consultar en este momento. Inténtelo de nuevo.');
      });
    }, function () {
      clearTimeout(tope);
      throw new ErrorVisible('No hubo respuesta del servidor. Revise su internet e inténtelo de nuevo.');
    });
  }

  function ocupar(si) {
    const boton = $('btnConsultarCapita');
    boton.disabled = si;
    boton.classList.toggle('is-ocupado', si);
    const rotulo = boton.querySelector('span');
    if (rotulo) rotulo.textContent = si ? 'Consultando…' : 'Consultar';
    $('panelCapita').setAttribute('aria-busy', si ? 'true' : 'false');
  }

  function limpiarResultado() {
    $('resultadoCapita').replaceChildren();
  }

  function alConsultar(evento) {
    evento.preventDefault();
    const documento = CRUCE.documentoDeCruce($('documentoCapita').value);
    if (!documento) {
      pintarAviso('Escriba el número de documento completo, sin puntos (5 caracteres o más).');
      return;
    }
    if (navigator.onLine === false) {
      pintarAviso('Esta consulta se hace en la base de datos y necesita internet. Inténtelo cuando vuelva la conexión.');
      return;
    }
    const esta = ++consulta;
    ocupar(true);
    pedir({ accion: 'consultar', documento: documento }).then(function (datos) {
      if (esta !== consulta) return;
      pintarResultado(datos);
      pintarBases(datos.bases);
    }, function (error) {
      if (esta !== consulta) return;
      pintarAviso(error instanceof ErrorVisible ? error.message : 'No fue posible consultar. Inténtelo de nuevo.');
    }).then(function () {
      if (esta === consulta) ocupar(false);
    });
  }

  /* Qué bases hay, al abrir la aplicación. Si no se puede saber (sin
     internet, sin sesión) no se dice nada: lo dirá la consulta. */
  function traerBases() {
    if (navigator.onLine === false || pidiendoBases) return Promise.resolve();
    pidiendoBases = true;
    return pedir({ accion: 'bases' }).then(pintarBases, function () { pintarBases(null); })
      .then(function () { pidiendoBases = false; });
  }

  /* Si la aplicación se abrió sin señal, las bases se piden cuando la persona
     va a consultar, no al volver la señal: con la sesión vencida, ese pedido
     que nadie hizo sacaría al acceso a quien está a mitad de una ficha
     (sesion.js lleva al acceso con cualquier 401). */
  function traerBasesSiFaltan() {
    return hayBases ? Promise.resolve() : traerBases();
  }

  /* ---------------------------------------------------------
     2. PANTALLA
     --------------------------------------------------------- */

  function pintarAviso(mensaje) {
    const aviso = elemento('div', 'previa-resumen previa-resumen--error');
    aviso.appendChild(icono('ph-info'));
    aviso.appendChild(elemento('p', 'previa-resumen__texto', mensaje));
    $('resultadoCapita').replaceChildren(aviso);
  }

  /* El veredicto: estado (si, aviso, no, pendiente), icono, título y qué
     quiere decir. Lo demás se le agrega debajo. */
  function veredicto(estado, nombreIcono, titulo, texto) {
    const caja = elemento('article', 'consulta-veredicto consulta-veredicto--' + estado);
    const cabeza = elemento('div', 'consulta-veredicto__cabeza');
    const disco = elemento('span', 'consulta-veredicto__disco');
    disco.appendChild(icono(nombreIcono));
    cabeza.appendChild(disco);
    const textos = elemento('div', 'consulta-veredicto__textos');
    textos.appendChild(elemento('strong', 'consulta-veredicto__titulo', titulo));
    textos.appendChild(elemento('p', 'consulta-veredicto__texto', texto));
    cabeza.appendChild(textos);
    caja.appendChild(cabeza);
    return caja;
  }

  /* Una nota dentro del veredicto: lo que pide confirmar. */
  function nota(nombreIcono, texto) {
    const caja = elemento('p', 'consulta-nota');
    caja.appendChild(icono(nombreIcono));
    caja.appendChild(elemento('span', null, texto));
    return caja;
  }

  /* Los datos de una afiliación, en tarjetas: lo que se le pregunta a la
     persona o se coteja con su documento. */
  function datos(a, documento) {
    const lista = elemento('dl', 'capita-datos');
    const dato = function (titulo, valor, clase) {
      if (!valor) return;
      const par = elemento('div', 'capita-dato' + (clase ? ' ' + clase : ''));
      par.appendChild(elemento('dt', null, titulo));
      par.appendChild(elemento('dd', null, valor));
      lista.appendChild(par);
    };
    dato('EAPB', a.eapb, 'capita-dato--eapb');
    dato('Régimen', a.regimen || 'La base no lo dice');
    dato('Documento', [a.tipoDocumento, documento].filter(Boolean).join(' '), 'capita-dato--documento');
    dato('Base de', mesLegible(a.mes));
    return lista;
  }

  /* Las EAPB en que se buscó y las que faltan, para leer un «no aparece». */
  function dondeSeBusco(bases) {
    const caja = elemento('div', 'capita-donde');
    const grupo = function (titulo, nombres, clase, nombreIcono) {
      if (!nombres.length) return;
      const fila = elemento('div', 'capita-donde__grupo');
      fila.appendChild(elemento('span', 'capita-donde__titulo', titulo));
      const lista = elemento('ul', 'capita-donde__lista');
      nombres.forEach(function (n) {
        const item = elemento('li', 'capita-donde__eapb ' + clase);
        item.appendChild(icono(nombreIcono));
        item.appendChild(elemento('span', null, n));
        lista.appendChild(item);
      });
      fila.appendChild(lista);
      caja.appendChild(fila);
    };
    const buscadas = bases.eapbs.filter(function (e) { return e.bases.length; }).map(function (e) {
      return e.faltan.length ? [e.nombre].concat(minusculas(e.bases.map(function (b) { return b.regimen; }))).join(' ') : e.nombre;
    });
    grupo('Se buscó en', buscadas, 'capita-donde__eapb--buscada', 'ph-check');
    grupo('Falta la base de', loQueFalta(bases), 'capita-donde__eapb--falta', 'ph-minus');
    return caja;
  }

  function pintarResultado(r) {
    const zona = $('resultadoCapita');
    const mesActual = r.bases.mesActual;
    const faltan = loQueFalta(r.bases);

    if (r.capita === 'si') {
      const atrasada = r.afiliaciones.every(function (a) { return mesActual && a.mes < mesActual; });
      const novedades = r.afiliaciones.filter(function (a) { return a.novedad; });
      const eapbs = r.afiliaciones.map(function (a) { return a.eapb; })
        .filter(function (e, i, todas) { return todas.indexOf(e) === i; });
      const avisa = atrasada || novedades.length > 0;
      const caja = veredicto(avisa ? 'aviso' : 'si', avisa ? 'ph-warning' : 'ph-check',
        'Sí capita con la Red Ladera',
        'Está en la población de ' + enumerar(eapbs) + ' de ' +
        mesLegible(r.afiliaciones[0].mes) + '. ' + (eapbs.length > 1 ? 'Esas EAPB la tienen' : 'Su EAPB la tiene') +
        ' asignada a la Red de Salud de Ladera.');
      r.afiliaciones.forEach(function (a) { caja.appendChild(datos(a, r.documento)); });
      novedades.forEach(function (a) {
        caja.appendChild(nota('ph-warning-circle', a.eapb + ' anota una novedad: «' + a.novedad + '». Conviene confirmarla con la EAPB: puede que ya no capite.'));
      });
      if (atrasada) {
        caja.appendChild(nota('ph-clock-counter-clockwise', 'Es la última base que hay de esa EAPB: puede haber cambiado este mes. Falta la de ' + mesLegible(mesActual) + '.'));
      }
      zona.replaceChildren(caja);
      return;
    }

    if (r.capita === 'no') {
      const atrasadas = lasAtrasadas(r.bases);
      const caja = veredicto('no', 'ph-x', 'No capita con la Red Ladera',
        'El documento ' + r.documento + ' no está en la población capitada de ninguna EAPB: ninguna se la tiene asignada a la Red de Salud de Ladera.');
      if (atrasadas.length) {
        caja.appendChild(nota('ph-clock-counter-clockwise', 'Se buscó en la última base que hay: falta la de ' + mesLegible(mesActual) + ' de ' + enumerar(atrasadas) + '.'));
      }
      zona.replaceChildren(caja);
      return;
    }

    /* No aparece, pero faltan bases: no es un «no». */
    const cargadas = r.bases.eapbs.some(function (e) { return e.bases.length; });
    const caja = veredicto('pendiente', 'ph-question',
      cargadas ? 'No aparece en las bases cargadas' : 'Todavía no hay bases cargadas',
      (cargadas ? 'El documento ' + r.documento + ' no está en ellas. ' : '') +
      'Si la persona es de ' + enumerar(faltan, 'o') + ', todavía no se puede saber: falta esa base. Pregúntele cuál es su EAPB.');
    if (cargadas) caja.appendChild(dondeSeBusco(r.bases));
    zona.replaceChildren(caja);
  }

  function pintarBases(bases) {
    const caja = $('basesCapita');
    if (!bases || !Array.isArray(bases.eapbs)) { caja.hidden = true; return; }
    hayBases = true;
    const lista = caja.querySelector('.capita-bases__lista');
    lista.replaceChildren();
    let conBase = 0;
    let alDiaTodas = 0;
    /* Primero las que hay. */
    bases.eapbs.slice().sort(function (a, b) { return Number(b.bases.length > 0) - Number(a.bases.length > 0); })
      .forEach(function (e) {
        const masViejo = mesMasViejo(e);
        const alDia = masViejo && masViejo >= bases.mesActual && !e.faltan.length;
        if (masViejo) conBase++;
        if (alDia) alDiaTodas++;
        const item = elemento('li', 'capita-base capita-base--' + (!masViejo ? 'falta' : alDia ? 'al-dia' : 'parcial'));
        item.appendChild(icono(!masViejo ? 'ph-minus-circle' : alDia ? 'ph-check-circle' : 'ph-warning-circle'));
        item.appendChild(elemento('span', 'capita-base__eapb', e.nombre));
        item.appendChild(elemento('span', 'capita-base__mes', !masViejo ? 'sin base'
          : (e.faltan.length ? 'sólo ' + enumerar(minusculas(e.bases.map(function (b) { return b.regimen; }))) + ', ' : '') + mesCorto(masViejo)));
        lista.appendChild(item);
      });
    /* En una línea: cuántas hay y si están al día. */
    const total = bases.eapbs.length;
    const completo = alDiaTodas === total;
    caja.classList.toggle('capita-bases--completas', completo);
    caja.querySelector('.capita-bases__estado').textContent = completo
      ? 'las ' + total + ' al día, ' + mesLegible(bases.mesActual)
      : conBase + ' de ' + total + ' cargadas' + (alDiaTodas < conBase
        ? ', ' + (conBase - alDiaTodas === 1 ? '1 incompleta o atrasada' : (conBase - alDiaTodas) + ' incompletas o atrasadas') : '');
    caja.hidden = false;
  }

  function inicializar() {
    const panel = $('panelCapita');
    if (!panel || panel.dataset.listo) return;
    if (!puedeConsultar()) { panel.hidden = true; return; }
    panel.dataset.listo = 'si';
    panel.hidden = false;

    $('formCapita').addEventListener('submit', alConsultar);
    /* Un resultado con otro documento escrito encima se leería como suyo. */
    $('documentoCapita').addEventListener('input', function () {
      consulta++;
      ocupar(false);
      limpiarResultado();
    });
    $('documentoCapita').addEventListener('focus', traerBasesSiFaltan);
    traerBases();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inicializar);
  else inicializar();

  window.CAPITA = {
    _paraPruebas: {
      inicializar: inicializar,
      pintarResultado: pintarResultado,
      pintarBases: pintarBases,
      mesLegible: mesLegible,
      enumerar: enumerar
    }
  };
})();
