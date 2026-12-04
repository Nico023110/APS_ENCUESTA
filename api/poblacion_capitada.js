/* =========================================================================
   ¿Capita con la Red Ladera? — consultar a una persona por su documento
   -------------------------------------------------------------------------
   POST /api/poblacion_capitada
     { accion: 'consultar', documento: '1143…' }
     { accion: 'bases' }   de qué EAPB y de qué mes son las bases cargadas
     { accion: 'por_eapb' } la población caracterizada por EAPB y cuánta
                            capita (RN-234), de las fichas que el usuario
                            ve: las de sus EBS, o todas si su rol las ve
                            todas (RN-224.3, como el historial). Sólo cuentas.

   Consulta directo en la base de datos (esquema cap). La lógica, el tope y
   la auditoría están en api/_poblacion_capitada.js. Por POST: la cabecera
   anti-CSRF la exige requerirSesion, y un documento no viaja en la dirección
   de la petición.
   ========================================================================= */

'use strict';

const { obtenerPool } = require('./_db');
const { requerirSesion } = require('./_auth');
const capitada = require('./_poblacion_capitada');
const roles = require('../roles.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const usuario = await requerirSesion(req, res, { permiso: 'capita.consultar' });
  if (!usuario) return;

  const cuerpo = req.body && typeof req.body === 'object' ? req.body : {};

  try {
    if (cuerpo.accion === 'consultar') {
      return res.status(200).json(await capitada.consultar(obtenerPool(), usuario, cuerpo));
    }
    if (cuerpo.accion === 'bases') {
      return res.status(200).json(await capitada.consultarBases(obtenerPool()));
    }
    if (cuerpo.accion === 'por_eapb') {
      const alcance = roles.alcanceDeLectura(usuario.rol);
      if (!alcance) return res.status(403).json({ error: 'Su rol no permite ver fichas', codigo: 'sin_permiso' });
      const equipos = alcance === 'todas' ? null : roles.equiposDelAlcance(usuario);
      const resultado = await capitada.consultarPorEapb(obtenerPool(), equipos);
      return res.status(200).json(Object.assign({ alcance: alcance }, resultado));
    }
    return res.status(400).json({ error: 'Acción no reconocida', codigo: 'accion' });
  } catch (error) {
    if (error instanceof capitada.ErrorDeConsulta) {
      return res.status(error.codigo === 'tope' ? 429 : 400).json({ error: error.message, codigo: error.codigo });
    }
    /* Sin las tablas (la migración 23 aún no se aplicó) se dice así, sin el
       detalle del motor. */
    if (error && error.code === '42P01') {
      return res.status(503).json({ error: 'La población capitada todavía no está cargada en el sistema.', codigo: 'sin_base' });
    }
    console.error('Error en poblacion_capitada:', error.message);
    return res.status(500).json({ error: 'No fue posible consultar en este momento' });
  }
};
