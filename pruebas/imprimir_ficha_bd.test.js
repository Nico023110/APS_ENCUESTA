/* =========================================================================
   La ficha impresa, contra la base y el servidor (RN-232)
   -------------------------------------------------------------------------
   Requiere el servidor arriba. Escribe fichas, usuarios y personas de prueba,
   así que sólo corre contra la copia local; con otra base se omite:

       PUERTO=5176 npm run dev:local                                   (aparte)
       PUERTO=5176 node -r ./bd/base_local.js pruebas/imprimir_ficha_bd.test.js

   Guarda las dos fichas inventadas, las pide para imprimir con cada rol, mira
   la auditoría, comprueba que lo que llega es lo que se guardó y lo borra todo
   al final.
   ========================================================================= */

'use strict';

require('dotenv').config({ path: ['.env.local', '.env'] });

const path = require('path');
const { Client } = require('pg');
const RAIZ = path.join(__dirname, '..');
const { opcionesConexion } = require(RAIZ + '/api/_db');
const { asegurarUsuarioDePrueba, iniciarSesionDePrueba } = require('./_sesion_prueba');
const { fichaCompleta, fichaIncompleta, limpiarFichasFicticias } = require('./_ficha_ficticia');

const cadena = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const host = (function () { try { return new URL(cadena).hostname; } catch (error) { return ''; } })();
if (host !== 'localhost' && host !== '127.0.0.1') {
  console.log('Omitida: crea fichas de prueba y la base no es la copia local (' + (host || 'sin definir') + ').');
  process.exit(0);
}

const BASE = 'http://localhost:' + (process.env.PUERTO || 5173);
let pasadas = 0, fallidas = 0;
function verificar(nombre, condicion, detalle) {
  if (condicion) { pasadas++; console.log('  OK   ' + nombre); }
  else { fallidas++; console.log('  FALLA ' + nombre + (detalle !== undefined ? '  -> ' + String(detalle).slice(0, 400) : '')); }
}

/* Las cuentas que no son las de siempre; quedan inactivas al terminar. */
const OTROS = {
  auxiliar: { documento: '1144099031', nombre: 'Prueba Auxiliar', rol: 'auxiliar_enfermeria', equipo: 'EBS12' },
  otroEquipo: { documento: '1144099032', nombre: 'Prueba Otro Equipo', rol: 'enfermeria', equipo: 'EBS13' },
  lider: { documento: '1144099023', nombre: 'Prueba Líder de zona', rol: 'lider_ebs', equipo: null }
};

async function principal() {
  const cliente = new Client(opcionesConexion(cadena));
  await cliente.connect();
  const base = (await cliente.query('SELECT current_database() AS b')).rows[0].b;
  if (base !== 'aps_encuesta') throw new Error('Base inesperada: ' + base);

  const pedir = async function (sesion, cuerpo, extra) {
    const r = await fetch(BASE + '/api/ficha_completa', Object.assign({ method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, sesion.cabeceras), body: JSON.stringify(cuerpo) }, extra || {}));
    return { estado: r.status, cuerpo: await r.json().catch(function () { return {}; }), cabeceras: r.headers };
  };

  try {
    await limpiarFichasFicticias(cliente);
    await asegurarUsuarioDePrueba(cliente);
    for (const u of Object.values(OTROS)) await asegurarUsuarioDePrueba(cliente, u);
    const sesion = await iniciarSesionDePrueba(BASE);
    const sesiones = {};
    for (const n of Object.keys(OTROS)) sesiones[n] = await iniciarSesionDePrueba(BASE, OTROS[n]);

    console.log('\n=== Guardar las dos fichas ===');
    for (const ficha of [fichaCompleta(), fichaIncompleta()]) {
      const r = await fetch(BASE + '/api/guardar_encuesta', { method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, sesion.cabeceras), body: JSON.stringify(ficha) });
      verificar('Se guarda ' + ficha.codigoFicha, r.status === 200, JSON.stringify(await r.json().catch(function () { return {}; })));
    }
    const completa = fichaCompleta();
    const CODIGO = completa.codigoFicha;

    console.log('\n=== Quién la recibe ===');
    const r = await pedir(sesion, { accion: 'imprimir', codigo: CODIGO });
    verificar('Quien la diligenció', r.estado === 200 && r.cabeceras.get('cache-control') === 'no-store', r.estado);
    verificar('El líder de zona', (await pedir(sesiones.lider, { accion: 'imprimir', codigo: CODIGO })).estado === 200);
    const auxiliar = await pedir(sesiones.auxiliar, { accion: 'imprimir', codigo: CODIGO });
    verificar('La auxiliar del equipo que no la diligenció, no: 403 y sin datos', auxiliar.estado === 403 && !auxiliar.cuerpo.encuesta, auxiliar.estado);
    const ajeno = await pedir(sesiones.otroEquipo, { accion: 'imprimir', codigo: CODIGO });
    verificar('Otro equipo: para él no existe', ajeno.estado === 404 && !ajeno.cuerpo.encuesta, ajeno.estado);
    verificar('Sin sesión: 401', (await pedir({ cabeceras: { 'X-Requested-With': 'fetch' } }, { accion: 'imprimir', codigo: CODIGO })).estado === 401);
    const sinMarca = await pedir({ cabeceras: { Cookie: sesion.cabeceras.Cookie } }, { accion: 'imprimir', codigo: CODIGO });
    verificar('Con la cookie pero sin la marca anti-CSRF: se rechaza', sinMarca.estado === 403 || sinMarca.estado === 400 || sinMarca.estado === 401, sinMarca.estado);

    const accesos = (await cliente.query(`
      SELECT fu.numero_id, a.grupo_dato FROM aud.acceso_sensible a
        JOIN aps.ficha f ON f.id = a.ficha_id JOIN aps.funcionario fu ON fu.id = a.funcionario_id
       WHERE f.codigo = $1 AND a.grupo_dato = 'impresion' ORDER BY a.id`, [CODIGO])).rows;
    verificar('La auditoría tiene las dos impresiones, y sólo esas', accesos.map(function (a) { return a.numero_id; }).join(',') ===
      sesion.usuario.documento + ',' + OTROS.lider.documento, JSON.stringify(accesos));

    console.log('\n=== Lo que llega ===');
    const e = r.cuerpo.encuesta;
    const imp = r.cuerpo.impresion;
    verificar('Tres familias y ocho personas, en su orden', e.familias.map(function (f) { return f.integrantes.map(function (i) { return i.primerNombre; }).join('+'); }).join(' / ') ===
      completa.familias.map(function (f) { return f.integrantes.map(function (i) { return i.primerNombre; }).join('+'); }).join(' / '));
    verificar('Los códigos que asigna la base: vivienda, NUV, familia y CF', /^T48MT01H\d+$/.test(e.idHogar) && /^NUV\d+$/.test(e.nuv) &&
      e.familias.every(function (f) { return f.idFamilia.indexOf(e.idHogar) === 0 && /^CF\d{3}$/.test(f.codigoCf); }));
    verificar('Responsable con su nombre, estado y hacinamiento', imp.responsable === 'Prueba Enfermería' && imp.estado === 'cerrada' && imp.hacinamiento === true, JSON.stringify(imp));
    verificar('El nombre de cada acción, del catálogo', Boolean(imp.acciones['NC-AMB-07'] && imp.acciones['890201'] && imp.acciones['NC-GES-06']), JSON.stringify(imp.acciones));
    verificar('Planes de la vivienda, la familia y la persona, con sus seguimientos',
      e.planVivienda.acciones.length === 1 && e.familias[0].planFamilia.seguimientos.length === 1 &&
      e.familias[0].integrantes[0].planPersona.acciones.length === 2 && e.familias[0].integrantes[0].planPersona.seguimientos[0].seg1Estado === 'NC');
    const consecutivo = (await cliente.query('SELECT consecutivo_sispro FROM aps.hogar WHERE codigo = $1', [e.idHogar])).rows[0].consecutivo_sispro;
    const enElPlano = '76UZPE00676001T48MT01H' + String(consecutivo).padStart(4, '0');
    verificar('El código del archivo plano: el de la vivienda (123) y el de cada familia (124)',
      imp.codigosPlano.vivienda === enElPlano &&
      imp.codigosPlano.familias.join(',') === [1, 2, 3].map(function (n) { return enElPlano + 'F000' + n; }).join(','),
      JSON.stringify(imp.codigosPlano) + ' / ' + enElPlano);
    const incompleta = await pedir(sesion, { accion: 'imprimir', codigo: fichaIncompleta().codigoFicha });
    verificar('La incompleta llega con su estado y su motivo', incompleta.estado === 200 && incompleta.cuerpo.impresion.estado === 'incompleta_causa_externa' &&
      incompleta.cuerpo.encuesta.visitaIncompleta === true && /tuvo que salir/.test(incompleta.cuerpo.encuesta.motivoVisitaIncompleta));
    verificar('Un código inventado: 404', (await pedir(sesiones.lider, { accion: 'imprimir', codigo: "x' OR '1'='1" })).estado === 404);
  } finally {
    await limpiarFichasFicticias(cliente);
    await cliente.query('UPDATE aps.usuario SET activo = false WHERE documento = ANY($1)', [[OTROS.auxiliar.documento, OTROS.otroEquipo.documento]]);
    await cliente.end();
  }
  console.log('\n---------------------------------------------');
  console.log('Pasadas: ' + pasadas + '   Fallidas: ' + fallidas);
  process.exitCode = fallidas > 0 ? 1 : 0;
}

principal().catch(function (error) { console.error(error); process.exitCode = 1; });
