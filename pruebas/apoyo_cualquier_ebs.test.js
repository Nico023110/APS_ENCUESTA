/* =========================================================================
   Personal que apoya a cualquier EBS (enfoque diferencial, archivo 25)
       node pruebas/apoyo_cualquier_ebs.test.js

   Quien va a apoyar a varios EBS sin saber de antemano a cuáles se crea con
   la casilla «Apoya a cualquier EBS»: sin EBS fijos, en el ítem 10 elige el
   de cada visita entre todos los registrados y la ficha queda en ese EBS.
   Aquí, sin base ni servidor: las reglas de la cuenta (_usuarios.js), el
   formulario de usuarios (usuarios.js) y el ítem 10 (sesion.js). Lo del
   servidor con base está en endpoint.test.js (5g).
   ========================================================================= */

'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const roles = require('../roles.js');
const cuentas = require('../api/_usuarios.js');

const RAIZ = path.join(__dirname, '..');
let pasadas = 0;
let fallidas = 0;
function check(nombre, condicion, detalle) {
  if (condicion) { pasadas++; console.log('  OK    ' + nombre); }
  else { fallidas++; console.log('  FALLA ' + nombre + (detalle !== undefined ? '  -> ' + JSON.stringify(detalle) : '')); }
}
function esperar(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

const REGISTRADOS = ['EBS004', 'EBS006', 'EBS017', 'EBS035', 'EBS064'];

function falla(datos) {
  try { cuentas.validarDatos(datos, true); return null; } catch (e) { return e; }
}

/* ---------------------------------------------------------------------
   Montaje del navegador simulado
   --------------------------------------------------------------------- */
function montar(cuenta, opciones) {
  opciones = opciones || {};
  const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/', pretendToBeVisual: true });
  const w = dom.window;
  const rol = cuenta.rol || 'enfermeria';
  const perfil = Object.assign({
    id: 7, rol: rol, nivel: roles.nivelDe(rol), rolEtiqueta: roles.etiquetaDeRol(rol), nombre: 'Prueba',
    tipoId: 'CC', documento: '1144099001', equipoCodigo: null, equiposApoyoCodigos: [],
    permisos: roles.permisosDe(rol), debeCambiarClave: false
  }, cuenta);
  const almacen = { aps_sesion_usuario: JSON.stringify(perfil) };
  if (opciones.catalogo) almacen.aps_catalogos_dinamicos = JSON.stringify({ equipos: opciones.catalogo });
  Object.defineProperty(w, 'localStorage', {
    value: {
      getItem: function (k) { return k in almacen ? almacen[k] : null; },
      setItem: function (k, v) { almacen[k] = String(v); },
      removeItem: function (k) { delete almacen[k]; }
    },
    configurable: true
  });
  w.navigator.geolocation = { getCurrentPosition: function () {} };
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.Headers = Headers;
  w.Request = Request;
  w.__enviados = [];
  w.fetch = opciones.fetch ? opciones.fetch(w) : function () { return Promise.reject(new Error('sin red')); };
  const fuentes = ['sesion.js', 'catalogos_sispro.js', 'catalogos.js', 'anexo.js', 'direccion.js', 'geocodificacion.js',
    'reglas.js', 'formulario.js', 'cups.js', 'correccion.js', 'pruebas/_boveda_abierta.js', 'captura_local.js', 'app.js',
    'roles.js', 'usuarios.js']
    .map(function (f) { return fs.readFileSync(path.join(RAIZ, f), 'utf8'); })
    .join('\n;\n');
  w.eval(fuentes + '\n;window.__datos = recolectarDatosFormulario; window.__cargar = cargarEncuestaEnFormulario;' +
    'window.__reiniciar = function () { document.getElementById("encuestaForm").reset(); reiniciarEstadoFormulario(); };' +
    'window.__llegaCatalogo = function (equipos) { fijarCatalogosDinamicos({ equipos: equipos }); pintarListaDeEquipos(); };');
  w.document.dispatchEvent(new w.Event('DOMContentLoaded', { bubbles: true }));
  const campo = function () { return w.document.getElementById('equipoSaludId'); };
  return {
    w: w,
    d: w.document,
    campo: campo,
    codigos: function () { return Array.prototype.map.call(campo().options || [], function (o) { return o.value; }).join(); },
    elegir: function (valor) {
      campo().value = valor;
      campo().dispatchEvent(new w.Event('input', { bubbles: true }));
      campo().dispatchEvent(new w.Event('change', { bubbles: true }));
    },
    codigoFicha: function () { return w.document.getElementById('codigoFicha').value; },
    heredado: function () { return w.document.getElementById('planViviendaEbs').value; },
    datos: function () { return w.__datos(w.document.getElementById('encuestaForm')); }
  };
}

(async function () {
  /* ===================================================================== */
  console.log('\n=== 1. La cuenta: reglas del servidor (_usuarios.js) ===');
  const BASE = { documento: '1144099001', tipoId: 'CC', nombre: 'Persona de prueba', rol: 'psicologia' };
  if (!roles.ROLES || !roles.ROLES.psicologia) BASE.rol = 'enfermeria';

  let d = cuentas.validarDatos(Object.assign({}, BASE, { apoyaCualquierEbs: true }), true);
  check('con la casilla no hace falta ningún EBS', d.apoyaCualquierEbs === true && d.equipo === null && d.apoyo.length === 0, d);

  d = cuentas.validarDatos(Object.assign({}, BASE, { apoyaCualquierEbs: true, equipo: 'EBS004', apoyo: ['EBS006'] }), true);
  check('con la casilla, los EBS fijos que vengan se descartan', d.equipo === null && d.apoyo.length === 0 && d.apoyaCualquierEbs, d);

  d = cuentas.validarDatos(Object.assign({}, BASE, { apoyo: 'cualquiera' }), true);
  check('por lote o Excel: «CUALQUIERA» en la lista de EBS', d.apoyaCualquierEbs === true && d.apoyo.length === 0, d);

  d = cuentas.validarDatos(Object.assign({}, BASE, { apoyaCualquierEbs: 'sí' }), true);
  check('por lote o Excel: «sí» en apoyaCualquierEbs', d.apoyaCualquierEbs === true, d);

  d = cuentas.validarDatos(Object.assign({}, BASE, { equipo: 'EBS004' }), true);
  check('sin la casilla, todo como antes', d.apoyaCualquierEbs === false && d.equipo === 'EBS004', d);

  d = cuentas.validarDatos(Object.assign({}, BASE, { rol: 'auxiliar_enfermeria', apoyaCualquierEbs: true }), true);
  check('también para el personal técnico', d.apoyaCualquierEbs === true, d);

  let e = falla(Object.assign({}, BASE, { apoyaCualquierEbs: false }));
  check('sin la casilla y sin EBS se sigue rechazando', e && e.campo === 'equipo', e && e.message);

  d = cuentas.validarDatos(Object.assign({}, BASE, { rol: 'lider_ebs', cargo: 'Zona Norte', apoyaCualquierEbs: true }), true);
  check('la coordinación no la lleva: ya indica el EBS de cada visita', d.apoyaCualquierEbs === false, d);

  d = cuentas.validarDatos(Object.assign({}, BASE, { rol: 'administrador', apoyaCualquierEbs: true }), true);
  check('el administrador no la lleva', d.apoyaCualquierEbs === false, d);

  e = falla(Object.assign({}, BASE, { rol: 'maestro', apoyaCualquierEbs: true }));
  check('el maestro no la lleva: sigue necesitando su EBS', e && e.campo === 'equipo', e && e.message);

  /* ===================================================================== */
  console.log('\n=== 2. El ítem 10 de quien apoya a cualquier EBS (sesion.js) ===');
  const CUALQUIERA = { equipoCodigo: null, equiposApoyoCodigos: ['EBS017'], apoyaCualquierEbs: true };
  let m = montar(CUALQUIERA, { catalogo: REGISTRADOS });
  await esperar(60);
  check('es una lista', m.campo().tagName === 'SELECT');
  check('con todos los EBS registrados, sin ninguno elegido',
    m.codigos() === ',' + REGISTRADOS.join() && m.campo().value === '', m.codigos());
  check('un solo control con su id y su nombre', m.campo().name === 'equipoSaludId' &&
    m.d.querySelectorAll('[name="equipoSaludId"]').length === 1);
  check('sin elegir, no manda ningún EBS', !m.datos().equipoSaludId, m.datos().equipoSaludId);
  m.elegir('EBS035');
  check('elegir cambia el código de la ficha', /^76001-EBS035-/.test(m.codigoFicha()), m.codigoFicha());
  check('y el plan lo hereda', m.heredado() === 'EBS035', m.heredado());
  check('y va en los datos', m.datos().equipoSaludId === 'EBS035', m.datos().equipoSaludId);
  m.w.SESION.aplicarEnFormulario(m.d.getElementById('encuestaForm'));
  check('confirmar la sesión no borra lo elegido', m.campo().value === 'EBS035', m.campo().value);
  m.w.__llegaCatalogo(REGISTRADOS.concat(['EBS074']));
  check('llega un EBS nuevo al catálogo: aparece y lo elegido sigue',
    m.codigos() === ',' + REGISTRADOS.concat(['EBS074']).join() && m.campo().value === 'EBS035', m.codigos());
  m.w.__reiniciar();
  check('una ficha nueva vuelve a pedirlo', m.campo().value === '' && m.campo().tagName === 'SELECT');
  const nota = m.d.querySelector('#encuestaForm [data-sesion="nota"]');
  check('la nota del formulario lo explica', nota && /cualquier EBS/.test(nota.textContent), nota && nota.textContent);
  check('la cabecera dice «Apoya a cualquier EBS»', /Apoya a cualquier EBS/.test(m.d.getElementById('appUsuario').textContent),
    m.d.getElementById('appUsuario').textContent);

  console.log('\n=== 3. Sin catálogo todavía (primera vez sin señal) ===');
  m = montar({ equipoCodigo: null, equiposApoyoCodigos: [], apoyaCualquierEbs: true });
  await esperar(60);
  check('se puede escribir, con la lista de los registrados',
    m.campo().tagName === 'INPUT' && !m.campo().readOnly && m.campo().getAttribute('list') === 'listaEquiposEbs', m.campo().tagName);
  m.campo().value = 'ebs006';
  m.campo().dispatchEvent(new m.w.Event('input', { bubbles: true }));
  m.w.__llegaCatalogo(REGISTRADOS);
  check('al llegar el catálogo pasa a lista y conserva lo escrito',
    m.campo().tagName === 'SELECT' && m.campo().value === 'EBS006', { tag: m.campo().tagName, valor: m.campo().value });
  check('y el código de la ficha lo lleva', /^76001-EBS006-/.test(m.codigoFicha()), m.codigoFicha());

  m = montar({ equipoCodigo: null, equiposApoyoCodigos: ['EBS017'], apoyaCualquierEbs: true });
  await esperar(60);
  check('con EBS ya trabajados y sin catálogo, al menos esos en la lista',
    m.campo().tagName === 'SELECT' && m.codigos() === ',EBS017', m.codigos());

  console.log('\n=== 4. Corregir una ficha de un EBS que ya no está registrado ===');
  m = montar(CUALQUIERA, { catalogo: REGISTRADOS });
  await esperar(60);
  m.w.__cargar({ codigoFicha: '76001-EBS090-AAAA-0001-20261120', equipoSaludId: 'EBS090', consentimiento: 'si', familias: [] });
  check('muestra el EBS de la ficha', m.campo().value === 'EBS090', m.campo().value);
  m.w.SESION.aplicarEnFormulario(m.d.getElementById('encuestaForm'));
  check('confirmar la sesión no lo pierde', m.campo().value === 'EBS090', m.campo().value);
  m.w.__llegaCatalogo(REGISTRADOS);
  check('ni que llegue el catálogo a media corrección', m.campo().value === 'EBS090', m.campo().value);
  m.w.__reiniciar();
  check('al salir de la corrección ya no está en la lista', m.codigos() === ',' + REGISTRADOS.join() && m.campo().value === '',
    m.codigos());

  console.log('\n=== 5. Los demás, igual que antes ===');
  m = montar({ equipoCodigo: 'EBS004' }, { catalogo: REGISTRADOS });
  await esperar(60);
  check('con un solo EBS, fijo', m.campo().tagName === 'INPUT' && m.campo().value === 'EBS004' && m.campo().readOnly);
  m = montar({ equipoCodigo: null, equiposApoyoCodigos: ['EBS006', 'EBS064'] }, { catalogo: REGISTRADOS });
  await esperar(60);
  check('con su lista de EBS, sólo esos', m.codigos() === ',EBS006,EBS064', m.codigos());
  m = montar({ rol: 'lider_ebs', apoyaCualquierEbs: true }, { catalogo: REGISTRADOS });
  await esperar(60);
  check('la coordinación sigue escribiéndolo con la lista de los registrados',
    m.campo().tagName === 'INPUT' && !m.campo().readOnly && m.campo().getAttribute('list') === 'listaEquiposEbs');

  /* ===================================================================== */
  console.log('\n=== 6. El formulario de usuarios (usuarios.js) ===');
  const LISTADO = [
    { id: 21, tipoId: 'CC', documento: '1144099021', nombre: 'PERSONA ENFOQUE', rol: 'enfermeria', rolEtiqueta: 'Enfermería',
      perfil: 'enfermeria', equipo: null, apoyo: [], apoyaCualquierEbs: true, activo: true, debeCambiarClave: false },
    { id: 22, tipoId: 'CC', documento: '1144099022', nombre: 'PERSONA FIJA', rol: 'enfermeria', rolEtiqueta: 'Enfermería',
      perfil: 'enfermeria', equipo: 'EBS004', apoyo: [], apoyaCualquierEbs: false, activo: true, debeCambiarClave: false }
  ];
  const conApi = function (w) {
    return function (url, op) {
      if (String(url).indexOf('/api/usuarios') === -1) return Promise.reject(new Error('sin red'));
      const respuesta = function (cuerpo) {
        return Promise.resolve({ ok: true, status: 200, headers: { get: function () { return null; } },
          json: function () { return Promise.resolve(cuerpo); } });
      };
      if (op && op.method === 'POST') {
        const cuerpo = JSON.parse(op.body);
        w.__enviados.push(cuerpo);
        return respuesta({ usuario: Object.assign({}, LISTADO[0], cuerpo, { id: cuerpo.id ? Number(cuerpo.id) : 99, rolEtiqueta: 'Enfermería' }),
          claveTemporal: 'Temporal-Prueba-1' });
      }
      return respuesta({ usuarios: LISTADO });
    };
  };
  m = montar({ rol: 'administrador', equipoCodigo: null, id: 1 }, { catalogo: REGISTRADOS, fetch: conApi });
  await esperar(60);
  const $ = function (id) { return m.d.getElementById(id); };
  /* En el navegador, formUsuario.id es el campo oculto «id» (los nombres de
     los campos de un formulario tapan sus propiedades); jsdom devuelve el
     atributo id. Se iguala al navegador para que el formulario abra. */
  const formularioUsuario = $('formUsuario');
  Object.defineProperty(formularioUsuario, 'id', {
    configurable: true,
    get: function () { return formularioUsuario.elements.namedItem('id'); }
  });
  m.w.USUARIOS.abrir();
  await esperar(60);
  const filas = Array.from(m.d.querySelectorAll('#usuariosTableBody tr'));
  check('la lista dice «Apoya a cualquier EBS» en su fila', filas[0] && /Apoya a\s*cualquier EBS/.test(filas[0].textContent),
    filas[0] && filas[0].textContent);
  $('usuariosFiltroTexto').value = 'cualquier';
  $('usuariosFiltroTexto').dispatchEvent(new m.w.Event('input', { bubbles: true }));
  check('el buscador la encuentra con «cualquier»', m.d.querySelectorAll('#usuariosTableBody tr').length === 1);
  $('usuariosFiltroTexto').value = '';
  $('usuariosFiltroTexto').dispatchEvent(new m.w.Event('input', { bubbles: true }));

  $('btnNuevoUsuario').click();
  await esperar(20);
  $('usuarioRol').value = 'enfermeria';
  $('usuarioRol').dispatchEvent(new m.w.Event('change', { bubbles: true }));
  check('una enfermera nueva ve la casilla', !$('usuarioCampoEquipo').hidden && !$('usuarioEbsCualquieraCampo').hidden);
  check('sin marcar, se agregan EBS como siempre', !$('usuarioEbsAgregar').closest('.usuarios-ebs__agregar').hidden);
  $('usuarioEbsCualquiera').checked = true;
  $('usuarioEbsCualquiera').dispatchEvent(new m.w.Event('change', { bubbles: true }));
  check('al marcarla se ocultan la lista de EBS y «sólo los apoya»',
    $('usuarioEbsLista').hidden && $('usuarioEbsAgregar').closest('.usuarios-ebs__agregar').hidden && $('usuarioEbsSoloApoyaCampo').hidden);
  check('y la ayuda explica que elige el EBS en cada ficha', /ítem 10/.test($('usuarioEbsAyuda').textContent) &&
    /reportes/.test($('usuarioEbsAyuda').textContent), $('usuarioEbsAyuda').textContent);
  $('usuarioDocumento').value = '1144099031';
  $('usuarioNombre').value = 'Nueva Enfoque';
  $('formUsuario').dispatchEvent(new m.w.Event('submit', { bubbles: true, cancelable: true }));
  await esperar(60);
  const enviado = m.w.__enviados[0] || {};
  check('se crea sin EBS fijos y con la casilla', enviado.accion === 'crear' && enviado.apoyaCualquierEbs === true &&
    enviado.equipo === null && Array.isArray(enviado.apoyo) && enviado.apoyo.length === 0, enviado);

  $('btnNuevoUsuario').click();
  await esperar(20);
  $('usuarioRol').value = 'enfermeria';
  $('usuarioRol').dispatchEvent(new m.w.Event('change', { bubbles: true }));
  check('un formulario nuevo empieza sin marcar', !$('usuarioEbsCualquiera').checked &&
    !$('usuarioEbsAgregar').closest('.usuarios-ebs__agregar').hidden);
  $('usuarioEbsCualquiera').checked = true;
  $('usuarioEbsCualquiera').dispatchEvent(new m.w.Event('change', { bubbles: true }));
  $('usuarioRol').value = 'lider_ebs';
  $('usuarioRol').dispatchEvent(new m.w.Event('change', { bubbles: true }));
  check('para la coordinación la casilla no aparece y se desmarca',
    $('usuarioEbsCualquieraCampo').hidden && !$('usuarioEbsCualquiera').checked);
  $('btnCancelarUsuario').click();

  m.d.querySelector('[data-modificar="21"]').click();
  await esperar(20);
  check('al modificar la cuenta, la casilla viene marcada', $('usuarioEbsCualquiera').checked &&
    !$('usuarioEbsCualquieraCampo').hidden && $('usuarioEbsLista').hidden);
  $('usuarioEbsCualquiera').checked = false;
  $('usuarioEbsCualquiera').dispatchEvent(new m.w.Event('change', { bubbles: true }));
  m.d.getElementById('usuarioEbsAgregar').value = 'EBS006';
  m.d.getElementById('usuarioEbsAgregar').dispatchEvent(new m.w.Event('change', { bubbles: true }));
  $('formUsuario').dispatchEvent(new m.w.Event('submit', { bubbles: true, cancelable: true }));
  await esperar(60);
  const modificado = m.w.__enviados[m.w.__enviados.length - 1] || {};
  check('desmarcarla y elegir un EBS lo deja como una cuenta de siempre',
    modificado.accion === 'modificar' && modificado.apoyaCualquierEbs === false && modificado.equipo === 'EBS006', modificado);

  m.d.querySelector('[data-modificar="22"]').click();
  await esperar(20);
  check('una cuenta de EBS fijo no viene marcada', !$('usuarioEbsCualquiera').checked && !$('usuarioEbsLista').hidden);

  console.log('\n---------------------------------------------');
  console.log('Pasadas: ' + pasadas + '   Fallidas: ' + fallidas);
  process.exit(fallidas ? 1 : 0);
})().catch(function (error) { console.error(error); process.exit(1); });
