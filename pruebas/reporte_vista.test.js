/* =========================================================================
   Vista «Descargas» (fichas en Excel y archivo SI-APS) en el navegador (jsdom)
   -------------------------------------------------------------------------
       node pruebas/reporte_vista.test.js

   Monta index.html con una sesión en caché y un fetch simulado, y comprueba
   que la vista sólo aparece con reporte.generar, que cada descarga tiene su
   ítem en el menú lateral y se ve sola, que pide el resumen y el
   archivo por POST con la cabecera anti-CSRF, que pinta lo que devuelve el
   servidor como texto (nunca como HTML) y que dispara la descarga.

   No necesita base de datos ni servidor.
   ========================================================================= */

'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const roles = require('../roles.js');

const RAIZ = path.join(__dirname, '..');

let pasadas = 0;
let fallidas = 0;

function verificar(nombre, condicion, detalle) {
  if (condicion) {
    pasadas++;
    console.log('  OK   ' + nombre);
  } else {
    fallidas++;
    console.log('  FALLA ' + nombre + (detalle !== undefined ? '  -> ' + detalle : ''));
  }
}

const RESUMEN = {
  nombreArchivo: 'APS124CCFP20260831NI000805027289.TXT',
  periodo: { desde: '2026-08-01', hasta: '2026-08-31' },
  fichas: { enElPeriodo: 5, incluidas: 3, sinConsentimiento: 1, noCerradas: 1, visitasAnterioresDelMismoHogar: 0 },
  registros: { tipo2: 3, tipo3: 9, total: 12 },
  incidencias: {
    total: 4,
    detalle: [
      { tipoRegistro: 2, variable: 4, nombre: 'Subregión vivienda', problema: 'Obligatoria y vacía', cantidad: 3, fichas: ['F-1', 'F-2'] },
      { tipoRegistro: 3, variable: 9, nombre: '<img src=x onerror="window.__inyectado=1">', problema: 'La respuesta «OT» no tiene código en el anexo', cantidad: 1, fichas: ['F-3'] }
    ]
  },
  avisos: ['Falta el código de subregión (variable 4).']
};

function perfil(rol) {
  return {
    id: 7, rol: rol, nivel: roles.nivelDe(rol), rolEtiqueta: roles.etiquetaDeRol(rol),
    nombre: 'Prueba ' + rol, tipoId: 'CC', documento: '1144099011', equipoCodigo: 'EBS12',
    permisos: roles.permisosDe(rol), debeCambiarClave: false
  };
}

function montar(rol) {
  const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/', pretendToBeVisual: true });
  const w = dom.window;

  const almacen = { aps_sesion_usuario: JSON.stringify(perfil(rol)) };
  Object.defineProperty(w, 'localStorage', {
    value: {
      getItem: function (k) { return k in almacen ? almacen[k] : null; },
      setItem: function (k, v) { almacen[k] = String(v); },
      removeItem: function (k) { delete almacen[k]; }
    },
    configurable: true
  });
  w.navigator.geolocation = { getCurrentPosition: function () {} };
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.Headers = Headers;
  w.Request = Request;
  w.URL.createObjectURL = function () { return 'blob:reporte'; };
  w.URL.revokeObjectURL = function () {};
  w.__descargas = [];
  w.HTMLAnchorElement.prototype.click = function () { w.__descargas.push(this.download); };

  /* fetch simulado: se instala antes que sesion.js, que lo envuelve. */
  w.__peticiones = [];
  w.fetch = function (url, opciones) {
    if (String(url).indexOf('/api/reporte_sispro') === -1) return Promise.reject(new Error('sin red'));
    const cuerpo = JSON.parse(opciones.body);
    w.__peticiones.push({ metodo: opciones.method, cuerpo: cuerpo, csrf: opciones.headers.get('X-Requested-With') });
    if (cuerpo.formato === 'archivo') {
      return Promise.resolve({
        ok: true, status: 200,
        headers: { get: function (h) { return h === 'X-Nombre-Archivo' ? RESUMEN.nombreArchivo : null; } },
        blob: function () { return Promise.resolve(new w.Blob(['1|NI|805027289\r\n'])); }
      });
    }
    if (cuerpo.formato === 'excel') {
      return Promise.resolve({
        ok: true, status: 200,
        headers: { get: function (h) { return h === 'X-Nombre-Archivo' ? 'Fichas_caracterizacion_20260801_20260831.xlsx' : null; } },
        blob: function () { return Promise.resolve(new w.Blob(['PK'])); }
      });
    }
    return Promise.resolve({
      ok: true, status: 200,
      headers: { get: function () { return null; } },
      json: function () { return Promise.resolve(JSON.parse(JSON.stringify(RESUMEN))); }
    });
  };

  const fuentes = ['sesion.js', 'catalogos_sispro.js', 'catalogos.js', 'anexo.js', 'direccion.js', 'geocodificacion.js',
    'reglas.js', 'formulario.js', 'cups.js', 'correccion.js', 'pruebas/_boveda_abierta.js', 'captura_local.js', 'app.js', 'roles.js', 'usuarios.js', 'reporte.js',
    'productividad.js', 'tableros.js']
    .map(function (f) { return fs.readFileSync(path.join(RAIZ, f), 'utf8'); })
    .join('\n;\n');
  w.eval(fuentes);
  w.document.dispatchEvent(new w.Event('DOMContentLoaded', { bubbles: true }));
  return w;
}

function esperar(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function opcionesDelMenu(w) {
  return Array.from(w.document.querySelectorAll('#menuUsuario .app-menu__item')).map(function (b) { return b.textContent.trim(); });
}

async function principal() {
  console.log('\n=== 1. Con reporte.generar (maestro) ===');

  const w = montar('maestro');
  const doc = w.document;

  verificar('el menú del usuario ofrece «Reportes»', opcionesDelMenu(w).indexOf('Reportes') !== -1,
    opcionesDelMenu(w).join(', '));

  const hoy = new Date();
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
  const fin = new Date(hoy.getFullYear(), hoy.getMonth(), 0);
  const iso = function (d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  verificar('por defecto propone el mes anterior completo',
    doc.getElementById('reporteDesde').value === iso(inicio) && doc.getElementById('reporteHasta').value === iso(fin),
    doc.getElementById('reporteDesde').value + ' / ' + doc.getElementById('reporteHasta').value);

  Array.from(doc.querySelectorAll('#menuUsuario .app-menu__item'))
    .find(function (b) { return b.textContent.trim() === 'Reportes'; }).click();
  const itemsDescargas = Array.from(doc.querySelectorAll('#reportesGrupoDescargas ~ [data-reporte]'));
  verificar('el grupo Descargas del menú lateral trae «Fichas en Excel» primero y «Archivo plano SI-APS» después',
    itemsDescargas.map(function (b) { return b.dataset.reporte + ':' + b.textContent.trim(); }).join('|') ===
      'excel:Fichas en Excel|siaps:Archivo plano SI-APS' && itemsDescargas.every(function (b) { return !b.hidden; }),
    itemsDescargas.map(function (b) { return b.textContent.trim(); }).join('|'));

  /* Una descarga a la vista: la marcada en el menú, con su título nombrando la vista. */
  const aLaVista = function (cual, titulo) {
    const vista = doc.getElementById('view-reporte');
    const otra = cual === 'excel' ? 'siaps' : 'excel';
    return vista.classList.contains('is-active') && vista.dataset.descarga === cual &&
      vista.getAttribute('aria-labelledby') === titulo && doc.getElementById(titulo).textContent.trim() !== '' &&
      !vista.querySelector('.descarga[data-descarga="' + cual + '"]').hidden &&
      vista.querySelector('.descarga[data-descarga="' + otra + '"]').hidden &&
      doc.querySelector('#reportesMenu [data-reporte="' + cual + '"]').getAttribute('aria-current') === 'page' &&
      doc.querySelector('#reportesMenu [data-reporte="' + otra + '"]').getAttribute('aria-current') === null;
  };
  doc.querySelector('#reportesMenu [data-reporte="excel"]').click();
  verificar('«Fichas en Excel» en el menú lateral abre sólo las fichas en Excel', aLaVista('excel', 'excelTitulo'));
  doc.querySelector('#reportesMenu [data-reporte="siaps"]').click();
  verificar('«Archivo plano SI-APS» abre sólo el archivo plano', aLaVista('siaps', 'reporteTitulo'));

  doc.getElementById('reporteDesde').value = '2026-08-31';
  doc.getElementById('reporteHasta').value = '2026-08-01';
  doc.getElementById('formReporte').dispatchEvent(new w.Event('submit', { cancelable: true }));
  await esperar(20);
  verificar('fechas al revés: avisa y no llama al servidor',
    !doc.getElementById('reporteError').hidden && w.__peticiones.length === 0, doc.getElementById('reporteError').textContent);

  doc.getElementById('reporteDesde').value = '2026-08-01';
  doc.getElementById('reporteHasta').value = '2026-08-31';
  doc.getElementById('formReporte').dispatchEvent(new w.Event('submit', { cancelable: true }));
  await esperar(50);
  const primera = w.__peticiones[0] || {};
  verificar('«Revisar» pide el resumen por POST con la cabecera anti-CSRF',
    primera.metodo === 'POST' && primera.cuerpo && primera.cuerpo.formato === 'resumen' &&
    primera.cuerpo.desde === '2026-08-01' && primera.csrf === 'fetch', JSON.stringify(primera));

  const resultado = doc.getElementById('reporteResultado');
  verificar('pinta el resumen con el nombre del archivo', !resultado.hidden && resultado.textContent.indexOf(RESUMEN.nombreArchivo) !== -1);
  verificar('las cifras: fichas, familias, integrantes e incidencias',
    Array.from(resultado.querySelectorAll('.reporte__cifra-valor')).map(function (x) { return x.textContent; }).join(',') === '3,3,9,4');
  verificar('explica qué fichas no entran', /1 sin consentimiento/.test(resultado.textContent) && /1 sin cerrar/.test(resultado.textContent));
  verificar('muestra el aviso de la subregión', resultado.querySelectorAll('.reporte__aviso').length === 1);
  verificar('una fila por incidencia', resultado.querySelectorAll('.reporte__tabla tbody tr').length === 2);
  verificar('lo que llega del servidor se pinta como texto, no como HTML',
    resultado.querySelector('img') === null && w.__inyectado === undefined &&
    resultado.textContent.indexOf('<img src=x') !== -1);

  doc.getElementById('btnReporteDescargar').click();
  await esperar(50);
  const segunda = w.__peticiones[1] || {};
  verificar('«Descargar archivo» pide el archivo por POST', segunda.metodo === 'POST' && segunda.cuerpo && segunda.cuerpo.formato === 'archivo',
    JSON.stringify(segunda));
  verificar('y lo descarga con el nombre oficial', w.__descargas[0] === RESUMEN.nombreArchivo, JSON.stringify(w.__descargas));

  w.REPORTES.abrir('excel');
  verificar('REPORTES.abrir(\'excel\') vuelve a las fichas en Excel', aLaVista('excel', 'excelTitulo'));
  const pulsado = function (clave) {
    return doc.querySelector('[data-periodo-excel="' + clave + '"]').getAttribute('aria-pressed') === 'true';
  };
  const nombreExcel = function () { return doc.getElementById('excelNombre').textContent.trim(); };
  const sinGuiones = function (fecha) { return fecha.replace(/-/g, ''); };
  verificar('«Fichas en Excel» propone el mes anterior, con «Mes anterior» marcado', doc.getElementById('excelDesde').value === iso(inicio) &&
    doc.getElementById('excelHasta').value === iso(fin) && pulsado('mes-anterior') && !pulsado('mes'));
  verificar('y dice con qué nombre se guardará el libro',
    nombreExcel() === 'Fichas_caracterizacion_' + sinGuiones(iso(inicio)) + '_' + sinGuiones(iso(fin)) + '.xlsx', nombreExcel());
  doc.querySelector('[data-periodo-excel="mes"]').click();
  verificar('«Este mes» va del primero del mes a hoy',
    doc.getElementById('excelDesde').value === iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)) &&
    doc.getElementById('excelHasta').value === iso(hoy) && pulsado('mes') && !pulsado('mes-anterior') &&
    nombreExcel().indexOf('_' + sinGuiones(iso(hoy)) + '.xlsx') !== -1, nombreExcel());
  verificar('el libro dice qué hojas trae',
    Array.from(doc.querySelectorAll('#descargaExcel .descarga__hojas li')).map(function (li) { return li.textContent.trim(); }).join(',') ===
      'Resumen,Fichas,Familias,Integrantes,Acciones,Seguimientos,Alertas');

  const escribir = function (id, valor) {
    doc.getElementById(id).value = valor;
    doc.getElementById(id).dispatchEvent(new w.Event('input', { bubbles: true }));
  };
  escribir('excelDesde', '2026-08-31');
  escribir('excelHasta', '2026-08-01');
  verificar('con fechas a mano no queda marcado ningún período de un toque, y al revés no hay nombre',
    !pulsado('mes') && !pulsado('mes-anterior') && nombreExcel() === '—', nombreExcel());
  doc.getElementById('formExcel').dispatchEvent(new w.Event('submit', { cancelable: true }));
  await esperar(20);
  verificar('Excel con fechas al revés: avisa y no llama al servidor',
    !doc.getElementById('excelError').hidden && w.__peticiones.length === 2, doc.getElementById('excelError').textContent);
  escribir('excelDesde', '2026-08-01');
  escribir('excelHasta', '2026-08-31');
  doc.getElementById('formExcel').dispatchEvent(new w.Event('submit', { cancelable: true }));
  await esperar(50);
  const tercera = w.__peticiones[2] || {};
  verificar('«Descargar Excel» pide el libro por POST con la cabecera anti-CSRF',
    tercera.metodo === 'POST' && tercera.cuerpo && tercera.cuerpo.formato === 'excel' && tercera.cuerpo.desde === '2026-08-01' &&
    tercera.csrf === 'fetch', JSON.stringify(tercera));
  verificar('y lo descarga con el nombre que manda el servidor, el mismo que anunciaba',
    w.__descargas[1] === 'Fichas_caracterizacion_20260801_20260831.xlsx' && w.__descargas[1] === nombreExcel(),
    JSON.stringify(w.__descargas) + ' / ' + nombreExcel());

  console.log('\n=== 2. Sin reporte.generar (enfermería): sólo las fichas en Excel de su EBS ===');

  const w2 = montar('enfermeria');
  verificar('el menú ofrece Reportes', opcionesDelMenu(w2).indexOf('Reportes') !== -1, opcionesDelMenu(w2).join(', '));
  const itemExcel = w2.document.querySelector('#reportesMenu [data-reporte="excel"]');
  const itemSiaps = w2.document.querySelector('#reportesMenu [data-reporte="siaps"]');
  verificar('en el menú lateral ve «Fichas en Excel» y no el plano SI-APS', itemExcel && !itemExcel.hidden && itemSiaps && itemSiaps.hidden);
  w2.REPORTE_SISPRO.abrir('siaps');
  const vista2 = w2.document.getElementById('view-reporte');
  verificar('pedir el plano abre las fichas en Excel', vista2.classList.contains('is-active') && vista2.dataset.descarga === 'excel' &&
    !w2.document.getElementById('descargaExcel').hidden && w2.document.getElementById('descargaSiaps').hidden, vista2.dataset.descarga);
  const alcance2 = w2.document.getElementById('excelAlcance');
  verificar('el subtítulo dice de qué EBS salen', alcance2 && !alcance2.hidden && alcance2.textContent.indexOf('EBS12') !== -1, alcance2 && alcance2.textContent);
  w2.document.getElementById('formExcel').dispatchEvent(new w2.Event('submit', { cancelable: true, bubbles: true }));
  await esperar(50);
  const pedida2 = w2.__peticiones[w2.__peticiones.length - 1];
  verificar('«Descargar Excel» pide el libro por POST', pedida2 && pedida2.cuerpo.formato === 'excel' && pedida2.csrf === 'fetch', JSON.stringify(pedida2));
  verificar('el maestro no ve el aviso de alcance (baja todas)', montar('maestro').document.getElementById('excelAlcance').hidden);

  console.log('\n---------------------------------------------');
  console.log('Pasadas: ' + pasadas + '   Fallidas: ' + fallidas);
  process.exit(fallidas === 0 ? 0 : 1);
}

principal().catch(function (error) {
  console.error(error);
  process.exit(1);
});
