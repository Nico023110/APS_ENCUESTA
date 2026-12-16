/* =========================================================================
   Encuesta_APS — Fichas en Excel para todos los roles, acotadas por EBS
   -------------------------------------------------------------------------
   Desde 2026-12-16 todos los roles tienen «fichas.excel»: quien ve todas las
   fichas baja todas; el personal asistencial, sólo las de su EBS y los que
   apoya (RN-224.3). El plano SI-APS sigue pidiendo «reporte.generar».
   Sin base: el pool, la sesión y la lectura de fichas son falsos.
   ========================================================================= */

'use strict';

const path = require('path');
const RAIZ = path.join(__dirname, '..');
const roles = require(path.join(RAIZ, 'roles.js'));

let pasadas = 0;
let fallidas = 0;
function verificar(nombre, condicion, detalle) {
  if (condicion) { pasadas++; console.log('  OK   ' + nombre); }
  else { fallidas++; console.log('  FALLA ' + nombre + (detalle !== undefined ? '  -> ' + detalle : '')); }
}

function sustituir(relativa, exportaciones) {
  const ruta = require.resolve(path.join(RAIZ, relativa));
  require.cache[ruta] = { id: ruta, filename: ruta, loaded: true, exports: exportaciones };
}

let consultaFichas = null;
let auditoria = null;
let fichasEnBase = [];
let permisoPedido = null;
let usuario = null;
let libroPedido = null;

const cliente = {
  query: async function (sql, parametros) {
    if (/SELECT id FROM aps\.ficha/.test(sql)) {
      consultaFichas = { sql: sql, parametros: parametros };
      const equipos = parametros[2];
      return { rows: fichasEnBase.filter(function (f) { return equipos === null || equipos.indexOf(f.equipo) !== -1; }) };
    }
    if (/INSERT INTO aud\.evento/.test(sql)) { auditoria = JSON.parse(parametros[0]); return { rows: [] }; }
    throw new Error('consulta fuera de la prueba: ' + sql.slice(0, 60));
  },
  release: function () {}
};

sustituir('api/_db.js', { obtenerPool: function () { return { connect: async function () { return cliente; } }; } });
sustituir('api/_auth.js', {
  requerirSesion: async function (req, res, opciones) {
    permisoPedido = opciones.permiso;
    if (!roles.puede(usuario.rol, opciones.permiso)) { res.status(403).json({ error: 'Sin permiso' }); return null; }
    return usuario;
  }
});
sustituir('api/_ficha_completa.js', {
  leerFichasCompletas: async function (c, ids) { return ids.map(function (id) { return { id: id }; }); },
  nombresDeAcciones: async function () { return {}; }
});
sustituir('api/_excel_fichas.js', {
  construirExcel: function (opciones) {
    libroPedido = opciones;
    return { nombreArchivo: 'Fichas.xlsx', contenido: Buffer.from('PK'), totales: { fichas: opciones.fichas.length, personas: 0 } };
  }
});

const manejador = require(path.join(RAIZ, 'api', 'reporte_sispro.js'));

function respuestaFalsa() {
  const r = { statusCode: 200, cabeceras: {}, cuerpo: null };
  r.setHeader = function (k, v) { r.cabeceras[k] = v; };
  r.status = function (c) { r.statusCode = c; return r; };
  r.json = function (o) { r.cuerpo = o; return r; };
  r.end = function (b) { r.cuerpo = b; return r; };
  return r;
}

async function pedir(u, formato) {
  usuario = u;
  consultaFichas = null; auditoria = null; permisoPedido = null; libroPedido = null;
  const res = respuestaFalsa();
  await manejador({ method: 'POST', body: { desde: '2026-11-01', hasta: '2026-11-30', formato: formato } }, res);
  return res;
}

async function principal() {
  console.log('\n=== 1. Permisos ===');
  const todos = ['auxiliar_enfermeria', 'gestor_comunitario', 'enfermeria', 'medicina', 'psicologia', 'trabajo_social', 'otro',
    'coordinador_ebs', 'lider_ebs', 'administrador', 'maestro'];
  verificar('todos los roles tienen fichas.excel', todos.every(function (r) { return roles.puede(r, 'fichas.excel'); }),
    todos.filter(function (r) { return !roles.puede(r, 'fichas.excel'); }).join(', '));
  verificar('el plano sigue sin estar en el personal asistencial',
    ['auxiliar_enfermeria', 'enfermeria', 'medicina'].every(function (r) { return !roles.puede(r, 'reporte.generar'); }));

  fichasEnBase = [{ id: 1, equipo: 25 }, { id: 2, equipo: 30 }, { id: 3, equipo: 41 }];

  console.log('\n=== 2. Personal asistencial: sólo su EBS y los que apoya ===');
  const auxiliar = { rol: 'auxiliar_enfermeria', funcionarioId: 851, equipoSaludId: 25, equipoCodigo: 'EBS025',
    equiposApoyo: [], equiposApoyoCodigos: [], nombre: 'Prueba' };
  let r = await pedir(auxiliar, 'excel');
  verificar('pide el permiso fichas.excel', permisoPedido === 'fichas.excel', permisoPedido);
  verificar('responde el libro (200)', r.statusCode === 200 && Buffer.isBuffer(r.cuerpo), r.statusCode + ' ' + JSON.stringify(r.cuerpo));
  verificar('la consulta filtra por sus EBS', consultaFichas && /equipo_salud_id = ANY/.test(consultaFichas.sql) &&
    JSON.stringify(consultaFichas.parametros[2]) === '[25]', consultaFichas && JSON.stringify(consultaFichas.parametros));
  verificar('sólo trae la ficha de su EBS', libroPedido && libroPedido.fichas.length === 1 && libroPedido.fichas[0].id === '1',
    libroPedido && JSON.stringify(libroPedido.fichas));
  verificar('el libro y la auditoría dicen el EBS', JSON.stringify(libroPedido.equipos) === '["EBS025"]' &&
    JSON.stringify(auditoria.equipos) === '["EBS025"]', JSON.stringify(auditoria));

  const apoyo = { rol: 'psicologia', funcionarioId: 900, equipoSaludId: null, equipoCodigo: null,
    equiposApoyo: [30, 41], equiposApoyoCodigos: ['EBS030', 'EBS041'], nombre: 'Apoyo' };
  r = await pedir(apoyo, 'excel');
  verificar('quien apoya a varios EBS baja los de cada uno', r.statusCode === 200 && libroPedido.fichas.length === 2 &&
    JSON.stringify(libroPedido.equipos) === '["EBS030","EBS041"]', JSON.stringify(libroPedido && libroPedido.equipos));

  const sinEquipo = { rol: 'enfermeria', funcionarioId: 901, equipoSaludId: null, equipoCodigo: null,
    equiposApoyo: [], equiposApoyoCodigos: [], nombre: 'Sin EBS' };
  r = await pedir(sinEquipo, 'excel');
  verificar('sin EBS asignado: 403 y no consulta fichas', r.statusCode === 403 && consultaFichas === null, r.statusCode);

  fichasEnBase = [{ id: 2, equipo: 30 }];
  r = await pedir(auxiliar, 'excel');
  verificar('sin fichas de su EBS: 404 que lo nombra', r.statusCode === 404 && /EBS025/.test(r.cuerpo.error), JSON.stringify(r.cuerpo));
  fichasEnBase = [{ id: 1, equipo: 25 }, { id: 2, equipo: 30 }, { id: 3, equipo: 41 }];

  r = await pedir(auxiliar, 'archivo');
  verificar('el plano SI-APS le sigue cerrado (403, reporte.generar)', r.statusCode === 403 && permisoPedido === 'reporte.generar', r.statusCode);
  r = await pedir(auxiliar, 'resumen');
  verificar('y su resumen también', r.statusCode === 403 && permisoPedido === 'reporte.generar', r.statusCode);

  console.log('\n=== 3. Quien ve todas las fichas: todas ===');
  const lider = { rol: 'lider_ebs', funcionarioId: 5, equipoSaludId: null, equipoCodigo: null, equiposApoyo: [], equiposApoyoCodigos: [], nombre: 'Líder' };
  r = await pedir(lider, 'excel');
  verificar('la coordinación baja todas las fichas', r.statusCode === 200 && libroPedido.fichas.length === 3 &&
    consultaFichas.parametros[2] === null && libroPedido.equipos === null && auditoria.equipos === 'todos', JSON.stringify(auditoria));
  const maestro = { rol: 'maestro', funcionarioId: 1, equipoSaludId: 25, equipoCodigo: 'EBS025', equiposApoyo: [], equiposApoyoCodigos: [], nombre: 'Maestro' };
  r = await pedir(maestro, 'excel');
  verificar('el maestro también, aunque tenga EBS', r.statusCode === 200 && libroPedido.fichas.length === 3);

  console.log('\n---------------------------------------------');
  console.log('Pasadas: ' + pasadas + '   Fallidas: ' + fallidas);
  process.exit(fallidas === 0 ? 0 : 1);
}

principal().catch(function (error) { console.error(error); process.exit(1); });
