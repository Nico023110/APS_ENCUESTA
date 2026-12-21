/* =========================================================================
   El 2.º seguimiento del plan de cuidado va después del 1.º (RN-226.2)
   -------------------------------------------------------------------------
       node pruebas/seguimiento_fechas.test.js

   EL CASO (2026-12-03)

   Una tableta del EBS074 no podía subir la ficha 76001-EBS074-7KMG-0003-
   20261203. Al sincronizar salía, tal cual, el error de PostgreSQL:

     new row for relation "plan_seguimiento" violates check constraint
     "seg2_posterior"

   La base exige que, si un seguimiento tiene las dos fechas, la del 2.º sea
   posterior a la del 1.º (bd/13_plan_opcional.sql). El motor de reglas sólo
   lo advertía —desde RN-222 nada del plan bloquea—, y el aviso ni siquiera
   caía junto a un campo, así que la ficha se cerró y quedó en el equipo; el
   servidor, que corre el mismo motor, tampoco la detuvo, y la base la
   rechazó entera. Lo más probable: las dos fechas, la del día de la visita.

   QUÉ SE COMPRUEBA

     1. El motor —el mismo archivo en el teléfono y en el servidor— bloquea
        un 2.º seguimiento igual o anterior al 1.º, junto al campo y con un
        aviso que dice el plan, la fila, los ítems y las fechas; y deja pasar
        lo que la base sí acepta.
     2. Si la restricción llegara igual a la base, el servidor responde con
        un aviso en palabras, no con el error crudo.
     3. La tableta, de punta a punta: la ficha que ya estaba guardada en el
        equipo recibe al sincronizar un aviso que dice qué cambiar y dónde,
        sigue en el equipo sin perder nada, se corrige desde el Historial y
        sube completa.

   No necesita base de datos.
   ========================================================================= */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const BASE = path.join(__dirname, '..');
const { obtenerMotor } = require('../api/_validacion');
const { esDelPlan } = require('../api/_plan_bloqueo');
const { bloqueoDeRestriccion } = require('../api/guardar_encuesta');
const { fichaCompleta } = require('./_ficha_ficticia');

let ok = 0, fail = 0;
function check(nombre, cond, detalle) {
  if (cond) { ok++; console.log('  OK   ' + nombre); }
  else { fail++; console.log('  FALLA ' + nombre + (detalle ? '  -> ' + detalle : '')); }
}

/* El motor tal como lo carga el servidor (api/_validacion.js): catálogos,
   anexo, dirección y reglas.js, el mismo archivo que corre el navegador. */
const motor = obtenerMotor();
const CODIGO = '76001-EBS074-7KMG-0003-20261203';

/* El reloj del caso. La ficha ficticia es del 20/11/2026 y RN-016 no admite
   fichas de más de 30 días: con el reloj de verdad, la prueba empezó a fallar
   el 21/12/2026 sin que nada hubiera cambiado. Aquí «hoy» es el 3/12/2026,
   el día de la tableta, en el motor del servidor (su propio contexto de vm) y
   en la aplicación de jsdom (su propia ventana). El reloj sigue andando —sólo
   se corre de fecha—, para no congelar lo que mide tiempos con Date.now(). */
const HOY_DEL_CASO = '2026-12-03T10:00:00';
const RELOJ_DEL_CASO = '(function () {' +
  'var Real = Date;' +
  'var desfase = new Real(' + JSON.stringify(HOY_DEL_CASO) + ').getTime() - Real.now();' +
  'class Reloj extends Real {' +
  '  constructor() { if (arguments.length === 0) super(Real.now() + desfase); else super(...arguments); }' +
  '  static now() { return Real.now() + desfase; }' +
  '}' +
  'Date = Reloj;' +
  '})();';
vm.runInContext(RELOJ_DEL_CASO, motor);

/* La ficha ficticia completa (visita del 20/11/2026), con el 1.er y el 2.º
   seguimiento de la vivienda el mismo día de la visita: el caso de la tableta. */
function fichaDelCaso() {
  const f = fichaCompleta(CODIGO);
  Object.assign(f.planVivienda.seguimientos[0], {
    seg1Fecha: f.fechaDiligenciamiento, seg1Estado: 'C', seg1MotivoNc: null,
    seg2Fecha: f.fechaDiligenciamiento, seg2Estado: 'C', seg2MotivoNc: null
  });
  return f;
}

const delSegundo = (lista) => lista.filter((b) => /\.seg2Fecha$/.test(b.ruta || ''));
const copia = (x) => JSON.parse(JSON.stringify(x));

console.log('\n=== 1. El motor: teléfono y servidor ===');

check('La ficha ficticia, sin tocar, no tiene bloqueos (punto de partida limpio)',
  motor.validarReglas(fichaCompleta(CODIGO)).length === 0 && motor.validarCierre(fichaCompleta(CODIGO)).puedeCerrar === true);

let f = fichaDelCaso();
let bloqueos = motor.validarReglas(f);
let b = delSegundo(bloqueos)[0];
check('Las dos fechas iguales (el caso de la tableta): bloquea', Boolean(b) && b.severidad === 'bloqueo',
  JSON.stringify(bloqueos.map((x) => x.ruta)));
check('  sobre el campo exacto: planVivienda.seguimientos[0].seg2Fecha',
  b && b.ruta === 'planVivienda.seguimientos[0].seg2Fecha' && b.codigo === 'RN-226', b && b.ruta);
check('  dice el plan y la fila: «6.1 Cuidado de la vivienda, seguimiento 1»',
  b && b.mensaje.indexOf('6.1 Cuidado de la vivienda, seguimiento 1:') === 0, b && b.mensaje);
check('  dice los ítems (119 y 118) y la fecha (20/11/2026)',
  b && /ítem 119/.test(b.mensaje) && /ítem 118/.test(b.mensaje) && /es la misma del 1\.º .*20\/11\/2026/.test(b.mensaje),
  b && b.mensaje);
check('  y cómo salir: cambiar una o dejar en blanco el 2.º',
  b && /Cambie una de las dos/.test(b.mensaje) && /deje en blanco su fecha y su estado/.test(b.mensaje));
check('  es el único bloqueo de la ficha', bloqueos.length === 1, JSON.stringify(bloqueos.map((x) => x.ruta)));
check('  y la ficha no se puede cerrar', motor.validarCierre(f).puedeCerrar === false);
check('  sin repetirlo además como advertencia del 2.º seguimiento (RN-119)',
  !motor.evaluarAdvertencias(f).some((a) => /seguimientos\[0\]\.seg2/.test(a.ruta || '')),
  JSON.stringify(motor.evaluarAdvertencias(f).filter((a) => /seg2/.test(a.ruta || '')).map((a) => a.mensaje)));

f = fichaDelCaso();
f.planVivienda.seguimientos[0].seg2Fecha = '2026-11-19';
f.planVivienda.seguimientos[0].seg1Fecha = '2026-11-21';
b = delSegundo(motor.validarReglas(f))[0];
check('El 2.º anterior al 1.º: bloquea y lo dice con las dos fechas',
  b && /es 19\/11\/2026, anterior a la del 1\.º \(ítem 118\), 21\/11\/2026/.test(b.mensaje), b && b.mensaje);

f = fichaDelCaso();
f.planVivienda.seguimientos[0].seg2Fecha = '2026-12-20';
check('El 2.º posterior al 1.º: pasa', delSegundo(motor.validarReglas(f)).length === 0 &&
  motor.validarCierre(f).puedeCerrar === true);

f = fichaDelCaso();
f.planVivienda.seguimientos[0].seg1Fecha = null;
f.planVivienda.seguimientos[0].seg1Estado = null;
check('El 2.º sin 1.º (la base lo acepta): no bloquea', delSegundo(motor.validarReglas(f)).length === 0 &&
  motor.validarCierre(f).puedeCerrar === true);

f = fichaDelCaso();
f.planVivienda.seguimientos[0].seg2Fecha = null;
f.planVivienda.seguimientos[0].seg2Estado = null;
check('El 2.º en blanco (lo que se sugiere si aún no se hizo): pasa', motor.validarReglas(f).length === 0 &&
  motor.validarCierre(f).puedeCerrar === true);

f = fichaCompleta(CODIGO);
f.familias[0].planFamilia.seguimientos[0].seg1Fecha = '2026-11-25';
f.familias[0].planFamilia.seguimientos[0].seg2Fecha = '2026-11-25';
b = delSegundo(motor.validarReglas(f))[0];
check('Plan de la familia: ruta, «6.2», ítems 129 y 128 y la familia como referencia',
  b && b.ruta === 'familias[0].planFamilia.seguimientos[0].seg2Fecha' &&
  b.mensaje.indexOf('6.2 Cuidado de la familia, seguimiento 1:') === 0 && /ítem 129/.test(b.mensaje) &&
  /ítem 128/.test(b.mensaje) && b.referencia === 'Familia 1', JSON.stringify(b));

f = fichaCompleta(CODIGO);
const persona = f.familias[0].integrantes[0].planPersona;
persona.seguimientos.push(Object.assign({}, persona.seguimientos[0], {
  accionConcertada: 'Segunda acción', seg1Fecha: '2026-11-30', seg1Estado: 'C', seg1MotivoNc: null,
  seg2Fecha: '2026-11-28', seg2Estado: 'C'
}));
b = delSegundo(motor.validarReglas(f))[0];
check('Plan de la persona, 2.ª fila: «6.3 … seguimiento 2», ítems 140 y 139 y quién es',
  b && b.ruta === 'familias[0].integrantes[0].planPersona.seguimientos[1].seg2Fecha' &&
  b.mensaje.indexOf('6.3 Cuidado de la persona, seguimiento 2:') === 0 && /ítem 140/.test(b.mensaje) &&
  /ítem 139/.test(b.mensaje) && b.referencia === 'Familia 1 · Ana Ejemplo', JSON.stringify(b));

check('«Evolucionar plan» también lo detiene: es una ruta del plan (esDelPlan)',
  ['planVivienda.seguimientos[0].seg2Fecha', 'familias[0].planFamilia.seguimientos[0].seg2Fecha',
    'familias[0].integrantes[0].planPersona.seguimientos[1].seg2Fecha'].every(esDelPlan));

/* El navegador carga reglas.js con <script>; que el aviso viaje igual. */
const html = fs.readFileSync(path.join(BASE, 'index.html'), 'utf8');
check('El formulario tiene el campo que el aviso señala, en los tres planes',
  html.indexOf('name="planVivienda.seguimientos[0].seg2Fecha"') !== -1 &&
  html.indexOf('name="planesFamilia[0].seguimientos[0].seg2Fecha"') !== -1 &&
  html.indexOf('name="planesPersona[0].seguimientos[0].seg2Fecha"') !== -1);

console.log('\n=== 2. Si la restricción llegara a la base ===');

const errorDeLaBase = Object.assign(new Error(
  'new row for relation "plan_seguimiento" violates check constraint "seg2_posterior"'),
{ code: '23514', constraint: 'seg2_posterior', table: 'plan_seguimiento' });
const respaldo = bloqueoDeRestriccion(errorDeLaBase);
check('seg2_posterior se vuelve un bloqueo, no una falla del servidor',
  respaldo && respaldo.severidad === 'bloqueo' && respaldo.codigo === 'RN-226', JSON.stringify(respaldo));
check('  en palabras: dónde (sección 6, ítems) y qué hacer, sin el error en inglés',
  respaldo && /sección 6/.test(respaldo.mensaje) && /ítem 119, 129 o 140/.test(respaldo.mensaje) &&
  /deje en blanco/.test(respaldo.mensaje) && !/violates|constraint|relation/.test(respaldo.mensaje));
check('Otra restricción sigue como falla del servidor (500)',
  bloqueoDeRestriccion({ code: '23514', constraint: 'otra_cosa' }) === null &&
  bloqueoDeRestriccion({ code: '23505', constraint: 'seg2_posterior' }) === null &&
  bloqueoDeRestriccion({ code: '23514', constraint: 'toString' }) === null);

/* ---------------------------------------------------------
   3. La tableta, de punta a punta
   --------------------------------------------------------- */

const fuentes = ['roles.js', 'catalogos_sispro.js', 'catalogos.js', 'anexo.js', 'direccion.js', 'geocodificacion.js',
  'reglas.js', 'formulario.js', 'cups.js', 'correccion.js', 'pruebas/_boveda_abierta.js', 'captura_local.js', 'app.js']
  .map((archivo) => fs.readFileSync(path.join(BASE, archivo), 'utf8'))
  .join('\n;\n');

/* La aplicación completa en jsdom con la ficha en el equipo, sin subir. El
   servidor simulado valida con el motor del servidor, como el de verdad
   antes de escribir: con bloqueos responde 400 y sin ellos 200. */
function montar(locales) {
  const almacen = { aps_encuestas: JSON.stringify(locales) };
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/', pretendToBeVisual: true });
  const { window } = dom;
  Object.defineProperty(window, 'localStorage', {
    value: {
      getItem: (k) => (k in almacen ? almacen[k] : null),
      setItem: (k, v) => { almacen[k] = String(v); },
      removeItem: (k) => { delete almacen[k]; }
    },
    configurable: true
  });
  Object.defineProperty(window.navigator, 'onLine', { get: () => true, configurable: true });
  window.navigator.geolocation = { getCurrentPosition() {} };
  window.HTMLElement.prototype.scrollIntoView = function () {};
  window.SESION = { usuario: () => ({ rol: 'enfermeria', equipoCodigo: 'EBS074', funcionarioId: 100 }) };

  const enviados = [];
  const subidas = new Set();
  const responder = (estado, cuerpo) => ({ ok: estado >= 200 && estado < 300, status: estado, json: () => Promise.resolve(cuerpo) });
  window.fetch = (url, opciones) => {
    const ruta = String(url);
    if (ruta.indexOf('/api/listar_fichas') === 0) {
      return Promise.resolve(responder(200, JSON.parse(almacen.aps_encuestas)
        .filter((e) => subidas.has(e.codigoFicha))
        .map((e) => ({ codigoFicha: e.codigoFicha, fechaRegistro: e.fechaRegistro, territorio: e.territorio,
          microterritorio: e.microterritorio }))));
    }
    if (ruta === '/api/guardar_encuesta') {
      const cuerpo = JSON.parse(opciones.body);
      enviados.push(cuerpo);
      const rechazos = motor.validarReglas(comoLaPreparaElServidor(cuerpo));
      if (rechazos.length > 0) {
        return Promise.resolve(responder(400, { error: 'La ficha no cumple las reglas de negocio', total: rechazos.length,
          bloqueos: rechazos, advertencias: [] }));
      }
      subidas.add(cuerpo.codigoFicha);
      return Promise.resolve(responder(200, { mensaje: 'Ficha guardada', codigo: cuerpo.codigoFicha, codigos: null }));
    }
    return Promise.reject(new Error('sin red'));
  };

  const avisos = [];
  const errores = [];
  window.addEventListener('error', (e) => errores.push(e.message));
  window.eval(RELOJ_DEL_CASO);
  window.eval(fuentes +';\nwindow.__api = { sincronizarEncuestas, abrirCorreccionDeEncuesta, recolectarDatosFormulario };');
  window.document.dispatchEvent(new window.Event('DOMContentLoaded', { bubbles: true }));
  window.Swal = { fire: (o) => { avisos.push(o); return Promise.resolve({ isConfirmed: true }); } };
  return { window, doc: window.document, api: window.__api, almacen, enviados, avisos, errores };
}

/* Lo que hace el servidor antes de validar (api/_validacion.js,
   prepararFicha): recompone la dirección desde sus partes. El teléfono no
   manda `direccionNormalizada`; sin esto, la ficha corregida parecería sin
   dirección. */
function comoLaPreparaElServidor(cuerpo) {
  const ficha = copia(cuerpo);
  if (ficha.direccionComponentes) {
    const normalizada = motor.normalizarDireccion(ficha.direccionComponentes);
    ficha.direccionNormalizada = normalizada;
    ficha.direccion = normalizada.canonica || ficha.direccion || null;
  }
  return ficha;
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms || 0));
const textoDeAviso = (a) => String((a && (a.text || a.html || a.title)) || '');

(async function () {
  console.log('\n=== 3. La tableta: la ficha que ya estaba en el equipo ===');

  /* La misma ficha con una sola familia y una persona: cargar en jsdom los
     tres hogares y las ocho personas de la completa tarda minutos. */
  const enElEquipo = Object.assign(fichaDelCaso(), {
    id: 'tableta-1', sincronizada: false, fechasModificacion: [], capturadaPor: null,
    hogaresEnVivienda: 1, personasEnVivienda: 1, habitacionesVivienda: 1, elementosParaDormir: 1,
    /* La dirección por partes, como la guarda el formulario: sin ellas,
       al abrirla para corregir el formulario la da por incompleta (RN-021). */
    direccionLegible: 'Calle 5 # 10 - 20',
    direccionComponentes: {
      modo: 'urbana', viaTipo: 'CL', viaNumero: '5', viaLetra: '', viaBis: false, viaLetraBis: '', viaCuadrante: '',
      genNumero: '10', genLetra: '', genCuadrante: '', placa: '20', complementos: [],
      ruralViaTipo: '', ruralViaNombre: '', ruralKm: '', ruralPredioTipo: '', ruralPredioNombre: '', ruralSector: ''
    }
  });
  const familiaUnica = enElEquipo.familias[0];
  familiaUnica.integrantes = [familiaUnica.integrantes[0]];
  Object.assign(familiaUnica, { numeroIntegrantes: 1, tipoFamilia: 'unipersonal', cuidadorPrincipal: 'no' });
  delete familiaUnica.zaritPuntaje;
  delete familiaUnica.zarit;
  enElEquipo.familias = [familiaUnica];
  check('La ficha de la tableta, salvo las dos fechas, no tiene nada que corregir',
    motor.validarReglas(copia(enElEquipo)).map((x) => x.ruta).join() === 'planVivienda.seguimientos[0].seg2Fecha',
    motor.validarReglas(copia(enElEquipo)).map((x) => x.ruta).join());
  const app = montar([enElEquipo]);
  await esperar(30);
  app.avisos.length = 0;
  check('La aplicación arranca sin errores de JS', app.errores.length === 0, app.errores.join(' | '));
  const antes = app.almacen.aps_encuestas;

  await app.api.sincronizarEncuestas();
  await esperar(30);
  const aviso = app.avisos.map(textoDeAviso).join(' | ');
  check('Al sincronizar, el servidor la rechaza (400) antes de tocar la base', app.enviados.length === 1);
  check('  el aviso nombra la ficha', aviso.indexOf(CODIGO + ':') !== -1, aviso);
  check('  y dice qué y dónde: plan 6.1, seguimiento 1, ítems 119 y 118',
    /6\.1 Cuidado de la vivienda, seguimiento 1: la fecha del 2\.º seguimiento \(ítem 119\)/.test(aviso), aviso);
  check('  y que se corrige desde el Historial', /Corríjala desde el Historial/.test(aviso), aviso);
  check('  sin el error crudo de la base', !/violates|check constraint|seg2_posterior|no pudo guardarla/.test(aviso), aviso);
  check('La ficha sigue en el equipo, sin subir y sin un solo cambio', app.almacen.aps_encuestas === antes);

  console.log('\n=== 4. Corregirla desde el Historial y subirla ===');
  await app.api.abrirCorreccionDeEncuesta('tableta-1');
  await esperar(50);
  const $ = (s) => app.doc.querySelector(s);
  const campo = $('[name="planVivienda.seguimientos[0].seg2Fecha"]');
  check('«Corregir» la abre con las dos fechas como quedaron',
    campo && campo.value === enElEquipo.fechaDiligenciamiento &&
    $('[name="planVivienda.seguimientos[0].seg1Fecha"]').value === enElEquipo.fechaDiligenciamiento);
  check('  y el campo se puede cambiar: la ficha no ha subido', campo && !campo.closest('[inert]'));

  app.avisos.length = 0;
  $('#encuestaForm').dispatchEvent(new app.window.Event('submit', { bubbles: true, cancelable: true }));
  await esperar(30);
  const celda = campo.closest('td');
  const junto = celda && celda.querySelector('.field-error-msg');
  check('Guardar sin cambiarla: el aviso sale junto al 2.º seguimiento',
    Boolean(junto) && /la fecha del 2\.º seguimiento \(ítem 119\) es la misma del 1\.º/.test(junto.textContent),
    junto ? junto.textContent : '(sin aviso en la celda)');
  check('  y no se envía nada', app.enviados.length === 1, String(app.enviados.length));

  /* Lo que se le pide en el aviso: el 2.º seguimiento aún no se ha hecho,
     así que su fecha y su estado quedan en blanco. */
  campo.value = '';
  campo.dispatchEvent(new app.window.Event('change', { bubbles: true }));
  const estado2 = $('[name="planVivienda.seguimientos[0].seg2Estado"]');
  estado2.value = '';
  estado2.dispatchEvent(new app.window.Event('change', { bubbles: true }));

  $('#encuestaForm').dispatchEvent(new app.window.Event('submit', { bubbles: true, cancelable: true }));
  await esperar(30);
  const confirmar = $('#btnConfirmarEliminar');
  if ($('#modalConfirmar') && $('#modalConfirmar').hidden === false && confirmar) confirmar.click();
  await esperar(200);

  const enviada = app.enviados[app.enviados.length - 1] || {};
  const rechazosFinales = motor.validarReglas(comoLaPreparaElServidor(enviada));
  check('Ya corregida, sube: el servidor la acepta (200)', app.enviados.length === 2 && rechazosFinales.length === 0,
    app.enviados.length + ' envíos; ' + rechazosFinales.map((x) => x.ruta + ': ' + x.mensaje).join(' | '));
  const segEnviado = enviada.planVivienda && enviada.planVivienda.seguimientos[0] || {};
  check('  con el 2.º seguimiento en blanco y el 1.º intacto',
    !segEnviado.seg2Fecha && !segEnviado.seg2Estado && segEnviado.seg1Fecha === enElEquipo.fechaDiligenciamiento &&
    segEnviado.seg1Estado === 'C' && segEnviado.accionConcertada === enElEquipo.planVivienda.seguimientos[0].accionConcertada,
    JSON.stringify(segEnviado));
  const integrantes = (x) => (x.familias || []).reduce((n, fam) => n + (fam.integrantes || []).length, 0);
  check('  sin perder nada de la visita: mismo código, familias, integrantes y planes',
    enviada.codigoFicha === CODIGO && (enviada.familias || []).length === enElEquipo.familias.length &&
    integrantes(enviada) === integrantes(enElEquipo) &&
    enviada.familias[0].integrantes[0].planPersona.acciones.length === enElEquipo.familias[0].integrantes[0].planPersona.acciones.length &&
    enviada.planVivienda.acciones[0].procedimientoRealizado === enElEquipo.planVivienda.acciones[0].procedimientoRealizado,
    'familias ' + (enviada.familias || []).length + ', integrantes ' + integrantes(enviada));
  const local = JSON.parse(app.almacen.aps_encuestas).find((e) => e.codigoFicha === CODIGO) || {};
  check('  y en el equipo queda como subida', local.sincronizada === true, JSON.stringify({ sincronizada: local.sincronizada }));
  check('Sin errores de JS en todo el recorrido', app.errores.length === 0, app.errores.join(' | '));

  console.log('\n' + ok + ' OK, ' + fail + ' FALLA');
  process.exit(fail > 0 ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
