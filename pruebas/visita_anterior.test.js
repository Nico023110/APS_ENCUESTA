/* =========================================================================
   Pruebas: traer la visita anterior al formulario (RN-233)
   -------------------------------------------------------------------------
   Sin base ni servidor:
     1. visita_anterior.js: qué se trae y qué queda en blanco (lista blanca),
        dónde está la persona y cuál visita es la más reciente;
     2. api/_base_previa.js (visitaAnterior), con un cliente falso: el aviso,
        cuál visita se puede traer según el alcance, el tope y la auditoría;
     3. api/ficha_completa.js (acción «traer»), con la base y la sesión
        simuladas: quién la recibe, qué sale y que sin auditoría no sale;
     4. traer_visita.js en jsdom: el aviso bajo el ítem 63, «Seguir en
        blanco», «Traer sus datos», «Traer toda la visita», otro EBS, la base
        anterior, sin internet, en corrección, documento repetido, sesión
        vencida y que lo que llega se pinta como texto.
       node pruebas/visita_anterior.test.js
   ========================================================================= */

'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const RAIZ = path.join(__dirname, '..');
const V = require(path.join(RAIZ, 'visita_anterior.js'));
const api = require(path.join(RAIZ, 'api', '_base_previa.js'));
const { CAMPOS_FICHA } = require(path.join(RAIZ, 'campos_ficha.js'));
const { fichaCompleta } = require('./_ficha_ficticia.js');

let pasadas = 0;
let fallidas = 0;
function verificar(nombre, condicion, detalle) {
  if (condicion) { pasadas++; console.log('  OK   ' + nombre); }
  else { fallidas++; console.log('  FALLA ' + nombre + (detalle ? '  -> ' + detalle : '')); }
}

const copia = (o) => JSON.parse(JSON.stringify(o));
const esperar = (ms) => new Promise((res) => setTimeout(res, ms));

/* Todas las claves de un objeto, a cualquier profundidad. */
function clavesDe(objeto, salida) {
  const claves = salida || new Set();
  if (Array.isArray(objeto)) objeto.forEach(function (v) { clavesDe(v, claves); });
  else if (objeto && typeof objeto === 'object') {
    Object.keys(objeto).forEach(function (k) { claves.add(k); clavesDe(objeto[k], claves); });
  }
  return claves;
}

const ANA = '9990000101';
const CARLOS = '9990000102';
const JORGE = '9990000106';

/* Lo que nunca puede salir de la visita anterior. */
const NUNCA = [
  'consentimiento', 'situacionInminente', 'observacionesSituacion', 'equipoSaludId', 'prestadorPrimario',
  'responsableTipoId', 'responsableNumeroId', 'perfilProfesional', 'codigoFicha', 'fechaDiligenciamiento',
  'fechaRegistro', 'nuv', 'idHogar', 'idFamilia', 'personasEnVivienda', 'personasPorHabitacion', 'visitaIncompleta',
  'motivoVisitaIncompleta', 'planVivienda', 'planFamilia', 'planPersona', 'codigoCf', 'situacionesRiesgo',
  'peso', 'talla', 'circunferenciaCintura', 'imc', 'clasificacionAntropometrica', 'signosDesnutricion',
  'tensionSistolica', 'tensionDiastolica', 'clasificacionTension', 'sujetoEspecialProteccion', 'modalidadViolencia',
  'riesgosSaludMentalJoven', 'sintomatologiaDepresiva', 'ideacionSuicida', 'consumoSpa', 'consumoTabaco',
  'cigarrillosDiarios', 'aniosFumando', 'puntajeAssist', 'puntajeAudit', 'puntajeCrafft', 'genero',
  'autoidentificacionGenero', 'orientacionSexual', 'gestacionActual', 'atencionesPendientesMaterno',
  'lactanciaExclusiva', 'urgenciasAccidente', 'enfermedadesUltimoMes', 'accionAfeccion', 'visitaNumero'
];

/* ------------------------------------------------------------------ */
console.log('\n=== 1. visita_anterior.js ===');

const ficha = fichaCompleta();
const fichaIntacta = copia(ficha);

const persona = V.extraer(ficha, ANA, 'persona');
verificar('encuentra a la persona por su documento', persona && persona.posicion.familia === 0 && persona.posicion.integrante === 0,
  JSON.stringify(persona && persona.posicion));
verificar('  aunque se escriba con puntos y espacios', JSON.stringify(V.encontrarPersona(ficha, ' 9.990.000.106 ')) === '{"familia":1,"integrante":1}');
verificar('trae su identificación y lo socioeconómico',
  persona.integrante.primerNombre === 'Ana' && persona.integrante.fechaNacimiento === '1996-05-10' &&
  persona.integrante.sexo === 'mujer' && persona.integrante.nacionalidad === 'CO' && persona.integrante.telefono1 === '3155550101' &&
  persona.integrante.regimenAfiliacion === 'subsidiado', JSON.stringify(persona.integrante));
verificar('trae la vivienda: ubicación, coordenadas y condiciones',
  persona.vivienda.territorio === 'T48' && persona.vivienda.microterritorio === 'MT01' && persona.vivienda.latitud === 3.451647 &&
  persona.vivienda.estrato === ficha.estrato && persona.vivienda.tipoVivienda === ficha.tipoVivienda &&
  Array.isArray(persona.vivienda.riesgosAccidente), JSON.stringify(Object.keys(persona.vivienda)));
verificar('«Sólo esta persona» no lleva las familias ni a los demás',
  !('familias' in persona) && JSON.stringify(persona).indexOf('Carlos') === -1 && JSON.stringify(persona).indexOf(CARLOS) === -1);

const visita = V.extraer(ficha, ANA, 'visita');
verificar('«Toda la visita» lleva las familias y sus integrantes',
  visita.familias.length === 3 && visita.familias.map(function (f) { return f.integrantes.length; }).join() === '4,2,2' &&
  visita.familias[2].hogarNumero === 2 && visita.familias[0].numeroIntegrantes === 4);
let fugas = NUNCA.filter(function (k) { return clavesDe(visita).has(k); });
verificar('nada de lo que queda en blanco sale, ni de la visita entera', fugas.length === 0, fugas.join(', '));
const maternas = CAMPOS_FICHA.integrante.filter(function (c) { return String(c.seccion).indexOf('5.4 ') === 0; })
  .map(function (c) { return c.campo; });
verificar('la salud materna y perinatal (5.4) queda entera en blanco',
  maternas.length > 10 && maternas.every(function (c) { return !clavesDe(visita).has(c); }));
verificar('la sección 6 (plan de cuidado) no viaja', JSON.stringify(visita).indexOf('acciones') === -1);

const rara = copia(ficha);
rara.claveInventada = 'x';
rara.familias[0].integrantes[0].campoInventado = 'y';
rara.familias[0].otraCosa = 'z';
const deRara = clavesDe(V.extraer(rara, ANA, 'visita'));
verificar('lista blanca: lo que el formulario no pregunta no viaja',
  !deRara.has('claveInventada') && !deRara.has('campoInventado') && !deRara.has('otraCosa'));
verificar('lo vacío no viaja (teléfono 2 nulo)', !('telefono2' in persona.integrante) && persona.integrante.segundoNombre === 'Lucía');
verificar('documento que no está en la ficha: null', V.extraer(ficha, '1234567', 'persona') === null);
verificar('qué traer, desconocido: null', V.extraer(ficha, ANA, 'todo') === null);
verificar('documento corto no identifica a nadie', V.encontrarPersona(ficha, '9990') === null);
verificar('extraer no cambia la ficha original', JSON.stringify(ficha) === JSON.stringify(fichaIntacta));
verificar('lo que se trae y lo que no, en palabras para el aviso', /mediciones/.test(V.QUEDA_EN_BLANCO) && /violencias/.test(V.QUEDA_EN_BLANCO));

const vieja = Object.assign(copia(ficha), { codigoFicha: 'VIEJA', fechaDiligenciamiento: '2026-09-01', fechaRegistro: '2026-09-01T15:00:00.000Z' });
const nueva = Object.assign(copia(ficha), { codigoFicha: 'NUEVA', fechaDiligenciamiento: '2026-11-20', fechaRegistro: '2026-11-20T14:00:00.000Z' });
const tarde = Object.assign(copia(ficha), { codigoFicha: 'TARDE', fechaDiligenciamiento: '2026-11-20', fechaRegistro: '2026-11-20T18:00:00.000Z' });
verificar('la más reciente: por fecha de la visita y, a igual fecha, por la hora',
  V.masRecienteCon([vieja, tarde, nueva], ANA).codigoFicha === 'TARDE' && V.masRecienteCon([vieja], ANA).codigoFicha === 'VIEJA');
verificar('  sin la persona en ninguna: null', V.masRecienteCon([vieja, nueva], '1111111') === null);

/* ------------------------------------------------------------------ */
(async function () {
  console.log('\n=== 2. api/_base_previa.js: visitaAnterior ===');

  function clienteFalso(o) {
    const consultas = [];
    return {
      consultas: consultas,
      query: async function (sql, params) {
        consultas.push({ sql: sql, params: params });
        if (/WITH recientes/.test(sql)) return { rows: [{ n: 0, anotada: o.tope ? 0 : 1 }] };
        if (/primer_nombre IS NOT NULL/.test(sql) && /LIMIT 1/.test(sql)) {
          if (o.sinMigracion24) { const e = new Error('no existe la columna'); e.code = '42703'; throw e; }
          return { rows: o.previaConDatos ? [o.previaConDatos] : [] };
        }
        if (/FROM hist\.persona p\s+JOIN hist\.vivienda v/.test(sql)) return { rows: o.previas || [] };
        if (/e\.codigo AS ebs\s+FROM aps\.persona p/.test(sql) && /LIMIT 1/.test(sql)) {
          o.consultasTraer = (o.consultasTraer || 0) + 1;
          o.sqlTraer = sql;
          o.parametrosTraer = params;
          return { rows: o.traer ? [o.traer] : [] };
        }
        if (/FROM aps\.persona p/.test(sql)) return { rows: o.app ? [{ hogar_id: 9, ficha_id: 90 }] : [] };
        if (/WHERE f\.id = ANY/.test(sql)) return { rows: o.app ? [o.app] : [] };
        return { rows: [] };
      }
    };
  }
  const filaApp = function (fecha, ebs) {
    return { id: 9, codigo: 'T48MT01H0001', nuv: 3, territorio_codigo: 'T48', microterritorio_codigo: 'MT01',
      division_territorial: 'Siloé', direccion_normalizada: 'KR 14 # 14 - 14', latitud: '3.45', longitud: '-76.53',
      fecha: fecha, estado: 'sincronizada', ebs: ebs, responsable: 'Responsable App', familias: '1', personas: '2' };
  };
  const filaPrevia = function (fecha) {
    return { id: 1, numero_anterior: '5893', territorio: 'T48', microterritorio: 'MT04', division_territorial: 'San Pascual',
      direccion: 'Cra 14 # 14-14', latitud: '3.443338', longitud: '-76.526951', fecha: fecha, ebs_codigo: 'EBS033',
      ebs_nombre: 'Comuna 3', responsable: 'Responsable Uno', familias: 1, personas: 3, periodo: '2025', tipos: ['CC'] };
  };

  const enfermera = { rol: 'enfermeria', funcionarioId: 7, equipoSaludId: 12, equiposApoyo: [] };

  let o = { app: filaApp('2026-11-20', 'EBS12'), traer: { codigo: 'C1', fecha: '2026-11-20', ebs: 'EBS12' } };
  let db = clienteFalso(o);
  let r = await api.visitaAnterior(db, enfermera, { documento: ' 9.990.000.101 ' });
  verificar('su EBS: avisa y ofrece traer la más reciente',
    r.total === 1 && r.ultima.equipo === 'EBS12' && r.traer && r.traer.codigo === 'C1' && r.traer.esLaUltima === true && r.motivo === null,
    JSON.stringify(r));
  verificar('  busca la más reciente en todos los EBS (decisión del 2026-12-03)',
    o.parametrosTraer.length === 1 && o.parametrosTraer[0] === '9990000101' && !/equipo_salud_id = ANY/.test(o.sqlTraer),
    JSON.stringify(o.parametrosTraer));
  verificar('  queda en la auditoría como búsqueda desde la ficha, con el documento limpio',
    db.consultas[0].params[3] === 'ficha_documento' && db.consultas[0].params[4] === '9990000101');
  verificar('  el documento va como parámetro, no pegado al SQL', db.consultas.every(function (c) { return c.sql.indexOf('9990000101') < 0; }));
  verificar('  el aviso no lleva coordenadas ni el código de la vivienda',
    !('latitud' in r.ultima) && !('longitud' in r.ultima) && !('referencia' in r.ultima), JSON.stringify(r.ultima));

  o = { app: filaApp('2026-11-25', 'EBS31'), traer: { codigo: 'C31', fecha: '2026-11-25', ebs: 'EBS31' } };
  r = await api.visitaAnterior(clienteFalso(o), enfermera, { documento: ANA });
  verificar('otro EBS: también ofrece traer', r.traer && r.traer.codigo === 'C31' && r.traer.equipo === 'EBS31' &&
    r.traer.esLaUltima === true && r.motivo === null && r.ultima.equipo === 'EBS31', JSON.stringify(r));

  o = { previas: [filaPrevia('2026-06-30')], app: filaApp('2026-03-01', 'EBS12'), traer: { codigo: 'C0', fecha: '2026-03-01', ebs: 'EBS12' } };
  r = await api.visitaAnterior(clienteFalso(o), enfermera, { documento: ANA });
  verificar('la base anterior, más reciente pero sin datos cargados: se ofrece la ficha y se dice que no es la última',
    r.traer.origen === 'app' && r.traer.codigo === 'C0' && r.traer.esLaUltima === false && r.ultima.origen === 'previa', JSON.stringify(r));
  o.previaConDatos = { id: '77', fecha: '2026-06-30', ebs: 'EBS033' };
  r = await api.visitaAnterior(clienteFalso(o), enfermera, { documento: ANA });
  verificar('la base anterior, más reciente y con datos: se ofrece la vivienda anterior',
    r.traer.origen === 'previa' && r.traer.vivienda === '77' && r.traer.equipo === 'EBS033' && r.traer.esLaUltima === true, JSON.stringify(r.traer));
  o = { previas: [filaPrevia('2026-03-01')], previaConDatos: { id: '77', fecha: '2026-03-01', ebs: 'EBS033' },
    app: filaApp('2026-03-01', 'EBS12'), traer: { codigo: 'C0', fecha: '2026-03-01', ebs: 'EBS12' } };
  r = await api.visitaAnterior(clienteFalso(o), enfermera, { documento: ANA });
  verificar('a igual fecha, la ficha de la app (es la vigente)', r.traer.origen === 'app' && r.traer.codigo === 'C0');

  r = await api.visitaAnterior(clienteFalso({ previas: [filaPrevia('2025-10-22')] }), enfermera, { documento: ANA });
  verificar('sólo en la base anterior, sin datos cargados: sólo avisa', r.traer === null && r.motivo === 'base_previa' && r.ultima.origen === 'previa');
  r = await api.visitaAnterior(clienteFalso({ previas: [filaPrevia('2025-10-22')], sinMigracion24: true }), enfermera, { documento: ANA });
  verificar('  y una base sin la migración 24 tampoco falla: sólo avisa', r.traer === null && r.motivo === 'base_previa');
  r = await api.visitaAnterior(clienteFalso({ previas: [filaPrevia('2025-10-22')], previaConDatos: { id: '5', fecha: '2025-10-22', ebs: 'EBS033' } }),
    enfermera, { documento: ANA });
  verificar('sólo en la base anterior, con datos: se ofrece traerla', r.traer.origen === 'previa' && r.traer.vivienda === '5' && r.motivo === null);
  r = await api.visitaAnterior(clienteFalso({ previas: [filaPrevia('2025-10-22')], previaConDatos: { id: '5', fecha: '2025-10-22', ebs: 'EBS033' } }),
    { rol: 'administrador', funcionarioId: 2, equipoSaludId: null, equiposApoyo: [] }, { documento: ANA });
  verificar('  pero no a quien no diligencia fichas', r.traer === null);

  r = await api.visitaAnterior(clienteFalso({}), enfermera, { documento: ANA });
  verificar('no caracterizada: nada que avisar', r.total === 0 && r.ultima === null && r.traer === null && r.motivo === null);

  o = { app: filaApp('2026-11-20', 'EBS31'), traer: { codigo: 'C9', fecha: '2026-11-20', ebs: 'EBS31' } };
  r = await api.visitaAnterior(clienteFalso(o), { rol: 'auxiliar_enfermeria', funcionarioId: 11, equipoSaludId: 12, equiposApoyo: [] }, { documento: ANA });
  verificar('el técnico también, de cualquier EBS', r.traer && r.traer.codigo === 'C9');
  o = { app: filaApp('2026-11-20', 'EBS12'), traer: { codigo: 'C1', fecha: '2026-11-20', ebs: 'EBS12' } };
  r = await api.visitaAnterior(clienteFalso(o), { rol: 'administrador', funcionarioId: 2, equipoSaludId: null, equiposApoyo: [] }, { documento: ANA });
  verificar('el administrador no diligencia fichas: sólo el aviso', r.traer === null && !o.consultasTraer && r.motivo === 'sin_permiso');

  let error = null;
  try { await api.visitaAnterior(clienteFalso({ tope: true }), enfermera, { documento: ANA }); } catch (e) { error = e; }
  verificar('respeta el tope de búsquedas', error && error.codigo === 'tope');
  error = null;
  try { await api.visitaAnterior(clienteFalso({}), enfermera, { documento: '12' }); } catch (e) { error = e; }
  verificar('un documento corto no se busca', error && error.codigo === 'documento');

  /* ---------------------------------------------------------------- */
  console.log('\n=== 3. api/ficha_completa.js: acción «traer» ===');

  function cargarEndpoint(opciones) {
    const rutas = ['_db.js', '_auth.js', '_ficha_completa.js', 'ficha_completa.js'].map(function (f) { return path.join(RAIZ, 'api', f); });
    const guardados = rutas.map(function (ruta) { return require.cache[ruta]; });
    const poner = function (ruta, exportado) { require.cache[ruta] = { id: ruta, filename: ruta, loaded: true, exports: exportado, children: [], paths: [] }; };
    const registro = { accesos: [], lecturas: 0 };
    const pool = { query: async function (sql, parametros) {
      if (/FROM aps\.ficha f\s+WHERE f\.codigo/.test(sql)) return { rows: opciones.fila ? [opciones.fila] : [] };
      if (/INSERT INTO aud\.acceso_sensible/.test(sql)) {
        if (opciones.auditoriaFalla) throw new Error('auditoría caída');
        registro.sql = sql;
        if (opciones.tope) return { rows: [{ anotada: '0' }] };
        registro.accesos.push(parametros);
        return { rows: [{ anotada: '1' }] };
      }
      if (/FROM hist\.vivienda WHERE id = \$1/.test(sql)) return { rows: opciones.previa ? [opciones.previa.vivienda] : [] };
      if (/FROM hist\.persona\s+WHERE vivienda_id = \$1/.test(sql)) return { rows: opciones.previa ? opciones.previa.personas : [] };
      throw new Error('consulta inesperada: ' + sql);
    } };
    poner(rutas[0], { obtenerPool: function () { return pool; }, aLaVez: function (p, tareas) { return Promise.all(tareas.map(function (t) { return t(); })); } });
    poner(rutas[1], { requerirSesion: async function () { return opciones.usuario; } });
    poner(rutas[2], {
      leerFichaCompleta: async function () { registro.lecturas++; return copia(ficha); },
      leerFichasCompletas: async function () { return []; },
      nombresDeAcciones: async function () { return {}; }
    });
    delete require.cache[rutas[3]];
    const manejador = require(rutas[3]);
    rutas.forEach(function (ruta, i) { if (guardados[i]) require.cache[ruta] = guardados[i]; else delete require.cache[ruta]; });
    return { manejador: manejador, registro: registro };
  }

  async function llamar(opciones, cuerpo) {
    const e = cargarEndpoint(opciones);
    const salida = { estado: null, cuerpo: null, cabeceras: {}, registro: e.registro };
    const res = {
      setHeader: function (k, v) { salida.cabeceras[k] = v; },
      status: function (n) { salida.estado = n; return res; },
      json: function (c) { salida.cuerpo = c; return res; }
    };
    const callar = console.error;
    console.error = function () {};
    try {
      await e.manejador({ method: 'POST', body: Object.assign({ accion: 'traer' }, cuerpo), query: {} }, res);
    } finally {
      console.error = callar;
    }
    return salida;
  }

  const filaEbs12 = { id: 90, equipo_salud_id: '12', responsable_id: '3', autorizados: [] };
  const filaEbs31 = { id: 91, equipo_salud_id: '31', responsable_id: '4', autorizados: [] };
  const pedido = { codigo: ficha.codigoFicha, documento: ANA, alcance: 'persona' };
  const grupo = function (s) { return s.registro.accesos[0] ? s.registro.accesos[0][5] : null; };

  let s = await llamar({ usuario: enfermera, fila: filaEbs12 }, pedido);
  verificar('su EBS: entrega a la persona', s.estado === 200 && s.cuerpo.datos.integrante.primerNombre === 'Ana' &&
    s.cuerpo.visita.codigo === ficha.codigoFicha && s.cuerpo.visita.fecha === '2026-11-20', JSON.stringify(s.cuerpo && s.cuerpo.visita));
  verificar('  sin lo que queda en blanco', NUNCA.every(function (k) { return !clavesDe(s.cuerpo.datos).has(k); }),
    NUNCA.filter(function (k) { return clavesDe(s.cuerpo.datos).has(k); }).join(', '));
  verificar('  y queda en la auditoría como «prellenado», con el tope en la misma consulta', s.registro.accesos.length === 1 &&
    s.registro.accesos[0][0] === 90 && s.registro.accesos[0][1] === 7 && grupo(s) === 'prellenado' &&
    s.registro.accesos[0][3] === 40 && JSON.stringify(s.registro.accesos[0][4]) === '["prellenado","prellenado_otro_ebs","prellenado_base_anterior"]',
    JSON.stringify(s.registro.accesos));
  verificar('  sin guardarse en ninguna caché', s.cabeceras['Cache-Control'] === 'no-store');

  s = await llamar({ usuario: enfermera, fila: filaEbs12 }, Object.assign({}, pedido, { alcance: 'visita' }));
  verificar('toda la visita: las tres familias', s.estado === 200 && s.cuerpo.datos.familias.length === 3);

  s = await llamar({ usuario: enfermera, fila: filaEbs31 }, pedido);
  verificar('otro EBS: también la entrega (excepción a RN-224.3)', s.estado === 200 && s.cuerpo.datos.integrante.primerNombre === 'Ana');
  verificar('  sin lo que queda en blanco', NUNCA.every(function (k) { return !clavesDe(s.cuerpo.datos).has(k); }));
  verificar('  y la auditoría la anota aparte, como «prellenado_otro_ebs»', grupo(s) === 'prellenado_otro_ebs', grupo(s));
  s = await llamar({ usuario: enfermera, fila: filaEbs31 }, Object.assign({}, pedido, { alcance: 'visita' }));
  verificar('  también toda la visita', s.estado === 200 && s.cuerpo.datos.familias.length === 3 && grupo(s) === 'prellenado_otro_ebs');

  s = await llamar({ usuario: { rol: 'auxiliar_enfermeria', funcionarioId: 11, equipoSaludId: 12, equiposApoyo: [] }, fila: filaEbs12 }, pedido);
  verificar('el técnico la recibe de su EBS', s.estado === 200 && grupo(s) === 'prellenado');
  s = await llamar({ usuario: { rol: 'auxiliar_enfermeria', funcionarioId: 11, equipoSaludId: 12, equiposApoyo: [] }, fila: filaEbs31 }, pedido);
  verificar('  y de otro EBS, anotada aparte', s.estado === 200 && grupo(s) === 'prellenado_otro_ebs');
  s = await llamar({ usuario: { rol: 'psicologia', funcionarioId: 9, equipoSaludId: null, equiposApoyo: [31] }, fila: filaEbs31 }, pedido);
  verificar('de un EBS que apoya no cuenta como otro', s.estado === 200 && grupo(s) === 'prellenado');
  s = await llamar({ usuario: { rol: 'lider_ebs', funcionarioId: 8, equipoSaludId: null, equiposApoyo: [] }, fila: filaEbs31 }, pedido);
  verificar('la coordinación lee todas: no cuenta como otro', s.estado === 200 && grupo(s) === 'prellenado');
  s = await llamar({ usuario: { rol: 'administrador', funcionarioId: 2, equipoSaludId: null, equiposApoyo: [] }, fila: filaEbs12 }, pedido);
  verificar('el administrador no diligencia fichas: 403, sin leerla', s.estado === 403 && s.registro.lecturas === 0);

  s = await llamar({ usuario: enfermera, fila: filaEbs31 }, Object.assign({}, pedido, { documento: '1234567' }));
  verificar('la persona no está en esa ficha: 404 y nada en la auditoría', s.estado === 404 && s.registro.accesos.length === 0);
  s = await llamar({ usuario: enfermera, fila: null }, pedido);
  verificar('ficha que no existe: 404', s.estado === 404);
  s = await llamar({ usuario: enfermera, fila: filaEbs12, auditoriaFalla: true }, pedido);
  verificar('si la auditoría falla, no se entrega', s.estado === 500 && !(s.cuerpo && s.cuerpo.datos));
  s = await llamar({ usuario: enfermera, fila: filaEbs31, tope: true }, pedido);
  verificar('con muchas entregas seguidas: 429 y nada sale (el tope cuenta los dos grupos)', s.estado === 429 &&
    !(s.cuerpo && s.cuerpo.datos) && /WITH recientes/.test(s.registro.sql) && /grupo_dato = ANY/.test(s.registro.sql));
  s = await llamar({ usuario: enfermera, fila: filaEbs12 }, Object.assign({}, pedido, { alcance: 'todo' }));
  const sinCodigo = await llamar({ usuario: enfermera, fila: filaEbs12 }, Object.assign({}, pedido, { codigo: '' }));
  const corto = await llamar({ usuario: enfermera, fila: filaEbs12 }, Object.assign({}, pedido, { documento: '12' }));
  verificar('pedido incompleto: 400', s.estado === 400 && sinCodigo.estado === 400 && corto.estado === 400);

  /* ---------------------------------------------------------------- */
  console.log('\n=== 3b. Desde la base 2025 – 1.er sem. 2026 (decisión del 2026-12-03) ===');

  const R2025 = require(path.join(RAIZ, 'bd', 'respuestas_2025.js'));
  verificar('respuestas 2025 → ficha: sexo, rol, nivel, régimen, estrato por su texto',
    R2025.sexo('2- Mujer') === 'mujer' && R2025.sexo('3- Indeterminado') === 'intersexual' &&
    R2025.rolFamiliar('1- Jefe(a) de familia') === 'responsable_economico' && R2025.nivelEducativo('13- Ninguno') === 'ninguno' &&
    R2025.nivelEducativo('2- Básica Secundaria') === 'basica_secundaria' && R2025.regimenAfiliacion('5- Subsidiado') === 'subsidiado' &&
    R2025.regimenAfiliacion('1- Contibutivo') === 'contributivo' && R2025.estrato('3- Medio-bajo') === 'medio_bajo');
  verificar('  el agua por su texto, no por su número (11 Aguas lluvias es la 12 de la ficha)',
    JSON.stringify(R2025.fuenteAgua('11- Aguas lluvias;')) === '["aguas_lluvias"]' &&
    JSON.stringify(R2025.fuenteAgua('1- Acueducto administrado por empresa prestadora (ESP);2- Agua embotellada o en bolsa;')) ===
      '["acueducto_esp","agua_embotellada"]');
  verificar('  lo ambiguo queda vacío: fibrocemento, afro, río o manantial, «Otro»',
    R2025.materialTecho('3- Fibrocemento') === null &&
    R2025.pertenenciaEtnica('5- Negro(a) Mulato(a) Afrocolombiano(a) o Afro descendiente') === null &&
    R2025.fuenteAgua('10- Río, quebrada, manantial o nacimiento;') === null && R2025.disposicionExcretas('8- Otro;') === null &&
    R2025.tipoVivienda('12- Otro/¿Cuál') === null);
  verificar('  códigos: EAPB, ocupación CIUO y documento (CN es NV en la ficha)',
    R2025.eapb('ESS118-EMSSANAR E.S.S.') === 'ESS118' && R2025.eapb('RETIRADO') === null && R2025.ocupacion('110- Oficiales') === '0110' &&
    R2025.ocupacion('9629- Otras ocupaciones') === '9629' && R2025.tipoDeDocumento('CN- Certificado de Nacido Vivo') === 'NV' &&
    R2025.telefono('3001234567') === '3001234567' && R2025.telefono('0') === null);

  const viviendaAnterior = {
    vivienda: { id: '77', numero_anterior: '5893', territorio: 'T48', microterritorio: 'MT04', division_territorial: 'San Pascual',
      latitud: '3.443338', longitud: '-76.526951', punto_referencia: null, fecha: '2026-06-30', ebs_codigo: 'EBS033',
      telefono: '3001234567', estrato: 'bajo', hogares: 1, habitaciones: 2, tipo_vivienda: 'casa', material_techo: 'zinc',
      fuente_agua: ['acueducto_esp'], disposicion_excretas: ['alcantarillado'], aguas_residuales: ['alcantarillado'],
      residuos_solidos: ['servicio_aseo'] },
    personas: [
      { tipo_id: 'CC', numero_id: '9990000301', orden: 1, familia: '5893', tipo_familia: 'nuclear_monoparental', integrantes_familia: 3,
        primer_nombre: 'Lina', segundo_nombre: null, primer_apellido: 'Muestra', segundo_apellido: null, fecha_nacimiento: '1985-04-02',
        sexo: 'mujer', rol_familiar: 'responsable_economico', ocupacion: '9998', nivel_educativo: 'basica_secundaria',
        regimen_afiliacion: 'subsidiado', eapb: 'ESS118', pertenencia_etnica: 'ninguna', discapacidad: ['sin_discapacidad'] },
      { tipo_id: 'CN', numero_id: '9990000302', orden: 2, familia: '5893', tipo_familia: 'nuclear_monoparental', integrantes_familia: 3,
        primer_nombre: 'Tomás', segundo_nombre: null, primer_apellido: 'Muestra', segundo_apellido: null, fecha_nacimiento: '2025-01-10',
        sexo: 'hombre', rol_familiar: 'hijo', ocupacion: '9998', nivel_educativo: null, regimen_afiliacion: 'subsidiado',
        eapb: 'ESS118', pertenencia_etnica: 'ninguna', discapacidad: ['sin_discapacidad'] }
    ]
  };
  const dbAnterior = { query: async function (sql) {
    if (/FROM hist\.vivienda WHERE id = \$1/.test(sql)) return { rows: [viviendaAnterior.vivienda] };
    if (/FROM hist\.persona\s+WHERE vivienda_id = \$1/.test(sql)) return { rows: viviendaAnterior.personas };
    throw new Error('consulta inesperada: ' + sql);
  } };
  const comoFicha = await api.viviendaPreviaComoFicha(dbAnterior, '77');
  verificar('la vivienda anterior toma la forma de una ficha: una familia con sus dos personas',
    comoFicha && comoFicha.numeroAnterior === '5893' && comoFicha.encuesta.familias.length === 1 &&
    comoFicha.encuesta.familias[0].integrantes.length === 2 && comoFicha.encuesta.familias[0].numeroIntegrantes === 3 &&
    comoFicha.encuesta.familias[0].integrantes[1].tipoId === 'NV' && comoFicha.encuesta.estrato === 'bajo' &&
    comoFicha.encuesta.latitud === 3.443338, JSON.stringify(comoFicha && comoFicha.encuesta.familias));

  const LINA = '9990000301';
  const pedidoPrevia = { origen: 'previa', vivienda: '77', documento: LINA, alcance: 'persona' };
  s = await llamar({ usuario: enfermera, previa: viviendaAnterior }, pedidoPrevia);
  verificar('desde la base anterior: entrega a la persona y la vivienda', s.estado === 200 &&
    s.cuerpo.datos.integrante.primerNombre === 'Lina' && s.cuerpo.datos.integrante.fechaNacimiento === '1985-04-02' &&
    s.cuerpo.datos.vivienda.estrato === 'bajo' && JSON.stringify(s.cuerpo.datos.vivienda.fuenteAgua) === '["acueducto_esp"]' &&
    s.cuerpo.visita.origen === 'previa' && s.cuerpo.visita.codigo === null && s.cuerpo.visita.equipo === 'EBS033',
    JSON.stringify(s.cuerpo && s.cuerpo.visita));
  verificar('  anotada como «prellenado_base_anterior», con la vivienda en aud.evento', s.registro.accesos.length === 1 &&
    s.registro.accesos[0][0] === null && s.registro.accesos[0][5] === 'prellenado_base_anterior' && s.registro.accesos[0][6] === '77' &&
    s.registro.accesos[0][7] === 'traer_persona' && /vivienda 5893/.test(s.registro.accesos[0][8]) && /INSERT INTO aud\.evento/.test(s.registro.sql),
    JSON.stringify(s.registro.accesos));
  s = await llamar({ usuario: enfermera, previa: viviendaAnterior }, Object.assign({}, pedidoPrevia, { alcance: 'visita' }));
  verificar('  toda la visita: la familia con sus dos personas', s.estado === 200 && s.cuerpo.datos.familias[0].integrantes.length === 2 &&
    s.registro.accesos[0][7] === 'traer_visita');
  s = await llamar({ usuario: enfermera, previa: viviendaAnterior }, Object.assign({}, pedidoPrevia, { documento: '1234567' }));
  verificar('  si la persona no está en esa vivienda: 404 y nada en la auditoría', s.estado === 404 && s.registro.accesos.length === 0);
  s = await llamar({ usuario: enfermera, previa: viviendaAnterior }, Object.assign({}, pedidoPrevia, { vivienda: '1; DROP TABLE x' }));
  const sinVivienda = await llamar({ usuario: enfermera, previa: viviendaAnterior }, Object.assign({}, pedidoPrevia, { vivienda: '' }));
  verificar('  sin una vivienda válida: 400', s.estado === 400 && sinVivienda.estado === 400);
  s = await llamar({ usuario: { rol: 'administrador', funcionarioId: 2, equipoSaludId: null, equiposApoyo: [] }, previa: viviendaAnterior }, pedidoPrevia);
  verificar('  el administrador no diligencia fichas: 403', s.estado === 403);

  /* ---------------------------------------------------------------- */
  console.log('\n=== 4. traer_visita.js en el formulario ===');

  const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
  const fuentes = ['roles.js', 'catalogos_sispro.js', 'catalogos.js', 'anexo.js', 'direccion.js', 'geocodificacion.js',
    'reglas.js', 'formulario.js', 'cups.js', 'correccion.js', 'pruebas/_boveda_abierta.js', 'captura_local.js', 'app.js',
    'cruce.js', 'base_previa.js', 'campos_ficha.js', 'visita_anterior.js', 'traer_visita.js']
    .map(function (f) { return fs.readFileSync(path.join(RAIZ, f), 'utf8'); })
    .join('\n;\n');

  /* Una visita anterior pequeña (jsdom tarda en cargar fichas grandes): la
     familia de Rosa y Jorge, con dirección por partes. */
  const pequena = copia(ficha);
  pequena.familias = [Object.assign(copia(ficha.familias[1]), { hogarNumero: 1 })];
  pequena.hogaresEnVivienda = 1;
  pequena.personasEnVivienda = 2;
  pequena.direccionComponentes = { modo: 'urbana', viaTipo: 'KR', viaNumero: '14', genNumero: '14', placa: '14' };
  delete pequena.planVivienda;

  function abrirApp(opciones) {
    const almacen = { aps_encuestas: JSON.stringify(opciones.locales || []) };
    const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/', pretendToBeVisual: true });
    const w = dom.window;
    Object.defineProperty(w, 'localStorage', {
      value: { getItem: (k) => (k in almacen ? almacen[k] : null), setItem: (k, v) => { almacen[k] = String(v); }, removeItem: (k) => { delete almacen[k]; } },
      configurable: true
    });
    if (opciones.sinRed) Object.defineProperty(w.navigator, 'onLine', { value: false, configurable: true });
    w.navigator.geolocation = { getCurrentPosition() {} };
    w.HTMLElement.prototype.scrollIntoView = function () {};
    const permisos = opciones.permisos || ['ficha.crear', 'base_previa.consultar'];
    w.SESION = {
      usuario: () => ({ rol: 'enfermeria', equipoCodigo: 'EBS12', funcionarioId: 100, id: 5, permisos: permisos }),
      puede: (p) => permisos.indexOf(p) !== -1
    };
    const pedidos = [];
    w.fetch = (url, init) => {
      const ruta = String(url);
      let cuerpo = null;
      try { cuerpo = init && init.body ? JSON.parse(init.body) : null; } catch (e) { cuerpo = null; }
      pedidos.push({ ruta: ruta, cuerpo: cuerpo, init: init || {} });
      const responder = (estado, c) => Promise.resolve({ ok: estado < 300, status: estado, json: () => Promise.resolve(c) });
      if (opciones.sinRed) return Promise.reject(new Error('sin red'));
      if (ruta === '/api/base_previa' && cuerpo && cuerpo.accion === 'visita_anterior') return responder(200, opciones.consulta(cuerpo.documento));
      if (ruta === '/api/base_previa') return responder(200, { disponible: false, motivo: 'sin_viviendas' });
      if (ruta === '/api/ficha_completa' && cuerpo && cuerpo.accion === 'traer') return opciones.traer(cuerpo, responder);
      if (ruta.indexOf('/api/listar_fichas') === 0 || ruta.indexOf('/api/catalogo_') === 0) return responder(200, []);
      return Promise.reject(new Error('sin red'));
    };
    const errores = [];
    w.addEventListener('error', (e) => errores.push(e.message));
    w.console.warn = function () {};
    w.eval(fuentes + ';\nwindow.__api = { recolectarDatosFormulario, entrarEnCorreccion, salirDeCorreccion, ' +
      'enCorreccion: function () { return encuestaEnCorreccion; }, enCurso: function () { return obtenerFichasEnCurso(); } };');
    w.document.dispatchEvent(new w.Event('DOMContentLoaded', { bubbles: true }));
    w.Swal = { fire: () => Promise.resolve({}) };
    const $ = (s) => w.document.querySelector(s);
    const $$ = (s) => Array.from(w.document.querySelectorAll(s));
    const cambiar = (el, valor) => { el.value = valor; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
    const marcar = (selector) => { const el = $(selector); el.checked = true; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
    marcar('input[name="consentimiento"][value="si"]');
    const bloques = () => $$('#contenedorFamilias [data-rol="contenedorIntegrantes"] > [data-bloque="integrante"]');
    const aviso = (bloque) => bloque.querySelector('[data-rol="visitaAnterior"]');
    const botonDe = (bloque, texto) => Array.from(bloque.querySelectorAll('[data-rol="visitaAnterior"] button'))
      .find((b) => b.textContent.trim() === texto);
    const pedidosA = (accion) => pedidos.filter((p) => p.cuerpo && p.cuerpo.accion === accion);
    const datos = () => w.__api.recolectarDatosFormulario($('#encuestaForm'));
    return { w, $, $$, cambiar, marcar, bloques, aviso, botonDe, pedidos, pedidosA, errores, almacen, datos };
  }

  /* Espera hasta que se cumpla la condición (jsdom carga fichas despacio). */
  async function hasta(condicion, tope) {
    const limite = Date.now() + (tope || 5000);
    while (Date.now() < limite) {
      if (condicion()) return true;
      await esperar(25);
    }
    return condicion();
  }

  const consultaSuEbs = function (documento) {
    if (documento === ANA || documento === CARLOS) {
      return { documento: documento, total: 1,
        ultima: { origen: 'app', fecha: '2026-11-20', equipo: 'EBS12', responsable: '<img src=x onerror="window.__xss=1">Ana Resp',
          territorio: 'T48', microterritorio: 'MT01', lugar: 'Siloé', direccion: 'KR 14 # 14 - 14' },
        traer: { codigo: ficha.codigoFicha, fecha: '2026-11-20', equipo: 'EBS12', esLaUltima: true }, motivo: null };
    }
    return { documento: documento, total: 0, ultima: null, traer: null, motivo: null };
  };
  const traerDeLaBase = function (base) {
    return function (cuerpo, responder) {
      const datos = V.extraer(base, cuerpo.documento, cuerpo.alcance);
      return datos
        ? responder(200, { visita: { codigo: base.codigoFicha, fecha: base.fechaDiligenciamiento, equipo: base.equipoSaludId }, datos: datos })
        : responder(404, { error: 'Esa persona no está en la ficha.' });
    };
  };

  /* --- 4.1 Su EBS: aviso, seguir en blanco, repetido y traer sus datos --- */
  let a = abrirApp({ consulta: consultaSuEbs, traer: traerDeLaBase(ficha) });
  verificar('la aplicación arranca sin errores', a.errores.length === 0, a.errores.join(' | '));
  const codigoInicial = a.$('#codigoFicha').value;
  const b0 = a.bloques()[0];
  const doc0 = b0.querySelector('[name$=".numeroId"]');

  a.cambiar(doc0, '1144000999');
  await esperar(40);
  verificar('persona no caracterizada: ningún aviso', !a.aviso(b0) && a.pedidosA('visita_anterior').length === 1);
  verificar('  la consulta va por POST, en segundo plano y con el documento limpio',
    a.pedidosA('visita_anterior')[0].init.method === 'POST' && a.pedidosA('visita_anterior')[0].init.segundoPlano === true &&
    a.pedidosA('visita_anterior')[0].cuerpo.documento === '1144000999');

  a.cambiar(b0.querySelector('[name$=".primerNombre"]'), 'ANITA');
  a.cambiar(a.$('#fechaDiligenciamiento'), '2026-12-01');
  a.cambiar(doc0, '9.990.000.101');
  await esperar(40);
  const zona = a.aviso(b0);
  verificar('ya caracterizada: el aviso sale bajo el ítem 63', Boolean(zona) &&
    /Ya fue caracterizada/.test(zona.textContent) && /20 nov 2026/.test(zona.textContent) && /EBS12/.test(zona.textContent),
    zona && zona.textContent);
  verificar('  con «Traer sus datos», «Traer toda la visita» y «Seguir en blanco»',
    Boolean(a.botonDe(b0, 'Traer sus datos')) && Boolean(a.botonDe(b0, 'Traer toda la visita')) && Boolean(a.botonDe(b0, 'Seguir en blanco')));
  verificar('  dice qué queda en blanco', /mediciones/.test(zona.textContent));
  verificar('  de su propio EBS no dice «otro EBS»', !/otro EBS/.test(zona.textContent));
  verificar('  lo que llega se pinta como texto', !zona.querySelector('img') && a.w.__xss === undefined && /<img/.test(zona.textContent));
  verificar('  sin traer nada todavía', a.pedidosA('traer').length === 0 && b0.querySelector('[name$=".fechaNacimiento"]').value === '');

  a.botonDe(b0, 'Seguir en blanco').click();
  await esperar(10);
  verificar('«Seguir en blanco» quita el aviso y el formulario sigue en blanco',
    !a.aviso(b0) && b0.querySelector('[name$=".fechaNacimiento"]').value === '' && a.pedidosA('traer').length === 0);
  a.cambiar(doc0, '9990000101');
  await esperar(30);
  verificar('  y no vuelve a preguntar por el mismo documento', a.pedidosA('visita_anterior').length === 2 && !a.aviso(b0));

  a.cambiar(a.$('[name="familias[0].numeroIntegrantes"]'), '2');
  await esperar(20);
  const b1 = a.bloques()[1];
  a.cambiar(b1.querySelector('[name$=".numeroId"]'), ANA);
  await esperar(30);
  verificar('el mismo documento en otro integrante de la ficha: sin aviso ni consulta',
    !a.aviso(b1) && a.pedidosA('visita_anterior').length === 2);

  a.cambiar(doc0, CARLOS);
  await esperar(40);
  verificar('otro documento en el mismo bloque: vuelve a preguntar', Boolean(a.aviso(b0)) && a.pedidosA('visita_anterior').length === 3);
  const estratoTecleado = ficha.estrato === 'bajo' ? 'medio_bajo' : 'bajo';
  const estrato = a.$('[name="estrato"]');
  if (estrato.tagName === 'SELECT') a.cambiar(estrato, estratoTecleado);
  else a.marcar('[name="estrato"][value="' + estratoTecleado + '"]');
  const estratoAntes = a.datos().estrato;

  a.botonDe(b0, 'Traer sus datos').click();
  const llegaron = await hasta(() => /Datos traídos/.test((a.aviso(b0) || {}).textContent || ''));
  const traerPersona = a.pedidosA('traer')[0] || { cuerpo: {}, init: {} };
  verificar('«Traer sus datos» pide a la persona de esa visita, por POST y no en segundo plano (lo pidió ella)',
    traerPersona.cuerpo.alcance === 'persona' && traerPersona.cuerpo.codigo === ficha.codigoFicha &&
    traerPersona.cuerpo.documento === CARLOS && traerPersona.init.method === 'POST' && !('segundoPlano' in traerPersona.init),
    JSON.stringify(traerPersona.cuerpo));
  const d = a.datos();
  const carlos = d.familias[0].integrantes[0];
  verificar('  llena su bloque', llegaron && carlos.fechaNacimiento === '1990-03-22' && carlos.sexo === 'hombre' &&
    carlos.nacionalidad === 'CO' && carlos.regimenAfiliacion === 'subsidiado', JSON.stringify(carlos).slice(0, 300));
  verificar('  sin pisar lo que ya se había escrito de la persona', carlos.primerNombre === 'ANITA' && carlos.numeroId === CARLOS);
  verificar('  con las mediciones, violencias, salud mental, orientación y género en blanco',
    !carlos.peso && !carlos.talla && !carlos.genero && !carlos.orientacionSexual && !carlos.ideacionSuicida &&
    !(carlos.sujetoEspecialProteccion && carlos.sujetoEspecialProteccion.length) && !carlos.consumoSpa,
    JSON.stringify({ peso: carlos.peso, genero: carlos.genero, orientacion: carlos.orientacionSexual, suj: carlos.sujetoEspecialProteccion }));
  verificar('  y de la vivienda, lo que estaba en blanco', d.territorio === 'T48' && d.microterritorio === 'MT01' &&
    d.tipoVivienda === ficha.tipoVivienda && String(d.latitud) === '3.451647', JSON.stringify({ t: d.territorio, m: d.microterritorio, lat: d.latitud }));
  verificar('  sin pisar lo que ya se había escrito de la vivienda', d.estrato === estratoAntes && d.estrato === estratoTecleado, d.estrato);
  verificar('  sin tocar al otro integrante ni la familia', d.familias[0].integrantes[1].numeroId === ANA &&
    !d.familias[0].integrantes[1].fechaNacimiento && !d.familias[0].tipoFamilia);
  verificar('  sigue siendo una ficha nueva: su código, su fecha, sin plan', d.codigoFicha === codigoInicial &&
    d.fechaDiligenciamiento === '2026-12-01' && a.w.__api.enCorreccion() === null);
  verificar('  y lo dice en el bloque', /Datos traídos/.test(a.aviso(b0).textContent) && /20 nov 2026/.test(a.aviso(b0).textContent));
  verificar('  sin errores de JS', a.errores.length === 0, a.errores.join(' | '));
  a.w.close();

  /* --- 4.2 Toda la visita ------------------------------------------- */
  a = abrirApp({ consulta: function (documento) {
    return documento === JORGE
      ? { documento: documento, total: 1, ultima: { origen: 'app', fecha: '2026-11-20', equipo: 'EBS12' },
        traer: { codigo: pequena.codigoFicha, fecha: '2026-11-20', equipo: 'EBS12', esLaUltima: true }, motivo: null }
      : { documento: documento, total: 0, ultima: null, traer: null, motivo: null };
  }, traer: traerDeLaBase(pequena) });
  /* Los catálogos llegan después de abrir y repintan las listas: se escribe
     cuando la aplicación terminó de arrancar. */
  await esperar(80);
  const codigoB = a.$('#codigoFicha').value;
  verificar('una ficha recién empezada no tiene nada que reemplazar (el modo de la dirección lo pone el formulario)',
    a.w.TRAER_VISITA._paraPruebas.hayLoQueSeReemplaza(a.$('#encuestaForm'), a.bloques()[0]) === false);
  a.cambiar(a.$('#fechaDiligenciamiento'), '2026-12-01');
  a.cambiar(a.$('#personasEnVivienda'), '1');
  const estratoB = a.$('[name="estrato"]');
  if (estratoB.tagName === 'SELECT') a.cambiar(estratoB, estratoTecleado);
  else a.marcar('[name="estrato"][value="' + estratoTecleado + '"]');
  const c0 = a.bloques()[0];
  a.cambiar(c0.querySelector('[name$=".primerNombre"]'), 'JORGITO');
  a.cambiar(c0.querySelector('[name$=".numeroId"]'), JORGE);
  await esperar(40);
  verificar('  (lo escrito sigue ahí antes de traer)', a.datos().estrato === estratoTecleado, a.datos().estrato);
  a.botonDe(c0, 'Traer toda la visita').click();
  await esperar(10);
  const modal = a.$('#modalConfirmar');
  verificar('«Traer toda la visita» con algo escrito pregunta antes de reemplazar',
    modal && !modal.hidden && /se reemplaza/.test(a.$('#modalConfirmarMensaje').textContent) && a.pedidosA('traer').length === 0,
    JSON.stringify({ oculto: modal && modal.hidden, mensaje: a.$('#modalConfirmarMensaje').textContent.slice(0, 60), traer: a.pedidosA('traer').length,
      estrato: a.datos().estrato, estratoEsLista: a.$('[name="estrato"]').tagName }));
  a.$('#btnConfirmarEliminar').click();
  const cargada = await hasta(() => a.bloques().length === 2 && /Visita anterior traída/.test(a.$('#encuestaForm').textContent), 120000);
  const dv = a.datos();
  verificar('  trae la familia y sus integrantes', cargada && dv.familias.length === 1 && dv.familias[0].integrantes.length === 2 &&
    dv.familias[0].integrantes[0].numeroId === '9990000105' && dv.familias[0].integrantes[0].primerNombre === 'Rosa',
    JSON.stringify(dv.familias && dv.familias.map((f) => f.integrantes.map((i) => i.primerNombre))));
  const jorge = dv.familias[0].integrantes[1] || {};
  verificar('  conserva lo escrito de la persona en su lugar', jorge.numeroId === JORGE && jorge.primerNombre === 'JORGITO' &&
    jorge.fechaNacimiento === '1980-07-08', JSON.stringify({ n: jorge.primerNombre, f: jorge.fechaNacimiento }));
  verificar('  conserva lo de esta visita: consentimiento, fecha, personas presentes y código',
    dv.consentimiento === 'si' && dv.fechaDiligenciamiento === '2026-12-01' && String(dv.personasEnVivienda) === '1' &&
    dv.codigoFicha === codigoB, JSON.stringify({ c: dv.consentimiento, f: dv.fechaDiligenciamiento, p: dv.personasEnVivienda, cod: dv.codigoFicha }));
  verificar('  la vivienda es la de la visita traída', dv.estrato === pequena.estrato && dv.territorio === 'T48' &&
    String(dv.latitud) === '3.451647', JSON.stringify({ e: dv.estrato, t: dv.territorio, lat: dv.latitud }));
  verificar('  y la dirección, por partes', a.$('#viaTipo').value === 'KR' && a.$('#viaNumero').value === '14' && a.$('#placa').value === '14');
  verificar('  en blanco lo que se pregunta o mide de nuevo', dv.familias[0].integrantes.every(function (i) {
    return !i.peso && !i.genero && !i.orientacionSexual && !i.tensionSistolica;
  }) && !(dv.familias[0].situacionesRiesgo && dv.familias[0].situacionesRiesgo.length), JSON.stringify(dv.familias[0].situacionesRiesgo));
  verificar('  sigue siendo una ficha nueva, sin NUV ni códigos de la anterior',
    a.w.__api.enCorreccion() === null && !dv.nuv && !dv.idHogar);
  /* El borrador automático escribe poco después: la ficha sin terminar es una
     sola, con su mismo código, y lleva la visita traída. */
  await esperar(1500);
  const enCurso = a.w.__api.enCurso();
  verificar('  queda una sola ficha sin terminar, con el mismo código y la visita traída',
    enCurso.length === 1 && enCurso[0].codigoFicha === codigoB && enCurso[0].datos.familias[0].integrantes.length === 2,
    JSON.stringify(enCurso.map((b) => b.codigoFicha)));
  verificar('  sin errores de JS', a.errores.length === 0, a.errores.join(' | '));
  a.w.close();

  /* --- 4.3 Otro EBS, base anterior, tope y sesión vencida ------------- */
  a = abrirApp({ consulta: function (documento) {
    if (documento === '1111111111') return { documento: documento, total: 1, ultima: { origen: 'app', fecha: '2026-11-25', equipo: 'EBS31' },
      traer: { codigo: 'C31', fecha: '2026-11-25', equipo: 'EBS31', esLaUltima: true }, motivo: null };
    if (documento === '5555555555') return { documento: documento, total: 1, ultima: { origen: 'app', fecha: '2026-11-25', equipo: 'EBS31' }, traer: null, motivo: 'sin_permiso' };
    if (documento === '2222222222') return { documento: documento, total: 1, ultima: { origen: 'previa', fecha: '2025-10-22', equipo: 'EBS033' }, traer: null, motivo: 'base_previa' };
    if (documento === ANA) return consultaSuEbs(documento);
    return { error: 'Hizo muchas búsquedas seguidas.' };
  }, traer: function (cuerpo, responder) { return responder(401, { error: 'Sesión vencida' }); } });
  const e0 = a.bloques()[0];
  const docE = e0.querySelector('[name$=".numeroId"]');
  a.cambiar(docE, '1111111111');
  await esperar(40);
  verificar('otro EBS: ofrece traer y dice que es de otro EBS', Boolean(a.aviso(e0)) && a.aviso(e0).textContent.indexOf('EBS31 (otro EBS)') !== -1 &&
    Boolean(a.botonDe(e0, 'Traer sus datos')) && Boolean(a.botonDe(e0, 'Traer toda la visita')), a.aviso(e0) && a.aviso(e0).textContent);
  a.botonDe(e0, 'Seguir en blanco').click();
  verificar('  «Seguir en blanco» lo quita', !a.aviso(e0));
  a.cambiar(docE, '5555555555');
  await esperar(40);
  verificar('si el servidor dice que esta cuenta no puede traerla, sólo avisa', /no se pueden traer desde esta cuenta/.test((a.aviso(e0) || {}).textContent || '') &&
    !a.botonDe(e0, 'Traer sus datos'));
  a.cambiar(docE, '2222222222');
  await esperar(40);
  verificar('sólo en la base 2025–2026: lo dice y no ofrece traer', /no guarda los datos de las personas/.test(a.aviso(e0).textContent) &&
    !a.botonDe(e0, 'Traer sus datos'));
  a.cambiar(docE, '3333333333');
  await esperar(40);
  verificar('si el servidor pone el tope, lo dice', /No se pudo revisar/.test((a.aviso(e0) || {}).textContent || ''));
  a.cambiar(docE, ANA);
  await esperar(40);
  a.botonDe(e0, 'Traer sus datos').click();
  await hasta(() => /sesión venció/.test((a.aviso(e0) || {}).textContent || ''));
  verificar('sesión vencida al traer (401): no trae nada, lo dice y deja volver a intentar',
    /sesión venció/.test(a.aviso(e0).textContent) && e0.querySelector('[name$=".fechaNacimiento"]').value === '' &&
    !a.botonDe(e0, 'Traer sus datos').disabled);
  verificar('  sin errores de JS', a.errores.length === 0, a.errores.join(' | '));

  /* En corrección no se pregunta: la ficha ya existe. */
  a.w.__api.entrarEnCorreccion('x-1', Object.assign(copia(pequena), { id: 'x-1' }), null, {});
  await esperar(20);
  const antes = a.pedidosA('visita_anterior').length;
  a.cambiar(a.bloques()[0].querySelector('[name$=".numeroId"]'), ANA);
  await esperar(40);
  verificar('corrigiendo una ficha no se consulta', a.pedidosA('visita_anterior').length === antes && !a.aviso(a.bloques()[0]));
  a.w.close();

  /* --- 4.4 Sin internet ---------------------------------------------- */
  const enElTelefono = Object.assign(copia(ficha), { id: 'loc-1', sincronizada: true, codigoFicha: '76001-EBS12-EJEM-0009-20261115',
    fechaDiligenciamiento: '2026-11-15' });
  a = abrirApp({ sinRed: true, locales: [enElTelefono], consulta: consultaSuEbs, traer: traerDeLaBase(ficha) });
  const t0 = a.bloques()[0];
  a.cambiar(t0.querySelector('[name$=".numeroId"]'), ANA);
  await esperar(60);
  verificar('sin internet y con la visita en el teléfono: la ofrece', Boolean(a.botonDe(t0, 'Traer sus datos')) &&
    /guardada en este teléfono/.test(a.aviso(t0).textContent) && /15 nov 2026/.test(a.aviso(t0).textContent),
    a.aviso(t0) && a.aviso(t0).textContent);
  a.botonDe(t0, 'Traer sus datos').click();
  await hasta(() => /Datos traídos/.test((a.aviso(t0) || {}).textContent || ''));
  const ana = a.datos().familias[0].integrantes[0];
  verificar('  y la trae del teléfono, sin ir a la red', ana.fechaNacimiento === '1996-05-10' && ana.primerNombre === 'Ana' &&
    !ana.peso && !ana.genero && a.pedidosA('traer').length === 0);

  /* La copia del teléfono dice que sí, pero la visita no está en él. */
  a.w.BASE_PREVIA.consultarPersona = function () {
    return Promise.resolve({ fuente: 'copia', copia: { generada: '2026-12-01T12:00:00.000Z' }, total: 1,
      ultima: { origen: 'app', fecha: '2026-10-02', equipo: 'EBS12' }, traer: null, motivo: 'sin_internet' });
  };
  a.cambiar(a.$('[name="familias[0].numeroIntegrantes"]'), '2');
  await esperar(20);
  const t1 = a.bloques()[1];
  a.cambiar(t1.querySelector('[name$=".numeroId"]'), '4444444444');
  await esperar(40);
  verificar('sin internet y sin la visita en el teléfono: avisa y dice que hace falta internet',
    /Sin internet sólo se traen las visitas guardadas en este teléfono/.test((a.aviso(t1) || {}).textContent || '') &&
    !a.botonDe(t1, 'Traer sus datos'), a.aviso(t1) && a.aviso(t1).textContent);
  verificar('  sin errores de JS', a.errores.length === 0, a.errores.join(' | '));
  a.w.close();

  /* --- 4.6 Desde la base 2025 – 1.er sem. 2026 ------------------------- */
  a = abrirApp({ consulta: function (documento) {
    return documento === LINA
      ? { documento: documento, total: 1,
        ultima: { origen: 'previa', fecha: '2026-06-30', equipo: 'EBS033', responsable: 'Responsable Uno', territorio: 'T48', microterritorio: 'MT04' },
        traer: { origen: 'previa', vivienda: '77', fecha: '2026-06-30', equipo: 'EBS033', esLaUltima: true }, motivo: null }
      : { documento: documento, total: 0, ultima: null, traer: null, motivo: null };
  }, traer: function (cuerpo, responder) {
    const datos = cuerpo.origen === 'previa' && cuerpo.vivienda === '77' ? V.extraer(comoFicha.encuesta, cuerpo.documento, cuerpo.alcance) : null;
    return datos ? responder(200, { visita: { origen: 'previa', codigo: null, fecha: '2026-06-30', equipo: 'EBS033' }, datos: datos })
      : responder(404, { error: 'no' });
  } });
  await esperar(80);
  const p0 = a.bloques()[0];
  a.cambiar(p0.querySelector('[name$=".numeroId"]'), LINA);
  await esperar(40);
  verificar('de la base anterior: el aviso lo dice y ofrece traer', Boolean(a.aviso(p0)) &&
    a.aviso(p0).textContent.indexOf('base 2025 – 1.er sem. 2026') !== -1 && a.aviso(p0).textContent.indexOf('EBS033 (otro EBS)') !== -1 &&
    Boolean(a.botonDe(p0, 'Traer sus datos')) && Boolean(a.botonDe(p0, 'Traer toda la visita')), a.aviso(p0) && a.aviso(p0).textContent);
  a.botonDe(p0, 'Traer sus datos').click();
  await hasta(() => /Datos traídos/.test((a.aviso(p0) || {}).textContent || ''));
  const pedidoBase = a.pedidosA('traer')[0] || { cuerpo: {} };
  verificar('  pide la vivienda anterior, no una ficha', pedidoBase.cuerpo.origen === 'previa' && pedidoBase.cuerpo.vivienda === '77' &&
    !pedidoBase.cuerpo.codigo, JSON.stringify(pedidoBase.cuerpo));
  const lina = a.datos().familias[0].integrantes[0];
  verificar('  y llena a la persona y la vivienda', lina.primerNombre === 'Lina' && lina.fechaNacimiento === '1985-04-02' &&
    lina.sexo === 'mujer' && lina.regimenAfiliacion === 'subsidiado' && a.datos().estrato === 'bajo' && a.datos().tipoVivienda === 'casa',
    JSON.stringify({ n: lina.primerNombre, f: lina.fechaNacimiento, e: a.datos().estrato }));
  verificar('  la nota dice de dónde vino', /de la base 2025 – 1\.er sem\. 2026/.test(a.aviso(p0).textContent));
  verificar('  sin errores de JS', a.errores.length === 0, a.errores.join(' | '));
  a.w.close();

  /* --- 4.5 Sin el permiso de diligenciar fichas ---------------------- */
  a = abrirApp({ permisos: ['base_previa.consultar'], consulta: consultaSuEbs, traer: traerDeLaBase(ficha) });
  a.cambiar(a.bloques()[0].querySelector('[name$=".numeroId"]'), ANA);
  await esperar(40);
  verificar('quien no diligencia fichas no consulta', a.pedidosA('visita_anterior').length === 0 && !a.aviso(a.bloques()[0]));
  a.w.close();

  console.log('\nResultado: ' + pasadas + ' pasadas, ' + fallidas + ' fallidas');
  process.exit(fallidas === 0 ? 0 : 1);
})().catch(function (error) {
  console.error(error);
  process.exit(1);
});
