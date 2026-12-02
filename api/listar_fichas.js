/* =========================================================================
   Encuesta_APS — Listado de fichas guardadas en la base
   -------------------------------------------------------------------------
   POR QUÉ EXISTE

   El historial y la portada leían únicamente `localStorage`: lo guardado
   desde OTRO dispositivo nunca aparecía, aunque estuviera en la base, porque
   nada volvía a consultarla. Un equipo diligenciaba, sincronizaba, y esa
   ficha quedaba invisible para cualquier otro equipo que abriera el mismo
   enlace — la base tenía el dato, pero nadie lo pedía de vuelta.

   Este endpoint es esa consulta. Devuelve lo mínimo que necesitan las dos
   vistas que listan fichas —la tabla de la portada y la del historial—: no
   la ficha completa, que exigiría reunir familias, integrantes y planes de
   una docena de tablas. Ver el detalle completo de una fila puntual lo
   resuelve `obtener_ficha.js`.

   QUÉ NO TRAE

   `direccion_componentes`, el origen de las coordenadas y la consulta de
   geocodificación no se persisten en ninguna tabla hoy: el formulario los
   calcula al vuelo y `guardar_encuesta.js` nunca los escribe. No se inventan
   aquí; las columnas del historial que dependen de ellos simplemente no
   aplican a una fila que viene de la base.
   ========================================================================= */

'use strict';

const { consultar } = require('./_db');
const { COLUMNAS_PLAN, resumenPlanDesdeFila } = require('./_plan_cuidado');
const { requerirSesion } = require('./_auth');
const roles = require('../roles.js');

/* Techo del listado. La app no pagina el historial —lo pinta entero—, así
   que sin un límite una base con años de fichas tumbaría el navegador antes
   que el servidor. 2000 filas es generoso para lo que captura un equipo
   básico de salud; si el proyecto crece más allá de eso, el historial
   necesita paginación antes que este número. */
const LIMITE = 2000;

module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const usuario = await requerirSesion(req, res);
  if (!usuario) return;

  /* RN-224.3: el equipo sólo ve sus fichas; el administrador, todas. Quien
     apoya a varios EBS ve las de cada uno. Un usuario asistencial sin
     equipo asignado no ve ninguna. */
  const alcance = roles.alcanceDeLectura(usuario.rol);
  if (!alcance) return res.status(403).json({ error: 'Su rol no permite consultar fichas', codigo: 'sin_permiso' });
  const filtro = alcance === 'todas' ? '' : 'WHERE f.equipo_salud_id = ANY($1::bigint[])';
  const parametros = alcance === 'todas' ? [] : [roles.equiposDelAlcance(usuario)];
  /* RN-228: si la coordinación o el maestro le autorizaron a este usuario
     corregir la ficha (incluido lo registrado en su plan), la fila lo dice
     (permisoPlan) para que el historial habilite Corregir. */
  parametros.push(usuario.id || -1);
  const parametroUsuario = '$' + parametros.length;

  try {
    const resultado = await consultar(`
      SELECT
        f.codigo                  AS codigo_ficha,
        to_char(f.fecha_diligenciamiento, 'YYYY-MM-DD') AS fecha_diligenciamiento,
        f.capturada_en,
        /* Fecha y hora en que se diligenció (la del dispositivo); una ficha
           anterior a la columna usa la hora en que el servidor la recibió. */
        COALESCE(f.diligenciada_en, f.capturada_en) AS diligenciada_en,
        f.fechas_modificacion,
        f.situacion_inminente,
        (SELECT array_agg(s.codigo ORDER BY s.codigo) FROM aps.ficha_situacion_inminente s
          WHERE s.ficha_id = f.id) AS situaciones_inminentes,
        eq.codigo                 AS equipo_codigo,
        f.responsable_id,
        r.nombre_completo         AS responsable_nombre,
        r.numero_id               AS responsable_numero_id,
        h.codigo                  AS hogar_codigo,
        h.nuv,
        h.territorio_codigo       AS territorio,
        h.microterritorio_codigo  AS microterritorio,
        h.division_territorial,
        h.direccion_normalizada   AS direccion,
        v.personas_por_habitacion,
        v.hacinamiento,
        v.hogares_en_vivienda,
        comp.hogares,
        comp.familias,
        comp.personas,
        comp.integrantes_pendientes,
        EXISTS (SELECT 1 FROM aps.permiso_plan pp
                 WHERE pp.ficha_id = f.id AND pp.usuario_id = ${parametroUsuario}
                   AND pp.usado_en IS NULL AND pp.revocado_en IS NULL) AS permiso_plan,
        ${COLUMNAS_PLAN}
      FROM aps.ficha f
      JOIN aps.hogar h        ON h.id = f.hogar_id
      JOIN aps.equipo_salud eq ON eq.id = f.equipo_salud_id
      JOIN aps.funcionario r   ON r.id = f.responsable_id
      LEFT JOIN aps.vivienda v ON v.ficha_id = f.id
      /* Composición de la vivienda en esta visita, para los indicadores de
         Inicio: sólo cuentas, sin un dato personal. Una familia sin hogar
         (fichas anteriores al ítem) cuenta como un hogar propio, igual que
         en el detalle de la ficha. */
      LEFT JOIN LATERAL (
        SELECT count(*) AS familias,
               count(DISTINCT coalesce(ff.hogar_numero::text, 'f' || ff.id)) AS hogares,
               coalesce(sum((SELECT count(*) FROM aps.integrante i
                              WHERE i.familia_ficha_id = ff.id)), 0) AS personas,
               /* RN-051: declarados en el ítem 51 que no estaban en la visita. */
               coalesce(sum(greatest(ff.numero_integrantes - (SELECT count(*) FROM aps.integrante i
                                                               WHERE i.familia_ficha_id = ff.id), 0)), 0)
                 AS integrantes_pendientes
          FROM aps.familia_ficha ff
         WHERE ff.ficha_id = f.id
      ) comp ON true
      ${filtro}
      ORDER BY COALESCE(f.diligenciada_en, f.capturada_en) DESC
      LIMIT ${LIMITE}
    `, parametros);

    /* Los nombres de columna llegan en snake_case porque así los devuelve
       PostgreSQL; el resto de la aplicación —recolectarDatosFormulario,
       renderizarHistorial— habla en camelCase. Se traduce aquí, una sola
       vez, para que el frontend no tenga que saber que esta fila vino de SQL
       y no del formulario. */
    const filas = resultado.rows.map(function (fila) {
      return {
        codigoFicha: fila.codigo_ficha,
        fechaDiligenciamiento: fila.fecha_diligenciamiento,
        fechaRegistro: fila.diligenciada_en,
        recibidaEn: fila.capturada_en,
        fechasModificacion: Array.isArray(fila.fechas_modificacion) ? fila.fechas_modificacion : [],
        /* Ítem 2 es selección múltiple desde el anexo técnico: la lista vive
           en su puente y la columna guarda sólo la opción principal. */
        situacionInminente: Array.isArray(fila.situaciones_inminentes)
          ? fila.situaciones_inminentes
          : (fila.situacion_inminente ? [fila.situacion_inminente] : []),
        equipoSaludId: fila.equipo_codigo,
        responsableId: Number(fila.responsable_id),
        responsableNombre: fila.responsable_nombre,
        /* Ítem 13: el documento de quien la diligenció. El historial busca por
           él («Documento del EBS»); la ficha local lo trae con el mismo nombre. */
        responsableNumeroId: fila.responsable_numero_id,
        /* Códigos que asigna el servidor (08_codigos_vivienda.sql). */
        idHogar: fila.hogar_codigo,
        nuv: fila.nuv === null ? null : 'NUV' + String(fila.nuv).padStart(4, '0'),
        territorio: fila.territorio,
        microterritorio: fila.microterritorio,
        divisionTerritorial: fila.division_territorial,
        direccion: fila.direccion,
        personasPorHabitacion: fila.personas_por_habitacion === null
          ? null : Number(fila.personas_por_habitacion),
        /* La base la guarda boolean; el resto de la app —badgeHacinamiento,
           los filtros del historial— habla en 'si'/'no', como en el formulario. */
        hacinamiento: fila.hacinamiento === null ? null : (fila.hacinamiento ? 'si' : 'no'),
        /* Hogares, familias y personas de la vivienda en esta visita. Va
           aparte y no como hogaresEnVivienda/familias para que nadie tome la
           fila por una ficha completa. count() llega como texto (bigint). */
        /* RN-051: integrantes declarados que no estaban en la visita; el
           historial ofrece «Completar integrantes» mientras haya alguno. */
        integrantesPendientes: Number(fila.integrantes_pendientes) || 0,
        composicion: {
          hogaresDeclarados: fila.hogares_en_vivienda === null ? null : Number(fila.hogares_en_vivienda),
          hogares: Number(fila.hogares),
          familias: Number(fila.familias),
          personas: Number(fila.personas)
        },
        /* RN-220 (plan diferido): el historial distingue las fichas cuyo plan
           de cuidado sigue pendiente. */
        planCuidado: resumenPlanDesdeFila(fila),
        permisoPlan: fila.permiso_plan === true
      };
    });

    res.status(200).json(filas);
  } catch (err) {
    console.error('Error al listar las fichas:', err);
    res.status(500).json({ error: 'Error de servidor', detalles: err.message });
  }
};
