/* =========================================================================
   Pruebas — ¿Capita con la Red Ladera? (RN-231)
   -------------------------------------------------------------------------
   Sin base de datos, con personas inventadas:
     1. bd/cargar_poblacion_capitada.js: reconoce los archivos por su nombre,
        lee las siete bases, no se lleva nombres ni otros datos, y reemplaza
        por EAPB y régimen en una transacción.
     2. api/_poblacion_capitada.js: valida, anota la consulta con su tope y no
        dice «no capita» si faltan bases.
     3. capita.js en jsdom: el panel, los resultados, las bases, sin internet y
        que lo que llega se pinta como texto.
       node pruebas/capita.test.js
   ========================================================================= */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { JSDOM } = require('jsdom');

const RAIZ = path.join(__dirname, '..');
const { crearLibro } = require(path.join(RAIZ, 'api', '_xlsx.js'));
const { nombresDeHojas } = require(path.join(RAIZ, 'bd', 'leer_xlsx.js'));
const carga = require(path.join(RAIZ, 'bd', 'cargar_poblacion_capitada.js'));
const api = require(path.join(RAIZ, 'api', '_poblacion_capitada.js'));
const roles = require(path.join(RAIZ, 'roles.js'));

let pasadas = 0;
let fallidas = 0;
function verificar(nombre, condicion, detalle) {
  if (condicion) { pasadas++; console.log('  OK   ' + nombre); }
  else { fallidas++; console.log('  FALLA ' + nombre + (detalle ? '  -> ' + detalle : '')); }
}

/* Un libro con las hojas dadas: { nombre, titulos, filas }. */
function libroDe(hojas) {
  return crearLibro({
    hojas: hojas.map(function (h) {
      return { nombre: h.nombre, columnas: h.titulos.map(function (t) { return { titulo: t }; }), filas: h.filas };
    })
  });
}

function leer(nombre, buffer) {
  return carga.leerBase(carga.datosDelNombre(nombre), buffer);
}

function falla(accion) {
  try { accion(); return null; } catch (e) { return e; }
}

/* ------------------------------------------------------------------ */
console.log('\n=== 1. bd/cargar_poblacion_capitada.js ===');

let d = carga.datosDelNombre('C:/x/MALLAMAS/MALLAMAS_2026-11_CONTRIBUTIVO.xlsx');
verificar('el nombre dice EAPB, mes, régimen y formato',
  d.eapb === 'MALLAMAS' && d.mes === '2026-11' && d.regimen === 'C' && d.formato === 'xlsx', JSON.stringify(d));
d = carga.datosDelNombre('NUEVA_EPS_2026-10.txt');
verificar('EAPB con guion bajo en el nombre', d.eapb === 'NUEVA_EPS' && d.regimen === null && d.formato === 'txt');
verificar('lo demás no es una base: nominales, consolidados, meses imposibles, temporales de Excel',
  ['EMSSANAR_2026-07_NOMINAL.xlsx', 'CONSOLIDADO_TODAS_EAPB_2026-01.xlsx', 'SOS_2026-13.xlsx', '~$SOS_2026-11.xlsx',
    'Emssanar BD_ESE_LADERA_2026.xlsx', 'SOS_2026-11.pdf'].every(function (n) { return carga.datosDelNombre(n) === null; }));

const IPS = 'ESE RED DE SALUD DE LADERA HOSPITAL CAÑAVERALEJO - CALI ( VALLE )';
const TITULOS_EMSSANAR = ['NombreIPS', 'TipoIdentificacion', 'NumeroIdentificacion', 'PrimerNombre', 'PrimerApellido', 'CausaRetiro',
  'RegistroUnicoVictimas', 'DireccionResidencia', 'Celular'];
const emssanar = libroDe([
  { nombre: 'BD_ESE_LADERA_MRC', titulos: TITULOS_EMSSANAR, filas: [
    [IPS, 'CC', '1000000001', 'NombreSecreto', 'ApellidoSecreto', 'Terminacion Laboral', null, 'Calle Secreta', '3001234567'],
    [IPS, 'ti', 1000000002, 'NombreSecreto', 'ApellidoSecreto', null, null, 'Calle Secreta', '3001234567']] },
  { nombre: '07_BD_AFILIADOS', titulos: TITULOS_EMSSANAR, filas: [
    [IPS, 'CC', '1.000.000.003', 'NombreSecreto', 'ApellidoSecreto', null, null, 'Calle Secreta', '3001234567'],
    [IPS, 'CC', '1000000003', 'NombreSecreto', 'ApellidoSecreto', null, null, 'Calle Secreta', '3001234567'],
    [IPS, 'CC', '14', 'NombreSecreto', 'ApellidoSecreto', null, null, 'Calle Secreta', '3001234567'],
    ['OTRA IPS DE CALI', 'CC', '1000000009', 'NombreSecreto', 'ApellidoSecreto', null, null, 'Calle Secreta', '3001234567']] },
  { nombre: 'BD_VICTIMAS', titulos: TITULOS_EMSSANAR, filas: [
    [IPS, 'CC', '1000000004', 'NombreSecreto', 'ApellidoSecreto', null, '1-Victima', 'Calle Secreta', '3001234567']] },
  { nombre: 'RESUMEN', titulos: ['Total'], filas: [['7']] }
]);
verificar('los nombres de las hojas', nombresDeHojas(emssanar).join(',') === 'BD_ESE_LADERA_MRC,07_BD_AFILIADOS,BD_VICTIMAS,RESUMEN');
let r = leer('EMSSANAR_2026-11.xlsx', emssanar);
verificar('Emssanar: la hoja de movilidad es contributivo; afiliados y víctimas, subsidiado',
  r.porRegimen.C.map(function (p) { return p.numero; }).join(',') === '1000000001,1000000002' &&
  r.porRegimen.S.map(function (p) { return p.numero; }).join(',') === '1000000003,1000000004', JSON.stringify(r));
verificar('el mismo documento escrito con y sin puntos entra una vez; el de 2 dígitos y el de otra IPS no entran',
  r.resumen.repetidas === 1 && r.resumen.sinDocumento === 1 && r.resumen.otraIps === 1 && r.resumen.filas === 7, JSON.stringify(r.resumen));
verificar('la causa de retiro queda como novedad', r.porRegimen.C[0].novedad === 'Terminacion Laboral' && r.porRegimen.C[1].novedad === null);
verificar('el tipo de documento, en mayúscula', r.porRegimen.C[1].tipo === 'TI');
verificar('no se lleva nombres, direcciones, teléfonos ni la condición de víctima',
  !/Secret|3001234567|ictima/i.test(JSON.stringify(r)));

const TITULOS_SOS = ['regimen', 'cdgo_tpo_idntfccn_afldo', 'nmro_idntfccn_afldo', 'DescripcionIPS', 'fn_vgnca_bnfcro', 'Periodo'];
const filaSos = function (regimen, numero, fin, periodo) {
  return [regimen, 'CC', numero, 'RED DE SALUD DE LADERA ESE SEDE PRINCIPAL', fin, periodo];
};
r = leer('SOS_2026-11.xlsx', libroDe([{ nombre: 'Hoja1', titulos: TITULOS_SOS, filas: [
  filaSos('S', '2000000001', '99991231', '202611'), filaSos('C', '2000000002', '20261130', '202611')] }]));
verificar('SOS: régimen por fila, y el fin de la vigencia como novedad (99991231 es «sin fin»)',
  r.porRegimen.S[0].novedad === null && r.porRegimen.C[0].novedad === 'Vigencia hasta el 30/11/2026', JSON.stringify(r.porRegimen));
let e = falla(function () {
  leer('SOS_2026-11.xlsx', libroDe([{ nombre: 'Hoja1', titulos: TITULOS_SOS, filas: [filaSos('S', '2000000001', '99991231', '202610')] }]));
});
verificar('SOS: si el período que trae no es el del nombre, se rechaza', e && /2026-11/.test(e.message) && /202610/.test(e.message), e && e.message);

/* Mallamas trae dos filas de título antes de los encabezados: con crearLibro
   los títulos son la primera fila, así que los encabezados van como datos. */
const mallamas = libroDe([{ nombre: 'Hoja1', titulos: ['Detalles para CANTIDAD', 'b', 'c', 'd', 'e'], filas: [
  [null, null, null, null, null],
  ['TpoDoc', 'NumDoc', 'IpsPrimerNivel', 'Regimen', 'Estado'],
  ['CC', '3000000001', 'RED DE SALUD DE LADERA', 'Contributivo', 'AC'],
  ['CC', '3000000002', 'RED DE SALUD DE LADERA', 'En proceso de movilidad a Subsidiado', 'AC'],
  ['CC', '3000000003', 'RED DE SALUD DE LADERA', 'Contributivo', 'SU']] }]);
r = leer('MALLAMAS_2026-11_CONTRIBUTIVO.xlsx', mallamas);
verificar('Mallamas: encabezados en la tercera fila; quien está en movilidad sigue en el régimen del archivo, con su novedad',
  r.porRegimen.C.length === 3 && !r.porRegimen.S && r.porRegimen.C[1].novedad === 'En proceso de movilidad a Subsidiado' &&
  r.porRegimen.C[2].novedad === 'Estado SU' && r.porRegimen.C[0].novedad === null, JSON.stringify(r.porRegimen));
e = falla(function () { leer('MALLAMAS_2026-11.xlsx', mallamas); });
verificar('sin el régimen en la fila ni en el nombre, se pide decirlo en vez de adivinarlo', e && /MALLAMAS_2026-11_SUBSIDIADO/.test(e.message), e && e.message);

r = leer('NUEVA_EPS_2026-11.txt', Buffer.from(
  'IPT_RAZONSOC|AFI_TID_CODIGO|AFI_IDENTIFIC|AFI_NOMBRES|AFI_ESAF_ESTADO_\r\n' +
  'RED DE SALUD DE LADERA|CC|4000000001|NombreSecreto|ACTIVO\r\nRED DE SALUD DE LADERA|CC|4000000001|NombreSecreto|ACTIVO\r\n' +
  'RED DE SALUD DE LADERA|CC|4000000002|NombreSecreto|SUSPENDIDO\r\n\r\n'));
verificar('Nueva EPS: sólo los activos y una vez cada uno; el régimen no lo dice',
  r.porRegimen.N.length === 1 && r.resumen.repetidas === 1 && r.resumen.noActivas === 1, JSON.stringify(r));

r = leer('COOSALUD_2026-11.csv', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(
  'NOMBRE_IPS;TIPO_ID;NUMERO_ID;REGIMEN;ESTADO\nE.S.E. RED DE SALUD DE LADERA CAÑAVERALEJO;CC;5000000001;Subsidiado;Activo\n' +
  'E.S.E. RED DE SALUD DE LADERA CAÑAVERALEJO;PT;5000000002;Contributivo;Suspendido\n')]));
verificar('Coosalud: punto y coma, con la marca UTF-8 al comienzo; régimen y estado por fila',
  r.porRegimen.S[0].numero === '5000000001' && r.porRegimen.C[0].novedad === 'Estado Suspendido', JSON.stringify(r.porRegimen));

r = leer('COOSALUD_2026-12.csv', Buffer.from(
  'CODARS;TIPO_IDENTIFICACION;NUMERO_IDENTIFICACION;PRIMER_NOMBRE;ESTADO;REGIMEN;IPS_PRIMARIA\r\n' +
  'ESS024;CC;5000000001;NombreSecreto;VIGENTE;SUBSIDIADO;RED DE SALUD DE LADERA EMPRESA SOCIAL DEL ESTADO\r\n' +
  'EPSS42;TI;5000000002;NombreSecreto;VIGENTE - PENDIENTE INICIO COBERTURA RC;SUBSIDIADO;RED DE SALUD DE LADERA EMPRESA SOCIAL DEL ESTADO\r\n' +
  'EPS042;CC;5000000003;NombreSecreto;VIGENTE;CONTRIBUTIVO;RED DE SALUD DE LADERA EMPRESA SOCIAL DEL ESTADO\r\n' +
  'ESS024;CC;5000000004;NombreSecreto;VIGENTE;SUBSIDIADO;OTRO HOSPITAL\r\n'));
verificar('Coosalud, el formato desde noviembre de 2026: otras columnas, y «VIGENTE» no es novedad',
  r.porRegimen.S.length === 2 && r.porRegimen.C.length === 1 && r.porRegimen.S[0].numero === '5000000001' && r.porRegimen.S[0].tipo === 'CC' &&
  r.porRegimen.S[0].novedad === null && r.porRegimen.S[1].novedad === 'Estado VIGENTE - PENDIENTE INICIO COBERTURA RC' &&
  r.resumen.otraIps === 1, JSON.stringify(r));

r = leer('ASMET_SALUD_2026-11.csv', Buffer.from(
  'EPS|SERIAL|CODIGO_DOCUMENTO|NRO_IDENTIFICACION|NOMBRE1\n"ASMET SALUD EPS SAS|1|CC|6000000001|""NombreSecreto"""\n'));
verificar('Asmet: cada línea entre comillas; todo es subsidiado', r.porRegimen.S[0].numero === '6000000001' && r.porRegimen.S[0].tipo === 'CC', JSON.stringify(r));

r = leer('AIC_2026-11.xlsx', libroDe([
  { nombre: 'MOVILIDAD ', titulos: ['COD_TID_PAC', 'NUM_ID_PAC', 'RAZON_SOCIAL_SEDE', 'REGIMEN', 'ESTADO'],
    filas: [['CC', '7000000001', 'E.S.E. RED DE SALUD DE LADERA', 'MRC - Protección Laboral', 'Vigente']] },
  { nombre: 'PORTABILIDAD', titulos: ['COD_TID_PAC', 'NUM_ID_PAC', 'RAZON_SOCIAL_SEDE', 'REGIMEN', 'ESTADO'],
    filas: [['RC', '7000000002', 'NULL', 'RS', 'Vigente']] }]));
verificar('AIC: MRC es contributivo, RS es subsidiado, y «NULL» es vacío', r.porRegimen.C[0].numero === '7000000001' && r.porRegimen.S[0].numero === '7000000002');
e = falla(function () { leer('AIC_2026-11.xlsx', libroDe([{ nombre: 'X', titulos: ['A', 'B'], filas: [['1', '2']] }])); });
verificar('un archivo sin la columna del documento se rechaza diciendo cuál', e && /NUM_ID_PAC/.test(e.message));

const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'capita-'));
['SOS/SOS_2026-11.xlsx', 'SOS/SOS_2026-10.xlsx', 'EMSSANAR/EMSSANAR_2026-11.xlsx', 'EMSSANAR/Nominal/EMSSANAR_2026-11.xlsx',
  'CONSOLIDADO/CONSOLIDADO_2026-11.xlsx'].forEach(function (f) {
  fs.mkdirSync(path.dirname(path.join(carpeta, f)), { recursive: true });
  fs.writeFileSync(path.join(carpeta, f), '');
});
verificar('de la carpeta toma las bases de ese mes, sin nominales ni consolidados',
  carga.archivosDelMes(carpeta, '2026-11').map(function (f) { return path.basename(path.dirname(f)) + '/' + path.basename(f); }).join(',') ===
  'EMSSANAR/EMSSANAR_2026-11.xlsx,SOS/SOS_2026-11.xlsx');
fs.rmSync(carpeta, { recursive: true, force: true });

(async function () {
  function clienteDeCarga(opciones) {
    const consultas = [];
    let guardadas = 0;
    return {
      consultas: consultas,
      query: async function (sql, params) {
        consultas.push({ sql: sql.trim(), params: params });
        if (/to_regclass/.test(sql)) return { rows: [{ hay: opciones.hay !== false }] };
        if (/FOR UPDATE/.test(sql)) return { rows: opciones.anterior ? [opciones.anterior] : [] };
        if (/INSERT INTO cap\.base/.test(sql)) { guardadas = 0; return { rows: [{ id: 5 }] }; }
        if (/INSERT INTO cap\.afiliado/.test(sql)) { guardadas += params[1].length; return { rows: [] }; }
        if (/count\(\*\) AS n FROM cap\.afiliado/.test(sql)) return { rows: [{ n: String(opciones.pierde ? guardadas - 1 : guardadas) }] };
        return { rows: [] };
      }
    };
  }
  const base = { eapb: 'SOS', mes: '2026-11', archivo: 'SOS_2026-11.xlsx', huella: 'x', porRegimen: {
    S: Array.from({ length: 10001 }, function (_, i) { return { tipo: 'CC', numero: String(2000000000 + i), novedad: null }; }),
    C: [{ tipo: 'TI', numero: '1000000002', novedad: 'Vigencia hasta el 30/11/2026' }] } };
  let c = clienteDeCarga({ anterior: { id: 3, personas: 9, mes: '2026-10' } });
  const cargadas = await carga.cargar(c, [base]);
  const sqls = c.consultas.map(function (q) { return q.sql; });
  verificar('cargar: todo en una transacción', sqls[1] === 'BEGIN' && sqls[sqls.length - 1] === 'COMMIT');
  verificar('cargar: borra la base anterior de la misma EAPB y régimen antes de poner la nueva',
    c.consultas.filter(function (q) { return /^DELETE FROM cap\.base WHERE id = \$1/.test(q.sql) && q.params[0] === 3; }).length === 2 &&
    cargadas.length === 2 && cargadas[1].anterior.mes === '2026-10' && cargadas[1].personas === 10001, JSON.stringify(cargadas));
  verificar('cargar: por tandas y con parámetros, sin documentos pegados al SQL',
    c.consultas.filter(function (q) { return /INSERT INTO cap\.afiliado/.test(q.sql); }).length === 3 && sqls.every(function (s) { return !/\d{8}/.test(s); }));
  c = clienteDeCarga({ anterior: { id: 3, personas: 9, mes: '2026-12' } });
  let error = null;
  try { await carga.cargar(c, [base]); } catch (x) { error = x; }
  verificar('cargar: una base de un mes anterior al que está se rechaza y se deshace todo',
    error && /más reciente/.test(error.message) && c.consultas[c.consultas.length - 1].sql === 'ROLLBACK', error && error.message);
  c = clienteDeCarga({ pierde: true });
  error = null;
  try { await carga.cargar(c, [base]); } catch (x) { error = x; }
  verificar('cargar: si no quedaron todas, se deshace', error && /se esperaban/.test(error.message) && c.consultas[c.consultas.length - 1].sql === 'ROLLBACK');
  error = null;
  try { await carga.cargar(clienteDeCarga({ hay: false }), [base]); } catch (x) { error = x; }
  verificar('cargar: sin las tablas, dice qué migración falta', error && /archivo 23/.test(error.message));

  /* ---------------------------------------------------------------- */
  console.log('\n=== 2. api/_poblacion_capitada.js ===');

  const b = function (eapb, regimen, mes) { return { eapb: eapb, regimen: regimen, mes: mes, mes_actual: '2026-11' }; };
  /* Coosalud llegó a medias (sólo contributivo); de Mallamas, que no es
     obligatoria, hay base de contributivo; de AIC, ninguna. */
  const NOVIEMBRE = [b('EMSSANAR', 'C', '2026-11'), b('EMSSANAR', 'S', '2026-11'), b('MALLAMAS', 'C', '2026-11'),
    b('SOS', 'C', '2026-11'), b('SOS', 'S', '2026-11'), b('COOSALUD', 'C', '2026-11')];
  const TODAS = api.EAPB.reduce(function (lista, x) {
    return lista.concat(x.regimenes.map(function (regimen) { return b(x.codigo, regimen, x.codigo === 'COOSALUD' ? '2026-10' : '2026-11'); }));
  }, []);
  const OBLIGATORIAS = TODAS.filter(function (x) { return x.eapb !== 'MALLAMAS' && x.eapb !== 'AIC'; });

  const resumen = api.resumirBases(NOVIEMBRE);
  const de = function (nombre) { return resumen.eapbs.find(function (x) { return x.nombre === nombre; }); };
  verificar('las bases por EAPB: completa, a medias y sin base',
    de('Emssanar').faltan.length === 0 && de('Coosalud').faltan.join() === 'Subsidiado' && de('Nueva EPS').bases.length === 0 &&
    de('Nueva EPS').faltan.length === 1 && !resumen.completas && resumen.mesActual === '2026-11', JSON.stringify(resumen));
  verificar('Mallamas y AIC no son obligatorias: las demás sí',
    api.EAPB.filter(function (x) { return !x.obligatoria; }).map(function (x) { return x.codigo; }).join() === 'MALLAMAS,AIC');
  verificar('  de una no obligatoria con base no falta nada; sin base, no aparece en la lista',
    de('Mallamas') && de('Mallamas').faltan.length === 0 && de('Mallamas').bases.length === 1 && !de('AIC'), JSON.stringify(resumen.eapbs.map(function (x) { return x.nombre; })));
  verificar('con todas cargadas, está completa', api.resumirBases(TODAS).completas === true);
  verificar('con las obligatorias cargadas, también: no se esperan Mallamas ni AIC',
    api.resumirBases(OBLIGATORIAS).completas === true && api.resumirBases(OBLIGATORIAS).eapbs.length === 5);
  verificar('sin ninguna base no falla', api.resumirBases([]).completas === false && api.resumirBases([]).mesActual === null);

  function bdFalsa(opciones) {
    const consultas = [];
    return {
      consultas: consultas,
      query: async function (sql, params) {
        consultas.push({ sql: sql, params: params });
        if (/WITH recientes/.test(sql)) return { rows: [{ anotada: opciones.tope ? 0 : 1 }] };
        if (/FROM cap\.afiliado/.test(sql)) return { rows: opciones.filas || [] };
        if (/FROM cap\.base/.test(sql)) return { rows: opciones.bases || NOVIEMBRE };
        return { rows: [] };
      }
    };
  }
  const usuario = { funcionarioId: 7 };
  let db = bdFalsa({ filas: [{ eapb: 'EMSSANAR', regimen: 'S', mes: '2026-11', tipo_id: 'CC', novedad: null }] });
  let res = await api.consultar(db, usuario, { documento: '1.143.929.903' });
  verificar('aparece: sí capita, con EAPB, régimen y mes, y nada más',
    res.capita === 'si' && res.documento === '1143929903' &&
    JSON.stringify(res.afiliaciones) === JSON.stringify([{ eapb: 'Emssanar', regimen: 'Subsidiado', mes: '2026-11', tipoDocumento: 'CC', novedad: null }]),
    JSON.stringify(res.afiliaciones));
  verificar('la consulta se anota primero, con el documento y el tope en la misma sentencia',
    /INSERT INTO aud\.evento/.test(db.consultas[0].sql) && /consulta_sensible/.test(db.consultas[0].sql) && db.consultas[0].params[0] === 7 &&
    db.consultas[0].params[3] === '1143929903' && db.consultas[0].params[4] === api.TOPE_CONSULTAS);
  verificar('con parámetros, no con el documento pegado al SQL', db.consultas.every(function (q) { return q.sql.indexOf('1143929903') < 0; }));
  res = await api.consultar(bdFalsa({}), usuario, { documento: '1143929903' });
  verificar('no aparece y faltan bases: no se dice que no capita', res.capita === 'sin_confirmar' && res.afiliaciones.length === 0);
  res = await api.consultar(bdFalsa({ bases: TODAS }), usuario, { documento: '1143929903' });
  verificar('no aparece y están todas: no capita', res.capita === 'no');
  res = await api.consultar(bdFalsa({ bases: OBLIGATORIAS }), usuario, { documento: '1143929903' });
  verificar('no aparece y están las obligatorias, aunque falten Mallamas y AIC: no capita', res.capita === 'no');

  db = bdFalsa({ tope: true });
  error = null;
  try { await api.consultar(db, usuario, { documento: '1143929903' }); } catch (x) { error = x; }
  verificar('pasado el tope no se consulta', error && error.codigo === 'tope' && db.consultas.length === 1);
  for (const malo of [undefined, null, '', '123', '....', { documento: 1 }]) {
    db = bdFalsa({});
    error = null;
    try { await api.consultar(db, usuario, malo && malo.documento ? malo : { documento: malo }); } catch (x) { error = x; }
    if (!error || error.codigo !== 'documento' || db.consultas.length) { verificar('documento inválido: ' + JSON.stringify(malo), false); break; }
  }
  verificar('un documento vacío o corto se rechaza sin ir a la base', error && error.codigo === 'documento');
  verificar('el permiso lo tienen todos los niveles', ['auxiliar_enfermeria', 'enfermeria', 'lider_ebs', 'administrador', 'maestro']
    .every(function (rol) { return roles.puede(rol, 'capita.consultar'); }));

  /* ---------------------------------------------------------------- */
  console.log('\n=== 3. capita.js en la página ===');

  const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
  function montar(opciones) {
    const w = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/' }).window;
    const pedidos = [];
    w.SESION = { puede: function (permiso) { return opciones.permiso !== false && permiso === 'capita.consultar'; } };
    w.fetch = function (ruta, pedido) {
      const cuerpo = JSON.parse(pedido.body);
      pedidos.push({ ruta: ruta, cuerpo: cuerpo, metodo: pedido.method });
      return opciones.responder(cuerpo);
    };
    w.eval(fs.readFileSync(path.join(RAIZ, 'cruce.js'), 'utf8'));
    w.eval(fs.readFileSync(path.join(RAIZ, 'capita.js'), 'utf8'));
    w.CAPITA._paraPruebas.inicializar();
    return { w: w, doc: w.document, P: w.CAPITA._paraPruebas, pedidos: pedidos, zona: w.document.getElementById('resultadoCapita') };
  }
  const bien = function (datos) { return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(datos); } }); };
  const mal = function (status, datos) { return Promise.resolve({ ok: false, status: status, json: function () { return Promise.resolve(datos); } }); };
  const espera = function () { return new Promise(function (listo) { setTimeout(listo, 20); }); };
  const basesHoy = api.resumirBases(NOVIEMBRE);
  const SI = { documento: '1143929903', capita: 'si', bases: basesHoy,
    afiliaciones: [{ eapb: 'Emssanar', regimen: 'Subsidiado', mes: '2026-11', tipoDocumento: 'CC', novedad: null }] };

  let m = montar({ responder: function (cuerpo) { return bien(cuerpo.accion === 'bases' ? basesHoy : SI); } });
  await espera();
  const panel = m.doc.getElementById('panelCapita');
  verificar('con el permiso, el panel se muestra en Inicio', panel.hidden === false && Boolean(panel.closest('#view-inicio')));
  verificar('ocupa el lugar de la población caracterizada: tras «¿Ya fue caracterizada?» y antes de las cifras',
    panel.previousElementSibling.id === 'panelYaCaracterizada' && panel.nextElementSibling.id === 'panelEapb');
  const textoBases = Array.from(m.doc.querySelectorAll('.capita-base')).map(function (x) {
    return Array.from(x.querySelectorAll('span')).map(function (s) { return s.textContent; }).join(' ');
  });
  verificar('dice de qué EAPB hay base y de qué mes, primero las que hay',
    textoBases.join(' | ') === 'Emssanar nov 2026 | SOS nov 2026 | Mallamas nov 2026 | Coosalud sólo contributivo, nov 2026 | ' +
    'Nueva EPS sin base | Asmet Salud sin base', textoBases.join(' | '));
  verificar('el estado no va sólo en el color: cada una lleva su clase y su icono',
    m.doc.querySelectorAll('.capita-base--al-dia .ph-check-circle').length === 3 && m.doc.querySelectorAll('.capita-base--parcial .ph-warning-circle').length === 1 &&
    m.doc.querySelectorAll('.capita-base--falta .ph-minus-circle').length === 2);
  const resumenBases = m.doc.querySelector('#basesCapita .capita-bases__estado').textContent;
  verificar('al pie, una línea dice cuántas bases hay y se despliega para ver cuáles',
    m.doc.getElementById('basesCapita').tagName === 'DETAILS' && resumenBases === '4 de 6 cargadas, 1 incompleta o atrasada' &&
    !m.doc.getElementById('basesCapita').classList.contains('capita-bases--completas'), resumenBases);
  verificar('el campo tiene su nombre a la vista', m.doc.querySelector('label[for="documentoCapita"]').textContent === 'Número de documento');

  const campo = m.doc.getElementById('documentoCapita');
  const enviar = function (x) { x.doc.getElementById('formCapita').dispatchEvent(new x.w.Event('submit', { cancelable: true })); return espera(); };
  campo.value = '1.143.929.903';
  await enviar(m);
  const pedido = m.pedidos[m.pedidos.length - 1];
  verificar('consulta por POST, con el documento limpio en el cuerpo',
    pedido.ruta === '/api/poblacion_capitada' && pedido.metodo === 'POST' && pedido.cuerpo.accion === 'consultar' && pedido.cuerpo.documento === '1143929903');
  verificar('sí capita: en verde, con EAPB, régimen y mes', /Sí capita con la Red Ladera/.test(m.zona.textContent) &&
    /Está en la población de Emssanar de noviembre de 2026\./.test(m.zona.textContent) && /Subsidiado/.test(m.zona.textContent) &&
    m.zona.querySelector('.consulta-veredicto--si .consulta-veredicto__disco .ph-check') !== null, m.zona.textContent);
  const tarjetas = Array.from(m.zona.querySelectorAll('.capita-dato')).map(function (d) {
    return d.querySelector('dt').textContent + '=' + d.querySelector('dd').textContent;
  }).join(' | ');
  verificar('  con los datos en tarjetas: EAPB, régimen, documento y mes de la base',
    tarjetas === 'EAPB=Emssanar | Régimen=Subsidiado | Documento=CC 1143929903 | Base de=noviembre de 2026', tarjetas);
  verificar('  y dice qué quiere decir', /la tiene asignada a la Red de Salud de Ladera/.test(m.zona.textContent));
  verificar('el botón vuelve a quedar disponible', m.doc.getElementById('btnConsultarCapita').disabled === false);
  campo.dispatchEvent(new m.w.Event('input'));
  verificar('al cambiar el documento se borra el resultado anterior', m.zona.children.length === 0);

  m.P.pintarResultado(Object.assign({}, SI, { afiliaciones: [Object.assign({}, SI.afiliaciones[0], { novedad: 'Terminacion Laboral' })] }));
  verificar('con novedad: avisa en ámbar y la muestra', m.zona.querySelector('.consulta-veredicto--aviso .consulta-nota') !== null &&
    /anota una novedad/.test(m.zona.textContent) && /Terminacion Laboral/.test(m.zona.textContent));
  m.P.pintarResultado(Object.assign({}, SI, { afiliaciones: [Object.assign({}, SI.afiliaciones[0], { mes: '2026-10' })] }));
  verificar('en una base de un mes anterior: lo dice', /de octubre de 2026\./.test(m.zona.textContent) &&
    /Es la última base que hay de esa EAPB/.test(m.zona.querySelector('.consulta-veredicto--aviso .consulta-nota').textContent), m.zona.textContent);
  m.P.pintarResultado({ documento: '1143929903', capita: 'sin_confirmar', afiliaciones: [], bases: basesHoy });
  verificar('no aparece y faltan bases: no dice que no capita, y nombra las que faltan',
    /No aparece en las bases cargadas/.test(m.zona.textContent) && !/No capita/.test(m.zona.textContent) &&
    /Si la persona es de Nueva EPS, Coosalud subsidiado o Asmet Salud, todavía no se puede saber/.test(m.zona.textContent) &&
    !/AIC|Mallamas subsidiado/.test(m.zona.textContent), m.zona.textContent);
  const grupos = Array.from(m.zona.querySelectorAll('.capita-donde__grupo')).map(function (g) {
    return g.querySelector('.capita-donde__titulo').textContent + ': ' +
      Array.from(g.querySelectorAll('li')).map(function (li) { return li.textContent; }).join(', ');
  }).join(' / ');
  verificar('  y muestra en qué EAPB se buscó y cuáles faltan', m.zona.querySelector('.consulta-veredicto--pendiente') !== null &&
    grupos === 'Se buscó en: Emssanar, SOS, Mallamas, Coosalud contributivo / Falta la base de: Nueva EPS, Coosalud subsidiado, Asmet Salud', grupos);
  m.P.pintarResultado({ documento: '1143929903', capita: 'sin_confirmar', afiliaciones: [], bases: api.resumirBases([]) });
  verificar('sin ninguna base cargada, lo dice', /Todavía no hay bases cargadas/.test(m.zona.textContent));
  m.P.pintarResultado({ documento: '1143929903', capita: 'no', afiliaciones: [], bases: api.resumirBases(TODAS) });
  verificar('no capita: y si una base es de un mes anterior, también lo dice',
    /No capita con la Red Ladera/.test(m.zona.textContent) && /falta la de noviembre de 2026 de Coosalud\./.test(m.zona.textContent), m.zona.textContent);
  verificar('  «no capita» va en tinta, no en rojo ni en ámbar', m.zona.querySelector('.consulta-veredicto--no') !== null &&
    m.zona.querySelector('.consulta-veredicto--aviso, .consulta-veredicto--pendiente') === null);

  m.P.pintarResultado(Object.assign({}, SI, { afiliaciones: [{ eapb: '<img src=x onerror="window.__inyectado=1">', regimen: '<b>x</b>', mes: '2026-11', tipoDocumento: 'CC', novedad: '<i>y</i>' }] }));
  verificar('lo que llega se pinta como texto, nunca como HTML',
    m.zona.querySelector('img') === null && m.zona.querySelector('b') === null && m.zona.querySelector('dd i') === null && !m.w.__inyectado);

  const antes = m.pedidos.length;
  campo.value = '123';
  await enviar(m);
  verificar('documento corto: lo dice sin ir a la red', /sin puntos/.test(m.zona.textContent) && m.pedidos.length === antes);
  Object.defineProperty(m.w.navigator, 'onLine', { configurable: true, get: function () { return false; } });
  campo.value = '1143929903';
  await enviar(m);
  verificar('sin internet: explica que se consulta en la base', /necesita internet/.test(m.zona.textContent) && m.pedidos.length === antes);

  m = montar({ responder: function (cuerpo) { return cuerpo.accion === 'bases' ? mal(503, {}) : mal(429, { error: 'Hizo muchas consultas seguidas. Espere unos minutos y vuelva a intentarlo.' }); } });
  await espera();
  verificar('si no se sabe qué bases hay, no se pinta la lista', m.doc.getElementById('basesCapita').hidden === true);
  m.doc.getElementById('documentoCapita').value = '1143929903';
  await enviar(m);
  verificar('lo que contesta el servidor se dice tal cual (tope, sin base)', /Hizo muchas consultas seguidas/.test(m.zona.textContent));
  m = montar({ responder: function () { return Promise.reject(new Error('red')); } });
  await espera();
  m.doc.getElementById('documentoCapita').value = '1143929903';
  await enviar(m);
  verificar('si el servidor no responde, lo dice', /No hubo respuesta del servidor/.test(m.zona.textContent) && m.doc.getElementById('btnConsultarCapita').disabled === false);

  /* Volver la señal no es una acción de la persona: con la sesión vencida, ese
     pedido la sacaría al acceso a mitad de una ficha. */
  let abiertaSinSenal = true;
  m = montar({ responder: function (cuerpo) { return abiertaSinSenal ? Promise.reject(new Error('red')) : bien(cuerpo.accion === 'bases' ? basesHoy : SI); } });
  await espera();
  const alAbrir = m.pedidos.length;
  abiertaSinSenal = false;
  m.w.dispatchEvent(new m.w.Event('online'));
  await espera();
  verificar('al volver la señal no pide nada por su cuenta', m.pedidos.length === alAbrir && m.doc.getElementById('basesCapita').hidden === true,
    JSON.stringify(m.pedidos));
  const campoSinSenal = m.doc.getElementById('documentoCapita');
  campoSinSenal.dispatchEvent(new m.w.Event('focus'));
  campoSinSenal.dispatchEvent(new m.w.Event('focus'));
  await espera();
  verificar('  las bases que faltaban se piden una vez, cuando la persona va a consultar',
    m.pedidos.length === alAbrir + 1 && m.pedidos[alAbrir].cuerpo.accion === 'bases' && m.doc.querySelectorAll('.capita-base').length === 6);
  campoSinSenal.dispatchEvent(new m.w.Event('focus'));
  await espera();
  verificar('  y con las bases ya a la vista no se vuelven a pedir', m.pedidos.length === alAbrir + 1);

  m = montar({ permiso: false, responder: function () { throw new Error('no debía pedir nada'); } });
  verificar('sin el permiso, el panel no se muestra ni se consulta', m.doc.getElementById('panelCapita').hidden === true && m.pedidos.length === 0);
  verificar('la aplicación instalada lleva capita.js', /'\/capita\.js'/.test(fs.readFileSync(path.join(RAIZ, 'sw.js'), 'utf8')) && /src="capita\.js"/.test(html));

  console.log('\nPasadas: ' + pasadas + '   Fallidas: ' + fallidas);
  process.exit(fallidas > 0 ? 1 : 0);
})().catch(function (error) {
  console.error(error);
  process.exit(1);
});
