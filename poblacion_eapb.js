/* =========================================================================
   Encuesta_APS — Población por EAPB (panel de Inicio, RN-234)
   -------------------------------------------------------------------------
   De las personas caracterizadas en las fichas que ve quien entra (las de
   sus EBS, o todas si su rol las ve todas): cuántas son de cada EAPB
   (ítem 76) y qué parte del total es cada una, y de ellas cuántas están en
   la población capitada con la Red Ladera.

   Ocupa en Inicio el lugar de «Viviendas por territorio», que pasó a
   Productividad (decisión del 04/12/2026).

   Lo cuenta el servidor (api/poblacion_capitada.js, acción por_eapb): sólo
   cifras, nunca documentos, y nada queda en el teléfono. Necesita internet.
   Se pide en segundo plano (sesion.js: con la sesión vencida falla y no
   saca al acceso) al abrir la aplicación y al volver a Inicio, como mucho
   una vez por minuto.

   Cada persona está en uno de tres estados, cada uno con su color y siempre
   con su nombre al lado:
     capita         está en la base capitada de alguna EAPB       azul Ladera
     no capita      su EAPB tiene base y no está en ella, o su     azul claro
                    EAPB no tiene contrato de capitación con la Red
     por confirmar  falta la base de su EAPB o de su régimen       ámbar
   El ámbar es el de lo pendiente (DESIGN.md): hay que cargar esa base. Los
   tres se validaron para daltonismo (ΔE ≥ 23 entre todos, OKLab ×100); el
   azul claro, tenue como la pista de un medidor, va con cifras escritas y
   con la vista de tabla.

   Todo lo que viene del servidor se pinta con textContent.

   Depende de: sesion.js (SESION y fetch con cabecera anti-CSRF).
   ========================================================================= */

(function () {
  'use strict';

  const RUTA = '/api/poblacion_capitada';
  const PERMISO = 'capita.consultar';
  const ESPERA_MS = 15000;
  /* Volver a Inicio no vuelve a contar antes de esto. */
  const REPOSO_MS = 60 * 1000;
  /* Las EAPB que se ven antes de «Ver las N EAPB». */
  const VISIBLES = 6;
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre',
    'octubre', 'noviembre', 'diciembre'];

  const ESTADOS = [
    { clave: 'capitan', nombre: 'Capita con la Red Ladera', tono: 'capita' },
    { clave: 'noCapitan', nombre: 'No capita', tono: 'no' },
    { clave: 'porConfirmar', nombre: 'Por confirmar', tono: 'pendiente' }
  ];

  let ultimo = null;
  let pedidoEn = 0;
  let pidiendo = false;
  let completa = false;
  let enTabla = false;
  /* Las barras crecen sólo la primera vez que se pintan. */
  let crecer = true;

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

  function puede() {
    return Boolean(window.SESION && typeof SESION.puede === 'function' && SESION.puede(PERMISO));
  }

  /* Cifras con el separador de miles de Colombia (1.562). */
  function cantidad(n) { return Number(n || 0).toLocaleString('es-CO'); }

  function segun(n, uno, varios) { return cantidad(n) + ' ' + (n === 1 ? uno : varios); }

  /* Porcentaje entero. Lo que no llega al 1 % no se redondea a cero, y lo
     que no es todo no se redondea a cien. */
  function porcentaje(parte, total) {
    if (!total || !parte) return '0 %';
    const p = parte / total * 100;
    if (p < 1) return 'menos de 1 %';
    if (parte < total && p > 99) return '99 %';
    return Math.round(p) + ' %';
  }

  /* «2026-11» → «noviembre de 2026». */
  function mesLegible(mes) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(mes || ''));
    return m && MESES[Number(m[2]) - 1] ? MESES[Number(m[2]) - 1] + ' de ' + m[1] : null;
  }

  /* ['A', 'B', 'C'] → «A, B y C». */
  function enumerar(lista) {
    if (lista.length < 2) return lista.join('');
    return lista.slice(0, -1).join(', ') + ' y ' + lista[lista.length - 1];
  }

  /* Las EAPB con personas por confirmar, y el régimen que falta de las que
     llegaron a medias: «Coosalud, Nueva EPS y Mallamas subsidiado». */
  function basesQueFaltan(d) {
    return d.eapbs.filter(function (e) { return e.porConfirmar > 0; }).map(function (e) {
      return e.estado === 'parcial' && e.faltan && e.faltan.length
        ? e.nombre + ' ' + e.faltan.map(function (f) { return String(f).toLowerCase(); }).join(' y ')
        : e.nombre;
    });
  }

  /* ---------------------------------------------------------
     1. PEDIR
     --------------------------------------------------------- */

  /* `automatico`: el pedido que se hace solo al pintar Inicio va en segundo
     plano (sesion.js): con la sesión vencida falla y nada más, sin llevar al
     acceso a mitad de una ficha. «Reintentar» sí lo pide la persona. */
  function pedir(automatico) {
    const control = typeof AbortController === 'function' ? new AbortController() : null;
    const tope = control ? setTimeout(function () { control.abort(); }, ESPERA_MS) : null;
    return fetch(RUTA, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'por_eapb' }),
      segundoPlano: automatico === true,
      signal: control ? control.signal : undefined
    }).then(function (respuesta) {
      clearTimeout(tope);
      return respuesta.json().catch(function () { return {}; }).then(function (datos) {
        if (respuesta.ok) return datos;
        const error = new Error(datos.error || 'HTTP ' + respuesta.status);
        error.codigo = datos.codigo || null;
        throw error;
      });
    }, function (error) {
      clearTimeout(tope);
      throw error;
    });
  }

  function listo() {
    const panel = $('panelEapb');
    return Boolean(panel && panel.dataset.listo && !panel.hidden);
  }

  /**
   * Trae las cifras si hace falta. La llama app.js cada vez que repinta
   * Inicio; sin red, o si se trajeron hace menos de un minuto, no pide nada.
   * @param {boolean} [forzar] sin esperar el minuto (el botón «Reintentar»).
   */
  function actualizar(forzar) {
    if (!listo() || pidiendo) return Promise.resolve();
    if (navigator.onLine === false) {
      if (!ultimo) pintarAviso('sin-red');
      return Promise.resolve();
    }
    if (!forzar && ultimo && Date.now() - pedidoEn < REPOSO_MS) return Promise.resolve();

    pidiendo = true;
    pedidoEn = Date.now();
    const panel = $('panelEapb');
    panel.setAttribute('aria-busy', 'true');
    if (!ultimo) pintarAviso('cargando');
    return pedir(!forzar).then(function (datos) {
      ultimo = datos;
      pintar(datos);
    }, function (error) {
      /* Quien no ve fichas no tiene población que mostrar. */
      if (error && error.codigo === 'sin_permiso') { panel.hidden = true; return; }
      if (!ultimo) pintarAviso('error');
      else pedidoEn = 0;
    }).then(function () {
      pidiendo = false;
      panel.setAttribute('aria-busy', 'false');
    });
  }

  /* ---------------------------------------------------------
     2. PINTAR
     --------------------------------------------------------- */

  function pintarAviso(estado) {
    const cuerpo = $('cuerpoEapb');
    $('notaEapb').textContent = '';
    $('btnEapbTabla').hidden = true;
    const aviso = elemento('div', 'eapb-aviso eapb-aviso--' + estado);
    if (estado === 'cargando') {
      aviso.appendChild(elemento('p', null, 'Contando la población de sus fichas…'));
    } else if (estado === 'sin-red') {
      aviso.appendChild(icono('ph-cloud-slash'));
      aviso.appendChild(elemento('p', null, 'Sin conexión. Este reporte se cuenta en la base de datos: aparece al volver a Inicio con internet.'));
    } else {
      aviso.appendChild(icono('ph-warning-circle'));
      aviso.appendChild(elemento('p', null, 'No fue posible traer el reporte en este momento.'));
      const reintentar = elemento('button', 'tablero-filtros__quitar');
      reintentar.type = 'button';
      reintentar.appendChild(icono('ph-arrows-clockwise'));
      reintentar.appendChild(elemento('span', null, 'Reintentar'));
      reintentar.addEventListener('click', function () { actualizar(true); });
      aviso.appendChild(reintentar);
    }
    cuerpo.replaceChildren(aviso);
  }

  /* Una barra partida en capita, no capita y por confirmar. Los tramos se
     reparten el ancho de la barra en proporción a su cifra, con 2 px de aire
     entre ellos; uno en cero no se dibuja. */
  function barraPartida(e, clase) {
    const barra = elemento('span', clase);
    ESTADOS.forEach(function (estado) {
      const n = e[estado.clave];
      if (!n) return;
      const tramo = elemento('span', 'eapb-tramo eapb-tramo--' + estado.tono);
      tramo.style.flexGrow = String(n);
      barra.appendChild(tramo);
    });
    return barra;
  }

  /* Lo que dice la barra, para el lector de pantalla. */
  function describir(e, total) {
    return e.nombre + ': ' + segun(e.personas, 'persona', 'personas') + ', ' + porcentaje(e.personas, total) +
      ' de la población. ' + ESTADOS.filter(function (s) { return e[s.clave]; })
      .map(function (s) { return s.nombre + ': ' + cantidad(e[s.clave]); }).join('; ') + '.';
  }

  function resumen(d) {
    const caja = elemento('div', 'eapb-resumen');

    const cifra = elemento('p', 'eapb-resumen__cifra');
    cifra.appendChild(elemento('span', 'eapb-resumen__valor' + (d.capitan ? '' : ' is-cero'), porcentaje(d.capitan, d.personas)));
    const textos = elemento('span', 'eapb-resumen__textos');
    textos.appendChild(elemento('span', 'eapb-resumen__etiqueta', 'capita con la Red Ladera'));
    textos.appendChild(elemento('span', 'eapb-resumen__detalle',
      cantidad(d.capitan) + ' de ' + segun(d.personas, 'persona caracterizada', 'personas caracterizadas')));
    cifra.appendChild(textos);
    caja.appendChild(cifra);

    const barra = barraPartida(d, 'eapb-resumen__barra');
    barra.setAttribute('role', 'img');
    barra.setAttribute('aria-label', describir(Object.assign({ nombre: 'Toda la población caracterizada' }, d), d.personas));
    caja.appendChild(barra);

    /* La leyenda nombra los tres estados con su cifra; es también la de las
       barras de cada EAPB. */
    const leyenda = elemento('ul', 'eapb-leyenda');
    ESTADOS.forEach(function (estado) {
      const n = d[estado.clave];
      if (!n && estado.clave !== 'capitan') return;
      const item = elemento('li', 'eapb-leyenda__item');
      const punto = elemento('span', 'eapb-leyenda__punto eapb-tramo--' + estado.tono);
      punto.setAttribute('aria-hidden', 'true');
      item.appendChild(punto);
      item.appendChild(elemento('span', 'eapb-leyenda__nombre', estado.nombre));
      item.appendChild(elemento('strong', 'eapb-leyenda__cifra', cantidad(n)));
      leyenda.appendChild(item);
    });
    caja.appendChild(leyenda);

    const faltan = basesQueFaltan(d);
    if (faltan.length) {
      const aviso = elemento('p', 'eapb-resumen__falta');
      aviso.appendChild(icono('ph-hourglass-medium'));
      aviso.appendChild(elemento('span', null,
        'Por confirmar: falta' + (faltan.length > 1 ? 'n las bases' : ' la base') + ' de ' + enumerar(faltan) + '.'));
      caja.appendChild(aviso);
    }
    return caja;
  }

  /* Lo que se dice bajo la barra de cada EAPB, en palabras. */
  function detalleDe(e) {
    const partes = [];
    const enOtraBase = function (n) { return segun(n, 'aparece en la base de otra EAPB', 'aparecen en la base de otra EAPB'); };
    if (e.tipo === 'capitada') {
      if (e.capitan || e.estado === 'con_base') {
        partes.push(e.capitan ? segun(e.capitan, 'capita', 'capitan') + ' (' + porcentaje(e.capitan, e.personas) + ')' : 'Nadie capita');
      }
      if (e.estado === 'con_base') {
        if (e.noCapitan) partes.push(segun(e.noCapitan, 'no aparece en su base', 'no aparecen en su base'));
      } else {
        const falta = e.estado === 'parcial' && e.faltan && e.faltan.length
          ? 'falta la base del régimen ' + e.faltan.map(function (f) { return String(f).toLowerCase(); }).join(' y ')
          : 'falta su base';
        partes.push(cantidad(e.porConfirmar) + ' por confirmar: ' + falta);
      }
    } else {
      partes.push(e.tipo === 'sin_contrato' ? 'Sin contrato de capitación con la Red' : 'No están afiliadas a una EAPB');
      if (e.capitan) partes.push(enOtraBase(e.capitan));
    }
    return partes.join(' · ');
  }

  function fila(e, i, total, maximo) {
    const li = elemento('li', 'eapb-fila' + (e.tipo === 'sin_afiliacion' ? ' is-apagada' : ''));
    li.style.setProperty('--orden', String(i));

    li.appendChild(elemento('span', 'eapb-fila__nombre', e.nombre));
    const cifras = elemento('span', 'eapb-fila__cifras');
    cifras.appendChild(elemento('strong', null, cantidad(e.personas)));
    cifras.appendChild(document.createTextNode(' · ' + porcentaje(e.personas, total)));
    li.appendChild(cifras);

    const pista = elemento('span', 'eapb-fila__pista');
    const barra = barraPartida(e, 'eapb-fila__barra');
    barra.style.setProperty('--proporcion', (e.personas / maximo).toFixed(4));
    barra.setAttribute('role', 'img');
    barra.setAttribute('aria-label', describir(e, total));
    pista.appendChild(barra);
    li.appendChild(pista);

    li.appendChild(elemento('span', 'eapb-fila__detalle', detalleDe(e)));
    return li;
  }

  /* «Sin afiliación» va en la lista, pero no es una EAPB: no se cuenta. */
  function cuantasEapb(d) {
    return d.eapbs.filter(function (e) { return e.tipo !== 'sin_afiliacion'; }).length;
  }

  function grafico(d) {
    const caja = elemento('div', 'eapb-grafico');
    const lista = elemento('ul', 'eapb-lista' + (crecer ? ' eapb-lista--crece' : ''));
    const maximo = d.eapbs.reduce(function (m, e) { return Math.max(m, e.personas); }, 0) || 1;
    const visibles = completa ? d.eapbs : d.eapbs.slice(0, VISIBLES);
    visibles.forEach(function (e, i) { lista.appendChild(fila(e, i, d.personas, maximo)); });
    caja.appendChild(lista);

    if (d.eapbs.length > VISIBLES) {
      const mas = elemento('button', 'tablero-filtros__quitar eapb-mas');
      mas.type = 'button';
      mas.setAttribute('aria-expanded', completa ? 'true' : 'false');
      mas.appendChild(icono(completa ? 'ph-caret-up' : 'ph-caret-down'));
      mas.appendChild(elemento('span', null, completa ? 'Ver sólo las ' + VISIBLES + ' con más personas'
        : 'Ver las ' + cuantasEapb(d) + ' EAPB'));
      mas.addEventListener('click', function () {
        completa = !completa;
        pintar(ultimo);
        const nuevo = $('cuerpoEapb').querySelector('.eapb-mas');
        if (nuevo) nuevo.focus();
      });
      caja.appendChild(mas);
    }
    return caja;
  }

  /* La misma información en una tabla, con el total. */
  function tabla(d) {
    const envoltura = elemento('div', 'table-wrapper eapb-tabla');
    const t = elemento('table', 'data-table');
    const cabecera = elemento('tr');
    ['EAPB', 'Personas', '% de la población', 'Capitan', '% que capita', 'No capitan', 'Por confirmar'].forEach(function (titulo, i) {
      const th = elemento('th', i ? 'eapb-tabla__num' : null, titulo);
      th.setAttribute('scope', 'col');
      cabecera.appendChild(th);
    });
    const thead = elemento('thead');
    thead.appendChild(cabecera);
    t.appendChild(thead);

    const cuerpo = elemento('tbody');
    /* En la tabla, siete columnas en el ancho del panel: «< 1 %». */
    const corto = function (texto) { return texto === 'menos de 1 %' ? '< 1 %' : texto; };
    const renglon = function (e, nombre, clase) {
      const tr = elemento('tr', clase || null);
      const th = elemento('th', null, nombre);
      th.setAttribute('scope', 'row');
      tr.appendChild(th);
      [cantidad(e.personas), corto(porcentaje(e.personas, d.personas)), cantidad(e.capitan),
        corto(porcentaje(e.capitan, e.personas)), cantidad(e.noCapitan), e.porConfirmar ? cantidad(e.porConfirmar) : '—']
        .forEach(function (valor) { tr.appendChild(elemento('td', 'eapb-tabla__num', valor)); });
      cuerpo.appendChild(tr);
    };
    d.eapbs.forEach(function (e) { renglon(e, e.nombre); });
    renglon(d, 'Total', 'eapb-tabla__total');
    t.appendChild(cuerpo);
    envoltura.appendChild(t);
    return envoltura;
  }

  function fuente(d) {
    const de = d.alcance === 'todas' ? 'Fichas de todos los EBS' : 'Fichas de su EBS';
    const mes = mesLegible(d.mesBases);
    return elemento('p', 'eapb-fuente', de + ' ya subidas a la base, con la última visita de cada vivienda · ' +
      (mes ? 'base capitada de ' + mes : 'todavía no hay bases capitadas cargadas') + '.');
  }

  function pintarVista() {
    const boton = $('btnEapbTabla');
    const cuerpo = $('cuerpoEapb');
    const graf = cuerpo.querySelector('.eapb-grafico');
    const tab = cuerpo.querySelector('.eapb-tabla');
    if (graf) graf.hidden = enTabla;
    if (tab) tab.hidden = !enTabla;
    boton.setAttribute('aria-pressed', enTabla ? 'true' : 'false');
    boton.querySelector('i').className = 'ph ' + (enTabla ? 'ph-chart-bar' : 'ph-table');
    boton.querySelector('span').textContent = enTabla ? 'Gráfico' : 'Tabla';
    boton.setAttribute('aria-label', 'Ver «Población por EAPB» como ' + (enTabla ? 'gráfico' : 'tabla'));
  }

  function pintar(d) {
    const cuerpo = $('cuerpoEapb');
    if (!d || !Array.isArray(d.eapbs)) { pintarAviso('error'); return; }
    if (!d.personas) {
      $('notaEapb').textContent = '';
      $('btnEapbTabla').hidden = true;
      cuerpo.replaceChildren(elemento('p', 'barras__vacio',
        'Cada persona caracterizada se suma aquí a su EAPB, con cuántas capitan con la Red Ladera.'));
      return;
    }
    $('notaEapb').textContent = segun(d.personas, 'persona', 'personas') + ' · ' + segun(cuantasEapb(d), 'EAPB', 'EAPB');
    $('btnEapbTabla').hidden = false;
    cuerpo.replaceChildren(resumen(d), grafico(d), tabla(d), fuente(d));
    crecer = false;
    pintarVista();
  }

  /* ---------------------------------------------------------
     3. ARRANQUE
     --------------------------------------------------------- */

  function inicializar() {
    const panel = $('panelEapb');
    if (!panel || panel.dataset.listo) return;
    if (!puede()) { panel.hidden = true; return; }
    panel.dataset.listo = 'si';
    panel.hidden = false;
    $('btnEapbTabla').addEventListener('click', function () {
      enTabla = !enTabla;
      pintarVista();
    });
    actualizar();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inicializar);
  else inicializar();

  window.POBLACION_EAPB = {
    actualizar: actualizar,
    _paraPruebas: {
      inicializar: inicializar,
      pintar: pintar,
      porcentaje: porcentaje,
      detalleDe: detalleDe,
      basesQueFaltan: basesQueFaltan
    }
  };
})();
