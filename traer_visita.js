/* =========================================================================
   Encuesta_APS — Traer la visita anterior al formulario (RN-233)
   -------------------------------------------------------------------------
   Al digitar en una ficha nueva el número de identificación de una persona
   (ítem 63), se pregunta si ya fue caracterizada (base_previa.js). Si lo
   fue, su bloque muestra un aviso con la visita más reciente y, si esa
   visita se puede traer, tres salidas (decisión del 2026-12-02):

     «Traer sus datos»       llena su bloque y, de la vivienda (secciones 2 y
                             3), lo que todavía esté en blanco. No toca la
                             familia ni a los demás integrantes;
     «Traer toda la visita»  la vivienda, las familias y sus integrantes. Si
                             ya se había escrito algo, pregunta antes de
                             reemplazarlo; lo propio de esta visita
                             (consentimiento, situación inminente, EBS, fecha,
                             personas presentes) y lo escrito en el bloque de
                             la persona se conservan;
     «Seguir en blanco»      no trae nada.

   Lo traído es una visita nueva: la ficha conserva su código, su fecha y su
   firma; la anterior no cambia, y el servidor marca a la familia como
   caracterizada antes (CF002) por los documentos. Qué se trae y qué queda en
   blanco lo decide visita_anterior.js, igual que en el servidor; lo traído
   se puede cambiar como cualquier respuesta.

   DE DÓNDE

     - Con internet, de la base (api/ficha_completa.js, acción «traer»): la
       visita más reciente, de cualquier EBS (decisión del 2026-12-03; el
       aviso dice cuando es de otro): una ficha de la app o una vivienda de
       la base 2025 – 1.er sem. 2026, de la que se traen la identificación,
       los datos socioeconómicos y la vivienda (bd/24_base_previa_datos.sql).
       Una carga de esa base sin esos datos sólo avisa.
     - De las fichas guardadas en este teléfono, que son de quien entró: sin
       internet, o cuando son más recientes que la de la base (aún sin subir).
     Sin internet y sin la visita en el teléfono, se avisa con la copia
     cifrada de base_previa.js y se dice que hace falta internet.

   Lo que se pinta viene del servidor, de la copia o de las fichas del
   teléfono: siempre con textContent.

   Depende de: visita_anterior.js, cruce.js, base_previa.js (BASE_PREVIA),
   correccion.js (aplanar y aplicar valores, cargar una ficha),
   captura_local.js (valores del formulario al empezar), formulario.js y
   app.js (avisos, confirmación, coordenadas).
   ========================================================================= */

(function () {
  'use strict';

  const RUTA_TRAER = '/api/ficha_completa';
  const ESPERA_TRAER_MS = 20000;
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  /* Las partes de la dirección que dicen si ya se escribió (los tipos de vía
     son listas y pueden traer algo puesto). */
  const PARTES_DE_LA_DIRECCION = ['viaNumero', 'genNumero', 'placa', 'ruralViaNombre', 'ruralKm',
    'ruralPredioNombre', 'ruralSector'];

  /* Lo de esta visita que «Traer toda la visita» conserva: no viene de la
     anterior (visita_anterior.js) y ya pudo responderse. La firma fija de la
     sesión la vuelve a poner sesion.js. */
  const DE_ESTA_VISITA = ['consentimiento', 'situacionInminente', 'observacionesSituacion', 'equipoSaludId',
    'prestadorPrimario', 'perfilProfesional', 'perfilProfesionalOtro', 'fechaDiligenciamiento',
    'personasEnVivienda', 'visitaIncompleta', 'motivoVisitaIncompleta', 'yaRegistradaEnLaBase'];

  /* Por bloque de integrante: { documento, estado, consulta, local, candidato }.
     estado: consultando | aviso | rechazado | trayendo | traido. */
  const estados = new WeakMap();

  /* Mientras se ponen valores traídos, los cambios del ítem 63 no vuelven a
     preguntar. */
  let aplicando = false;

  class ErrorVisible extends Error {}

  /* RN-063 (_paciente_repetido.js): un paciente no se registra dos veces en
     el mismo EBS si las visitas quedan a menos de estos días. Con señal manda
     el servidor (`diasRepetido`); éste es el de sin señal. */
  const DIAS_PACIENTE_REPETIDO = 180;

  function $(id) { return document.getElementById(id); }

  function formulario() { return $('encuestaForm'); }

  /* ---------------------------------------------------------
     1. CUÁNDO SE PREGUNTA
     --------------------------------------------------------- */

  function cargandoFicha() {
    return typeof cargandoFichaEnFormulario !== 'undefined' && cargandoFichaEnFormulario === true;
  }

  /* Sólo en una ficha nueva: corregir, evolucionar el plan o completar
     integrantes parten de una ficha que ya existe. */
  function esFichaNueva() {
    return !(typeof encuestaEnCorreccion !== 'undefined' && encuestaEnCorreccion);
  }

  function puedeTraer() {
    return Boolean(window.SESION && typeof SESION.puede === 'function' && SESION.puede('ficha.crear'));
  }

  function documentoDe(texto) {
    return window.CRUCE ? CRUCE.documentoDeCruce(texto) : null;
  }

  function bloquesDeIntegrante() {
    return Array.prototype.slice.call(
      document.querySelectorAll('#contenedorFamilias [data-rol="contenedorIntegrantes"] > [data-bloque="integrante"]'));
  }

  function campoDocumento(bloque) {
    return bloque ? bloque.querySelector('input[name$=".numeroId"]') : null;
  }

  /* El mismo documento en otro bloque de esta ficha es una persona repetida:
     no hay visita que traer. */
  function estaEnOtroBloque(bloque, documento) {
    return bloquesDeIntegrante().some(function (otro) {
      if (otro === bloque) return false;
      const campo = campoDocumento(otro);
      return Boolean(campo) && documentoDe(campo.value) === documento;
    });
  }

  /* La visita más reciente de la persona entre las fichas de este teléfono
     (son de quien entró: obtenerEncuestas sólo da las suyas). */
  function visitaEnElTelefono(documento) {
    if (typeof obtenerEncuestas !== 'function' || !window.VISITA_ANTERIOR) return null;
    let fichas = [];
    try { fichas = obtenerEncuestas(); } catch (error) { return null; }
    const actual = ($('codigoFicha') || {}).value || null;
    return VISITA_ANTERIOR.masRecienteCon(fichas.filter(function (ficha) {
      return ficha && ficha.consentimiento !== 'no' && (!actual || ficha.codigoFicha !== actual);
    }), documento);
  }

  /* La visita de esta ficha: EBS (ítem 10), fecha (ítem 16) y código (ítem 15). */
  function datosDeEstaVisita() {
    const valor = function (id) { return String(($(id) || {}).value || '').trim(); };
    return {
      equipo: valor('equipoSaludId').toUpperCase() || null,
      fecha: valor('fechaDiligenciamiento') || null,
      codigoFicha: valor('codigoFicha') || null
    };
  }

  function diasEntre(a, b) {
    const ma = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(a || ''));
    const mb = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(b || ''));
    if (!ma || !mb) return Infinity;
    return Math.abs(Date.UTC(+ma[1], ma[2] - 1, +ma[3]) - Date.UTC(+mb[1], mb[2] - 1, +mb[3])) / 86400000;
  }

  /* La ficha del teléfono, si es de este mismo EBS y cercana en fecha: la
     base no la va a recibir otra vez (sin señal no hay quién más lo diga). */
  function registradaEnElTelefono(local, visita, dias) {
    if (!local || !visita || !visita.equipo || !visita.fecha) return null;
    if (String(local.equipoSaludId || '').toUpperCase() !== visita.equipo) return null;
    if (visita.codigoFicha && local.codigoFicha === visita.codigoFicha) return null;
    if (!(diasEntre(local.fechaDiligenciamiento, visita.fecha) <= dias)) return null;
    return { codigo: local.codigoFicha, fecha: local.fechaDiligenciamiento, equipo: local.equipoSaludId,
      responsable: local.responsableNombre || null, telefono: true };
  }

  function alCambiar(evento) {
    const campo = evento.target;
    if (!campo || !campo.name || !/\.integrantes\[\d+\]\.numeroId$/.test(campo.name)) return;
    if (aplicando || cargandoFicha()) return;
    const bloque = campo.closest('[data-bloque="integrante"]');
    if (bloque) revisar(bloque);
  }

  /**
   * Pregunta por el documento del bloque, si cambió. Devuelve la promesa de
   * la consulta (las pruebas la esperan).
   */
  function revisar(bloque, opciones) {
    const forzar = Boolean(opciones && opciones.forzar);
    const campo = campoDocumento(bloque);
    const documento = documentoDe(campo && campo.value);
    const anterior = estados.get(bloque);

    if (!documento || !esFichaNueva() || !puedeTraer() || !window.VISITA_ANTERIOR) {
      estados.delete(bloque);
      quitarAviso(bloque);
      return Promise.resolve();
    }
    if (!forzar && anterior && anterior.documento === documento) return Promise.resolve();
    if (estaEnOtroBloque(bloque, documento)) {
      estados.delete(bloque);
      quitarAviso(bloque);
      return Promise.resolve();
    }

    const turno = { documento: documento, estado: 'consultando', visita: datosDeEstaVisita() };
    estados.set(bloque, turno);
    quitarAviso(bloque);

    const consulta = window.BASE_PREVIA && typeof BASE_PREVIA.consultarPersona === 'function'
      ? BASE_PREVIA.consultarPersona(documento, turno.visita).catch(function () { return null; })
      : Promise.resolve(null);

    return consulta.then(function (respuesta) {
      /* Mientras se consultaba pudo cambiar el documento o salir el bloque. */
      if (estados.get(bloque) !== turno || !bloque.isConnected) return;
      turno.consulta = respuesta;
      turno.local = visitaEnElTelefono(documento);
      decidir(turno);
      pintarAviso(bloque, turno);
    });
  }

  /* ---------------------------------------------------------
     2. QUÉ VISITA SE OFRECE
     --------------------------------------------------------- */

  function candidatoDeLaBase(traer) {
    /* origen: 'app' (una ficha) o 'previa' (una vivienda de la base 2025 –
       1.er sem. 2026 con los datos de sus personas, desde el 2026-12-03). */
    return { fuente: 'base', origen: traer.origen === 'previa' ? 'previa' : 'app', codigo: traer.codigo || null,
      vivienda: traer.vivienda || null, fecha: traer.fecha, equipo: traer.equipo };
  }

  function candidatoDelTelefono(ficha) {
    return {
      fuente: 'telefono',
      codigo: ficha.codigoFicha,
      fecha: ficha.fechaDiligenciamiento,
      equipo: ficha.equipoSaludId,
      subida: ficha.sincronizada === true,
      local: ficha
    };
  }

  /* La de la base, salvo que la del teléfono sea más reciente o la misma
     ficha con cambios sin subir. */
  function decidir(turno) {
    const r = turno.consulta || {};
    const base = r.traer || null;
    const local = turno.local || null;
    let candidato = null;
    if (base && local) {
      if (base.origen !== 'previa' && local.codigoFicha === base.codigo) {
        candidato = local.sincronizada === true ? candidatoDeLaBase(base) : candidatoDelTelefono(local);
      } else {
        candidato = VISITA_ANTERIOR.compararVisitas(local, { fechaDiligenciamiento: base.fecha }) > 0
          ? candidatoDelTelefono(local) : candidatoDeLaBase(base);
      }
    } else if (base) {
      candidato = candidatoDeLaBase(base);
    } else if (local) {
      candidato = candidatoDelTelefono(local);
    }
    turno.candidato = candidato;

    /* Lo que se avisa: la caracterización más reciente que se conoce. */
    let ultima = r.ultima || null;
    if (local && (!ultima || String(local.fechaDiligenciamiento || '') > String(ultima.fecha || ''))) {
      ultima = {
        origen: 'app', fecha: local.fechaDiligenciamiento, equipo: local.equipoSaludId,
        territorio: local.territorio, microterritorio: local.microterritorio, lugar: local.divisionTerritorial,
        direccion: local.direccion || local.direccionLegible || null, telefono: true
      };
    }
    turno.ultima = ultima;
    turno.registrada = r.registrada ||
      registradaEnElTelefono(local, turno.visita, Number(r.diasRepetido) || DIAS_PACIENTE_REPETIDO);
    turno.estado = turno.registrada || ultima || candidato || r.error ? 'aviso' : 'nada';
  }

  /* ---------------------------------------------------------
     3. EL AVISO EN EL BLOQUE
     --------------------------------------------------------- */

  function elemento(etiqueta, clase, texto) {
    const nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto !== undefined && texto !== null) nodo.textContent = texto;
    return nodo;
  }

  function icono(nombre) {
    const i = elemento('i', 'ph ' + nombre);
    i.setAttribute('aria-hidden', 'true');
    return i;
  }

  function boton(texto, clase, alPulsar) {
    const b = elemento('button', 'btn ' + clase, texto);
    b.type = 'button';
    b.addEventListener('click', alPulsar);
    return b;
  }

  function fechaLegible(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? Number(m[3]) + ' ' + MESES[Number(m[2]) - 1] + ' ' + m[1] : 'fecha sin registrar';
  }

  function zonaDe(bloque) {
    return bloque.querySelector('[data-rol="visitaAnterior"]');
  }

  /* Va justo debajo de la fila del ítem 63. */
  function crearZona(bloque) {
    let zona = zonaDe(bloque);
    if (zona) return zona;
    zona = elemento('div', 'visita-anterior');
    zona.dataset.rol = 'visitaAnterior';
    zona.setAttribute('aria-live', 'polite');
    const campo = bloque.querySelector('[data-campo="numeroId"]');
    const fila = campo && campo.closest('.form-grid');
    if (fila && fila.parentNode) fila.parentNode.insertBefore(zona, fila.nextSibling);
    else bloque.appendChild(zona);
    return zona;
  }

  function quitarAviso(bloque) {
    const zona = bloque ? zonaDe(bloque) : null;
    if (zona) zona.remove();
  }

  function lugarDe(r) {
    const lugar = [r.territorio, r.microterritorio, r.lugar].filter(Boolean).join(' · ');
    return [lugar, r.direccion].filter(Boolean).join(' — ');
  }

  /* ¿La visita es de un EBS que no es el de quien caracteriza ni uno que
     apoya? Sólo para decirlo: traerla se puede igual. La coordinación no
     tiene EBS propio, y para ella no se dice. */
  function esDeOtroEbs(equipo) {
    const u = window.SESION && typeof SESION.usuario === 'function' ? SESION.usuario() : null;
    if (!equipo || !u || !u.equipoCodigo) return false;
    const suyos = [u.equipoCodigo].concat(Array.isArray(u.equiposApoyoCodigos) ? u.equiposApoyoCodigos : [])
      .map(function (c) { return String(c).toUpperCase(); });
    return suyos.indexOf(String(equipo).toUpperCase()) === -1;
  }

  function textoDeVisita(r, deLaBaseAnterior) {
    return 'Visita del ' + fechaLegible(r.fecha) + (deLaBaseAnterior ? ' (base 2025 – 1.er sem. 2026)' : '') +
      (r.equipo ? ' · ' + r.equipo + (esDeOtroEbs(r.equipo) ? ' (otro EBS)' : '') : '') +
      (r.responsable ? ' · caracterizó ' + r.responsable : '');
  }

  function caja(tono, nombreIcono, titulo) {
    const aviso = elemento('div', 'previa-resumen visita-anterior__aviso ' + tono);
    aviso.appendChild(icono(nombreIcono));
    const textos = elemento('div', 'previa-resumen__textos');
    if (titulo) textos.appendChild(elemento('strong', 'previa-resumen__titulo', titulo));
    aviso.appendChild(textos);
    return { aviso: aviso, textos: textos };
  }

  function acciones(botones) {
    const fila = elemento('div', 'visita-anterior__acciones');
    botones.forEach(function (b) { fila.appendChild(b); });
    return fila;
  }

  function entendido(bloque) {
    return boton('Entendido', 'btn--ghost visita-anterior__cerrar', function () {
      const turno = estados.get(bloque);
      if (turno) turno.estado = 'rechazado';
      quitarAviso(bloque);
    });
  }

  /* Por qué la más reciente no es la que se ofrece. */
  function notaDeLaMasReciente(turno) {
    const u = turno.ultima;
    const c = turno.candidato;
    if (!u || !c || u.telefono || String(u.fecha || '') <= String(c.fecha || '')) return null;
    const cual = 'La más reciente, del ' + fechaLegible(u.fecha) + (u.equipo ? ' (' + u.equipo + ')' : '') + ', ';
    if (u.origen === 'previa') return cual + 'es de la base 2025 – 1.er sem. 2026, que no guarda los datos de las personas.';
    if (turno.consulta && turno.consulta.fuente !== 'servidor') return cual + 'no está en este teléfono: con internet se puede traer.';
    return null;
  }

  function pintarAviso(bloque, turno) {
    quitarAviso(bloque);
    if (turno.estado !== 'aviso') return;
    const r = turno.consulta || {};
    const zona = crearZona(bloque);

    /* Ya está en otra ficha de este EBS: no se ofrece traerla, porque la base
       no guardaría la ficha (RN-063, _paciente_repetido.js). */
    if (turno.registrada) {
      const g = turno.registrada;
      const c = caja('previa-resumen--repetida', 'ph-warning-circle', 'Ya está registrada en el ' + g.equipo);
      c.textos.appendChild(elemento('p', 'previa-resumen__texto visita-anterior__cuando',
        'Ficha ' + g.codigo + ' · visita del ' + fechaLegible(g.fecha) +
        (g.responsable ? ' · caracterizó ' + g.responsable : '') + (g.telefono ? ' · guardada en este teléfono' : '')));
      c.textos.appendChild(elemento('p', 'previa-resumen__texto',
        'No la registre otra vez: la base no guarda a un mismo paciente en dos fichas del mismo EBS. ' +
        'Si es la misma familia, descarte esta ficha. Si algo cambió o falta, corrija la ficha ' + g.codigo +
        ' desde el Historial.'));
      c.textos.appendChild(acciones([entendido(bloque)]));
      zona.appendChild(c.aviso);
      return;
    }

    if (r.error && !turno.candidato && !turno.ultima) {
      const c = caja('previa-resumen--error', 'ph-info', null);
      c.textos.appendChild(elemento('p', 'previa-resumen__texto', 'No se pudo revisar si ya fue caracterizada: ' + r.error));
      c.textos.appendChild(acciones([entendido(bloque)]));
      zona.appendChild(c.aviso);
      return;
    }

    const c = caja('previa-resumen--encontrada', 'ph-clock-counter-clockwise', 'Ya fue caracterizada');
    const candidato = turno.candidato;
    const referencia = candidato
      ? Object.assign({}, turno.ultima && String(turno.ultima.fecha) === String(candidato.fecha) ? turno.ultima : {},
        { fecha: candidato.fecha, equipo: candidato.equipo })
      : turno.ultima;

    c.textos.appendChild(elemento('p', 'previa-resumen__texto visita-anterior__cuando',
      textoDeVisita(referencia, Boolean(candidato && candidato.origen === 'previa')) +
      (candidato && candidato.fuente === 'telefono' ? ' · guardada en este teléfono' + (candidato.subida ? '' : ', sin subir') : '')));
    const donde = lugarDe(referencia);
    if (donde) c.textos.appendChild(elemento('p', 'previa-resumen__texto visita-anterior__donde', donde));

    if (candidato) {
      const nota = notaDeLaMasReciente(turno);
      if (nota) c.textos.appendChild(elemento('p', 'previa-resumen__texto', nota));
      c.textos.appendChild(elemento('p', 'previa-resumen__texto',
        '¿Traer los datos de esa visita? Revíselos con la persona y actualice lo que cambió.'));
      c.textos.appendChild(acciones([
        boton('Traer sus datos', 'btn--primary', function (evento) { traerPersona(bloque, turno, evento.currentTarget); }),
        boton('Traer toda la visita', 'btn--ghost', function (evento) { traerVisita(bloque, turno, evento.currentTarget); }),
        boton('Seguir en blanco', 'btn--ghost visita-anterior__no', function () {
          turno.estado = 'rechazado';
          quitarAviso(bloque);
        })
      ]));
      c.textos.appendChild(elemento('p', 'visita-anterior__nota', VISITA_ANTERIOR.QUEDA_EN_BLANCO));
    } else {
      let porQue;
      if (r.fuente !== 'servidor') {
        porQue = 'Sin internet sólo se traen las visitas guardadas en este teléfono, y ésta no lo está.' +
          (r.copia && r.copia.generada ? ' (Según lo guardado en el teléfono el ' + fechaLegible(r.copia.generada) + '.)' : '');
      } else if (r.motivo === 'base_previa' || (turno.ultima && turno.ultima.origen === 'previa')) {
        porQue = 'Es de la base 2025 – 1.er sem. 2026, que no guarda los datos de las personas: no hay qué traer.';
      } else {
        porQue = 'Sus datos no se pueden traer desde esta cuenta.';
      }
      c.textos.appendChild(elemento('p', 'previa-resumen__texto', porQue));
      const botones = [entendido(bloque)];
      if (r.fuente !== 'servidor' && navigator.onLine !== false) {
        botones.unshift(boton('Consultar de nuevo', 'btn--ghost', function () { revisar(bloque, { forzar: true }); }));
      }
      c.textos.appendChild(acciones(botones));
    }
    zona.appendChild(c.aviso);
  }

  function pintarError(bloque, mensaje) {
    const zona = zonaDe(bloque);
    if (!zona) return;
    let error = zona.querySelector('.visita-anterior__error');
    if (!error) {
      error = elemento('p', 'visita-anterior__error');
      error.setAttribute('role', 'alert');
      const textos = zona.querySelector('.previa-resumen__textos');
      (textos || zona).appendChild(error);
    }
    error.textContent = mensaje;
  }

  function pintarTraido(bloque, visita, alcance) {
    quitarAviso(bloque);
    const zona = crearZona(bloque);
    const c = caja('previa-resumen--libre', 'ph-check-circle', alcance === 'visita' ? 'Visita anterior traída' : 'Datos traídos');
    c.textos.appendChild(elemento('p', 'previa-resumen__texto',
      'De la visita del ' + fechaLegible(visita && visita.fecha) +
      (visita && visita.equipo ? ' (' + visita.equipo + (esDeOtroEbs(visita.equipo) ? ', otro EBS' : '') + ')' : '') +
      (visita && visita.origen === 'previa' ? ', de la base 2025 – 1.er sem. 2026' : '') +
      '. Confírmelos con la persona y actualice lo que cambió: esta es una visita nueva.'));
    c.textos.appendChild(elemento('p', 'visita-anterior__nota', VISITA_ANTERIOR.QUEDA_EN_BLANCO));
    c.textos.appendChild(acciones([entendido(bloque)]));
    zona.appendChild(c.aviso);
  }

  /* Mientras se trae, los botones esperan y el elegido lo dice. */
  function ocupar(bloque, pulsado, si) {
    const zona = zonaDe(bloque);
    if (!zona) return;
    zona.setAttribute('aria-busy', si ? 'true' : 'false');
    zona.querySelectorAll('button').forEach(function (b) {
      b.disabled = si;
      if (!b.dataset.texto) b.dataset.texto = b.textContent;
      b.textContent = si && b === pulsado ? 'Trayendo…' : b.dataset.texto;
    });
  }

  /* ---------------------------------------------------------
     4. TRAER
     --------------------------------------------------------- */

  /** { visita: {codigo, fecha, equipo}, datos } de la base o del teléfono. */
  function obtenerDatos(candidato, alcance, documento) {
    if (candidato.fuente === 'telefono') {
      const datos = VISITA_ANTERIOR.extraer(candidato.local, documento, alcance);
      if (!datos) return Promise.reject(new ErrorVisible('La persona ya no está en esa ficha.'));
      return Promise.resolve({
        visita: { codigo: candidato.codigo, fecha: candidato.fecha, equipo: candidato.equipo },
        datos: datos
      });
    }
    const control = typeof AbortController === 'function' ? new AbortController() : null;
    const tope = control ? setTimeout(function () { control.abort(); }, ESPERA_TRAER_MS) : null;
    return fetch(RUTA_TRAER, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(candidato.origen === 'previa'
        ? { accion: 'traer', origen: 'previa', vivienda: candidato.vivienda, documento: documento, alcance: alcance }
        : { accion: 'traer', codigo: candidato.codigo, documento: documento, alcance: alcance }),
      /* Lo pide la persona con un botón: con la sesión vencida, sesion.js la
         lleva a entrar de nuevo, como cualquier acción pedida, y la ficha
         queda en el borrador. La consulta del aviso, que nadie pidió, sí va
         en segundo plano (base_previa.js). */
      signal: control ? control.signal : undefined
    }).then(function (respuesta) {
      clearTimeout(tope);
      return respuesta.json().catch(function () { return {}; }).then(function (cuerpo) {
        if (respuesta.ok && cuerpo && cuerpo.datos) return { visita: cuerpo.visita, datos: cuerpo.datos };
        if (respuesta.status === 401) {
          throw new ErrorVisible('Su sesión venció: guarde el avance y vuelva a entrar para traer los datos.');
        }
        throw new ErrorVisible(cuerpo.error || 'No fue posible traer la visita anterior.');
      });
    }, function () {
      clearTimeout(tope);
      throw new ErrorVisible('Sin conexión con el servidor: no se pudo traer la visita. Inténtelo de nuevo.');
    });
  }

  /* --- 4.1 Qué está en blanco ------------------------------------------- */

  function referenciaInicial() {
    return typeof valoresDeReferencia !== 'undefined' && valoresDeReferencia ? valoresDeReferencia : null;
  }

  /**
   * ¿Nadie ha respondido ese campo en esta visita? Lo que puso el sistema
   * (autoasignado, de sólo lectura, la firma de la sesión, la UZPE que viene
   * elegida) cuenta como en blanco.
   */
  function enBlanco(form, nombre) {
    /* Urbana o rural lo marca el formulario solo (sigue al ítem 6); lo que
       dice si la dirección se escribió son sus partes. */
    if (nombre === 'modoDireccion') return true;
    const controles = Array.prototype.slice.call(form.querySelectorAll('[name="' + nombre + '"]'));
    if (controles.length === 0) return true;
    const primero = controles[0];
    if (primero.type === 'checkbox' || primero.type === 'radio') {
      return controles.every(function (c) { return !c.checked || c.dataset.autoasignado === 'si'; });
    }
    if (primero.readOnly || primero.classList.contains('is-sesion') || primero.classList.contains('is-fijo')) return true;
    if (primero.tagName === 'SELECT') {
      if (primero.value === '') return true;
      const conVacia = Array.prototype.some.call(primero.options, function (o) { return o.value === ''; });
      if (conVacia) return false;
      const referencia = referenciaInicial();
      return Boolean(referencia) && referencia.get(nombre) === String(primero.value);
    }
    return String(primero.value || '').trim() === '' || primero.dataset.autoasignado === 'si';
  }

  function direccionEnBlanco() {
    return PARTES_DE_LA_DIRECCION.every(function (id) {
      const campo = $(id);
      return !campo || String(campo.value || '').trim() === '';
    });
  }

  function coordenadasEnBlanco() {
    return ['latitud', 'longitud'].every(function (id) {
      const campo = $(id);
      return !campo || String(campo.value || '').trim() === '';
    });
  }

  /* --- 4.2 Poner valores ------------------------------------------------ */

  /* Como al cargar una ficha (correccion.js): varias pasadas, mientras la
     anterior haya puesto algo, porque hay controles que se abren cuando se
     responde el que los gobierna. */
  function aplicarEnPasadas(form, pares) {
    if (pares.length === 0) return [];
    const ordenados = ordenarComoElFormulario(form, pares);
    pausarCondicionesAnexo(true);
    try {
      let pendientes = aplicarValores(form, ordenados);
      let anteriores = ordenados.length;
      while (pendientes.length > 0 && pendientes.length < anteriores) {
        anteriores = pendientes.length;
        pendientes = aplicarValores(form, pendientes);
      }
      return pendientes;
    } finally {
      pausarCondicionesAnexo(false);
    }
  }

  function prefijoDe(bloque) {
    const campo = campoDocumento(bloque);
    return campo ? campo.name.replace(/\.numeroId$/, '') : null;
  }

  /* Las coordenadas de la visita anterior: de sólo lectura, como las de una
     ficha que se corrige. Se dice de dónde salieron y que se pueden volver a
     tomar; la geocodificación que programó la dirección no las pisa. */
  function ponerCoordenadas(vivienda) {
    if (typeof reponerCoordenadas === 'function') reponerCoordenadas(vivienda);
    if (typeof temporizadorGeocodificacion !== 'undefined') clearTimeout(temporizadorGeocodificacion);
    if (typeof origenCoordenadas !== 'undefined') {
      origenCoordenadas = null;
      precisionCoordenadas = null;
      referenciaCoordenadas = null;
    }
    if (typeof establecerEstadoGeo === 'function') {
      establecerEstadoGeo('Coordenadas de la visita anterior. Si la vivienda no es la misma, tómelas de nuevo con el GPS.');
    }
    if (typeof actualizarAvisoCoordenadas === 'function') actualizarAvisoCoordenadas();
  }

  function recalcular() {
    if (typeof recalcularFormularioCompleto === 'function') recalcularFormularioCompleto();
    if (typeof programarRiesgoEnVivo === 'function') programarRiesgoEnVivo();
  }

  /** «Sólo esta persona»: su bloque y la vivienda, sólo lo que está en blanco. */
  function aplicarPersona(bloque, datos) {
    const form = formulario();
    const prefijo = prefijoDe(bloque);
    if (!form || !prefijo) return;

    const vivienda = Object.assign({}, datos.vivienda || {});
    const pares = [];
    aplanar(datos.integrante || {}, prefijo, pares);
    /* aplanar deja fuera la dirección (va por partes) y los cálculos. */
    aplanar(vivienda, '', pares);
    const enBlancoAhora = pares.filter(function (par) { return enBlanco(form, par.nombre); });
    const direccion = vivienda.direccionComponentes && direccionEnBlanco() ? vivienda.direccionComponentes : null;
    const coordenadas = coordenadasEnBlanco() && vivienda.latitud !== undefined && vivienda.longitud !== undefined;

    aplicando = true;
    try {
      aplicarEnPasadas(form, enBlancoAhora);
      if (direccion && typeof restaurarDireccion === 'function') restaurarDireccion(direccion);
      if (coordenadas) ponerCoordenadas(vivienda);
    } finally {
      aplicando = false;
    }
    recalcular();
  }

  /* --- 4.3 Toda la visita ---------------------------------------------- */

  function valorDeControles(controles) {
    const primero = controles[0];
    if (primero.type === 'checkbox') {
      if (controles.length === 1) return primero.checked && primero.dataset.autoasignado !== 'si' ? true : null;
      const marcados = controles.filter(function (c) { return c.checked && c.dataset.autoasignado !== 'si'; })
        .map(function (c) { return c.value; });
      return marcados.length ? marcados : null;
    }
    if (primero.type === 'radio') {
      const marcado = controles.find(function (c) { return c.checked && c.dataset.autoasignado !== 'si'; });
      return marcado ? marcado.value : null;
    }
    if (primero.type === 'hidden' || primero.readOnly || primero.disabled ||
        primero.classList.contains('is-sesion') || primero.classList.contains('is-fijo')) return null;
    return String(primero.value || '').trim() === '' ? null : primero.value;
  }

  /* Los valores respondidos de los controles que cumplen el filtro. */
  function respondidos(form, filtro) {
    const grupos = new Map();
    Array.prototype.forEach.call(form.querySelectorAll('[name]'), function (control) {
      const nombre = control.getAttribute('name');
      if (!filtro(nombre, control)) return;
      if (!grupos.has(nombre)) grupos.set(nombre, []);
      grupos.get(nombre).push(control);
    });
    const pares = [];
    grupos.forEach(function (controles, nombre) {
      const valor = valorDeControles(controles);
      if (valor !== null) pares.push({ nombre: nombre, valor: valor });
    });
    return pares;
  }

  function esDeLaFicha(nombre) {
    return nombre.indexOf('.') === -1 && nombre.indexOf('[') === -1;
  }

  /* Lo que se conserva al traer toda la visita: lo propio de esta visita y lo
     escrito en el bloque de la persona, con su nombre relativo al bloque. */
  function loQueSeConserva(form, bloque) {
    const prefijo = prefijoDe(bloque) || '';
    return {
      ficha: respondidos(form, function (nombre) { return DE_ESTA_VISITA.indexOf(nombre) !== -1; }),
      persona: respondidos(form, function (nombre, control) {
        return bloque.contains(control) && nombre.indexOf(prefijo + '.') === 0;
      }).map(function (par) { return { nombre: par.nombre.slice(prefijo.length), valor: par.valor }; })
    };
  }

  /* ¿Hay algo escrito que la visita traída reemplazaría? En la ficha, lo que
     no es de esta visita ni está en blanco (la dirección incluida); en las
     familias, los demás integrantes y el plan, cualquier texto o marca. Las
     listas de los bloques no cuentan: muchas nacen con algo elegido. */
  function hayLoQueSeReemplaza(form, bloque) {
    const deLaFicha = respondidos(form, function (nombre) {
      return esDeLaFicha(nombre) && DE_ESTA_VISITA.indexOf(nombre) === -1 && !enBlanco(form, nombre);
    });
    if (deLaFicha.length > 0 || !coordenadasEnBlanco()) return true;
    return Array.prototype.some.call(form.querySelectorAll('input[name], textarea[name]'), function (control) {
      const nombre = control.getAttribute('name');
      if (esDeLaFicha(nombre) || bloque.contains(control)) return false;
      if (control.readOnly || control.disabled || control.type === 'hidden') return false;
      if (control.dataset.autoasignado === 'si') return false;
      if (control.type === 'checkbox' || control.type === 'radio') return control.checked;
      return String(control.value || '').trim() !== '';
    });
  }

  function bloqueEn(posicion) {
    const familias = document.querySelectorAll('#contenedorFamilias > [data-bloque="familia"]');
    const familia = familias[posicion.familia];
    if (!familia) return null;
    return familia.querySelectorAll('[data-rol="contenedorIntegrantes"] > [data-bloque="integrante"]')[posicion.integrante] || null;
  }

  function cargarVisita(datos, conservar) {
    const form = formulario();
    /* Es la misma ficha nueva: conserva su código. Cargar reinicia el
       formulario, y el reinicio le daría el consecutivo siguiente si el
       borrador ya reservó éste; quedaría además una «sin terminar» con el
       código de antes (captura_local.js). */
    const codigo = ($('codigoFicha') || {}).value || '';
    const enCurso = typeof codigoEnCurso !== 'undefined' ? codigoEnCurso : null;
    const encuesta = Object.assign({}, datos.vivienda || {}, { familias: datos.familias || [] },
      codigo ? { codigoFicha: codigo } : {});

    aplicando = true;
    let destino = null;
    try {
      /* Ficha nueva con la firma de la sesión (sesion.js la repone al reiniciar). */
      cargarEncuestaEnFormulario(encuesta, { nueva: true });
      if (codigo && typeof codigoEnCurso !== 'undefined') codigoEnCurso = enCurso;
      if (encuesta.latitud !== undefined && encuesta.longitud !== undefined) ponerCoordenadas(encuesta);
      aplicarEnPasadas(form, conservar.ficha);
      destino = bloqueEn(datos.posicion);
      const prefijo = prefijoDe(destino);
      if (prefijo) {
        aplicarEnPasadas(form, conservar.persona.map(function (par) {
          return { nombre: prefijo + par.nombre, valor: par.valor };
        }));
      }
    } finally {
      aplicando = false;
    }
    recalcular();

    if (typeof plegarIntegrantesAlAbrir === 'function') plegarIntegrantesAlAbrir(encuesta, false);
    if (destino) destino.open = true;
    return destino;
  }

  function traerPersona(bloque, turno, pulsado) {
    if (!turno.candidato || turno.estado === 'trayendo') return Promise.resolve();
    turno.estado = 'trayendo';
    ocupar(bloque, pulsado || null, true);
    return obtenerDatos(turno.candidato, 'persona', turno.documento).then(function (r) {
      if (estados.get(bloque) !== turno || !bloque.isConnected) return;
      aplicarPersona(bloque, r.datos);
      turno.estado = 'traido';
      pintarTraido(bloque, r.visita, 'persona');
    }).catch(function (error) {
      if (estados.get(bloque) !== turno) return;
      turno.estado = 'aviso';
      ocupar(bloque, null, false);
      pintarError(bloque, error instanceof ErrorVisible ? error.message : 'No fue posible traer la visita anterior.');
    });
  }

  function traerVisita(bloque, turno, pulsado) {
    if (!turno.candidato || turno.estado === 'trayendo') return Promise.resolve();
    const form = formulario();

    const seguir = function () {
      turno.estado = 'trayendo';
      ocupar(bloque, pulsado || null, true);
      return obtenerDatos(turno.candidato, 'visita', turno.documento).then(function (r) {
        if (estados.get(bloque) !== turno || !bloque.isConnected) return;
        /* Se toma justo antes de reemplazar: pudo escribirse algo mientras
           llegaba la visita. */
        const destino = cargarVisita(r.datos, loQueSeConserva(form, bloque));
        if (!destino) return;
        estados.set(destino, { documento: turno.documento, estado: 'traido', candidato: turno.candidato });
        pintarTraido(destino, r.visita, 'visita');
        if (typeof destino.scrollIntoView === 'function') destino.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (typeof mostrarAvisoBreve === 'function') {
          mostrarAvisoBreve('Visita del ' + fechaLegible(r.visita && r.visita.fecha) + ' traída. Revísela con la familia.', 'success');
        }
      }).catch(function (error) {
        if (estados.get(bloque) !== turno) return;
        turno.estado = 'aviso';
        ocupar(bloque, null, false);
        pintarError(bloque, error instanceof ErrorVisible ? error.message : 'No fue posible traer la visita anterior.');
      });
    };

    if (!hayLoQueSeReemplaza(form, bloque) || typeof pedirConfirmacion !== 'function') return seguir();

    return new Promise(function (resolver) {
      pedirConfirmacion({
        titulo: 'Traer toda la visita',
        mensaje: 'Lo escrito en la vivienda, las familias, los demás integrantes y el plan de cuidado se reemplaza ' +
          'por la visita del ' + fechaLegible(turno.candidato.fecha) + '. Se conservan el consentimiento, la ' +
          'situación inminente, el EBS, la fecha, las personas presentes y lo escrito de esta persona.',
        textoConfirmar: 'Traer toda la visita',
        textoCancelar: 'Cancelar',
        tono: 'primario',
        alConfirmar: function () { resolver(seguir()); },
        alCancelar: function () { resolver(); }
      });
    });
  }

  /* ---------------------------------------------------------
     5. ARRANQUE
     --------------------------------------------------------- */

  /* Un formulario en blanco (empezar otra, cargar una ficha) no conserva
     avisos de la anterior. */
  function alReiniciar() {
    document.querySelectorAll('#encuestaForm [data-rol="visitaAnterior"]').forEach(function (zona) { zona.remove(); });
    bloquesDeIntegrante().forEach(function (bloque) { estados.delete(bloque); });
  }

  function inicializar() {
    const form = formulario();
    if (!form || form.dataset.visitaAnterior) return;
    form.dataset.visitaAnterior = 'si';
    form.addEventListener('change', alCambiar);
    form.addEventListener('reset', alReiniciar);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inicializar);
  else inicializar();

  window.TRAER_VISITA = {
    revisar: revisar,
    _paraPruebas: {
      estadoDe: function (bloque) { return estados.get(bloque) || null; },
      traerPersona: traerPersona,
      traerVisita: traerVisita,
      enBlanco: enBlanco,
      hayLoQueSeReemplaza: hayLoQueSeReemplaza,
      loQueSeConserva: loQueSeConserva,
      inicializar: inicializar
    }
  };
})();
