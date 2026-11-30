/* =========================================================================
   Dos fichas inventadas, de punta a punta
   -------------------------------------------------------------------------
   Las usan la prueba de la ficha impresa (imprimir_ficha.test.js), la que va
   contra la base (imprimir_ficha_bd.test.js) y el PDF de ejemplo. Ninguna
   persona existe: los apellidos son «Ejemplo» y «Muestra» y los documentos
   empiezan por 99900.

     fichaCompleta()    2 hogares, 3 familias y 8 personas de todas las edades
                        (gestante, niña menor de 5, adolescente, mayor con
                        discapacidad, migrante), con alertas, plan de la
                        vivienda, de las familias y de las personas
     fichaIncompleta()  2 hogares declarados y 1 caracterizado, 4 integrantes
                        declarados y 2 caracterizados, visita cerrada por
                        causa externa y sin plan de cuidado
   ========================================================================= */

'use strict';

const { viviendaAnexo, familiaAnexo, integranteAnexo } = require('./_anexo_datos');

const FECHA = '2026-11-20';
const RESPONSABLE = { tipo: 'CC', numero: '1144099001' };

function persona(datos) {
  const hombre = datos.sexo === 'hombre';
  const base = Object.assign(integranteAnexo(), {
    segundoNombre: null, segundoApellido: 'Muestra', primerApellido: 'Ejemplo',
    tipoId: 'CC', nacionalidad: 'CO',
    genero: hombre ? 'masculino' : 'femenino', autoidentificacionGenero: hombre ? 'masculino' : 'femenino',
    orientacionSexual: 'heterosexual', telefono1: '3155550101', telefono2: null, rolFamiliar: 'hijo',
    ocupacion: '5223', nivelEducativo: 'media_academica', regimenAfiliacion: 'subsidiado', eapb: 'ESS024',
    sujetoEspecialProteccion: ['ninguna'], pertenenciaEtnica: 'ninguna', saberesAncestrales: ['ninguna'],
    discapacidad: ['sin_discapacidad'], certificacionRlcpd: 'no_aplica', intencionReproductiva: 'no',
    practicasCuidado: ['alimentacion', 'higiene_oral', 'lavado_manos', 'sueno'],
    atencionesPendientesRpms: ['ninguna'], conocimientoDerecho: ['derechos_deberes', 'lugares_servicios'],
    lactanciaExclusiva: 'no_aplica', peso: 65.5, talla: 160, circunferenciaCintura: 80,
    clasificacionAntropometrica: 'normal', tensionSistolica: 116, tensionDiastolica: 74, clasificacionTension: 'normal',
    enfermedadesNoTransmisibles: ['ninguna'], condicionesTransmisibles: ['ninguna'], zonaEndemica: 'ninguna',
    sintomatologiaDepresiva: ['ninguno'], ideacionSuicida: 'ninguno', consumoSpa: 'no', limitacionCotidiana: 'no'
  }, datos);
  const anios = 2026 - Number(String(base.fechaNacimiento).slice(0, 4));
  if (!hombre && anios >= 10 && base.gestacionActual === undefined) base.gestacionActual = 'no';
  if (base.riesgosSaludMentalJoven === undefined) base.riesgosSaludMentalJoven = ['ninguna'];
  /* Lo que no se pregunta por la edad no va. */
  const quitar = function (claves) { claves.forEach(function (c) { if (datos[c] === undefined) delete base[c]; }); };
  if (anios < 18) quitar(['circunferenciaCintura', 'tensionSistolica', 'tensionDiastolica', 'clasificacionTension']);
  if (anios < 14) quitar(['sintomatologiaDepresiva', 'ideacionSuicida', 'consumoSpa']);
  if (anios < 13) quitar(['orientacionSexual']);
  if (anios < 10) quitar(['intencionReproductiva', 'gestacionActual', 'consumoTabaco']);
  if (base.peso && base.talla && anios >= 5) base.imc = Math.round(base.peso / Math.pow(base.talla / 100, 2) * 100) / 100;
  return base;
}

function accion(codigo, procedimiento, extra) {
  return Object.assign({ ejecutorTipoId: RESPONSABLE.tipo, ejecutorNumeroId: RESPONSABLE.numero, codigoAccion: codigo,
    procedimientoRealizado: procedimiento, tipoRespuesta: 'en_sitio', institucionDestino: null, fechaCita: null }, extra || {});
}

function seguimiento(acuerdo, extra) {
  return Object.assign({ seguimientoTipoId: RESPONSABLE.tipo, seguimientoNumeroId: RESPONSABLE.numero, accionConcertada: acuerdo,
    seg1Fecha: null, seg1Estado: null, seg1MotivoNc: null, seg2Fecha: null, seg2Estado: null, seg2MotivoNc: null }, extra || {});
}

function vivienda(codigo, extra) {
  return Object.assign(viviendaAnexo(), {
    codigoFicha: codigo, fechaRegistro: FECHA + 'T15:20:00.000Z', fechaDiligenciamiento: FECHA,
    consentimiento: 'si', situacionInminente: ['no_aplica'], departamentoCodigo: '76', municipioCodigo: '76001', uzpe: 'UZPE006',
    areaUbicacion: 'urbana', territorio: 'T48', microterritorio: 'MT01', divisionTerritorial: 'San Cayetano',
    equipoSaludId: 'EBS12', prestadorPrimario: 'PROV-ESE-LADERA',
    responsableTipoId: RESPONSABLE.tipo, responsableNumeroId: RESPONSABLE.numero, perfilProfesional: 'enfermeria',
    entornoAbordaje: 'hogar', cabezaFamilia: 'Ana Lucía Ejemplo Muestra', jovenesEnPaz: 'no',
    direccion: 'CL 5 # 10 - 20', direccionNormalizada: { completa: true, faltantes: [] },
    latitud: 3.451647, longitud: -76.531985, ubicacionReferencia: 'Frente a la cancha, reja blanca',
    estrato: 'bajo', hogaresEnVivienda: 2, personasEnVivienda: 8, habitacionesVivienda: 3, elementosParaDormir: 6,
    tipoVivienda: 'casa', materialTecho: 'zinc',
    riesgosAccidente: ['conexiones_electricas', 'escaleras_sin_proteccion', 'tanques_sin_tapa'], vectores: 'si',
    factoresContaminacion: ['terrenos_baldios', 'plagas', 'rio_quebrada', 'trafico_vehicular'],
    actividadEconomica: 'si', areaTrabajoIndependiente: 'no', familiarAfectadoActividad: 'no',
    animales: ['perros', 'gatos'], perros: 2, perrosVacunados: 1, gatos: 1, gatosVacunados: 1, carnetAntirrabico: 'si',
    finalidadTenencia: ['compania'], confinamientoAnimales: ['parcial'], desparasitaAnimales: 'si',
    instalacionesSegurasAnimales: 'si', excretasAnimales: 'si', barrerasContactoAnimales: 'no',
    fuenteAgua: ['acueducto_esp'], disposicionExcretas: ['alcantarillado'], aguasResiduales: ['alcantarillado'],
    residuosSolidos: ['servicio_aseo']
  }, extra || {});
}

function familia(datos) {
  return Object.assign(familiaAnexo(), {
    cuidadorPrincipal: 'no', situacionesRiesgo: ['ninguna'], practicasVinculo: ['escucha_activa', 'resuelve_conflictos', 'decisiones_concertadas'],
    redesApoyo: 'cuenta_protectoras', practicasCuidadoHogar: ['ventilacion', 'pisos_limpios', 'residuos_tapados']
  }, datos);
}

function fichaCompleta(codigo) {
  return vivienda(codigo || '76001-EBS12-EJEM-0001-20261120', {
    planVivienda: {
      codigoEbs: 'EBS12', codigoVivienda: 'PENDIENTE',
      acciones: [accion('NC-AMB-07', 'Se revisó la instalación eléctrica de la cocina y se explicó cómo tapar el tanque de agua')],
      seguimientos: [seguimiento('Tapar el tanque y retirar los inservibles del patio antes del próximo mes',
        { seg1Fecha: '2026-11-24', seg1Estado: 'CP', seg1MotivoNc: null })]
    },
    familias: [
      familia({
        aliasFamilia: 'Familia Ejemplo Muestra', hogarNumero: 1, tipoFamilia: 'nuclear_biparental', numeroIntegrantes: 4,
        cuidadorPrincipal: 'si', zaritPuntaje: 51, zarit: 'ligera', apgarFamiliar: 'moderada',
        situacionesRiesgo: ['nuevo_integrante', 'desempleo'], redesApoyo: 'cuenta_ampliables',
        planFamilia: {
          codigoEbs: 'EBS12', codigoVivienda: 'PENDIENTE', codigoFamilia: 'PENDIENTE',
          acciones: [accion('NC-FAM-02', 'Se conversó con la familia sobre el relevo del cuidado y la red de apoyo del barrio')],
          seguimientos: [seguimiento('Repartir las tareas de cuidado entre los dos adultos del hogar')]
        },
        integrantes: [
          persona({
            primerNombre: 'Ana', segundoNombre: 'Lucía', numeroId: '9990000101', fechaNacimiento: '1996-05-10', sexo: 'mujer',
            rolFamiliar: 'responsable_economico', gestacionActual: 'si', intencionReproductiva: 'no',
            sujetoEspecialProteccion: ['gestante', 'madre_cabeza_familia'], atencionesPendientesRpms: ['ninguna'],
            atencionesPendientesMaterno: ['control_prenatal', 'preparacion_maternidad'],
            barrerasAcceso: ['tramites', 'tiempos_espera'], peso: 68.4, talla: 158, clasificacionAntropometrica: 'sobrepeso',
            fechaUltimaMenstruacion: '2026-06-14', conoceIve: 'si', conoceSignosAlarma: 'no', inicioPrenatales: 'si',
            inicioOportunoPrenatal: 'no', numeroAtencionesPrenatales: 2, controlesPrenatales: 'si',
            riesgoGestacional: 'alto', accesoAnticonceptivosPostparto: 'si', fechaEventoObstetrico: '2027-03-21',
            historialLaboral: 'si', trabajoRecienteLugar: 'Panadería del barrio', trabajoRecienteEmpleador: 'Negocio familiar',
            trabajoRecienteMeses: 18, empleosPrevios: 'no',
            planPersona: {
              codigoEbs: 'EBS12', codigoVivienda: 'PENDIENTE', codigoFamilia: 'PENDIENTE', tipoIdIntegrante: 'CC', numeroIdIntegrante: '9990000101',
              acciones: [
                accion('890201', 'Valoración inicial y entrega de signos de alarma por escrito'),
                accion('NC-GES-06', 'Se gestiona la cita de control prenatal', { tipoRespuesta: 'derivada',
                  institucionDestino: 'Centro de salud de prueba', fechaCita: '2026-12-03' })
              ],
              seguimientos: [seguimiento('Asistir al control prenatal con el carné',
                { seg1Fecha: '2026-11-24', seg1Estado: 'NC', seg1MotivoNc: 'No tuvo con quién dejar a la niña' })]
            }
          }),
          persona({
            primerNombre: 'Carlos', segundoNombre: 'Andrés', numeroId: '9990000102', fechaNacimiento: '1990-03-22', sexo: 'hombre',
            rolFamiliar: 'conyuge', ocupacion: '8324', nivelEducativo: 'basica_secundaria', peso: 92, talla: 172,
            circunferenciaCintura: 104, clasificacionAntropometrica: 'obesidad',
            tensionSistolica: 152, tensionDiastolica: 96, clasificacionTension: 'nivel2',
            tieneDiagnostico: 'si', enfermedadesNoTransmisibles: ['hipertension', 'dislipidemia'], adherenciaTratamiento: 'no',
            motivoNoTratamiento: ['sin_agenda', 'sin_medicamentos'], atencionesPendientesRpms: ['tamizaje_cardiovascular'],
            barrerasAcceso: ['sin_agenda'], consumoTabaco: 'activo', cigarrillosDiarios: 8, aniosFumando: 12,
            sintomatologiaDepresiva: ['tristeza', 'inquietud'], consumoSpa: 'si', puntajeAudit: 9,
            historialLaboral: 'si', trabajoRecienteLugar: 'Construcción', trabajoRecienteEmpleador: 'Independiente',
            trabajoRecienteMeses: 60, empleosPrevios: 'si', empleoPrevio1Lugar: 'Taller de frenos', empleoPrevio1Empleador: 'Taller de prueba',
            empleoPrevio1Meses: 24, actividadInvolucraAsbesto: 'no', actividadRelacionadaAsbesto: 'no', interactuoMaterialesAsbesto: 'no'
          }),
          persona({
            primerNombre: 'Sofía', numeroId: '9990000103', tipoId: 'RC', fechaNacimiento: '2023-02-14', sexo: 'mujer',
            ocupacion: null, nivelEducativo: 'ninguno', sujetoEspecialProteccion: ['ninez'], telefono1: null,
            peso: 11.2, talla: 90, clasificacionAntropometrica: 'riesgo_desnutricion', signosDesnutricion: ['ninguna'],
            atencionesPendientesRpms: ['vacunacion', 'desparasitacion'], barrerasAcceso: ['falta_tiempo_cuidador'],
            enfermedadesUltimoMes: ['ninguna']
          }),
          persona({
            primerNombre: 'Mateo', numeroId: '9990000104', tipoId: 'TI', fechaNacimiento: '2010-09-02', sexo: 'hombre',
            ocupacion: '9998', nivelEducativo: 'basica_secundaria', sujetoEspecialProteccion: ['ninez'], telefono1: null,
            peso: 54, talla: 165, clasificacionAntropometrica: 'normal', riesgosSaludMentalJoven: ['perdida_ano_escolar']
          })
        ]
      }),
      familia({
        aliasFamilia: 'Familia Muestra', hogarNumero: 1, tipoFamilia: 'extenso_monoparental', numeroIntegrantes: 2,
        integrantes: [
          persona({
            primerNombre: 'Rosa', segundoNombre: 'Elena', primerApellido: 'Muestra', segundoApellido: 'Ejemplo', numeroId: '9990000105',
            fechaNacimiento: '1951-01-30', sexo: 'mujer', rolFamiliar: 'responsable_economico', ocupacion: '9998',
            nivelEducativo: 'basica_primaria', sujetoEspecialProteccion: ['adulto_mayor', 'discapacidad'],
            discapacidad: ['fisica', 'visual'], certificacionRlcpd: 'no', enfermedadesNoTransmisibles: ['diabetes', 'osteoarticular'],
            tieneDiagnostico: 'si', adherenciaTratamiento: 'si', peso: 58, talla: 150, pertenenciaEtnica: 'afrocolombiano',
            puebloEtnico: null, saberesAncestrales: ['cuidado_salud', 'partera_sabedor'], limitacionCotidiana: 'si'
          }),
          persona({
            primerNombre: 'Jorge', primerApellido: 'Muestra', segundoApellido: 'Prueba', numeroId: '9990000106',
            fechaNacimiento: '1980-07-08', sexo: 'hombre', rolFamiliar: 'hijo', regimenAfiliacion: 'no_afiliado', eapb: null
          })
        ]
      }),
      familia({
        aliasFamilia: 'Familia Prueba', hogarNumero: 2, tipoFamilia: 'nuclear_monoparental', numeroIntegrantes: 2,
        integrantes: [
          persona({
            primerNombre: 'Yuli', segundoNombre: 'Andreína', primerApellido: 'Prueba', segundoApellido: 'Muestra', tipoId: 'PT',
            numeroId: '9990107', fechaNacimiento: '1999-12-05', sexo: 'mujer', rolFamiliar: 'responsable_economico',
            nacionalidad: 'VE', estatusMigratorio: 'regular', sujetoEspecialProteccion: ['migrante', 'madre_cabeza_familia']
          }),
          persona({
            primerNombre: 'Samuel', primerApellido: 'Prueba', segundoApellido: null, tipoId: 'RC', numeroId: '9990000108',
            fechaNacimiento: '2026-08-30', sexo: 'hombre', ocupacion: null, nivelEducativo: 'ninguno', telefono1: null,
            sujetoEspecialProteccion: ['ninez'], lactanciaExclusiva: 'si', peso: 6.1, talla: 61, clasificacionAntropometrica: 'peso_adecuado',
            signosDesnutricion: ['ninguna']
          })
        ]
      })
    ]
  });
}

function fichaIncompleta(codigo) {
  return vivienda(codigo || '76001-EBS12-EJEM-0002-20261120', {
    hogaresEnVivienda: 2, personasEnVivienda: 2, habitacionesVivienda: 1, elementosParaDormir: 2,
    direccion: 'KR 94 # 4 - 31', ubicacionReferencia: 'Al lado de la tienda', vectores: 'no', riesgosAccidente: ['ninguno'],
    factoresContaminacion: ['ninguno'], animales: ['ninguno'], perros: 0, perrosVacunados: 0, gatos: 0, gatosVacunados: 0,
    carnetAntirrabico: 'no_aplica', finalidadTenencia: [], confinamientoAnimales: [], desparasitaAnimales: null,
    instalacionesSegurasAnimales: null, excretasAnimales: null, barrerasContactoAnimales: null,
    actividadEconomica: 'no', areaTrabajoIndependiente: null, familiarAfectadoActividad: null,
    visitaIncompleta: true, motivoVisitaIncompleta: 'La familia tuvo que salir antes de terminar la visita',
    familias: [
      familia({
        aliasFamilia: 'Familia Incompleta', hogarNumero: 1, tipoFamilia: 'nuclear_biparental', numeroIntegrantes: 4,
        integrantes: [
          persona({
            primerNombre: 'Luz', segundoNombre: 'Dary', numeroId: '9990000201', fechaNacimiento: '1988-04-18', sexo: 'mujer',
            rolFamiliar: 'responsable_economico'
          }),
          persona({
            primerNombre: 'Iván', numeroId: '9990000202', tipoId: 'TI', fechaNacimiento: '2012-11-03', sexo: 'hombre',
            ocupacion: '9998', nivelEducativo: 'basica_secundaria', sujetoEspecialProteccion: ['ninez'], telefono1: null,
            peso: 41, talla: 152
          })
        ]
      })
    ]
  });
}

const DOCUMENTOS = ['9990000101', '9990000102', '9990000103', '9990000104', '9990000105', '9990000106', '9990107', '9990000108',
  '9990000201', '9990000202'];

/* Quita de la base lo que se haya creado con estas personas. Quien la llama
   responde por que sea la copia local. */
async function limpiarFichasFicticias(cliente) {
  const fichas = (await cliente.query(`
    SELECT DISTINCT f.id, f.hogar_id
      FROM aps.ficha f
      JOIN aps.familia_ficha ff ON ff.ficha_id = f.id
      JOIN aps.integrante i     ON i.familia_ficha_id = ff.id
      JOIN aps.persona p        ON p.id = i.persona_id
     WHERE p.numero_id = ANY($1)
  `, [DOCUMENTOS])).rows;
  const ids = fichas.map(function (f) { return f.id; });
  const hogares = fichas.map(function (f) { return f.hogar_id; });
  await cliente.query('UPDATE aps.ficha SET ficha_reemplazada_id = NULL WHERE ficha_reemplazada_id = ANY($1::bigint[])', [ids]);
  await cliente.query('DELETE FROM aps.sincronizacion WHERE ficha_id = ANY($1::bigint[])', [ids]);
  await cliente.query('DELETE FROM aps.ficha WHERE id = ANY($1::bigint[])', [ids]);
  await cliente.query(`
    DELETE FROM aps.familia f WHERE f.hogar_id = ANY($1::bigint[])
       AND NOT EXISTS (SELECT 1 FROM aps.familia_ficha ff WHERE ff.familia_id = f.id)
  `, [hogares]);
  await cliente.query(`
    DELETE FROM aps.hogar h WHERE h.id = ANY($1::bigint[])
       AND NOT EXISTS (SELECT 1 FROM aps.ficha f WHERE f.hogar_id = h.id)
  `, [hogares]);
  await cliente.query('DELETE FROM aps.persona WHERE numero_id = ANY($1)', [DOCUMENTOS]);
  return ids.length;
}

module.exports = { fichaCompleta, fichaIncompleta, limpiarFichasFicticias, DOCUMENTOS };
