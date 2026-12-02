/* =========================================================================
   Encuesta_APS — /api/ficha_completa
   -------------------------------------------------------------------------
   GET  ?codigo=…
   La ficha entera —familias, integrantes, selección múltiple y planes— para
   devolverla al formulario y corregirla, o evolucionar su plan, desde
   cualquier dispositivo. Antes «Corregir» sólo funcionaba con fichas
   guardadas en el propio navegador.

   Trae todo, datos sensibles incluidos (violencias, salud mental), así que:
     - sólo la recibe quien puede volver a guardar esa ficha: quien la
       corrige por su rol, quien evoluciona su plan (roles.puedeEvolucionar)
       o quien tiene una autorización vigente sobre ella (RN-228). Es la misma
       regla que aplica guardar_encuesta.js;
     - fuera del alcance de lectura responde 404, como obtener_ficha: no se
       confirma que el código exista;
     - la consulta queda en aud.acceso_sensible (RN-224.2).
   La respuesta dice si la ficha se puede corregir (`corregible`) y si lo
   registrado en su plan se puede cambiar (`planRegistradoEditable`); el
   formulario lo usa para abrirla en el modo que corresponde. Quien decide
   al guardar es guardar_encuesta.js.

   POST {accion: 'imprimir', codigo}
   La misma ficha, para la hoja impresa o en PDF (RN-232, imprimir_ficha.js),
   con lo que el formulario no guarda: el nombre de quien la diligenció, las
   visitas, las caracterizaciones anteriores y el nombre de cada acción del
   plan. La recibe exactamente quien recibe el GET. Va por POST porque deja
   una copia fuera de la aplicación: el código no viaja en la dirección y la
   petición lleva la marca anti-CSRF. Queda en aud.acceso_sensible con su
   propio grupo («impresion»): así se distingue de abrirla para corregirla.

   POST {accion: 'eliminar', codigo, motivo}
   Sólo el usuario maestro (ficha.eliminar) elimina una ficha de la base, con
   motivo. Se borran la ficha y lo que cuelga de ella —familias de la visita,
   integrantes, planes, alertas, autorizaciones— en una transacción. La
   vivienda y la familia como identidades (aps.hogar, aps.familia) se
   conservan: sus códigos y el NUV no se reutilizan nunca. El evento queda en
   aud.evento, que no depende de la ficha y sobrevive al borrado (RN-225).
   No es un endpoint aparte: Vercel cobra cada archivo de api/ como una
   función, y eliminar es una acción sobre el mismo recurso.
   ========================================================================= */

'use strict';

const { obtenerPool, aLaVez } = require('./_db');
const { requerirSesion } = require('./_auth');
const { leerFichaCompleta, leerFichasCompletas, nombresDeAcciones } = require('./_ficha_completa');
const { identificadoresSispro } = require('./_reporte_sispro');
const roles = require('../roles.js');

const LARGO_MINIMO_MOTIVO = 10;
const LARGO_MAXIMO_MOTIVO = 300;

function codigoPedido(req) {
  return req.query && req.query.codigo ? String(req.query.codigo).trim() : '';
}

/* Lo que hace falta para decidir si se entrega la ficha: su equipo, quién la
   diligenció y quiénes tienen una autorización vigente sobre ella. Se busca a
   la vez que se verifica la sesión (ver el manejador, al final) y no sale de
   aquí: sólo se usa si la sesión es válida. El contenido de la ficha se lee
   después, con el permiso ya decidido. */
async function buscarFicha(pool, codigo) {
  return (await pool.query(`
    SELECT f.id, f.equipo_salud_id, f.responsable_id,
           ARRAY(SELECT pp.usuario_id FROM aps.permiso_plan pp
                  WHERE pp.ficha_id = f.id AND pp.usado_en IS NULL AND pp.revocado_en IS NULL) AS autorizados
      FROM aps.ficha f
     WHERE f.codigo = $1
  `, [codigo])).rows[0] || null;
}

/* A quién se le entrega la ficha entera. Es una sola decisión para corregirla
   y para imprimirla: la impresión no puede ser una puerta más ancha. Devuelve
   null cuando ya respondió que no. */
function decidirAcceso(res, usuario, fila, mensajeSinPermiso) {
  const alcance = roles.alcanceDeLectura(usuario.rol);
  if (!alcance) {
    res.status(403).json({ error: 'Su rol no permite consultar fichas', codigo: 'sin_permiso' });
    return null;
  }
  /* RN-224.3: fuera del equipo la ficha «no existe», igual que antes cuando
     el equipo iba en el WHERE. */
  if (!fila || (alcance !== 'todas' && !roles.esDeSuEquipo(usuario, { equipoSaludId: Number(fila.equipo_salud_id) }))) {
    res.status(404).json({ error: 'No existe ninguna ficha con ese código.' });
    return null;
  }

  const fichaRef = { equipoSaludId: Number(fila.equipo_salud_id), responsableId: Number(fila.responsable_id) };
  const autorizado = (fila.autorizados || []).map(String).indexOf(String(usuario.id)) !== -1;
  const corregible = roles.puedeCorregir(usuario, fichaRef) || autorizado;
  if (!corregible && !roles.puedeEvolucionar(usuario, fichaRef)) {
    res.status(403).json({ error: mensajeSinPermiso, codigo: 'sin_permiso' });
    return null;
  }
  return { autorizado: autorizado, corregible: corregible };
}

/* RN-224.2: quién la consultó, cuándo y para qué. */
function registrarAcceso(pool, fila, usuario, grupo) {
  return pool.query(`
    INSERT INTO aud.acceso_sensible (ficha_id, funcionario_id, grupo_dato)
    VALUES ($1, $2, $3)
  `, [fila.id, usuario.funcionarioId, grupo]);
}

async function leer(req, res, usuario, busqueda) {
  const codigo = codigoPedido(req);
  if (codigo === '') return res.status(400).json({ error: 'Falta el parámetro «codigo».' });

  /* Todo por el pool y no por un cliente apartado: así leerFichaCompleta
     lanza a la vez las lecturas que no dependen entre sí (ver aLaVez en
     _db.js). */
  const pool = obtenerPool();
  try {
    const fila = await busqueda;
    const acceso = decidirAcceso(res, usuario, fila, 'Puede ver esta ficha, pero no corregirla ni evolucionar su plan: ' +
      'la diligenció otra persona de su equipo.');
    if (!acceso) return undefined;
    const autorizado = acceso.autorizado;
    const corregible = acceso.corregible;

    /* El registro del acceso no depende de la lectura: van a la vez. */
    const [encuesta] = await Promise.all([
      leerFichaCompleta(pool, fila.id),
      registrarAcceso(pool, fila, usuario, 'ficha_completa')
    ]);

    /* RN-228: lo registrado en el plan sólo se completa, salvo para los roles
       que lo modifican (coordinación y maestro) o para quien tenga una
       autorización vigente sobre esta ficha. */
    const planRegistradoEditable = roles.puede(usuario.rol, 'plan.modificar_registrado') || autorizado;

    return res.status(200).json({
      encuesta: encuesta,
      corregible: corregible,
      planRegistradoEditable: planRegistradoEditable
    });
  } catch (error) {
    console.error('Error al leer la ficha completa:', error.message);
    return res.status(500).json({ error: 'No fue posible leer la ficha.' });
  }
}

/* RN-232 — La ficha para la hoja impresa. */
async function imprimir(req, res, usuario) {
  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
  const codigo = String(cuerpo.codigo || '').trim();
  if (!codigo) return res.status(400).json({ error: 'Falta la ficha que se quiere imprimir.', campo: 'codigo' });

  const pool = obtenerPool();
  try {
    const fila = await buscarFicha(pool, codigo);
    const acceso = decidirAcceso(res, usuario, fila, 'Puede ver el resumen de esta ficha, pero no imprimirla completa: ' +
      'la diligenció otra persona de su equipo.');
    if (!acceso) return undefined;

    /* El quinto es el registro de la auditoría: no trae nada que usar. */
    const [leidas, responsables, visitas, antecedentes, , subregion] = await aLaVez(pool, [
      function () { return leerFichasCompletas(pool, [fila.id]); },
      function () { return pool.query('SELECT nombre_completo FROM aps.funcionario WHERE id = $1', [fila.responsable_id]); },
      /* Las visitas después de la primera, que es la ficha misma (RN-051). */
      function () {
        return pool.query(`
          SELECT v.numero, to_char(v.fecha, 'YYYY-MM-DD') AS fecha, v.integrantes, r.nombre_completo
            FROM aps.visita_ficha v
            JOIN aps.funcionario r ON r.id = v.responsable_id
           WHERE v.ficha_id = $1
           ORDER BY v.numero
        `, [fila.id]);
      },
      /* RN-230: dónde se había caracterizado antes cada familia. */
      function () {
        return pool.query(`
          SELECT fa.codigo, a.origen, a.referencia, to_char(a.fecha, 'YYYY-MM-DD') AS fecha, a.ebs
            FROM aps.familia_antecedente a
            JOIN aps.familia_ficha ff ON ff.id = a.familia_ficha_id
            JOIN aps.familia fa       ON fa.id = ff.familia_id
           WHERE ff.ficha_id = $1
           ORDER BY a.fecha, a.referencia
        `, [fila.id]);
      },
      /* Sin registro no hay impresión: si la auditoría falla, no se entrega. */
      function () { return registrarAcceso(pool, fila, usuario, 'impresion'); },
      /* La subregión de respaldo del plano, para la ficha sin UZPE. */
      function () { return pool.query("SELECT valor FROM cat.parametro WHERE clave = 'subregion_sispro'"); }
    ]);

    const leida = leidas[0];
    if (!leida) return res.status(404).json({ error: 'No existe ninguna ficha con ese código.' });

    const porFamilia = {};
    antecedentes.rows.forEach(function (a) {
      (porFamilia[a.codigo] = porFamilia[a.codigo] || [])
        .push({ origen: a.origen, referencia: a.referencia, fecha: a.fecha, ebs: a.ebs });
    });

    return res.status(200).json({
      encuesta: leida.encuesta,
      impresion: {
        estado: leida.meta.estado,
        personasPorHabitacion: leida.meta.personasPorHabitacion,
        hacinamiento: leida.meta.hacinamiento,
        responsable: responsables.rows[0] ? responsables.rows[0].nombre_completo : null,
        visitas: visitas.rows.map(function (v) {
          return { numero: Number(v.numero), fecha: v.fecha, integrantes: Number(v.integrantes) || 0, responsable: v.nombre_completo };
        }),
        antecedentes: porFamilia,
        acciones: await nombresDeAcciones(pool, [leida]),
        /* Cómo va esta ficha en el archivo plano (RN-227): la vivienda
           (variable 123) y cada familia (124), en el orden de las familias. */
        codigosPlano: identificadoresSispro(leida.encuesta, leida.meta, {
          subregion: subregion.rows[0] && /^\d{3}$/.test(String(subregion.rows[0].valor)) ? String(subregion.rows[0].valor) : null
        })
      }
    });
  } catch (error) {
    console.error('Error al preparar la ficha para imprimir:', error.message);
    return res.status(500).json({ error: 'No fue posible preparar la ficha para imprimir.' });
  }
}

async function eliminar(req, res, usuario) {
  if (!roles.puede(usuario.rol, 'ficha.eliminar')) {
    return res.status(403).json({ error: 'Sólo el usuario maestro puede eliminar una ficha.', codigo: 'sin_permiso' });
  }

  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};
  const codigo = String(cuerpo.codigo || '').trim();
  const motivo = String(cuerpo.motivo || '').trim().replace(/\s+/g, ' ').slice(0, LARGO_MAXIMO_MOTIVO);
  if (!codigo) return res.status(400).json({ error: 'Falta la ficha que se quiere eliminar.', campo: 'codigo' });
  if (motivo.length < LARGO_MINIMO_MOTIVO) {
    return res.status(400).json({ error: 'Escriba el motivo de la eliminación (al menos ' + LARGO_MINIMO_MOTIVO +
      ' caracteres): queda en la auditoría.', campo: 'motivo' });
  }

  let cliente;
  try {
    cliente = await obtenerPool().connect();
    await cliente.query('BEGIN');

    const ficha = (await cliente.query(`
      SELECT f.id, f.codigo, to_char(f.fecha_diligenciamiento, 'YYYY-MM-DD') AS fecha,
             eq.codigo AS equipo, h.codigo AS vivienda, r.numero_id AS responsable,
             (SELECT count(*) FROM aps.familia_ficha ff WHERE ff.ficha_id = f.id)::int AS familias,
             (SELECT count(*) FROM aps.integrante i
                JOIN aps.familia_ficha ff ON ff.id = i.familia_ficha_id
               WHERE ff.ficha_id = f.id)::int AS integrantes
        FROM aps.ficha f
        JOIN aps.equipo_salud eq ON eq.id = f.equipo_salud_id
        JOIN aps.hogar h         ON h.id = f.hogar_id
        JOIN aps.funcionario r   ON r.id = f.responsable_id
       WHERE f.codigo = $1
         FOR UPDATE OF f
    `, [codigo])).rows[0];

    if (!ficha) {
      await cliente.query('ROLLBACK');
      return res.status(404).json({ error: 'No existe ninguna ficha con ese código.' });
    }

    /* Lo que apunta a la ficha sin borrarse en cascada: el histórico de
       sincronización y la ficha a la que reemplazó una corrección. */
    await cliente.query('UPDATE aps.ficha SET ficha_reemplazada_id = NULL WHERE ficha_reemplazada_id = $1', [ficha.id]);
    await cliente.query('UPDATE aps.sincronizacion SET ficha_conservada_id = NULL WHERE ficha_conservada_id = $1', [ficha.id]);
    await cliente.query('DELETE FROM aps.sincronizacion WHERE ficha_id = $1', [ficha.id]);
    await cliente.query('DELETE FROM aps.ficha WHERE id = $1', [ficha.id]);

    const resumen = 'ficha ' + ficha.codigo + ' · vivienda ' + ficha.vivienda + ' · ' + ficha.equipo +
      ' · diligenciada el ' + ficha.fecha + ' por ' + ficha.responsable + ' · ' +
      ficha.familias + ' familia(s), ' + ficha.integrantes + ' integrante(s)';
    await cliente.query(`
      INSERT INTO aud.evento (ficha_id, entidad, entidad_id, tipo, campo, valor_anterior, valor_nuevo, funcionario_id)
      VALUES ($1, 'ficha', $1, 'eliminacion', 'ficha', $2, $3, $4)
    `, [ficha.id, resumen, motivo, usuario.funcionarioId]);

    await cliente.query('COMMIT');
    console.log('  Ficha eliminada por ' + usuario.documento + ': ' + ficha.codigo + ' (id ' + ficha.id + ')');
    return res.status(200).json({ eliminada: ficha.codigo });
  } catch (error) {
    if (cliente) await cliente.query('ROLLBACK').catch(function () {});
    console.error('Error al eliminar la ficha:', error.message);
    return res.status(500).json({ error: 'No fue posible eliminar la ficha.' });
  } finally {
    if (cliente) cliente.release();
  }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  /* GET: la ficha se busca mientras se verifica la sesión; contra Neon cada
     consulta en serie suma ~125 ms. Si la sesión no vale, lo encontrado se
     descarta sin usarlo. Un error de la búsqueda se informa en leer(). */
  const codigo = req.method === 'GET' ? codigoPedido(req) : '';
  const busqueda = codigo
    ? (async function () { return buscarFicha(obtenerPool(), codigo); })()
    : Promise.resolve(null);
  busqueda.catch(function () { /* se atiende en leer(); evita el aviso de promesa sin atender */ });

  const usuario = await requerirSesion(req, res);
  if (!usuario) return;

  if (req.method === 'GET') return leer(req, res, usuario, busqueda);

  const accion = req.body && typeof req.body === 'object' ? String(req.body.accion || '') : '';
  if (accion === 'imprimir') return imprimir(req, res, usuario);
  if (accion === 'eliminar') return eliminar(req, res, usuario);
  return res.status(400).json({ error: 'Acción desconocida.' });
};
