/* =========================================================================
   Pruebas — bd/capita_automatica.js (RN-231): qué se carga solo y qué no
   -------------------------------------------------------------------------
   Sin base de datos ni correo, con personas inventadas.
       node pruebas/capita_automatica.test.js
   ========================================================================= */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const RAIZ = path.join(__dirname, '..');
const a = require(path.join(RAIZ, 'bd', 'capita_automatica.js'));
const { crearLibro } = require(path.join(RAIZ, 'api', '_xlsx.js'));

let pasadas = 0;
let fallidas = 0;
function verificar(nombre, condicion, detalle) {
  if (condicion) { pasadas++; console.log('  OK   ' + nombre); }
  else { fallidas++; console.log('  FALLA ' + nombre + (detalle ? '  -> ' + detalle : '')); }
}

console.log('\n=== 1. El mes ===');
[
  ['SOS RED DE SALUD DE LADERA NOV 2026.xlsx', '2026-11'], ['SOS RED DE SALUD DE LADERA SEPT 2026.xlsx', '2026-09'],
  ['287-2026_RED DE SALUD LA LADERA_OCTUBRE_2026.xlsx', '2026-10'], ['13326_10_26.zip', '2026-10'],
  ['MALLAMAS CONTRIBUTIVO NOVIEMBRE 2026 ESE LADERA.xlsx', '2026-11'], ['SOS_2026-11.xlsx', '2026-11'],
  ['BASE NOV2026.csv', '2026-11'], ['Emssanar BD_ESE_LADERA_2026.xlsx', null], ['BASE ENE A MAR 2026.xlsx', null],
  ['base de diciembre', '2026-12'], ['', null]
].forEach(function (x) { const m = a.mesDeTexto(x[0], '2026-11-24'); verificar('«' + x[0] + '» → ' + x[1], m === x[1], String(m)); });
verificar('diciembre sin año que llega en enero es del año anterior', a.mesDeTexto('base diciembre', '2027-01-05') === '2026-12');
let m = a.determinarMes(['BD_ESE_LADERA_2026.xlsx'], 'BASE', '2026-11-24');
verificar('sin mes en el nombre ni en el asunto: el de llegada, y se dice', m.mes === '2026-11' && m.deducido);
m = a.determinarMes(['BD_ESE_LADERA_2026.xlsx'], 'RE: base de octubre', '2026-11-24');
verificar('un hilo viejo no fecha la base: se revisa', m.mes === null && /2026-10/.test(m.problema));
m = a.determinarMes(['base nov 2026.xlsx'], 'RE: base de octubre', '2026-11-24');
verificar('el nombre del archivo manda sobre el asunto', m.mes === '2026-11' && !m.deducido);
verificar('zip y archivo con meses distintos: se revisa', a.determinarMes(['base oct 2026.txt', '13326_11_26.zip'], '', '2026-11-24').mes === null);
verificar('el mes anterior a enero', a.mesAnterior('2027-01') === '2026-12' && a.mesAnterior('2026-11') === '2026-10');

console.log('\n=== 2. Remitente y régimen ===');
verificar('correo exacto y dominio, sin importar mayúsculas', a.remitenteAutorizado('Ana@EPS.com', ['ana@eps.com']) && a.remitenteAutorizado('x@eps.com', ['@EPS.com']));
verificar('ni subdominios, ni parecidos, ni la lista vacía', !a.remitenteAutorizado('x@malo.eps.com', ['@eps.com']) &&
  !a.remitenteAutorizado('x@otraeps.com', ['@eps.com']) && !a.remitenteAutorizado('x@eps.com.co', ['@eps.com']) &&
  !a.remitenteAutorizado('x@eps.com', []) && !a.remitenteAutorizado('', ['@']) && !a.remitenteAutorizado('a@b@eps.com', ['@eps.com']));
verificar('el régimen del nombre', a.regimenDelNombre('X CONTRIBUTIVO') === 'C' && a.regimenDelNombre('x subsidiado') === 'S' &&
  a.regimenDelNombre('subsidiado y contributivo') === null);

console.log('\n=== 3. Reconocer por las columnas ===');
const sos = ['cdgo_tpo_idntfccn_afldo', 'nmro_idntfccn_afldo', 'DescripcionIPS', 'fn_vgnca_bnfcro', 'Periodo', 'regimen'];
const libro = function (titulos, filas) {
  return crearLibro({ hojas: [{ nombre: 'H', columnas: titulos.map(function (t) { return { titulo: t }; }), filas: filas || [] }] });
};
verificar('SOS, con cualquier nombre', a.reconocer('cualquiera.xlsx', libro(sos)) === 'SOS');
verificar('otro Excel con documentos no es una base', a.reconocer('INFORME.xlsx', libro(['TipoIdentificacion', 'NumeroIdentificacion', 'Nombre'])) === null);
verificar('Nueva EPS en texto', a.reconocer('13326.TXT', Buffer.from('IPT_RAZONSOC|AFI_TID_CODIGO|AFI_IDENTIFIC|AFI_ESAF_ESTADO_\n')) === 'NUEVA_EPS');
verificar('un programa no se mira', a.reconocer('SOS.exe', Buffer.from('x')) === null);

console.log('\n=== 4. Controles ===');
const personas = function (n) { return Array.from({ length: n }, function (_, i) { return { tipo: 'CC', numero: String(1000000 + i), novedad: null }; }); };
const vig = [{ eapb: 'SOS', regimen: 'S', mes: '2026-11', personas: 1000, archivo: 'SOS_2026-11.xlsx' },
  { eapb: 'SOS', regimen: 'C', mes: '2026-11', personas: 100, archivo: 'SOS_2026-11.xlsx' }];
const lim = { caidaMaxima: 0.2, aumentoMaximo: 0.35 };
const mot = function (b) { return a.motivosParaRevisar(Object.assign({ eapb: 'SOS', mes: '2026-12', regimen: null }, b), vig, lim, '2026-12'); };
verificar('una base normal del mes siguiente pasa', mot({ porRegimen: { S: personas(950), C: personas(104) } }).length === 0);
verificar('muchas menos: se revisa', /950|500/.test(mot({ porRegimen: { S: personas(500), C: personas(100) } }).join()));
verificar('muchas más: se revisa', mot({ porRegimen: { S: personas(2000), C: personas(100) } }).length === 1);
verificar('falta el régimen que venía en el mismo archivo: se revisa', /contributivo/.test(mot({ porRegimen: { S: personas(1000) } }).join()));
verificar('si el archivo dice ser de un solo régimen, no', mot({ regimen: 'S', porRegimen: { S: personas(1000) } }).length === 0);
verificar('más vieja que la cargada, futura o vacía: se revisa', mot({ mes: '2026-10', porRegimen: { S: personas(1000), C: personas(100) } }).length >= 2 &&
  mot({ mes: '2027-01', porRegimen: { S: personas(1000), C: personas(100) } }).length === 1 && mot({ porRegimen: {} }).length >= 1);
verificar('la primera de una EAPB pasa', a.motivosParaRevisar({ eapb: 'AIC', mes: '2026-12', porRegimen: { S: personas(5) } }, vig, lim, '2026-12').length === 0);
verificar('el registro no deja fórmulas para Excel', a.celda('=cmd()') === '"\'=cmd()"' && a.celda('a;b"c') === '"a b""c"');

(async function () {
  console.log('\n=== 5. El proceso ===');
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'capauto-'));
  const R = path.join(carpeta, '_AUTOMATICO');
  const tabla = vig.map(function (v) { return Object.assign({ huella: 'x' }, v); });
  let inserciones = 0;
  const cliente = { query: async function (sql, p) {
    if (/to_regclass/.test(sql)) return { rows: [{ hay: true }] };
    if (/FOR UPDATE/.test(sql)) return { rows: [] };
    if (/INSERT INTO cap\.base/.test(sql)) {
      inserciones++; cliente.n = 0;
      const i = tabla.findIndex(function (v) { return v.eapb === p[0] && v.regimen === p[1]; });
      if (i >= 0) tabla.splice(i, 1);
      tabla.push({ eapb: p[0], regimen: p[1], mes: p[2], archivo: p[3], huella: p[4], personas: p[5] });
      return { rows: [{ id: 1 }] };
    }
    if (/INSERT INTO cap\.afiliado/.test(sql)) { cliente.n += p[1].length; return { rows: [] }; }
    if (/count\(\*\) AS n/.test(sql)) return { rows: [{ n: cliente.n }] };
    if (/FROM cap\.base/.test(sql)) return { rows: tabla.slice() };
    return { rows: [] };
  } };
  const filasSos = function (s, c) {
    return Array.from({ length: s + c }, function (_, i) { return ['CC', String(2000000 + i), 'RED DE SALUD DE LADERA', '99991231', '202612', i < s ? 'S' : 'C']; });
  };
  const poner = function (donde, nombre, buffer, datos) {
    fs.mkdirSync(path.join(R, donde), { recursive: true });
    fs.writeFileSync(path.join(R, donde, nombre), buffer);
    if (datos) fs.writeFileSync(path.join(R, donde, nombre + '.datos.json'), JSON.stringify(datos));
  };
  const config = { carpeta: carpeta, remitentes: ['@eps.com'], caidaMaxima: 0.2, aumentoMaximo: 0.35 };
  const ahora = new Date(2026, 11, 10, 9, 0);
  const correr = function (cargar) { return a.procesar(cliente, config, { cargar: cargar, ahora: ahora }); };
  const buena = libro(sos, filasSos(980, 101));
  const deEps = { remitente: 'x@eps.com', asunto: 'base', nombre: 'SOS DIC 2026.xlsx', recibido: '2026-12-09' };

  poner('correo', 'a.xlsx', buena, deEps);
  let s = await correr(false);
  verificar('ensayo: dice qué haría y no escribe', s[0].resultado === 'se cargaría' && inserciones === 0 && fs.existsSync(path.join(R, 'correo', 'a.xlsx')));
  s = await correr(true);
  verificar('la carga, la archiva con su nombre y limpia la entrada', s[0].resultado === 'cargada' && inserciones === 2 &&
    fs.existsSync(path.join(carpeta, 'SOS', 'SOS_2026-12.xlsx')) && fs.readdirSync(path.join(R, 'correo')).length === 0, JSON.stringify(s));
  poner('correo', 'a.xlsx', buena, deEps);
  s = await correr(true);
  verificar('la misma otra vez no se vuelve a cargar', s[0].resultado === 'ya estaba' && inserciones === 2);
  poner('correo', 'b.xlsx', libro(sos, filasSos(990, 102)), deEps);
  s = await correr(true);
  verificar('una corregida del mismo mes la reemplaza, y la anterior se conserva con otro nombre', s[0].resultado === 'cargada' &&
    fs.readdirSync(path.join(carpeta, 'SOS')).length === 2 && fs.readdirSync(path.join(carpeta, 'SOS')).some(function (f) { return /_reemplazada_/.test(f); }));
  poner('correo', 'c.xlsx', libro(sos, filasSos(985, 101)), Object.assign({}, deEps, { remitente: 'x@otro.com' }));
  poner('correo', 'd.xlsx', libro(sos, filasSos(10, 2)), deEps);
  poner('correo', 'sin_datos.xlsx', libro(sos, filasSos(985, 103)));
  poner('entrada', 'SOS DIC 2026.zip', Buffer.from('esto no es un zip'));
  const antes = inserciones;
  s = await correr(true);
  verificar('remitente ajeno, base cortada, adjunto sin remitente y zip dañado: ninguno se carga y quedan por revisar con su motivo',
    inserciones === antes && s.length === 4 && s.every(function (x) { return x.resultado === 'por revisar'; }) &&
    fs.readdirSync(path.join(R, 'por_revisar')).filter(function (f) { return /\.txt$/.test(f); }).length === 4, JSON.stringify(s));
  poner('correo', 'e.xlsx', libro(['A', 'B'], [['1', '2']]), deEps);
  poner('entrada', 'f.xlsx', libro(['A', 'B'], [['1', '2']]));
  s = await correr(true);
  verificar('lo que no es una base se descarta si vino del correo; lo puesto a mano no se borra',
    s.some(function (x) { return x.resultado === 'descartado'; }) && s.some(function (x) { return x.resultado === 'por revisar'; }));
  const registro = fs.readFileSync(path.join(R, 'registro.csv'), 'utf8');
  verificar('el registro lleva cuentas, nunca documentos', /cargada/.test(registro) && !/200\d{4}/.test(registro));
  const bajadas = path.join(carpeta, 'Descargas');
  fs.mkdirSync(bajadas);
  const bajar = function (nombre, buffer, sitio) {
    const ruta = path.join(bajadas, nombre);
    fs.writeFileSync(ruta, buffer);
    if (sitio && process.platform === 'win32') fs.writeFileSync(ruta + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=https://' + sitio + '/x\r\n');
    fs.utimesSync(ruta, new Date(2026, 11, 9), new Date(2026, 11, 9));
  };
  config.descargas = bajadas; config.sitios = ['outlook.cloud.microsoft']; config.desde = '2026-12-01';
  bajar('SOS DIC.xlsx', libro(sos, filasSos(1000, 100)), 'outlook.cloud.microsoft');
  bajar('SOS DIC otra.xlsx', libro(sos, filasSos(1001, 100)), 'outlook.cloud.microsoft.malo.com');
  bajar('personal.xlsx', libro(['A', 'B', 'C'], filasSos(900, 1).map(function (f) { return f.slice(0, 3); })), 'outlook.cloud.microsoft');
  if (process.platform === 'win32') {
    const antesDeBajar = inserciones;
    s = await correr(true);
    verificar('Descargas: carga la de un sitio autorizado, deja por revisar la de otro y calla lo demás',
      inserciones === antesDeBajar + 2 && s.map(function (x) { return x.resultado; }).sort().join() === 'cargada,por revisar', JSON.stringify(s));
    verificar('Descargas sólo se lee: los tres archivos siguen ahí', fs.readdirSync(bajadas).length === 3);
    verificar('y no se vuelven a mirar', (await correr(true)).length === 0);
  }
  verificar('sin nada pendiente no hace nada', (await correr(true)).length === 0);
  fs.rmSync(carpeta, { recursive: true, force: true });

  console.log('\nPasadas: ' + pasadas + '   Fallidas: ' + fallidas);
  process.exit(fallidas > 0 ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
