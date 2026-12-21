/* =========================================================================
   Encuesta_APS — Un ZIP que se escribe mientras se arma
   -------------------------------------------------------------------------
   Para las fichas en PDF en lote (api/fichas_pdf.js, RN-235): cada archivo
   sale hacia el navegador apenas se genera, sin juntar el lote entero en la
   memoria del servidor. Al final van el directorio central y su cierre.

   Los PDF ya van comprimidos por dentro, así que se guardan tal cual
   (método 0, «stored»): comprimirlos otra vez gasta tiempo y casi no ahorra.
   Los nombres van en UTF-8 (bit 11). Es el ZIP clásico: hasta 65 535
   archivos y 4 GB, muy por encima del tope del lote.

   crearZip(escribir, { fecha })
     escribir(buffer) → promesa que se cumple cuando se puede seguir (así el
     que llama respeta la contrapresión de la respuesta HTTP).
     agregar(nombre, datos)   añade un archivo.
     terminar()               escribe el directorio central; devuelve el
                              tamaño total del ZIP.
   ========================================================================= */

'use strict';

const { crc32 } = require('./_xlsx');

const FIRMA_LOCAL = 0x04034b50;
const FIRMA_CENTRAL = 0x02014b50;
const FIRMA_FIN = 0x06054b50;
const VERSION = 20;            // 2.0: lo que pide un archivo sin comprimir con nombre UTF-8
const NOMBRE_UTF8 = 0x0800;
const MAX_ARCHIVOS = 0xFFFF;
const MAX_BYTES = 0xFFFFFFFF;

/* Fecha y hora de MS-DOS en hora de Bogotá (UTC−5, sin horario de verano),
   la que verá quien abra el ZIP, aunque el servidor corra en otro huso. */
function fechaDos(fecha) {
  const local = new Date(fecha.getTime() - 5 * 3600 * 1000);
  const anio = Math.max(1980, local.getUTCFullYear());
  return {
    hora: (local.getUTCHours() << 11) | (local.getUTCMinutes() << 5) | Math.floor(local.getUTCSeconds() / 2),
    dia: ((anio - 1980) << 9) | ((local.getUTCMonth() + 1) << 5) | local.getUTCDate()
  };
}

function crearZip(escribir, opciones) {
  const fecha = fechaDos((opciones && opciones.fecha) || new Date());
  const entradas = [];
  let posicion = 0;
  let terminado = false;

  async function agregar(nombre, datos) {
    if (terminado) throw new Error('El ZIP ya se cerró.');
    if (!Buffer.isBuffer(datos)) throw new Error('El contenido del archivo debe ser un Buffer.');
    const nombreBytes = Buffer.from(String(nombre), 'utf8');
    if (nombreBytes.length === 0 || nombreBytes.length > 0xFFFF) throw new Error('Nombre de archivo no válido.');
    if (entradas.length >= MAX_ARCHIVOS) throw new Error('El ZIP admite hasta 65 535 archivos.');
    if (posicion + 30 + nombreBytes.length + datos.length > MAX_BYTES) throw new Error('El ZIP superaría 4 GB.');

    const crc = crc32(datos);
    const cabecera = Buffer.alloc(30);
    cabecera.writeUInt32LE(FIRMA_LOCAL, 0);
    cabecera.writeUInt16LE(VERSION, 4);
    cabecera.writeUInt16LE(NOMBRE_UTF8, 6);
    cabecera.writeUInt16LE(0, 8);                   // sin comprimir
    cabecera.writeUInt16LE(fecha.hora, 10);
    cabecera.writeUInt16LE(fecha.dia, 12);
    cabecera.writeUInt32LE(crc, 14);
    cabecera.writeUInt32LE(datos.length, 18);
    cabecera.writeUInt32LE(datos.length, 22);
    cabecera.writeUInt16LE(nombreBytes.length, 26);
    cabecera.writeUInt16LE(0, 28);                  // sin campo extra

    entradas.push({ nombre: nombreBytes, crc: crc, tamano: datos.length, desplazamiento: posicion });
    posicion += 30 + nombreBytes.length + datos.length;
    await escribir(Buffer.concat([cabecera, nombreBytes, datos]));
  }

  async function terminar() {
    if (terminado) throw new Error('El ZIP ya se cerró.');
    terminado = true;
    const partes = [];
    let tamanoDirectorio = 0;
    entradas.forEach(function (e) {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(FIRMA_CENTRAL, 0);
      h.writeUInt16LE(VERSION, 4);                  // hecho por: MS-DOS, 2.0
      h.writeUInt16LE(VERSION, 6);
      h.writeUInt16LE(NOMBRE_UTF8, 8);
      h.writeUInt16LE(0, 10);
      h.writeUInt16LE(fecha.hora, 12);
      h.writeUInt16LE(fecha.dia, 14);
      h.writeUInt32LE(e.crc, 16);
      h.writeUInt32LE(e.tamano, 20);
      h.writeUInt32LE(e.tamano, 24);
      h.writeUInt16LE(e.nombre.length, 28);
      h.writeUInt16LE(0, 30);                       // extra
      h.writeUInt16LE(0, 32);                       // comentario
      h.writeUInt16LE(0, 34);                       // disco
      h.writeUInt16LE(0, 36);                       // atributos internos
      h.writeUInt32LE(0, 38);                       // atributos externos
      h.writeUInt32LE(e.desplazamiento, 42);
      partes.push(h, e.nombre);
      tamanoDirectorio += 46 + e.nombre.length;
    });
    const fin = Buffer.alloc(22);
    fin.writeUInt32LE(FIRMA_FIN, 0);
    fin.writeUInt16LE(0, 4);
    fin.writeUInt16LE(0, 6);
    fin.writeUInt16LE(entradas.length, 8);
    fin.writeUInt16LE(entradas.length, 10);
    fin.writeUInt32LE(tamanoDirectorio, 12);
    fin.writeUInt32LE(posicion, 16);
    fin.writeUInt16LE(0, 20);
    partes.push(fin);
    await escribir(Buffer.concat(partes));
    return posicion + tamanoDirectorio + 22;
  }

  return {
    agregar: agregar,
    terminar: terminar,
    cantidad: function () { return entradas.length; }
  };
}

module.exports = { crearZip };
