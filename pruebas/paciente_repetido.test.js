/* =========================================================================
   Prueba: un paciente no se registra dos veces en el mismo EBS (RN-063)
   -------------------------------------------------------------------------
   La revisión de la base del 2026-12-15 encontró 40 pacientes en dos o más
   fichas del mismo EBS. El freno anterior (fichas_repetidas.test.js) sólo
   veía el mismo celular, el mismo responsable y la misma fecha.

   1. _paciente_repetido.js: qué pregunta a la base y qué devuelve.
   2. guardar_encuesta.js: la ficha nueva, la corrección y el plan.
   3. _validacion.js: el mismo número en dos familias de una ficha.
   4. traer_visita.js: el aviso del ítem 63.

   La base y la sesión son dobles: no necesita base de datos. Las consultas
   reales se probaron en sólo lectura contra la base de la VM.

       node pruebas/paciente_repetido.test.js
   ========================================================================= */

'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const RAIZ = path.join(__dirname, '..');

let ok = 0, fail = 0;
function check(nombre, cond, detalle) {
  if (cond) { ok++; console.log('  OK   ' + nombre); }
  else { fail++; console.log('  FALLA ' + nombre + (detalle ? '  -> ' + detalle : '')); }
}

const esLaConsultaNueva = (sql) => /abs\(f\.fecha_diligenciamiento - \$4::date\) <= \$5/.test(String(sql));

/* ---------------------------------------------------------
   1. El módulo
   --------------------------------------------------------- */
async function pruebasDelModulo() {
  console.log('\n=== 1. _paciente_repetido.js ===');
  const m = require(path.join(RAIZ, 'api', '_paciente_repetido.js'));
  check('La ventana es de 180 días', m.DIAS_PACIENTE_REPETIDO === 180);

  const docs = m.documentosDeLaFicha({ familias: [
    { integrantes: [{ numeroId: ' 1144000001 ' }, { numeroId: '' }] },
    { integrantes: [{ numeroId: 'e1234' }] }
  ] });
  check('documentosDeLaFicha: en mayúscula, sin espacios, con la ruta de su campo',
    JSON.stringify(docs) === JSON.stringify([
      { numero: '1144000001', ruta: 'familias[0].integrantes[0].numeroId' },
      { numero: 'E1234', ruta: 'familias[1].integrantes[0].numeroId' }
    ]), JSON.stringify(docs));

  let pedidas = [];
  let filas = [];
  const db = { query: async function (sql, p) { pedidas.push({ sql, p }); return { rows: filas }; } };

  filas = [{ codigo: '76001-EBS025-SACS-0015-20261201', fecha: '2026-11-24', equipo: 'EBS025', numero: 'E1234',
    responsable: 'Funcionaria de prueba' }];
  const r = await m.pacienteRegistradoEnElEbs(db, { equipo: 'EBS025', fecha: '2026-11-24',
    codigoFicha: '76001-EBS025-SACS-0016-20261201', personas: docs.concat([{ numero: 'E1234', ruta: 'x' }]) });
  check('Pregunta por el EBS, los números sin repetir, el código, la fecha y la ventana',
    JSON.stringify(pedidas[0].p) === JSON.stringify(['EBS025', ['1144000001', 'E1234'], '76001-EBS025-SACS-0016-20261201',
      '2026-11-24', 180]), JSON.stringify(pedidas[0].p));
  check('Devuelve la ficha que ya la tiene y señala el campo de esa persona',
    r && r.codigo === '76001-EBS025-SACS-0015-20261201' && r.ruta === 'familias[1].integrantes[0].numeroId' &&
    r.responsable === 'Funcionaria de prueba', JSON.stringify(r));
  check('La consulta excluye la misma ficha, sus personas ya guardadas y las versiones reemplazadas',
    /f\.codigo <> \$3/.test(pedidas[0].sql) && /WHERE g\.codigo = \$3/.test(pedidas[0].sql) &&
    /ficha_reemplazada_id = f\.id/.test(pedidas[0].sql));
  check('Cruza por número sin importar el tipo', !/tipo_id/.test(pedidas[0].sql));

  pedidas = [];
  const sinFecha = await m.pacienteRegistradoEnElEbs(db, { equipo: 'EBS025', fecha: '', personas: docs });
  const sinEquipo = await m.pacienteRegistradoEnElEbs(db, { equipo: '', fecha: '2026-11-24', personas: docs });
  const sinPersonas = await m.pacienteRegistradoEnElEbs(db, { equipo: 'EBS025', fecha: '2026-11-24', personas: [] });
  check('Sin fecha, sin EBS o sin personas no pregunta', sinFecha === null && sinEquipo === null && sinPersonas === null &&
    pedidas.length === 0);

  filas = [];
  check('Sin coincidencia devuelve null',
    (await m.pacienteRegistradoEnElEbs(db, { equipo: 'EBS025', fecha: '2026-11-24', personas: docs })) === null);

  const resp = m.respuestaDePacienteRepetido(r);
  check('La respuesta: código «paciente_repetido», RN-063 en el ítem del documento',
    resp.codigo === 'paciente_repetido' && resp.fichaRegistrada === r.codigo && resp.bloqueos[0].codigo === 'RN-063' &&
    resp.bloqueos[0].ruta === r.ruta);
  check('El mensaje dice dónde está y qué hacer',
    /ya está registrada en el EBS025/.test(resp.error) && /24\/11\/2026/.test(resp.error) &&
    /descarte esta ficha/.test(resp.error) && /desde el Historial/.test(resp.error), resp.error);
}

/* ---------------------------------------------------------
   2. guardar_encuesta.js
   --------------------------------------------------------- */
let consultas = [];
let parametrosNuevos = null;
let fichaEnBase = null;
let repetidoEnBase = null;

const cliente = {
  query: async function (sql, parametros) {
    consultas.push(sql);
    if (esLaConsultaNueva(sql)) {
      parametrosNuevos = parametros;
      return { rows: repetidoEnBase ? [repetidoEnBase] : [] };
    }
    if (/split_part\(f\.codigo, '-', 3\)/.test(sql)) return { rows: [] };
    if (/WHERE f\.codigo = \$1/.test(sql)) return { rows: fichaEnBase ? [fichaEnBase] : [] };
    if (/FROM aps\.equipo_salud/.test(sql)) return { rows: [{ codigo: 'EBS025' }] };
    if (/FROM aps\.permiso_plan/.test(sql)) return { rows: [] };
    if (/^\s*ROLLBACK/.test(sql)) return { rows: [] };
    throw new Error('consulta fuera de la prueba');
  },
  release: function () {}
};

const usuario = {
  rol: 'auxiliar_enfermeria', funcionarioId: 851, equipoSaludId: 25, equipoCodigo: 'EBS025', equiposApoyoCodigos: [],
  documento: '1144000000', tipoId: 'CC', nombre: 'Prueba'
};

function sustituir(relativa, exportaciones) {
  const ruta = require.resolve(path.join(RAIZ, relativa));
  require.cache[ruta] = { id: ruta, filename: ruta, loaded: true, exports: exportaciones };
}

async function pruebasDelServidor() {
  console.log('\n=== 2. El servidor no guarda otra vez a un paciente del mismo EBS ===');
  sustituir('api/_db.js', { obtenerPool: function () { return { connect: async function () { return cliente; } }; } });
  sustituir('api/_auth.js', { requerirSesion: async function () { return usuario; } });
  const guardar = require(path.join(RAIZ, 'api', 'guardar_encuesta.js'));

  async function enviar(cuerpo) {
    consultas = [];
    parametrosNuevos = null;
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
      fechaDiligenciamiento: '2026-11-24',
      consentimiento: 'si',
      familias: [{ integrantes: [{ tipoId: 'CC', numeroId: '1144000001' }, { tipoId: 'TI', numeroId: '1144000002' }] }]
    }, extra || {});
  }

  repetidoEnBase = { codigo: '76001-EBS025-SACS-0015-20261201', fecha: '2026-11-24', equipo: 'EBS025',
    numero: '1144000002', responsable: 'Funcionaria de prueba' };
  let r = await enviar(ficha('76001-EBS025-ZZZZ-0016-20261201'));
  check('Ficha nueva con un paciente ya registrado en su EBS: 409', r.estado === 409, r.estado + ' ' + JSON.stringify(r.cuerpo));
  check('  código «paciente_repetido» y la ficha que ya lo tiene',
    r.cuerpo && r.cuerpo.codigo === 'paciente_repetido' && r.cuerpo.fichaRegistrada === '76001-EBS025-SACS-0015-20261201');
  check('  señala el documento de esa persona',
    r.cuerpo && r.cuerpo.bloqueos[0].ruta === 'familias[0].integrantes[1].numeroId', JSON.stringify(r.cuerpo && r.cuerpo.bloqueos));
  check('  pregunta con el EBS de la sesión (no el que dice el cuerpo)',
    parametrosNuevos && parametrosNuevos[0] === 'EBS025', JSON.stringify(parametrosNuevos));
  check('  y no escribe nada', !consultas.some((sql) => /^\s*(BEGIN|INSERT|UPDATE|DELETE)/.test(sql)));

  r = await enviar(ficha('76001-EBS025-ZZZZ-0017-20261201', { equipoSaludId: 'EBS099' }));
  check('El EBS que diga el cuerpo no cambia la pregunta', parametrosNuevos && parametrosNuevos[0] === 'EBS025',
    JSON.stringify(parametrosNuevos));

  repetidoEnBase = null;
  r = await enviar(ficha('76001-EBS025-ZZZZ-0018-20261201'));
  check('Sin paciente repetido, el control deja seguir (no responde 409)',
    consultas.some(esLaConsultaNueva) && r.estado !== 409, r.estado + ' ' + JSON.stringify(r.cuerpo));

  fichaEnBase = {
    id: 9, equipo_salud_id: 25, responsable_id: 851, equipo_codigo: 'EBS025', tipo_id: 'CC', numero_id: '1144000000',
    nombre_completo: 'Prueba', perfil_profesional: 'auxiliar_enfermeria', hogar_id: 1, hogar_codigo: 'T72', diligenciada_en: null
  };
  repetidoEnBase = { codigo: '76001-EBS025-AAAA-0001-20261120', fecha: '2026-11-20', equipo: 'EBS025', numero: '1144000001' };
  usuario.rol = 'maestro';   /* corrige cualquier ficha sin pedir autorización */
  r = await enviar(ficha('76001-EBS025-BBBB-0002-20261124', { esCorreccion: true, equipoSaludId: 'EBS099' }));
  check('Corrección que agrega a alguien ya registrado: también 409', r.estado === 409 && r.cuerpo.codigo === 'paciente_repetido',
    r.estado + ' ' + JSON.stringify(r.cuerpo));
  check('  con el EBS de la ficha guardada y su propio código (sus personas no cuentan)',
    parametrosNuevos && parametrosNuevos[0] === 'EBS025' && parametrosNuevos[2] === '76001-EBS025-BBBB-0002-20261124',
    JSON.stringify(parametrosNuevos));

  r = await enviar(ficha('76001-EBS025-BBBB-0002-20261124', { soloPlan: true }));
  check('Evolucionar el plan no pasa por el control', !consultas.some(esLaConsultaNueva));
  usuario.rol = 'auxiliar_enfermeria';
  fichaEnBase = null;
  repetidoEnBase = null;
}

/* ---------------------------------------------------------
   3. La validación: el mismo número en dos familias
   --------------------------------------------------------- */
async function pruebasDeValidacion() {
  console.log('\n=== 3. El mismo documento en dos familias de una ficha ===');
  const v = require(path.join(RAIZ, 'api', '_validacion.js'));
  v.olvidarCatalogos();
  const vacios = { query: async function () {
    return { rows: [{ opciones: [], uzpe: [], eapb: [], territorios: [], micros: [], prestadores: [] }] };
  } };
  const repetidos = (lista) => lista.filter((e) => /Documento repetido/.test(e.mensaje));

  let errores = await v.validarIntegridad(vacios, { familias: [
    { integrantes: [{ tipoId: 'CC', numeroId: '1144000001' }] },
    { integrantes: [{ tipoId: 'CC', numeroId: '1144000002' }, { tipoId: 'CC', numeroId: '1144000001' }] }
  ] });
  let rep = repetidos(errores);
  check('En otra familia de la misma ficha: bloqueo en el segundo',
    rep.length === 1 && rep[0].ruta === 'familias[1].integrantes[1].numeroId', JSON.stringify(rep));
  check('  dice cuál integrante y de qué familia', rep[0] && /integrante 1 de la familia 1/.test(rep[0].mensaje),
    rep[0] && rep[0].mensaje);

  errores = await v.validarIntegridad(vacios, { familias: [
    { integrantes: [{ tipoId: 'CC', numeroId: '1144000001' }, { tipoId: 'TI', numeroId: ' 1144000001' }] }
  ] });
  rep = repetidos(errores);
  check('El mismo número con otro tipo (TI que pasó a CC): bloqueo', rep.length === 1, JSON.stringify(rep));

  errores = await v.validarIntegridad(vacios, { familias: [
    { integrantes: [{ tipoId: 'CC', numeroId: '1144000001' }] },
    { integrantes: [{ tipoId: 'CC', numeroId: '1144000002' }] }
  ] });
  check('Documentos distintos: sin bloqueo', repetidos(errores).length === 0);
}

/* ---------------------------------------------------------
   4. El aviso del ítem 63
   --------------------------------------------------------- */
async function pruebasDelAviso() {
  console.log('\n=== 4. El aviso al digitar el documento (ítem 63) ===');
  const dom = new JSDOM(
    '<form id="encuestaForm"><input id="equipoSaludId" value="ebs025"><input id="fechaDiligenciamiento" value="2026-11-24">' +
    '<input id="codigoFicha" value="76001-EBS025-ZZZZ-0016-20261201">' +
    '<div id="contenedorFamilias"><div data-rol="contenedorIntegrantes"><div data-bloque="integrante">' +
    '<div class="form-grid"><div data-campo="numeroId"><input name="familias[0].integrantes[0].numeroId"></div></div>' +
    '</div></div></div></form>',
    { runScripts: 'outside-only', url: 'http://localhost/' });
  const w = dom.window;
  let pedida = null;
  let respuesta = null;
  let enElTelefono = [];
  w.SESION = { puede: () => true, usuario: () => ({ equipoCodigo: 'EBS025' }) };
  w.CRUCE = { documentoDeCruce: (t) => String(t || '').trim().toUpperCase() || null };
  w.BASE_PREVIA = { consultarPersona: (doc, visita) => { pedida = { doc, visita }; return Promise.resolve(respuesta); } };
  w.obtenerEncuestas = () => enElTelefono;
  w.eval(fs.readFileSync(path.join(RAIZ, 'visita_anterior.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(RAIZ, 'traer_visita.js'), 'utf8'));
  w.document.dispatchEvent(new w.Event('DOMContentLoaded', { bubbles: true }));
  const campo = w.document.querySelector('[name$=".numeroId"]');
  const esperar = (ms) => new Promise((res) => setTimeout(res, ms));
  async function digitar(valor) {
    campo.value = valor;
    campo.dispatchEvent(new w.Event('input', { bubbles: true }));
    campo.dispatchEvent(new w.Event('change', { bubbles: true }));
    await esperar(30);
    return w.document.querySelector('[data-rol="visitaAnterior"]');
  }

  respuesta = {
    fuente: 'servidor', diasRepetido: 180,
    ultima: { origen: 'app', fecha: '2026-11-24', equipo: 'EBS025' },
    traer: { origen: 'app', codigo: '76001-EBS025-SACS-0015-20261201', fecha: '2026-11-24', equipo: 'EBS025' },
    registrada: { codigo: '76001-EBS025-SACS-0015-20261201', fecha: '2026-11-24', equipo: 'EBS025', responsable: 'Funcionaria de prueba' }
  };
  let zona = await digitar('1144000001');
  check('Pregunta con el EBS, la fecha y el código de esta ficha',
    pedida && pedida.visita && pedida.visita.equipo === 'EBS025' && pedida.visita.fecha === '2026-11-24' &&
    pedida.visita.codigoFicha === '76001-EBS025-ZZZZ-0016-20261201', JSON.stringify(pedida));
  check('Ya registrada en su EBS: aviso en rojo con la ficha',
    zona && zona.querySelector('.previa-resumen--repetida') && /Ya está registrada en el EBS025/.test(zona.textContent) &&
    zona.textContent.indexOf('76001-EBS025-SACS-0015-20261201') !== -1, zona && zona.textContent);
  const botones = zona ? Array.from(zona.querySelectorAll('button')).map((b) => b.textContent) : [];
  check('  sin ofrecer traerla: sólo «Entendido»', JSON.stringify(botones) === JSON.stringify(['Entendido']), JSON.stringify(botones));

  respuesta = Object.assign({}, respuesta, { registrada: null });
  zona = await digitar('1144000003');
  check('Registrada en otro EBS o fuera de la ventana: el aviso de siempre, con «Traer sus datos»',
    zona && !zona.querySelector('.previa-resumen--repetida') && /Ya fue caracterizada/.test(zona.textContent) &&
    Array.from(zona.querySelectorAll('button')).some((b) => b.textContent === 'Traer sus datos'), zona && zona.textContent);

  /* Sin señal: la ficha del teléfono del mismo EBS y cercana en fecha. */
  respuesta = { fuente: 'copia' };
  enElTelefono = [{ codigoFicha: '76001-EBS025-ZZZZ-0010-20261120', equipoSaludId: 'EBS025', fechaDiligenciamiento: '2026-11-20',
    consentimiento: 'si', sincronizada: false,
    familias: [{ integrantes: [{ tipoId: 'CC', numeroId: '1144000004' }] }] }];
  zona = await digitar('1144000004');
  check('Sin señal, una ficha del teléfono del mismo EBS: el mismo aviso en rojo',
    zona && zona.querySelector('.previa-resumen--repetida') && /guardada en este teléfono/.test(zona.textContent),
    zona && zona.textContent);

  enElTelefono[0].fechaDiligenciamiento = '2026-01-10';
  enElTelefono[0].familias[0].integrantes[0].numeroId = '1144000005';
  zona = await digitar('1144000005');
  check('  fuera de la ventana (más de 180 días): sin aviso en rojo',
    !zona || !zona.querySelector('.previa-resumen--repetida'), zona && zona.textContent);
  dom.window.close();
}

(async function () {
  await pruebasDelModulo();
  await pruebasDelServidor();
  await pruebasDeValidacion();
  await pruebasDelAviso();
  console.log('\n---------------------------------------------');
  console.log('Pasadas: ' + ok + '   Fallidas: ' + fail);
  process.exit(fail > 0 ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
