/* =========================================================
   Encuesta_APS — Descargas (vista «reporte»)
   ---------------------------------------------------------
   Las fichas en Excel y el archivo plano APS124CCFP del anexo técnico para
   PISIS. El Excel lo tienen todos los roles (fichas.excel, desde 2026-12-16):
   el personal asistencial baja sólo las fichas de su EBS y los que apoya, y
   el servidor lo hace cumplir. El plano, sólo quienes tienen reporte.generar
   (coordinación, administrador y maestro). Es la vista «Descargas» del apartado «Reportes»:
   cada descarga tiene su ítem en el menú lateral (tableros.js) y se ve una a
   la vez; abrir('excel') o abrir('siaps').

   Todo contra /api/reporte_sispro (POST):
     Revisar            el resumen: cuántos registros saldrían y qué
                        variables quedan vacías o sin código, con los
                        códigos de ficha a corregir. No trae datos personales.
     Descargar archivo  el .TXT, que luego se firma digitalmente fuera de la
                        aplicación y se carga en PISIS.
     Descargar Excel    las fichas del período, legibles, en un .xlsx.

   Todo lo que viene del servidor se pinta con textContent.
   ========================================================= */

(function () {
  'use strict';

  if (typeof SESION === 'undefined') return;

  const $ = function (id) { return document.getElementById(id); };

  function avisar(texto, tipo) {
    if (typeof Swal !== 'undefined') {
      Swal.fire({
        toast: true, position: 'top-end', icon: tipo || 'info', title: texto,
        showConfirmButton: false, timer: 2800, timerProgressBar: true,
        background: '#ffffff', color: '#0b1220'
      });
    } else if (typeof mostrarNotificacion === 'function') {
      mostrarNotificacion(texto, tipo || 'info');
    }
  }

  function fechaIso(fecha) {
    return fecha.getFullYear() + '-' + String(fecha.getMonth() + 1).padStart(2, '0') + '-' +
      String(fecha.getDate()).padStart(2, '0');
  }

  /* El reporte es mensual: por defecto, el mes anterior completo. */
  function mesAnterior() {
    const hoy = new Date();
    return {
      desde: fechaIso(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)),
      hasta: fechaIso(new Date(hoy.getFullYear(), hoy.getMonth(), 0))
    };
  }

  /* Del primero del mes a hoy, como «Este mes» en Productividad. */
  function mesActual() {
    const hoy = new Date();
    return { desde: fechaIso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), hasta: fechaIso(hoy) };
  }

  function periodo() {
    return { desde: $('reporteDesde').value, hasta: $('reporteHasta').value };
  }

  function mostrarError(texto) {
    $('reporteError').textContent = texto;
    $('reporteError').hidden = !texto;
  }

  function validarPeriodo() {
    const p = periodo();
    if (!p.desde || !p.hasta) return 'Indique las dos fechas del período.';
    if (p.desde > p.hasta) return 'La fecha inicial es posterior a la final.';
    return null;
  }

  function ocupado(activo) {
    ['btnReporteRevisar', 'btnReporteDescargar', 'reporteDesde', 'reporteHasta'].forEach(function (id) {
      $(id).disabled = activo;
    });
    $('formReporte').setAttribute('aria-busy', activo ? 'true' : 'false');
  }

  async function pedir(formato) {
    const p = periodo();
    return fetch('/api/reporte_sispro', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ desde: p.desde, hasta: p.hasta, formato: formato })
    });
  }

  async function errorDe(respuesta) {
    const cuerpo = await respuesta.json().catch(function () { return {}; });
    return cuerpo.error || ('HTTP ' + respuesta.status);
  }

  /* ---------------------------------------------------------
     Resumen
     --------------------------------------------------------- */

  function elemento(etiqueta, clase, texto) {
    const el = document.createElement(etiqueta);
    if (clase) el.className = clase;
    if (texto !== undefined && texto !== null) el.textContent = texto;
    return el;
  }

  function cifra(valor, etiqueta) {
    const caja = elemento('div', 'reporte__cifra');
    caja.appendChild(elemento('span', 'reporte__cifra-valor', String(valor)));
    caja.appendChild(elemento('span', 'reporte__cifra-etiqueta', etiqueta));
    return caja;
  }

  /* Tabla corta de texto: encabezados y filas de { texto, clase }. */
  function tablaSimple(titulos, filas) {
    const envoltura = elemento('div', 'table-wrapper');
    const tabla = elemento('table', 'data-table reporte__tabla');
    const thead = elemento('thead');
    const cabecera = elemento('tr');
    titulos.forEach(function (t) { cabecera.appendChild(elemento('th', null, t)); });
    thead.appendChild(cabecera);
    tabla.appendChild(thead);
    const cuerpo = elemento('tbody');
    filas.forEach(function (celdas) {
      const fila = elemento('tr');
      celdas.forEach(function (c) { fila.appendChild(elemento('td', c.clase || null, c.texto === null || c.texto === undefined ? '—' : String(c.texto))); });
      cuerpo.appendChild(fila);
    });
    tabla.appendChild(cuerpo);
    envoltura.appendChild(tabla);
    return envoltura;
  }

  function pintarResumen(r) {
    const destino = $('reporteResultado');
    destino.innerHTML = '';

    const archivo = elemento('p', 'reporte__archivo');
    archivo.appendChild(elemento('i', 'ph ph-file-text'));
    archivo.appendChild(elemento('span', 'mono', r.nombreArchivo));
    destino.appendChild(archivo);

    const cifras = elemento('div', 'reporte__cifras');
    cifras.appendChild(cifra(r.fichas.incluidas, 'fichas incluidas'));
    cifras.appendChild(cifra(r.registros.tipo2, 'familias (registro tipo 2)'));
    cifras.appendChild(cifra(r.registros.tipo3, 'integrantes (registro tipo 3)'));
    cifras.appendChild(cifra(r.incidencias.total, 'incidencias'));
    destino.appendChild(cifras);

    const excluidas = [];
    if (r.fichas.sinConsentimiento) excluidas.push(r.fichas.sinConsentimiento + ' sin consentimiento');
    if (r.fichas.noCerradas) excluidas.push(r.fichas.noCerradas + ' sin cerrar o con visita incompleta');
    if (r.fichas.visitasAnterioresDelMismoHogar) {
      excluidas.push(r.fichas.visitasAnterioresDelMismoHogar + ' visitas anteriores de un hogar que se volvió a visitar');
    }
    if (excluidas.length) {
      destino.appendChild(elemento('p', 'field-hint', 'No entran: ' + excluidas.join('; ') + '.'));
    }

    (r.avisos || []).forEach(function (texto) {
      const aviso = elemento('div', 'reporte__aviso');
      aviso.appendChild(elemento('i', 'ph ph-warning'));
      aviso.appendChild(elemento('span', null, texto));
      destino.appendChild(aviso);
    });

    /* RN-051 / RN-227 (2026-11-19): la visita que completó integrantes va en
       su mes con la ficha completa; se listan para que se sepa por qué una
       ficha de otro mes aparece aquí. */
    const segundas = r.segundasVisitas || [];
    if (segundas.length > 0) {
      destino.appendChild(elemento('h3', 'reporte__subtitulo', 'Segundas visitas en este período'));
      destino.appendChild(elemento('p', 'field-hint',
        'Visitas que completaron integrantes de una ficha anterior: van con todas sus personas y con la fecha y el ' +
        'responsable de esta visita.'));
      destino.appendChild(tablaSimple(['Ficha', 'CF', 'Primera visita', 'Esta visita'], segundas.map(function (v) {
        return [{ texto: v.codigo, clase: 'mono' }, { texto: v.cf, clase: 'mono' }, { texto: v.primeraVisita }, { texto: v.fecha }];
      })));
    }

    /* Las que todavía esperan integrantes u hogares: van con lo que tienen;
       se listan para planear la visita que las complete. */
    const pendientes = r.conPendientes || [];
    if (pendientes.length > 0) {
      destino.appendChild(elemento('h3', 'reporte__subtitulo', 'Con personas u hogares por caracterizar'));
      destino.appendChild(elemento('p', 'field-hint',
        'Van en el archivo con quienes estaban. Al visitar a quienes faltan, agréguelos desde Historial → Completar ' +
        'integrantes: quedará como segunda visita (CF002) e irá en el archivo de ese mes.'));
      destino.appendChild(tablaSimple(['Ficha', 'Visita', 'Falta'], pendientes.map(function (f) {
        const falta = [];
        if (f.integrantes) falta.push(f.integrantes + (f.integrantes === 1 ? ' integrante' : ' integrantes'));
        if (f.hogares) falta.push(f.hogares + (f.hogares === 1 ? ' hogar' : ' hogares'));
        return [{ texto: f.codigo, clase: 'mono' }, { texto: f.fecha }, { texto: falta.join(' y ') || '—' }];
      })));
      if (r.fichas.conPendientes > pendientes.length) {
        destino.appendChild(elemento('p', 'field-hint', 'Se muestran las primeras ' + pendientes.length + ' de ' +
          r.fichas.conPendientes + '.'));
      }
    }

    const detalle = r.incidencias.detalle || [];
    if (detalle.length === 0) {
      destino.appendChild(elemento('p', 'reporte__ok', 'Todas las variables obligatorias tienen dato y código del anexo.'));
    } else {
      destino.appendChild(elemento('h3', 'reporte__subtitulo', 'Qué corregir antes de enviar'));
      const envoltura = elemento('div', 'table-wrapper');
      const tabla = elemento('table', 'data-table reporte__tabla');
      const cabecera = elemento('tr');
      ['Registro', 'Variable', 'Problema', 'Casos', 'Fichas (ejemplos)'].forEach(function (t) {
        cabecera.appendChild(elemento('th', null, t));
      });
      const thead = elemento('thead');
      thead.appendChild(cabecera);
      tabla.appendChild(thead);
      const cuerpo = elemento('tbody');
      detalle.forEach(function (x) {
        const fila = elemento('tr');
        fila.appendChild(elemento('td', null, 'Tipo ' + x.tipoRegistro));
        const variable = elemento('td');
        variable.appendChild(elemento('strong', null, String(x.variable) + '. '));
        variable.appendChild(document.createTextNode(x.nombre));
        fila.appendChild(variable);
        fila.appendChild(elemento('td', null, x.problema));
        fila.appendChild(elemento('td', 'reporte__casos', String(x.cantidad)));
        fila.appendChild(elemento('td', 'mono', (x.fichas || []).join(', ')));
        cuerpo.appendChild(fila);
      });
      tabla.appendChild(cuerpo);
      envoltura.appendChild(tabla);
      destino.appendChild(envoltura);
    }

    destino.appendChild(elemento('p', 'field-hint reporte__firma',
      'Antes de cargarlo en PISIS, el archivo debe firmarse digitalmente con el certificado de la entidad.'));
    destino.hidden = false;
  }

  async function revisar(evento) {
    if (evento) evento.preventDefault();
    const problema = validarPeriodo();
    if (problema) { mostrarError(problema); return; }
    mostrarError('');
    ocupado(true);
    try {
      const respuesta = await pedir('resumen');
      if (!respuesta.ok) throw new Error(await errorDe(respuesta));
      pintarResumen(await respuesta.json());
    } catch (error) {
      $('reporteResultado').hidden = true;
      mostrarError('No fue posible revisar el reporte: ' + error.message);
    } finally {
      ocupado(false);
    }
  }

  async function descargar() {
    const problema = validarPeriodo();
    if (problema) { mostrarError(problema); return; }
    mostrarError('');
    ocupado(true);
    try {
      const respuesta = await pedir('archivo');
      if (!respuesta.ok) throw new Error(await errorDe(respuesta));
      const nombre = await guardarComoArchivo(respuesta, 'APS124CCFP.TXT');
      avisar('Archivo ' + nombre + ' descargado', 'success');
    } catch (error) {
      mostrarError('No fue posible generar el archivo: ' + error.message);
    } finally {
      ocupado(false);
    }
  }

  /* Baja la respuesta como archivo con el nombre que manda el servidor. */
  async function guardarComoArchivo(respuesta, nombrePorDefecto) {
    const nombre = respuesta.headers.get('X-Nombre-Archivo') || nombrePorDefecto;
    const url = URL.createObjectURL(await respuesta.blob());
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return nombre;
  }

  /* ---------------------------------------------------------
     Fichas en Excel
     --------------------------------------------------------- */

  const PERIODOS_EXCEL = { mes: mesActual, 'mes-anterior': mesAnterior };

  function mostrarErrorExcel(texto) {
    $('excelError').textContent = texto;
    $('excelError').hidden = !texto;
  }

  /* Marca el período de un toque que coincide con las fechas escritas, si
     alguno coincide, y dice con qué nombre se guardará el libro: el mismo
     que arma api/_excel_fichas.js, para encontrarlo luego en Descargas. */
  function alCambiarPeriodoExcel() {
    const desde = $('excelDesde').value;
    const hasta = $('excelHasta').value;
    document.querySelectorAll('[data-periodo-excel]').forEach(function (boton) {
      const p = PERIODOS_EXCEL[boton.dataset.periodoExcel]();
      boton.setAttribute('aria-pressed', p.desde === desde && p.hasta === hasta ? 'true' : 'false');
    });
    const nombre = desde && hasta && desde <= hasta
      ? 'Fichas_caracterizacion_' + desde.replace(/-/g, '') + '_' + hasta.replace(/-/g, '') + '.xlsx'
      : '—';
    /* En pantallas angostas el nombre se parte después de un «_», no a mitad de una fecha. */
    const destino = $('excelNombre');
    destino.textContent = '';
    nombre.split('_').forEach(function (parte, i, partes) {
      const ultima = i === partes.length - 1;
      destino.appendChild(document.createTextNode(ultima ? parte : parte + '_'));
      if (!ultima) destino.appendChild(document.createElement('wbr'));
    });
  }

  function fijarPeriodoExcel(clave) {
    const p = PERIODOS_EXCEL[clave]();
    $('excelDesde').value = p.desde;
    $('excelHasta').value = p.hasta;
    mostrarErrorExcel('');
    alCambiarPeriodoExcel();
  }

  function excelOcupado(activo) {
    ['btnExcelDescargar', 'excelDesde', 'excelHasta'].forEach(function (id) { $(id).disabled = activo; });
    document.querySelectorAll('[data-periodo-excel]').forEach(function (boton) { boton.disabled = activo; });
    $('formExcel').setAttribute('aria-busy', activo ? 'true' : 'false');
  }

  async function descargarExcel(evento) {
    if (evento) evento.preventDefault();
    const desde = $('excelDesde').value;
    const hasta = $('excelHasta').value;
    if (!desde || !hasta) { mostrarErrorExcel('Indique las dos fechas del período.'); return; }
    if (desde > hasta) { mostrarErrorExcel('La fecha inicial es posterior a la final.'); return; }
    mostrarErrorExcel('');
    excelOcupado(true);
    try {
      const respuesta = await fetch('/api/reporte_sispro', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ desde: desde, hasta: hasta, formato: 'excel' })
      });
      if (!respuesta.ok) throw new Error(await errorDe(respuesta));
      const nombre = await guardarComoArchivo(respuesta, 'Fichas_caracterizacion.xlsx');
      avisar('Archivo ' + nombre + ' descargado', 'success');
    } catch (error) {
      mostrarErrorExcel('No fue posible generar el Excel: ' + error.message);
    } finally {
      excelOcupado(false);
    }
  }

  /* ---------------------------------------------------------
     Cuál descarga se ve
     --------------------------------------------------------- */

  /* Cada descarga y el título que nombra la vista mientras está a la vista. */
  const DESCARGAS = { excel: 'excelTitulo', siaps: 'reporteTitulo' };

  /* Cada descarga y el permiso que la abre. */
  const PERMISOS = { excel: 'fichas.excel', siaps: 'reporte.generar' };

  /* Sin decir cuál (o con una que no existe o no permitida), las fichas en
     Excel. El menú lateral lee data-descarga para marcar la que está a la vista. */
  function abrirVista(cual) {
    if (!SESION.puede('fichas.excel') && !SESION.puede('reporte.generar')) return;
    let clave = Object.prototype.hasOwnProperty.call(DESCARGAS, cual) ? cual : 'excel';
    if (!SESION.puede(PERMISOS[clave])) clave = clave === 'excel' ? 'siaps' : 'excel';
    if (!SESION.puede(PERMISOS[clave])) return;
    const vista = $('view-reporte');
    vista.dataset.descarga = clave;
    vista.setAttribute('aria-labelledby', DESCARGAS[clave]);
    vista.querySelectorAll('.descarga').forEach(function (bloque) { bloque.hidden = bloque.dataset.descarga !== clave; });
    cambiarVista('reporte');
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
  }

  /* Quien no ve todas las fichas: el subtítulo dice de qué EBS saldrán. */
  function textoDelAlcance() {
    if (SESION.puede('ficha.ver.todas')) return;
    const u = SESION.usuario() || {};
    const codigos = [u.equipoCodigo].concat(Array.isArray(u.equiposApoyoCodigos) ? u.equiposApoyoCodigos : [])
      .filter(function (c, i, lista) { return c && lista.indexOf(c) === i; });
    const sub = $('excelAlcance');
    if (!sub) return;
    sub.textContent = codigos.length ? 'Sólo trae las fichas de ' + codigos.join(', ') + '.' :
      'Su cuenta no tiene un EBS asignado: pida a la coordinación que se lo asigne.';
    sub.hidden = false;
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (SESION.puede('reporte.generar')) {
      const p = mesAnterior();
      $('reporteDesde').value = p.desde;
      $('reporteHasta').value = p.hasta;
      $('formReporte').addEventListener('submit', revisar);
      $('btnReporteDescargar').addEventListener('click', descargar);
    }
    if (!SESION.puede('fichas.excel')) return;
    textoDelAlcance();
    fijarPeriodoExcel('mes-anterior');
    document.querySelectorAll('[data-periodo-excel]').forEach(function (boton) {
      boton.addEventListener('click', function () { fijarPeriodoExcel(boton.dataset.periodoExcel); });
    });
    ['excelDesde', 'excelHasta'].forEach(function (id) {
      $(id).addEventListener('input', alCambiarPeriodoExcel);
      $(id).addEventListener('change', alCambiarPeriodoExcel);
    });
    $('formExcel').addEventListener('submit', descargarExcel);
  });

  window.REPORTE_SISPRO = { abrir: abrirVista };
})();
