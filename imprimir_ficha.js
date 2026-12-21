/* =========================================================================
   Encuesta_APS — La ficha impresa o en PDF (RN-232)
   -------------------------------------------------------------------------
   «Imprimir», en el Historial y en el detalle, abre la ficha completa en el
   orden y con los números de ítem del instrumento del Ministerio y con las
   respuestas en palabras; desde ahí el navegador la imprime o la guarda como
   PDF (window.print). No hay librería de PDF: el papel lo pone la hoja de
   estilos (impresion.css) y la numeración, las cajas de margen de @page.

   TRES PARTES
     1. armar     la ficha → un modelo de texto (secciones, respuestas, plan).
                  Sin DOM: se prueba en Node y sirve igual para una ficha de
                  la base que para una que sigue en este equipo.
     2. pintar    el modelo → nodos, siempre con textContent.
     3. la vista  abrir, imprimir y cerrar; qué ficha se trae y de dónde.

   DE DÓNDE SALE LA FICHA
     - Si está en la base, de la base (/api/ficha_completa, acción
       «imprimir»): el servidor decide si esta persona la recibe y deja la
       consulta en la auditoría. Si dice que no, no se imprime la copia local.
     - Sin conexión, si este equipo tiene su copia, se imprime la copia y la
       hoja lo dice.
     - Si todavía no sube, la de este equipo: es de quien la capturó, y la
       hoja dice que aún no está en la base.

   SEGURIDAD
     - El código no viaja en la dirección y el nombre del archivo es el
       código de la ficha, sin datos de personas.
     - Al cerrar la vista, o al bloquearse la pantalla, lo pintado se borra.
     - Cada hoja dice quién la imprimió y cuándo.
   ========================================================================= */

'use strict';

/* `var`: app.js pregunta si existe antes de ofrecer el botón, y una `const`
   todavía sin asignar haría fallar esa pregunta. */
var FICHA_IMPRESA = (function () {

  /* =======================================================================
     1. EL MODELO
     ======================================================================= */

  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  const PARTES = {
    1: 'Política general de seguridad de la información',
    2: 'Información general',
    3: 'Identificación de las condiciones del entorno y la vivienda',
    4: 'Procesos cuidadores, deteriorantes y condiciones de salud relacionadas con la familia',
    5: 'Procesos cuidadores, deteriorantes y condiciones de salud de los integrantes de la familia',
    6: 'Plan de cuidado'
  };

  const ESTADOS = {
    borrador: 'En captura', interrumpida_urgencia: 'Interrumpida por urgencia',
    incompleta_causa_externa: 'Incompleta por causa externa', cerrada: 'En la base', sincronizada: 'En la base'
  };

  const PRIORIDADES = { inmediata: 'Inmediata', prioritaria: 'Prioritaria', regular: 'Regular' };

  /* Números del instrumento en cada plan: 6.1 vivienda, 6.2 familia y 6.3
     persona. El 136 está dos veces en el papel (acción y respuesta). */
  const NUMEROS_PLAN = {
    vivienda: { ebs: '111', vivienda: '112', accion: ['113', '114', '115'], seguimiento: ['116', '117', '118', '119'] },
    familia: { ebs: '120', vivienda: '121', familia: '122', accion: ['123', '124', '125'], seguimiento: ['126', '127', '128', '129'] },
    persona: { ebs: '130', vivienda: '131', familia: '132', tipo: '133', numero: '134',
      accion: ['135', '136a', '136b'], seguimiento: ['137', '138', '139', '140'] }
  };

  /* Preguntas que el formulario no numera y el instrumento sí. */
  const ITEM_PROPIO = { puntajeAssist: '109', puntajeAudit: '109', puntajeCrafft: '109' };

  const ETIQUETA_PROPIA = {
    edadCalculada: 'Edad el día de la visita',
    comuna: 'Comuna',
    idFamiliaBloque: 'Código de la familia',
    sinContactoTelefonico: 'Novedad de contacto',
    puntajeAssist: 'Instrumentos de consumo: puntaje ASSIST',
    puntajeAudit: 'Instrumentos de consumo: puntaje AUDIT',
    puntajeCrafft: 'Instrumentos de consumo: puntaje CRAFFT'
  };

  /* Lo dicen los avisos del encabezado. */
  const SOLO_EN_AVISOS = ['visitaIncompleta', 'motivoVisitaIncompleta'];

  function vacia(v) {
    return v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
  }

  /* «2026-10-05» → «5 oct 2026», sin pasar por Date: no retrocede un día. */
  function fecha(texto) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(texto === null || texto === undefined ? '' : texto));
    if (m && MESES[Number(m[2]) - 1]) return Number(m[3]) + ' ' + MESES[Number(m[2]) - 1] + ' ' + m[1];
    return vacia(texto) ? null : String(texto);
  }

  /* «5 oct 2026, 09:30» en la hora de Colombia. */
  function fechaHora(valor) {
    if (vacia(valor)) return null;
    const instante = new Date(valor);
    if (isNaN(instante.getTime())) return null;
    const p = {};
    new Intl.DateTimeFormat('es-CO', {
      timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(instante).forEach(function (parte) { p[parte.type] = parte.value; });
    return fecha(p.year + '-' + p.month + '-' + p.day) + ', ' + p.hour + ':' + p.minute;
  }

  function cantidad(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }

  function nombreCompleto(i) {
    return [i.primerNombre, i.segundoNombre, i.primerApellido, i.segundoApellido]
      .filter(function (parte) { return !vacia(parte); }).join(' ');
  }

  function documentoDe(tipo, numero) {
    return [tipo, numero].filter(function (parte) { return !vacia(parte); }).join(' ');
  }

  /* «N.° de habitaciones: (cálculo auto)» → «N.° de habitaciones». */
  function etiquetaLimpia(definicion) {
    if (ETIQUETA_PROPIA[definicion.campo]) return ETIQUETA_PROPIA[definicion.campo];
    return String(definicion.etiqueta || '')
      .replace(/\s*:?\s*\((?:generado|autom[aá]tico|c[aá]lculo auto(?:m[aá]tico)?)\)/gi, '')
      .replace(/\s*:\s*$/, '');
  }

  function numeroEscrito(campo, v) {
    /* Las coordenadas se copian a un mapa: van con punto. */
    return campo === 'latitud' || campo === 'longitud' ? String(v) : String(v).replace('.', ',');
  }

  /* Una pregunta respondida. `ancho` es cuántas de las doce partes del renglón
     pide: la cifra va de a cuatro por renglón, lo corto de a tres, lo mediano
     de a dos, y las listas largas solas. */
  const PARTES_DEL_RENGLON = 12;

  function respuesta(item, etiqueta, valores) {
    const textos = valores.map(String);
    const rotulo = etiqueta.length;
    const largo = textos.join('').length;
    let ancho = PARTES_DEL_RENGLON;
    if (textos.length > 1) {
      if (textos.length <= 3 && largo <= 40 && rotulo <= 90) ancho = 6;
    } else if (largo <= 10 && rotulo <= 26) ancho = 3;
    else if (largo <= 30 && rotulo <= 62) ancho = 4;
    else if (largo <= 72 && rotulo <= 130) ancho = 6;
    return { item: item || '', etiqueta: etiqueta, valores: textos, ancho: ancho, falta: false };
  }

  function sinResponder(item, etiqueta) {
    return Object.assign(respuesta(item, etiqueta, ['Sin respuesta']), { falta: true });
  }

  /* «A3.92, A3.93, A3.94, A3.97» → «A3.92 a A3.94, A3.97». */
  function rangos(items) {
    const partes = items.map(function (item) {
      const m = /^([A-Z]\d+\.)?(\d+)$/.exec(item);
      return { item: item, prefijo: m ? m[1] || '' : null, numero: m ? Number(m[2]) : null };
    });
    const salida = [];
    let i = 0;
    while (i < partes.length) {
      let j = i;
      while (partes[i].prefijo !== null && j + 1 < partes.length && partes[j + 1].prefijo === partes[i].prefijo &&
        partes[j + 1].numero === partes[j].numero + 1) j++;
      if (j - i >= 2) salida.push(partes[i].item + ' a ' + partes[j].item);
      else for (let k = i; k <= j; k++) salida.push(partes[k].item);
      i = j + 1;
    }
    return salida.join(', ');
  }

  /* Los renglones en orden, sin saltarse ni adelantar preguntas. */
  function enRenglones(respuestas) {
    const renglones = [];
    let actual = [];
    let ocupado = 0;
    respuestas.forEach(function (r) {
      if (ocupado + r.ancho > PARTES_DEL_RENGLON) {
        renglones.push(actual);
        actual = [];
        ocupado = 0;
      }
      actual.push(r);
      ocupado += r.ancho;
    });
    if (actual.length > 0) renglones.push(actual);
    return renglones;
  }

  /**
   * La ficha lista para pintar.
   * @param encuesta   como la arma el formulario o /api/ficha_completa
   * @param opciones   { motor, traductor, campos, impresion, copia, ahora,
   *                     impresaPor, nombreDeAccion }
   *   motor       las funciones de reglas.js y anexo.js
   *   traductor   crearTraductorDeRespuestas (respuestas_ficha.js)
   *   campos      CAMPOS_FICHA (campos_ficha.js)
   *   impresion   lo que agrega el servidor; null en la copia del equipo
   *   copia       null | 'sin_subir' | 'sin_conexion'
   */
  function armar(encuesta, opciones) {
    const e = encuesta || {};
    const m = opciones.motor;
    const t = opciones.traductor;
    const campos = opciones.campos;
    const extra = opciones.impresion || {};
    const familias = Array.isArray(e.familias) ? e.familias : [];
    /* Cómo va la ficha en el archivo plano (variables 123 y 124). Lo calcula
       el servidor con la misma función del plano; la copia del equipo no lo
       tiene. */
    const planoDeLaFicha = extra.codigosPlano || {};
    const codigoPlano = planoDeLaFicha.vivienda || null;
    const sinConsentimiento = e.consentimiento === 'no';

    const meta = opciones.impresion
      ? { personasPorHabitacion: extra.personasPorHabitacion, hacinamiento: extra.hacinamiento }
      : { personasPorHabitacion: e.personasPorHabitacion, hacinamiento: vacia(e.hacinamiento) ? null : e.hacinamiento === 'si' };

    /* Qué preguntas sin respuesta sí había que hacer: las que el motor de
       reglas echa de menos. Las demás no aplican o son opcionales. */
    let faltantes = new Set();
    try {
      faltantes = new Set(m.evaluarTodo(e).map(function (i) { return i.ruta || i.campo; }));
    } catch (error) { /* una ficha antigua que el motor no evalúa se imprime igual */ }

    /* RN-022: sin coordenadas, pero con el motivo registrado, no falta nada. */
    function conMotivo(campo, objeto) {
      return (campo === 'latitud' || campo === 'longitud') && !vacia(objeto.motivoSinGeorreferenciacion);
    }

    function valoresDe(nivel, definicion, objeto, ctx) {
      const campo = definicion.campo;
      if (campo === 'sinContactoTelefonico') return objeto[campo] === true ? ['Sin contacto telefónico'] : [];
      if (campo === 'hogarNumero') return vacia(objeto[campo]) ? [] : ['Hogar ' + objeto[campo]];
      const especial = t.especiales[nivel][campo];
      if (especial) {
        const v = especial(objeto, ctx);
        return vacia(v) ? [] : [typeof v === 'number' ? numeroEscrito(campo, v) : String(v)];
      }
      const crudo = objeto[campo];
      if (Array.isArray(crudo)) return t.opciones(definicion.catalogo, crudo);
      const v = t.valor(definicion.catalogo, crudo);
      if (vacia(v)) return [];
      if (typeof v === 'number') return [numeroEscrito(campo, v)];
      let texto = definicion.catalogo ? String(v) : fecha(v);
      if (campo === 'nacionalidad' && !vacia(objeto.nacionalidadOtra)) texto += ' (' + objeto.nacionalidadOtra + ')';
      return [texto];
    }

    /* Las preguntas de un nivel, por subsección y en el orden del formulario. */
    function subsecciones(nivel, objeto, ctx, ruta) {
      const lista = [];
      campos[nivel].forEach(function (definicion) {
        if (SOLO_EN_AVISOS.indexOf(definicion.campo) !== -1) return;
        let sub = lista.length > 0 ? lista[lista.length - 1] : null;
        if (!sub || sub.titulo !== definicion.seccion) {
          sub = { titulo: definicion.seccion, respuestas: [], sinDato: [] };
          lista.push(sub);
        }
        const item = definicion.item || ITEM_PROPIO[definicion.campo] || '';
        const etiqueta = etiquetaLimpia(definicion);
        const valores = valoresDe(nivel, definicion, objeto, ctx);
        if (valores.length > 0) {
          sub.respuestas.push(respuesta(item, etiqueta, valores));
        } else if (faltantes.has(ruta + definicion.campo) && !conMotivo(definicion.campo, objeto)) {
          sub.respuestas.push(sinResponder(item, etiqueta));
        } else {
          if (definicion.campo !== 'sinContactoTelefonico') {
            sub.sinDato.push(definicion.item || (item ? item + ' ' + etiqueta.replace(/^.*puntaje /, '') : etiqueta));
          }
        }
        (t.despues[nivel][definicion.campo] || []).forEach(function (derivada) {
          const v = derivada.valor(objeto, ctx);
          if (!vacia(v)) sub.respuestas.push(respuesta(derivada.item, derivada.etiqueta, [String(v)]));
        });
        /* RN-022: por qué no hay coordenadas. El formulario lo pide sin número. */
        if (definicion.campo === 'longitud' && !vacia(objeto.motivoSinGeorreferenciacion)) {
          sub.respuestas.push(respuesta('', 'Motivo por el que no hay coordenadas', [objeto.motivoSinGeorreferenciacion]));
        }
      });
      lista.forEach(function (sub) {
        sub.renglones = enRenglones(sub.respuestas);
        sub.sinDato = rangos(sub.sinDato.filter(function (v, i, todos) { return todos.indexOf(v) === i; }));
      });
      return lista;
    }

    /* ---------- Personas ---------- */
    let alertas = [];
    let sinConducta = [];
    let riesgo = null;
    let plan = null;
    if (!sinConsentimiento) {
      try {
        alertas = m.evaluarAlertas(e);
        sinConducta = m.verificarTrazabilidadAlertas(e, alertas);
        riesgo = m.clasificarRiesgoFamiliar(e, alertas);
        plan = m.resumirPlanCuidado(e, alertas);
      } catch (error) { alertas = []; sinConducta = []; }
    }

    const personas = [];
    let pendientes = 0;
    const bloquesDeFamilia = familias.map(function (familia, f) {
      const integrantes = Array.isArray(familia.integrantes) ? familia.integrantes : [];
      const declarados = Number(familia.numeroIntegrantes) || 0;
      const faltan = Math.max(0, declarados - integrantes.length);
      const hogar = Number(familia.hogarNumero) >= 1 ? Number(familia.hogarNumero) : f + 1;
      pendientes += faltan;
      const rutaFamilia = 'familias[' + f + '].';

      const personasDeLaFamilia = integrantes.map(function (integrante, i) {
        const contexto = m.contextoIntegrante(integrante, e);
        const edad = contexto.edadMeses === null ? null
          : m.describirEdad(m.calcularEdad(integrante.fechaNacimiento, e.fechaDiligenciamiento));
        /* Su fecha de caracterización: la de la visita en que se le
           caracterizó. Quien llegó en una visita posterior (RN-051) tiene la
           de esa visita, que trae el servidor; si esa visita no aparece, la
           de la ficha, igual que api/_fichas_pdf.js al elegir por período. */
        const suVisita = Number(integrante.visitaNumero) > 1 ? Number(integrante.visitaNumero) : 1;
        const deSuVisita = suVisita > 1
          ? (extra.visitas || []).find(function (v) { return Number(v.numero) === suVisita; }) : null;
        const fechaIso = (deSuVisita && deSuVisita.fecha) || e.fechaDiligenciamiento || null;
        const persona = {
          numero: i + 1,
          familia: f + 1,
          hogar: hogar,
          nombre: nombreCompleto(integrante) || 'Integrante ' + (i + 1),
          documento: documentoDe(integrante.tipoId, integrante.numeroId),
          tipoDocumento: t.etiqueta('CAT_TIPO_ID_INTEGRANTE', integrante.tipoId) || null,
          edad: edad,
          sexo: t.valor('CAT_SEXO', integrante.sexo),
          rol: t.valor('CAT_ROL_FAMILIAR', integrante.rolFamiliar),
          visita: Number(integrante.visitaNumero) > 1 ? Number(integrante.visitaNumero) : null,
          fechaIso: fechaIso,
          fechaCaracterizacion: fecha(fechaIso),
          plan: integrante.planPersona || null,
          integrante: integrante,
          subsecciones: subsecciones('integrante', integrante,
            { encuesta: e, meta: meta, familia: familia, contexto: contexto }, rutaFamilia + 'integrantes[' + i + '].')
        };
        personas.push(persona);
        return persona;
      });

      return {
        numero: f + 1,
        hogar: hogar,
        codigo: familia.idFamilia || null,
        codigoPlano: (planoDeLaFicha.familias || [])[f] || null,
        cf: familia.codigoCf || null,
        alias: familia.aliasFamilia || null,
        tipo: t.valor('CAT_TIPO_FAMILIA', familia.tipoFamilia),
        declarados: declarados,
        faltan: faltan,
        antecedentes: ((extra.antecedentes && extra.antecedentes[familia.idFamilia]) || familia.antecedentes || [])
          .map(function (a) {
            return (a.origen === 'base_previa' ? 'base 2025–2026, vivienda ' : 'ficha ') + a.referencia +
              (a.fecha ? ' (' + fecha(a.fecha) + (a.ebs ? ', ' + a.ebs : '') + ')' : '');
          }),
        plan: familia.planFamilia || null,
        subsecciones: subsecciones('familia', familia, { encuesta: e, meta: meta, familia: familia }, rutaFamilia),
        personas: personasDeLaFamilia
      };
    });

    const hogaresConFamilia = new Set(bloquesDeFamilia.map(function (f) { return f.hogar; }));
    const declaradosHogares = Number(e.hogaresEnVivienda) || 0;
    const hogaresSinCaracterizar = [];
    for (let n = 1; n <= declaradosHogares; n++) {
      if (!hogaresConFamilia.has(n)) hogaresSinCaracterizar.push(n);
    }

    /* ---------- Partes 1 a 3: la ficha y la vivienda ---------- */
    const deLaFicha = subsecciones('ficha', e, { encuesta: e, meta: meta }, '');
    const partes = [];
    ['1', '2', '3'].forEach(function (numero) {
      const propias = deLaFicha.filter(function (s) { return s.titulo.charAt(0) === numero && s.titulo.charAt(1) === '.'; });
      if (propias.length > 0) partes.push({ numero: numero, titulo: PARTES[numero], subsecciones: propias });
    });
    /* Una pregunta que el formulario ubique fuera de las secciones 1 a 3 no se
       pierde: va al final de la 3. */
    const otras = deLaFicha.filter(function (s) { return !/^[123]\./.test(s.titulo) && s.respuestas.length > 0; });
    if (otras.length > 0 && partes.length > 0) {
      partes[partes.length - 1].subsecciones = partes[partes.length - 1].subsecciones.concat(otras);
    }

    /* ---------- Plan ---------- */
    function filaConDatos(fila) {
      return Boolean(fila) && Object.keys(fila).some(function (k) { return !vacia(fila[k]); });
    }
    const nombreDeAccion = function (codigo) {
      const nombres = extra.acciones || {};
      if (!vacia(nombres[codigo])) return nombres[codigo];
      return typeof opciones.nombreDeAccion === 'function' ? opciones.nombreDeAccion(codigo) : null;
    };
    const control = function (f1, estado, motivo) {
      if (vacia(f1) && vacia(estado)) return null;
      return { fecha: fecha(f1), estado: t.valor('CAT_ESTADO_SEGUIMIENTO', estado), motivo: vacia(motivo) ? null : motivo };
    };
    function planImpreso(datos, tipo, duenio) {
      const numeros = NUMEROS_PLAN[tipo];
      const p = datos || {};
      const acciones = (p.acciones || []).filter(filaConDatos).map(function (a) {
        return {
          quien: documentoDe(a.ejecutorTipoId, a.ejecutorNumeroId),
          codigo: a.codigoAccion || null,
          nombre: a.codigoAccion ? nombreDeAccion(a.codigoAccion) : null,
          procedimiento: a.procedimientoRealizado || null,
          respuesta: t.valor('CAT_TIPO_RESPUESTA', a.tipoRespuesta),
          derivada: a.tipoRespuesta === 'derivada',
          institucion: a.institucionDestino || null,
          cita: a.tipoRespuesta === 'derivada' ? fecha(a.fechaCita) : null
        };
      });
      const seguimientos = (p.seguimientos || []).filter(filaConDatos).map(function (s) {
        return {
          quien: documentoDe(s.seguimientoTipoId, s.seguimientoNumeroId),
          accion: s.accionConcertada || null,
          primero: control(s.seg1Fecha, s.seg1Estado, s.seg1MotivoNc),
          segundo: control(s.seg2Fecha, s.seg2Estado, s.seg2MotivoNc)
        };
      });
      const llaves = [
        respuesta(numeros.ebs, 'Código de EBS', [p.codigoEbs || e.equipoSaludId || 'Sin dato']),
        respuesta(numeros.vivienda, 'Código de vivienda', [p.codigoVivienda || e.idHogar || 'Se asigna al subir la ficha'])
      ];
      if (numeros.familia) {
        llaves.push(respuesta(numeros.familia, 'Código de familia / hogar', [p.codigoFamilia || duenio.codigoFamilia || 'Se asigna al subir la ficha']));
      }
      if (numeros.tipo) {
        llaves.push(respuesta(numeros.tipo, 'Tipo de identificación', [duenio.tipoDocumento || p.tipoIdIntegrante || 'Sin dato']));
        llaves.push(respuesta(numeros.numero, 'Número de identificación', [duenio.numeroDocumento || p.numeroIdIntegrante || 'Sin dato']));
      }
      return { titulo: duenio.titulo, numeros: numeros, llaves: enRenglones(llaves.map(function (l) { l.ancho = 4; return l; })),
        acciones: acciones, seguimientos: seguimientos, conDatos: acciones.length > 0 || seguimientos.length > 0 };
    }

    const planVivienda = planImpreso(e.planVivienda, 'vivienda', { titulo: 'Vivienda' });
    const planesFamilia = bloquesDeFamilia.map(function (f) {
      return planImpreso(f.plan, 'familia', { titulo: 'Familia ' + f.numero + (f.codigo ? ' · ' + f.codigo : ''), codigoFamilia: f.codigo });
    });
    const planesPersona = personas.map(function (p) {
      return planImpreso(p.plan, 'persona', {
        titulo: 'Familia ' + p.familia + ' · ' + p.nombre,
        codigoFamilia: bloquesDeFamilia[p.familia - 1].codigo,
        tipoDocumento: p.tipoDocumento, numeroDocumento: p.integrante.numeroId || null
      });
    });

    /* ---------- Alertas ---------- */
    const clave = function (a) { return [a.codigo, a.plan, a.referencia, a.ruta].join('|'); };
    const abiertas = new Set(sinConducta.map(clave));
    const limpiarRegla = typeof m.sinCodigoDeRegla === 'function' ? m.sinCodigoDeRegla : function (texto) { return texto; };
    const PLAN = { vivienda: 'Plan de la vivienda', familia: 'Plan de la familia', persona: 'Plan de la persona' };
    const alertasImpresas = alertas.map(function (a) {
      return {
        prioridad: a.prioridad,
        prioridadTexto: PRIORIDADES[a.prioridad] || a.prioridad,
        titulo: a.titulo,
        descripcion: limpiarRegla(a.descripcion) || null,
        quien: a.referencia || 'Vivienda',
        plan: PLAN[a.plan] || null,
        plazo: a.plazoDias ? cantidad(a.plazoDias, 'día', 'días') : null,
        sivigila: a.notificaSivigila === true,
        conConducta: !abiertas.has(clave(a)),
        /* De quién es (no se imprime): la hoja de una persona sólo lleva
           las suyas, las de su familia y las de la vivienda. */
        ruta: a.ruta || null,
        referencia: a.referencia || null,
        nivel: a.plan || null
      };
    });

    /* ---------- Encabezado ---------- */
    const avisos = [];
    if (opciones.copia === 'sin_subir') {
      avisos.push('Esta ficha todavía no está en la base: es la copia de este equipo. ' +
        'Los códigos de vivienda, de familia y de visita (CF) se asignan al subirla.');
    } else if (opciones.copia === 'sin_conexion') {
      avisos.push('Impresa sin conexión, con la copia guardada en este equipo: puede no traer ' +
        'lo que se haya cambiado desde otro.');
    }
    if (sinConsentimiento) {
      avisos.push('Sin consentimiento informado: no se registró la captura de datos.');
    }
    if (e.visitaIncompleta === true) {
      avisos.push('Visita cerrada por causa externa' +
        (vacia(e.motivoVisitaIncompleta) ? '.' : ': ' + e.motivoVisitaIncompleta));
    }
    if (hogaresSinCaracterizar.length > 0) {
      avisos.push((hogaresSinCaracterizar.length === 1
        ? 'Falta por caracterizar el hogar ' : 'Faltan por caracterizar los hogares ') + hogaresSinCaracterizar.join(', ') +
        (hogaresSinCaracterizar.length === 1 ? ' (declarado' : ' (declarados') + ' en el ítem 28).');
    }
    if (pendientes > 0) {
      avisos.push((pendientes === 1 ? 'Falta 1 integrante' : 'Faltan ' + pendientes + ' integrantes') +
        ' por caracterizar (' + (pendientes === 1 ? 'declarado' : 'declarados') + ' en el ítem 51).');
    }
    /* Hasta aquí, lo que vale para todo el que está en la ficha. Lo que sigue
       depende de qué personas trae la hoja: la de una sola persona lo vuelve
       a contar (paraUnaPersona). */
    const avisosGenerales = avisos.slice();
    if (plan && plan.pendiente) avisos.push(avisoDelPlan(plan.alertasSinConducta));
    let sinRespuesta = 0;
    if (faltantes.size > 0) {
      sinRespuesta = partes.reduce(function (n, p) {
        return n + contarFaltas(p.subsecciones);
      }, 0) + bloquesDeFamilia.reduce(function (n, f) {
        return n + contarFaltas(f.subsecciones) + f.personas.reduce(function (k, p) { return k + contarFaltas(p.subsecciones); }, 0);
      }, 0);
      if (sinRespuesta > 0) avisos.push(avisoDeFaltas(sinRespuesta));
    }

    const perfil = e.perfilProfesional === 'otro' ? (e.perfilProfesionalOtro || 'Otro')
      : t.valor('CAT_PERFIL_PROFESIONAL', e.perfilProfesional);
    const cfs = bloquesDeFamilia.map(function (f) { return f.cf; }).filter(Boolean)
      .filter(function (v, i, todos) { return todos.indexOf(v) === i; });
    const microterritorio = t.especiales.ficha.microterritorio(e);
    const territorio = t.especiales.ficha.territorio(e);
    const estado = opciones.copia === 'sin_subir' ? 'Sin subir: sólo en este equipo'
      : opciones.copia === 'sin_conexion' ? 'Copia de este equipo'
        : ESTADOS[extra.estado] || extra.estado || 'En la base';

    const resumen = [
      respuesta('15', 'Código de la ficha', [e.codigoFicha || 'Sin código']),
      respuesta('A2.123', 'Código con que se reporta en el archivo plano', [codigoPlano ||
        (opciones.copia === 'sin_subir' ? 'Se asigna al subir la ficha'
          : opciones.copia === 'sin_conexion' ? 'Se ve al imprimirla con conexión' : 'Sin código: falta UZPE, territorio o microterritorio')]),
      respuesta('16', 'Fecha de la visita', [fecha(e.fechaDiligenciamiento) || 'Sin fecha']),
      respuesta('', 'Código de la visita (CF)', [cfs.length > 0 ? cfs.join(', ') : 'Se asigna al subir la ficha']),
      respuesta('10', 'Equipo Básico de Salud', [e.equipoSaludId || 'Sin equipo']),
      respuesta('12-14', 'Diligenciada por', [[extra.responsable, documentoDe(e.responsableTipoId, e.responsableNumeroId), perfil]
        .filter(function (v) { return !vacia(v); }).join(' · ') || 'Sin responsable']),
      respuesta('7-8', 'Territorio y microterritorio', [[territorio, microterritorio].filter(Boolean).join(' · ') || 'Sin territorio']),
      respuesta('21', 'Dirección', [e.direccion || 'Sin dirección']),
      respuesta('', 'En la vivienda', [[cantidad(Math.max(declaradosHogares, hogaresConFamilia.size), 'hogar', 'hogares'),
        cantidad(familias.length, 'familia', 'familias'), cantidad(personas.length, 'persona', 'personas')].join(' · ')]),
      respuesta('', 'Riesgo familiar', [riesgo ? riesgo.etiqueta : 'Sin calcular']),
      respuesta('', 'Estado', [estado])
    ];
    [6, 6, 4, 4, 4, 12, 6, 6, 5, 4, 3].forEach(function (ancho, i) { resumen[i].ancho = ancho; });

    const visitas = [{ numero: 1, fecha: fecha(e.fechaDiligenciamiento),
      responsable: extra.responsable || documentoDe(e.responsableTipoId, e.responsableNumeroId) || null,
      integrantes: personas.filter(function (p) { return !p.visita; }).length }]
      .concat((extra.visitas || []).map(function (v) {
        return { numero: v.numero, fecha: fecha(v.fecha), responsable: v.responsable, integrantes: v.integrantes };
      }));

    return {
      codigo: e.codigoFicha || '',
      codigoPlano: codigoPlano,
      equipo: e.equipoSaludId || '',
      fechaVisita: fecha(e.fechaDiligenciamiento) || '',
      impresaPor: opciones.impresaPor || null,
      impresaEl: fechaHora(opciones.ahora || new Date()),
      guardadaEl: fechaHora(e.fechaRegistro),
      subidaEl: fechaHora(e.recibidaEn),
      modificadaEl: (Array.isArray(e.fechasModificacion) ? e.fechasModificacion : []).map(function (f) { return fechaHora(f) || fecha(f); }).filter(Boolean),
      resumen: ordenarResumen(resumen),
      avisos: avisos,
      avisosGenerales: avisosGenerales,
      sinRespuesta: sinRespuesta,
      visitas: visitas,
      partes: partes,
      familias: bloquesDeFamilia,
      personas: personas,
      hogaresSinCaracterizar: hogaresSinCaracterizar,
      pendientes: pendientes,
      sinConsentimiento: sinConsentimiento,
      riesgo: riesgo,
      alertas: alertasImpresas,
      planVivienda: planVivienda,
      planesFamilia: planesFamilia,
      planesPersona: planesPersona
    };
  }

  function contarFaltas(subs) {
    return subs.reduce(function (n, s) { return n + s.respuestas.filter(function (r) { return r.falta; }).length; }, 0);
  }

  function avisoDelPlan(sinConducta) {
    return 'Plan de cuidado pendiente' + (sinConducta > 0
      ? ': ' + cantidad(sinConducta, 'alerta sin conducta registrada.', 'alertas sin conducta registrada.') : '.');
  }

  function avisoDeFaltas(n) {
    return n === 1 ? 'Hay 1 pregunta obligatoria sin respuesta: está marcada «Sin respuesta».'
      : 'Hay ' + n + ' preguntas obligatorias sin respuesta: están marcadas «Sin respuesta».';
  }

  function ordenarResumen(resumen) { return enRenglones(resumen); }

  /* -----------------------------------------------------------------------
     RN-235 — La hoja de una sola persona, para su historia clínica
     -----------------------------------------------------------------------
     De la ficha entera, lo que comparte con los suyos —la vivienda (partes 1
     a 3), su familia (parte 4) y el plan de las dos— y lo suyo (parte 5 y su
     plan). Nada de lo propio de los demás integrantes: ni sus respuestas, ni
     sus alertas, ni su plan, ni sus nombres en la lista de quiénes están. Sus
     datos de salud no van a la historia clínica de otra persona.
     ----------------------------------------------------------------------- */

  /* ¿La alerta es de la vivienda, de su familia o suya? Por la ruta que le
     da el motor (familias[f].integrantes[i]…); sin ruta, por la referencia
     («Familia 1», «Familia 1 · Nombre»). Ante la duda, no va. */
  function alertaDeLaPersona(alerta, f, i, nombre) {
    const ruta = alerta.ruta || '';
    if (/^familias\[/.test(ruta)) {
      const suya = 'familias[' + f + '].integrantes[' + i + ']';
      if (ruta === suya || ruta.indexOf(suya + '.') === 0) return true;
      if (/^familias\[\d+\]\.integrantes\[/.test(ruta)) return false;
      const deSuFamilia = 'familias[' + f + ']';
      return ruta === deSuFamilia || ruta.indexOf(deSuFamilia + '.') === 0 || ruta.indexOf(deSuFamilia + '[') === 0;
    }
    if (ruta) return true;   // planVivienda y demás rutas de la vivienda
    const referencia = alerta.referencia || '';
    if (!referencia) return alerta.nivel !== 'persona';
    const familia = 'Familia ' + (f + 1);
    return referencia === familia || referencia === familia + ' · ' + nombre;
  }

  function paraUnaPersona(modelo, indice) {
    const persona = modelo.personas[indice];
    if (!persona) return null;
    const f = persona.familia - 1;
    const i = persona.numero - 1;
    /* De los demás, sólo cuántos son: ni nombres ni documentos. */
    const familia = Object.assign({}, modelo.familias[f], {
      personas: [persona], personasTotal: modelo.familias[f].personas.length
    });
    const alertas = modelo.alertas.filter(function (a) { return alertaDeLaPersona(a, f, i, persona.nombre); });

    const sinRespuesta = modelo.partes.reduce(function (n, p) { return n + contarFaltas(p.subsecciones); }, 0) +
      contarFaltas(familia.subsecciones) + contarFaltas(persona.subsecciones);
    const sinConducta = alertas.filter(function (a) { return !a.conConducta; }).length;
    const avisos = modelo.avisosGenerales.slice();
    if (sinConducta > 0) avisos.push(avisoDelPlan(sinConducta));
    if (sinRespuesta > 0) avisos.push(avisoDeFaltas(sinRespuesta));

    const cuenta = function (prioridad) { return alertas.filter(function (a) { return a.prioridad === prioridad; }).length; };
    return Object.assign({}, modelo, {
      persona: persona,
      avisos: avisos,
      avisosGenerales: modelo.avisosGenerales.slice(),
      sinRespuesta: sinRespuesta,
      familias: [familia],
      personas: [persona],
      alertas: alertas,
      riesgo: modelo.riesgo ? Object.assign({}, modelo.riesgo, {
        inmediatas: cuenta('inmediata'), prioritarias: cuenta('prioritaria'), regulares: cuenta('regular')
      }) : null,
      planesFamilia: [modelo.planesFamilia[f]].filter(Boolean),
      planesPersona: [modelo.planesPersona[indice]].filter(Boolean)
    });
  }

  /* =======================================================================
     2. PINTAR
     ======================================================================= */

  function el(etiqueta, clase, texto) {
    const nodo = document.createElement(etiqueta);
    if (clase) nodo.className = clase;
    if (texto !== undefined && texto !== null) nodo.textContent = String(texto);
    return nodo;
  }

  function con(padre, hijos) {
    [].concat(hijos).forEach(function (h) { if (h) padre.appendChild(h); });
    return padre;
  }

  function numeroDeItem(item) {
    return item ? el('span', 'imp-item', item) : null;
  }

  function nodoRespuesta(r) {
    const celda = el('div', 'imp-campo imp-campo--' + r.ancho + (r.falta ? ' imp-campo--falta' : ''));
    const rotulo = con(el('dt', 'imp-rotulo'), [numeroDeItem(r.item), el('span', null, r.etiqueta)]);
    const valor = el('dd', 'imp-valor');
    if (r.valores.length === 1) {
      valor.textContent = r.valores[0];
    } else {
      const largo = r.valores.reduce(function (mayor, v) { return Math.max(mayor, v.length); }, 0);
      const lista = el('ul', 'imp-lista' + (r.ancho === 6 ? ' imp-lista--corrida' : largo <= 36 ? ' imp-lista--3' : largo <= 76 ? ' imp-lista--2' : ''));
      r.valores.forEach(function (v) { lista.appendChild(el('li', null, v)); });
      valor.appendChild(lista);
    }
    return con(celda, [rotulo, valor]);
  }

  function nodoRenglon(renglon, clase) {
    return con(el('dl', 'imp-fila' + (clase ? ' ' + clase : '')), renglon.map(nodoRespuesta));
  }

  function titular(numero, titulo, nivel) {
    return con(el('div', 'imp-titular'), [el('span', 'imp-placa', numero), el(nivel || 'h2', 'imp-titulo', titulo)]);
  }

  /* El título nunca se queda solo al pie de una hoja: va en el mismo bloque
     que su primer renglón. Una subsección corta no se parte. */
  function nodoSubseccion(sub, encabezado) {
    const caja = el('section', 'imp-sub' + (sub.renglones.length <= 4 ? ' imp-sub--corta' : ''));
    const inicio = el('div', 'imp-junto');
    if (encabezado) inicio.appendChild(encabezado);
    inicio.appendChild(el('h3', 'imp-sub__titulo', sub.titulo));
    caja.appendChild(inicio);
    if (sub.renglones.length === 0) {
      inicio.appendChild(el('p', 'imp-nota', 'No aplica o no se preguntó: ' + sub.sinDato + '.'));
      return caja;
    }
    inicio.appendChild(nodoRenglon(sub.renglones[0]));
    /* Ni un renglón solo al comienzo de la hoja siguiente: los dos últimos, y
       la nota, van juntos. */
    const resto = sub.renglones.slice(1);
    resto.slice(0, -2).forEach(function (r) { caja.appendChild(nodoRenglon(r)); });
    const cierre = con(el('div', 'imp-junto'), resto.slice(-2).map(function (r) { return nodoRenglon(r); }));
    if (sub.sinDato !== '') {
      cierre.appendChild(el('p', 'imp-nota imp-nota--pie', 'Sin dato, porque no aplica o es opcional: ' + sub.sinDato + '.'));
    }
    if (cierre.childNodes.length > 0) caja.appendChild(cierre);
    return caja;
  }

  function nodoParte(numero, titulo, subs, encabezado) {
    const parte = el('section', 'imp-parte');
    subs.forEach(function (sub, i) {
      parte.appendChild(nodoSubseccion(sub, i === 0 ? con(el('div', 'imp-cabecera'), [encabezado, titular(numero, titulo)]) : null));
    });
    return parte;
  }

  function tabla(clase, columnas, filas) {
    const t = el('table', 'imp-tabla ' + clase);
    const cabeza = el('tr');
    columnas.forEach(function (c) {
      const th = el('th');
      th.scope = 'col';
      con(th, [numeroDeItem(c.item), el('span', null, c.texto)]);
      cabeza.appendChild(th);
    });
    con(t, con(el('thead'), cabeza));
    const cuerpo = el('tbody');
    filas.forEach(function (fila) {
      const tr = el('tr');
      fila.forEach(function (celda, i) {
        const td = el('td');
        td.dataset.rotulo = columnas[i].texto;
        if (celda && celda.nodeType) td.appendChild(celda);
        else td.textContent = vacia(celda) ? '—' : String(celda);
        tr.appendChild(td);
      });
      cuerpo.appendChild(tr);
    });
    return con(t, cuerpo);
  }

  function nodoEncabezado(modelo) {
    const cab = el('header', 'imp-encabezado');
    const logo = el('img', 'imp-logo');
    logo.src = 'logo-ladera.png';
    logo.alt = 'Red de Salud de Ladera E.S.E.';
    con(cab, con(el('div', 'imp-encabezado__fila'), [
      logo,
      con(el('div', 'imp-encabezado__textos'), [
        el('p', 'imp-encabezado__entidad', 'Red de Salud de Ladera E.S.E.'),
        el('h1', 'imp-encabezado__titulo', 'Ficha de caracterización SI-APS'),
        el('p', 'imp-encabezado__instrumento', 'Formulario para identificación APS – Equipos Básicos de Salud')
      ]),
      con(el('p', 'imp-encabezado__codigo'), [el('span', null, 'Ficha'), el('strong', null, modelo.codigo),
        modelo.codigoPlano ? el('span', 'imp-encabezado__plano', 'Archivo plano') : null,
        modelo.codigoPlano ? el('strong', null, modelo.codigoPlano) : null])
    ]));
    con(cab, con(el('div', 'imp-resumen'), modelo.resumen.map(function (r) { return nodoRenglon(r); })));
    if (modelo.avisos.length > 0) {
      con(cab, con(el('div', 'imp-avisos'), [el('p', 'imp-avisos__titulo', 'Tenga en cuenta'),
        con(el('ul', 'imp-avisos__lista'), modelo.avisos.map(function (a) { return el('li', null, a); }))]));
    }
    return cab;
  }

  function nodoIndicePersonas(modelo) {
    if (modelo.personas.length === 0 && modelo.hogaresSinCaracterizar.length === 0) return null;
    const caja = el('section', 'imp-sub imp-indice');
    const inicio = con(el('div', 'imp-junto'), [el('h3', 'imp-sub__titulo', 'Quiénes están en esta ficha')]);
    caja.appendChild(inicio);
    const varias = modelo.visitas.length > 1;
    const columnas = [{ texto: 'Hogar' }, { texto: 'Familia' }, { texto: 'Persona' }, { texto: 'Documento' }, { texto: 'Edad' },
      { texto: 'Sexo' }, { texto: 'Rol en la familia' }];
    if (varias) columnas.push({ texto: 'Visita' });
    const filas = modelo.personas.map(function (p) {
      const fila = [p.hogar, p.familia, p.nombre, p.documento, p.edad, p.sexo, p.rol];
      if (varias) fila.push(p.visita || 1);
      return fila;
    });
    if (filas.length > 0) caja.appendChild(tabla('imp-tabla--personas', columnas, filas));
    if (varias) {
      caja.appendChild(el('p', 'imp-nota', 'Visitas: ' + modelo.visitas.map(function (v) {
        return v.numero + '. ' + (v.fecha || 'sin fecha') + (v.responsable ? ', ' + v.responsable : '') +
          ' (' + cantidad(v.integrantes, 'persona', 'personas') + ')';
      }).join(' · ') + '.'));
    }
    if (modelo.hogaresSinCaracterizar.length > 0) {
      caja.appendChild(el('p', 'imp-nota', 'Sin caracterizar: ' + modelo.hogaresSinCaracterizar.map(function (n) { return 'hogar ' + n; }).join(', ') +
        '. Declarado en el ítem 28; no estaba en la visita.'));
    }
    return caja;
  }

  function nodoFamilia(familia, modelo) {
    const bloque = el('section', 'imp-familia');
    const cinta = con(el('div', 'imp-cinta'), [
      el('p', 'imp-cinta__titulo', 'Hogar ' + familia.hogar + ' · Familia ' + familia.numero +
        (familia.alias ? ' · ' + familia.alias : '')),
      el('p', 'imp-cinta__datos', [familia.codigo, familia.cf, familia.tipo,
        familia.faltan > 0 ? familia.personas.length + ' de ' + familia.declarados + ' integrantes caracterizados'
          : cantidad(familia.personas.length, 'integrante', 'integrantes')].filter(function (v) { return !vacia(v); }).join(' · ')),
      familia.codigoPlano ? el('p', 'imp-cinta__datos', 'En el archivo plano: ' + familia.codigoPlano) : null,
      familia.antecedentes.length > 0
        ? el('p', 'imp-cinta__datos', 'Ya caracterizada antes: ' + familia.antecedentes.join('; ') + '.') : null
    ]);
    bloque.appendChild(nodoParte('4', PARTES[4], familia.subsecciones, cinta));
    if (familia.faltan > 0) {
      bloque.appendChild(el('p', 'imp-nota imp-nota--caja', (familia.faltan === 1
        ? 'Falta 1 integrante de esta familia por caracterizar: se declaró' : 'Faltan ' + familia.faltan + ' integrantes de esta familia por ' +
          'caracterizar: se declararon') + ' en el ítem 51 y no ' + (familia.faltan === 1 ? 'estaba' : 'estaban') + ' en la visita.'));
    }

    familia.personas.forEach(function (p) {
      const hoja = el('section', 'imp-persona');
      hoja.dataset.hoja = String(modelo.personas.indexOf(p) + 1);
      const tarjeta = con(el('div', 'imp-cinta'), [
        el('p', 'imp-cinta__titulo', p.nombre),
        el('p', 'imp-cinta__datos', ['Familia ' + familia.numero + ', integrante ' + p.numero + ' de ' +
          Math.max(familia.declarados, familia.personas.length), p.documento, p.edad, p.sexo, p.rol,
          p.visita ? 'caracterizada en la visita ' + p.visita : null].filter(function (v) { return !vacia(v); }).join(' · '))
      ]);
      hoja.appendChild(nodoParte('5', PARTES[5], p.subsecciones, tarjeta));
      bloque.appendChild(hoja);
    });
    return bloque;
  }

  function nodoAlertas(modelo) {
    const caja = el('section', 'imp-parte');
    const sub = el('section', 'imp-sub');
    const inicio = con(el('div', 'imp-junto'), [
      con(el('div', 'imp-cabecera'), titular('!', 'Alertas de la ficha')),
      el('h3', 'imp-sub__titulo', modelo.riesgo
        ? modelo.riesgo.etiqueta + ': ' + [cantidad(modelo.riesgo.inmediatas, 'inmediata', 'inmediatas'),
          cantidad(modelo.riesgo.prioritarias, 'prioritaria', 'prioritarias'),
          cantidad(modelo.riesgo.regulares, 'regular', 'regulares')].join(' · ')
        : 'Riesgo sin calcular')
    ]);
    sub.appendChild(inicio);
    if (modelo.alertas.length === 0) {
      inicio.appendChild(el('p', 'imp-nota', 'La ficha no generó alertas.'));
    } else {
      sub.appendChild(tabla('imp-tabla--alertas', [{ texto: 'Prioridad' }, { texto: 'Alerta' }, { texto: 'A quién se refiere' },
        { texto: 'Plazo' }, { texto: 'Conducta' }], modelo.alertas.map(function (a) {
        const texto = con(el('div'), [el('p', 'imp-celda__fuerte', a.titulo), a.descripcion ? el('p', 'imp-celda__apoyo', a.descripcion) : null,
          a.sivigila ? el('p', 'imp-celda__apoyo', 'Se notifica a SIVIGILA.') : null]);
        const quien = con(el('div'), [el('p', null, a.quien), a.plan ? el('p', 'imp-celda__apoyo', a.plan) : null]);
        return [el('span', 'imp-marca imp-marca--' + a.prioridad, a.prioridadTexto), texto, quien, a.plazo,
          el('span', 'imp-marca ' + (a.conConducta ? 'imp-marca--si' : 'imp-marca--no'), a.conConducta ? 'Con conducta' : 'Sin conducta')];
      })));
    }
    return con(caja, sub);
  }

  function nodoControl(c) {
    if (!c) return el('span', 'imp-celda__apoyo', 'Pendiente');
    return con(el('div'), [el('p', 'imp-celda__fuerte', [c.fecha, c.estado].filter(Boolean).join(' · ') || '—'),
      c.motivo ? el('p', 'imp-celda__apoyo', 'Motivo: ' + c.motivo) : null]);
  }

  /* `encabezado`: los títulos de la parte y del grupo, que van pegados al
     comienzo de su primer plan. Las tablas sí pueden seguir en otra hoja. */
  function nodoPlan(plan, encabezado) {
    const caja = el('div', 'imp-plan' + (plan.acciones.length + plan.seguimientos.length <= 6 ? ' imp-plan--corto' : ''));
    const inicio = con(el('div', 'imp-junto'), (encabezado || []).concat([el('h4', 'imp-plan__titulo', plan.titulo)]));
    plan.llaves.forEach(function (r) { inicio.appendChild(nodoRenglon(r)); });
    caja.appendChild(inicio);
    if (plan.acciones.length > 0) {
      caja.appendChild(tabla('imp-tabla--acciones', [
        { item: plan.numeros.accion[0], texto: 'Quién la ejecuta' },
        { item: plan.numeros.accion[1], texto: 'Acción / Intervención (CUPS / NoCUPS)' },
        { item: plan.numeros.accion[2], texto: 'Respuesta' }
      ], plan.acciones.map(function (a) {
        const accion = con(el('div'), [
          con(el('p', 'imp-celda__fuerte'), [a.codigo ? el('span', 'imp-codigo', a.codigo) : null, el('span', null, a.nombre || (a.codigo ? '' : '—'))]),
          a.procedimiento ? el('p', 'imp-celda__apoyo', a.procedimiento) : null
        ]);
        const resp = con(el('div'), [el('p', 'imp-celda__fuerte', a.respuesta || '—'),
          a.institucion ? el('p', 'imp-celda__apoyo', 'A ' + a.institucion) : null,
          a.derivada ? el('p', 'imp-celda__apoyo', a.cita ? 'Cita el ' + a.cita : 'Sin cita asignada') : null]);
        return [a.quien, accion, resp];
      })));
    }
    if (plan.seguimientos.length > 0) {
      caja.appendChild(tabla('imp-tabla--seguimientos', [
        { item: plan.numeros.seguimiento[0], texto: 'Responsable' },
        { item: plan.numeros.seguimiento[1], texto: 'Acción de cuidado concertada' },
        { item: plan.numeros.seguimiento[2], texto: '1.er seguimiento' },
        { item: plan.numeros.seguimiento[3], texto: '2.º seguimiento' }
      ], plan.seguimientos.map(function (s) {
        return [s.quien, s.accion, nodoControl(s.primero), nodoControl(s.segundo)];
      })));
    }
    return caja;
  }

  function nodoPlanes(modelo) {
    const parte = el('section', 'imp-parte imp-parte--plan');
    const grupos = [
      { titulo: '6.1 Cuidado de la vivienda', planes: [modelo.planVivienda] },
      { titulo: '6.2 Cuidado de la familia', planes: modelo.planesFamilia },
      { titulo: '6.3 Cuidado de la persona', planes: modelo.planesPersona }
    ];
    grupos.forEach(function (grupo, i) {
      const sub = el('section', 'imp-sub');
      const encabezado = [i === 0 ? con(el('div', 'imp-cabecera'), titular('6', PARTES[6])) : null,
        el('h3', 'imp-sub__titulo', grupo.titulo)];
      const llenos = grupo.planes.filter(function (p) { return p.conDatos; });
      const vacios = grupo.planes.filter(function (p) { return !p.conDatos; });
      if (llenos.length === 0) {
        con(sub, con(el('div', 'imp-junto'), encabezado.concat([el('p', 'imp-nota', 'Sin acciones ni seguimientos registrados.')])));
      } else {
        llenos.forEach(function (p, k) { sub.appendChild(nodoPlan(p, k === 0 ? encabezado : null)); });
        if (vacios.length > 0) {
          sub.appendChild(el('p', 'imp-nota', 'Sin plan registrado: ' + vacios.map(function (p) { return p.titulo; }).join('; ') + '.'));
        }
      }
      parte.appendChild(sub);
    });
    return parte;
  }

  /* La hoja completa, como un solo nodo. */
  function pintar(modelo) {
    const hoja = el('article', 'imp-hoja');
    con(hoja, [nodoEncabezado(modelo), nodoIndicePersonas(modelo)]);
    modelo.partes.forEach(function (p) { hoja.appendChild(nodoParte(p.numero, p.titulo, p.subsecciones)); });
    if (!modelo.sinConsentimiento) {
      modelo.familias.forEach(function (f) { hoja.appendChild(nodoFamilia(f, modelo)); });
      if (modelo.familias.length === 0) {
        hoja.appendChild(el('p', 'imp-nota imp-nota--caja', 'La ficha no tiene familias ni integrantes caracterizados.'));
      }
      const final = el('section', 'imp-final');
      con(final, [nodoAlertas(modelo), nodoPlanes(modelo)]);
      hoja.appendChild(final);
    }
    const historia = [
      modelo.guardadaEl ? 'Guardada en el dispositivo el ' + modelo.guardadaEl + '.' : null,
      modelo.subidaEl ? 'Subida a la base el ' + modelo.subidaEl + '.' : null,
      modelo.modificadaEl.length > 0 ? 'Modificada el ' + modelo.modificadaEl.join('; ') + '.' : null
    ].filter(Boolean).join(' ');
    con(hoja, con(el('footer', 'imp-pie'), [
      historia ? el('p', null, historia) : null,
      el('p', null, 'Contiene datos personales y datos sensibles de salud (Ley 1581 de 2012). Úselo sólo para la atención y ' +
        'la gestión institucional, guárdelo bajo llave y destrúyalo cuando ya no lo necesite. Impresa' +
        (modelo.impresaPor ? ' por ' + modelo.impresaPor : '') + ' el ' + modelo.impresaEl + '.')
    ]));
    return hoja;
  }

  /* -----------------------------------------------------------------------
     La página: tamaño carta, márgenes, encabezado y numeración
     -----------------------------------------------------------------------
     Va en una hoja de estilos que existe sólo mientras la vista está abierta:
     @page no se puede limitar a un elemento y en el resto de la aplicación no
     debe regir. Los navegadores sin cajas de margen (Safari) la ignoran: ahí
     la hoja sale sin número de página, pero cada bloque se identifica solo.
     ----------------------------------------------------------------------- */

  /* Texto para `content`: todo lo que no es letra simple, cifra o espacio va
     escapado, así que nada de la ficha puede cerrar la cadena. */
  function cadenaCss(texto) {
    return '"' + Array.from(String(texto || '')).map(function (c) {
      return /[A-Za-z0-9 ]/.test(c) ? c : '\\' + c.codePointAt(0).toString(16) + ' ';
    }).join('') + '"';
  }

  function estiloDePagina(modelo) {
    const letra = "font: 500 7.5pt 'Plus Jakarta Sans', 'Segoe UI', sans-serif; color: #414d60;";
    /* Pegados al contenido: lejos del borde que las impresoras no alcanzan. */
    const arriba = ' vertical-align: bottom; padding-bottom: 2.5mm;';
    const abajo = ' vertical-align: top; padding-top: 2mm;';
    const cabeza = 'Ficha SI-APS · Red de Salud de Ladera E.S.E.' + (modelo.equipo ? ' · ' + modelo.equipo : '') +
      (modelo.fechaVisita ? ' · ' + modelo.fechaVisita : '');
    const pie = 'Datos sensibles de salud (Ley 1581 de 2012). Impresa' + (modelo.impresaPor ? ' por ' + modelo.impresaPor : '') +
      ' el ' + modelo.impresaEl;
    const reglas = [
      '@page { size: letter portrait; margin: 16mm 12mm 14mm; ' +
        '@top-left { content: ' + cadenaCss(cabeza) + '; ' + letra + arriba + ' } ' +
        "@top-right { content: " + cadenaCss(modelo.codigo) + "; font: 600 7.5pt 'JetBrains Mono', monospace; color: #0b1220;" + arriba + ' } ' +
        '@bottom-left { content: ' + cadenaCss(pie) + '; ' + letra + abajo + ' } ' +
        '@bottom-right { content: "P\\e1 gina " counter(page) " de " counter(pages); ' + letra + abajo + ' } }',
      /* La primera hoja ya trae el encabezado con el logo y el código. */
      '@page :first { @top-left { content: none } @top-right { content: none } }'
    ];
    modelo.personas.forEach(function (p, i) {
      reglas.push('@page persona' + (i + 1) + ' { @top-left { content: ' +
        cadenaCss('Familia ' + p.familia + ' · Integrante ' + p.numero + ': ' + p.nombre) + '; ' + letra + arriba + ' } }');
      reglas.push('@media print { .imp-persona[data-hoja="' + (i + 1) + '"] { page: persona' + (i + 1) + ' } }');
    });
    return reglas.join('\n');
  }

  return {
    armar: armar, pintar: pintar, estiloDePagina: estiloDePagina, paraUnaPersona: paraUnaPersona,
    cadenaCss: cadenaCss, fecha: fecha, fechaHora: fechaHora, rangos: rangos
  };
})();

/* =========================================================================
   3. LA VISTA (sólo en el navegador)
   ========================================================================= */

/* Catálogos por nombre: en el navegador una `const` de otro <script> no es
   propiedad de window, y resolverla con eval lo impide la CSP. Los que el
   formulario llena por código no están en CATALOGOS_DECLARATIVOS. */
function catalogoDeLaFicha(nombre) {
  const propios = {
    CAT_UZPE_VIGENTES: CAT_UZPE, CAT_AREA_UBICACION: CAT_AREA_UBICACION, CAT_TIPO_ID_RESPONSABLE: CAT_TIPO_ID_RESPONSABLE,
    CAT_PERFIL_PROFESIONAL: CAT_PERFIL_PROFESIONAL, CAT_ENTORNO: CAT_ENTORNO, CAT_ESTRATO: CAT_ESTRATO,
    CAT_TIPO_VIVIENDA: CAT_TIPO_VIVIENDA, CAT_MATERIAL_TECHO: CAT_MATERIAL_TECHO, CAT_RIESGOS_ACCIDENTE: CAT_RIESGOS_ACCIDENTE,
    CAT_FACTORES_CONTAMINACION: CAT_FACTORES_CONTAMINACION, CAT_CLASIFICACION_TENSION: CAT_CLASIFICACION_TENSION
  };
  return propios[nombre] || CATALOGOS_DECLARATIVOS[nombre] || null;
}

function opcionesDeImpresion(impresion, copia) {
  const usuario = typeof SESION !== 'undefined' && SESION.usuario ? SESION.usuario() : null;
  return {
    motor: {
      evaluarTodo: evaluarTodo, evaluarAlertas: evaluarAlertas, verificarTrazabilidadAlertas: verificarTrazabilidadAlertas,
      clasificarRiesgoFamiliar: clasificarRiesgoFamiliar, resumirPlanCuidado: resumirPlanCuidado,
      contextoIntegrante: contextoIntegrante, calcularEdad: calcularEdad, describirEdad: describirEdad,
      sinCodigoDeRegla: sinCodigoDeRegla
    },
    traductor: crearTraductorDeRespuestas({
      CAT_DEPARTAMENTO: CAT_DEPARTAMENTO, CAT_MUNICIPIO: CAT_MUNICIPIO, CAT_OCUPACION_CIUO: CAT_OCUPACION_CIUO,
      etiquetaTerritorio: etiquetaTerritorio, buscarMicroterritorio: buscarMicroterritorio,
      etiquetaMicroterritorio: etiquetaMicroterritorio, comunaDeTerritorio: comunaDeTerritorio,
      calcularEdad: calcularEdad, describirEdad: describirEdad
    }, catalogoDeLaFicha),
    campos: CAMPOS_FICHA,
    impresion: impresion || null,
    copia: copia || null,
    impresaPor: usuario ? usuario.nombre : null,
    nombreDeAccion: nombreDeAccion
  };
}

/* Quién imprime: quien hoy recibe la ficha entera —la corrige o evoluciona su
   plan (RN-228)—. Una ficha que no ha subido es de quien la capturó. Aquí sólo
   decide si el botón se ofrece; quien decide es /api/ficha_completa. */
function puedeImprimirFicha(encuesta) {
  if (encuesta.soloEnServidor !== true && encuesta.sincronizada !== true) return true;
  return puedeEvolucionarEnLaBase(encuesta) || puedeCorregirEnLaBase(encuesta);
}

const MOTIVO_SIN_IMPRIMIR = 'Diligenciada por otra persona: su rol ve el resumen de esta ficha, pero no la ficha completa.';
const LIMITE_IMPRESION_MS = 30000;

let turnoDeImpresion = 0;
let botonQueAbrioLaImpresion = null;
let tituloAntesDeImprimir = null;
let vigiaDelBloqueo = null;

/* La ficha y de dónde salió. Con conexión manda la base, también cuando el
   equipo tiene copia: es la que trae los códigos asignados y las visitas, y
   la que deja registro. Una respuesta que no es un «sí» no se reemplaza con
   la copia local: sería imprimir lo que el servidor negó. */
async function traerFichaParaImprimir(encuesta) {
  const enLaBase = encuesta.soloEnServidor === true || encuesta.sincronizada === true;
  if (!enLaBase) return { encuesta: encuesta, impresion: null, copia: 'sin_subir' };

  const control = typeof AbortController === 'function' ? new AbortController() : null;
  const temporizador = setTimeout(function () { if (control) control.abort(); }, LIMITE_IMPRESION_MS);
  let respuesta;
  let cuerpo;
  try {
    respuesta = await fetch('/api/ficha_completa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accion: 'imprimir', codigo: encuesta.codigoFicha }),
      signal: control ? control.signal : undefined
    });
    cuerpo = await respuesta.json().catch(function (error) {
      if (error && error.name === 'AbortError') throw error;
      return {};
    });
  } catch (error) {
    if (encuesta.soloEnServidor === true) {
      throw new Error('Sin conexión: esta ficha está en la base y para imprimirla hace falta red.');
    }
    return { encuesta: encuesta, impresion: null, copia: 'sin_conexion' };
  } finally {
    clearTimeout(temporizador);
  }

  if (!respuesta.ok || !cuerpo || !cuerpo.encuesta) {
    throw new Error((cuerpo && cuerpo.error) || 'No fue posible preparar la ficha para imprimir.');
  }
  return { encuesta: cuerpo.encuesta, impresion: cuerpo.impresion || {}, copia: null };
}

/* La vista se crea la primera vez que se usa. */
function vistaDeImpresion() {
  let vista = document.getElementById('vistaImpresion');
  if (vista) return vista;

  vista = document.createElement('div');
  vista.id = 'vistaImpresion';
  vista.className = 'impresion';
  vista.hidden = true;
  vista.setAttribute('role', 'dialog');
  vista.setAttribute('aria-modal', 'true');
  vista.setAttribute('aria-labelledby', 'impresionTitulo');

  const barra = document.createElement('div');
  barra.className = 'impresion__barra';
  const boton = function (clase, icono, texto, id) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn ' + clase;
    b.id = id;
    const i = document.createElement('i');
    i.className = 'ph ' + icono;
    i.setAttribute('aria-hidden', 'true');
    b.appendChild(i);
    b.appendChild(document.createTextNode(texto));
    return b;
  };
  const volver = boton('btn--ghost', 'ph-arrow-left', 'Volver', 'cerrarImpresion');
  const imprimirBoton = boton('btn--primary', 'ph-printer', 'Imprimir o guardar PDF', 'lanzarImpresion');
  imprimirBoton.disabled = true;

  const textos = document.createElement('div');
  textos.className = 'impresion__textos';
  const titulo = document.createElement('h2');
  titulo.id = 'impresionTitulo';
  titulo.textContent = 'Ficha completa';
  const ayuda = document.createElement('p');
  ayuda.className = 'impresion__ayuda';
  /* En iPhone y iPad no hay una impresora «Guardar como PDF». */
  const esApple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  ayuda.textContent = (esApple
    ? 'Para el PDF, en la vista previa de impresión toque Compartir y «Guardar en Archivos». '
    : 'Para el PDF, elija «Guardar como PDF» como impresora. ') +
    'Trae datos sensibles de cada persona: no la deje a la vista ni la envíe por mensajería.';
  textos.appendChild(titulo);
  textos.appendChild(ayuda);

  barra.appendChild(volver);
  barra.appendChild(textos);
  barra.appendChild(imprimirBoton);

  const cuerpo = document.createElement('div');
  cuerpo.className = 'impresion__cuerpo';
  cuerpo.id = 'impresionCuerpo';
  cuerpo.tabIndex = -1;

  vista.appendChild(barra);
  vista.appendChild(cuerpo);
  document.body.appendChild(vista);

  volver.addEventListener('click', cerrarImpresion);
  imprimirBoton.addEventListener('click', function () { window.print(); });
  vista.addEventListener('keydown', function (evento) {
    if (evento.key === 'Escape') { cerrarImpresion(); return; }
    /* El foco no se sale de la vista mientras está abierta. */
    if (evento.key !== 'Tab') return;
    const controles = [volver, imprimirBoton].filter(function (b) { return !b.disabled; });
    const primero = controles[0];
    const ultimo = controles[controles.length - 1];
    if (evento.shiftKey && (document.activeElement === primero || document.activeElement === cuerpo)) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  });
  return vista;
}

function cerrarImpresion() {
  turnoDeImpresion++;
  const vista = document.getElementById('vistaImpresion');
  if (!vista || vista.hidden) return;
  vista.hidden = true;
  document.getElementById('impresionCuerpo').textContent = '';
  const estilo = document.getElementById('estiloPaginaImpresion');
  if (estilo) estilo.remove();
  document.documentElement.classList.remove('imprimiendo-ficha');
  if (tituloAntesDeImprimir !== null) document.title = tituloAntesDeImprimir;
  tituloAntesDeImprimir = null;
  if (vigiaDelBloqueo) { vigiaDelBloqueo.disconnect(); vigiaDelBloqueo = null; }
  if (botonQueAbrioLaImpresion && document.contains(botonQueAbrioLaImpresion)) botonQueAbrioLaImpresion.focus();
  botonQueAbrioLaImpresion = null;
}

function abrirVistaDeImpresion(codigo) {
  const vista = vistaDeImpresion();
  const cuerpo = document.getElementById('impresionCuerpo');
  cuerpo.textContent = '';
  const espera = document.createElement('div');
  espera.className = 'detalle-cargando impresion__espera';
  espera.setAttribute('role', 'status');
  const anillo = document.createElement('span');
  anillo.className = 'detalle-cargando__anillo';
  anillo.setAttribute('aria-hidden', 'true');
  espera.appendChild(anillo);
  espera.appendChild(document.createTextNode('Preparando la ficha ' + (codigo || '') + '…'));
  cuerpo.appendChild(espera);

  document.getElementById('lanzarImpresion').disabled = true;
  document.documentElement.classList.add('imprimiendo-ficha');
  vista.hidden = false;
  cuerpo.scrollTop = 0;
  document.getElementById('cerrarImpresion').focus();

  /* Pantalla bloqueada (RN-223.6): lo pintado se borra, no se queda debajo. */
  if (typeof MutationObserver === 'function' && !vigiaDelBloqueo) {
    vigiaDelBloqueo = new MutationObserver(function () {
      if (document.documentElement.classList.contains('pantalla-bloqueada')) cerrarImpresion();
    });
    vigiaDelBloqueo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }
}

async function imprimirFicha(id, boton) {
  const encuesta = obtenerEncuestasParaMostrar().find(function (e) { return e.id === id; });
  if (!encuesta) {
    mostrarNotificacion('No se encontró la ficha seleccionada.', 'error');
    return;
  }
  if (!puedeImprimirFicha(encuesta)) {
    mostrarNotificacion(MOTIVO_SIN_IMPRIMIR, 'warning');
    return;
  }

  abrirVistaDeImpresion(encuesta.codigoFicha);
  botonQueAbrioLaImpresion = boton || null;
  const turno = ++turnoDeImpresion;

  let traida;
  let modelo;
  let hoja;
  try {
    traida = await traerFichaParaImprimir(encuesta);
    if (turno !== turnoDeImpresion) return;
    modelo = FICHA_IMPRESA.armar(traida.encuesta, opcionesDeImpresion(traida.impresion, traida.copia));
    hoja = FICHA_IMPRESA.pintar(modelo);
  } catch (error) {
    if (turno !== turnoDeImpresion) return;
    console.error('No fue posible preparar la ficha para imprimir:', error);
    cerrarImpresion();
    mostrarNotificacion(error.message || 'No fue posible preparar la ficha para imprimir.', 'error');
    return;
  }

  const cuerpo = document.getElementById('impresionCuerpo');
  cuerpo.textContent = '';
  cuerpo.appendChild(hoja);
  cuerpo.scrollTop = 0;

  const estilo = document.createElement('style');
  estilo.id = 'estiloPaginaImpresion';
  estilo.textContent = FICHA_IMPRESA.estiloDePagina(modelo);
  document.head.appendChild(estilo);

  /* El navegador propone el título como nombre del PDF: el código, sin datos
     de personas. */
  tituloAntesDeImprimir = tituloAntesDeImprimir === null ? document.title : tituloAntesDeImprimir;
  document.title = ('Ficha SI-APS ' + (modelo.codigo || '')).trim();

  /* El logo y las letras listos antes de ofrecer la impresión: window.print no
     espera a que terminen de bajar. */
  const logo = hoja.querySelector('img');
  const listos = [];
  if (document.fonts && document.fonts.ready) listos.push(document.fonts.ready);
  if (logo && typeof logo.decode === 'function') listos.push(logo.decode().catch(function () {}));
  await Promise.race([Promise.all(listos), new Promise(function (listo) { setTimeout(listo, 3000); })]);
  if (turno !== turnoDeImpresion) return;
  const lanzar = document.getElementById('lanzarImpresion');
  lanzar.disabled = typeof window.print !== 'function';
  if (!lanzar.disabled) lanzar.focus();
}

/* El botón del detalle: la ficha que está abierta en él. */
function actualizarImprimirDelDetalle(encuesta) {
  const boton = document.getElementById('imprimirDetalle');
  if (!boton) return;
  const puede = puedeImprimirFicha(encuesta);
  boton.disabled = !puede;
  boton.title = puede ? 'Ver la ficha completa para imprimirla o guardarla en PDF' : MOTIVO_SIN_IMPRIMIR;
  boton.dataset.ficha = encuesta.id;
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () {
    const boton = document.getElementById('imprimirDetalle');
    if (boton) {
      boton.addEventListener('click', function () { imprimirFicha(boton.dataset.ficha, boton); });
    }
  });
}

if (typeof module !== 'undefined' && module.exports) module.exports = FICHA_IMPRESA;
