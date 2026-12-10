/* =========================================================================
   Prueba de las fichas repetidas por el cambio de código (diciembre de 2026)
   -------------------------------------------------------------------------
   Quien apoya a otro EBS empieza la ficha sin equipo («SINEQ») y lo elige
   después en el ítem 10; el código cambia con él. La lista de fichas sin
   terminar conservaba la copia con el código viejo, el historial la mostraba
   como «no está en la base», y al completarla se registraba otra vez la misma
   visita.

   1. En el celular: al cambiar el código, la copia pasa al código nuevo, y al
      guardar la ficha no queda nada sin terminar.
   2. Las copias que ya estaban en los celulares se muestran como posible
      copia de la ficha guardada, no como «no está en la base».
   3. En el servidor: una ficha nueva del mismo celular, mismo responsable,
      misma fecha de visita y alguna persona en común se rechaza (409).
      La base y la sesión son dobles: no necesita base de datos.

       node pruebas/fichas_repetidas.test.js
   ========================================================================= */

'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const BASE = path.join(__dirname, '..');

let ok = 0, fail = 0;
function check(nombre, cond, detalle) {
  if (cond) { ok++; console.log('  OK   ' + nombre); }
  else { fail++; console.log('  FALLA ' + nombre + (detalle ? '  -> ' + detalle : '')); }
}

/* --- La aplicación en jsdom, como captura_local.test.js ----------------- */

const html = fs.readFileSync(path.join(BASE, 'index.html'), 'utf8');
const fuentes = ['catalogos_sispro.js', 'catalogos.js', 'anexo.js', 'direccion.js', 'geocodificacion.js', 'reglas.js',
  'formulario.js', 'cups.js', 'correccion.js', 'pruebas/_boveda_abierta.js', 'captura_local.js', 'app.js']
  .map((f) => fs.readFileSync(path.join(BASE, f), 'utf8'))
  .join('\n;\n');

function montar(almacen) {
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
  window.navigator.geolocation = { getCurrentPosition() {} };
  window.fetch = () => Promise.reject(new Error('sin red'));
  window.HTMLElement.prototype.scrollIntoView = function () {};

  const errores = [];
  window.addEventListener('error', (e) => errores.push(e.message));

  /* Las dos funciones nuevas, si existen: así la prueba también corre sobre la
     versión anterior y muestra el error que corrige. */
  window.eval(fuentes + ';\nwindow.__api = { guardarBorradorAhora, guardarYReiniciar, recolectarDatosFormulario, ' +
    'obtenerEncuestas, obtenerFichasEnCurso, recordarEnCurso, renderizarFichasEnCurso, leerBorrador, ' +
    'identidadDeCodigo: typeof identidadDeCodigo === "function" ? identidadDeCodigo : function (c) { ' +
    'const p = String(c || "").split("-"); return p.length === 5 ? [p[0], p[2], p[3], p[4]].join("-") : null; }, ' +
    'codigoYaGuardadoDe: typeof codigoYaGuardadoDe === "function" ? codigoYaGuardadoDe : function () { return null; } };');
  window.document.dispatchEvent(new window.Event('DOMContentLoaded', { bubbles: true }));

  const doc = window.document;
  return {
    window, doc, errores, api: window.__api,
    $: (s) => doc.querySelector(s),
    escribir(sel, valor) {
      const el = doc.querySelector(sel);
      el.value = valor;
      el.dispatchEvent(new window.Event('input', { bubbles: true }));
      el.dispatchEvent(new window.Event('change', { bubbles: true }));
    },
    marcar(nombre, valor) {
      const el = doc.querySelector('input[name="' + nombre + '"][value="' + valor + '"]');
      el.checked = true;
      el.dispatchEvent(new window.Event('change', { bubbles: true }));
    }
  };
}

function enCurso(almacen) {
  try { return JSON.parse(almacen.aps_en_curso_local || '[]'); } catch (e) { return null; }
}

async function pruebasDelCelular() {
  const almacen = {};
  const app = montar(almacen);
  check('La aplicación arranca sin errores de JS', app.errores.length === 0, app.errores.join(' | '));

  console.log('\n=== 1. El código cambia con el EBS y la ficha sin terminar lo sigue ===');
  const campo = app.$('#codigoFicha');
  const codigoSinEquipo = campo.value;
  check('La ficha empieza sin equipo (SINEQ)', /^76001-SINEQ-/.test(codigoSinEquipo), codigoSinEquipo);

  app.marcar('consentimiento', 'si');
  app.escribir('#fechaDiligenciamiento', '2026-11-13');
  app.escribir('#divisionTerritorial', 'Barrio Prueba Repetidas');
  app.api.guardarBorradorAhora();
  const antes = enCurso(almacen);
  check('Con el avance guardado, queda una ficha sin terminar con el código SINEQ',
    antes && antes.length === 1 && antes[0].codigoFicha === codigoSinEquipo, JSON.stringify(antes && antes.map((b) => b.codigoFicha)));

  app.escribir('#equipoSaludId', 'EBS27');
  const codigoConEquipo = campo.value;
  check('Al elegir el EBS, el código cambia', /^76001-EBS27-/.test(codigoConEquipo) &&
    app.api.identidadDeCodigo(codigoConEquipo) === app.api.identidadDeCodigo(codigoSinEquipo), codigoConEquipo);
  const despues = enCurso(almacen);
  check('La ficha sin terminar pasa al código nuevo: no queda una copia con el viejo',
    despues && despues.length === 1 && despues[0].codigoFicha === codigoConEquipo &&
    despues[0].datos && despues[0].datos.codigoFicha === codigoConEquipo,
    JSON.stringify(despues && despues.map((b) => b.codigoFicha)));
  const borrador = app.api.leerBorrador();
  check('  y el borrador de la ficha en pantalla también', borrador && borrador.codigoFicha === codigoConEquipo,
    borrador && borrador.codigoFicha);

  app.api.guardarBorradorAhora();
  check('Guardar el avance otra vez no crea una segunda ficha sin terminar', enCurso(almacen).length === 1,
    JSON.stringify(enCurso(almacen).map((b) => b.codigoFicha)));

  await app.api.guardarYReiniciar(app.api.recolectarDatosFormulario(app.$('#encuestaForm')), app.$('#encuestaForm'), 'Prueba.');
  const guardadas = app.api.obtenerEncuestas();
  check('La ficha se guarda con el código del EBS',
    guardadas.length === 1 && guardadas[0].codigoFicha === codigoConEquipo, JSON.stringify(guardadas.map((e) => e.codigoFicha)));
  check('Después de guardarla no queda ninguna ficha sin terminar (antes quedaba la copia SINEQ)',
    enCurso(almacen).length === 0, JSON.stringify(enCurso(almacen).map((b) => b.codigoFicha)));
  app.api.renderizarFichasEnCurso();
  check('El historial no muestra fichas sin terminar', app.$('#fichasEnCurso').hidden === true);

  console.log('\n=== 2. Las copias que ya estaban en el celular ===');
  const copia = codigoConEquipo.replace('-EBS27-', '-SINEQ-');
  app.api.recordarEnCurso({
    version: 1, guardadoEn: new Date().toISOString(), codigoFicha: copia, correccion: null,
    datos: { codigoFicha: copia, divisionTerritorial: 'Barrio Prueba Repetidas', familias: [] }
  });
  const partes = codigoConEquipo.split('-');
  const otra = [partes[0], 'EBS27', partes[2], '0099', partes[4]].join('-');
  app.api.recordarEnCurso({
    version: 1, guardadoEn: new Date().toISOString(), codigoFicha: otra, correccion: null,
    datos: { codigoFicha: otra, divisionTerritorial: 'Otra ficha', familias: [] }
  });
  app.api.renderizarFichasEnCurso();

  const items = Array.from(app.doc.querySelectorAll('#listaEnCurso .en-curso__ficha'));
  const itemCopia = items.find((li) => li.textContent.indexOf(copia) !== -1);
  const itemOtra = items.find((li) => li.textContent.indexOf(otra) !== -1);
  check('El historial muestra las dos fichas sin terminar', items.length === 2 && itemCopia && itemOtra, String(items.length));
  check('La copia ya no dice «No está en la base»', itemCopia && !/No está en la base/.test(itemCopia.textContent),
    itemCopia && itemCopia.textContent);
  check('  dice que ya hay en la base una ficha con ese número, y cuál',
    itemCopia && /Ya hay en la base una ficha con este mismo número/.test(itemCopia.textContent) &&
    itemCopia.textContent.indexOf(codigoConEquipo) !== -1, itemCopia && itemCopia.textContent);
  check('  con la marca «Posible copia»', itemCopia && /Posible copia/.test(itemCopia.querySelector('.badge').textContent));
  const botonesCopia = itemCopia ? Array.from(itemCopia.querySelectorAll('.en-curso__acciones button')) : [];
  check('  y «Descartar» primero y destacado; «Continuar» sigue disponible',
    botonesCopia.length === 2 && botonesCopia[0].hasAttribute('data-descartar-en-curso') &&
    botonesCopia[0].classList.contains('acciones-ficha__destacada') && botonesCopia[1].hasAttribute('data-continuar'));
  check('Una ficha sin terminar de verdad sigue diciendo «No está en la base»',
    itemOtra && /No está en la base/.test(itemOtra.textContent) && /Sin terminar/.test(itemOtra.querySelector('.badge').textContent),
    itemOtra && itemOtra.textContent);

  check('identidadDeCodigo: un código digitado a mano no tiene identidad', app.api.identidadDeCodigo('CF001') === null);
  check('codigoYaGuardadoDe: una corrección nunca es copia',
    app.api.codigoYaGuardadoDe({ codigoFicha: copia, correccion: { id: 'x' } }, guardadas) === null);
  check('codigoYaGuardadoDe: la misma ficha no es copia de sí misma',
    app.api.codigoYaGuardadoDe({ codigoFicha: codigoConEquipo, correccion: null }, guardadas) === null);
  check('Sin errores de JS en todo el recorrido', app.errores.length === 0, app.errores.join(' | '));
  app.window.close();
}

/* --- El servidor, con dobles de la base y de la sesión ------------------ */

let consultas = [];
let fichaEnBase = null;
let repetidaEnBase = null;
let parametrosDelFreno = null;

const cliente = {
  query: async function (sql, parametros) {
    consultas.push(sql);
    if (/split_part\(f\.codigo, '-', 3\)/.test(sql)) {
      parametrosDelFreno = parametros;
      return { rows: repetidaEnBase ? [repetidaEnBase] : [] };
    }
    if (/WHERE f\.codigo = \$1/.test(sql)) return { rows: fichaEnBase ? [fichaEnBase] : [] };
    if (/FROM aps\.permiso_plan/.test(sql)) return { rows: [] };
    if (/^\s*ROLLBACK/.test(sql)) return { rows: [] };
    throw new Error('consulta fuera de la prueba');
  },
  release: function () {}
};

const usuario = {
  rol: 'auxiliar_enfermeria', funcionarioId: 1143, equipoCodigo: 'EBS027', equiposApoyoCodigos: [],
  documento: '1144000000', tipoId: 'CC', nombre: 'Prueba'
};

function sustituir(relativa, exportaciones) {
  const ruta = require.resolve(path.join(BASE, relativa));
  require.cache[ruta] = { id: ruta, filename: ruta, loaded: true, exports: exportaciones };
}

async function pruebasDelServidor() {
  sustituir('api/_db.js', { obtenerPool: function () { return { connect: async function () { return cliente; } }; } });
  sustituir('api/_auth.js', { requerirSesion: async function () { return usuario; } });
  const guardar = require(path.join(BASE, 'api', 'guardar_encuesta.js'));

  async function enviar(cuerpo) {
    consultas = [];
    parametrosDelFreno = null;
    const respuesta = { estado: 200, cuerpo: null };
    const res = {
      status: function (codigo) { respuesta.estado = codigo; return this; },
      json: function (c) { respuesta.cuerpo = c; return this; },
      setHeader: function () {}
    };
    const errorOriginal = console.error;
    const logOriginal = console.log;
    console.error = function () {};
    console.log = function () {};
    try {
      await guardar({ method: 'POST', body: cuerpo }, res);
    } finally {
      console.error = errorOriginal;
      console.log = logOriginal;
    }
    return respuesta;
  }

  function ficha(codigo, extra) {
    return Object.assign({
      codigoFicha: codigo,
      fechaDiligenciamiento: '2026-11-13',
      consentimiento: 'si',
      familias: [{ integrantes: [{ tipoId: 'CC', numeroId: ' 1144000001 ' }, { tipoId: 'CE', numeroId: 'e1234' }] }]
    }, extra || {});
  }
  const usaFreno = () => consultas.some((sql) => /split_part\(f\.codigo, '-', 3\)/.test(sql));

  console.log('\n=== 3. El servidor no registra dos veces la misma visita ===');
  fichaEnBase = null;
  repetidaEnBase = { codigo: '76001-EBS027-XRNV-0004-20261122', numero: 'E1234' };
  let r = await enviar(ficha('76001-SINEQ-XRNV-0004-20261122'));
  check('Misma visita desde el mismo celular: 409', r.estado === 409, r.estado + ' ' + JSON.stringify(r.cuerpo));
  check('  con el código «visita_repetida» y la ficha que ya la tiene',
    r.cuerpo && r.cuerpo.codigo === 'visita_repetida' && r.cuerpo.fichaRegistrada === '76001-EBS027-XRNV-0004-20261122');
  const bloqueo = r.cuerpo && r.cuerpo.bloqueos && r.cuerpo.bloqueos[0];
  check('  el bloqueo señala a la persona que coincide (ítem del documento)',
    bloqueo && bloqueo.ruta === 'familias[0].integrantes[1].numeroId' && bloqueo.codigo === 'RN-015', JSON.stringify(bloqueo));
  check('  el mensaje dice qué hacer', r.cuerpo && /descarte esta ficha/.test(r.cuerpo.error) &&
    /corríjala desde el Historial/.test(r.cuerpo.error), r.cuerpo && r.cuerpo.error);
  check('  la consulta busca: responsable, fecha, documentos en mayúscula y sin espacios, y el celular',
    JSON.stringify(parametrosDelFreno) === JSON.stringify([1143, '2026-11-13', ['1144000001', 'E1234'], 'XRNV']),
    JSON.stringify(parametrosDelFreno));
  check('  y no escribe nada', !consultas.some((sql) => /^\s*(BEGIN|INSERT|UPDATE|DELETE)/.test(sql)));

  repetidaEnBase = null;
  r = await enviar(ficha('76001-EBS027-XRNV-0014-20261204'));
  check('Sin visita repetida, el freno deja seguir (no responde 409)', usaFreno() && r.estado !== 409,
    r.estado + ' ' + JSON.stringify(r.cuerpo));

  r = await enviar(ficha('F-TEST-REPETIDA'));
  check('Un código que no generó la aplicación no pasa por el freno', !usaFreno() && r.estado !== 409);

  r = await enviar(ficha('76001-EBS027-XRNV-0015-20261204', { fechaDiligenciamiento: '' }));
  check('Sin fecha de visita no hay con qué comparar: no pasa por el freno', !usaFreno());

  r = await enviar(ficha('76001-EBS027-XRNV-0016-20261204', { familias: [] }));
  check('Sin personas no pasa por el freno', !usaFreno());

  repetidaEnBase = { codigo: '76001-EBS027-XRNV-0004-20261122', numero: '1144000001' };
  fichaEnBase = {
    id: 1, equipo_salud_id: 27, responsable_id: 1143, equipo_codigo: 'EBS027', tipo_id: 'CC', numero_id: '1144000000',
    nombre_completo: 'Prueba', perfil_profesional: 'auxiliar_enfermeria', hogar_id: 1, hogar_codigo: 'T72', diligenciada_en: null
  };
  r = await enviar(ficha('76001-EBS027-XRNV-0004-20261122', { esCorreccion: true }));
  check('Una ficha que ya está en la base (corrección o reenvío) no pasa por el freno', !usaFreno(),
    r.estado + ' ' + JSON.stringify(r.cuerpo));
  fichaEnBase = null;
}

(async function () {
  await pruebasDelCelular();
  await pruebasDelServidor();
  console.log('\n---------------------------------------------');
  console.log('Pasadas: ' + ok + '   Fallidas: ' + fail);
  process.exit(fail > 0 ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
