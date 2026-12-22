/* =========================================================
   Encuesta_APS — Descargas (vista «reporte»)
   ---------------------------------------------------------
   Las fichas en Excel, las fichas en PDF y el archivo plano APS124CCFP del
   anexo técnico para PISIS. El Excel lo tienen todos los roles
   (fichas.excel, desde 2026-12-16): el personal asistencial baja sólo las
   fichas de su EBS y los que apoya, y el servidor lo hace cumplir. Los PDF
   (fichas.pdf, RN-235), todos los roles, con la regla de la impresión de una
   ficha. El plano, sólo quienes tienen reporte.generar (coordinación,
   administrador y maestro). Es la vista «Descargas» del apartado
   «Reportes»: cada descarga tiene su ítem en el menú lateral (tableros.js) y
   se ve una a la vez; abrir('excel'), abrir('pdf') o abrir('siaps').

   Todo contra /api/reporte_sispro (POST):
     Revisar            el resumen: cuántos registros saldrían y qué
                        variables quedan vacías o sin código, con los
                        códigos de ficha a corregir. No trae datos personales.
     Descargar archivo  el .TXT, que luego se firma digitalmente fuera de la
                        aplicación y se carga en PISIS.
     Descargar Excel    las fichas del período, legibles, en un .xlsx.

   Y contra /api/fichas_pdf (POST), las fichas en PDF: el resumen se pide a
   cada cambio de filtro (cuántos archivos saldrían y las opciones de los
   demás filtros, sin datos de personas) y la descarga llega como un ZIP que
   se va recibiendo, o como el PDF mismo si es uno solo.

   Todo lo que viene del servidor se pinta con textContent.
   ========================================================= */

(function () {
  'use strict';

  if (typeof SESION === 'undefined') return;

  const $ = function (id) { return document.getElementById(id); };

  /* El aviso breve de la aplicación (app.js), en la esquina y sin velo; el
     toast de SweetAlert hereda el fondo oscuro de sus ventanas modales. */
  function avisar(texto, tipo) {
    if (typeof mostrarAvisoBreve === 'function' && document.getElementById('toastContainer')) {
      mostrarAvisoBreve(texto, tipo || 'info');
    } else if (typeof Swal !== 'undefined') {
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

  /* Guarda lo descargado con el nombre que se le da. `esperaMs`: cuánto
     dura el enlace temporal; un ZIP grande tarda más en copiarse. */
  function guardarBlob(contenido, nombre, esperaMs) {
    const url = URL.createObjectURL(contenido);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, esperaMs || 1000);
  }

  /* Baja la respuesta como archivo con el nombre que manda el servidor. */
  async function guardarComoArchivo(respuesta, nombrePorDefecto) {
    const nombre = respuesta.headers.get('X-Nombre-Archivo') || nombrePorDefecto;
    guardarBlob(await respuesta.blob(), nombre);
    return nombre;
  }

  /* El nombre de un archivo, que en pantallas angostas se parte después de
     un «_», no a mitad de una fecha. */
  function nombreConCortes(destino, nombre) {
    destino.textContent = '';
    nombre.split('_').forEach(function (parte, i, partes) {
      const ultima = i === partes.length - 1;
      destino.appendChild(document.createTextNode(ultima ? parte : parte + '_'));
      if (!ultima) destino.appendChild(document.createElement('wbr'));
    });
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
    nombreConCortes($('excelNombre'), nombre);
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
     Fichas en PDF (RN-235)
     ---------------------------------------------------------
     Un PDF por integrante, para subirlo a su historia clínica, o uno por
     ficha completa, de muchas fichas a la vez. Qué entra y quién puede
     llevárselo lo decide el servidor (api/_fichas_pdf.js): aquí sólo se
     piden el resumen y el archivo. */

  /* Doce meses hasta hoy: el servidor admite hasta un año. */
  function ultimoAnio() {
    const hoy = new Date();
    return { desde: fechaIso(new Date(hoy.getFullYear() - 1, hoy.getMonth(), hoy.getDate() + 1)), hasta: fechaIso(hoy) };
  }

  const PERIODOS_PDF = { mes: mesActual, 'mes-anterior': mesAnterior, anio: ultimoAnio };
  const FILTROS_PDF = ['pdfEbs', 'pdfTerritorio', 'pdfEapb', 'pdfResponsable'];

  /* turno: el último resumen pedido (uno viejo que llega tarde no se pinta);
     control: la descarga en curso, para cancelarla. */
  const pdf = { turno: 0, espera: null, resumen: null, control: null, combos: {}, vigia: null, bloqueada: false };

  function numero(n) { return Number(n || 0).toLocaleString('es-CO'); }

  function megas(bytes) {
    return (bytes / 1048576).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' MB';
  }

  function codigosDeSusEbs() {
    const u = SESION.usuario() || {};
    return [u.equipoCodigo].concat(Array.isArray(u.equiposApoyoCodigos) ? u.equiposApoyoCodigos : [])
      .filter(function (c, i, lista) { return c && lista.indexOf(c) === i; });
  }

  function modoPdf() {
    const elegido = document.querySelector('input[name="pdfModo"]:checked');
    return elegido ? elegido.value : 'persona';
  }

  function filtrosPdf() {
    return {
      modo: modoPdf(), desde: $('pdfDesde').value, hasta: $('pdfHasta').value,
      ebs: $('pdfEbs').value, territorio: $('pdfTerritorio').value, eapb: $('pdfEapb').value,
      responsable: $('pdfResponsable').value,
      buscar: $('pdfBuscar').value.trim()
    };
  }

  function mostrarErrorPdf(texto) {
    $('pdfError').textContent = texto;
    $('pdfError').hidden = !texto;
  }

  function problemaDelPeriodoPdf(f) {
    if (!f.desde || !f.hasta) return 'Indique las dos fechas del período.';
    if (f.desde > f.hasta) return 'La fecha inicial es posterior a la final.';
    if ((new Date(f.hasta) - new Date(f.desde)) / 86400000 >= 366) return 'El período no puede superar un año.';
    return null;
  }

  function avancePdf(texto) {
    $('pdfProgreso').textContent = texto || '';
    $('pdfProgreso').hidden = !texto;
  }

  /* Las opciones que manda el servidor (las que hay en el período con los
     demás filtros puestos). Lo elegido se conserva aunque ya no aparezca:
     así se puede quitar. */
  function llenarOpcionesPdf(select, opciones, todos) {
    const actual = select.value;
    const textoActual = select.selectedIndex >= 0 ? select.options[select.selectedIndex].textContent : actual;
    select.textContent = '';
    const primera = elemento('option', null, todos);
    primera.value = '';
    select.appendChild(primera);
    opciones.forEach(function (o) {
      const opcion = elemento('option', null, o.texto);
      opcion.value = o.valor;
      select.appendChild(opcion);
    });
    if (actual && !opciones.some(function (o) { return o.valor === actual; })) {
      const opcion = elemento('option', null, textoActual);
      opcion.value = actual;
      select.appendChild(opcion);
    }
    select.value = actual;
    if (pdf.combos[select.id]) pdf.combos[select.id]();
  }

  function puedeDescargarPdf() {
    const r = pdf.resumen;
    return Boolean(r) && r.archivos > 0 && r.archivos <= r.maximo && !pdf.control;
  }

  function pintarResumenPdf(r) {
    pdf.resumen = r;
    const porPersona = r.modo === 'persona';

    const cifras = $('pdfCifras');
    cifras.textContent = '';
    cifras.appendChild(cifra(numero(r.archivos), porPersona ? 'PDF, uno por integrante' : 'PDF, uno por ficha'));
    if (porPersona) cifras.appendChild(cifra(numero(r.fichas), r.fichas === 1 ? 'ficha' : 'fichas'));
    else cifras.appendChild(cifra(numero(r.personas), r.personas === 1 ? 'persona en ella' : 'personas en ellas'));

    const avisos = [];
    if (r.archivos === 0) avisos.push('Con estos filtros no hay fichas que usted pueda imprimir en el período.');
    if (r.archivos > r.maximo) {
      avisos.push('Son ' + numero(r.archivos) + ' archivos y una descarga admite hasta ' + numero(r.maximo) +
        '. Acote el período o filtre por EBS o territorio.');
    }
    if (r.sinDocumento > 0) {
      avisos.push((r.sinDocumento === 1 ? '1 persona no tiene' : numero(r.sinDocumento) + ' personas no tienen') +
        ' número de documento: su archivo empieza por «SIN-DOCUMENTO» y lleva el código de la ficha.');
    }
    if (r.ajenas > 0) {
      avisos.push((r.ajenas === 1 ? '1 ficha del período no entra: la diligenció' : numero(r.ajenas) +
        ' fichas del período no entran: las diligenció') + ' otra persona de su EBS. Las imprime quien las diligenció o la coordinación.');
    }
    const lista = $('pdfAvisos');
    lista.textContent = '';
    avisos.forEach(function (texto) {
      const item = elemento('li', 'reporte__aviso');
      item.appendChild(elemento('i', 'ph ph-warning')).setAttribute('aria-hidden', 'true');
      item.appendChild(elemento('span', null, texto));
      lista.appendChild(item);
    });
    lista.hidden = avisos.length === 0;

    const varios = r.archivos > 1;
    $('pdfIconoArchivo').className = 'ph ' + (varios ? 'ph-file-zip' : 'ph-file-pdf');
    $('pdfGuardaComo').textContent = r.archivos === 1 ? 'Se guarda como un PDF:' : 'Se guarda como';
    nombreConCortes($('pdfNombre'), varios ? r.nombreArchivo
      : r.archivos === 1 ? (porPersona ? 'documento_AAAAMMDD.pdf' : 'código-de-la-ficha.pdf') : '—');

    const boton = $('btnPdfDescargar');
    boton.querySelector('span').textContent = varios ? 'Descargar ' + numero(r.archivos) + ' PDF' : 'Descargar PDF';
    boton.disabled = !puedeDescargarPdf();

    const o = r.opciones || {};
    llenarOpcionesPdf($('pdfEbs'), (o.ebs || []).map(function (c) { return { valor: c, texto: c }; }), 'Todos los EBS');
    llenarOpcionesPdf($('pdfTerritorio'), (o.territorios || []).map(function (t) {
      return { valor: t.codigo, texto: t.nombre ? t.codigo + ' — ' + t.nombre : t.codigo };
    }), 'Todos los territorios');
    llenarOpcionesPdf($('pdfEapb'), (o.eapbs || []).map(function (e) {
      return { valor: e.clave, texto: e.nombre };
    }), 'Todas las EAPB');
    llenarOpcionesPdf($('pdfResponsable'), (o.responsables || []).map(function (p) {
      return { valor: String(p.id), texto: p.nombre };
    }), 'Todo el personal');
  }

  function sinResumenPdf() {
    pdf.resumen = null;
    $('pdfCifras').textContent = '';
    $('pdfAvisos').textContent = '';
    $('pdfAvisos').hidden = true;
    nombreConCortes($('pdfNombre'), '—');
    $('btnPdfDescargar').disabled = true;
  }

  async function resumirPdf() {
    const f = filtrosPdf();
    const turno = ++pdf.turno;
    const problema = problemaDelPeriodoPdf(f);
    if (problema) { sinResumenPdf(); mostrarErrorPdf(problema); return; }
    mostrarErrorPdf('');
    $('formPdf').setAttribute('aria-busy', 'true');
    try {
      const respuesta = await fetch('/api/fichas_pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ formato: 'resumen' }, f))
      });
      if (turno !== pdf.turno) return;
      if (!respuesta.ok) throw new Error(await errorDe(respuesta));
      const r = await respuesta.json();
      if (turno !== pdf.turno) return;
      pintarResumenPdf(r);
    } catch (error) {
      if (turno !== pdf.turno) return;
      sinResumenPdf();
      mostrarErrorPdf('No fue posible revisar qué sale con estos filtros: ' + error.message);
    } finally {
      if (turno === pdf.turno && !pdf.control) $('formPdf').setAttribute('aria-busy', 'false');
    }
  }

  /* Cada cambio de filtro pide el resumen; varios seguidos, uno solo. */
  function pedirResumenPdf(demoraMs) {
    clearTimeout(pdf.espera);
    pdf.espera = setTimeout(resumirPdf, demoraMs === undefined ? 250 : demoraMs);
  }

  function alCambiarPeriodoPdf() {
    const desde = $('pdfDesde').value;
    const hasta = $('pdfHasta').value;
    document.querySelectorAll('[data-periodo-pdf]').forEach(function (boton) {
      const p = PERIODOS_PDF[boton.dataset.periodoPdf]();
      boton.setAttribute('aria-pressed', p.desde === desde && p.hasta === hasta ? 'true' : 'false');
    });
  }

  function fijarPeriodoPdf(clave) {
    const p = PERIODOS_PDF[clave]();
    $('pdfDesde').value = p.desde;
    $('pdfHasta').value = p.hasta;
    alCambiarPeriodoPdf();
  }

  function pdfOcupado(activo) {
    ['pdfDesde', 'pdfHasta', 'pdfBuscar'].concat(FILTROS_PDF).forEach(function (id) {
      $(id).disabled = activo;
      if ($(id + 'Buscar')) $(id + 'Buscar').disabled = activo;
    });
    document.querySelectorAll('[data-periodo-pdf], input[name="pdfModo"]').forEach(function (el) { el.disabled = activo; });
    $('btnPdfDescargar').disabled = activo || !puedeDescargarPdf();
    $('btnPdfCancelar').hidden = !activo;
    $('formPdf').setAttribute('aria-busy', activo ? 'true' : 'false');
  }

  /* Pantalla bloqueada (RN-223.6) a mitad de una descarga: se cancela y no
     se guarda nada. */
  function vigilarBloqueo(activo) {
    if (pdf.vigia) { pdf.vigia.disconnect(); pdf.vigia = null; }
    pdf.bloqueada = false;
    if (!activo || typeof MutationObserver !== 'function') return;
    pdf.vigia = new MutationObserver(function () {
      if (!document.documentElement.classList.contains('pantalla-bloqueada') || !pdf.control) return;
      pdf.bloqueada = true;
      if (typeof pdf.control.abort === 'function') pdf.control.abort();
    });
    pdf.vigia.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }

  /* El ZIP llega por partes mientras el servidor genera los PDF: se va
     diciendo cuánto ha llegado. */
  async function recibirConAvance(respuesta, alAvanzar) {
    const tipo = respuesta.headers.get('Content-Type') || 'application/octet-stream';
    if (!respuesta.body || typeof respuesta.body.getReader !== 'function') return respuesta.blob();
    const lector = respuesta.body.getReader();
    const trozos = [];
    let recibidos = 0;
    for (;;) {
      const paso = await lector.read();
      if (paso.done) break;
      if (pdf.bloqueada) throw Object.assign(new Error('Pantalla bloqueada'), { name: 'AbortError' });
      trozos.push(paso.value);
      recibidos += paso.value.length;
      alAvanzar(recibidos);
    }
    return new Blob(trozos, { type: tipo });
  }

  async function descargarPdf(evento) {
    if (evento) evento.preventDefault();
    if (pdf.control) return;
    const f = filtrosPdf();
    const problema = problemaDelPeriodoPdf(f);
    if (problema) { mostrarErrorPdf(problema); return; }
    mostrarErrorPdf('');
    clearTimeout(pdf.espera);

    const control = typeof AbortController === 'function' ? new AbortController() : null;
    pdf.control = control || {};
    pdfOcupado(true);
    vigilarBloqueo(true);
    const esperados = pdf.resumen ? pdf.resumen.archivos : 0;
    avancePdf('Preparando ' + (esperados > 1 ? numero(esperados) + ' PDF' : 'el PDF') + '…');
    try {
      const respuesta = await fetch('/api/fichas_pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({ formato: 'pdf' }, f)),
        signal: control ? control.signal : undefined
      });
      if (!respuesta.ok) throw new Error(await errorDe(respuesta));
      const nombre = respuesta.headers.get('X-Nombre-Archivo') || 'Fichas_PDF.zip';
      const total = Number(respuesta.headers.get('X-Archivos')) || esperados;
      const contenido = await recibirConAvance(respuesta, function (bytes) {
        avancePdf((total > 1 ? 'Generando ' + numero(total) + ' PDF… ' : 'Recibiendo el PDF… ') + megas(bytes) + ' recibidos');
      });
      guardarBlob(contenido, nombre, 60000);
      avisar('Archivo ' + nombre + ' descargado', 'success');
    } catch (error) {
      if (error && error.name === 'AbortError') {
        if (pdf.bloqueada) mostrarErrorPdf('La descarga se canceló al bloquearse la pantalla. No se guardó nada.');
        else avisar('Descarga cancelada', 'info');
      } else if (error instanceof TypeError) {
        mostrarErrorPdf('La conexión se cortó antes de terminar y no se guardó nada. Intente de nuevo o acote los filtros.');
      } else {
        mostrarErrorPdf('No fue posible generar los PDF: ' + (error && error.message ? error.message : 'error desconocido'));
      }
    } finally {
      vigilarBloqueo(false);
      pdf.control = null;
      avancePdf('');
      pdfOcupado(false);
    }
  }

  /* Quien no ve todas las fichas: el subtítulo dice de cuáles saldrán. */
  function textoDelAlcancePdf() {
    const sub = $('pdfAlcance');
    if (!sub || SESION.puede('ficha.ver.todas')) return;
    const codigos = codigosDeSusEbs();
    const todasLasDelEquipo = SESION.puede('ficha.evolucionar.equipo') || SESION.puede('ficha.corregir.equipo');
    sub.textContent = codigos.length === 0 ? 'Su cuenta no tiene un EBS asignado: pida a la coordinación que se lo asigne.'
      : 'Sólo trae fichas de ' + codigos.join(', ') + (todasLasDelEquipo ? '.' : ': las que usted diligenció o le autorizaron corregir.');
    sub.hidden = false;
  }

  function iniciarPdf() {
    textoDelAlcancePdf();
    /* Con un solo EBS no hay entre qué elegir. */
    if (!SESION.puede('ficha.ver.todas') && codigosDeSusEbs().length <= 1) $('pdfEbs').closest('.field').hidden = true;
    if (window.PRODUCTIVIDAD && typeof window.PRODUCTIVIDAD.crearCombo === 'function') {
      FILTROS_PDF.forEach(function (id) { pdf.combos[id] = window.PRODUCTIVIDAD.crearCombo($(id)); });
    }
    fijarPeriodoPdf('mes-anterior');
    document.querySelectorAll('[data-periodo-pdf]').forEach(function (boton) {
      boton.addEventListener('click', function () { fijarPeriodoPdf(boton.dataset.periodoPdf); pedirResumenPdf(0); });
    });
    ['pdfDesde', 'pdfHasta'].forEach(function (id) {
      $(id).addEventListener('change', function () { alCambiarPeriodoPdf(); pedirResumenPdf(); });
    });
    document.querySelectorAll('input[name="pdfModo"]').forEach(function (radio) {
      radio.addEventListener('change', function () { pedirResumenPdf(0); });
    });
    FILTROS_PDF.forEach(function (id) { $(id).addEventListener('change', function () { pedirResumenPdf(0); }); });
    $('pdfBuscar').addEventListener('input', function () { pedirResumenPdf(500); });
    /* Enter en la búsqueda busca; descargar es el botón. */
    $('pdfBuscar').addEventListener('keydown', function (evento) {
      if (evento.key === 'Enter') { evento.preventDefault(); pedirResumenPdf(0); }
    });
    $('formPdf').addEventListener('submit', descargarPdf);
    $('btnPdfCancelar').addEventListener('click', function () {
      if (pdf.control && typeof pdf.control.abort === 'function') pdf.control.abort();
    });
  }

  /* ---------------------------------------------------------
     Cuál descarga se ve
     --------------------------------------------------------- */

  /* Cada descarga y el título que nombra la vista mientras está a la vista,
     en el orden del menú. */
  const DESCARGAS = { excel: 'excelTitulo', pdf: 'pdfTitulo', siaps: 'reporteTitulo' };

  /* Cada descarga y el permiso que la abre. */
  const PERMISOS = { excel: 'fichas.excel', pdf: 'fichas.pdf', siaps: 'reporte.generar' };

  /* Sin decir cuál (o con una que no existe o no permitida), la primera que
     permite su rol: las fichas en Excel. El menú lateral lee data-descarga
     para marcar la que está a la vista. */
  function abrirVista(cual) {
    const permitidas = Object.keys(DESCARGAS).filter(function (k) { return SESION.puede(PERMISOS[k]); });
    if (permitidas.length === 0) return;
    const clave = permitidas.indexOf(cual) !== -1 ? cual : permitidas[0];
    const vista = $('view-reporte');
    vista.dataset.descarga = clave;
    vista.setAttribute('aria-labelledby', DESCARGAS[clave]);
    vista.querySelectorAll('.descarga').forEach(function (bloque) { bloque.hidden = bloque.dataset.descarga !== clave; });
    cambiarVista('reporte');
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
    /* Al abrirla, lo que hay hoy con los filtros que tenía. */
    if (clave === 'pdf' && !pdf.control) pedirResumenPdf(0);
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
    if (SESION.puede('fichas.pdf') && $('formPdf')) iniciarPdf();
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
