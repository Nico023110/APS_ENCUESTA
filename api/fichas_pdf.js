/* =========================================================================
   Encuesta_APS — POST /api/fichas_pdf
   -------------------------------------------------------------------------
   RN-235 — Fichas de caracterización en PDF, en lote: un PDF por integrante
   para subirlo a su historia clínica (<documento>_<AAAAMMDD>.pdf), o uno
   por ficha completa. Es la impresión de una ficha (RN-232) hecha muchas
   veces, con la misma regla de quién la recibe. La lógica está en
   api/_fichas_pdf.js.

   Cuerpo: { formato: 'resumen' | 'pdf', modo: 'persona' | 'ficha',
             desde: 'AAAA-MM-DD', hasta: 'AAAA-MM-DD',
             ebs?, territorio?, responsable?, buscar? }

     resumen   JSON: cuántos archivos, fichas y personas saldrían, y las
               opciones de cada filtro. Sin datos de la población.
     pdf       un ZIP con los PDF, que se escribe mientras se generan; si
               sale uno solo, el PDF mismo. Trae X-Nombre-Archivo y
               X-Archivos.

   Con sesión, permiso «fichas.pdf» y cabecera anti-CSRF: es POST a
   propósito, para que un enlace o una imagen de otro sitio no puedan
   dispararlo. Cada entrega queda en la auditoría antes de empezar.
   ========================================================================= */

'use strict';

const { obtenerPool } = require('./_db');
const { requerirSesion } = require('./_auth');
const LOTE = require('./_fichas_pdf');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const usuario = await requerirSesion(req, res, { permiso: 'fichas.pdf' });
  if (!usuario) return undefined;

  const pedido = LOTE.validarPedido(req.body);
  if (pedido.error) return res.status(400).json({ error: pedido.error });

  const pool = obtenerPool();
  try {
    if (pedido.formato === 'resumen') {
      const resumen = await LOTE.resumir(pool, pedido, usuario);
      if (resumen.sinEquipo) return res.status(403).json({ error: LOTE.SIN_EQUIPO, codigo: 'sin_equipo' });
      return res.status(200).json(resumen);
    }
    return await LOTE.entregar(pool, res, pedido, usuario);
  } catch (error) {
    console.error('Error en las fichas en PDF:', error.message);
    /* Si ya salió parte del ZIP, se corta la conexión: el navegador ve una
       descarga fallida y no un archivo a medias que parezca completo. */
    if (res.headersSent) {
      res.destroy();
      return undefined;
    }
    return res.status(500).json({ error: 'No fue posible preparar las fichas en PDF.' });
  }
};
