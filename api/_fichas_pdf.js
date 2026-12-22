/* =========================================================================
   Encuesta_APS — Fichas en PDF, en lote (RN-235)
   -------------------------------------------------------------------------
   La lógica de /api/fichas_pdf: qué fichas y qué personas entran con los
   filtros, quién puede llevárselas, cómo se llama cada archivo, y cómo se
   arman los PDF (api/_ficha_pdf.js) dentro del ZIP (api/_zip.js).

   DOS MODOS
     persona   un PDF por integrante, para subirlo a su historia clínica:
               su vivienda, su familia y lo suyo, sin nada propio de los
               demás integrantes (FICHA_IMPRESA.paraUnaPersona). Se llama
               <documento>_<AAAAMMDD>.pdf, con la fecha de la visita en que
               se le caracterizó: la de la ficha o, si llegó en una visita
               posterior (CF002…, RN-051), la de esa visita.
     ficha     un PDF por ficha completa, como la hoja impresa del
               navegador. Se llama con el código de la ficha.

   QUÉ ENTRA
     Las fichas con consentimiento de su alcance (RN-224.3: quien no ve
     todas, sólo las de su EBS y los que apoya) que puede imprimir una a una
     (roles.accesoAFichaCompleta, la misma regla de la impresión suelta).
     Por integrante, las personas cuya fecha de caracterización está en el
     período; por ficha, las fichas con alguna visita en el período.
     Filtros: EBS, territorio, EAPB, quién caracterizó, y un documento o un
     código de ficha. La EAPB es la de cada persona en esa visita (ítem 76),
     agrupada por entidad como el reporte por EAPB de Inicio; por ficha,
     entran las fichas con alguien de esa EAPB. Las opciones de cada filtro
     son las que hay en el período con los demás filtros puestos.

   SEGURIDAD
     - El resumen no trae datos de la población: cuentas y las opciones de
       los filtros (EBS, territorios, EAPB y, para quien ve la productividad
       de todos, los nombres del personal; los demás sólo se ven a sí
       mismos).
     - Antes del primer byte quedan en la auditoría cada persona o ficha
       entregada (aud.acceso_sensible, grupo «impresion_lote») y el lote
       (aud.evento, entidad «fichas_pdf»), en una sola sentencia. Sin
       registro no se entrega.
     - Tope de archivos por descarga y de descargas a la vez: el servidor es
       uno y lo comparten todos. Entre un PDF y otro se cede el turno para
       que las demás peticiones no esperen.
   ========================================================================= */

'use strict';

const vm = require('vm');
const roles = require('../roles.js');
const CRUCE = require('../cruce.js');
const FICHA_IMPRESA = require('../imprimir_ficha.js');
const { crearTraductorDeRespuestas } = require('../respuestas_ficha.js');
const { CAMPOS_FICHA } = require('./_campos_ficha');
const { obtenerMotor } = require('./_validacion');
const { sinCodigoDeRegla } = require('./_excel_fichas');
const { leerFichasCompletas, nombresDeAcciones } = require('./_ficha_completa');
const { identificadoresSispro } = require('./_reporte_sispro');
const { fichaEnPdf } = require('./_ficha_pdf');
const { crearZip } = require('./_zip');
const { entidadDeEapb } = require('./_poblacion_capitada');

const MAX_DIAS = 366;
/* Por descarga: unos 40 KB por PDF de integrante, ~80 MB y alrededor de un
   minuto de trabajo en el tope. Un período mayor se divide. */
const MAX_ARCHIVOS = 2000;
/* Fichas que se leen de la base de una vez mientras se generan. */
const LOTE = 20;
const MAX_DESCARGAS_A_LA_VEZ = 2;
const GRUPO_AUDITORIA = 'impresion_lote';
const MODOS = ['persona', 'ficha'];
const FORMATOS = ['resumen', 'pdf'];
const CODIGO = /^[A-Za-z0-9_-]{1,20}$/;
const ID = /^[1-9]\d{0,17}$/;
/* La clave de una EAPB (entidadDeEapb): su código en la lista o su NIT. */
const CLAVE_EAPB = /^[A-Za-z0-9_]{1,30}$/;
const BUSQUEDA = /^[A-Za-z0-9 .-]{1,60}$/;
/* El resumen se pide a cada cambio de filtro: lo del período se guarda un
   minuto por usuario. La descarga siempre vuelve a leer. */
const VIGENCIA_SELECCION_MS = 60 * 1000;
const MAX_SELECCIONES_GUARDADAS = 30;

/* ---------------------------------------------------------
   1. El pedido
   --------------------------------------------------------- */

/* Fecha real AAAA-MM-DD: 2026-02-30 no pasa. */
function fechaValida(texto) {
  if (typeof texto !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return null;
  const fecha = new Date(texto + 'T00:00:00Z');
  if (Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== texto) return null;
  return fecha;
}

function textoDe(valor) {
  return valor === undefined || valor === null ? '' : String(valor).trim();
}

function validarPedido(cuerpo) {
  const datos = cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo) ? cuerpo : {};
  const desde = fechaValida(datos.desde);
  const hasta = fechaValida(datos.hasta);
  if (!desde || !hasta) return { error: 'Indique las fechas del período en formato AAAA-MM-DD.' };
  if (desde > hasta) return { error: 'La fecha inicial es posterior a la final.' };
  if ((hasta - desde) / 86400000 >= MAX_DIAS) return { error: 'El período no puede superar un año.' };

  const formato = datos.formato === undefined ? 'resumen' : datos.formato;
  if (FORMATOS.indexOf(formato) === -1) return { error: 'Formato no reconocido.' };
  const modo = datos.modo === undefined ? 'persona' : datos.modo;
  if (MODOS.indexOf(modo) === -1) return { error: 'Indique si quiere un PDF por integrante o uno por ficha.' };

  const ebs = textoDe(datos.ebs);
  const territorio = textoDe(datos.territorio);
  const eapb = textoDe(datos.eapb);
  const responsable = textoDe(datos.responsable);
  const buscar = textoDe(datos.buscar);
  if (ebs && !CODIGO.test(ebs)) return { error: 'El EBS no es válido.' };
  if (territorio && !CODIGO.test(territorio)) return { error: 'El territorio no es válido.' };
  if (eapb && !CLAVE_EAPB.test(eapb)) return { error: 'La EAPB no es válida.' };
  if (responsable && !ID.test(responsable)) return { error: 'La persona que caracterizó no es válida.' };
  if (buscar && !BUSQUEDA.test(buscar)) return { error: 'Escriba un número de documento o un código de ficha.' };
  /* Un documento (con o sin puntos) o un código de ficha (lleva guiones). */
  const documento = buscar ? CRUCE.documentoDeCruce(buscar) : null;
  if (buscar && !documento && buscar.indexOf('-') === -1) {
    return { error: 'El documento debe tener entre 5 y 20 letras o números.' };
  }

  return {
    desde: datos.desde, hasta: datos.hasta, formato: formato, modo: modo,
    ebs: ebs, territorio: territorio, eapb: eapb, responsable: responsable,
    buscar: buscar ? { codigo: buscar.replace(/\s+/g, '').toUpperCase(), documento: documento } : null
  };
}

/* ---------------------------------------------------------
   2. Qué fichas y personas hay en el período
   --------------------------------------------------------- */

/* Las fichas de su alcance con alguna visita en el período, con lo que hace
   falta para decidir si puede imprimirlas: es lo de buscarFicha en
   api/ficha_completa.js, para muchas. Las visitas después de la primera
   (RN-051) traen su fecha y quién la hizo. */
const SQL_FICHAS = `
  SELECT f.id, f.codigo, f.equipo_salud_id, f.responsable_id,
         to_char(f.fecha_diligenciamiento, 'YYYY-MM-DD') AS fecha,
         eq.codigo AS equipo, h.territorio_codigo AS territorio,
         ARRAY(SELECT pp.usuario_id FROM aps.permiso_plan pp
                WHERE pp.ficha_id = f.id AND pp.usado_en IS NULL AND pp.revocado_en IS NULL) AS autorizados,
         COALESCE((SELECT json_agg(json_build_object('numero', v.numero, 'fecha', to_char(v.fecha, 'YYYY-MM-DD'),
                                                     'responsable', v.responsable_id::text) ORDER BY v.numero)
                     FROM aps.visita_ficha v WHERE v.ficha_id = f.id), '[]'::json) AS visitas
    FROM aps.ficha f
    JOIN aps.equipo_salud eq ON eq.id = f.equipo_salud_id
    JOIN aps.hogar h         ON h.id = f.hogar_id
   WHERE f.consentimiento
     AND ($3::bigint[] IS NULL OR f.equipo_salud_id = ANY($3::bigint[]))
     AND NOT EXISTS (SELECT 1 FROM aps.ficha n WHERE n.ficha_reemplazada_id = f.id)
     AND (f.fecha_diligenciamiento BETWEEN $1 AND $2
          OR EXISTS (SELECT 1 FROM aps.visita_ficha v WHERE v.ficha_id = f.id AND v.fecha BETWEEN $1 AND $2))
   ORDER BY f.fecha_diligenciamiento, f.id
`;

/* Los integrantes de esas fichas. `posicion` es su lugar en la ficha leída
   (familias por consecutivo, integrantes por orden: el mismo orden de
   api/_ficha_completa.js), que es su lugar en modelo.personas. Su EAPB, por
   NIT como la cuenta el reporte por EAPB (api/_poblacion_capitada.js). */
const SQL_PERSONAS = `
  SELECT ff.ficha_id, i.id AS integrante_id, p.numero_id,
         COALESCE(i.visita_numero, 1) AS visita,
         CASE WHEN i.eapb_codigo IS NULL THEN NULL ELSE COALESCE(e.nit, i.eapb_codigo) END AS eapb_nit,
         e.nombre AS eapb_nombre,
         row_number() OVER (PARTITION BY ff.ficha_id ORDER BY fa.consecutivo, ff.id, i.orden, i.id) AS posicion
    FROM aps.integrante i
    JOIN aps.familia_ficha ff ON ff.id = i.familia_ficha_id
    JOIN aps.familia fa       ON fa.id = ff.familia_id
    JOIN aps.persona p        ON p.id = i.persona_id
    LEFT JOIN cat.eapb e      ON e.codigo = i.eapb_codigo
   WHERE ff.ficha_id = ANY($1::bigint[])
   ORDER BY ff.ficha_id, posicion
`;

/* null si no tiene EBS que consultar (y no ve todas). */
function equiposDeConsulta(usuario) {
  if (roles.alcanceDeLectura(usuario.rol) === 'todas') return { todas: true, equipos: null };
  return { todas: false, equipos: roles.equiposDelAlcance(usuario) };
}

async function seleccionar(pool, pedido, usuario) {
  const alcance = equiposDeConsulta(usuario);
  if (!alcance.todas && alcance.equipos.length === 0) return { sinEquipo: true };

  const filas = (await pool.query(SQL_FICHAS, [pedido.desde, pedido.hasta, alcance.equipos])).rows;
  const fichas = [];
  const ajenas = [];
  filas.forEach(function (f) {
    const ficha = {
      id: String(f.id),
      codigo: f.codigo,
      fecha: f.fecha,
      equipo: f.equipo,
      territorio: f.territorio || null,
      /* La primera visita es la ficha misma. */
      visitas: [{ numero: 1, fecha: f.fecha, responsable: String(f.responsable_id) }]
        .concat((Array.isArray(f.visitas) ? f.visitas : []).map(function (v) {
          return { numero: Number(v.numero), fecha: v.fecha, responsable: String(v.responsable) };
        })),
      personas: []
    };
    const acceso = roles.accesoAFichaCompleta(usuario, {
      equipoSaludId: Number(f.equipo_salud_id), responsableId: Number(f.responsable_id), autorizados: f.autorizados
    });
    if (acceso.decision === 'si') fichas.push(ficha);
    else if (acceso.decision === 'sin_permiso') ajenas.push(ficha);
  });

  if (fichas.length > 0) {
    const porId = new Map(fichas.map(function (f) { return [f.id, f]; }));
    (await pool.query(SQL_PERSONAS, [fichas.map(function (f) { return f.id; })])).rows.forEach(function (p) {
      const ficha = porId.get(String(p.ficha_id));
      if (!ficha) return;
      /* Su visita: la ficha, o la posterior en que llegó (si no aparece,
         la ficha, como en imprimir_ficha.js). */
      const numero = Number(p.visita) > 1 ? Number(p.visita) : 1;
      const visita = ficha.visitas.find(function (v) { return v.numero === numero; }) || ficha.visitas[0];
      const eapb = entidadDeEapb(p.eapb_nit, p.eapb_nombre);
      ficha.personas.push({
        integranteId: String(p.integrante_id),
        posicion: Number(p.posicion),
        numeroId: p.numero_id === null || p.numero_id === undefined ? '' : String(p.numero_id),
        documento: CRUCE.documentoDeCruce(p.numero_id),
        fecha: visita.fecha,
        caracterizo: visita.responsable,
        eapb: eapb.clave,
        eapbNombre: eapb.nombre
      });
    });
  }
  return { fichas: fichas, ajenas: ajenas };
}

/* Lo del período se guarda un minuto por usuario para el resumen: cambiar
   un filtro no vuelve a leer la base. */
const guardadas = new Map();

async function seleccionGuardada(pool, pedido, usuario) {
  /* Todo lo de la cuenta que cambia qué fichas ve y cuáles imprime. */
  const clave = [usuario.id, usuario.rol, usuario.funcionarioId, roles.equiposDelAlcance(usuario).join(','),
    pedido.desde, pedido.hasta].join('|');
  const ahora = Date.now();
  const previa = guardadas.get(clave);
  if (previa && ahora - previa.en < VIGENCIA_SELECCION_MS) return previa.seleccion;
  const seleccion = await seleccionar(pool, pedido, usuario);
  guardadas.delete(clave);
  guardadas.set(clave, { en: ahora, seleccion: seleccion });
  guardadas.forEach(function (g, k) { if (ahora - g.en >= VIGENCIA_SELECCION_MS) guardadas.delete(k); });
  while (guardadas.size > MAX_SELECCIONES_GUARDADAS) guardadas.delete(guardadas.keys().next().value);
  return seleccion;
}

/* ---------------------------------------------------------
   3. Filtros
   --------------------------------------------------------- */

function enPeriodo(pedido, fecha) {
  return typeof fecha === 'string' && fecha >= pedido.desde && fecha <= pedido.hasta;
}

function unicos(lista) {
  return lista.filter(function (x, i) { return lista.indexOf(x) === i; });
}

/* Lo que sería un archivo, antes de los filtros: cada persona caracterizada
   en el período, o cada ficha con alguna visita en el período. `responsables`
   son quienes caracterizaron lo que entra; `documentos`, para la búsqueda;
   `eapbs`, las de sus personas. */
function elementos(seleccion, pedido) {
  if (pedido.modo === 'persona') {
    const items = [];
    seleccion.fichas.forEach(function (ficha) {
      ficha.personas.forEach(function (persona) {
        if (!enPeriodo(pedido, persona.fecha)) return;
        items.push({
          ficha: ficha, personas: [persona], responsables: [persona.caracterizo],
          documentos: [persona.documento], eapbs: [persona.eapb]
        });
      });
    });
    return items;
  }
  return seleccion.fichas.map(function (ficha) {
    const visitas = ficha.visitas.filter(function (v) { return enPeriodo(pedido, v.fecha); });
    if (visitas.length === 0) return null;
    return {
      ficha: ficha,
      personas: ficha.personas,
      responsables: unicos(visitas.map(function (v) { return v.responsable; })),
      documentos: ficha.personas.map(function (p) { return p.documento; }),
      eapbs: unicos(ficha.personas.map(function (p) { return p.eapb; }))
    };
  }).filter(Boolean);
}

/* `omitir`: el filtro cuyas opciones se están calculando. */
function pasa(item, pedido, omitir) {
  if (omitir !== 'ebs' && pedido.ebs && item.ficha.equipo !== pedido.ebs) return false;
  if (omitir !== 'territorio' && pedido.territorio && item.ficha.territorio !== pedido.territorio) return false;
  if (omitir !== 'eapb' && pedido.eapb && item.eapbs.indexOf(pedido.eapb) === -1) return false;
  if (omitir !== 'responsable' && pedido.responsable && item.responsables.indexOf(pedido.responsable) === -1) return false;
  if (pedido.buscar) {
    const porCodigo = String(item.ficha.codigo || '').toUpperCase() === pedido.buscar.codigo;
    const porDocumento = pedido.buscar.documento !== null && item.documentos.indexOf(pedido.buscar.documento) !== -1;
    if (!porCodigo && !porDocumento) return false;
  }
  return true;
}

function elegir(seleccion, pedido) {
  return elementos(seleccion, pedido).filter(function (item) { return pasa(item, pedido, null); });
}

const comparar = new Intl.Collator('es', { numeric: true, sensitivity: 'base' }).compare;

/* Quien no ve la productividad de todos (personal asistencial) no recibe
   los nombres de sus compañeros: sólo puede elegirse a sí mismo. */
async function opcionesDe(pool, items, pedido, usuario) {
  const ebs = new Set();
  const territorios = new Set();
  const eapbs = new Map();
  const responsables = new Set();
  items.forEach(function (item) {
    if (pasa(item, pedido, 'ebs')) ebs.add(item.ficha.equipo);
    if (item.ficha.territorio && pasa(item, pedido, 'territorio')) territorios.add(item.ficha.territorio);
    if (pasa(item, pedido, 'eapb')) item.personas.forEach(function (p) { eapbs.set(p.eapb, p.eapbNombre); });
    if (pasa(item, pedido, 'responsable')) item.responsables.forEach(function (r) { responsables.add(r); });
  });
  const veATodos = roles.puede(usuario.rol, 'productividad.ver');
  const propios = Array.from(responsables).filter(function (id) {
    return veATodos || id === String(usuario.funcionarioId);
  });

  const [nombresTerritorio, nombresPersonal] = await Promise.all([
    territorios.size === 0 ? { rows: [] } : pool.query(
      'SELECT codigo, nombre FROM cat.territorio WHERE codigo = ANY($1::text[])', [Array.from(territorios)]),
    propios.length === 0 ? { rows: [] } : pool.query(
      'SELECT id, nombre_completo FROM aps.funcionario WHERE id = ANY($1::bigint[])', [propios])
  ]);
  const territorio = new Map(nombresTerritorio.rows.map(function (t) { return [t.codigo, t.nombre]; }));
  const persona = new Map(nombresPersonal.rows.map(function (f) { return [String(f.id), f.nombre_completo]; }));

  return {
    ebs: Array.from(ebs).sort(comparar),
    territorios: Array.from(territorios).sort(comparar).map(function (codigo) {
      return { codigo: codigo, nombre: territorio.get(codigo) || null };
    }),
    /* Por nombre, y «Sin afiliación» al final, como en el reporte por EAPB. */
    eapbs: Array.from(eapbs, function (par) { return { clave: par[0], nombre: par[1] }; }).sort(function (a, b) {
      return (a.clave === 'SIN_AFILIACION') - (b.clave === 'SIN_AFILIACION') || comparar(a.nombre, b.nombre);
    }),
    responsables: propios.map(function (id) { return { id: id, nombre: persona.get(id) || 'Sin nombre' }; })
      .sort(function (a, b) { return comparar(a.nombre, b.nombre); })
  };
}

/* ---------------------------------------------------------
   4. Nombres de los archivos
   --------------------------------------------------------- */

/* Sólo letras sin tilde, números y guiones: el nombre viaja en una cabecera
   HTTP y se guarda en cualquier sistema de archivos. */
function seguro(texto) {
  return String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9-]/g, '');
}

function fechaCompacta(fechaIso) {
  return /^\d{4}-\d{2}-\d{2}$/.test(fechaIso || '') ? fechaIso.replace(/-/g, '') : 'SIN-FECHA';
}

/* <documento>_<AAAAMMDD>: lo que pidió la E.S.E. para la historia clínica.
   Sin número de documento, el código de la ficha y su lugar en ella. */
function nombreDePersona(ficha, persona) {
  const documento = seguro(persona.numeroId);
  return (documento || 'SIN-DOCUMENTO_' + seguro(ficha.codigo) + '_I' + persona.posicion) + '_' + fechaCompacta(persona.fecha);
}

function nombreDeFicha(ficha) {
  return seguro(ficha.codigo) || 'FICHA-' + ficha.id;
}

/* La misma persona dos veces el mismo día (dos fichas): _2, _3… */
function nombreUnico(base, usados) {
  let nombre = base + '.pdf';
  for (let n = 2; usados.has(nombre.toUpperCase()); n++) nombre = base + '_' + n + '.pdf';
  usados.add(nombre.toUpperCase());
  return nombre;
}

function nombreDelLote(pedido) {
  return ['Fichas_PDF', pedido.modo === 'persona' ? 'por_integrante' : 'completas',
    fechaCompacta(pedido.desde), fechaCompacta(pedido.hasta)]
    .concat(pedido.ebs ? [seguro(pedido.ebs)] : [])
    .concat(pedido.territorio ? [seguro(pedido.territorio)] : [])
    .concat(pedido.eapb ? [seguro(pedido.eapb.replace(/_/g, '-'))] : [])
    .join('_') + '.zip';
}

/* ---------------------------------------------------------
   5. El resumen
   --------------------------------------------------------- */

function cuentas(pedido, elegidos) {
  return {
    archivos: elegidos.length,
    fichas: new Set(elegidos.map(function (i) { return i.ficha.id; })).size,
    personas: pedido.modo === 'persona' ? elegidos.length
      : elegidos.reduce(function (n, i) { return n + i.personas.length; }, 0),
    sinDocumento: pedido.modo === 'persona'
      ? elegidos.filter(function (i) { return !seguro(i.personas[0].numeroId); }).length : 0
  };
}

async function resumir(pool, pedido, usuario) {
  const seleccion = await seleccionGuardada(pool, pedido, usuario);
  if (seleccion.sinEquipo) return { sinEquipo: true };
  const items = elementos(seleccion, pedido);
  const elegidos = items.filter(function (item) { return pasa(item, pedido, null); });

  /* Las del período que no puede imprimir (las diligenció otra persona de
     su EBS): se cuentan, sin decir cuáles. Con una búsqueda o un filtro por
     persona o por EAPB no vienen al caso (de ésas no se leen las personas). */
  const ajenas = pedido.buscar || pedido.responsable || pedido.eapb ? 0 : seleccion.ajenas.filter(function (f) {
    return f.visitas.some(function (v) { return enPeriodo(pedido, v.fecha); }) &&
      (!pedido.ebs || f.equipo === pedido.ebs) && (!pedido.territorio || f.territorio === pedido.territorio);
  }).length;

  return Object.assign({
    modo: pedido.modo, desde: pedido.desde, hasta: pedido.hasta,
    ajenas: ajenas,
    maximo: MAX_ARCHIVOS,
    nombreArchivo: elegidos.length > 1 ? nombreDelLote(pedido) : null,
    opciones: await opcionesDe(pool, items, pedido, usuario)
  }, cuentas(pedido, elegidos));
}

/* ---------------------------------------------------------
   6. Auditoría
   --------------------------------------------------------- */

/* Una fila por persona (o por ficha) y el evento del lote, en una sola
   sentencia: o queda todo o no queda nada, y sin registro no se entrega. */
async function registrar(pool, usuario, pedido, elegidos, nombreArchivo) {
  const fichas = [];
  const integrantes = [];
  elegidos.forEach(function (item) {
    fichas.push(item.ficha.id);
    integrantes.push(pedido.modo === 'persona' ? item.personas[0].integranteId : null);
  });
  const detalle = Object.assign({
    archivo: nombreArchivo, modo: pedido.modo, desde: pedido.desde, hasta: pedido.hasta,
    filtros: {
      ebs: pedido.ebs || null, territorio: pedido.territorio || null, eapb: pedido.eapb || null,
      responsable: pedido.responsable || null, busqueda: Boolean(pedido.buscar)
    }
  }, cuentas(pedido, elegidos));

  const r = (await pool.query(`
    WITH accesos AS (
      INSERT INTO aud.acceso_sensible (ficha_id, integrante_id, funcionario_id, grupo_dato)
      SELECT t.ficha, t.integrante, $3, $4 FROM unnest($1::bigint[], $2::bigint[]) AS t(ficha, integrante)
      RETURNING 1
    ), evento AS (
      INSERT INTO aud.evento (entidad, tipo, campo, valor_nuevo, funcionario_id)
      VALUES ('fichas_pdf', 'consulta_sensible', $5, $6, $3)
      RETURNING id
    )
    SELECT (SELECT count(*) FROM accesos)::int AS accesos, (SELECT count(*) FROM evento)::int AS eventos
  `, [fichas, integrantes, usuario.funcionarioId, GRUPO_AUDITORIA,
    pedido.modo === 'persona' ? 'pdf_por_integrante' : 'pdf_por_ficha', JSON.stringify(detalle)])).rows[0];

  if (!r || Number(r.accesos) !== elegidos.length || Number(r.eventos) !== 1) {
    throw new Error('La auditoría de la descarga no quedó completa.');
  }
}

/* ---------------------------------------------------------
   7. Los PDF
   --------------------------------------------------------- */

let impresora = null;

/* El motor de reglas y el traductor de respuestas, como los usa la hoja
   impresa del navegador (opcionesDeImpresion en imprimir_ficha.js). */
function paraImprimir() {
  if (impresora) return impresora;
  const motor = obtenerMotor();
  /* Sólo nombres de catálogo: nunca se evalúa otra cosa en el motor. */
  const catalogo = function (nombre) {
    if (!/^CAT_[A-Z0-9_]+$/.test(String(nombre))) return null;
    try { return vm.runInContext(nombre, motor); } catch (error) { return (motor.CATALOGOS_ANEXO || {})[nombre] || null; }
  };
  impresora = {
    motor: Object.assign(Object.create(motor), { sinCodigoDeRegla: sinCodigoDeRegla }),
    traductor: crearTraductorDeRespuestas(motor, catalogo)
  };
  return impresora;
}

async function leerSubregion(pool) {
  const fila = (await pool.query("SELECT valor FROM cat.parametro WHERE clave = 'subregion_sispro'")).rows[0];
  return fila && /^\d{3}$/.test(String(fila.valor)) ? String(fila.valor) : null;
}

/* Un lote de fichas con lo que la hoja necesita además de la ficha: lo
   mismo que arma /api/ficha_completa al imprimir una (RN-232). */
async function leerLote(pool, ids, subregion) {
  const [leidas, responsables, visitas, antecedentes] = await Promise.all([
    leerFichasCompletas(pool, ids),
    pool.query(`
      SELECT f.id, r.nombre_completo FROM aps.ficha f
        JOIN aps.funcionario r ON r.id = f.responsable_id
       WHERE f.id = ANY($1::bigint[])
    `, [ids]),
    pool.query(`
      SELECT v.ficha_id, v.numero, to_char(v.fecha, 'YYYY-MM-DD') AS fecha, v.integrantes, r.nombre_completo
        FROM aps.visita_ficha v
        JOIN aps.funcionario r ON r.id = v.responsable_id
       WHERE v.ficha_id = ANY($1::bigint[])
       ORDER BY v.ficha_id, v.numero
    `, [ids]),
    pool.query(`
      SELECT ff.ficha_id, fa.codigo, a.origen, a.referencia, to_char(a.fecha, 'YYYY-MM-DD') AS fecha, a.ebs
        FROM aps.familia_antecedente a
        JOIN aps.familia_ficha ff ON ff.id = a.familia_ficha_id
        JOIN aps.familia fa       ON fa.id = ff.familia_id
       WHERE ff.ficha_id = ANY($1::bigint[])
       ORDER BY a.fecha, a.referencia
    `, [ids])
  ]);
  const acciones = await nombresDeAcciones(pool, leidas);

  const responsableDe = new Map(responsables.rows.map(function (r) { return [String(r.id), r.nombre_completo]; }));
  const visitasDe = new Map();
  visitas.rows.forEach(function (v) {
    const clave = String(v.ficha_id);
    if (!visitasDe.has(clave)) visitasDe.set(clave, []);
    visitasDe.get(clave).push({ numero: Number(v.numero), fecha: v.fecha, integrantes: Number(v.integrantes) || 0, responsable: v.nombre_completo });
  });
  const antecedentesDe = new Map();
  antecedentes.rows.forEach(function (a) {
    const clave = String(a.ficha_id);
    if (!antecedentesDe.has(clave)) antecedentesDe.set(clave, {});
    const porFamilia = antecedentesDe.get(clave);
    (porFamilia[a.codigo] = porFamilia[a.codigo] || []).push({ origen: a.origen, referencia: a.referencia, fecha: a.fecha, ebs: a.ebs });
  });

  const porId = new Map();
  leidas.forEach(function (leida) {
    const clave = String(leida.id);
    porId.set(clave, {
      encuesta: leida.encuesta,
      impresion: {
        estado: leida.meta.estado,
        personasPorHabitacion: leida.meta.personasPorHabitacion,
        hacinamiento: leida.meta.hacinamiento,
        responsable: responsableDe.get(clave) || null,
        visitas: visitasDe.get(clave) || [],
        antecedentes: antecedentesDe.get(clave) || {},
        acciones: acciones,
        codigosPlano: identificadoresSispro(leida.encuesta, leida.meta, { subregion: subregion })
      }
    });
  });
  return porId;
}

/* Su lugar en la hoja: el de la base, comprobado con el documento. Si la
   ficha cambió entre la consulta y la lectura, se busca por el documento. */
function indiceEnElModelo(modelo, persona) {
  const documentoDe = function (p) { return CRUCE.documentoDeCruce(p && p.integrante ? p.integrante.numeroId : null); };
  const indice = persona.posicion - 1;
  const enSuLugar = modelo.personas[indice];
  if (enSuLugar && documentoDe(enSuLugar) === persona.documento) return indice;
  if (persona.documento) {
    return modelo.personas.findIndex(function (p) { return documentoDe(p) === persona.documento; });
  }
  return -1;
}

const ceder = function () { return new Promise(function (listo) { setImmediate(listo); }); };

/* Arma los PDF de los elegidos, en orden, y entrega cada uno a
   `alArchivo(nombre, contenido)`. Lo que no se pudo armar no detiene el
   lote: se devuelve en `fallidos` (códigos de ficha, sin datos de personas). */
async function generar(pool, opciones) {
  const pedido = opciones.pedido;
  const ahora = opciones.ahora;
  const cancelado = opciones.cancelado || function () { return false; };
  const { motor, traductor } = paraImprimir();
  const subregion = await leerSubregion(pool);

  const grupos = [];
  const deFicha = new Map();
  opciones.elegidos.forEach(function (item) {
    let grupo = deFicha.get(item.ficha.id);
    if (!grupo) {
      grupo = { ficha: item.ficha, personas: [] };
      deFicha.set(item.ficha.id, grupo);
      grupos.push(grupo);
    }
    if (pedido.modo === 'persona') grupo.personas.push(item.personas[0]);
  });

  const usados = new Set();
  const fallidos = [];
  let generados = 0;
  const fallo = function (ficha, persona, error) {
    console.error('Fichas en PDF: no se armó la ficha ' + ficha.id + (persona ? ' (integrante ' + persona.integranteId + ')' : '') +
      ': ' + (error && error.message ? error.message : error));
    fallidos.push({ codigo: ficha.codigo, posicion: persona ? persona.posicion : null });
  };

  for (let i = 0; i < grupos.length; i += LOTE) {
    if (cancelado()) break;
    const lote = grupos.slice(i, i + LOTE);
    const leidas = await leerLote(pool, lote.map(function (g) { return g.ficha.id; }), subregion);

    for (const grupo of lote) {
      if (cancelado()) break;
      const leida = leidas.get(grupo.ficha.id);
      let modelo;
      try {
        if (!leida) throw new Error('la ficha ya no está en la base');
        modelo = FICHA_IMPRESA.armar(leida.encuesta, {
          motor: motor, traductor: traductor, campos: CAMPOS_FICHA, impresion: leida.impresion,
          copia: null, ahora: ahora, impresaPor: opciones.impresaPor
        });
      } catch (error) {
        if (pedido.modo === 'persona') grupo.personas.forEach(function (p) { fallo(grupo.ficha, p, error); });
        else fallo(grupo.ficha, null, error);
        continue;
      }

      if (pedido.modo === 'ficha') {
        let pdf;
        try { pdf = fichaEnPdf(modelo, { ahora: ahora }); } catch (error) { fallo(grupo.ficha, null, error); continue; }
        await opciones.alArchivo(nombreUnico(nombreDeFicha(grupo.ficha), usados), pdf);
        generados++;
        await ceder();
        continue;
      }

      for (const persona of grupo.personas) {
        if (cancelado()) break;
        let pdf;
        try {
          const indice = indiceEnElModelo(modelo, persona);
          if (indice < 0) throw new Error('la persona ya no está en la ficha');
          pdf = fichaEnPdf(FICHA_IMPRESA.paraUnaPersona(modelo, indice), { ahora: ahora });
        } catch (error) {
          fallo(grupo.ficha, persona, error);
          continue;
        }
        await opciones.alArchivo(nombreUnico(nombreDePersona(grupo.ficha, persona), usados), pdf);
        generados++;
        await ceder();
      }
    }
  }
  return { generados: generados, fallidos: fallidos };
}

function textoDeFallidos(fallidos) {
  return ['No se pudieron convertir a PDF. Imprímalas una a una desde el Historial o avise a soporte.', '']
    .concat(fallidos.map(function (f) { return f.codigo + (f.posicion ? ' · integrante ' + f.posicion : ''); }))
    .join('\r\n') + '\r\n';
}

/* ---------------------------------------------------------
   8. La entrega
   --------------------------------------------------------- */

const enCurso = { total: 0, usuarios: new Set() };

/* res.write con contrapresión: espera a que el navegador reciba antes de
   seguir generando. Si quien descarga se va, deja de generar. */
function escritorDe(res) {
  let cerrado = false;
  res.on('close', function () { cerrado = true; });
  return {
    cerrado: function () { return cerrado || res.destroyed; },
    escribir: function (datos) {
      if (cerrado || res.destroyed) return Promise.reject(new Error('Quien descargaba cerró la conexión.'));
      if (res.write(datos)) return Promise.resolve();
      return new Promise(function (seguir, fallar) {
        const alDrenar = function () { limpiar(); seguir(); };
        const alCerrar = function () { limpiar(); fallar(new Error('Quien descargaba cerró la conexión.')); };
        function limpiar() { res.removeListener('drain', alDrenar); res.removeListener('close', alCerrar); }
        res.once('drain', alDrenar);
        res.once('close', alCerrar);
      });
    }
  };
}

function cabecerasDeArchivo(res, tipo, nombre, archivos) {
  res.statusCode = 200;
  res.setHeader('Content-Type', tipo);
  res.setHeader('Content-Disposition', 'attachment; filename="' + nombre + '"');
  res.setHeader('X-Nombre-Archivo', nombre);
  res.setHeader('X-Archivos', String(archivos));
}

const SIN_EQUIPO = 'Su cuenta no tiene un EBS asignado. Pida a la coordinación que se lo asigne.';

async function entregar(pool, res, pedido, usuario) {
  const seleccion = await seleccionar(pool, pedido, usuario);
  if (seleccion.sinEquipo) return res.status(403).json({ error: SIN_EQUIPO, codigo: 'sin_equipo' });
  const elegidos = elegir(seleccion, pedido);
  if (elegidos.length === 0) {
    return res.status(404).json({ error: 'No hay fichas que pueda imprimir con esos filtros en el período.' });
  }
  if (elegidos.length > MAX_ARCHIVOS) {
    return res.status(400).json({
      error: 'Son ' + elegidos.length + ' archivos y una descarga admite hasta ' + MAX_ARCHIVOS +
        '. Acote el período o filtre por EBS o territorio.', codigo: 'tope'
    });
  }

  const quien = String(usuario.id);
  if (enCurso.usuarios.has(quien)) {
    return res.status(429).json({ error: 'Ya tiene una descarga de fichas en PDF en curso. Espere a que termine.', codigo: 'en_curso' });
  }
  if (enCurso.total >= MAX_DESCARGAS_A_LA_VEZ) {
    return res.status(429).json({ error: 'Hay otras descargas de fichas en PDF en curso. Intente de nuevo en unos minutos.', codigo: 'ocupado' });
  }
  enCurso.usuarios.add(quien);
  enCurso.total++;

  try {
    const unSolo = elegidos.length === 1;
    const nombreLote = unSolo ? null : nombreDelLote(pedido);
    await registrar(pool, usuario, pedido, elegidos, nombreLote || 'un PDF');

    const ahora = new Date();
    const base = {
      pedido: pedido, elegidos: elegidos, ahora: ahora,
      impresaPor: usuario.nombre || usuario.documento || null
    };

    /* Un solo archivo (una persona buscada por su documento, por ejemplo):
       el PDF mismo, sin ZIP. */
    if (unSolo) {
      const listos = [];
      await generar(pool, Object.assign({}, base, {
        alArchivo: function (nombre, contenido) { listos.push({ nombre: nombre, contenido: contenido }); }
      }));
      if (listos.length === 0) return res.status(500).json({ error: 'No fue posible convertir la ficha a PDF.' });
      cabecerasDeArchivo(res, 'application/pdf', listos[0].nombre, 1);
      res.setHeader('Content-Length', String(listos[0].contenido.length));
      return res.end(listos[0].contenido);
    }

    cabecerasDeArchivo(res, 'application/zip', nombreLote, elegidos.length);
    const salida = escritorDe(res);
    const zip = crearZip(salida.escribir, { fecha: ahora });
    const resultado = await generar(pool, Object.assign({}, base, { alArchivo: zip.agregar, cancelado: salida.cerrado }));
    if (salida.cerrado()) return undefined;
    if (resultado.fallidos.length > 0) {
      await zip.agregar('NO_GENERADOS.txt', Buffer.from(textoDeFallidos(resultado.fallidos), 'utf8'));
    }
    await zip.terminar();
    return res.end();
  } finally {
    enCurso.usuarios.delete(quien);
    enCurso.total--;
  }
}

module.exports = {
  validarPedido, resumir, entregar, SIN_EQUIPO,
  /* Para las pruebas. */
  MAX_ARCHIVOS, seleccionar, elegir, elementos, pasa, nombreDePersona, nombreDeFicha, nombreUnico, nombreDelLote,
  generar, indiceEnElModelo, enCurso
};
