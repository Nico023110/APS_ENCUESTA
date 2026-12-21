/* =========================================================================
   Pruebas — Población por EAPB en Inicio (RN-234)
   -------------------------------------------------------------------------
   Sin base de datos, con cifras inventadas:
     1. api/_poblacion_capitada.js (resumirPorEapb, consultarPorEapb): agrupa
        por entidad, decide qué es «no capita» y qué está «por confirmar»
        según las bases que hay, y no saca documentos de la base.
     2. api/poblacion_capitada.js (acción por_eapb): cada rol cuenta sólo las
        fichas que ve (RN-224.3), y quien no ve fichas no recibe nada.
     3. poblacion_eapb.js en jsdom: el panel, la barra partida, la leyenda,
        «Ver las N EAPB», la tabla, sin internet, con error, en segundo plano
        y que lo que llega se pinta como texto.
       node pruebas/poblacion_eapb.test.js
   ========================================================================= */

'use strict';

const fs = require('fs');
const path = require('path');
const Module = require('module');
const { JSDOM } = require('jsdom');

const RAIZ = path.join(__dirname, '..');
const api = require(path.join(RAIZ, 'api', '_poblacion_capitada.js'));
const roles = require(path.join(RAIZ, 'roles.js'));

let pasadas = 0;
let fallidas = 0;
function verificar(nombre, condicion, detalle) {
  if (condicion) { pasadas++; console.log('  OK   ' + nombre); }
  else { fallidas++; console.log('  FALLA ' + nombre + (detalle !== undefined ? '  -> ' + detalle : '')); }
}

const b = function (eapb, regimen, mes) { return { eapb: eapb, regimen: regimen, mes: mes, mes_actual: '2026-11' }; };
/* Emssanar completa, SOS sólo el contributivo y, de Mallamas (que no es
   obligatoria), el contributivo; faltan Nueva EPS, Coosalud y Asmet Salud.
   De AIC, que tampoco es obligatoria, no hay base. */
const NOVIEMBRE = [b('EMSSANAR', 'C', '2026-11'), b('EMSSANAR', 'S', '2026-11'), b('MALLAMAS', 'C', '2026-11'),
  b('SOS', 'C', '2026-11')];

const f = function (nit, nombre, regimen, personas, capitan) {
  return { nit: nit, nombre: nombre, regimen: regimen, personas: personas, capitan: capitan };
};
/* Lo que contaría SQL_POR_EAPB: por NIT y régimen. */
const FILAS = [
  f('814000337', 'EMSSANAR - ASOCIACION…', 'subsidiado', 200, 170),
  f('814000337', 'EMSSANAR - ASOCIACION…', 'contributivo', 20, 15),
  f('900226715', 'COOSALUD EPS S.A.', 'subsidiado', 150, 4),
  f('800249241', 'COOSALUD ESS EPS-S', 'subsidiado', 10, 0),
  f('805001157', 'EPS SERVICIO OCCIDENTAL DE SALUD S.A. - SOS', 'contributivo', 5, 3),
  f('805001157', 'EPS SERVICIO OCCIDENTAL DE SALUD S.A. - SOS', 'subsidiado', 8, 2),
  f('800088702', 'EPS SURAMERICANA S.A.', 'contributivo', 90, 2),
  f('830074184', 'SALUD VIDA EPS', 'contributivo', 2, 0),
  f('830074185', 'SALUD VIDA EPS', 'subsidiado', 1, 0),
  f('891080005', 'CAJA DE COMPENSACION FAMILIAR DE CORDOBA', 'subsidiado', 1, 0),
  f('999999999', 'ENTIDAD NUEVA S.A.S - CON GUION', 'subsidiado', 1, 0),
  f(null, null, 'no_afiliado', 12, 1)
];

(async function () {
  /* ---------------------------------------------------------------- */
  console.log('\n=== 1. Contar por EAPB ===');

  const r = api.resumirPorEapb(FILAS, NOVIEMBRE);
  const de = function (nombre) { return r.eapbs.find(function (e) { return e.nombre === nombre; }); };
  verificar('suma todas las personas y las que capitan', r.personas === 500 && r.capitan === 197, r.personas + ' / ' + r.capitan);
  verificar('cada persona queda en uno solo de los tres estados',
    r.eapbs.every(function (e) { return e.capitan + e.noCapitan + e.porConfirmar === e.personas; }) &&
    r.capitan + r.noCapitan + r.porConfirmar === r.personas);
  verificar('una EAPB con base completa: lo que no capita es «no capita»',
    de('Emssanar').personas === 220 && de('Emssanar').capitan === 185 && de('Emssanar').noCapitan === 35 &&
    de('Emssanar').porConfirmar === 0 && de('Emssanar').estado === 'con_base' && de('Emssanar').mes === '2026-11',
    JSON.stringify(de('Emssanar')));
  verificar('sin su base no se dice que no capitan: quedan por confirmar (Coosalud reúne sus dos NIT)',
    de('Coosalud').personas === 160 && de('Coosalud').capitan === 4 && de('Coosalud').noCapitan === 0 &&
    de('Coosalud').porConfirmar === 156 && de('Coosalud').estado === 'sin_base' && de('Coosalud').mes === null,
    JSON.stringify(de('Coosalud')));
  verificar('a medias: el régimen con base cuenta, el que falta queda por confirmar y se nombra',
    de('SOS').noCapitan === 2 && de('SOS').porConfirmar === 6 && de('SOS').estado === 'parcial' &&
    de('SOS').faltan.join() === 'Subsidiado', JSON.stringify(de('SOS')));
  verificar('una EAPB sin contrato de capitación: no capita, con su nombre corto',
    de('Sura').tipo === 'sin_contrato' && de('Sura').capitan === 2 && de('Sura').noCapitan === 88 && de('Sura').estado === undefined);
  verificar('dos NIT con el mismo nombre corto son una sola EAPB', de('Salud Vida') && de('Salud Vida').personas === 3);
  verificar('sin nombre corto, el del catálogo legible y sin lo que va tras el guion',
    Boolean(de('Comfacor')) && Boolean(de('Entidad Nueva S.a.s')), r.eapbs.map(function (e) { return e.nombre; }).join(' | '));
  verificar('de más a menos personas, y sin afiliación al final',
    r.eapbs[0].nombre === 'Emssanar' && r.eapbs[1].nombre === 'Coosalud' && r.eapbs[r.eapbs.length - 1].tipo === 'sin_afiliacion' &&
    r.eapbs[r.eapbs.length - 1].nombre === 'Sin afiliación' && r.eapbs[r.eapbs.length - 1].noCapitan === 11);
  verificar('el mes de las bases', r.mesBases === '2026-11');

  const todas = api.EAPB.reduce(function (lista, x) {
    return lista.concat(x.regimenes.map(function (reg) { return b(x.codigo, reg, '2026-11'); }));
  }, []);
  const completo = api.resumirPorEapb(FILAS, todas);
  verificar('con todas las bases cargadas no queda nada por confirmar', completo.porConfirmar === 0 &&
    completo.eapbs.filter(function (e) { return e.tipo === 'capitada'; }).every(function (e) { return e.estado === 'con_base'; }));
  /* Mallamas y AIC no son obligatorias: nadie de ellas queda por confirmar. */
  const MALLAMAS_AIC = [f('837000084', 'MALLAMAS - EMPRESA…', 'contributivo', 5, 3), f('837000084', 'MALLAMAS - EMPRESA…', 'subsidiado', 8, 2),
    f('817001773', 'ASOCIACION INDIGENA DEL CAUCA', 'subsidiado', 3, 1)];
  const noObligatorias = api.resumirPorEapb(MALLAMAS_AIC, NOVIEMBRE);
  const deNo = function (nombre) { return noObligatorias.eapbs.find(function (e) { return e.nombre === nombre; }); };
  verificar('Mallamas con base: lo que no aparece no capita, en los dos regímenes',
    deNo('Mallamas').tipo === 'capitada' && deNo('Mallamas').capitan === 5 && deNo('Mallamas').noCapitan === 8 &&
    deNo('Mallamas').porConfirmar === 0 && deNo('Mallamas').estado === 'con_base', JSON.stringify(deNo('Mallamas')));
  verificar('AIC sin base: cuenta como sin contrato, con su nombre, y quien aparece en otra base capita',
    deNo('AIC').tipo === 'sin_contrato' && deNo('AIC').capitan === 1 && deNo('AIC').noCapitan === 2 && deNo('AIC').porConfirmar === 0 &&
    deNo('AIC').estado === undefined && noObligatorias.porConfirmar === 0, JSON.stringify(deNo('AIC')));
  const aicConBase = api.resumirPorEapb(MALLAMAS_AIC.slice(2), [b('AIC', 'S', '2026-11')]);
  verificar('  y si llega la base de AIC, se usa', aicConBase.eapbs[0].tipo === 'capitada' && aicConBase.eapbs[0].estado === 'con_base' &&
    aicConBase.eapbs[0].noCapitan === 2, JSON.stringify(aicConBase.eapbs[0]));
  const nuevaEps = api.resumirPorEapb([f('900156264', 'NUEVA EPS', 'contributivo', 10, 3)], [b('NUEVA_EPS', 'N', '2026-11')]);
  verificar('la base sin régimen (Nueva EPS) cubre a todos sus regímenes',
    nuevaEps.eapbs[0].estado === 'con_base' && nuevaEps.eapbs[0].noCapitan === 7);
  const vacio = api.resumirPorEapb([], []);
  verificar('sin fichas ni bases no falla', vacio.personas === 0 && vacio.eapbs.length === 0 && vacio.mesBases === null);
  const raro = api.resumirPorEapb([f('814000337', 'X', 'subsidiado', '5', '9')], NOVIEMBRE);
  verificar('las cifras que llegan como texto se suman como número y nunca capitan más de las que hay',
    raro.personas === 5 && raro.capitan === 5 && raro.noCapitan === 0);

  const consultas = [];
  const bd = {
    query: async function (sql, params) {
      consultas.push({ sql: sql, params: params });
      if (/FROM cap\.base/.test(sql) && !/aps\.ficha/.test(sql)) return { rows: NOVIEMBRE };
      return { rows: FILAS };
    }
  };
  const res = await api.consultarPorEapb(bd, [12, 15]);
  const conteo = consultas.find(function (q) { return /aps\.ficha/.test(q.sql); });
  verificar('cuenta con los EBS del alcance como parámetro', conteo && JSON.stringify(conteo.params) === '[[12,15]]' && res.personas === 500,
    conteo && JSON.stringify(conteo.params));
  verificar('la base sólo devuelve cuentas: ni documentos ni nombres de personas',
    /count\(\*\)/.test(conteo.sql) && !/SELECT[^;]*\bnumero_id\b\s*(,|FROM)/.test(conteo.sql.split('SELECT CASE')[1] || '') &&
    !/primer_nombre|primer_apellido/.test(conteo.sql));
  verificar('la última visita de cada vivienda, con consentimiento, como el tablero',
    /DISTINCT ON \(f\.hogar_id\)/.test(conteo.sql) && /f\.consentimiento/.test(conteo.sql) && /DISTINCT ON \(i\.persona_id\)/.test(conteo.sql));
  verificar('la respuesta no trae documentos', !/numero|documento/i.test(JSON.stringify(res)));

  /* ---------------------------------------------------------------- */
  console.log('\n=== 2. El endpoint: cada quien con sus fichas ===');

  /* api/poblacion_capitada.js con la sesión y la base simuladas. */
  const rutaEndpoint = path.join(RAIZ, 'api', 'poblacion_capitada.js');
  function cargarEndpoint(usuario, equiposPedidos) {
    const cargaOriginal = Module._load;
    Module._load = function (pedido, padre) {
      if (pedido === './_auth') return { requerirSesion: async function () { return usuario; } };
      if (pedido === './_db') return { obtenerPool: function () { return 'pool'; } };
      if (pedido === './_poblacion_capitada') {
        return Object.assign({}, api, {
          consultarPorEapb: async function (pool, equipos) { equiposPedidos.push(equipos); return api.resumirPorEapb(FILAS, NOVIEMBRE); }
        });
      }
      return cargaOriginal.apply(this, arguments);
    };
    delete require.cache[rutaEndpoint];
    try { return require(rutaEndpoint); } finally { Module._load = cargaOriginal; }
  }
  async function llamar(usuario, cuerpo) {
    const pedidos = [];
    const endpoint = cargarEndpoint(usuario, pedidos);
    const respuesta = { codigo: 0, cuerpo: null, status: function (c) { this.codigo = c; return this; }, json: function (c) { this.cuerpo = c; return this; } };
    await endpoint({ method: 'POST', body: cuerpo }, respuesta);
    return { codigo: respuesta.codigo, cuerpo: respuesta.cuerpo, equipos: pedidos };
  }
  let r2 = await llamar({ rol: 'enfermeria', equipoSaludId: 12, equiposApoyo: [15] }, { accion: 'por_eapb' });
  verificar('el personal asistencial cuenta las fichas de su EBS y de los que apoya',
    r2.codigo === 200 && JSON.stringify(r2.equipos) === '[[12,15]]' && r2.cuerpo.alcance === 'equipo', JSON.stringify(r2.equipos));
  r2 = await llamar({ rol: 'maestro', equipoSaludId: null, equiposApoyo: [] }, { accion: 'por_eapb' });
  verificar('quien ve todas las fichas cuenta todas', r2.codigo === 200 && r2.equipos[0] === null && r2.cuerpo.alcance === 'todas');
  /* Hoy todos los roles ven alguna ficha; uno que no las viera no recibe nada. */
  r2 = await llamar({ rol: 'rol_sin_fichas' }, { accion: 'por_eapb' });
  verificar('un rol que no ve fichas no recibe nada', !roles.alcanceDeLectura('rol_sin_fichas') &&
    r2.codigo === 403 && r2.cuerpo.codigo === 'sin_permiso' && r2.equipos.length === 0);
  r2 = await llamar({ rol: 'enfermeria', equipoSaludId: 12, equiposApoyo: [] }, { accion: 'otra' });
  verificar('una acción desconocida se rechaza', r2.codigo === 400);

  /* ---------------------------------------------------------------- */
  console.log('\n=== 3. poblacion_eapb.js en la página ===');

  const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
  const bien = function (datos) { return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve(datos); } }); };
  const mal = function (status, datos) { return Promise.resolve({ ok: false, status: status, json: function () { return Promise.resolve(datos); } }); };
  const espera = function () { return new Promise(function (listo) { setTimeout(listo, 20); }); };
  const DATOS = Object.assign({ alcance: 'equipo' }, api.resumirPorEapb(FILAS, NOVIEMBRE));

  function montar(opciones) {
    const w = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/' }).window;
    const pedidos = [];
    w.SESION = { puede: function (permiso) { return opciones.permiso !== false && permiso === 'capita.consultar'; } };
    if (opciones.sinRed) Object.defineProperty(w.navigator, 'onLine', { value: false, configurable: true });
    w.fetch = function (ruta, pedido) {
      pedidos.push({ ruta: ruta, cuerpo: JSON.parse(pedido.body), metodo: pedido.method, segundoPlano: pedido.segundoPlano });
      return opciones.responder(pedidos.length);
    };
    w.eval(fs.readFileSync(path.join(RAIZ, 'poblacion_eapb.js'), 'utf8'));
    w.POBLACION_EAPB._paraPruebas.inicializar();
    const doc = w.document;
    return { w: w, doc: doc, pedidos: pedidos, panel: doc.getElementById('panelEapb'), cuerpo: doc.getElementById('cuerpoEapb') };
  }

  let m = montar({ responder: function () { return bien(DATOS); } });
  await espera();
  verificar('con el permiso, el panel se muestra en Inicio en lugar de las viviendas por territorio',
    m.panel.hidden === false && Boolean(m.panel.closest('#view-inicio')) && !m.doc.getElementById('barrasTerritorio'));
  verificar('pide por POST, en segundo plano, sólo la acción',
    m.pedidos.length === 1 && m.pedidos[0].ruta === '/api/poblacion_capitada' && m.pedidos[0].metodo === 'POST' &&
    m.pedidos[0].segundoPlano === true && JSON.stringify(m.pedidos[0].cuerpo) === '{"accion":"por_eapb"}');
  const $ = function (s) { return m.cuerpo.querySelector(s); };
  verificar('el resumen dice qué parte capita con la Red, en porcentaje y en personas',
    $('.eapb-resumen__valor').textContent === '39 %' && /capita con la Red Ladera/.test($('.eapb-resumen').textContent) &&
    /197 de 500 personas caracterizadas/.test($('.eapb-resumen').textContent), $('.eapb-resumen').textContent);
  const tramos = Array.from(m.cuerpo.querySelectorAll('.eapb-resumen__barra .eapb-tramo'));
  verificar('una barra partida en capita, no capita y por confirmar, en proporción',
    tramos.length === 3 && tramos[0].classList.contains('eapb-tramo--capita') && tramos[0].style.flexGrow === '197' &&
    tramos[2].classList.contains('eapb-tramo--pendiente') && tramos[2].style.flexGrow === String(DATOS.porConfirmar),
    tramos.map(function (t) { return t.className + ':' + t.style.flexGrow; }).join(' | '));
  const leyenda = Array.from(m.cuerpo.querySelectorAll('.eapb-leyenda__item')).map(function (x) { return x.textContent; });
  verificar('la leyenda nombra los tres estados con su cifra (el color nunca va solo)',
    leyenda.length === 3 && leyenda[0] === 'Capita con la Red Ladera197' && /^No capita/.test(leyenda[1]) && /^Por confirmar/.test(leyenda[2]),
    leyenda.join(' | '));
  verificar('dice qué bases faltan, con el régimen de la que llegó a medias',
    /falta[n]? las bases de Coosalud y SOS subsidiado/.test($('.eapb-resumen__falta').textContent), $('.eapb-resumen__falta').textContent);

  const filas = function () { return Array.from(m.cuerpo.querySelectorAll('.eapb-fila')); };
  verificar('se ven las 6 EAPB con más personas', filas().length === 6 &&
    filas()[0].querySelector('.eapb-fila__nombre').textContent === 'Emssanar');
  verificar('  cada una con sus personas y su parte de la población',
    filas()[0].querySelector('.eapb-fila__cifras').textContent === '220 · 44 %', filas()[0].querySelector('.eapb-fila__cifras').textContent);
  verificar('  la barra mide contra la más grande y la lee el lector de pantalla',
    filas()[0].querySelector('.eapb-fila__barra').style.getPropertyValue('--proporcion') === '1.0000' &&
    /Emssanar: 220 personas, 44 % de la población\. Capita con la Red Ladera: 185; No capita: 35\./
      .test(filas()[0].querySelector('.eapb-fila__barra').getAttribute('aria-label')),
    filas()[0].querySelector('.eapb-fila__barra').getAttribute('aria-label'));
  const detalle = function (nombre) {
    const fila = filas().find(function (x) { return x.querySelector('.eapb-fila__nombre').textContent === nombre; });
    return fila ? fila.querySelector('.eapb-fila__detalle').textContent : '(no está)';
  };
  verificar('  en palabras: cuántas capitan y cuántas no aparecen en su base',
    detalle('Emssanar') === '185 capitan (84 %) · 35 no aparecen en su base', detalle('Emssanar'));
  verificar('  sin su base: por confirmar, sin decir que no capitan',
    detalle('Coosalud') === '4 capitan (3 %) · 156 por confirmar: falta su base', detalle('Coosalud'));
  verificar('  sin contrato: lo dice, y quién aparece en otra base', detalle('Sura') === 'Sin contrato de capitación con la Red · 2 aparecen en la base de otra EAPB',
    detalle('Sura'));
  verificar('  a medias: el régimen que falta', detalle('SOS') === '5 capitan (38 %) · 6 por confirmar: falta la base del régimen subsidiado',
    detalle('SOS'));
  verificar('la nota cuenta personas y EAPB (sin afiliación no es una EAPB)', m.doc.getElementById('notaEapb').textContent === '500 personas · 7 EAPB',
    m.doc.getElementById('notaEapb').textContent);
  verificar('las barras crecen sólo la primera vez', $('.eapb-lista--crece') !== null);
  verificar('dice de dónde salen las cifras', /Fichas de su EBS ya subidas a la base.*base capitada de noviembre de 2026/.test($('.eapb-fuente').textContent),
    $('.eapb-fuente').textContent);

  let mas = $('.eapb-mas');
  verificar('«Ver las 7 EAPB» muestra el resto', mas && mas.textContent === 'Ver las 7 EAPB' && mas.getAttribute('aria-expanded') === 'false');
  mas.click();
  verificar('  todas, sin afiliación al final y apagada, sin pedir nada otra vez',
    filas().length === 8 && filas()[7].classList.contains('is-apagada') &&
    detalle('Sin afiliación') === 'No están afiliadas a una EAPB · 1 aparece en la base de otra EAPB' && m.pedidos.length === 1 &&
    $('.eapb-lista--crece') === null, detalle('Sin afiliación'));
  verificar('  y el botón ofrece volver', /Ver sólo las 6/.test($('.eapb-mas').textContent) && m.doc.activeElement === $('.eapb-mas'));

  const botonTabla = m.doc.getElementById('btnEapbTabla');
  verificar('«Tabla» junto al título', botonTabla.hidden === false && botonTabla.getAttribute('aria-pressed') === 'false' && $('.eapb-tabla').hidden);
  botonTabla.click();
  const renglones = Array.from(m.cuerpo.querySelectorAll('.eapb-tabla tbody tr')).map(function (tr) {
    return Array.from(tr.children).map(function (c) { return c.textContent; }).join(';');
  });
  verificar('la tabla trae cada EAPB y el total, con lo que el gráfico no escribe',
    !$('.eapb-tabla').hidden && $('.eapb-grafico').hidden && renglones.length === 9 &&
    renglones[0] === 'Emssanar;220;44 %;185;84 %;35;—' && renglones[8] === 'Total;500;100 %;197;39 %;' + DATOS.noCapitan + ';' + DATOS.porConfirmar,
    renglones[0] + ' | ' + renglones[8]);
  verificar('  y el botón ofrece volver al gráfico', botonTabla.getAttribute('aria-pressed') === 'true' && /Gráfico/.test(botonTabla.textContent));
  botonTabla.click();

  /* Volver a Inicio antes del minuto no vuelve a contar. */
  await m.w.POBLACION_EAPB.actualizar();
  verificar('al volver a Inicio antes del minuto no vuelve a pedir', m.pedidos.length === 1);
  await m.w.POBLACION_EAPB.actualizar(true);
  verificar('  pero sí si se fuerza', m.pedidos.length === 2);

  /* Lo que llega se pinta como texto. */
  const conHtml = Object.assign({}, DATOS, { eapbs: [Object.assign({}, DATOS.eapbs[0], { nombre: '<img src=x onerror="window.__inyectado=1">' })] });
  m.w.POBLACION_EAPB._paraPruebas.pintar(conHtml);
  verificar('lo que llega del servidor se pinta como texto, no como HTML',
    m.cuerpo.querySelector('img') === null && m.w.__inyectado === undefined && /<img src=x/.test(m.cuerpo.textContent));

  m = montar({ responder: function () { return bien(Object.assign({}, DATOS, { personas: 0, capitan: 0, noCapitan: 0, porConfirmar: 0, eapbs: [] })); } });
  await espera();
  verificar('sin personas caracterizadas, explica qué va a aparecer',
    /Cada persona caracterizada se suma aquí a su EAPB/.test(m.cuerpo.textContent) && m.doc.getElementById('btnEapbTabla').hidden);

  m = montar({ sinRed: true, responder: function () { return bien(DATOS); } });
  await espera();
  verificar('sin internet no pide nada y lo dice', m.pedidos.length === 0 && /Sin conexión/.test(m.cuerpo.textContent));

  let intentos = 0;
  m = montar({ responder: function () { intentos++; return intentos === 1 ? mal(500, { error: 'x' }) : bien(DATOS); } });
  await espera();
  const reintentar = m.cuerpo.querySelector('.eapb-aviso button');
  verificar('con error lo dice y ofrece reintentar', /No fue posible traer el reporte/.test(m.cuerpo.textContent) && Boolean(reintentar));
  reintentar.click();
  await espera();
  verificar('  «Reintentar» vuelve a pedir y pinta', m.pedidos.length === 2 && m.cuerpo.querySelector('.eapb-fila') !== null);
  verificar('  y, como lo pide la persona, no va en segundo plano (con la sesión vencida, lleva al acceso)', m.pedidos[1].segundoPlano === false);

  m = montar({ responder: function () { return mal(403, { codigo: 'sin_permiso' }); } });
  await espera();
  verificar('si su rol no ve fichas, el panel se oculta', m.panel.hidden === true);

  m = montar({ permiso: false, responder: function () { return bien(DATOS); } });
  await espera();
  verificar('sin el permiso no se muestra ni pide nada', m.panel.hidden === true && m.pedidos.length === 0);

  const P = m.w.POBLACION_EAPB._paraPruebas;
  verificar('porcentajes: lo pequeño no se vuelve cero ni lo casi todo cien',
    P.porcentaje(1, 500) === 'menos de 1 %' && P.porcentaje(999, 1000) === '99 %' && P.porcentaje(0, 10) === '0 %' &&
    P.porcentaje(5, 5) === '100 %' && P.porcentaje(1, 3) === '33 %');

  const sw = fs.readFileSync(path.join(RAIZ, 'sw.js'), 'utf8');
  verificar('la aplicación instalada lleva poblacion_eapb.js', /'\/poblacion_eapb\.js'/.test(sw) && /src="poblacion_eapb\.js"/.test(html));

  console.log('\n---------------------------------------------');
  console.log('Pasadas: ' + pasadas + '   Fallidas: ' + fallidas);
  process.exit(fallidas === 0 ? 0 : 1);
})().catch(function (error) {
  console.error(error);
  process.exit(1);
});
