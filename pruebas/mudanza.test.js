/* =========================================================================
   Aviso de migración al servidor institucional (mudanza.js y mudanza.json)
       node pruebas/mudanza.test.js

   Protege lo que no se puede probar a última hora:
   1. Apagado no se ve nada en ninguna página, y el interruptor de la versión
      anterior («activa») ya no enciende nada.
   2. Antes del corte: una franja con la fecha y «todas las fichas deben estar
      sincronizadas», en el acceso, la aplicación e Instalar; sin la dirección
      nueva, sin botones, y no se cierra.
   3. Desde el corte: «esta ya no es la dirección», la nueva; no se empiezan
      fichas en blanco (sí se termina la que está en pantalla), se dice qué
      falta subir y, con todo arriba, el enlace.
   4. Al entrar a la aplicación, además, una alerta con lo mismo, una vez por
      apertura y por fase, que no tapa la pantalla de contraseña.
   5. En la dirección nueva nunca aparece; sin señal sigue lo último que se vio;
      una configuración rara (http, fechas malas) es «apagado».
   6. El mudanza.json del repositorio es válido y el servidor lo entrega.
   ========================================================================= */

'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const RAIZ = path.join(__dirname, '..');
const CODIGO = fs.readFileSync(path.join(RAIZ, 'mudanza.js'), 'utf8');

let pasadas = 0;
let fallidas = 0;
function check(nombre, condicion, detalle) {
  if (condicion) { pasadas++; console.log('  OK    ' + nombre); }
  else { fallidas++; console.log('  FALLA ' + nombre + (detalle !== undefined ? '  → ' + JSON.stringify(detalle) : '')); }
}

const VIEJA = 'https://aps-encuesta.vercel.app/';
const NUEVA = 'https://ebs.saludladera.gov.co/';
const CORTE = Date.parse('2026-12-05T12:00:00-05:00');
/* Como en el repositorio: el corte y la apertura a la misma hora. */
const ENCENDIDA = {
  activa: false,
  mostrar: true,
  nuevaDireccion: 'https://ebs.saludladera.gov.co',
  corte: '2026-12-05T12:00:00-05:00',
  apertura: '2026-12-05T12:00:00-05:00',
  mensaje: ''
};
/* Con margen entre el corte y la apertura (la fase «cerrada»). */
const APERTURA = Date.parse('2026-12-07T06:00:00-05:00');
const CON_MARGEN = Object.assign({}, ENCENDIDA, { apertura: '2026-12-07T06:00:00-05:00' });

const PAGINAS = {
  aplicacion: '<body><header class="app-header"></header><main class="app-main"><section class="view is-active" id="view-inicio"></section></main>' +
    '<div class="bloqueo" id="bloqueoSesion" hidden></div></body>',
  acceso: '<body class="cuerpo-acceso"><main class="puerta"><section class="puerta__acceso"><p id="avisoMotivo"></p><form id="formAcceso"></form></section></main></body>',
  instalar: '<body class="cuerpo-instalar"><main class="instalar"><header class="instalar__cabecera"></header><p id="avisoInstalada"></p></main></body>'
};

/* Abre una página con mudanza.js: qué responde la red, qué hora es y qué había
   guardado el equipo. */
async function abrir(opciones) {
  const dom = new JSDOM('<!DOCTYPE html><html><head></head>' + PAGINAS[opciones.pagina || 'aplicacion'] + '</html>',
    { url: opciones.url || VIEJA, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  const registro = { avisos: [], subidas: 0 };
  w.Date.now = function () { return opciones.ahora; };
  if (opciones.guardada) w.localStorage.setItem('aps_mudanza', JSON.stringify(opciones.guardada));
  w.fetch = function (ruta) {
    registro.ruta = ruta;
    if (opciones.red === 'caida') return Promise.reject(new TypeError('Failed to fetch'));
    if (opciones.red === 404) return Promise.resolve({ status: 404, ok: false, json: function () { return Promise.reject(); } });
    return Promise.resolve({ status: 200, ok: true, json: function () { return Promise.resolve(opciones.configuracion); } });
  };
  w.PWA = { fichasSinSubir: function () { return opciones.sinSubirAntesDeEntrar || 0; } };
  w.mostrarAvisoBreve = function (texto) { registro.avisos.push(texto); };
  w.sincronizarEncuestas = function () { registro.subidas++; };
  w.fichaTieneDatos = function () { return Boolean(opciones.fichaEnPantalla); };
  if (opciones.sesionPrevia) Object.keys(opciones.sesionPrevia).forEach(function (k) { w.sessionStorage.setItem(k, opciones.sesionPrevia[k]); });
  if (opciones.bloqueoAbierto) w.document.getElementById('bloqueoSesion').hidden = false;
  w.eval(CODIGO);
  await w.MUDANZA.consultar(true);
  if (opciones.sincronia) w.MUDANZA.alCambiarSincronia(opciones.sincronia);
  const caja = w.document.getElementById('mudanza');
  return {
    w: w,
    registro: registro,
    caja: caja,
    texto: caja ? caja.textContent.replace(/\s+/g, ' ').trim() : '',
    enlace: caja && caja.querySelector('a.mudanza__boton') ? caja.querySelector('a.mudanza__boton').href : null,
    boton: function (accion) { return caja ? caja.querySelector('[data-accion="' + accion + '"]') : null; },
    alerta: function () { return w.document.getElementById('mudanzaAlerta'); },
    textoAlerta: function () { const a = w.document.getElementById('mudanzaAlerta'); return a ? a.textContent.replace(/\s+/g, ' ').trim() : ''; },
    botonAlerta: function (accion) { const a = w.document.getElementById('mudanzaAlerta'); return a ? a.querySelector('[data-accion="' + accion + '"]') : null; },
    opciones: opciones,
    cerrar: function () { w.close(); }
  };
}

(async function () {
  console.log('\n=== Apagado ===');
  for (const pagina of ['aplicacion', 'acceso', 'instalar']) {
    const p = await abrir({ pagina: pagina, ahora: CORTE + 86400000, configuracion: Object.assign({}, ENCENDIDA, { mostrar: false }) });
    check('apagado: nada en ' + pagina + ', aunque ya pasó el corte', p.caja === null && p.w.MUDANZA.fase() === 'ninguna');
    if (pagina === 'aplicacion') {
      check('apagado: sí deja empezar fichas', p.w.MUDANZA.permiteFichaNueva() && p.w.MUDANZA.permiteEntrarAlFormulario());
      check('apagado: no queda nada guardado en el equipo', p.w.localStorage.getItem('aps_mudanza') === null);
      check('pide /mudanza.json', p.registro.ruta === '/mudanza.json', p.registro.ruta);
    }
    p.cerrar();
  }
  let p = await abrir({ pagina: 'aplicacion', ahora: CORTE + 86400000, configuracion: Object.assign({}, ENCENDIDA, { activa: true, mostrar: false }) });
  check('el interruptor de la versión anterior («activa») ya no enciende nada', p.caja === null);
  p.cerrar();

  console.log('\n=== Antes del corte: la franja ===');
  const antes = CORTE - 3 * 86400000;
  p = await abrir({ pagina: 'aplicacion', ahora: antes, configuracion: ENCENDIDA });
  check('franja en la aplicación', p.caja !== null && p.caja.classList.contains('mudanza--aviso'), p.texto);
  check('dice que se migra al servidor institucional', p.texto.indexOf('se migrará al servidor institucional') !== -1, p.texto);
  check('con el día y «12 del mediodía», en hora de Colombia', p.texto.indexOf('el sábado 5 de diciembre a las 12 del mediodía') !== -1, p.texto);
  check('pide tener todo sincronizado antes', p.texto.indexOf('todas las fichas deben estar sincronizadas') !== -1, p.texto);
  check('NO dice la dirección nueva', p.texto.indexOf('ebs.saludladera') === -1 && p.enlace === null, p.texto);
  check('sin botones ni nada que cerrar: se queda', p.caja.querySelector('button, a') === null);
  check('la fecha va destacada', /sábado 5 de diciembre/.test((p.caja.querySelector('strong') || {}).textContent || ''));
  check('antes del corte sí deja empezar fichas', p.w.MUDANZA.permiteFichaNueva() && p.w.MUDANZA.permiteEntrarAlFormulario());
  check('va arriba de todo en la aplicación', p.w.document.querySelector('.app-main').firstElementChild === p.caja);
  p.w.MUDANZA.pintar();
  check('sigue ahí al volver a pintar', p.w.document.getElementById('mudanza') !== null);
  check('la configuración queda guardada para abrir sin señal', JSON.parse(p.w.localStorage.getItem('aps_mudanza')).mostrar === true);
  check('sin nada pendiente no habla de pendientes', p.caja.querySelector('.mudanza__falta') === null);
  p.w.MUDANZA.alCambiarSincronia({ estado: 'pendiente', pendientes: 3, ajenas: 0, conOtraLlave: false });
  let falta = p.w.document.querySelector('#mudanza .mudanza__falta');
  check('con fichas sin subir: «Le faltan 3 por sincronizar»', falta !== null && falta.textContent === 'Le faltan 3 por sincronizar.', falta && falta.textContent);
  p.w.MUDANZA.alCambiarSincronia({ estado: 'pendiente', pendientes: 1, ajenas: 0, conOtraLlave: false });
  falta = p.w.document.querySelector('#mudanza .mudanza__falta');
  check('una: «Le falta 1»', falta !== null && falta.textContent === 'Le falta 1 por sincronizar.', falta && falta.textContent);
  p.w.MUDANZA.alCambiarSincronia({ estado: 'listo', pendientes: 0, ajenas: 0, conOtraLlave: false });
  check('al sincronizar desaparece la parte ámbar y la franja se queda', p.w.document.querySelector('#mudanza .mudanza__falta') === null &&
    p.w.document.getElementById('mudanza') !== null);
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: antes, configuracion: Object.assign({}, ENCENDIDA, { mensaje: 'Texto propio de la coordinación.' }) });
  check('«mensaje» reemplaza el texto de la franja', p.texto === 'Texto propio de la coordinación.', p.texto);
  p.cerrar();

  p = await abrir({ pagina: 'acceso', ahora: antes, configuracion: ENCENDIDA, sinSubirAntesDeEntrar: 2 });
  check('franja en el acceso, antes del formulario', p.caja !== null && p.w.document.querySelector('.puerta__acceso').firstElementChild === p.caja);
  check('acceso: avisa lo que hay sin sincronizar en el equipo', p.texto.indexOf('En este equipo hay 2 fichas sin sincronizar.') !== -1, p.texto);
  check('acceso: tampoco dice la dirección nueva', p.texto.indexOf('ebs.saludladera') === -1);
  p.cerrar();
  p = await abrir({ pagina: 'instalar', ahora: antes, configuracion: ENCENDIDA });
  check('franja en Instalar, después del encabezado', p.caja !== null && p.w.document.querySelector('.instalar__cabecera').nextElementSibling === p.caja);
  check('Instalar: sin la dirección nueva', p.texto.indexOf('ebs.saludladera') === -1 && p.enlace === null);
  p.cerrar();

  for (const [corte, esperado] of [
    ['2026-12-04T13:00:00-05:00', 'el viernes 4 de diciembre a la 1:00 p. m.'],
    ['2026-12-04T16:30:00-05:00', 'el viernes 4 de diciembre a las 4:30 p. m.'],
    ['2026-12-04T12:30:00-05:00', 'el viernes 4 de diciembre a las 12:30 p. m.']
  ]) {
    p = await abrir({ pagina: 'aplicacion', ahora: Date.parse(corte) - 86400000, configuracion: Object.assign({}, ENCENDIDA, { corte: corte, apertura: '' }) });
    check('«' + esperado + '»', p.texto.indexOf(esperado) !== -1, p.texto);
    p.cerrar();
  }

  console.log('\n=== Desde la fecha: esta ya no es la dirección ===');
  const despues = CORTE + 3600000;
  p = await abrir({ pagina: 'aplicacion', ahora: CORTE, configuracion: ENCENDIDA, sincronia: { estado: 'listo', pendientes: 0, ajenas: 0, conOtraLlave: false } });
  check('a la hora en punto ya cambia', p.w.MUDANZA.fase() === 'mudada' && p.caja.classList.contains('mudanza--fuerte'));
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: despues, configuracion: ENCENDIDA, sincronia: { estado: 'listo', pendientes: 0, ajenas: 0, conOtraLlave: false } });
  check('bloque fuerte que no se cierra', p.caja !== null && p.caja.classList.contains('mudanza--fuerte') && p.boton('cerrar') === null);
  check('«Esta ya no es la dirección de la aplicación»', p.texto.indexOf('Esta ya no es la dirección de la aplicación') !== -1, p.texto);
  check('dice la dirección nueva y que es el mismo usuario',
    p.texto.indexOf('Ahora se usa en ebs.saludladera.gov.co, el servidor institucional, con el mismo usuario y contraseña.') !== -1, p.texto);
  check('con todo arriba: enlace a la dirección nueva', p.enlace === 'https://ebs.saludladera.gov.co/', p.enlace);
  check('el enlace abre aparte, sin pasarle esta página', p.caja.querySelector('a').rel === 'noopener');
  check('ya no deja «Empezar otra»', p.w.MUDANZA.permiteFichaNueva() === false && p.registro.avisos.length === 1);
  check('y lo explica con la dirección nueva', /ya no se hacen aquí: entre en ebs\.saludladera\.gov\.co/.test(p.registro.avisos[0] || ''), p.registro.avisos[0]);
  check('no abre el formulario en blanco', p.w.MUDANZA.permiteEntrarAlFormulario() === false);
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: despues, configuracion: ENCENDIDA, fichaEnPantalla: true });
  check('sí abre el formulario para terminar la ficha que está en pantalla', p.w.MUDANZA.permiteEntrarAlFormulario() === true);
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: despues, configuracion: ENCENDIDA, sincronia: { estado: 'pendiente', pendientes: 3, ajenas: 0, conOtraLlave: false } });
  check('con fichas sin subir: primero sincronizarlas, todavía sin enlace', p.enlace === null && p.boton('subir') !== null);
  check('cuenta lo que falta', p.texto.indexOf('sincronice sus 3 fichas: sólo están en este equipo') !== -1, p.texto);
  check('pero ya dice cuál es la dirección nueva', p.texto.indexOf('ebs.saludladera.gov.co') !== -1);
  p.boton('subir').click();
  check('«Sincronizar ahora» sincroniza', p.registro.subidas === 1);
  p.w.MUDANZA.alCambiarSincronia({ estado: 'listo', pendientes: 0, ajenas: 0, conOtraLlave: false });
  check('al terminar de subir aparece el enlace', p.w.document.querySelector('#mudanza a.mudanza__boton') !== null);
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: despues, configuracion: ENCENDIDA, sincronia: { estado: 'sin-red', pendientes: 1, ajenas: 2, conOtraLlave: true } });
  check('sin señal: el botón espera', p.boton('subir') && p.boton('subir').disabled && /Esperando señal/.test(p.boton('subir').textContent));
  check('una ficha: «su ficha»', p.texto.indexOf('sincronice su ficha: sólo está en este equipo') !== -1, p.texto);
  check('fichas de otras personas: que cada una entre', /otras personas sin sincronizar/.test(p.texto));
  check('lo guardado con la contraseña anterior', /contraseña anterior/.test(p.texto));
  p.cerrar();

  p = await abrir({ pagina: 'acceso', ahora: despues, configuracion: ENCENDIDA, sinSubirAntesDeEntrar: 2 });
  check('acceso: ya no es la dirección, con el enlace a la nueva', /Esta ya no es la dirección/.test(p.texto) && p.enlace === 'https://ebs.saludladera.gov.co/', p.texto);
  check('acceso: avisa lo que hay sin sincronizar en el equipo', p.texto.indexOf('2 fichas sin sincronizar') !== -1, p.texto);
  p.cerrar();
  p = await abrir({ pagina: 'instalar', ahora: despues, configuracion: ENCENDIDA });
  check('Instalar: «no instale esta» y enlace a Instalar allá', /No instale esta/.test(p.texto) && p.enlace === 'https://ebs.saludladera.gov.co/instalar', p.enlace);
  p.cerrar();

  console.log('\n=== Con margen entre el corte y la apertura ===');
  p = await abrir({ pagina: 'aplicacion', ahora: CORTE + 3600000, configuracion: CON_MARGEN, sincronia: { estado: 'pendiente', pendientes: 3, ajenas: 0, conOtraLlave: false } });
  check('se está migrando, con la hora de la apertura', /se está migrando/.test(p.texto) && p.texto.indexOf('el lunes 7 de diciembre a las 6:00 a. m.') !== -1, p.texto);
  check('todavía sin enlace', p.enlace === null);
  check('no deja empezar fichas', p.w.MUDANZA.permiteFichaNueva() === false);
  p.cerrar();
  p = await abrir({ pagina: 'aplicacion', ahora: APERTURA + 60000, configuracion: CON_MARGEN, sincronia: { estado: 'listo', pendientes: 0, ajenas: 0, conOtraLlave: false } });
  check('desde la apertura: el enlace', p.w.MUDANZA.fase() === 'mudada' && p.enlace === 'https://ebs.saludladera.gov.co/');
  p.cerrar();

  console.log('\n=== La alerta al entrar a la aplicación ===');
  const tecla = function (p, key) {
    p.alerta().dispatchEvent(new p.w.KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true }));
  };
  const pausa = function () { return new Promise(function (r) { setTimeout(r, 0); }); };

  p = await abrir({ pagina: 'aplicacion', ahora: antes, configuracion: ENCENDIDA });
  let alerta = p.alerta();
  let dialogo = alerta && alerta.querySelector('[role="alertdialog"]');
  check('antes de la fecha: sale la alerta al entrar', alerta !== null && dialogo !== null && dialogo.getAttribute('aria-modal') === 'true');
  check('usa el diálogo de la aplicación', alerta.classList.contains('modal-overlay') && dialogo.classList.contains('modal'));
  check('la alerta: migración al servidor institucional', /La aplicación se migrará al servidor institucional/.test(p.textoAlerta()), p.textoAlerta());
  check('la alerta: la fecha destacada', (alerta.querySelector('.mudanza-alerta__fecha') || {}).textContent === 'Sábado 5 de diciembre, 12 del mediodía',
    (alerta.querySelector('.mudanza-alerta__fecha') || {}).textContent);
  check('la alerta: todas las fichas sincronizadas antes', /todas las fichas deben estar sincronizadas/.test(p.textoAlerta()));
  check('la alerta tampoco dice la dirección nueva', p.textoAlerta().indexOf('ebs.saludladera') === -1 && alerta.querySelector('a') === null);
  check('la franja de arriba sigue también', p.caja !== null && p.caja.classList.contains('mudanza--aviso'));
  check('el foco queda en «Entendido»', p.w.document.activeElement === p.botonAlerta('cerrar'));
  check('con nada pendiente, sólo «Entendido»', alerta.querySelectorAll('button').length === 1);
  p.w.MUDANZA.alCambiarSincronia({ estado: 'pendiente', pendientes: 3, ajenas: 0, conOtraLlave: false });
  check('con fichas pendientes: «Le faltan 3 fichas por sincronizar.»', p.textoAlerta().indexOf('Le faltan 3 fichas por sincronizar.') !== -1, p.textoAlerta());
  check('y «Sincronizar ahora» como acción principal, al final', p.botonAlerta('subir') !== null &&
    p.alerta().querySelector('.mudanza-alerta__acciones').lastElementChild === p.botonAlerta('subir'));
  check('se actualiza en la misma ventana (no abre otra)', p.w.document.querySelectorAll('#mudanzaAlerta').length === 1);
  p.botonAlerta('subir').click();
  check('«Sincronizar ahora» sincroniza y la alerta sigue abierta', p.registro.subidas === 1 && p.alerta() !== null);
  p.w.MUDANZA.alCambiarSincronia({ estado: 'listo', pendientes: 0, ajenas: 0, conOtraLlave: false });
  check('al sincronizar desaparece lo pendiente', p.textoAlerta().indexOf('Le faltan') === -1 && p.botonAlerta('subir') === null);
  p.botonAlerta('cerrar').click();
  check('«Entendido» la cierra', p.alerta() === null);
  p.w.MUDANZA.pintar();
  check('y no vuelve en la misma apertura', p.alerta() === null);
  check('la franja de arriba se queda', p.w.document.getElementById('mudanza') !== null);
  p.opciones.ahora = CORTE + 60000;
  p.w.MUDANZA.pintar();
  check('pero al pasar la fecha sale otra vez, ya con la dirección nueva', p.alerta() !== null &&
    /Esta ya no es la dirección de la aplicación/.test(p.textoAlerta()), p.textoAlerta());
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: antes, configuracion: ENCENDIDA, sesionPrevia: { aps_mudanza_alerta_vista: 'aviso|' + CORTE } });
  check('ya vista en esta apertura: no se repite', p.alerta() === null && p.caja !== null);
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: antes, configuracion: ENCENDIDA });
  tecla(p, 'Escape');
  check('Esc la cierra', p.alerta() === null);
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: antes, configuracion: ENCENDIDA, sincronia: { estado: 'pendiente', pendientes: 1, ajenas: 0, conOtraLlave: false } });
  p.botonAlerta('subir').focus();
  tecla(p, 'Tab');
  check('Tab no se sale de la ventana', p.w.document.activeElement === p.botonAlerta('cerrar'));
  check('una: «Le falta 1 ficha por sincronizar.»', p.textoAlerta().indexOf('Le falta 1 ficha por sincronizar.') !== -1, p.textoAlerta());
  p.cerrar();

  for (const pagina of ['acceso', 'instalar']) {
    p = await abrir({ pagina: pagina, ahora: antes, configuracion: ENCENDIDA });
    check('en ' + pagina + ' no sale la alerta (sólo la franja)', p.alerta() === null && p.caja !== null);
    p.cerrar();
  }

  p = await abrir({ pagina: 'aplicacion', ahora: antes, configuracion: ENCENDIDA, bloqueoAbierto: true });
  check('con la pantalla de contraseña abierta, la alerta espera', p.alerta() === null);
  p.w.document.getElementById('bloqueoSesion').hidden = true;
  await pausa();
  check('y sale cuando se cierra la de contraseña', p.alerta() !== null);
  p.w.document.getElementById('bloqueoSesion').hidden = false;
  await pausa();
  check('si vuelve la de contraseña, la alerta se retira', p.alerta() === null);
  p.w.document.getElementById('bloqueoSesion').hidden = true;
  await pausa();
  check('sin darse por vista: vuelve al cerrarse', p.alerta() !== null);
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: despues, configuracion: ENCENDIDA, sincronia: { estado: 'listo', pendientes: 0, ajenas: 0, conOtraLlave: false } });
  check('desde la fecha: «Esta ya no es la dirección» en la alerta', /Esta ya no es la dirección de la aplicación/.test(p.textoAlerta()) &&
    p.textoAlerta().indexOf('Ahora se usa en ebs.saludladera.gov.co') !== -1, p.textoAlerta());
  check('con el botón para ir, como acción principal', Boolean(p.botonAlerta('enlace')) && p.botonAlerta('enlace').href === 'https://ebs.saludladera.gov.co/' &&
    p.botonAlerta('enlace').classList.contains('btn--primary') && p.botonAlerta('cerrar').classList.contains('btn--ghost'));
  p.cerrar();
  p = await abrir({ pagina: 'aplicacion', ahora: despues, configuracion: ENCENDIDA, sincronia: { estado: 'pendiente', pendientes: 2, ajenas: 0, conOtraLlave: false } });
  check('desde la fecha con fichas pendientes: primero sincronizar, sin botón para ir', p.botonAlerta('subir') !== null && p.botonAlerta('enlace') === null);
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: antes, configuracion: Object.assign({}, ENCENDIDA, { mostrar: false }) });
  check('apagado: no hay alerta', p.alerta() === null);
  p.cerrar();
  p = await abrir({ url: NUEVA, pagina: 'aplicacion', ahora: despues, configuracion: ENCENDIDA });
  check('en la dirección nueva no hay alerta', p.alerta() === null);
  p.cerrar();
  p = await abrir({ pagina: 'aplicacion', ahora: antes, configuracion: Object.assign({}, ENCENDIDA, { mensaje: '<img src=x onerror=alert(1)>' }) });
  check('el mensaje propio va como texto también en la alerta', p.alerta().querySelector('img') === null && p.textoAlerta().indexOf('<img') !== -1);
  p.cerrar();

  console.log('\n=== Dirección nueva, sin señal y configuraciones raras ===');
  p = await abrir({ url: NUEVA, pagina: 'aplicacion', ahora: despues, configuracion: ENCENDIDA });
  check('en la dirección nueva nunca aparece', p.caja === null && p.w.MUDANZA.fase() === 'ninguna' && p.w.MUDANZA.permiteFichaNueva());
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: antes, red: 'caida', guardada: ENCENDIDA });
  check('sin señal: usa lo último que vio el equipo', p.caja !== null && /servidor institucional/.test(p.texto));
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: antes, red: 404, guardada: ENCENDIDA });
  check('si el archivo ya no está (404): apagado y se olvida', p.caja === null && p.w.localStorage.getItem('aps_mudanza') === null);
  p.cerrar();

  for (const [nombre, cambio] of [
    ['dirección http', { nuevaDireccion: 'http://ebs.saludladera.gov.co' }],
    ['dirección que no es dirección', { nuevaDireccion: 'ebs' }],
    ['corte sin fecha válida', { corte: 'viernes' }],
    ['mostrar como texto', { mostrar: 'true' }]
  ]) {
    p = await abrir({ pagina: 'aplicacion', ahora: despues, configuracion: Object.assign({}, ENCENDIDA, cambio) });
    check('«' + nombre + '» cuenta como apagado', p.caja === null && p.w.MUDANZA.permiteFichaNueva());
    p.cerrar();
  }

  p = await abrir({ pagina: 'aplicacion', ahora: antes, configuracion: Object.assign({}, ENCENDIDA, { mensaje: '<img src=x onerror=alert(1)>' }) });
  check('el mensaje va como texto, nunca como HTML', p.caja.querySelector('img') === null && p.texto.indexOf('<img') !== -1);
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: CORTE + 60000, configuracion: Object.assign({}, ENCENDIDA, { apertura: '' }) });
  check('sin apertura: abre a la misma hora del corte', p.w.MUDANZA.fase() === 'mudada');
  p.cerrar();

  console.log('\n=== Inhabilitada: la pantalla completa ===');
  const INHABILITADA = Object.assign({}, ENCENDIDA, { inhabilitar: true });
  const trasMigrar = CORTE + 2 * 86400000;
  const pantalla = function (q) { return q.w.document.getElementById('mudanzaPantalla'); };
  const textoPantalla = function (q) { const n = pantalla(q); return n ? n.textContent.replace(/\s+/g, ' ').trim() : ''; };
  for (const pagina of ['aplicacion', 'acceso', 'instalar']) {
    p = await abrir({ pagina: pagina, ahora: trasMigrar, configuracion: INHABILITADA, sincronia: pagina === 'aplicacion' ? { estado: 'listo', pendientes: 0, ajenas: 0, conOtraLlave: false } : null });
    const n = pantalla(p);
    check(pagina + ': pantalla completa', n !== null && n.getAttribute('role') === 'alertdialog' && n.getAttribute('aria-modal') === 'true');
    check(pagina + ': dice que el sistema se migró al servidor institucional', textoPantalla(p).indexOf('El sistema se migró al servidor institucional') !== -1, textoPantalla(p));
    const ir = n && n.querySelector('[data-accion="ir"]');
    check(pagina + ': la dirección nueva es el enlace, en grande', ir !== null && ir.href === NUEVA && ir.textContent.indexOf('ebs.saludladera.gov.co') !== -1, ir && ir.href);
    check(pagina + ': sin nada pendiente no hay cómo pasar', n.querySelectorAll('button').length === 0);
    check(pagina + ': el foco queda en el enlace', p.w.document.activeElement === ir);
    check(pagina + ': lo de atrás queda inerte', Array.prototype.every.call(p.w.document.body.children, function (c) {
      return c === n || c.id === 'bloqueoSesion' || c.hasAttribute('inert');
    }));
    check(pagina + ': sin la alerta encima', p.alerta() === null);
    if (pagina === 'instalar') check('instalar: «No instale esta»', textoPantalla(p).indexOf('No instale esta') !== -1);
    p.w.MUDANZA.pintar();
    check(pagina + ': no se va al volver a pintar', pantalla(p) !== null && p.w.document.querySelectorAll('#mudanzaPantalla').length === 1);
    p.cerrar();
  }

  p = await abrir({ pagina: 'aplicacion', ahora: trasMigrar, configuracion: INHABILITADA, sincronia: { estado: 'pendiente', pendientes: 2, ajenas: 0, conOtraLlave: false } });
  check('con 2 pendientes: lo dice en la pantalla', textoPantalla(p).indexOf('Le faltan 2 fichas por sincronizar') !== -1, textoPantalla(p));
  const sub = pantalla(p).querySelector('[data-accion="subir"]');
  check('y da «Sincronizar ahora»', sub !== null && sub.textContent === 'Sincronizar ahora');
  sub.click();
  check('  el botón llama a sincronizar', p.registro.subidas === 1);
  p.w.MUDANZA.alCambiarSincronia({ estado: 'listo', pendientes: 0, ajenas: 0, conOtraLlave: false });
  check('al quedar todo arriba se va el botón y la pantalla sigue', pantalla(p) !== null && pantalla(p).querySelector('button') === null);
  check('sigue sin dejar empezar fichas', !p.w.MUDANZA.permiteFichaNueva());
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: trasMigrar, configuracion: INHABILITADA, sincronia: { estado: 'listo', pendientes: 0, ajenas: 1, conOtraLlave: false } });
  const apartar = pantalla(p) && pantalla(p).querySelector('[data-accion="apartar"]');
  check('fichas de otra persona en el equipo: «Entrar sólo para sincronizar»', apartar !== null);
  apartar.click();
  check('  aparta la pantalla en esta carga y devuelve lo de atrás', pantalla(p) === null && !p.w.document.querySelector('[inert]'));
  check('  queda el bloque de arriba con la dirección', p.w.document.getElementById('mudanza') !== null);
  p.w.MUDANZA.pintar();
  check('  y no vuelve a taparse en esta misma carga', pantalla(p) === null);
  p.cerrar();

  p = await abrir({ pagina: 'acceso', ahora: trasMigrar, configuracion: INHABILITADA, sinSubirAntesDeEntrar: 3 });
  check('acceso con 3 fichas en el equipo: lo dice', textoPantalla(p).indexOf('3 fichas sin sincronizar') !== -1, textoPantalla(p));
  const entrar = pantalla(p).querySelector('[data-accion="apartar"]');
  check('  y deja entrar para sincronizar', entrar !== null && entrar.textContent === 'Entrar para sincronizar');
  entrar.click();
  check('  el formulario de acceso queda a la vista', pantalla(p) === null && !p.w.document.querySelector('[inert]'));
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: trasMigrar, configuracion: INHABILITADA, bloqueoAbierto: true });
  check('no tapa la pantalla de contraseña', pantalla(p) === null);
  p.w.document.getElementById('bloqueoSesion').hidden = true;
  await new Promise(function (r) { setTimeout(r, 0); });
  check('  y sale al cerrarse', pantalla(p) !== null);
  p.cerrar();

  p = await abrir({ pagina: 'aplicacion', ahora: CORTE - 86400000, configuracion: INHABILITADA });
  check('antes de la fecha no hay pantalla (sólo la franja)', pantalla(p) === null && p.caja.classList.contains('mudanza--aviso'));
  p.cerrar();
  p = await abrir({ pagina: 'aplicacion', ahora: trasMigrar, configuracion: INHABILITADA, url: NUEVA });
  check('en la dirección nueva nunca', pantalla(p) === null && p.caja === null);
  p.cerrar();
  p = await abrir({ pagina: 'aplicacion', ahora: trasMigrar, configuracion: ENCENDIDA });
  check('sin «inhabilitar» sigue el bloque de antes, sin pantalla', pantalla(p) === null && p.caja !== null);
  p.cerrar();
  p = await abrir({ pagina: 'aplicacion', ahora: trasMigrar, configuracion: INHABILITADA, red: 'caida', guardada: INHABILITADA });
  check('sin señal, con lo guardado: pantalla igual', pantalla(p) !== null);
  p.cerrar();

  console.log('\n=== El archivo del repositorio ===');
  const archivo = JSON.parse(fs.readFileSync(path.join(RAIZ, 'mudanza.json'), 'utf8'));
  check('mudanza.json es JSON válido con los campos', ['mostrar', 'nuevaDireccion', 'corte', 'apertura', 'mensaje'].every(function (k) { return k in archivo; }));
  check('«activa» sigue en false: la versión anterior del aviso decía la dirección nueva antes de tiempo', archivo.activa === false);
  check('la dirección nueva es https', /^https:\/\//.test(archivo.nuevaDireccion));
  check('corte y apertura son fechas con zona horaria', !isNaN(Date.parse(archivo.corte)) && /[+-]\d\d:\d\d$/.test(archivo.corte) &&
    (!archivo.apertura || (!isNaN(Date.parse(archivo.apertura)) && Date.parse(archivo.apertura) >= Date.parse(archivo.corte))));
  const sw = fs.readFileSync(path.join(RAIZ, 'sw.js'), 'utf8');
  check('mudanza.js está en la lista del service worker', sw.indexOf("'/mudanza.js'") !== -1);
  check('mudanza.json NO está en esa lista (se pide siempre a la red)', sw.indexOf("'/mudanza.json'") === -1);
  ['index.html', 'login.html', 'instalar.html'].forEach(function (pagina) {
    check(pagina + ' carga mudanza.js', /<script src="mudanza\.js"><\/script>/.test(fs.readFileSync(path.join(RAIZ, pagina), 'utf8')));
  });
  const vercel = JSON.parse(fs.readFileSync(path.join(RAIZ, 'vercel.json'), 'utf8'));
  check('Vercel no lo guarda en caché', vercel.headers.some(function (h) {
    return h.source === '/mudanza.json' && h.headers.some(function (x) { return x.key === 'Cache-Control' && /no-store/.test(x.value); });
  }));

  console.log('\n---------------------------------------------');
  console.log('Pasadas: ' + pasadas + '   Fallidas: ' + fallidas);
  process.exit(fallidas ? 1 : 0);
})().catch(function (error) { console.error(error); process.exit(1); });
