/* =========================================================================
   Encuesta_APS — Validación del lado del servidor
   -------------------------------------------------------------------------
   El endpoint es la frontera de confianza: el navegador puede quedarse con
   una versión vieja de las reglas, y nada impide enviar un POST a mano. Lo
   que llega debe validarse aquí otra vez.

   POR QUÉ SE REUTILIZA reglas.js Y NO SE REESCRIBE

   `reglas.js` implementa las 162 reglas del instrumento y tiene 50 pruebas
   detrás. Reimplementarlas aquí crearía dos motores que se desincronizan:
   la regla se corrige en uno y el otro sigue aceptando el dato malo. El
   archivo está escrito para cargarse con <script>, sin exportaciones, pero
   se deja cargar en un contexto `vm` igual que hacen las pruebas.

   Quedan dos capas, y la división es deliberada:

     1. Reglas de negocio  -> reglas.js, el mismo motor que corre el navegador.
     2. Integridad de la base -> aquí. Son cosas que el motor no puede saber
        porque dependen del estado de la base: si el código de EAPB existe,
        si el microterritorio pertenece al territorio, si la UZPE está
        vigente. Sin esta capa esos errores llegan como excepciones de
        PostgreSQL con nombres de restricción internos.
   ========================================================================= */

'use strict';

const fs = require('fs');
const vm = require('vm');
const path = require('path');

/* Buscar los archivos del motor. En Vercel `process.cwd()` es `/var/task/`
   (la raíz del proyecto). En desarrollo local, `__dirname` + `..` apunta a
   la misma raíz. Se intenta primero `process.cwd()` porque es lo que Vercel
   recomienda para archivos estáticos en funciones serverless.

   `require.resolve` no bastaba: el Node File Trace de Vercel no siempre sigue
   esa llamada cuando está en un módulo auxiliar (prefijo _), y el archivo
   terminaba fuera del bundle. */
function resolverArchivo(nombre) {
  const porCwd = path.join(process.cwd(), nombre);
  if (fs.existsSync(porCwd)) return porCwd;

  const porDirname = path.join(__dirname, '..', nombre);
  if (fs.existsSync(porDirname)) return porDirname;

  throw new Error(
    nombre + ' no se encontró ni en ' + porCwd + ' ni en ' + porDirname +
    '. Verifique que vercel.json incluya el archivo en includeFiles.'
  );
}


/* ---------------------------------------------------------
   1. MOTOR DE REGLAS COMPARTIDO
   --------------------------------------------------------- */

let motor = null;

/* Se carga una vez por proceso. `catalogos.js` debe ir primero: `reglas.js`
   referencia sus constantes en el ámbito global. */
function obtenerMotor() {
  if (motor) return motor;

  const contexto = vm.createContext({ console: console });

  /* `direccion.js` entra porque el servidor recompone la dirección en vez de
     creer la que llega. Es texto puro, sin DOM, y sólo depende de catalogos.js. */
  ['catalogos_sispro.js', 'catalogos.js', 'anexo.js', 'direccion.js', 'reglas.js'].forEach(function (archivo) {
    const fuente = fs.readFileSync(resolverArchivo(archivo), 'utf8');
    vm.runInContext(fuente, contexto, { filename: archivo });
  });

  if (typeof contexto.validarReglas !== 'function') {
    throw new Error('reglas.js no expuso validarReglas: revise que el archivo cargue completo.');
  }

  /* Las funciones de un script quedan como propiedades del contexto, pero
     sus `const` de nivel superior no: viven en el ámbito léxico global. Las
     que usan el guardado, la lectura y el reporte se exponen aquí. */
  ['PREGUNTAS_ANEXO', 'CATALOGOS_ANEXO', 'CAT_OCUPACION_CIUO', 'CAT_PAIS', 'CAT_EAPB', 'PRESTADOR_FIJO',
    'CAT_SITUACION_INMINENTE', 'CAT_AREA_UBICACION', 'CAT_ESTRATO', 'CAT_TIPO_VIVIENDA', 'CAT_MATERIAL_TECHO',
    'CAT_RIESGOS_ACCIDENTE', 'CAT_FACTORES_CONTAMINACION', 'CAT_ANIMALES', 'CAT_FUENTE_AGUA',
    'CAT_DISPOSICION_EXCRETAS', 'CAT_AGUAS_RESIDUALES', 'CAT_RESIDUOS_SOLIDOS', 'CAT_TIPO_FAMILIA',
    'CAT_SITUACIONES_RIESGO_FAMILIAR', 'CAT_PRACTICAS_VINCULO', 'CAT_REDES_APOYO', 'CAT_PRACTICAS_CUIDADO_HOGAR',
    'CAT_TIPO_ID_INTEGRANTE', 'CAT_SEXO', 'CAT_GENERO', 'CAT_AUTOIDENTIFICACION_GENERO', 'CAT_ORIENTACION_SEXUAL',
    'CAT_ROL_FAMILIAR', 'CAT_NIVEL_EDUCATIVO', 'CAT_REGIMEN_AFILIACION', 'CAT_SUJETO_ESPECIAL_PROTECCION',
    'CAT_MODALIDAD_VIOLENCIA', 'CAT_PERTENENCIA_ETNICA', 'CAT_SABERES_ANCESTRALES', 'CAT_CONOCIMIENTO_DERECHO',
    'CAT_PRACTICAS_CUIDADO', 'CAT_ATENCIONES_RPMS', 'CAT_DISCAPACIDAD', 'CAT_SI_NO', 'CAT_SI_NO_NA',
    'CAT_ATENCIONES_MATERNO', 'CAT_BARRERAS_ACCESO', 'CAT_SIGNOS_DESNUTRICION', 'CAT_CLASIFICACION_ANTROPOMETRICA',
    'CAT_CLASIFICACION_TENSION', 'CAT_SINTOMATOLOGIA_DEPRESIVA', 'CAT_IDEACION_SUICIDA',
    'CAT_RIESGOS_SALUD_MENTAL_JOVEN', 'CAT_CONDICIONES_TRANSMISIBLES', 'CAT_ENFERMEDADES_NO_TRANSMISIBLES',
    'CAT_ZONA_ENDEMICA', 'CAT_MOTIVO_NO_TRATAMIENTO', 'CAT_PERFIL_PROFESIONAL', 'CAT_TIPO_ID_RESPONSABLE',
    'CAT_MEDIDAS_VECTORES', 'CAT_DEPARTAMENTO', 'CAT_MUNICIPIO', 'OCUPACION_SIN_OCUPACION', 'CAT_PRESTADOR'
  ].forEach(function (nombre) {
    contexto[nombre] = vm.runInContext(nombre, contexto);
  });

  motor = contexto;
  return motor;
}

/* ---------------------------------------------------------
   2. CATÁLOGOS DE LA BASE
   --------------------------------------------------------- */

let catalogos = null;

/* Se leen una vez y se guardan en memoria: son catálogos, no transaccionales.
   Si se administra un catálogo en caliente hay que reiniciar el proceso. */
async function obtenerCatalogos(cliente) {
  if (catalogos) return catalogos;

  /* Una sola consulta con las seis listas. Antes eran seis en Promise.all,
     pero sobre una misma conexión pg las ejecuta una tras otra: seis idas y
     vueltas a la base en cada arranque en frío del servidor. */
  const listas = (await cliente.query(`
    SELECT
      (SELECT coalesce(json_agg(json_build_object('dominio_codigo', dominio_codigo, 'codigo', codigo)), '[]')
         FROM cat.opcion) AS opciones,
      (SELECT coalesce(json_agg(json_build_object('codigo', codigo)), '[]')
         FROM cat.uzpe WHERE vigente) AS uzpe,
      (SELECT coalesce(json_agg(json_build_object('codigo', codigo, 'regimen', regimen)), '[]')
         FROM cat.eapb WHERE vigente) AS eapb,
      (SELECT coalesce(json_agg(json_build_object('codigo', codigo)), '[]')
         FROM cat.territorio) AS territorios,
      (SELECT coalesce(json_agg(json_build_object('territorio_codigo', territorio_codigo, 'codigo', codigo)), '[]')
         FROM cat.microterritorio) AS micros,
      (SELECT coalesce(json_agg(json_build_object('codigo', codigo)), '[]')
         FROM cat.prestador WHERE vigente) AS prestadores
  `)).rows[0];
  const filas = function (lista) { return { rows: lista }; };
  const opciones = filas(listas.opciones);
  const uzpe = filas(listas.uzpe);
  const eapb = filas(listas.eapb);
  const territorios = filas(listas.territorios);
  const micros = filas(listas.micros);
  const prestadores = filas(listas.prestadores);

  const porDominio = new Map();
  opciones.rows.forEach(function (fila) {
    if (!porDominio.has(fila.dominio_codigo)) porDominio.set(fila.dominio_codigo, new Set());
    porDominio.get(fila.dominio_codigo).add(fila.codigo);
  });

  const regimenEapb = new Map();
  eapb.rows.forEach(function (fila) { regimenEapb.set(fila.codigo, fila.regimen); });

  catalogos = {
    opcion: porDominio,
    uzpe: new Set(uzpe.rows.map(function (f) { return f.codigo; })),
    eapb: new Set(eapb.rows.map(function (f) { return f.codigo; })),
    regimenEapb: regimenEapb,
    territorio: new Set(territorios.rows.map(function (f) { return f.codigo; })),
    /* Clave compuesta: el microterritorio sólo es válido dentro de su territorio. */
    microterritorio: new Set(micros.rows.map(function (f) {
      return f.territorio_codigo + '/' + f.codigo;
    })),
    prestador: new Set(prestadores.rows.map(function (f) { return f.codigo; }))
  };

  return catalogos;
}

/* Para las pruebas y para cuando se administre un catálogo sin reiniciar. */
function olvidarCatalogos() {
  catalogos = null;
}

/* ---------------------------------------------------------
   3. VALIDACIÓN DE INTEGRIDAD CONTRA LA BASE
   --------------------------------------------------------- */

function fallo(ruta, mensaje, recibido) {
  return {
    codigo: 'BD',
    ruta: ruta,
    campo: ruta.split('.').pop(),
    mensaje: mensaje,
    severidad: 'bloqueo',
    recibido: recibido === undefined ? null : recibido
  };
}

/* Lo mismo, pero no impide guardar: lo usa el plan de cuidado (RN-222). */
function aviso(ruta, mensaje, recibido) {
  return Object.assign(fallo(ruta, mensaje, recibido), { severidad: 'advertencia' });
}

function vacio(valor) {
  return valor === null || valor === undefined || String(valor).trim() === '';
}

function texto(valor) {
  return vacio(valor) ? null : String(valor).trim();
}

/* Comprueba una opción contra el dominio del catálogo. Devuelve null si el
   valor está vacío: la obligatoriedad la decide reglas.js, no esta capa. */
function revisarOpcion(cat, dominio, valor, ruta) {
  if (vacio(valor)) return null;

  const permitidas = cat.opcion.get(dominio);
  if (!permitidas) return fallo(ruta, 'El dominio de catálogo ' + dominio + ' no existe en la base.', valor);
  if (permitidas.has(valor)) return null;

  return fallo(
    ruta,
    'El valor no pertenece al catálogo ' + dominio + '. Opciones válidas: ' +
      Array.from(permitidas).slice(0, 8).join(', ') + (permitidas.size > 8 ? '…' : ''),
    valor
  );
}

/* Campos de la ficha, la vivienda y el hogar que el esquema restringe a un
   dominio de catálogo. Refleja los CHECK cat.es_opcion(...) de 01_esquema.sql. */
const OPCIONES_FICHA = [
  ['entornoAbordaje', 'ENTORNO'],
  ['areaUbicacion', 'AREA_UBICACION'],
  ['responsableTipoId', 'TIPO_ID_RESPONSABLE'],
  ['perfilProfesional', 'PERFIL_PROFESIONAL'],
  ['estrato', 'ESTRATO'],
  ['tipoVivienda', 'TIPO_VIVIENDA'],
  ['materialTecho', 'MATERIAL_TECHO'],
  ['vectores', 'SI_NO_NA'],
  ['carnetAntirrabico', 'SI_NO_NA']
];

/* La situación inminente (ítem 2) y los ítems 46 a 49 son selección múltiple
   desde el anexo técnico (variables 23, 53, 58, 59 y 62). */
const OPCIONES_LISTA_VIVIENDA = [
  ['situacionInminente', 'SITUACION_INMINENTE'],
  ['riesgosAccidente', 'RIESGOS_ACCIDENTE'],
  ['factoresContaminacion', 'FACTORES_CONTAMINACION'],
  ['animales', 'ANIMALES'],
  ['fuenteAgua', 'FUENTE_AGUA'],
  ['disposicionExcretas', 'DISPOSICION_EXCRETAS'],
  ['aguasResiduales', 'AGUAS_RESIDUALES'],
  ['residuosSolidos', 'RESIDUOS_SOLIDOS']
];

/* El ZARIT no está: su clasificación se deriva del puntaje (prepararFicha). */
const OPCIONES_FAMILIA = [
  ['tipoFamilia', 'TIPO_FAMILIA'],
  ['redesApoyo', 'REDES_APOYO']
];

const OPCIONES_LISTA_FAMILIA = [
  ['situacionesRiesgo', 'SITUACIONES_RIESGO_FAMILIAR'],
  ['practicasVinculo', 'PRACTICAS_VINCULO'],
  ['practicasCuidadoHogar', 'PRACTICAS_CUIDADO_HOGAR']
];

/* Los nombres son los que emite el formulario (atributos name= de index.html)
   y los que consume reglas.js. Si aquí se escribe otro nombre, el campo se ve
   como vacío y la comprobación pasa sin validar nada: un falso negativo
   silencioso. La prueba `pruebas/validacion.test.js` los contrasta contra
   index.html para que no se desincronicen. */
const OPCIONES_INTEGRANTE = [
  ['tipoId', 'TIPO_ID_INTEGRANTE'],
  ['sexo', 'SEXO'],
  ['genero', 'GENERO'],
  ['autoidentificacionGenero', 'AUTOIDENTIFICACION_GENERO'],
  ['orientacionSexual', 'ORIENTACION_SEXUAL'],
  ['rolFamiliar', 'ROL_FAMILIAR'],
  ['nivelEducativo', 'NIVEL_EDUCATIVO'],
  ['regimenAfiliacion', 'REGIMEN_AFILIACION'],
  ['pertenenciaEtnica', 'PERTENENCIA_ETNICA'],
  ['clasificacionAntropometrica', 'CLASIFICACION_ANTROPOMETRICA'],
  ['clasificacionTension', 'CLASIFICACION_TENSION'],
  ['lactanciaExclusiva', 'SI_NO_NA'],
  ['consumoSpa', 'SI_NO_NA'],
  ['adherenciaTratamiento', 'SI_NO_NA'],
  ['certificacionRlcpd', 'SI_NO_NA']
];

const OPCIONES_LISTA_INTEGRANTE = [
  ['sujetoEspecialProteccion', 'SUJETO_ESPECIAL_PROTECCION'],
  ['modalidadViolencia', 'MODALIDAD_VIOLENCIA'],
  ['saberesAncestrales', 'SABERES_ANCESTRALES'],
  ['discapacidad', 'DISCAPACIDAD'],
  ['practicasCuidado', 'PRACTICAS_CUIDADO'],
  ['atencionesPendientesRpms', 'ATENCIONES_RPMS'],
  ['atencionesPendientesMaterno', 'ATENCIONES_MATERNO'],
  ['barrerasAcceso', 'BARRERAS_ACCESO'],
  ['conocimientoDerecho', 'CONOCIMIENTO_DERECHO'],
  ['signosDesnutricion', 'SIGNOS_DESNUTRICION'],
  ['enfermedadesNoTransmisibles', 'ENFERMEDADES_NO_TRANSMISIBLES'],
  ['condicionesTransmisibles', 'CONDICIONES_TRANSMISIBLES'],
  ['zonaEndemica', 'ZONA_ENDEMICA'],
  ['riesgosSaludMentalJoven', 'RIESGOS_SALUD_MENTAL_JOVEN'],
  ['sintomatologiaDepresiva', 'SINTOMATOLOGIA_DEPRESIVA'],
  ['motivoNoTratamiento', 'MOTIVO_NO_TRATAMIENTO']
];

/* Una ficha anterior al anexo trae un texto donde ahora va una lista (y la
   zona endémica, al revés): se revisa igual, como lista de uno. */
function comoLista(valores) {
  if (Array.isArray(valores)) return valores;
  return vacio(valores) ? [] : [valores];
}

function revisarListaOpciones(cat, dominio, valores, ruta, errores) {
  comoLista(valores).forEach(function (valor, i) {
    const error = revisarOpcion(cat, dominio, valor, ruta + '[' + i + ']');
    if (error) errores.push(error);
  });
}

/* Las preguntas del anexo con catálogo, contra su dominio en la base. Los
   CHECK de las columnas nuevas harían lo mismo, pero con un error de
   PostgreSQL en vez de un aviso que nombre el campo. */
function revisarAnexo(cat, niveles, objeto, prefijoRuta, errores) {
  if (!objeto || typeof objeto !== 'object') return;
  const m = obtenerMotor();
  m.PREGUNTAS_ANEXO.forEach(function (pregunta) {
    if (niveles.indexOf(pregunta.nivel) === -1 || !pregunta.catalogo) return;
    const dominio = m.dominioDePregunta(pregunta);
    const ruta = prefijoRuta + pregunta.clave;
    if (pregunta.tipo === 'multiple') {
      revisarListaOpciones(cat, dominio, objeto[pregunta.clave], ruta, errores);
    } else {
      const error = revisarOpcion(cat, dominio, objeto[pregunta.clave], ruta);
      if (error) errores.push(error);
    }
  });
}

/* Valida lo que depende del estado de la base. Devuelve una lista de fallos
   con la misma forma que los incumplimientos de reglas.js, para que el
   cliente pueda tratarlos igual. */
async function validarIntegridad(cliente, encuesta) {
  const cat = await obtenerCatalogos(cliente);
  const errores = [];

  OPCIONES_FICHA.forEach(function (par) {
    const error = revisarOpcion(cat, par[1], encuesta[par[0]], par[0]);
    if (error) errores.push(error);
  });

  OPCIONES_LISTA_VIVIENDA.forEach(function (par) {
    revisarListaOpciones(cat, par[1], encuesta[par[0]], par[0], errores);
  });

  /* Variables del anexo técnico: cada una sabe su dominio (anexo.js). */
  revisarAnexo(cat, ['ficha', 'vivienda'], encuesta, '', errores);

  /* --- Saneamiento básico, ítems 39 a 49 ---
     `aps.vivienda` declara estas columnas NOT NULL. El motor ya exige el
     bloque en toda ficha (RN-039 a RN-049), pero admite el carné antirrábico
     vacío cuando no hay perros ni gatos (RN-045), y la base no: se comprueba
     aquí para que llegue un mensaje claro y no un error de columna nula. */
  [
    ['actividadEconomica', 'la actividad económica en la vivienda (ítem 39)'],
    ['carnetAntirrabico', 'el carné de vacunación antirrábica (ítem 43)'],
    ['fuenteAgua', 'la fuente de agua (ítem 46)'],
    ['disposicionExcretas', 'la disposición de excretas (ítem 47)'],
    ['aguasResiduales', 'el manejo de aguas residuales (ítem 48)'],
    ['residuosSolidos', 'el manejo de residuos sólidos (ítem 49)']
  ].forEach(function (par) {
    if (vacio(encuesta[par[0]])) {
      errores.push(fallo(par[0], 'Registre ' + par[1] + '.', null));
    }
  });

  /* --- UZPE (RN-004) --- */
  if (!vacio(encuesta.uzpe) && !cat.uzpe.has(encuesta.uzpe)) {
    errores.push(fallo(
      'uzpe',
      'La UZPE no existe o no está vigente. Vigentes: ' + Array.from(cat.uzpe).join(', ') + '.',
      encuesta.uzpe
    ));
  }

  /* --- Territorio y microterritorio (RN-007, RN-008) --- */
  if (!vacio(encuesta.territorio) && !cat.territorio.has(encuesta.territorio)) {
    errores.push(fallo('territorio', 'El territorio no existe en el catálogo.', encuesta.territorio));
  } else if (!vacio(encuesta.territorio) && !vacio(encuesta.microterritorio)) {
    const clave = encuesta.territorio + '/' + encuesta.microterritorio;
    if (!cat.microterritorio.has(clave)) {
      errores.push(fallo(
        'microterritorio',
        'El microterritorio no pertenece al territorio ' + encuesta.territorio + '.',
        encuesta.microterritorio
      ));
    }
  }

  /* --- Prestador primario (RN-011) --- */
  if (!vacio(encuesta.prestadorPrimario) && !cat.prestador.has(encuesta.prestadorPrimario)) {
    errores.push(fallo(
      'prestadorPrimario',
      'El prestador no existe o no está vigente en el catálogo.',
      encuesta.prestadorPrimario
    ));
  }

  /* --- Familias e integrantes --- */
  const familias = Array.isArray(encuesta.familias) ? encuesta.familias : [];

  /* RN-063: el número de documento no se repite en toda la ficha, aunque sea
     en otra familia o con otro tipo (la tarjeta de identidad que pasó a
     cédula conserva el número; así cruza _antecedentes.js). Antes se miraba
     tipo + número sólo dentro de cada familia, y quedó una persona en dos
     familias de la misma ficha (diciembre de 2026). */
  const documentos = new Map();

  familias.forEach(function (familia, fi) {
    const rutaF = 'familias[' + fi + ']';

    OPCIONES_FAMILIA.forEach(function (par) {
      const error = revisarOpcion(cat, par[1], familia[par[0]], rutaF + '.' + par[0]);
      if (error) errores.push(error);
    });

    OPCIONES_LISTA_FAMILIA.forEach(function (par) {
      revisarListaOpciones(cat, par[1], familia[par[0]], rutaF + '.' + par[0], errores);
    });
    revisarAnexo(cat, ['familia'], familia, rutaF + '.', errores);

    const integrantes = Array.isArray(familia.integrantes) ? familia.integrantes : [];

    integrantes.forEach(function (integrante, ii) {
      const rutaI = rutaF + '.integrantes[' + ii + ']';

      OPCIONES_INTEGRANTE.forEach(function (par) {
        const error = revisarOpcion(cat, par[1], integrante[par[0]], rutaI + '.' + par[0]);
        if (error) errores.push(error);
      });

      OPCIONES_LISTA_INTEGRANTE.forEach(function (par) {
        revisarListaOpciones(cat, par[1], integrante[par[0]], rutaI + '.' + par[0], errores);
      });
      revisarAnexo(cat, ['integrante'], integrante, rutaI + '.', errores);

      if (!vacio(integrante.numeroId)) {
        const clave = String(integrante.numeroId).trim().toUpperCase();
        if (documentos.has(clave)) {
          const primero = documentos.get(clave);
          errores.push(fallo(
            rutaI + '.numeroId',
            'Documento repetido dentro de la ficha. Ya lo usa el integrante ' + (primero.ii + 1) +
              (familias.length > 1 ? ' de la familia ' + (primero.fi + 1) : '') + '.',
            integrante.numeroId
          ));
        } else {
          documentos.set(clave, { fi: fi, ii: ii });
        }
      }

      /* --- EAPB (RN-076) ---
         El esquema exige la equivalencia exacta que impone
         int_eapb_condicionada: hay EAPB si y sólo si hay afiliación. */
      const noAfiliado = integrante.regimenAfiliacion === 'no_afiliado';
      const sinEapb = vacio(integrante.eapb);

      if (noAfiliado && !sinEapb) {
        errores.push(fallo(
          rutaI + '.eapb',
          '«No afiliado» no admite EAPB.',
          integrante.eapb
        ));
      }

      if (!noAfiliado && sinEapb && !vacio(integrante.regimenAfiliacion)) {
        errores.push(fallo(
          rutaI + '.eapb',
          'La EAPB es obligatoria cuando el régimen no es «No afiliado».',
          null
        ));
      }

      if (!sinEapb && !cat.eapb.has(integrante.eapb)) {
        errores.push(fallo(
          rutaI + '.eapb',
          'La EAPB no existe o no está vigente en el catálogo.',
          integrante.eapb
        ));
      }

    });
  });

  return errores;
}

/* ---------------------------------------------------------
   3.1 PLAN DE CUIDADO
   --------------------------------------------------------- */

/* Recorre los tres ámbitos del plan devolviendo [ruta, plan]. */
function planesDeLaFicha(encuesta) {
  const planes = [];

  if (encuesta.planVivienda) planes.push(['planVivienda', encuesta.planVivienda]);

  (Array.isArray(encuesta.familias) ? encuesta.familias : []).forEach(function (familia, fi) {
    if (familia.planFamilia) {
      planes.push(['familias[' + fi + '].planFamilia', familia.planFamilia]);
    }
    (Array.isArray(familia.integrantes) ? familia.integrantes : []).forEach(function (ing, ii) {
      if (ing.planPersona) {
        planes.push(['familias[' + fi + '].integrantes[' + ii + '].planPersona', ing.planPersona]);
      }
    });
  });

  return planes;
}

/* Las acciones y los seguimientos del plan tienen restricciones que el motor
   de reglas no puede comprobar porque dependen de la base o de una condición
   cruzada entre columnas. Sin esto llegan como excepciones de PostgreSQL. */
async function validarPlanes(cliente, encuesta, errores) {
  const planes = planesDeLaFicha(encuesta);
  if (planes.length === 0) return;

  /* Los códigos de acción son llave foránea contra cat.cups, que también
     alberga los NoCUPS. Se comprueban todos en una consulta. */
  const codigos = [];
  planes.forEach(function (par) {
    (Array.isArray(par[1].acciones) ? par[1].acciones : []).forEach(function (accion) {
      const codigo = accion && accion.codigoAccion ? String(accion.codigoAccion).trim() : '';
      if (codigo !== '' && codigos.indexOf(codigo) === -1) codigos.push(codigo);
    });
  });

  let existentes = new Set();
  if (codigos.length > 0) {
    const res = await cliente.query(
      'SELECT codigo FROM cat.cups WHERE codigo = ANY($1)', [codigos]
    );
    existentes = new Set(res.rows.map(function (f) { return f.codigo; }));
  }

  planes.forEach(function (par) {
    const ruta = par[0];
    const plan = par[1];

    (Array.isArray(plan.acciones) ? plan.acciones : []).forEach(function (accion, i) {
      const rutaA = ruta + '.acciones[' + i + ']';
      const codigo = texto(accion.codigoAccion);

      /* El código es llave foránea contra cat.cups: uno que no está no se
         puede guardar como código. Como nada del plan bloquea el guardado
         (RN-222), la acción se guarda sin código y lo digitado se conserva
         al comienzo del procedimiento realizado, para corregirlo después con
         «Evolucionar plan». */
      if (codigo !== null && !existentes.has(codigo)) {
        errores.push(aviso(
          rutaA + '.codigoAccion',
          'El código «' + codigo + '» no existe en el catálogo CUPS ni en los NoCUPS: la acción se guarda ' +
            'sin código. Corríjalo después desde Historial → Evolucionar plan.',
          codigo
        ));
        accion.procedimientoRealizado = 'Código digitado no reconocido: ' + codigo +
          (texto(accion.procedimientoRealizado) ? '. ' + texto(accion.procedimientoRealizado) : '');
        accion.codigoAccion = null;
      }

      /* Derivar sin decir a dónde deja la acción sin destinatario y RN-210 no
         puede hacerle seguimiento. Se advierte; se completa al evolucionar. */
      if (accion.tipoRespuesta === 'derivada' && vacio(accion.institucionDestino)) {
        errores.push(aviso(
          rutaA + '.institucionDestino',
          'Registre la institución a la que se deriva la acción.',
          null
        ));
      }
    });

    (Array.isArray(plan.seguimientos) ? plan.seguimientos : []).forEach(function (seg, i) {
      const rutaS = ruta + '.seguimientos[' + i + ']';

      /* seg1_nc_motivado / seg2_nc_motivado: "No cumple" sin motivo impide
         aplicar RN-226.4, que escala al gestor de la EAPB. */
      if (seg.seg1Estado === 'NC' && vacio(seg.seg1MotivoNc)) {
        errores.push(aviso(rutaS + '.seg1MotivoNc',
          'Registre el motivo del primer seguimiento «No cumple».', null));
      }
      if (seg.seg2Estado === 'NC' && vacio(seg.seg2MotivoNc)) {
        errores.push(aviso(rutaS + '.seg2MotivoNc',
          'Registre el motivo del segundo seguimiento «No cumple».', null));
      }
    });
  });
}

/* ---------------------------------------------------------
   4. ADVERTENCIAS
   --------------------------------------------------------- */

/* No bloquean: la sección 1.3 de las reglas reserva el bloqueo para lo que
   impide continuar. Se devuelven para que queden en la respuesta y en el log. */
async function evaluarAdvertenciasIntegridad(cliente, encuesta) {
  const cat = await obtenerCatalogos(cliente);
  const avisos = [];

  const familias = Array.isArray(encuesta.familias) ? encuesta.familias : [];

  familias.forEach(function (familia, fi) {
    (Array.isArray(familia.integrantes) ? familia.integrantes : []).forEach(function (integrante, ii) {
      const regimenEntidad = cat.regimenEapb.get(integrante.eapb);
      const regimenDeclarado = integrante.regimenAfiliacion;

      /* El catálogo dice en qué régimen opera la entidad. 'ambos' no discrimina,
         y los regímenes especial y de excepción no pasan por EAPB ordinaria. */
      if (!regimenEntidad || regimenEntidad === 'ambos') return;
      if (regimenDeclarado !== 'contributivo' && regimenDeclarado !== 'subsidiado') return;

      if (regimenEntidad !== regimenDeclarado) {
        avisos.push({
          codigo: 'RN-075',
          ruta: 'familias[' + fi + '].integrantes[' + ii + '].regimenAfiliacion',
          mensaje: 'La EAPB ' + integrante.eapb + ' figura en el catálogo como ' +
            regimenEntidad + ', pero se declaró régimen ' + regimenDeclarado + '.',
          severidad: 'advertencia'
        });
      }
    });
  });

  return avisos;
}

/* ---------------------------------------------------------
   5. ENTRADA ÚNICA
   --------------------------------------------------------- */

/* Reconstruye los campos derivados que el motor necesita y que no deben
   creerse tal como llegan.

   RN-021 valida `direccionNormalizada.completa`, un objeto que el navegador
   calcula al recoger el formulario pero que `construirEncuestaDesdeDatos`
   descarta antes de sincronizar —guarda sólo `direccion` y
   `direccionLegible`—. Sin recomponerlo, toda ficha real fallaría RN-021 en
   el servidor aunque su dirección esté completa.

   Y recomponerlo es además lo correcto: un `completa: true` que viene en el
   cuerpo de la petición no prueba nada, porque quien envía el POST lo
   escribe. Se recalcula desde los componentes, que son el dato de origen. */
function vacioDeTelefono(valor) {
  return valor === null || valor === undefined || valor === '';
}

function prepararFicha(m, encuesta) {
  const copia = Object.assign({}, encuesta);

  if (encuesta.direccionComponentes && typeof m.normalizarDireccion === 'function') {
    const normalizada = m.normalizarDireccion(encuesta.direccionComponentes);
    copia.direccionNormalizada = normalizada;
    copia.direccion = normalizada.canonica || copia.direccion || null;
    copia.direccionLegible = normalizada.legible || copia.direccionLegible || null;
  }

  /* RN-019: mismo derivado que hace el navegador, por si el cuerpo llega de
     un cliente viejo que no lo calculó. Va fuera del bloque de la dirección:
     una ficha sin componentes de dirección también lo necesita. */
  if (typeof m.liderDelEntorno === 'function') {
    copia.cabezaFamilia = m.liderDelEntorno(copia) || copia.cabezaFamilia || null;
  }

  /* RN-070 / RN-071: el teléfono se escribe limpio («315 555 1234» o «+57 315…»
     es 3155551234). La base sólo admite los dígitos, y un teléfono con la
     versión anterior lo manda como se escribió: rechazarla dejaba la ficha
     atrapada en el equipo. */
  if (typeof m.telefonoLimpio === 'function') {
    if (!vacioDeTelefono(copia.telefonoVivienda)) copia.telefonoVivienda = m.telefonoLimpio(copia.telefonoVivienda);
    if (Array.isArray(copia.familias)) {
      copia.familias = copia.familias.map(function (familia) {
        if (!familia || typeof familia !== 'object' || !Array.isArray(familia.integrantes)) return familia;
        return Object.assign({}, familia, {
          integrantes: familia.integrantes.map(function (integrante) {
            if (!integrante || typeof integrante !== 'object') return integrante;
            const limpio = Object.assign({}, integrante);
            ['telefono1', 'telefono2'].forEach(function (campo) {
              if (!vacioDeTelefono(limpio[campo])) limpio[campo] = m.telefonoLimpio(limpio[campo]);
            });
            return limpio;
          })
        });
      });
    }
  }

  /* RN-053: la clasificación del ZARIT sale del puntaje (variable 115 del
     anexo), no del cuerpo de la petición. */
  if (Array.isArray(copia.familias) && typeof m.clasificarZarit === 'function') {
    copia.familias = copia.familias.map(function (familia) {
      if (!familia || typeof familia !== 'object') return familia;
      const puntaje = typeof familia.zaritPuntaje === 'number' ? familia.zaritPuntaje : null;
      return Object.assign({}, familia, { zarit: puntaje === null ? null : m.clasificarZarit(puntaje) });
    });
  }

  return copia;
}

/* Devuelve { bloqueos, advertencias }. `bloqueos` vacío significa que la
   ficha puede escribirse. Se corren las reglas de negocio primero: si el
   dato ni siquiera cumple el instrumento, no tiene sentido preguntarle a la
   base si el código existe. */
async function validar(cliente, encuesta) {
  const bloqueos = [];
  const advertencias = [];

  if (!encuesta || typeof encuesta !== 'object' || Array.isArray(encuesta)) {
    return {
      bloqueos: [fallo('cuerpo', 'El cuerpo de la petición debe ser un objeto JSON con la ficha.', null)],
      advertencias: []
    };
  }

  const m = obtenerMotor();
  const ficha = prepararFicha(m, encuesta);

  /* Incumplimientos por campo. Traen `ruta`, que es lo que permite al
     formulario marcar el control exacto que falló. */
  const vistos = new Set();

  m.validarReglas(ficha).forEach(function (incumplimiento) {
    vistos.add(incumplimiento.codigo + '|' + incumplimiento.mensaje);
    bloqueos.push(incumplimiento);
  });

  /* validarReglas sólo devuelve bloqueos; las advertencias (RN-028, RN-051
     por conteo, RN-064 por trámite pendiente…) salen de evaluarAdvertencias.
     Antes se esperaban en el mismo recorrido y nunca llegaban a la respuesta. */
  if (typeof m.evaluarAdvertencias === 'function') {
    m.evaluarAdvertencias(ficha).forEach(function (advertencia) { advertencias.push(advertencia); });
  }

  /* RN-222: la visita cerrada por causa externa se admite incompleta siempre
     que el motivo quede registrado, así que no se le exige el cierre.

     `validarCierre` reejecuta `validarReglas` por dentro y mezcla el
     resultado, de modo que sin deduplicar cada incumplimiento aparecería
     dos veces. Aquí sólo interesan los impedimentos que añade de su
     cosecha: consentimiento (RN-001), familias e integrantes declarados
     pero no caracterizados (RN-028, RN-051). */
  let planCuidado = null;

  if (!encuesta.visitaIncompleta) {
    const cierre = m.validarCierre(ficha);
    /* RN-220 (plan diferido): no bloquea; se devuelve para que la respuesta
       diga si la ficha quedó con el plan pendiente. */
    planCuidado = cierre.planCuidado || null;

    (cierre.impedimentos || []).forEach(function (impedimento) {
      const clave = impedimento.codigo + '|' + impedimento.mensaje;
      if (vistos.has(clave)) return;
      vistos.add(clave);

      bloqueos.push({
        codigo: impedimento.codigo || 'RN-220',
        ruta: impedimento.ruta || 'cierre',
        campo: impedimento.ruta ? impedimento.ruta.split('.').pop() : 'cierre',
        mensaje: impedimento.mensaje,
        severidad: 'bloqueo',
        ambito: impedimento.bloque || 'cierre',
        referencia: impedimento.referencia || null
      });
    });
  }

  const integridad = await validarIntegridad(cliente, ficha);
  integridad.forEach(function (error) { bloqueos.push(error); });

  /* RN-222: lo del plan de cuidado sólo advierte. */
  const avisosPlan = [];
  await validarPlanes(cliente, ficha, avisosPlan);
  avisosPlan.forEach(function (item) { advertencias.push(item); });

  const avisos = await evaluarAdvertenciasIntegridad(cliente, ficha);
  avisos.forEach(function (aviso) { advertencias.push(aviso); });

  /* Las alertas se calculan aquí y no se toman del cuerpo de la petición.
     El navegador envía las suyas, pero llegan recortadas —pierden `ruta`, que
     es lo que dice a qué familia o integrante pertenece cada una— y además
     nada impide falsificarlas. Se recalculan con el mismo motor, sobre la
     ficha ya preparada. */
  const alertas = typeof m.evaluarAlertas === 'function' ? m.evaluarAlertas(ficha) : [];

  return {
    bloqueos: bloqueos,
    advertencias: advertencias,
    alertas: alertas,
    planCuidado: planCuidado,
    /* La ficha con los derivados recompuestos: es la que debe escribirse. */
    ficha: ficha
  };
}

module.exports = {
  validar,
  validarIntegridad,
  obtenerMotor,
  obtenerCatalogos,
  olvidarCatalogos
};
