/* =========================================================================
   Pruebas — La ficha impresa o en PDF (RN-232)
   -------------------------------------------------------------------------
   Sin base de datos, con las fichas inventadas de _ficha_ficticia.js:
     1. armar: ninguna pregunta se pierde, todo en palabras, en el orden y con
        los números del instrumento; alertas, plan y seguimientos; la ficha
        incompleta dice qué le falta.
     2. el papel: tamaño carta, numeración, y que nada de la ficha pueda
        salirse de la hoja de estilos.
     3. la aplicación en jsdom: el botón según el rol, de dónde sale la ficha
        (base, equipo, sin conexión), que no se imprime lo que el servidor
        niega, y que al cerrar o bloquear no queda nada.
     4. /api/ficha_completa, acción «imprimir»: quién la recibe y la auditoría.
       node pruebas/imprimir_ficha.test.js
   ========================================================================= */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const RAIZ = path.join(__dirname, '..');
const { obtenerMotor } = require(path.join(RAIZ, 'api', '_validacion.js'));
const { crearTraductorDeRespuestas, respuestaVacia } = require(path.join(RAIZ, 'respuestas_ficha.js'));
const { CAMPOS_FICHA } = require(path.join(RAIZ, 'campos_ficha.js'));
const FICHA_IMPRESA = require(path.join(RAIZ, 'imprimir_ficha.js'));
const { fichaCompleta, fichaIncompleta } = require('./_ficha_ficticia');

let pasadas = 0;
let fallidas = 0;
function verificar(nombre, condicion, detalle) {
  if (condicion) { pasadas++; console.log('  OK   ' + nombre); }
  else { fallidas++; console.log('  FALLA ' + nombre + (detalle !== undefined ? '  -> ' + String(detalle).slice(0, 500) : '')); }
}
const esperar = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

const motor = obtenerMotor();
function catalogo(nombre) {
  try { return vm.runInContext(nombre, motor); } catch (error) { return motor.CATALOGOS_ANEXO[nombre] || null; }
}
const traductor = crearTraductorDeRespuestas(motor, catalogo);
const AHORA = new Date('2026-11-25T15:05:00Z');
function armar(encuesta, extra) {
  return FICHA_IMPRESA.armar(encuesta, Object.assign({
    motor: Object.assign(Object.create(motor), { sinCodigoDeRegla: require(path.join(RAIZ, 'api', '_excel_fichas.js')).sinCodigoDeRegla }),
    traductor: traductor, campos: CAMPOS_FICHA, impresion: null, copia: null, ahora: AHORA, impresaPor: 'Persona de Prueba'
  }, extra || {}));
}
const IMPRESION = {
  estado: 'cerrada', personasPorHabitacion: 2.67, hacinamiento: true, responsable: 'Enfermera de Prueba', visitas: [],
  antecedentes: {}, acciones: { 'NC-AMB-07': 'Visita de seguimiento', '890201': 'CONSULTA DE PRIMERA VEZ' },
  codigosPlano: require(path.join(RAIZ, 'api', '_reporte_sispro.js')).identificadoresSispro(fichaCompleta(),
    { consecutivoVivienda: 45, familias: [{ consecutivo: 1 }, { consecutivo: 2 }, { consecutivo: 3 }] }, {})
};
const deSubs = function (subs) { return subs.reduce(function (t, s) { return t.concat(s.respuestas); }, []); };
const buscar = function (subs, item) { return deSubs(subs).find(function (r) { return r.item === item; }); };

/* ------------------------------------------------------------------ */
console.log('\n=== 1. La hoja ===');

const completa = fichaCompleta();
let m = armar(completa, { impresion: IMPRESION });

verificar('Las partes 1 a 3 y sus subsecciones, en el orden del instrumento',
  m.partes.map(function (p) { return p.numero; }).join('') === '123' &&
  m.partes[1].subsecciones.map(function (s) { return s.titulo.slice(0, 3); }).join(',') === '2.1,2.2,2.3,2.4,2.5' &&
  m.partes[2].subsecciones[0].titulo.indexOf('3.1') === 0);
verificar('2 hogares, 3 familias y 8 personas, cada una con sus cinco subsecciones',
  m.familias.map(function (f) { return f.hogar; }).join(',') === '1,1,2' && m.personas.length === 8 &&
  m.personas.every(function (p) { return p.subsecciones.map(function (s) { return s.titulo.slice(0, 3); }).join(',') === '5.1,5.2,5.3,5.4,5.5'; }));

/* Ninguna pregunta se pierde: está respondida o en la nota de su subsección. */
function perdidas(nivel, objeto, subs) {
  const respuestas = deSubs(subs);
  return CAMPOS_FICHA[nivel].filter(function (c) {
    if (c.campo === 'visitaIncompleta' || c.campo === 'motivoVisitaIncompleta' || c.campo === 'sinContactoTelefonico') return false;
    const valor = nivel === 'ficha' && (c.campo === 'departamento' || c.campo === 'municipio') ? objeto[c.campo + 'Codigo'] : objeto[c.campo];
    if (respuestaVacia(valor)) return false;
    return !respuestas.some(function (r) { return c.item ? r.item === c.item : r.valores.length > 0; });
  }).map(function (c) { return c.campo; });
}
let faltan = perdidas('ficha', completa, m.partes.reduce(function (t, p) { return t.concat(p.subsecciones); }, []));
completa.familias.forEach(function (f, i) {
  faltan = faltan.concat(perdidas('familia', f, m.familias[i].subsecciones));
  f.integrantes.forEach(function (p, j) { faltan = faltan.concat(perdidas('integrante', p, m.familias[i].personas[j].subsecciones)); });
});
verificar('Ninguna respuesta de la ficha se queda sin imprimir', faltan.length === 0, faltan.join(', '));

const textos = [];
(function recoger(v) {
  if (typeof v === 'string') textos.push(v);
  else if (Array.isArray(v)) v.forEach(recoger);
  else if (v && typeof v === 'object') Object.keys(v).forEach(function (k) { if (k !== 'integrante' && k !== 'plan' && k !== 'numeros') recoger(v[k]); });
})([m.partes, m.familias, m.alertas, m.planVivienda, m.planesFamilia, m.planesPersona, m.resumen]);
const codigos = new Set();
['ficha', 'familia', 'integrante'].forEach(function (n) {
  CAMPOS_FICHA[n].forEach(function (c) {
    (c.catalogo && catalogo(c.catalogo) || []).forEach(function (o) { if (/_/.test(o.valor)) codigos.add(o.valor); });
  });
});
const crudos = textos.filter(function (t) { return codigos.has(t) || t === 'si' || t === 'no' || t === 'no_aplica'; });
verificar('Las respuestas van en palabras: ni un código de catálogo', crudos.length === 0, crudos.join(', '));
verificar('Ni códigos de regla', !textos.some(function (t) { return /RN-\d/.test(t); }), textos.find(function (t) { return /RN-\d/.test(t); }));

const ana = m.personas[0];
verificar('Con su número de ítem y su texto: 58, 64 con fecha legible, 66, 73 con su nombre y 77 como lista',
  buscar(ana.subsecciones, '58').valores[0] === 'Ana' && buscar(ana.subsecciones, '64').valores[0] === '10 may 1996' &&
  buscar(ana.subsecciones, '66').valores[0] === 'Mujer' && /^5223 — /.test(buscar(ana.subsecciones, '73').valores[0]) &&
  buscar(ana.subsecciones, '77').valores.length === 2);
verificar('Los decimales con coma y las coordenadas con punto',
  buscar(ana.subsecciones, '92').valores[0] === '68,4' && buscar(m.partes[1].subsecciones, '22').valores[0] === '3.451647');
verificar('Lo calculado: edad, hacinamiento (33) y clasificación ZARIT (53)',
  ana.edad === '30 años' && buscar(m.partes[1].subsecciones, '33').valores[0] === 'Sí' &&
  /ligera/.test(buscar(m.familias[0].subsecciones, '53').valores[0]));
verificar('Lo que no aplica se dice por su número, en rangos, y no llena la hoja de vacíos',
  m.personas[2].subsecciones[4].renglones.length === 0 && m.personas[2].subsecciones[4].sinDato === 'A3.92 a A3.116',
  m.personas[2].subsecciones[4].sinDato);
verificar('Un renglón nunca pasa de doce partes y las preguntas siguen en orden', m.personas.every(function (p) {
  return p.subsecciones.every(function (s) {
    return s.renglones.every(function (r) { return r.reduce(function (t, c) { return t + c.ancho; }, 0) <= 12; }) &&
      s.renglones.reduce(function (t, r) { return t.concat(r); }, []).every(function (c, i) { return c === s.respuestas[i]; });
  });
}));
verificar('Encabezado: código, fecha, equipo, responsable con nombre y documento, y estado',
  /"76001-EBS12-EJEM-0001-20261120"/.test(JSON.stringify(m.resumen)) && /20 nov 2026/.test(JSON.stringify(m.resumen)) &&
  /EBS12/.test(JSON.stringify(m.resumen)) && /Enfermera de Prueba · CC 1144099001 · Enfermería/.test(JSON.stringify(m.resumen)) &&
  /En la base/.test(JSON.stringify(m.resumen)));
verificar('Las alertas con prioridad, plazo, a quién y si ya tienen conducta',
  m.alertas.length > 10 && m.alertas[0].prioridad === 'inmediata' && m.alertas[0].plazo === '2 días' &&
  m.alertas.every(function (a) { return a.quien && typeof a.conConducta === 'boolean'; }) && m.riesgo.etiqueta === 'Riesgo alto');
verificar('Al lado del código de la ficha, el del archivo plano (A2.123); y el de cada familia (124)',
  m.resumen[0].map(function (c) { return c.item; }).join(',') === '15,A2.123' &&
  m.resumen[0][1].valores[0] === '76UZPE00676001T48MT01H0045' && m.codigoPlano === '76UZPE00676001T48MT01H0045' &&
  m.familias.map(function (f) { return f.codigoPlano; }).join(',') === ['F0001', 'F0002', 'F0003'].map(function (x) { return '76UZPE00676001T48MT01H0045' + x; }).join(','),
  JSON.stringify(m.resumen[0]));
const planAna = m.planesPersona[0];
verificar('Plan de la persona: números 135, 136a y 136b, acción con su nombre, derivación con destino y cita',
  planAna.numeros.accion.join(',') === '135,136a,136b' && planAna.acciones[0].nombre === 'CONSULTA DE PRIMERA VEZ' &&
  planAna.acciones[1].derivada && planAna.acciones[1].institucion === 'Centro de salud de prueba' && planAna.acciones[1].cita === '3 dic 2026');
verificar('Seguimientos en palabras, con su motivo, y el que falta como pendiente',
  /No cumple/.test(planAna.seguimientos[0].primero.estado) && /niña/.test(planAna.seguimientos[0].primero.motivo) &&
  planAna.seguimientos[0].segundo === null);
verificar('Quien no tiene plan no aparece con una tabla vacía', m.planesPersona[1].conDatos === false && m.planesFamilia[1].conDatos === false);

m = armar(completa, { copia: 'sin_subir' });
verificar('Sin subir: lo dice, y no inventa los códigos que pone la base',
  /todavía no está en la base/.test(m.avisos[0]) && /Se asigna al subir/.test(JSON.stringify(m.resumen)) && /sólo en este equipo/.test(JSON.stringify(m.resumen)) &&
  m.codigoPlano === null && m.resumen[0][1].valores[0] === 'Se asigna al subir la ficha');
m = armar(completa, { copia: 'sin_conexion' });
verificar('Sin conexión: lo dice', /sin conexión/.test(m.avisos[0]));

const conVisita = fichaCompleta();
conVisita.familias[0].integrantes[3].visitaNumero = 2;
conVisita.familias[0].idFamilia = 'T48MT01H0001F0001';
m = armar(conVisita, { impresion: Object.assign({}, IMPRESION, {
  visitas: [{ numero: 2, fecha: '2026-11-24', integrantes: 1, responsable: 'Auxiliar de Prueba' }],
  antecedentes: { T48MT01H0001F0001: [{ origen: 'base_previa', referencia: '1234', fecha: '2025-08-01', ebs: 'EBS010' }] }
}) });
verificar('La segunda visita y la caracterización anterior (RN-051, RN-230)',
  m.visitas.length === 2 && m.visitas[0].integrantes === 7 && m.visitas[1].fecha === '24 nov 2026' && m.personas[3].visita === 2 &&
  m.familias[0].antecedentes[0] === 'base 2025–2026, vivienda 1234 (1 ago 2025, EBS010)', JSON.stringify(m.familias[0].antecedentes));

console.log('\n--- incompleta ---');
const incompleta = fichaIncompleta();
incompleta.ubicacionReferencia = null;
incompleta.areaUbicacion = 'rural';
incompleta.familias[0].integrantes[0].nivelEducativo = null;
m = armar(incompleta, { impresion: Object.assign({}, IMPRESION, { estado: 'incompleta_causa_externa' }) });
const avisos = m.avisos.join(' | ');
verificar('Dice el cierre por causa externa con su motivo, el hogar y los integrantes que faltan, y el plan pendiente',
  /causa externa: La familia tuvo que salir/.test(avisos) && /hogar 2 \(declarado/.test(avisos) && /Faltan 2 integrantes/.test(avisos) &&
  /Plan de cuidado pendiente/.test(avisos), avisos);
verificar('Una obligatoria sin responder se marca «Sin respuesta» (74) y se cuenta en el aviso',
  buscar(m.personas[0].subsecciones, '74').falta === true && buscar(m.personas[0].subsecciones, '74').valores[0] === 'Sin respuesta' &&
  /obligatorias? sin respuesta/.test(avisos), avisos);
verificar('La familia dice cuántos de cuántos', m.familias[0].faltan === 2 && m.familias[0].declarados === 4);
verificar('El motivo sin georreferenciación reemplaza el «Sin respuesta» de las coordenadas', (function () {
  const sinGps = fichaIncompleta();
  sinGps.latitud = null;
  sinGps.longitud = null;
  sinGps.motivoSinGeorreferenciacion = 'Sin señal de GPS en la quebrada';
  const r = armar(sinGps, { impresion: IMPRESION }).partes[1].subsecciones;
  return !buscar(r, '22') && deSubs(r).some(function (x) { return x.valores[0] === 'Sin señal de GPS en la quebrada'; });
})());
m = armar({ consentimiento: 'no', codigoFicha: 'X', fechaDiligenciamiento: '2026-11-20', familias: [] }, { impresion: IMPRESION });
verificar('Sin consentimiento no hay familias, alertas ni plan', m.sinConsentimiento && m.alertas.length === 0 && /Sin consentimiento/.test(m.avisos.join()));
verificar('Una ficha vieja o a medias no rompe la hoja', (function () {
  try { armar({ codigoFicha: 'Y', familias: [{ integrantes: [{}] }, {}] }); armar({}); return true; } catch (error) { return error.message; }
})() === true);

/* ------------------------------------------------------------------ */
console.log('\n=== 2. El papel ===');

m = armar(completa, { impresion: IMPRESION });
let estilo = FICHA_IMPRESA.estiloDePagina(m);
verificar('Tamaño carta y numeración «Página N de M»', /@page \{ size: letter portrait/.test(estilo) && /counter\(page\) " de " counter\(pages\)/.test(estilo));
verificar('Cada hoja dice quién la imprimió y cuándo', /Impresa por Persona de Prueba el 25 nov 2026/.test(
  estilo.replace(/\\([0-9a-f]+) /g, function (x, h) { return String.fromCodePoint(parseInt(h, 16)); })));
verificar('Cada persona tiene su encabezado de hoja', (estilo.match(/@page persona\d+ \{/g) || []).length === 8);
verificar('Nada de la ficha puede cerrar la cadena de estilos',
  FICHA_IMPRESA.cadenaCss('a"; } body { display: none } @page { \\ \n').slice(1, -1).indexOf('"') === -1 &&
  !/[{}@;\n]/.test(FICHA_IMPRESA.cadenaCss('a"; } @page { x } \n')));
const css = fs.readFileSync(path.join(RAIZ, 'impresion.css'), 'utf8');
verificar('Lo que no se parte: renglones, filas de tabla y el título con su primer renglón',
  /\.imp-junto, \.imp-fila,[^{]*\{\s*break-inside: avoid/.test(css) && /\.imp-familia, \.imp-persona, \.imp-final \{ break-before: page/.test(css));
verificar('Imprimir otra pantalla sigue como siempre: lo oculto al imprimir depende de que la vista esté abierta',
  !/@media print[\s\S]*?\n\s*body >/.test(css) && /html\.imprimiendo-ficha body > \*:not\(\.impresion\)/.test(css));
verificar('Los rangos de ítems', FICHA_IMPRESA.rangos(['59', 'A3.10', '68.1', '69.1', '71']) === '59, A3.10, 68.1, 69.1, 71' &&
  FICHA_IMPRESA.rangos(['106', '107', '108', 'A3.64', 'A3.65']) === '106 a 108, A3.64, A3.65');

/* ------------------------------------------------------------------ */
const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
const fuentes = ['roles.js', 'catalogos_sispro.js', 'catalogos.js', 'anexo.js', 'direccion.js', 'geocodificacion.js', 'reglas.js',
  'formulario.js', 'cups.js', 'correccion.js', 'pruebas/_boveda_abierta.js', 'captura_local.js', 'app.js',
  'campos_ficha.js', 'respuestas_ficha.js', 'imprimir_ficha.js']
  .map(function (f) { return fs.readFileSync(path.join(RAIZ, f), 'utf8'); }).join('\n;\n');

const SIN_SUBIR = '76001-EBS12-AAAA-0001-20261120';
const SUBIDA = '76001-EBS12-AAAA-0002-20261120';
const DE_LA_AUXILIAR = '76001-EBS12-BBBB-0001-20261120';
const USUARIOS = {
  profesional: { nombre: 'Profesional de Prueba', rol: 'enfermeria', equipoCodigo: 'EBS12', funcionarioId: 100 },
  auxiliar: { nombre: 'Auxiliar de Prueba', rol: 'auxiliar_enfermeria', equipoCodigo: 'EBS12', funcionarioId: 101 },
  otraAuxiliar: { nombre: 'Otra Auxiliar', rol: 'auxiliar_enfermeria', equipoCodigo: 'EBS12', funcionarioId: 102 },
  administrador: { nombre: 'Administrador', rol: 'administrador', equipoCodigo: null, funcionarioId: 9 }
};

function montar() {
  const local = function (id, codigo, sincronizada) {
    return Object.assign(fichaCompleta(codigo), { id: id, sincronizada: sincronizada,
      planCuidado: { pendiente: true, accionesRegistradas: 1, alertasSinConducta: 1 } });
  };
  const almacen = { aps_encuestas: JSON.stringify([local('loc-1', SIN_SUBIR, false), local('sub-1', SUBIDA, true)]) };
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/', pretendToBeVisual: true });
  const window = dom.window;
  Object.defineProperty(window, 'localStorage', { value: {
    getItem: function (k) { return k in almacen ? almacen[k] : null; },
    setItem: function (k, v) { almacen[k] = String(v); },
    removeItem: function (k) { delete almacen[k]; }
  }, configurable: true });
  window.navigator.geolocation = { getCurrentPosition: function () {} };
  window.HTMLElement.prototype.scrollIntoView = function () {};
  const estado = { usuario: USUARIOS.profesional, modo: 'bien', impresiones: 0, avisos: [], peticiones: [] };
  window.print = function () { estado.impresiones++; };
  window.SESION = { usuario: function () { return estado.usuario; } };
  window.fetch = function (url, opciones) {
    const ruta = String(url);
    const responder = function (codigo, cuerpo) {
      return Promise.resolve({ ok: codigo < 300, status: codigo, json: function () { return Promise.resolve(cuerpo); } });
    };
    if (ruta.indexOf('/api/listar_fichas') === 0) {
      return responder(200, [[SUBIDA, 100], [DE_LA_AUXILIAR, 101]].map(function (f) {
        return { codigoFicha: f[0], responsableId: f[1], equipoSaludId: 'EBS12', fechaRegistro: '2026-11-20T15:00:00Z', fechasModificacion: [],
          situacionInminente: ['no_aplica'], territorio: 'T48', microterritorio: 'MT01', planCuidado: { pendiente: true }, permisoPlan: false };
      }));
    }
    if (ruta.indexOf('/api/ficha_completa') === 0 && opciones && opciones.method === 'POST') {
      estado.peticiones.push({ ruta: ruta, cuerpo: JSON.parse(opciones.body) });
      if (estado.modo === 'sin_red') return Promise.reject(new TypeError('Failed to fetch'));
      if (estado.modo === 'negada') return responder(403, { error: 'Puede ver el resumen de esta ficha, pero no imprimirla completa.' });
      const e = fichaCompleta(JSON.parse(opciones.body).codigo);
      e.familias[0].integrantes[0].primerNombre = '<img src=x onerror="window.__xss=1">';
      e.familias[0].codigoCf = 'CF001';
      return responder(200, { encuesta: e, impresion: IMPRESION });
    }
    return Promise.reject(new Error('sin red'));
  };
  const errores = [];
  window.addEventListener('error', function (e) { errores.push(e.message); });
  window.eval(fuentes + ';\nwindow.__api = { refrescarFichasDelServidor, renderizarHistorial, imprimirFicha, cerrarImpresion, catalogoDeLaFicha,' +
    ' CAMPOS_FICHA, traerFichaParaImprimir };\n' +
    'mostrarNotificacion = function (t) { window.__avisos.push(t); };');
  window.__avisos = estado.avisos;
  window.document.dispatchEvent(new window.Event('DOMContentLoaded', { bubbles: true }));
  return { window: window, doc: window.document, errores: errores, api: window.__api, estado: estado,
    como: function (quien) { estado.usuario = USUARIOS[quien]; window.__api.renderizarHistorial(); } };
}

async function navegador() {
  console.log('\n=== 3. La aplicación ===');
  const app = montar();
  const $ = function (s) { return app.doc.querySelector(s); };
  verificar('Arranca sin errores de JS', app.errores.length === 0, app.errores.join(' | '));
  await app.api.refrescarFichasDelServidor();
  app.como('profesional');

  const nombres = new Set();
  ['ficha', 'familia', 'integrante'].forEach(function (n) { app.api.CAMPOS_FICHA[n].forEach(function (c) { if (c.catalogo) nombres.add(c.catalogo); }); });
  ['CAT_PRESTADOR', 'CAT_ZARIT', 'CAT_TIPO_ID_INTEGRANTE', 'CAT_TIPO_RESPUESTA', 'CAT_ESTADO_SEGUIMIENTO', 'CAT_PERFIL_PROFESIONAL']
    .forEach(function (n) { nombres.add(n); });
  const sinCatalogo = Array.from(nombres).filter(function (n) { return !Array.isArray(app.api.catalogoDeLaFicha(n)); });
  verificar('El navegador tiene los ' + nombres.size + ' catálogos que usa la ficha', sinCatalogo.length === 0, sinCatalogo.join(', '));

  const boton = function (id) { return $('#historialTableBody [data-imprimir="' + id + '"]'); };
  const vista = function () { return $('#vistaImpresion'); };
  const abierta = function () { return Boolean(vista()) && !vista().hidden; };
  const cuerpo = function () { return $('#impresionCuerpo').textContent; };

  verificar('El profesional imprime las de su equipo y las que no han subido',
    ['loc-1', 'sub-1', DE_LA_AUXILIAR].every(function (id) { return boton(id) && !boton(id).disabled; }));
  app.como('otraAuxiliar');
  verificar('El técnico no imprime la de otra persona, y el botón dice por qué',
    boton(DE_LA_AUXILIAR).disabled && /no la ficha completa/.test(boton(DE_LA_AUXILIAR).title));
  app.como('auxiliar');
  verificar('El técnico sí imprime la suya', !boton(DE_LA_AUXILIAR).disabled);
  app.como('administrador');
  verificar('El administrador imprime cualquiera', !boton(DE_LA_AUXILIAR).disabled);

  app.como('otraAuxiliar');
  const antes = app.estado.peticiones.length;
  await app.api.imprimirFicha(DE_LA_AUXILIAR);
  verificar('Ni forzándolo desde el código: no pide la ficha y lo explica',
    app.estado.peticiones.length === antes && !abierta() && /resumen/.test(app.estado.avisos.join()));

  app.como('profesional');
  app.estado.avisos.length = 0;
  const clic = boton(DE_LA_AUXILIAR);
  clic.focus();
  clic.click();
  await esperar(20);
  for (let i = 0; i < 60 && (!$('#lanzarImpresion') || $('#lanzarImpresion').disabled); i++) await esperar(50);
  const pedida = app.estado.peticiones[app.estado.peticiones.length - 1];
  verificar('La de la base se pide por POST, con la acción «imprimir» y el código fuera de la dirección',
    pedida.ruta === '/api/ficha_completa' && pedida.cuerpo.accion === 'imprimir' && pedida.cuerpo.codigo === DE_LA_AUXILIAR);
  verificar('La vista se abre con la ficha entera', abierta() && /Quiénes están en esta ficha/.test(cuerpo()) && /6\.3 Cuidado de la persona/.test(cuerpo()) &&
    $('#impresionCuerpo').querySelectorAll('.imp-persona').length === 8);
  verificar('Lo que viene de la base se pinta como texto', !app.window.__xss && $('#impresionCuerpo').querySelectorAll('img').length === 1 &&
    /<img src=x/.test(cuerpo()));
  verificar('El nombre que propone el navegador para el PDF es el código, sin datos de personas',
    app.doc.title === 'Ficha SI-APS ' + DE_LA_AUXILIAR);
  verificar('Dice quién la imprimió', /Impresa por Profesional de Prueba el /.test(cuerpo()));
  verificar('La hoja de estilos de página existe sólo con la vista abierta', Boolean($('#estiloPaginaImpresion')));
  $('#lanzarImpresion').click();
  verificar('«Imprimir o guardar PDF» llama a la impresión del navegador', app.estado.impresiones === 1);
  vista().dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  verificar('Al cerrar se borra lo pintado, se quita el estilo y vuelven el título y el foco',
    !abierta() && cuerpo() === '' && !$('#estiloPaginaImpresion') && /Encuesta APS/.test(app.doc.title) &&
    !app.doc.documentElement.classList.contains('imprimiendo-ficha') && app.doc.activeElement === clic);

  await app.api.imprimirFicha('sub-1');
  verificar('La que ya subió se pide a la base aunque el equipo tenga copia', app.estado.peticiones[app.estado.peticiones.length - 1].cuerpo.codigo === SUBIDA &&
    !/copia de este equipo/i.test(cuerpo()));
  app.doc.documentElement.classList.add('pantalla-bloqueada');
  await esperar(30);
  verificar('Al bloquearse la pantalla, la vista se cierra y no queda nada debajo', !abierta() && cuerpo() === '');
  app.doc.documentElement.classList.remove('pantalla-bloqueada');

  app.estado.modo = 'negada';
  app.estado.avisos.length = 0;
  await app.api.imprimirFicha('sub-1');
  verificar('Si el servidor dice que no, no se imprime la copia del equipo', !abierta() && cuerpo() === '' && /no imprimirla completa/.test(app.estado.avisos.join()));

  app.estado.modo = 'sin_red';
  app.estado.avisos.length = 0;
  await app.api.imprimirFicha('sub-1');
  verificar('Sin conexión se imprime la copia del equipo y la hoja lo dice', abierta() && /Impresa sin conexión/.test(cuerpo()));
  app.api.cerrarImpresion();
  await app.api.imprimirFicha(DE_LA_AUXILIAR);
  verificar('Sin conexión, la que sólo está en la base no se puede y se explica', !abierta() && /hace falta red/.test(app.estado.avisos.join()));

  app.estado.modo = 'bien';
  const previas = app.estado.peticiones.length;
  await app.api.imprimirFicha('loc-1');
  verificar('La que no ha subido se imprime sin ir al servidor y dice que no está en la base',
    app.estado.peticiones.length === previas && abierta() && /todavía no está en la base/.test(cuerpo()));
  app.api.cerrarImpresion();

  $('#historialTableBody [data-ver="loc-1"]').click();
  await esperar(60);
  verificar('En el detalle, el botón es el de la ficha abierta', $('#imprimirDetalle').dataset.ficha === 'loc-1' && !$('#imprimirDetalle').disabled);
  $('#imprimirDetalle').click();
  await esperar(60);
  verificar('  y la imprime', abierta() && /todavía no está en la base/.test(cuerpo()));
  app.api.cerrarImpresion();
  verificar('Sin errores de JS', app.errores.length === 0, app.errores.join(' | '));
  app.window.close();
}

/* ------------------------------------------------------------------ */
/* El endpoint, con la base y la sesión simuladas. */
function cargarEndpoint(opciones) {
  const rutas = ['_db.js', '_auth.js', '_ficha_completa.js', 'ficha_completa.js'].map(function (f) { return path.join(RAIZ, 'api', f); });
  const guardados = rutas.map(function (r) { return require.cache[r]; });
  const poner = function (ruta, exportado) { require.cache[ruta] = { id: ruta, filename: ruta, loaded: true, exports: exportado, children: [], paths: [] }; };
  const registro = { accesos: [], lecturas: 0 };
  const pool = { query: async function (sql, parametros) {
    if (/FROM aps\.ficha f\s+WHERE f\.codigo/.test(sql)) return { rows: opciones.fila ? [opciones.fila] : [] };
    if (/INSERT INTO aud\.acceso_sensible/.test(sql)) {
      if (opciones.auditoriaFalla) throw new Error('auditoría caída');
      registro.accesos.push(parametros);
      return { rows: [] };
    }
    if (/FROM aps\.funcionario/.test(sql)) return { rows: [{ nombre_completo: 'Responsable de Prueba' }] };
    if (/aps\.visita_ficha/.test(sql)) return { rows: [{ numero: 2, fecha: '2026-11-24', integrantes: 1, nombre_completo: 'Otra Persona' }] };
    if (/familia_antecedente/.test(sql)) return { rows: [{ codigo: 'F1', origen: 'app', referencia: 'X', fecha: '2026-10-01', ebs: 'EBS1' }] };
    if (/FROM cat\.parametro/.test(sql)) return { rows: [{ valor: '006' }] };
    throw new Error('consulta inesperada: ' + sql);
  } };
  poner(rutas[0], { obtenerPool: function () { return pool; }, aLaVez: function (p, tareas) { return Promise.all(tareas.map(function (t) { return t(); })); } });
  poner(rutas[1], { requerirSesion: async function () { return opciones.usuario; } });
  poner(rutas[2], {
    leerFichaCompleta: async function () { registro.lecturas++; return { codigoFicha: 'C' }; },
    leerFichasCompletas: async function () {
      registro.lecturas++;
      return [{ encuesta: { codigoFicha: 'C', departamentoCodigo: '76', municipioCodigo: '76001', territorio: 'T48', microterritorio: 'MT01',
        familias: [{}, {}] }, meta: { estado: 'cerrada', personasPorHabitacion: 2, hacinamiento: false, consecutivoVivienda: 7,
        familias: [{ consecutivo: 1 }, { consecutivo: 2 }] } }];
    },
    nombresDeAcciones: async function () { return { '890201': 'CONSULTA' }; }
  });
  delete require.cache[rutas[3]];
  const manejador = require(rutas[3]);
  rutas.forEach(function (r, i) { if (guardados[i]) require.cache[r] = guardados[i]; else delete require.cache[r]; });
  return { manejador: manejador, registro: registro };
}

async function llamar(opciones, peticion) {
  const e = cargarEndpoint(opciones);
  const salida = { estado: null, cuerpo: null, cabeceras: {} };
  const res = {
    setHeader: function (k, v) { salida.cabeceras[k] = v; },
    status: function (n) { salida.estado = n; return res; },
    json: function (c) { salida.cuerpo = c; return res; }
  };
  const callar = console.error;
  console.error = function () {};
  await e.manejador(peticion || { method: 'POST', body: { accion: 'imprimir', codigo: 'C' }, query: {} }, res);
  console.error = callar;
  return Object.assign(salida, e.registro);
}

async function servidor() {
  console.log('\n=== 4. El servidor ===');
  const fila = { id: '77', equipo_salud_id: '12', responsable_id: '101', autorizados: [] };
  const usuario = function (rol, extra) { return Object.assign({ id: 1, rol: rol, equipoSaludId: 12, equiposApoyo: [], funcionarioId: 100, nombre: 'X' }, extra || {}); };
  const pedir = function (u, f) { return llamar({ usuario: u, fila: f === undefined ? fila : f }); };

  let r = await pedir(usuario('enfermeria'));
  verificar('El profesional del equipo la recibe, sin caché', r.estado === 200 && r.cuerpo.encuesta.codigoFicha === 'C' && r.cabeceras['Cache-Control'] === 'no-store', JSON.stringify(r));
  verificar('  con lo que la hoja necesita: responsable, visitas, antecedentes y nombres de las acciones',
    r.cuerpo.impresion.responsable === 'Responsable de Prueba' && r.cuerpo.impresion.visitas[0].numero === 2 &&
    r.cuerpo.impresion.antecedentes.F1.length === 1 && r.cuerpo.impresion.acciones['890201'] === 'CONSULTA' && r.cuerpo.impresion.estado === 'cerrada');
  verificar('  y el código del plano, con la subregión de respaldo cuando la ficha no trae UZPE',
    r.cuerpo.impresion.codigosPlano.vivienda === '76UZPE00676001T48MT01H0007' &&
    r.cuerpo.impresion.codigosPlano.familias.join(',') === '76UZPE00676001T48MT01H0007F0001,76UZPE00676001T48MT01H0007F0002',
    JSON.stringify(r.cuerpo.impresion.codigosPlano));
  verificar('  y queda en la auditoría como impresión: la ficha, quién y el grupo',
    r.accesos.length === 1 && r.accesos[0].join(',') === '77,100,impresion', JSON.stringify(r.accesos));

  r = await pedir(usuario('auxiliar_enfermeria', { funcionarioId: 101 }));
  verificar('El técnico recibe la que diligenció', r.estado === 200);
  r = await pedir(usuario('auxiliar_enfermeria', { funcionarioId: 102 }));
  verificar('La de otra persona, no: 403, sin leerla ni registrarla como impresa',
    r.estado === 403 && r.cuerpo.codigo === 'sin_permiso' && r.lecturas === 0 && r.accesos.length === 0 && !r.cuerpo.encuesta, JSON.stringify(r));
  r = await pedir(usuario('auxiliar_enfermeria', { id: 5, funcionarioId: 102 }), Object.assign({}, fila, { autorizados: ['5'] }));
  verificar('  salvo con una autorización vigente sobre ella (RN-228)', r.estado === 200);
  r = await pedir(usuario('enfermeria', { equipoSaludId: 13 }));
  verificar('Fuera de su equipo la ficha «no existe»: 404', r.estado === 404 && r.lecturas === 0 && r.accesos.length === 0);
  r = await pedir(usuario('enfermeria', { equipoSaludId: null, equiposApoyo: [12] }));
  verificar('Quien apoya a ese EBS la recibe', r.estado === 200);
  for (const rol of ['lider_ebs', 'coordinador_ebs', 'administrador', 'maestro']) {
    r = await pedir(usuario(rol, { equipoSaludId: null }));
    verificar('  ' + rol + ' la recibe', r.estado === 200);
  }
  r = await pedir(usuario('maestro'), null);
  verificar('Un código que no existe: 404', r.estado === 404);
  r = await llamar({ usuario: usuario('maestro'), fila: fila }, { method: 'POST', body: { accion: 'imprimir' }, query: {} });
  verificar('Sin código: 400', r.estado === 400 && r.lecturas === 0);
  r = await llamar({ usuario: usuario('enfermeria'), fila: fila, auditoriaFalla: true });
  verificar('Si no se puede registrar, no se entrega', r.estado === 500 && !r.cuerpo.encuesta, JSON.stringify(r.cuerpo));
  r = await llamar({ usuario: null, fila: fila });
  verificar('Sin sesión no responde nada por su cuenta', r.estado === null && r.accesos.length === 0 && r.lecturas === 0);
  r = await llamar({ usuario: usuario('enfermeria'), fila: fila }, { method: 'GET', query: { codigo: 'C' } });
  verificar('Abrirla para corregir sigue igual, con su propio registro', r.estado === 200 && r.accesos[0].join(',') === '77,100,ficha_completa');
}

navegador().then(servidor).then(function () {
  console.log('\n---------------------------------------------');
  console.log('Pasadas: ' + pasadas + '   Fallidas: ' + fallidas);
  process.exit(fallidas > 0 ? 1 : 0);
}).catch(function (error) {
  console.error(error);
  process.exit(1);
});
