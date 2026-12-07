/* =========================================================================
   Encuesta_APS — Aviso de migración al servidor institucional
   -------------------------------------------------------------------------
   La aplicación pasa de Vercel (aps-encuesta.vercel.app) al servidor de la
   E.S.E. (ebs.saludladera.gov.co). Lo que cada teléfono guarda —fichas sin
   subir, la copia para buscar sin señal, el acceso sin señal— queda atado a la
   dirección vieja y no pasa solo a la nueva. Por eso nadie debe cambiarse sin
   haber subido todo, y nadie debe quedarse trabajando en la vieja sin saber
   que se mudó.

   SE ENCIENDE EDITANDO mudanza.json (al lado de index.html) Y SUBIÉNDOLO
     mostrar         true lo enciende; false lo apaga en todas partes.
     activa          se deja en false. Era el interruptor de la primera versión
                     de este archivo, que decía la dirección nueva desde el
                     primer aviso. Un teléfono que todavía no aplicó la
                     actualización sigue con esa versión y así no la muestra.
     nuevaDireccion  https://… de la dirección nueva.
     corte           desde ese instante aquí ya no se empiezan fichas nuevas.
     apertura        desde ese instante se invita a ir a la dirección nueva
                     (vacía o igual al corte: a la misma hora del corte).
     mensaje         si no está vacío, reemplaza el texto de la franja previa.
     inhabilitar     true: desde la apertura, en vez del bloque y la alerta,
                     una pantalla completa que no se cierra, con la dirección
                     nueva en grande (en el acceso, la aplicación e Instalar).
                     Sólo deja pasar a quien tiene fichas sin sincronizar en
                     el equipo, y sólo para sincronizarlas.

   ADEMÁS, AL ENTRAR A LA APLICACIÓN (no en el acceso ni en Instalar), una
   ventana de alerta con lo mismo, que se cierra con «Entendido»: una vez por
   apertura y por fase. Antes de la fecha tampoco dice la dirección nueva.

   LO QUE HACE, POR FASE (sólo en la dirección vieja)
     aviso    (antes del corte) una franja delgada arriba en el acceso, en la
              aplicación y en Instalar: la fecha de la migración al servidor
              institucional y que todas las fichas deben estar sincronizadas.
              No dice la dirección nueva, no tiene botones y no se cierra: es
              pequeña para poder quedarse días sin estorbar. En la aplicación
              añade cuántas le faltan por sincronizar, si le falta alguna.
     cerrada  (del corte a la apertura; sólo existe si se deja un margen entre
              las dos) no deja empezar fichas nuevas; sí terminar la que está
              en pantalla y subir lo pendiente. Dice cuándo abre la nueva.
     mudada   (desde la apertura) que esta ya no es la dirección de la
              aplicación y cuál es la nueva. Aquí ya no se empiezan fichas. A
              quien le falta subir algo se lo dice primero, con «Sincronizar
              ahora»; el botón para ir a la nueva sale cuando ya no le queda nada.

   En la dirección nueva no se muestra nunca: este archivo compara el origen,
   y el servidor propio ni siquiera entrega mudanza.json (sólo sirve lo que
   está en la lista de sw.js).

   SIN SEÑAL
   mudanza.json se pide a la red en cada apertura (sin caché, el service
   worker no lo toca) y la última respuesta se guarda en el equipo: un
   teléfono que ya la vio sigue viendo el aviso en terreno.
   ========================================================================= */

(function () {
  'use strict';

  const RUTA = '/mudanza.json';
  const CLAVE_CONFIGURACION = 'aps_mudanza';
  const CADA_MINUTO_MS = 60 * 1000;
  const ENTRE_CONSULTAS_MS = 5 * 60 * 1000;
  const ZONA = 'America/Bogota';
  const SERVIDOR = 'servidor institucional';
  const CLAVE_ALERTA_VISTA = 'aps_mudanza_alerta_vista';
  const ID_ALERTA = 'mudanzaAlerta';
  const ID_PANTALLA = 'mudanzaPantalla';

  let configuracion = normalizar(leerGuardada());
  let estadoSincronia = null;
  let ultimaConsulta = 0;
  let firmaPintada = '';
  let firmaAlerta = '';
  let focoAntesDeLaAlerta = null;
  let firmaPantalla = '';
  /* «Entrar para sincronizar»: aparta la pantalla sólo en esta carga de la
     página. Al entrar a la aplicación vuelve a salir, con «Sincronizar ahora». */
  let pantallaApartada = false;
  let inertesPorLaPantalla = [];

  /* ---------------------------------------------------------
     Configuración
     --------------------------------------------------------- */

  function leerGuardada() {
    try {
      const texto = window.localStorage.getItem(CLAVE_CONFIGURACION);
      return texto ? JSON.parse(texto) : null;
    } catch (error) { return null; }
  }

  function guardar(cruda) {
    try {
      if (cruda) window.localStorage.setItem(CLAVE_CONFIGURACION, JSON.stringify(cruda));
      else window.localStorage.removeItem(CLAVE_CONFIGURACION);
    } catch (error) { /* sin almacenamiento: se usa sólo lo de esta apertura */ }
  }

  /* Sólo una configuración completa y con https enciende algo. Cualquier otra
     cosa —un archivo a medio editar, una dirección http— es «apagada». */
  function normalizar(cruda) {
    if (!cruda || cruda.mostrar !== true) return null;
    let nueva;
    try { nueva = new URL(String(cruda.nuevaDireccion)); } catch (error) { return null; }
    if (nueva.protocol !== 'https:') return null;
    const corte = Date.parse(cruda.corte);
    if (isNaN(corte)) return null;
    const apertura = cruda.apertura ? Date.parse(cruda.apertura) : NaN;
    return {
      nueva: nueva.origin,
      host: nueva.host,
      corte: corte,
      apertura: isNaN(apertura) || apertura < corte ? corte : apertura,
      mensaje: typeof cruda.mensaje === 'string' ? cruda.mensaje.trim().slice(0, 600) : '',
      inhabilitar: cruda.inhabilitar === true
    };
  }

  function consultar(forzar) {
    const ahora = Date.now();
    if (!forzar && ahora - ultimaConsulta < ENTRE_CONSULTAS_MS) return Promise.resolve();
    if (typeof window.fetch !== 'function') return Promise.resolve();
    ultimaConsulta = ahora;
    return window.fetch(RUTA, { cache: 'no-store', credentials: 'same-origin' }).then(function (respuesta) {
      /* No está (la dirección nueva no lo entrega): apagado. */
      if (respuesta.status === 404) { configuracion = null; guardar(null); return; }
      if (!respuesta.ok) return;
      return respuesta.json().then(function (cruda) {
        configuracion = normalizar(cruda);
        guardar(configuracion ? cruda : null);
      });
    }).catch(function () { /* sin señal o archivo dañado: sigue lo último que se vio */ })
      .then(pintar);
  }

  /* ---------------------------------------------------------
     Fase y textos
     --------------------------------------------------------- */

  function fase() {
    if (!configuracion) return 'ninguna';
    if (window.location.origin === configuracion.nueva) return 'ninguna';
    const ahora = Date.now();
    if (ahora < configuracion.corte) return 'aviso';
    if (ahora < configuracion.apertura) return 'cerrada';
    return 'mudada';
  }

  function inhabilitada() {
    return fase() === 'mudada' && configuracion.inhabilitar === true;
  }

  function cerrada() {
    const f = fase();
    return f === 'cerrada' || f === 'mudada';
  }

  /* En la hora de Colombia: { dia: 'sábado 5 de diciembre', hora: '12 del
     mediodía', una: false }. */
  function partesDe(instante) {
    const partes = {};
    new Intl.DateTimeFormat('es-CO', {
      timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long',
      hour: 'numeric', minute: '2-digit', hour12: true
    }).formatToParts(new Date(instante)).forEach(function (parte) { partes[parte.type] = parte.value; });
    const periodo = String(partes.dayPeriod || '').replace(/\s+/g, ' ').trim();
    const mediodia = partes.hour === '12' && partes.minute === '00' && /^p/i.test(periodo);
    return {
      dia: partes.weekday + ' ' + partes.day + ' de ' + partes.month,
      hora: mediodia ? '12 del mediodía' : partes.hour + ':' + partes.minute + (periodo ? ' ' + periodo : ''),
      una: partes.hour === '1'
    };
  }

  /* «el sábado 5 de diciembre a las 12 del mediodía», «el viernes 27 de
     noviembre a la 1:00 p. m.». */
  function cuando(instante) {
    const p = partesDe(instante);
    return 'el ' + p.dia + (p.una ? ' a la ' : ' a las ') + p.hora;
  }

  /* «Sábado 5 de diciembre, 12 del mediodía»: la fecha sola, para destacarla. */
  function fechaDestacada(instante) {
    const p = partesDe(instante);
    return p.dia.charAt(0).toUpperCase() + p.dia.slice(1) + ', ' + p.hora;
  }

  function cantidad(n, uno, varios) { return n === 1 ? '1 ' + uno : n + ' ' + varios; }

  function sinSubirAntesDeEntrar() {
    return window.PWA && typeof window.PWA.fichasSinSubir === 'function' ? Number(window.PWA.fichasSinSubir()) || 0 : 0;
  }

  /* Antes del corte: la franja. Sin la dirección nueva. */
  function franja(pagina) {
    const c = configuracion;
    const salida = {
      tono: 'aviso',
      destacado: c.mensaje ? '' : 'La aplicación se migrará al ' + SERVIDOR + ' ' + cuando(c.corte) + '.',
      textos: [c.mensaje || 'Antes de esa hora, todas las fichas deben estar sincronizadas.'],
      pendientes: [],
      acciones: []
    };
    if (pagina === 'aplicacion' && estadoSincronia && estadoSincronia.pendientes > 0) {
      const n = estadoSincronia.pendientes;
      salida.pendientes.push(n === 1 ? 'Le falta 1 por sincronizar.' : 'Le faltan ' + n + ' por sincronizar.');
    } else if (pagina === 'acceso') {
      const n = sinSubirAntesDeEntrar();
      if (n > 0) salida.pendientes.push('En este equipo hay ' + cantidad(n, 'ficha sin sincronizar.', 'fichas sin sincronizar.'));
    }
    return salida;
  }

  /* Qué decir en esta página ahora. Devuelve null si no hay nada que decir. */
  function contenido(pagina) {
    const f = fase();
    if (f === 'ninguna') return null;
    if (f === 'aviso') return franja(pagina);

    const c = configuracion;
    const mudada = f === 'mudada';
    const salida = {
      tono: 'fuerte',
      titulo: mudada ? 'Esta ya no es la dirección de la aplicación' : 'La aplicación se está migrando al ' + SERVIDOR,
      textos: [],
      pendientes: [],
      acciones: []
    };
    const dondeSeUsa = (mudada ? 'Ahora se usa en ' + c.host : 'Desde ' + cuando(c.apertura) + ' se usará en ' + c.host) +
      ', el ' + SERVIDOR + ', con el mismo usuario y contraseña.';

    if (pagina === 'instalar') {
      if (mudada) {
        salida.titulo = 'No instale esta: la aplicación ya no está aquí';
        salida.textos.push('Instálela desde ' + c.host + '. Si ya tiene esta instalada, sincronice primero todas sus fichas y después desinstálela.');
        salida.acciones.push({ tipo: 'enlace', texto: 'Instalar desde ' + c.host, ruta: '/instalar' });
      } else {
        salida.textos.push(dondeSeUsa + ' Desde esa hora se instala allá.');
      }
      return salida;
    }

    if (pagina === 'acceso') {
      salida.textos.push(dondeSeUsa);
      const n = sinSubirAntesDeEntrar();
      if (n > 0) {
        salida.pendientes.push('En este equipo hay ' + cantidad(n, 'ficha sin sincronizar', 'fichas sin sincronizar') +
          ': quien la capturó debe entrar aquí y sincronizarla antes de cambiar.');
      }
      if (mudada) salida.acciones.push({ tipo: 'enlace', texto: 'Ir a ' + c.host, ruta: '/' });
      return salida;
    }

    /* La aplicación: depende de lo que haya en este equipo. */
    salida.textos.push(dondeSeUsa);
    const s = estadoSincronia;
    if (!s) {
      salida.textos.push('Revisando lo que hay en este equipo…');
      return salida;
    }
    if (s.pendientes > 0) {
      salida.pendientes.push('Antes de cambiarse, sincronice ' + (s.pendientes === 1 ? 'su ficha' : 'sus ' + s.pendientes + ' fichas') +
        ': sólo está' + (s.pendientes === 1 ? '' : 'n') + ' en este equipo.');
      salida.acciones.push(accionSincronizar(s));
    }
    if (s.conOtraLlave) {
      salida.pendientes.push('Falta abrir lo que guardó con su contraseña anterior: en Inicio, «Abrir».');
    }
    if (s.ajenas > 0) {
      salida.pendientes.push('En este equipo también hay fichas de otras personas sin sincronizar: cada una debe entrar aquí ' +
        'con su usuario y sincronizarlas.');
    }
    const todoArriba = s.pendientes === 0 && !s.conOtraLlave;
    if (mudada && todoArriba) {
      salida.textos.push('Si la tenía instalada, instálela de nuevo desde allá.');
      salida.acciones.push({ tipo: 'enlace', texto: 'Ir a ' + c.host, ruta: '/' });
    } else if (!mudada) {
      salida.textos.push('Aquí ya no se pueden empezar fichas nuevas.');
    }
    return salida;
  }

  function accionSincronizar(s) {
    return {
      tipo: 'subir',
      texto: s.estado === 'subiendo' ? 'Sincronizando…' : s.estado === 'sin-red' ? 'Esperando señal' : 'Sincronizar ahora',
      deshabilitado: s.estado === 'subiendo' || s.estado === 'sin-red'
    };
  }

  /* La alerta al entrar a la aplicación: antes de la fecha, la migración con
     la fecha destacada (sin la dirección nueva); desde la fecha, lo mismo que
     dice el bloque de arriba. Siempre se cierra con «Entendido». */
  function contenidoAlerta() {
    const f = fase();
    if (f === 'ninguna') return null;
    const c = configuracion;
    if (f !== 'aviso') {
      const bloque = contenido('aplicacion');
      bloque.acciones.unshift({ tipo: 'cerrar', texto: 'Entendido' });
      return bloque;
    }
    const salida = {
      titulo: 'La aplicación se migrará al ' + SERVIDOR,
      fecha: fechaDestacada(c.corte),
      textos: c.mensaje ? [c.mensaje] : [
        'Antes de esa hora, todas las fichas deben estar sincronizadas.',
        'Lo que quede sin sincronizar en este equipo no pasa solo al servidor nuevo.'
      ],
      pendientes: [],
      acciones: [{ tipo: 'cerrar', texto: 'Entendido' }]
    };
    const s = estadoSincronia;
    if (s && s.pendientes > 0) {
      salida.pendientes.push(s.pendientes === 1 ? 'Le falta 1 ficha por sincronizar.' : 'Le faltan ' + s.pendientes + ' fichas por sincronizar.');
      salida.acciones.push(accionSincronizar(s));
    }
    return salida;
  }

  /* La pantalla completa (inhabilitar): la dirección nueva en grande. Lo único
     que deja hacer aquí es sincronizar lo que quedó en el equipo. */
  function contenidoPantalla(pagina) {
    const c = configuracion;
    const salida = {
      titulo: 'El sistema se migró al ' + SERVIDOR,
      antes: 'Esta dirección ya no se usa. La aplicación ahora funciona en:',
      despues: pagina === 'instalar'
        ? 'No instale esta: instálela desde allá. Si ya tiene esta instalada, sincronice primero sus fichas y después desinstálela.'
        : 'Entre con el mismo usuario y contraseña. Si la tenía instalada en el teléfono, instálela de nuevo desde allá.',
      pendientes: [],
      acciones: []
    };
    if (pagina === 'acceso') {
      const n = sinSubirAntesDeEntrar();
      if (n > 0) {
        salida.pendientes.push('En este equipo hay ' + cantidad(n, 'ficha sin sincronizar', 'fichas sin sincronizar') +
          ' y no pasa' + (n === 1 ? '' : 'n') + ' sola' + (n === 1 ? '' : 's') + ' al servidor nuevo. ' +
          'Quien la' + (n === 1 ? '' : 's') + ' capturó debe entrar aquí y sincronizarla' + (n === 1 ? '' : 's') + ' antes de cambiarse.');
        salida.acciones.push({ tipo: 'apartar', texto: 'Entrar para sincronizar' });
      }
      return salida;
    }
    if (pagina !== 'aplicacion') return salida;
    const s = estadoSincronia;
    if (s && s.pendientes > 0) {
      salida.pendientes.push((s.pendientes === 1 ? 'Le falta 1 ficha por sincronizar: sólo está' : 'Le faltan ' + s.pendientes + ' fichas por sincronizar: sólo están') +
        ' en este equipo y no pasa' + (s.pendientes === 1 ? '' : 'n') + ' sola' + (s.pendientes === 1 ? '' : 's') +
        ' al servidor nuevo. Sincronícela' + (s.pendientes === 1 ? '' : 's') + ' antes de cambiarse.');
      salida.acciones.push(accionSincronizar(s));
    }
    if (s && (s.conOtraLlave || s.ajenas > 0)) {
      salida.pendientes.push(s.conOtraLlave
        ? 'Falta abrir lo que guardó con su contraseña anterior para poder sincronizarlo.'
        : 'En este equipo hay fichas de otras personas sin sincronizar: cada una debe entrar aquí con su usuario y sincronizarlas.');
      salida.acciones.push({ tipo: 'apartar', texto: 'Entrar sólo para sincronizar' });
    }
    return salida;
  }

  /* ---------------------------------------------------------
     Pintar
     --------------------------------------------------------- */

  function paginaActual() {
    const cuerpo = document.body;
    if (!cuerpo) return null;
    if (cuerpo.classList.contains('cuerpo-acceso')) return 'acceso';
    if (cuerpo.classList.contains('cuerpo-instalar')) return 'instalar';
    if (document.getElementById('view-inicio')) return 'aplicacion';
    return null;
  }

  function lugar(pagina) {
    if (pagina === 'acceso') return { padre: document.querySelector('.puerta__acceso'), antes: 'primero' };
    if (pagina === 'instalar') {
      const cabecera = document.querySelector('.instalar__cabecera');
      return { padre: cabecera ? cabecera.parentNode : null, despuesDe: cabecera };
    }
    return { padre: document.querySelector('.app-main'), antes: 'primero' };
  }

  function elemento(etiqueta, clase, texto) {
    const nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
  }

  function icono(nombre) {
    const nodo = elemento('i', 'ph ' + nombre + ' mudanza__icono');
    nodo.setAttribute('aria-hidden', 'true');
    return nodo;
  }

  /* La franja: un icono y un párrafo. Todo va como texto, nunca como HTML. */
  function construirFranja(datos) {
    const caja = elemento('section', 'mudanza mudanza--aviso');
    caja.id = 'mudanza';
    caja.setAttribute('role', 'status');
    caja.setAttribute('aria-label', 'Migración de la aplicación');
    caja.appendChild(icono('ph-megaphone'));
    const parrafo = elemento('p', 'mudanza__texto');
    if (datos.destacado) parrafo.appendChild(elemento('strong', '', datos.destacado));
    datos.textos.concat(datos.pendientes).forEach(function (t, i) {
      if (parrafo.childNodes.length) parrafo.appendChild(document.createTextNode(' '));
      if (i < datos.textos.length) parrafo.appendChild(document.createTextNode(t));
      else parrafo.appendChild(elemento('span', 'mudanza__falta', t));
    });
    caja.appendChild(parrafo);
    return caja;
  }

  function construir(datos) {
    if (datos.tono === 'aviso') return construirFranja(datos);

    const caja = elemento('section', 'mudanza mudanza--fuerte');
    caja.id = 'mudanza';
    caja.setAttribute('role', 'alert');
    caja.setAttribute('aria-label', 'Cambio de dirección de la aplicación');

    const titulo = elemento('h2', 'mudanza__titulo');
    titulo.appendChild(icono('ph-arrow-square-out'));
    titulo.appendChild(document.createTextNode(datos.titulo));
    caja.appendChild(titulo);

    datos.textos.filter(Boolean).forEach(function (t) { caja.appendChild(elemento('p', 'mudanza__texto', t.trim())); });
    datos.pendientes.forEach(function (t) { caja.appendChild(elemento('p', 'mudanza__pendiente', t)); });

    if (datos.acciones.length) {
      const acciones = elemento('div', 'mudanza__acciones');
      datos.acciones.forEach(function (accion) {
        let nodo;
        if (accion.tipo === 'enlace') {
          nodo = elemento('a', 'mudanza__boton', accion.texto);
          nodo.href = configuracion.nueva + accion.ruta;
          nodo.rel = 'noopener';
          nodo.target = '_blank';
        } else {
          nodo = elemento('button', 'mudanza__boton', accion.texto);
          nodo.type = 'button';
          nodo.disabled = Boolean(accion.deshabilitado);
          nodo.addEventListener('click', subirAhora);
        }
        nodo.dataset.accion = accion.tipo;
        acciones.appendChild(nodo);
      });
      caja.appendChild(acciones);
    }
    return caja;
  }

  function pintar() {
    const pagina = paginaActual();
    if (!pagina) return;
    pintarArriba(pagina);
    const tapada = pintarPantalla(pagina);
    if (tapada) { if (document.getElementById(ID_ALERTA)) quitarAlerta(); return; }
    pintarAlerta(pagina);
  }

  /* ---------------------------------------------------------
     La pantalla completa (inhabilitar)
     ---------------------------------------------------------
     Tapa todo y no se cierra. Igual que la alerta, nunca tapa la pantalla de
     contraseña: mientras esa está abierta se retira, porque sincronizar
     necesita el equipo abierto. Devuelve true si quedó en pantalla. */

  function pintarPantalla(pagina) {
    const actual = document.getElementById(ID_PANTALLA);
    const datos = inhabilitada() && !pantallaApartada && !contrasenaEnPantalla() ? contenidoPantalla(pagina) : null;
    if (!datos) { if (actual) quitarPantalla(); return false; }
    const firma = JSON.stringify(datos);
    if (actual && firma === firmaPantalla) return true;
    firmaPantalla = firma;

    const conFoco = actual && actual.contains(document.activeElement);
    const pantalla = actual || elemento('div', 'mudanza-pantalla');
    if (!actual) {
      pantalla.id = ID_PANTALLA;
      pantalla.setAttribute('role', 'alertdialog');
      pantalla.setAttribute('aria-modal', 'true');
      pantalla.setAttribute('aria-labelledby', ID_PANTALLA + 'Titulo');
      pantalla.setAttribute('aria-describedby', ID_PANTALLA + 'Cuerpo');
      pantalla.addEventListener('keydown', teclaEnPantalla);
    }
    llenarPantalla(pantalla, datos);
    if (!actual) {
      volverInerteLoDemas(pantalla);
      document.body.appendChild(pantalla);
      document.documentElement.classList.add('mudanza-pantalla-abierta');
    }
    if (!actual || conFoco || !pantalla.contains(document.activeElement)) {
      const ir = pantalla.querySelector('[data-accion="ir"]');
      if (ir) ir.focus();
    }
    return true;
  }

  function llenarPantalla(pantalla, datos) {
    pantalla.textContent = '';
    const tarjeta = elemento('div', 'mudanza-pantalla__tarjeta');
    const marca = elemento('div', 'mudanza-pantalla__marca');
    marca.appendChild(icono('ph-buildings'));
    tarjeta.appendChild(marca);
    const titulo = elemento('h1', 'mudanza-pantalla__titulo', datos.titulo);
    titulo.id = ID_PANTALLA + 'Titulo';
    tarjeta.appendChild(titulo);

    const cuerpo = elemento('div', 'mudanza-pantalla__cuerpo');
    cuerpo.id = ID_PANTALLA + 'Cuerpo';
    cuerpo.appendChild(elemento('p', 'mudanza-pantalla__texto', datos.antes));
    const ir = elemento('a', 'mudanza-pantalla__direccion');
    ir.href = configuracion.nueva + '/';
    ir.rel = 'noopener';
    ir.dataset.accion = 'ir';
    ir.appendChild(elemento('span', 'mudanza-pantalla__url', configuracion.host));
    const flecha = icono('ph-arrow-right');
    ir.appendChild(flecha);
    cuerpo.appendChild(ir);
    cuerpo.appendChild(elemento('p', 'mudanza-pantalla__texto', datos.despues));
    datos.pendientes.forEach(function (t) { cuerpo.appendChild(elemento('p', 'mudanza__pendiente mudanza-pantalla__pendiente', t)); });
    tarjeta.appendChild(cuerpo);

    if (datos.acciones.length) {
      const acciones = elemento('div', 'mudanza-pantalla__acciones');
      datos.acciones.forEach(function (accion) {
        const nodo = elemento('button', 'btn btn--ghost', accion.texto);
        nodo.type = 'button';
        nodo.disabled = Boolean(accion.deshabilitado);
        nodo.dataset.accion = accion.tipo;
        nodo.addEventListener('click', accion.tipo === 'apartar' ? apartarPantalla : subirAhora);
        acciones.appendChild(nodo);
      });
      tarjeta.appendChild(acciones);
    }
    pantalla.appendChild(tarjeta);
  }

  /* Lo de atrás no se alcanza con el teclado ni con el lector de pantalla. */
  function volverInerteLoDemas(pantalla) {
    inertesPorLaPantalla = [];
    Array.prototype.forEach.call(document.body.children, function (nodo) {
      if (nodo === pantalla || nodo.id === 'bloqueoSesion' || nodo.hasAttribute('inert')) return;
      nodo.setAttribute('inert', '');
      inertesPorLaPantalla.push(nodo);
    });
  }

  function quitarPantalla() {
    const actual = document.getElementById(ID_PANTALLA);
    if (actual) actual.remove();
    firmaPantalla = '';
    inertesPorLaPantalla.forEach(function (nodo) { nodo.removeAttribute('inert'); });
    inertesPorLaPantalla = [];
    document.documentElement.classList.remove('mudanza-pantalla-abierta');
  }

  function apartarPantalla() {
    pantallaApartada = true;
    quitarPantalla();
    pintar();
  }

  /* No se cierra con Esc; Tab no sale de la pantalla. */
  function teclaEnPantalla(evento) {
    if (evento.key !== 'Tab') return;
    const lista = enfocables(evento.currentTarget);
    if (!lista.length) return;
    const primero = lista[0];
    const ultimo = lista[lista.length - 1];
    if (evento.shiftKey && document.activeElement === primero) { evento.preventDefault(); ultimo.focus(); }
    else if (!evento.shiftKey && document.activeElement === ultimo) { evento.preventDefault(); primero.focus(); }
  }

  function pintarArriba(pagina) {
    const datos = contenido(pagina);
    const firma = datos ? JSON.stringify(datos) : '';
    const actual = document.getElementById('mudanza');
    /* Mismo contenido: no se toca, para no hacer parpadear un botón bajo el dedo. */
    if (firma === firmaPintada && (actual !== null) === Boolean(datos)) return;
    firmaPintada = firma;
    if (actual) actual.remove();
    if (!datos) return;

    const donde = lugar(pagina);
    if (!donde.padre) return;
    const caja = construir(datos);
    if (donde.despuesDe) donde.padre.insertBefore(caja, donde.despuesDe.nextSibling);
    else donde.padre.insertBefore(caja, donde.padre.firstChild);
  }

  /* ---------------------------------------------------------
     La alerta al entrar
     ---------------------------------------------------------
     Además de lo de arriba, una ventana al entrar a la aplicación (no en el
     acceso ni en Instalar): una vez por apertura (sessionStorage) y por fase,
     así que quien entró antes de la fecha la vuelve a ver después. Usa el
     diálogo de la aplicación (.modal-overlay). Nunca tapa la pantalla de
     contraseña (#bloqueoSesion, que va por debajo): mientras esa está abierta
     la alerta espera, o se retira sin darse por vista. */

  function claveAlerta() {
    return configuracion ? fase() + '|' + configuracion.corte : '';
  }

  function alertaYaVista() {
    try { return window.sessionStorage.getItem(CLAVE_ALERTA_VISTA) === claveAlerta(); } catch (error) { return false; }
  }

  function contrasenaEnPantalla() {
    const bloqueo = document.getElementById('bloqueoSesion');
    return Boolean(bloqueo && !bloqueo.hidden);
  }

  function pintarAlerta(pagina) {
    const actual = document.getElementById(ID_ALERTA);
    const datos = pagina === 'aplicacion' ? contenidoAlerta() : null;
    if (!datos || contrasenaEnPantalla()) { if (actual) quitarAlerta(); return; }
    if (!actual && alertaYaVista()) return;
    const firma = JSON.stringify(datos);
    if (actual && firma === firmaAlerta) return;
    firmaAlerta = firma;

    if (actual) {
      const tarjeta = actual.querySelector('[role="alertdialog"]');
      const conFoco = tarjeta.contains(document.activeElement);
      llenarAlerta(tarjeta, datos);
      if (conFoco) enfocarPrincipal(tarjeta);
      return;
    }
    focoAntesDeLaAlerta = document.activeElement;
    const velo = elemento('div', 'modal-overlay mudanza-alerta');
    velo.id = ID_ALERTA;
    const tarjeta = elemento('div', 'modal modal--small mudanza-alerta__tarjeta');
    tarjeta.setAttribute('role', 'alertdialog');
    tarjeta.setAttribute('aria-modal', 'true');
    tarjeta.setAttribute('aria-labelledby', ID_ALERTA + 'Titulo');
    tarjeta.setAttribute('aria-describedby', ID_ALERTA + 'Cuerpo');
    llenarAlerta(tarjeta, datos);
    velo.appendChild(tarjeta);
    velo.addEventListener('keydown', teclaEnAlerta);
    document.body.appendChild(velo);
    enfocarPrincipal(tarjeta);
  }

  function llenarAlerta(tarjeta, datos) {
    tarjeta.textContent = '';
    const cabecera = elemento('div', 'modal__header mudanza-alerta__cabecera');
    const titulo = elemento('h2', 'mudanza-alerta__titulo');
    titulo.id = ID_ALERTA + 'Titulo';
    titulo.appendChild(icono(datos.fecha ? 'ph-megaphone' : 'ph-arrow-square-out'));
    titulo.appendChild(document.createTextNode(datos.titulo));
    cabecera.appendChild(titulo);
    tarjeta.appendChild(cabecera);

    const cuerpo = elemento('div', 'modal__body mudanza-alerta__cuerpo');
    cuerpo.id = ID_ALERTA + 'Cuerpo';
    if (datos.fecha) {
      const fecha = elemento('p', 'mudanza-alerta__fecha');
      fecha.appendChild(icono('ph-calendar-blank'));
      fecha.appendChild(document.createTextNode(datos.fecha));
      cuerpo.appendChild(fecha);
    }
    datos.textos.filter(Boolean).forEach(function (t) { cuerpo.appendChild(elemento('p', 'mudanza-alerta__texto', t.trim())); });
    datos.pendientes.forEach(function (t) { cuerpo.appendChild(elemento('p', 'mudanza__pendiente', t)); });

    /* Como en los demás diálogos: «Entendido» primero y la acción principal al
       final; si no hay otra, «Entendido» es la principal. */
    const acciones = elemento('div', 'form-actions mudanza-alerta__acciones');
    const soloCerrar = datos.acciones.length === 1;
    datos.acciones.forEach(function (accion) {
      const clase = 'btn ' + (accion.tipo === 'cerrar' && !soloCerrar ? 'btn--ghost' : 'btn--primary');
      let nodo;
      if (accion.tipo === 'enlace') {
        nodo = elemento('a', clase, accion.texto);
        nodo.href = configuracion.nueva + accion.ruta;
        nodo.rel = 'noopener';
        nodo.target = '_blank';
      } else {
        nodo = elemento('button', clase, accion.texto);
        nodo.type = 'button';
        nodo.disabled = Boolean(accion.deshabilitado);
        nodo.addEventListener('click', accion.tipo === 'cerrar' ? cerrarAlerta : subirAhora);
      }
      nodo.dataset.accion = accion.tipo;
      acciones.appendChild(nodo);
    });
    cuerpo.appendChild(acciones);
    tarjeta.appendChild(cuerpo);
  }

  function enfocables(tarjeta) {
    return Array.prototype.filter.call(tarjeta.querySelectorAll('a[href], button'), function (n) { return !n.disabled; });
  }

  function enfocarPrincipal(tarjeta) {
    const lista = enfocables(tarjeta);
    const principal = lista[lista.length - 1];
    if (principal && typeof principal.focus === 'function') principal.focus();
  }

  /* Esc cierra; Tab no sale de la ventana. */
  function teclaEnAlerta(evento) {
    if (evento.key === 'Escape') { evento.preventDefault(); cerrarAlerta(); return; }
    if (evento.key !== 'Tab') return;
    const lista = enfocables(evento.currentTarget);
    if (!lista.length) return;
    const primero = lista[0];
    const ultimo = lista[lista.length - 1];
    if (evento.shiftKey && document.activeElement === primero) { evento.preventDefault(); ultimo.focus(); }
    else if (!evento.shiftKey && document.activeElement === ultimo) { evento.preventDefault(); primero.focus(); }
  }

  function cerrarAlerta() {
    try { window.sessionStorage.setItem(CLAVE_ALERTA_VISTA, claveAlerta()); } catch (error) { /* se cierra sólo en pantalla */ }
    quitarAlerta();
  }

  function quitarAlerta() {
    const actual = document.getElementById(ID_ALERTA);
    if (actual) actual.remove();
    firmaAlerta = '';
    const anterior = focoAntesDeLaAlerta;
    focoAntesDeLaAlerta = null;
    if (anterior && anterior !== document.body && document.contains(anterior) && typeof anterior.focus === 'function') anterior.focus();
  }

  function subirAhora() {
    if (typeof window.sincronizarEncuestas === 'function') window.sincronizarEncuestas();
  }

  /* ---------------------------------------------------------
     Lo que llama la aplicación
     --------------------------------------------------------- */

  function avisarQueNoSeEmpiezan() {
    const c = configuracion;
    const texto = fase() === 'mudada'
      ? 'Las fichas nuevas ya no se hacen aquí: entre en ' + c.host + '.'
      : 'Las fichas nuevas ya no se hacen aquí: desde ' + cuando(c.apertura) + ' se hacen en ' + c.host + '.';
    if (typeof window.mostrarAvisoBreve === 'function') window.mostrarAvisoBreve(texto, 'warning');
    const caja = document.getElementById('mudanza');
    if (caja && typeof caja.scrollIntoView === 'function') caja.scrollIntoView({ block: 'start' });
  }

  /* Abrir el formulario: sí para terminar lo que está en pantalla (una ficha
     empezada, un borrador retomado, una corrección); no para una en blanco. */
  function permiteEntrarAlFormulario() {
    if (!cerrada()) return true;
    const enPantalla = (typeof window.fichaTieneDatos === 'function' && window.fichaTieneDatos()) ||
      (typeof encuestaEnCorreccion !== 'undefined' && Boolean(encuestaEnCorreccion));
    if (enPantalla) return true;
    avisarQueNoSeEmpiezan();
    return false;
  }

  /* «Empezar otra» siempre deja el formulario en blanco. */
  function permiteFichaNueva() {
    if (!cerrada()) return true;
    avisarQueNoSeEmpiezan();
    return false;
  }

  /* renderizarEstadoSync() (app.js) cuenta lo de este equipo; aquí se reusa. */
  function alCambiarSincronia(estado) {
    estadoSincronia = estado ? {
      estado: String(estado.estado || ''),
      pendientes: Number(estado.pendientes) || 0,
      ajenas: Number(estado.ajenas) || 0,
      conOtraLlave: Boolean(estado.conOtraLlave)
    } : null;
    pintar();
  }

  function iniciar() {
    pintar();
    consultar(true);
    /* La pantalla de contraseña abre y cierra: la alerta espera a que cierre. */
    const bloqueo = document.getElementById('bloqueoSesion');
    if (bloqueo && typeof window.MutationObserver === 'function') {
      new window.MutationObserver(pintar).observe(bloqueo, { attributes: true, attributeFilter: ['hidden'] });
    }
    window.setInterval(pintar, CADA_MINUTO_MS);
    window.addEventListener('online', function () { consultar(true); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') { consultar(false); pintar(); }
    });
  }

  window.MUDANZA = {
    fase: fase,
    inhabilitada: inhabilitada,
    permiteEntrarAlFormulario: permiteEntrarAlFormulario,
    permiteFichaNueva: permiteFichaNueva,
    alCambiarSincronia: alCambiarSincronia,
    consultar: consultar,
    pintar: pintar
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
