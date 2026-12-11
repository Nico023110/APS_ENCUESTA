/* =========================================================================
   Ítem 10 obligatorio para quien trabaja en varios EBS (diciembre de 2026)
       node pruebas/ebs_obligatorio.test.js

   Con varios EBS el formulario se abría con el ítem 10 vacío y el código de la
   ficha nacía con «SINEQ» (sin equipo). Si la ficha se dejaba para después
   antes de elegirlo, quedaba así para siempre. Ahora:
   1. Al abrir una ficha en blanco se pide el EBS en un diálogo que no se cierra
      sin elegir; el código nace con él.
   2. Al retomar una ficha sin terminar que no lo tiene, también se pide, y el
      «SINEQ» del código pasa a ser el EBS elegido.
   3. Con un solo EBS, para el administrador y en una corrección, nada cambia.
   ========================================================================= */

'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const roles = require('../roles.js');

const RAIZ = path.join(__dirname, '..');
let pasadas = 0;
let fallidas = 0;
function check(nombre, condicion, detalle) {
  if (condicion) { pasadas++; console.log('  OK    ' + nombre); }
  else { fallidas++; console.log('  FALLA ' + nombre + (detalle !== undefined ? '  -> ' + JSON.stringify(detalle) : '')); }
}

const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
const fuentes = ['sesion.js', 'catalogos_sispro.js', 'catalogos.js', 'anexo.js', 'direccion.js', 'geocodificacion.js',
  'reglas.js', 'formulario.js', 'cups.js', 'correccion.js', 'pruebas/_boveda_abierta.js', 'captura_local.js', 'app.js']
  .map(function (f) { return fs.readFileSync(path.join(RAIZ, f), 'utf8'); })
  .join('\n;\n');

function montar(cuenta) {
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/', pretendToBeVisual: true });
  const w = dom.window;
  const rol = cuenta.rol || 'auxiliar_enfermeria';
  const perfil = Object.assign({
    id: 7, rol: rol, nivel: roles.nivelDe(rol), rolEtiqueta: roles.etiquetaDeRol(rol), nombre: 'Prueba',
    tipoId: 'CC', documento: '1144099001', equipoCodigo: null, equiposApoyoCodigos: [],
    permisos: roles.permisosDe(rol), debeCambiarClave: false
  }, cuenta);
  const almacen = { aps_sesion_usuario: JSON.stringify(perfil) };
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
  w.fetch = function () { return Promise.reject(new Error('sin red')); };
  const errores = [];
  w.addEventListener('error', function (e) { errores.push(e.message); });
  w.eval(fuentes + '\n;window.__api = { recolectarDatosFormulario, recordarEnCurso, continuarFichaEnCurso, ' +
    'obtenerFichasEnCurso, leerBorrador, cambiarVista, entrarEnCorreccion, ' +
    'reiniciar: function () { document.getElementById("encuestaForm").reset(); reiniciarEstadoFormulario(); } };');
  w.document.dispatchEvent(new w.Event('DOMContentLoaded', { bubbles: true }));
  const d = w.document;
  const m = {
    w: w, d: d, errores: errores, api: w.__api,
    campo: function () { return d.getElementById('equipoSaludId'); },
    modal: function () { return d.getElementById('modalEquipoVisita'); },
    abierto: function () { return d.getElementById('modalEquipoVisita').hidden === false; },
    botones: function () {
      return Array.prototype.map.call(d.querySelectorAll('#modalEquipoVisitaEleccion [data-equipo]'),
        function (b) { return b.dataset.equipo; });
    },
    pulsar: function (selector) { d.querySelector(selector).dispatchEvent(new w.MouseEvent('click', { bubbles: true })); },
    elegirEnFormulario: function (valor) {
      m.campo().value = valor;
      m.campo().dispatchEvent(new w.Event('input', { bubbles: true }));
      m.campo().dispatchEvent(new w.Event('change', { bubbles: true }));
    },
    codigo: function () { return d.getElementById('codigoFicha').value; },
    vista: function () { return d.querySelector('.view.is-active').id; },
    enCurso: function () { return m.api.obtenerFichasEnCurso().map(function (b) { return b.codigoFicha; }); }
  };
  return m;
}

function esperar(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function borrador(codigo, equipo) {
  return {
    version: 1, guardadoEn: new Date().toISOString(), codigoFicha: codigo, correccion: null,
    datos: { codigoFicha: codigo, equipoSaludId: equipo, consentimiento: 'si', divisionTerritorial: 'Barrio Prueba',
      familias: [] }
  };
}

(async function () {
  console.log('\n=== 1. Varios EBS: se pide al abrir una ficha en blanco ===');
  let m = montar({ equipoCodigo: 'EBS004', equiposApoyoCodigos: ['EBS017', 'EBS006'] });
  await esperar(60);
  check('La aplicación arranca sin errores de JS', m.errores.length === 0, m.errores);
  check('En el Inicio no se pide nada', !m.abierto() && m.vista() === 'view-inicio', m.vista());

  m.api.cambiarVista('nueva');
  await esperar(20);
  check('Al entrar al formulario se pide el EBS de la visita', m.abierto());
  check('  con un botón por cada uno de sus EBS', m.botones().join() === 'EBS004,EBS017,EBS006', m.botones());
  check('  sin «×» para cerrarlo', !m.modal().querySelector('.modal__close'));
  check('  y la ficha todavía no tiene código con EBS', /^76001-SINEQ-/.test(m.codigo()), m.codigo());
  m.d.dispatchEvent(new m.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  m.modal().dispatchEvent(new m.w.MouseEvent('click', { bubbles: true }));
  await esperar(20);
  check('Escape o tocar fuera no lo cierran', m.abierto());

  const identidad = m.codigo().split('-').slice(2).join('-');
  m.pulsar('#modalEquipoVisitaEleccion [data-equipo="EBS017"]');
  await esperar(20);
  check('Al elegir, el diálogo se cierra', !m.abierto());
  check('  el ítem 10 queda con el EBS elegido', m.campo().value === 'EBS017', m.campo().value);
  check('  y el código de la ficha nace con él (mismo celular, consecutivo y fecha)',
    m.codigo() === '76001-EBS017-' + identidad, m.codigo());
  check('  y va en los datos de la ficha', m.api.recolectarDatosFormulario(m.d.getElementById('encuestaForm')).equipoSaludId === 'EBS017');

  m.elegirEnFormulario('EBS006');
  await esperar(20);
  check('Cambiarlo después en el ítem 10 sigue funcionando, sin volver a preguntar',
    !m.abierto() && /^76001-EBS006-/.test(m.codigo()), m.codigo());
  m.elegirEnFormulario('');
  await esperar(20);
  check('Si alguien deja el ítem 10 vacío, se vuelve a pedir', m.abierto());
  m.pulsar('#modalEquipoVisitaEleccion [data-equipo="EBS004"]');
  await esperar(20);

  m.api.reiniciar();
  await esperar(20);
  check('Una ficha nueva lo vuelve a pedir', m.abierto() && m.campo().value === '');

  m.pulsar('#btnEquipoVisitaSalir');
  await esperar(20);
  check('«Ir al Inicio» sale del formulario sin elegir', !m.abierto() && m.vista() === 'view-inicio', m.vista());
  m.api.cambiarVista('nueva');
  await esperar(20);
  check('  y al volver al formulario se pide otra vez', m.abierto());

  m.w.SESION.bloquear();
  await esperar(20);
  check('Con la sesión bloqueada el diálogo no queda encima del velo', !m.abierto());
  check('Sin errores de JS en el recorrido', m.errores.length === 0, m.errores);

  console.log('\n=== 2. Fichas que se dejaron para después sin EBS ===');
  m = montar({ equipoCodigo: 'EBS004', equiposApoyoCodigos: ['EBS017', 'EBS006'] });
  await esperar(60);
  const celular = m.codigo().split('-')[2];
  const vieja = '76001-SINEQ-' + celular + '-0042-20261201';
  m.api.recordarEnCurso(borrador(vieja, ''));
  m.api.continuarFichaEnCurso('ficha:' + vieja);
  await esperar(20);
  check('Al retomarla se pide el EBS', m.abierto());
  check('  diciendo que a esa ficha le falta', /Esta ficha sin terminar no tiene EBS/.test(
    m.d.getElementById('modalEquipoVisitaMensaje').textContent));
  check('  y conserva su código mientras tanto', m.codigo() === vieja, m.codigo());
  m.pulsar('#modalEquipoVisitaEleccion [data-equipo="EBS006"]');
  await esperar(20);
  const conEquipo = '76001-EBS006-' + celular + '-0042-20261201';
  check('Al elegirlo, «SINEQ» pasa a ser el EBS en el código', m.codigo() === conEquipo, m.codigo());
  check('  la lista de fichas sin terminar la tiene con el código nuevo y sin copia vieja',
    m.enCurso().join() === conEquipo, m.enCurso());
  const actual = m.api.leerBorrador();
  check('  y el borrador de la pantalla también', actual && actual.codigoFicha === conEquipo &&
    actual.datos.codigoFicha === conEquipo, actual && actual.codigoFicha);

  m = montar({ equipoCodigo: 'EBS004', equiposApoyoCodigos: ['EBS017', 'EBS006'] });
  await esperar(60);
  const celular2 = m.codigo().split('-')[2];
  const conEbs = '76001-SINEQ-' + celular2 + '-0043-20261201';
  m.api.recordarEnCurso(borrador(conEbs, 'EBS017'));
  m.api.continuarFichaEnCurso('ficha:' + conEbs);
  await esperar(20);
  check('Una que ya tenía EBS (elegido después de retomarla) no lo vuelve a pedir', !m.abierto());
  check('  y su código deja de decir SINEQ', m.codigo() === '76001-EBS017-' + celular2 + '-0043-20261201', m.codigo());

  m = montar({ equipoCodigo: 'EBS004', equiposApoyoCodigos: ['EBS017', 'EBS006'] });
  await esperar(60);
  const celular3 = m.codigo().split('-')[2];
  const original = '76001-EBS004-' + celular3 + '-0044-20261201';
  const copia = '76001-SINEQ-' + celular3 + '-0044-20261201';
  m.api.recordarEnCurso(borrador(original, 'EBS004'));
  m.api.recordarEnCurso(borrador(copia, ''));
  m.api.continuarFichaEnCurso('ficha:' + copia);
  await esperar(20);
  m.pulsar('#modalEquipoVisitaEleccion [data-equipo="EBS004"]');
  await esperar(20);
  check('Si su número ya lo tiene otra ficha (una copia), el código no se cambia: no se mezclan',
    m.codigo() === copia && m.enCurso().length === 2 && m.enCurso().indexOf(original) !== -1, m.enCurso());
  check('Sin errores de JS en el recorrido', m.errores.length === 0, m.errores);

  console.log('\n=== 3. Otras cuentas ===');
  m = montar({ equipoCodigo: 'EBS004' });
  await esperar(60);
  m.api.cambiarVista('nueva');
  await esperar(20);
  check('Con un solo EBS no se pregunta nada', !m.abierto() && /^76001-EBS004-/.test(m.codigo()), m.codigo());

  m = montar({ rol: 'administrador' });
  await esperar(60);
  m.api.cambiarVista('nueva');
  await esperar(20);
  check('El administrador sigue escribiéndolo como siempre', !m.abierto());

  m = montar({ rol: 'lider_ebs' });
  await esperar(60);
  m.api.cambiarVista('nueva');
  await esperar(20);
  check('La coordinación sin EBS propio también lo elige antes de empezar', m.abierto());
  const escrito = m.d.getElementById('modalEquipoVisitaValor');
  const continuar = m.d.getElementById('btnEquipoVisitaElegir');
  check('  escribiéndolo, con la lista de los registrados', escrito && escrito.tagName === 'INPUT' &&
    escrito.getAttribute('list') === 'listaEquiposEbs' && !continuar.hidden && continuar.disabled);
  escrito.value = 'ebs 021';
  escrito.dispatchEvent(new m.w.Event('input', { bubbles: true }));
  check('  «Continuar» se habilita al escribirlo', !continuar.disabled);
  m.pulsar('#btnEquipoVisitaElegir');
  await esperar(20);
  check('  y queda en mayúscula y sin espacios, en el ítem 10 y en el código',
    !m.abierto() && m.campo().value === 'EBS021' && /^76001-EBS021-/.test(m.codigo()), [m.campo().value, m.codigo()]);

  const muchos = ['EBS001', 'EBS002', 'EBS003', 'EBS004', 'EBS005', 'EBS006', 'EBS007', 'EBS008'];
  m = montar({ apoyaCualquierEbs: true, equiposApoyoCodigos: muchos });
  await esperar(60);
  m.api.cambiarVista('nueva');
  await esperar(20);
  const lista = m.d.getElementById('modalEquipoVisitaValor');
  check('Quien apoya a cualquier EBS lo elige de una lista', m.abierto() && lista && lista.tagName === 'SELECT' &&
    lista.options.length === muchos.length + 1, lista && lista.options.length);
  lista.value = 'EBS007';
  lista.dispatchEvent(new m.w.Event('change', { bubbles: true }));
  m.pulsar('#btnEquipoVisitaElegir');
  await esperar(20);
  check('  y queda en el código', !m.abierto() && /^76001-EBS007-/.test(m.codigo()), m.codigo());

  m = montar({ equipoCodigo: 'EBS004', equiposApoyoCodigos: ['EBS017'] });
  await esperar(60);
  m.api.entrarEnCorreccion('local-1', { codigoFicha: '76001-EBS090-AAAA-0001-20261120', equipoSaludId: '',
    consentimiento: 'si', familias: [] }, null, {});
  await esperar(20);
  check('Al corregir una ficha guardada no se pregunta (su código ya es el suyo)', !m.abierto() &&
    m.codigo() === '76001-EBS090-AAAA-0001-20261120', m.codigo());
  check('Sin errores de JS en el recorrido', m.errores.length === 0, m.errores);

  console.log('\n---------------------------------------------');
  console.log('Pasadas: ' + pasadas + '   Fallidas: ' + fallidas);
  process.exit(fallidas ? 1 : 0);
})().catch(function (error) { console.error(error); process.exit(1); });
