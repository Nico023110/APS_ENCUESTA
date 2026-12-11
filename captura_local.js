/* =========================================================================
   Encuesta_APS — La ficha en curso, en el dispositivo
   -------------------------------------------------------------------------
   Dos cosas que la captura sin señal necesita y que no existían:

   1. CÓDIGO DE LA FICHA (ítem 15, RN-015)
      La regla dice que el código lo genera el sistema y que, sin conexión,
      lleva un prefijo de dispositivo que garantiza que no se repita al
      sincronizar. El campo era texto libre («Ej. CF001»): dos equipos podían
      escribir el mismo código, y el servidor, que reconoce la ficha por su
      código, tomaba la segunda por una corrección de la primera. Tampoco
      había con qué reconocer un reenvío: si la señal se caía justo después de
      que el servidor guardara, la ficha quedaba pendiente y al sincronizarla
      no había forma de saber que ya estaba.

      Ahora se genera al empezar cada ficha:

          76001-EBS12-K7Q3-0042-20260924
          municipio · equipo · dispositivo · consecutivo · fecha de captura

      El dispositivo es un identificador al azar que se crea una vez y se
      guarda en el navegador; el consecutivo cuenta las fichas guardadas en
      ese dispositivo. Con el mismo código en cada reenvío, el servidor
      reemplaza la ficha en vez de duplicarla.

   2. BORRADOR AUTOMÁTICO
      Lo diligenciado antes de pulsar «Guardar» sólo existía en pantalla. Si
      Android cerraba la pestaña en segundo plano, se agotaba la batería o se
      recargaba la página, se perdía la visita entera. Ahora la ficha en curso
      se guarda en el dispositivo poco después de cada cambio, y al abrir la
      aplicación se recupera.

      Hay un solo borrador por usuario: el de la ficha que está en el
      formulario. Se borra al guardarla, al limpiar el formulario o al
      descartarlo. Guarda también si la ficha era una corrección, para
      reabrirla como corrección y no como una visita nueva.

      Borradores y fichas sin terminar van cifrados (boveda.js). Sin la llave no
      se lee ni se escribe nada, y por eso, antes de soltarla al bloquear, se
      escribe lo que haya en el formulario.
   ========================================================================= */

'use strict';

/* =========================================================
   0. ALMACENAMIENTO
   ========================================================= */

/* El navegador puede negar el almacenamiento (modo privado, cuota llena): se
   devuelve null o false en vez de dejar que la excepción tumbe el formulario. */
function leerLocal(clave) {
  try { return localStorage.getItem(clave); } catch (error) { return null; }
}

function escribirLocal(clave, valor) {
  for (;;) {
    try {
      localStorage.setItem(clave, valor);
      return true;
    } catch (error) {
      /* Antes de rendirse se suelta lo que ya está en la base (app.js): la ficha
         en curso vale más que una copia de lo ya subido. */
      let libero = false;
      try { libero = typeof soltarCopiaYaSubida === 'function' && soltarCopiaYaSubida(); } catch (e) { /* tampoco cupo */ }
      if (libero) continue;
      console.warn('No fue posible escribir ' + clave + ' en el dispositivo:', error);
      return false;
    }
  }
}

function borrarLocal(clave) {
  try { localStorage.removeItem(clave); } catch (error) { /* sin almacenamiento */ }
}

/* Lo mismo para lo que tiene datos de personas: cifrado. Lo que no se alcanzó a
   cifrar por falta de espacio (cifrarBorradoresEnClaro) se sigue leyendo en claro,
   antes que perderlo de vista. */
function leerPrivado(clave) {
  const texto = BOVEDA.leerTexto(clave);
  return texto !== null || !BOVEDA.abierta() ? texto : leerLocal(clave);
}

function escribirPrivado(clave, texto) {
  let sello;
  try {
    sello = BOVEDA.sellarTexto(clave, texto);
  } catch (error) {
    console.warn('No fue posible cifrar lo que había que guardar:', error);
    return false;
  }
  return escribirLocal(sello.clave, sello.valor);
}

function borrarPrivado(clave) {
  try { BOVEDA.borrarTexto(clave); } catch (error) { console.warn('No fue posible borrar lo guardado:', error); }
  if (BOVEDA.abierta()) borrarLocal(clave);
}

/* =========================================================
   1. CÓDIGO DE LA FICHA (ítem 15, RN-015)
   ========================================================= */

const CLAVE_DISPOSITIVO = 'aps_dispositivo';
const CLAVE_CONSECUTIVO_FICHA = 'aps_consecutivo_ficha';

/* Sin 0/O ni 1/I/L: el código se dicta y se coteja contra el papel. */
const ALFABETO_DISPOSITIVO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const LARGO_DISPOSITIVO = 4;
const EQUIPO_SIN_ASIGNAR = 'SINEQ';

/* Código generado al empezar la ficha que está en el formulario, con sus
   partes, mientras no se haya guardado. */
let codigoEnCurso = null;

function identificadorDeDispositivo() {
  const guardado = leerLocal(CLAVE_DISPOSITIVO);
  if (guardado && new RegExp('^[' + ALFABETO_DISPOSITIVO + ']{' + LARGO_DISPOSITIVO + '}$').test(guardado)) {
    return guardado;
  }

  const azar = new Uint8Array(LARGO_DISPOSITIVO);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(azar);
  } else {
    for (let i = 0; i < azar.length; i++) azar[i] = Math.floor(Math.random() * 256);
  }

  const nuevo = Array.prototype.map.call(azar, function (byte) {
    return ALFABETO_DISPOSITIVO[byte % ALFABETO_DISPOSITIVO.length];
  }).join('');

  escribirLocal(CLAVE_DISPOSITIVO, nuevo);
  return nuevo;
}

function ultimoConsecutivoDeFicha() {
  const numero = parseInt(leerLocal(CLAVE_CONSECUTIVO_FICHA), 10);
  return Number.isFinite(numero) && numero > 0 ? numero : 0;
}

/* AAAAMMDD en la hora local del dispositivo: es la fecha de la visita. */
function fechaCompacta(fecha) {
  return String(fecha.getFullYear()) +
    String(fecha.getMonth() + 1).padStart(2, '0') +
    String(fecha.getDate()).padStart(2, '0');
}

function componerCodigoFicha(consecutivo, fecha) {
  const municipio = document.getElementById('municipio');
  const equipo = document.getElementById('equipoSaludId');

  const codigoMunicipio = (municipio && municipio.value) || CAT_MUNICIPIO.codigo;
  const codigoEquipo = String((equipo && equipo.value) || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '') || EQUIPO_SIN_ASIGNAR;

  return [
    codigoMunicipio,
    codigoEquipo,
    identificadorDeDispositivo(),
    String(consecutivo).padStart(4, '0'),
    fecha
  ].join('-');
}

/** Asigna el código de una ficha nueva. Se llama al dejar el formulario en blanco. */
function asignarCodigoFicha() {
  const campo = document.getElementById('codigoFicha');
  if (!campo) return;

  const consecutivo = ultimoConsecutivoDeFicha() + 1;
  const fecha = fechaCompacta(new Date());
  const codigo = componerCodigoFicha(consecutivo, fecha);

  codigoEnCurso = { codigo: codigo, consecutivo: consecutivo, fecha: fecha };
  campo.value = codigo;
}

/* Ítem 16 (fecha de caracterización): ya no se prediligencia. La visita y la
   subida al sistema son días distintos cuando la ficha se pasa después, y una
   fecha puesta sola pasaba como la de la visita (decisión de la E.S.E.,
   2026-11-10). La escribe quien caracteriza; la de subida la fija el servidor
   (aps.ficha.capturada_en). */

/**
 * El equipo lo escribe la sesión al reiniciar el formulario, y puede llegar
 * después —la sesión se confirma con el servidor al abrir— o escribirlo a
 * mano un administrador. Mientras la ficha conserve el código que se le
 * generó, el código sigue al equipo. Uno recuperado de un borrador o de una
 * corrección no se toca: ya es el código de esa ficha.
 */
function actualizarCodigoPorEquipo() {
  const campo = document.getElementById('codigoFicha');
  if (!campo) return;
  if (!codigoEnCurso || campo.value !== codigoEnCurso.codigo) {
    completarEquipoDeFichaRetomada(campo);
    return;
  }

  const anterior = codigoEnCurso.codigo;
  const codigo = componerCodigoFicha(codigoEnCurso.consecutivo, codigoEnCurso.fecha);
  codigoEnCurso.codigo = codigo;
  campo.value = codigo;
  if (codigo !== anterior) pasarAlCodigoNuevo(anterior, codigo);
}

/**
 * Una ficha sin terminar que se retoma conserva su código, pero «SINEQ» no es
 * un EBS: sólo dice que faltaba al empezarla. En cuanto la ficha tiene EBS,
 * esa parte pasa a ser el EBS; celular, consecutivo y fecha no cambian.
 * Las fichas que se dejaban para después sin EBS quedaban guardadas con
 * «SINEQ» para siempre (diciembre de 2026).
 *
 * No se toca una corrección, un código digitado a mano, ni uno cuyo número
 * ya tenga otra ficha —guardada o sin terminar—: sería la copia que el
 * historial marca como tal, y con el mismo código se mezclarían.
 */
function completarEquipoDeFichaRetomada(campo) {
  if (typeof encuestaEnCorreccion !== 'undefined' && encuestaEnCorreccion) return;
  const anterior = String(campo.value || '');
  const partes = anterior.split('-');
  if (partes[1] !== EQUIPO_SIN_ASIGNAR || !identidadDeCodigo(anterior)) return;

  const control = document.getElementById('equipoSaludId');
  const equipo = String((control && control.value) || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!equipo || equipo === EQUIPO_SIN_ASIGNAR) return;

  const guardadas = typeof obtenerEncuestasParaMostrar === 'function' ? obtenerEncuestasParaMostrar() : [];
  const otras = guardadas.concat(leerFichasEnCurso());
  if (codigoYaGuardadoDe({ codigoFicha: anterior, correccion: null }, otras)) return;

  const nuevo = [partes[0], equipo, partes[2], partes[3], partes[4]].join('-');
  campo.value = nuevo;
  pasarAlCodigoNuevo(anterior, nuevo);
}

/**
 * La ficha que nombra un código generado, sin el equipo: municipio,
 * dispositivo, consecutivo y fecha. El equipo es la única parte que cambia
 * mientras la ficha está en pantalla (actualizarCodigoPorEquipo); las demás
 * quedan fijas al empezarla. null si el código no lo generó la aplicación
 * («CF001» digitado a mano).
 */
function identidadDeCodigo(codigo) {
  const partes = String(codigo || '').split('-');
  if (partes.length !== 5 || !/^\d{4,}$/.test(partes[3]) || !/^\d{8}$/.test(partes[4])) return null;
  return [partes[0], partes[2], partes[3], partes[4]].join('-');
}

/**
 * Tras guardar una ficha nueva en el dispositivo, su consecutivo queda
 * usado. Se lee del propio código porque la ficha puede venir de un borrador
 * empezado antes de guardar otras.
 */
function confirmarCodigoFicha(codigo) {
  if (!reservarConsecutivoDeFicha(codigo)) return;
  codigoEnCurso = null;
}

/**
 * Deja usado el consecutivo de un código de este dispositivo; los de otro
 * dispositivo no se tocan (devuelve false). Lo usa también la lista de fichas
 * sin terminar: una ficha que se deja a medias para empezar otra ya tiene su
 * código, y la siguiente no puede nacer con el mismo.
 */
function reservarConsecutivoDeFicha(codigo) {
  const partes = String(codigo || '').split('-');
  if (partes.length !== 5 || partes[2] !== identificadorDeDispositivo()) return false;

  const consecutivo = parseInt(partes[3], 10);
  if (Number.isFinite(consecutivo) && consecutivo > ultimoConsecutivoDeFicha()) {
    escribirLocal(CLAVE_CONSECUTIVO_FICHA, String(consecutivo));
  }
  return true;
}

/**
 * El campo es de sólo lectura, y la carga de una corrección no escribe en
 * controles de sólo lectura (los trata como calculados). Sin reponerlo, la
 * ficha corregida se guardaba con un código nuevo: una segunda ficha en vez
 * de reemplazar la que se corregía.
 */
function reponerCodigoFicha(encuesta) {
  const campo = document.getElementById('codigoFicha');
  if (campo && encuesta && encuesta.codigoFicha) campo.value = String(encuesta.codigoFicha);
}

/* =========================================================
   2. BORRADOR AUTOMÁTICO
   ========================================================= */

const PREFIJO_BORRADOR = 'aps_borrador_';
const VERSION_BORRADOR = 1;

/* Pausa tras el último cambio antes de escribir: guardar en cada tecla
   serializaría la ficha entera decenas de veces por segundo en una tablet. */
const ESPERA_BORRADOR_MS = 1200;

let temporizadorBorrador = null;

/* Valor de cada campo en el formulario recién reiniciado o recién cargado.
   Una ficha cuenta como empezada sólo cuando el encuestador eligió o escribió
   algo en algún campo. Antes se comparaba el formulario entero, y bastaba con
   pulsar «Agregar otra familia» o «Agregar integrante» —bloques vacíos, sin
   un solo dato— para que al reabrir apareciera una «ficha sin terminar». */
let valoresDeReferencia = null;

let avisoSinEspacioMostrado = false;

/* Campos que no dicen que el encuestador haya empezado una ficha: el
   consentimiento, que por sí solo no es una ficha empezada, y la marca
   interna de corrección. Los que escribe el sistema —firma de la sesión,
   código, cálculos— se reconocen por estar fijos o ser de sólo lectura. */
const CAMPOS_FUERA_DEL_BORRADOR = ['consentimiento', 'yaRegistradaEnLaBase'];

function claveBorrador() {
  const usuario = typeof SESION !== 'undefined' && SESION.usuario ? SESION.usuario() : null;
  return PREFIJO_BORRADOR + (usuario && usuario.id ? usuario.id : 'local');
}

function formularioDeCaptura() {
  return document.getElementById('encuestaForm');
}

/** Los controles que el encuestador diligencia, con la llave de cada valor. */
function valoresDiligenciables(formulario) {
  const valores = new Map();
  Array.prototype.forEach.call(formulario.querySelectorAll('input[name], select[name], textarea[name]'), function (control) {
    const nombre = control.getAttribute('name');
    const hoja = nombre.slice(nombre.lastIndexOf('.') + 1);
    if (CAMPOS_FUERA_DEL_BORRADOR.indexOf(hoja) !== -1) return;
    if (control.type === 'hidden' || control.readOnly || control.disabled) return;
    if (control.classList.contains('is-sesion') || control.classList.contains('is-fijo')) return;
    if (control.dataset.autoasignado === 'si') return;

    if (control.type === 'checkbox' || control.type === 'radio') {
      valores.set(nombre + '=' + control.value, control.checked ? 'si' : '');
    } else {
      valores.set(nombre, String(control.value || '').trim());
    }
  });
  return valores;
}

/**
 * ¿El encuestador eligió o escribió algo? Un campo cuenta si tiene valor y
 * ese valor no es el que traía el formulario al empezar: los preseleccionados
 * (UZPE, la fecha de hoy) o lo cargado de una corrección no son diligenciar.
 */
function fichaTieneDatos() {
  const formulario = formularioDeCaptura();
  if (!formulario || valoresDeReferencia === null) return false;
  let tiene = false;
  valoresDiligenciables(formulario).forEach(function (valor, llave) {
    if (!tiene && valor !== '' && valoresDeReferencia.get(llave) !== valor) tiene = true;
  });
  return tiene;
}

/** Lo que hay ahora en el formulario pasa a ser «sin cambios». */
function marcarFormularioLimpio() {
  clearTimeout(temporizadorBorrador);
  const formulario = formularioDeCaptura();
  if (!formulario) return;
  valoresDeReferencia = valoresDiligenciables(formulario);
}

function leerBorrador() {
  const crudo = leerPrivado(claveBorrador());
  if (!crudo) return null;
  try {
    const borrador = JSON.parse(crudo);
    return borrador && borrador.version === VERSION_BORRADOR && borrador.datos ? borrador : null;
  } catch (error) {
    console.warn('El borrador guardado no se pudo leer y se descarta:', error);
    borrarPrivado(claveBorrador());
    return null;
  }
}

function descartarBorrador() {
  clearTimeout(temporizadorBorrador);
  /* Guardada en la base, descartada o cancelada: deja de estar sin terminar. */
  const actual = leerBorrador();
  if (actual) olvidarEnCurso(claveDeBorrador(actual));
  borrarPrivado(claveBorrador());
  ocultarAvisoBorrador();
  actualizarEstadoAvance(null);
}

function programarBorrador() {
  clearTimeout(temporizadorBorrador);
  temporizadorBorrador = setTimeout(guardarBorradorAhora, ESPERA_BORRADOR_MS);
}

function guardarBorradorAhora() {
  clearTimeout(temporizadorBorrador);
  const formulario = formularioDeCaptura();
  if (!formulario || valoresDeReferencia === null) return;

  /* Bloqueada: lo que había se escribió al bloquear, y debajo del velo no cambia. */
  if (!BOVEDA.abierta()) return;

  /* Sin autorización no hay captura (RN-001): nada que conservar. */
  if (obtenerConsentimiento() === 'no') return;

  /* Sin ningún campo diligenciado no hay ficha empezada. Si había un
     borrador —se escribió algo y después se borró—, deja de haberlo. */
  if (!fichaTieneDatos()) {
    if (leerBorrador()) descartarBorrador();
    return;
  }

  const datos = recolectarDatosFormulario(formulario);

  const borrador = {
    version: VERSION_BORRADOR,
    guardadoEn: new Date().toISOString(),
    codigoFicha: datos.codigoFicha || null,
    correccion: encuestaEnCorreccion
      ? {
        id: encuestaEnCorreccion,
        desdeServidor: correccionDesdeServidor || null,
        /* RN-228: el modo y los bloqueos del plan vuelven con el borrador. */
        bloqueoPlan: typeof bloqueoPlanActivo !== 'undefined' ? bloqueoPlanActivo : null
      }
      : null,
    datos: datos
  };

  const escrito = escribirPrivado(claveBorrador(), JSON.stringify(borrador)) && recordarEnCurso(borrador);
  if (!escrito && !avisoSinEspacioMostrado) {
    avisoSinEspacioMostrado = true;
    mostrarNotificacion(
      'No hay espacio en el dispositivo para guardar la ficha en curso. ' +
      'Sincronice las fichas pendientes para liberar espacio; hasta entonces, no cierre la aplicación.',
      'warning');
  }
  if (escrito) actualizarEstadoAvance(borrador.guardadoEn);
  return escrito;
}

/* --- 2.0 Fichas sin terminar ----------------------------------------------
   El borrador de arriba es la ficha que está en el formulario. Además, cada
   ficha empezada queda en una lista del dispositivo hasta que se guarda en la
   base o se descarta: el historial la muestra como «sin terminar · no
   cargada» con «Continuar», y empezar otra ficha no la pierde. Es el
   pre-guardado que pidió la E.S.E. (observaciones del 19-10-2026): se guarda
   solo, poco después de cada cambio, y con «Guardar avance» al momento. */
const PREFIJO_EN_CURSO = 'aps_en_curso_';

function claveEnCurso() {
  const usuario = typeof SESION !== 'undefined' && SESION.usuario ? SESION.usuario() : null;
  return PREFIJO_EN_CURSO + (usuario && usuario.id ? usuario.id : 'local');
}

/* Una corrección se reconoce por la ficha que corrige; una ficha nueva, por
   su código, que se le asigna al empezarla. */
function claveDeBorrador(borrador) {
  if (borrador && borrador.correccion && borrador.correccion.id) return 'correccion:' + borrador.correccion.id;
  return 'ficha:' + ((borrador && borrador.codigoFicha) || 'sin-codigo');
}

function leerFichasEnCurso() {
  const crudo = leerPrivado(claveEnCurso());
  if (!crudo) return [];
  try {
    const lista = JSON.parse(crudo);
    return Array.isArray(lista)
      ? lista.filter(function (b) { return b && b.version === VERSION_BORRADOR && b.datos; })
      : [];
  } catch (error) {
    console.warn('La lista de fichas sin terminar no se pudo leer y se descarta:', error);
    borrarPrivado(claveEnCurso());
    return [];
  }
}

function recordarEnCurso(borrador) {
  reservarConsecutivoDeFicha(borrador && borrador.codigoFicha);
  const clave = claveDeBorrador(borrador);
  const lista = leerFichasEnCurso().filter(function (b) { return claveDeBorrador(b) !== clave; });
  lista.unshift(borrador);
  return escribirPrivado(claveEnCurso(), JSON.stringify(lista));
}

function olvidarEnCurso(clave) {
  const lista = leerFichasEnCurso();
  const quedan = lista.filter(function (b) { return claveDeBorrador(b) !== clave; });
  if (quedan.length !== lista.length) escribirPrivado(claveEnCurso(), JSON.stringify(quedan));
}

/**
 * El código de la ficha en pantalla cambió con el equipo (ítem 10): lo que ya
 * se había guardado de ella en el dispositivo pasa al código nuevo.
 *
 * Antes se quedaba con el anterior. Quien apoya a otro EBS empieza la ficha
 * sin equipo («SINEQ») y lo elige después; si para entonces ya se había
 * guardado el avance, la lista de fichas sin terminar conservaba esa copia con
 * el código viejo. Al guardar la ficha sólo salía la del código nuevo, y la
 * copia seguía en el historial como «sin terminar · no está en la base».
 * Completarla registraba la misma visita otra vez (diciembre de 2026).
 */
function pasarAlCodigoNuevo(anterior, nuevo) {
  if (typeof BOVEDA === 'undefined' || !BOVEDA.abierta()) return;
  const renombrar = function (borrador) {
    if (!borrador || (borrador.correccion && borrador.correccion.id) || borrador.codigoFicha !== anterior) return false;
    borrador.codigoFicha = nuevo;
    if (borrador.datos) borrador.datos.codigoFicha = nuevo;
    return true;
  };

  const lista = leerFichasEnCurso();
  let cambio = false;
  lista.forEach(function (borrador) { if (renombrar(borrador)) cambio = true; });
  if (cambio) escribirPrivado(claveEnCurso(), JSON.stringify(lista));

  const actual = leerBorrador();
  if (renombrar(actual)) escribirPrivado(claveBorrador(), JSON.stringify(actual));
}

/**
 * Las copias que dejó el error de arriba siguen en los dispositivos que lo
 * tuvieron. Una ficha sin terminar con el mismo municipio, dispositivo,
 * consecutivo y fecha que una ficha ya guardada, pero con otro equipo en el
 * código, es esa copia: devuelve el código con que quedó guardada, o null.
 * Las correcciones no cuentan: se reconocen por la ficha que corrigen.
 */
function codigoYaGuardadoDe(borrador, guardadas) {
  if (!borrador || (borrador.correccion && borrador.correccion.id)) return null;
  const identidad = identidadDeCodigo(borrador.codigoFicha);
  if (!identidad) return null;
  const otra = (guardadas || []).find(function (e) {
    return e && e.codigoFicha && e.codigoFicha !== borrador.codigoFicha && identidadDeCodigo(e.codigoFicha) === identidad;
  });
  return otra ? otra.codigoFicha : null;
}

/** Las fichas sin terminar de este usuario en este dispositivo, la más reciente primero. */
function obtenerFichasEnCurso() {
  return leerFichasEnCurso().map(function (borrador) {
    return Object.assign({ clave: claveDeBorrador(borrador) }, borrador);
  });
}

/* «Avance guardado en este equipo a las 10:42», junto a «Guardar avance». */
function actualizarEstadoAvance(iso) {
  const estado = document.getElementById('estadoAvance');
  if (!estado) return;
  if (!iso) {
    estado.textContent = '';
    return;
  }
  const hora = new Date(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  /* El texto es el de siempre; va en dos piezas para que la barra angosta
     del celular pueda mostrar sólo el visto y la hora (styles.css). */
  const frase = document.createElement('span');
  frase.className = 'form-nav__estado-frase';
  frase.textContent = 'Avance guardado en este equipo a las ';
  estado.textContent = '';
  estado.appendChild(frase);
  estado.appendChild(document.createTextNode(hora));
}

/* «Guardar avance»: lo mismo que el guardado automático, pero ya, y dicho. */
function guardarAvance(boton) {
  if (!fichaTieneDatos()) {
    actualizarEstadoAvance(null);
    const estado = document.getElementById('estadoAvance');
    if (estado) estado.textContent = 'Todavía no hay nada que guardar.';
    return;
  }
  if (guardarBorradorAhora()) {
    if (boton) {
      boton.classList.add('is-guardado');
      setTimeout(function () { boton.classList.remove('is-guardado'); }, 1600);
    }
    if (typeof mostrarAvisoBreve === 'function') {
      mostrarAvisoBreve('El avance de la ficha se guardó correctamente en este equipo.', 'success');
    }
  }
}

/* «Continuar» desde el historial: la ficha en pantalla, si la hay, queda en
   la lista; la elegida vuelve al formulario donde se dejó. */
function continuarFichaEnCurso(clave) {
  const elegida = leerFichasEnCurso().find(function (b) { return claveDeBorrador(b) === clave; });
  if (!elegida) {
    mostrarNotificacion('Esa ficha sin terminar ya no está en este equipo.', 'warning');
    return;
  }
  const actual = leerBorrador();
  if (actual && claveDeBorrador(actual) !== clave) guardarBorradorAhora();

  if (encuestaEnCorreccion) salirDeCorreccion();
  formularioDeCaptura().reset();
  reiniciarEstadoFormulario();
  escribirPrivado(claveBorrador(), JSON.stringify(elegida));
  restaurarBorrador(elegida);
}

/* «Descartar» desde el historial: se pierde lo diligenciado, así que se pregunta. */
function descartarFichaEnCurso(clave, alTerminar) {
  pedirConfirmacion({
    titulo: 'Descartar la ficha sin terminar',
    mensaje: 'Se borrará lo diligenciado en esta ficha, que no se ha cargado a la base. No se podrá recuperar.',
    textoConfirmar: 'Descartar',
    alConfirmar: function () {
      const actual = leerBorrador();
      if (actual && claveDeBorrador(actual) === clave) {
        reiniciarFichaEnCurso();
      } else {
        olvidarEnCurso(clave);
      }
      if (typeof alTerminar === 'function') alTerminar();
    }
  });
}

/* El formulario queda en blanco, sin tocar la lista de fichas sin terminar. */
function abrirFichaNueva() {
  if (encuestaEnCorreccion) salirDeCorreccion();
  clearTimeout(temporizadorBorrador);
  borrarPrivado(claveBorrador());
  ocultarAvisoBorrador();
  formularioDeCaptura().reset();
  reiniciarEstadoFormulario();
  actualizarEstadoAvance(null);
  const inicio = document.getElementById('seccion-1');
  if (inicio) inicio.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function guardarBorradorYEmpezarOtra() {
  /* Sin espacio en el dispositivo, limpiar el formulario perdería la ficha. */
  if (!guardarBorradorAhora()) {
    mostrarNotificacion('No se pudo guardar el borrador en este equipo. La encuesta sigue en pantalla.', 'warning');
    return;
  }
  abrirFichaNueva();
  mostrarAvisoBreve('Borrador guardado. Puede retomarlo desde el Historial.', 'success');
}

function descartarYEmpezarOtra() {
  reiniciarFichaEnCurso();
  const inicio = document.getElementById('seccion-1');
  if (inicio) inicio.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* «Empezar otra»: las dos preguntas —si está seguro y qué hacer con la de
   pantalla— van en un solo diálogo, para resolverlas con un toque. Sólo se
   pregunta lo que hace falta: una ficha en blanco no tiene nada que perder, y
   sin autorización (RN-001) no hay borrador que ofrecer. */
function empezarOtraFicha() {
  /* Tras el corte de la mudanza (mudanza.js) aquí ya no se empiezan fichas. */
  if (window.MUDANZA && !window.MUDANZA.permiteFichaNueva()) return;
  const enCorreccion = Boolean(encuestaEnCorreccion);
  const titulo = '¿Empezar otra encuesta?';
  const seguir = 'Seguir en esta encuesta';

  if (!fichaTieneDatos()) {
    if (!enCorreccion) {
      abrirFichaNueva();
      const estado = document.getElementById('estadoAvance');
      if (estado) estado.textContent = 'Esta encuesta está en blanco: ya puede diligenciarla.';
      return;
    }
    pedirConfirmacion({
      titulo: titulo,
      mensaje: '¿Está seguro? Saldrá de esta ficha, que no tiene cambios y queda como estaba.',
      textoConfirmar: 'Sí, empezar otra',
      textoCancelar: seguir,
      tono: 'primario',
      alConfirmar: abrirFichaNueva
    });
    return;
  }

  if (obtenerConsentimiento() === 'no') {
    pedirConfirmacion({
      titulo: titulo,
      mensaje: '¿Está seguro? Esta encuesta no tiene autorización, así que no se guarda como borrador.',
      textoConfirmar: 'Sí, empezar otra',
      textoCancelar: seguir,
      alConfirmar: descartarYEmpezarOtra
    });
    return;
  }

  pedirConfirmacion({
    titulo: titulo,
    mensaje: enCorreccion
      ? '¿Está seguro? Puede guardar sus cambios como borrador y retomarlos desde el Historial. ' +
        'Si los descarta, no se podrán recuperar; la ficha registrada queda como estaba.'
      : '¿Está seguro? Puede guardar esta encuesta como borrador y retomarla desde el Historial. ' +
        'Si la descarta, no se podrá recuperar.',
    textoConfirmar: 'Guardar borrador y empezar otra',
    textoCancelar: seguir,
    tono: 'primario',
    alConfirmar: guardarBorradorYEmpezarOtra,
    alterna: { texto: 'Descartar y empezar otra', alElegir: descartarYEmpezarOtra }
  });
}

/* --- 2.1 Recuperación ---------------------------------------------------- */

/**
 * Vuelve a poner el borrador en el formulario. Si era una corrección, se
 * reabre como corrección: al guardar reemplaza la ficha, no crea otra.
 */
function restaurarBorrador(borrador) {
  const datos = borrador.datos;

  cambiarVista('nueva');
  cargarEncuestaEnFormulario(datos, { nueva: !(borrador.correccion && borrador.correccion.id) });

  /* La carga de una ficha da por autorizada la que no trae consentimiento, y
     todas las guardadas lo traen. Un borrador puede no traerlo todavía, y
     marcar «SÍ» por el encuestado no es algo que el sistema pueda hacer. */
  if (!datos.consentimiento) {
    document.querySelectorAll('input[name="consentimiento"]').forEach(function (radio) {
      radio.checked = false;
    });
    aplicarBloqueoPorConsentimiento();
  }

  reponerCodigoFicha(borrador);

  if (borrador.correccion && borrador.correccion.id) {
    encuestaEnCorreccion = borrador.correccion.id;
    correccionDesdeServidor = borrador.correccion.desdeServidor || null;

    /* RN-228: qué filas del plan ya estaban registradas lo dice la ficha
       original —la traída de la base o la copia del dispositivo—, no el
       borrador, que mezcla lo registrado con lo que se estaba agregando. */
    const bloqueo = borrador.correccion.bloqueoPlan || null;
    if (bloqueo && typeof reponerBloqueosDePlan === 'function') {
      bloqueoPlanActivo = bloqueo;
      modoEvolucionPlan = bloqueo.evolucionPlan === true;
      const original = correccionDesdeServidor ||
        obtenerEncuestas().find(function (e) { return e.id === encuestaEnCorreccion; }) || null;
      /* RN-051: al completar integrantes, cuáles ya estaban también lo dice
         la ficha original; los del borrador después de ésos son los nuevos. */
      modoCompletarIntegrantes = bloqueo.completarIntegrantes === true && Boolean(original);
      integrantesRegistrados = modoCompletarIntegrantes ? registrosDeIntegrantes(original) : null;
      reponerBloqueosDePlan(original, datos);
    } else {
      mostrarAvisoDeCorreccion(datos);
    }
  }

  /* Una ficha que se empezó sin EBS y ya lo tiene pasa a llevarlo en el
     código; si todavía no lo tiene, se pide (app.js, revisarEquipoDeLaVisita). */
  if (!encuestaEnCorreccion) actualizarCodigoPorEquipo();
  const campoCodigo = document.getElementById('codigoFicha');
  mostrarAvisoBorrador(Object.assign({}, borrador, {
    codigoFicha: (campoCodigo && campoCodigo.value) || borrador.codigoFicha
  }));
}

function restaurarBorradorSiHay() {
  const borrador = leerBorrador();
  if (!borrador) return;

  /* El aviso sobre el formulario ya lo dice; un diálogo encima exigiría un
     toque más sin pedir ninguna decisión. */
  try {
    restaurarBorrador(borrador);
  } catch (error) {
    /* Un borrador que ya no encaja en el formulario (por ejemplo, tras una
       actualización) no debe impedir usar la aplicación. Se conserva por si
       se puede recuperar a mano, y se avisa. */
    console.error('No fue posible recuperar el borrador:', error);
    mostrarNotificacion('No fue posible recuperar la ficha sin terminar.', 'error');
  }
}

/**
 * Corregir otra ficha reemplaza lo que hay en el formulario. Si lo que hay es
 * una ficha sin terminar, se pregunta antes.
 * @returns {boolean} true si se puede seguir con la corrección.
 */
function confirmarAntesDeReemplazarBorrador(idCorreccion, continuar) {
  const borrador = leerBorrador();
  if (!borrador) return true;

  if (borrador.correccion && borrador.correccion.id === idCorreccion) {
    /* Es la misma corrección, con cambios sin guardar: se retoma ésa. */
    restaurarBorrador(borrador);
    return false;
  }

  /* La ficha en pantalla no se pierde: queda en el historial como sin
     terminar, y se sigue con la otra sin preguntar. */
  if (fichaTieneDatos()) guardarBorradorAhora();
  clearTimeout(temporizadorBorrador);
  borrarPrivado(claveBorrador());
  ocultarAvisoBorrador();
  return true;
}

/* --- 2.2 Aviso en el formulario ----------------------------------------- */

function formatearMomentoBorrador(iso) {
  const fecha = new Date(iso);
  if (isNaN(fecha.getTime())) return '';
  const dia = fecha.toLocaleDateString('es-CO', { day: 'numeric', month: 'long' });
  const hora = fecha.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return 'el ' + dia + ' a las ' + hora;
}

function mostrarAvisoBorrador(borrador) {
  let aviso = document.getElementById('avisoBorrador');

  if (!aviso) {
    aviso = document.createElement('div');
    aviso.id = 'avisoBorrador';
    aviso.className = 'aviso-borrador';
    aviso.setAttribute('role', 'status');

    const icono = document.createElement('i');
    icono.className = 'ph ph-clock-counter-clockwise aviso-borrador__icono';
    icono.setAttribute('aria-hidden', 'true');

    const texto = document.createElement('span');
    texto.id = 'avisoBorradorTexto';
    texto.className = 'aviso-borrador__texto';

    const descartar = document.createElement('button');
    descartar.type = 'button';
    descartar.className = 'btn btn--ghost';
    descartar.textContent = 'Descartar esta ficha';
    descartar.addEventListener('click', pedirDescartarFichaEnCurso);

    aviso.appendChild(icono);
    aviso.appendChild(texto);
    aviso.appendChild(descartar);

    const formulario = formularioDeCaptura();
    formulario.parentNode.insertBefore(aviso, formulario);
  }

  const momento = formatearMomentoBorrador(borrador.guardadoEn);
  document.getElementById('avisoBorradorTexto').textContent =
    'Ficha sin terminar recuperada' + (borrador.codigoFicha ? ' (' + borrador.codigoFicha + ')' : '') +
    (momento ? ', guardada automáticamente ' + momento : '') +
    '. Continúe donde la dejó o descártela para empezar una nueva.';
  aviso.hidden = false;
}

function ocultarAvisoBorrador() {
  const aviso = document.getElementById('avisoBorrador');
  if (aviso) aviso.hidden = true;
}

/* --- 2.3 Descartar o limpiar ------------------------------------------- */

function reiniciarFichaEnCurso() {
  if (encuestaEnCorreccion) salirDeCorreccion();
  formularioDeCaptura().reset();
  reiniciarEstadoFormulario();
  descartarBorrador();
}

function pedirDescartarFichaEnCurso() {
  pedirConfirmacion({
    titulo: 'Descartar la ficha',
    mensaje: 'Se borrarán todas las respuestas de esta ficha y no se podrán recuperar.',
    textoConfirmar: 'Descartar',
    alConfirmar: reiniciarFichaEnCurso
  });
}

/* --- 2.4 Lo que quedó en claro o con otra llave --------------------------- */

function fechaDeBorrador(borrador) {
  const fecha = borrador ? new Date(borrador.guardadoEn).getTime() : NaN;
  return Number.isFinite(fecha) ? fecha : 0;
}

function leerJson(texto) {
  try { return JSON.parse(texto); } catch (error) { return null; }
}

/* Si hay de los dos es que una pestaña con la versión anterior siguió escribiendo.
   Nada de esto se descarta a ciegas: un borrador es una visita. */
function borradorMasReciente(claro, cifrado) {
  return fechaDeBorrador(leerJson(claro)) > fechaDeBorrador(leerJson(cifrado)) ? claro : cifrado;
}

function unirFichasEnCurso(claro, cifrado) {
  const porClave = new Map();
  [leerJson(cifrado), leerJson(claro)].forEach(function (lista) {
    (Array.isArray(lista) ? lista : []).forEach(function (borrador) {
      const clave = claveDeBorrador(borrador);
      const hay = porClave.get(clave);
      if (!hay || fechaDeBorrador(borrador) > fechaDeBorrador(hay)) porClave.set(clave, borrador);
    });
  });
  return JSON.stringify(Array.from(porClave.values()).sort(function (a, b) {
    return fechaDeBorrador(b) - fechaDeBorrador(a);
  }));
}

/* Lo de la persona que acaba de entrar y lo de nadie más: los borradores de los demás
   siguen como estaban, hasta que entren ellos, y sólo si caben. Lo que no cabe se sigue
   leyendo en claro (leerPrivado), y se reintenta en cada apertura. */
function cifrarBorradoresEnClaro() {
  BOVEDA.pasarACifrado(claveBorrador(), borradorMasReciente);
  BOVEDA.pasarACifrado(claveEnCurso(), unirFichasEnCurso);
}

function hayBorradoresDeOtraLlave() {
  return BOVEDA.tieneDeOtraLlave(claveBorrador()) || BOVEDA.tieneDeOtraLlave(claveEnCurso());
}

/* Ya se abrió la llave anterior (app.js): lo que había vuelve como fichas sin terminar. */
function recogerBorradoresDeOtraLlave() {
  [claveBorrador(), claveEnCurso()].forEach(function (clave) {
    BOVEDA.textosDeOtraLlave(clave).forEach(function (recogido) {
      const datos = leerJson(recogido.texto);
      const borradores = (Array.isArray(datos) ? datos : [datos]).filter(function (borrador) {
        return borrador && borrador.version === VERSION_BORRADOR && borrador.datos;
      });
      if (borradores.every(recordarEnCurso)) recogido.retirar();
    });
  });
}

/* --- 2.5 Arranque -------------------------------------------------------- */

function inicializarCapturaLocal() {
  const formulario = formularioDeCaptura();
  if (!formulario) return;

  formulario.addEventListener('input', programarBorrador);
  formulario.addEventListener('change', programarBorrador);

  /* Agregar o quitar una familia, un integrante o una fila de plan no dispara
     input ni change. */
  formulario.addEventListener('click', function (evento) {
    const avance = evento.target.closest('[data-accion="guardarAvance"]');
    if (avance) {
      guardarAvance(avance);
      return;
    }
    if (evento.target.closest('[data-accion], .btn--bloque, #btnAgregarComplemento, .complemento-quitar')) {
      programarBorrador();
    }
  });

  const botonAvance = document.getElementById('btnGuardarAvance');
  if (botonAvance) botonAvance.addEventListener('click', function () { guardarAvance(botonAvance); });
  const botonOtra = document.getElementById('btnEmpezarOtraFicha');
  if (botonOtra) botonOtra.addEventListener('click', empezarOtraFicha);

  /* Desde el formulario: el ítem 10 puede pasar de texto a lista (sesion.js). */
  const alCambiarEquipo = function (evento) {
    if (evento.target && evento.target.id === 'equipoSaludId') actualizarCodigoPorEquipo();
  };
  formulario.addEventListener('input', alCambiarEquipo);
  formulario.addEventListener('change', alCambiarEquipo);

  /* Al pasar a segundo plano Android puede cerrar la pestaña sin aviso: se
     escribe ya, sin esperar la pausa. */
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') guardarBorradorAhora();
  });
  window.addEventListener('pagehide', guardarBorradorAhora);
  BOVEDA.antesDeCerrar(guardarBorradorAhora);

  /* La primera vez que se abren las fichas en esta página, porque al arrancar
     todavía no se ha dado la contraseña. Si se bloquea y se desbloquea, el formulario
     sigue ahí tal como estaba. */
  BOVEDA.alAbrir(function (primera) {
    cifrarBorradoresEnClaro();
    if (primera) restaurarBorradorSiHay();
  });
}
