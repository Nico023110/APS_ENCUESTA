/* =========================================================================
   Encuesta_APS — PDF sin dependencias
   -------------------------------------------------------------------------
   Lo justo para escribir la ficha en PDF en el servidor (api/_ficha_pdf.js,
   RN-235): páginas carta, texto en Helvetica y Courier —las letras que todo
   lector de PDF ya trae, así que no se incrusta ninguna—, rectángulos,
   líneas y una imagen (el logo). Como el .xlsx de _xlsx.js, se escribe a
   mano con zlib: no se suma una librería de terceros a archivos que llevan
   datos de salud.

   EL TEXTO
     Va en WinAnsi (Windows-1252), que cubre el español: tildes, eñe, «»,
     ¿¡, °, –, —. Lo que no cabe ahí se cambia por su equivalente más
     cercano (≥ por >=, una letra con un acento raro por la letra sola) o
     por «?»: nunca se pierde el renglón. Va en cadenas literales con los
     paréntesis y la barra invertida escapados y sin caracteres de control:
     nada de lo que viene de la base puede cerrar la cadena ni meter
     operadores en la página.

   LAS COORDENADAS
     Quien dibuja piensa como en la pantalla: x desde la izquierda, y desde
     arriba, en puntos (1/72 de pulgada). Aquí se pasa a las del PDF, que
     cuentan desde abajo.
   ========================================================================= */

'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const ANCHO_HOJA = 612;   // carta: 8,5 × 11 pulgadas
const ALTO_HOJA = 792;

/* Ancho de cada carácter de WinAnsi, del 32 al 255, en milésimas del tamaño
   de la letra. Son las medidas de Helvetica (las del AFM de Adobe), que
   cualquier lector respeta aunque la pinte con otra letra equivalente. */
const ANCHOS_HELVETICA = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 0,
  556, 0, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 0, 611, 0,
  0, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 0, 500, 667,
  278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333,
  400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611,
  667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278,
  722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611,
  556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500
];

const ANCHOS_HELVETICA_NEGRITA = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584, 0,
  556, 0, 278, 556, 500, 1000, 556, 556, 333, 1000, 667, 333, 1000, 0, 611, 0,
  0, 278, 278, 500, 500, 350, 556, 1000, 333, 1000, 556, 333, 944, 0, 500, 667,
  278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333,
  400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365, 556, 834, 834, 834, 611,
  722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278,
  722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611,
  556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278,
  611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556
];

/* Las cuatro letras de la hoja. Courier es de ancho fijo (600). */
const FUENTES = {
  normal: { id: 'F1', base: 'Helvetica', anchos: ANCHOS_HELVETICA },
  negrita: { id: 'F2', base: 'Helvetica-Bold', anchos: ANCHOS_HELVETICA_NEGRITA },
  cursiva: { id: 'F3', base: 'Helvetica-Oblique', anchos: ANCHOS_HELVETICA },
  mono: { id: 'F4', base: 'Courier-Bold', anchos: null }
};

/* Lo de WinAnsi que no está en el mismo lugar que en Unicode (0x80–0x9F). */
const A_WINANSI = new Map([
  [0x20AC, 0x80], [0x201A, 0x82], [0x0192, 0x83], [0x201E, 0x84], [0x2026, 0x85], [0x2020, 0x86],
  [0x2021, 0x87], [0x02C6, 0x88], [0x2030, 0x89], [0x0160, 0x8A], [0x2039, 0x8B], [0x0152, 0x8C],
  [0x017D, 0x8E], [0x2018, 0x91], [0x2019, 0x92], [0x201C, 0x93], [0x201D, 0x94], [0x2022, 0x95],
  [0x2013, 0x96], [0x2014, 0x97], [0x02DC, 0x98], [0x2122, 0x99], [0x0161, 0x9A], [0x203A, 0x9B],
  [0x0153, 0x9C], [0x017E, 0x9E], [0x0178, 0x9F]
]);

/* Lo que no está en WinAnsi y tiene un equivalente claro. */
const PARECIDOS = new Map([
  [0x2212, '-'], [0x2010, '-'], [0x2011, '-'], [0x2012, '-'], [0x2015, '—'], [0x2265, '>='], [0x2264, '<='],
  [0x2260, '<>'], [0x2248, '~'], [0x2192, '->'], [0x2190, '<-'], [0x2194, '<->'], [0x21D2, '=>'],
  [0x2032, "'"], [0x2033, '"'], [0x2713, 'v'], [0x2714, 'v'], [0x2715, 'x'], [0x2716, 'x'], [0x2717, 'x'],
  [0x00A0, ' ']
]);

/* El texto como bytes de WinAnsi. */
function aBytes(texto) {
  const salida = [];
  const limpio = String(texto === null || texto === undefined ? '' : texto).normalize('NFC');
  for (const caracter of limpio) {
    const cp = caracter.codePointAt(0);
    if (cp >= 0x20 && cp <= 0x7E) salida.push(cp);
    else if (PARECIDOS.has(cp)) {
      for (const c of PARECIDOS.get(cp)) salida.push(A_WINANSI.get(c.codePointAt(0)) || c.codePointAt(0));
    } else if (cp >= 0xA0 && cp <= 0xFF) salida.push(cp);
    else if (A_WINANSI.has(cp)) salida.push(A_WINANSI.get(cp));
    else if (cp === 0x09 || cp === 0x0A || cp === 0x0D) salida.push(0x20);
    else if ((cp >= 0x2000 && cp <= 0x200A) || cp === 0x202F || cp === 0x205F || cp === 0x3000) salida.push(0x20);
    else if (cp < 0x20 || (cp >= 0x7F && cp < 0xA0) || cp === 0x00AD || (cp >= 0x200B && cp <= 0x200F) || cp === 0xFEFF) {
      /* control o invisible: no se escribe */
    } else {
      /* Una letra con un acento que WinAnsi no tiene (ā, ș…): la letra sola. */
      const base = caracter.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const b = base.length === 1 ? base.codePointAt(0) : 0;
      salida.push((b >= 0x20 && b <= 0x7E) || (b >= 0xA0 && b <= 0xFF) ? b : 0x3F);
    }
  }
  return salida;
}

function fuenteDe(nombre) {
  return FUENTES[nombre] || FUENTES.normal;
}

function anchoDeBytes(bytes, fuente, tamano) {
  if (!fuente.anchos) return bytes.length * 600 * tamano / 1000;
  let total = 0;
  for (let i = 0; i < bytes.length; i++) total += fuente.anchos[bytes[i] - 32] || 0;
  return total * tamano / 1000;
}

/* Cuánto ocupa un texto, en puntos. */
function medir(texto, fuente, tamano) {
  return anchoDeBytes(aBytes(texto), fuenteDe(fuente), tamano);
}

/**
 * El texto partido en renglones que caben en `ancho`. Parte entre palabras;
 * una palabra más larga que el renglón se parte donde haga falta. Los saltos
 * de línea del texto se respetan.
 * @param primera ancho del primer renglón, si es distinto (un rótulo que
 *                empieza después del número del ítem)
 */
function partir(texto, fuente, tamano, ancho, primera) {
  const f = fuenteDe(fuente);
  const espacio = anchoDeBytes([0x20], f, tamano);
  const lineas = [];
  let limite = primera === undefined ? ancho : primera;
  String(texto === null || texto === undefined ? '' : texto).split(/\r?\n/).forEach(function (parrafo) {
    let actual = '';
    let ocupado = 0;
    parrafo.split(/[ \t]+/).filter(function (p) { return p !== ''; }).forEach(function (palabra) {
      const largo = anchoDeBytes(aBytes(palabra), f, tamano);
      if (actual && ocupado + espacio + largo <= limite) {
        actual += ' ' + palabra;
        ocupado += espacio + largo;
        return;
      }
      if (actual) {
        lineas.push(actual);
        limite = ancho;
        actual = '';
        ocupado = 0;
      }
      let resto = palabra;
      let largoResto = largo;
      while (largoResto > limite && Array.from(resto).length > 1) {
        const letras = Array.from(resto);
        let corte = letras.length - 1;
        while (corte > 1 && anchoDeBytes(aBytes(letras.slice(0, corte).join('')), f, tamano) > limite) corte--;
        lineas.push(letras.slice(0, corte).join(''));
        limite = ancho;
        resto = letras.slice(corte).join('');
        largoResto = anchoDeBytes(aBytes(resto), f, tamano);
      }
      actual = resto;
      ocupado = largoResto;
    });
    lineas.push(actual);
    limite = ancho;
  });
  return lineas;
}

/* ---------- Números y colores ---------- */

function n(valor) {
  const redondo = Math.round(valor * 100) / 100;
  return String(Object.is(redondo, -0) ? 0 : redondo);
}

function rgb(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || '#000000'));
  if (!m) return '0 0 0';
  return [m[1], m[2], m[3]].map(function (h) { return n(parseInt(h, 16) / 255); }).join(' ');
}

/* Cadena literal del PDF: los paréntesis y la barra invertida van
   escapados, así que el texto no puede cerrarla. aBytes ya quitó los
   caracteres de control. */
function literal(bytes) {
  const salida = [];
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0x28 || b === 0x29 || b === 0x5C) salida.push(0x5C);
    salida.push(b);
  }
  return '(' + Buffer.from(salida).toString('latin1') + ')';
}

/* ---------- El logo ---------- */

/* El logo de la hoja impresa es un PNG con transparencia. El PDF lo recibe
   ya sobre blanco (el papel) y a la mitad de su tamaño: se ve a unos 45
   puntos de alto y así cada archivo pesa unos pocos KB menos. Se arma una
   vez y se guarda. */
let logoListo = null;

function leerPng(buffer) {
  let pos = 8;
  let ancho = 0, alto = 0, profundidad = 0, tipoColor = 0, entrelazado = 0;
  let paleta = null;
  let transparencia = null;
  const datos = [];
  while (pos + 8 <= buffer.length) {
    const largo = buffer.readUInt32BE(pos);
    const tipo = buffer.toString('latin1', pos + 4, pos + 8);
    const trozo = buffer.subarray(pos + 8, pos + 8 + largo);
    if (tipo === 'IHDR') {
      ancho = trozo.readUInt32BE(0);
      alto = trozo.readUInt32BE(4);
      profundidad = trozo[8];
      tipoColor = trozo[9];
      entrelazado = trozo[12];
    } else if (tipo === 'PLTE') {
      paleta = trozo;
    } else if (tipo === 'tRNS') {
      transparencia = trozo;
    } else if (tipo === 'IDAT') {
      datos.push(trozo);
    } else if (tipo === 'IEND') {
      break;
    }
    pos += 12 + largo;
  }
  /* RGB (2), RGBA (6) o con paleta (3), de 8 bits y sin entrelazar: el logo
     de la aplicación es de paleta con transparencia. */
  if (profundidad !== 8 || entrelazado !== 0 || [2, 3, 6].indexOf(tipoColor) === -1 || (tipoColor === 3 && !paleta)) {
    throw new Error('El logo debe ser un PNG de 8 bits sin entrelazar (RGB, RGBA o con paleta).');
  }
  const canales = tipoColor === 6 ? 4 : tipoColor === 2 ? 3 : 1;
  const crudo = zlib.inflateSync(Buffer.concat(datos));
  const porFila = ancho * canales;
  const pixeles = Buffer.alloc(alto * porFila);
  let anterior = Buffer.alloc(porFila);
  for (let y = 0; y < alto; y++) {
    const filtro = crudo[y * (porFila + 1)];
    const fila = crudo.subarray(y * (porFila + 1) + 1, (y + 1) * (porFila + 1));
    const salida = pixeles.subarray(y * porFila, (y + 1) * porFila);
    for (let i = 0; i < porFila; i++) {
      const a = i >= canales ? salida[i - canales] : 0;
      const b = anterior[i];
      const c = i >= canales ? anterior[i - canales] : 0;
      let v = fila[i];
      if (filtro === 1) v += a;
      else if (filtro === 2) v += b;
      else if (filtro === 3) v += (a + b) >> 1;
      else if (filtro === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      salida[i] = v & 0xFF;
    }
    anterior = salida;
  }
  if (tipoColor !== 3) return { ancho: ancho, alto: alto, canales: canales, pixeles: pixeles };

  /* De la paleta a RGBA: cada índice trae su color y, si lo dice tRNS, su
     transparencia. */
  const rgba = Buffer.alloc(ancho * alto * 4);
  for (let i = 0; i < ancho * alto; i++) {
    const indice = pixeles[i];
    rgba[i * 4] = paleta[indice * 3] || 0;
    rgba[i * 4 + 1] = paleta[indice * 3 + 1] || 0;
    rgba[i * 4 + 2] = paleta[indice * 3 + 2] || 0;
    rgba[i * 4 + 3] = transparencia && indice < transparencia.length ? transparencia[indice] : 255;
  }
  return { ancho: ancho, alto: alto, canales: 4, pixeles: rgba };
}

function logo() {
  if (logoListo) return logoListo;
  const png = leerPng(fs.readFileSync(path.join(__dirname, '..', 'logo-ladera.png')));
  const factor = 2;
  const ancho = Math.floor(png.ancho / factor);
  const alto = Math.floor(png.alto / factor);
  const rgbs = Buffer.alloc(ancho * alto * 3);
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      const suma = [0, 0, 0];
      for (let dy = 0; dy < factor; dy++) {
        for (let dx = 0; dx < factor; dx++) {
          const i = ((y * factor + dy) * png.ancho + (x * factor + dx)) * png.canales;
          const opaco = png.canales === 4 ? png.pixeles[i + 3] / 255 : 1;
          for (let k = 0; k < 3; k++) suma[k] += png.pixeles[i + k] * opaco + 255 * (1 - opaco);
        }
      }
      for (let k = 0; k < 3; k++) rgbs[(y * ancho + x) * 3 + k] = Math.round(suma[k] / (factor * factor));
    }
  }
  logoListo = { ancho: ancho, alto: alto, proporcion: png.ancho / png.alto, datos: zlib.deflateSync(rgbs, { level: 9 }) };
  return logoListo;
}

/* ---------- Textos de los metadatos ---------- */

/* Título y autor en UTF-16: ahí sí cabe cualquier letra. */
function textoUnicode(texto) {
  const datos = Buffer.from(String(texto || ''), 'utf16le');
  datos.swap16();
  return '<FEFF' + datos.toString('hex').toUpperCase() + '>';
}

/* D:AAAAMMDDHHmmSS-05'00', en la hora de Colombia. */
function fechaPdf(fecha) {
  const p = {};
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(fecha).forEach(function (parte) { p[parte.type] = parte.value; });
  return '(D:' + p.year + p.month + p.day + p.hour + p.minute + p.second + "-05'00')";
}

/* ---------- El documento ---------- */

/**
 * @param info { titulo, autor, asunto, fecha }
 * @returns { nuevaPagina(), paginas, terminar() → Buffer }
 */
function crearDocumento(info) {
  const datos = info || {};
  const paginas = [];
  let conLogo = false;

  function nuevaPagina() {
    const ops = [];
    const y = function (valor) { return n(ALTO_HOJA - valor); };
    /* La letra y el color vigentes: sólo se escriben cuando cambian. Las
       figuras van entre q y Q, así que no los alteran. */
    let letraVigente = '';
    let colorVigente = '';

    const pagina = {
      numero: paginas.length + 1,
      ops: ops,

      /* Texto con la línea base en (x, yBase). Devuelve su ancho. */
      texto: function (x, yBase, texto, estilo) {
        const e = estilo || {};
        const bytes = aBytes(texto);
        if (bytes.length === 0) return 0;
        const f = fuenteDe(e.fuente);
        const tamano = e.tamano || 9;
        const letra = '/' + f.id + ' ' + n(tamano) + ' Tf';
        const color = rgb(e.color) + ' rg';
        if (letra !== letraVigente) { ops.push(letra); letraVigente = letra; }
        if (color !== colorVigente) { ops.push(color); colorVigente = color; }
        ops.push('BT ' + n(x) + ' ' + y(yBase) + ' Td ' + literal(bytes) + ' Tj ET');
        return anchoDeBytes(bytes, f, tamano);
      },

      /* Rectángulo con su esquina de arriba a la izquierda en (x, y). */
      rect: function (x, yArriba, ancho, alto, estilo) {
        const e = estilo || {};
        if (!e.relleno && !e.borde) return;
        const abajo = ALTO_HOJA - yArriba - alto;
        let trazo;
        const r = Math.min(e.radio || 0, ancho / 2, alto / 2);
        if (r > 0) {
          const k = 0.5523 * r;
          const x2 = x + ancho, y1 = abajo, y2 = abajo + alto;
          trazo = [n(x + r) + ' ' + n(y1) + ' m', n(x2 - r) + ' ' + n(y1) + ' l',
            n(x2 - r + k) + ' ' + n(y1) + ' ' + n(x2) + ' ' + n(y1 + r - k) + ' ' + n(x2) + ' ' + n(y1 + r) + ' c',
            n(x2) + ' ' + n(y2 - r) + ' l',
            n(x2) + ' ' + n(y2 - r + k) + ' ' + n(x2 - r + k) + ' ' + n(y2) + ' ' + n(x2 - r) + ' ' + n(y2) + ' c',
            n(x + r) + ' ' + n(y2) + ' l',
            n(x + r - k) + ' ' + n(y2) + ' ' + n(x) + ' ' + n(y2 - r + k) + ' ' + n(x) + ' ' + n(y2 - r) + ' c',
            n(x) + ' ' + n(y1 + r) + ' l',
            n(x) + ' ' + n(y1 + r - k) + ' ' + n(x + r - k) + ' ' + n(y1) + ' ' + n(x + r) + ' ' + n(y1) + ' c', 'h'].join(' ');
        } else {
          trazo = n(x) + ' ' + n(abajo) + ' ' + n(ancho) + ' ' + n(alto) + ' re';
        }
        const pintura = e.relleno && e.borde ? 'B' : e.relleno ? 'f' : 'S';
        ops.push('q ' + (e.relleno ? rgb(e.relleno) + ' rg ' : '') +
          (e.borde ? rgb(e.borde) + ' RG ' + n(e.grosor || 0.6) + ' w ' : '') + trazo + ' ' + pintura + ' Q');
      },

      linea: function (x1, y1, x2, y2, estilo) {
        const e = estilo || {};
        ops.push('q ' + rgb(e.color) + ' RG ' + n(e.grosor || 0.6) + ' w ' + (e.redonda ? '1 J 1 j ' : '') +
          n(x1) + ' ' + y(y1) + ' m ' + n(x2) + ' ' + y(y2) + ' l S Q');
      },

      /* El visto de una casilla marcada, en un cuadro de `tam` puntos. */
      visto: function (x, yArriba, tam, color) {
        ops.push('q ' + rgb(color) + ' RG ' + n(tam * 0.16) + ' w 1 J 1 j ' +
          n(x + tam * 0.12) + ' ' + y(yArriba + tam * 0.55) + ' m ' +
          n(x + tam * 0.4) + ' ' + y(yArriba + tam * 0.84) + ' l ' +
          n(x + tam * 0.92) + ' ' + y(yArriba + tam * 0.16) + ' l S Q');
      },

      /* Un punto de viñeta, centrado en (x, y). */
      punto: function (cx, cy, radio, color) {
        const k = 0.5523 * radio;
        const yc = ALTO_HOJA - cy;
        ops.push('q ' + rgb(color) + ' rg ' +
          n(cx + radio) + ' ' + n(yc) + ' m ' +
          n(cx + radio) + ' ' + n(yc + k) + ' ' + n(cx + k) + ' ' + n(yc + radio) + ' ' + n(cx) + ' ' + n(yc + radio) + ' c ' +
          n(cx - k) + ' ' + n(yc + radio) + ' ' + n(cx - radio) + ' ' + n(yc + k) + ' ' + n(cx - radio) + ' ' + n(yc) + ' c ' +
          n(cx - radio) + ' ' + n(yc - k) + ' ' + n(cx - k) + ' ' + n(yc - radio) + ' ' + n(cx) + ' ' + n(yc - radio) + ' c ' +
          n(cx + k) + ' ' + n(yc - radio) + ' ' + n(cx + radio) + ' ' + n(yc - k) + ' ' + n(cx + radio) + ' ' + n(yc) + ' c f Q');
      },

      /* El logo, con su esquina de arriba a la izquierda en (x, y). */
      logo: function (x, yArriba, alto) {
        const l = logo();
        conLogo = true;
        const ancho = alto * l.proporcion;
        ops.push('q ' + n(ancho) + ' 0 0 ' + n(alto) + ' ' + n(x) + ' ' + n(ALTO_HOJA - yArriba - alto) + ' cm /Im1 Do Q');
        return ancho;
      }
    };
    paginas.push(pagina);
    return pagina;
  }

  function terminar() {
    const objetos = [];
    const agregar = function (contenido) { objetos.push(contenido); return objetos.length; };
    const flujo = function (diccionario, bytes) {
      return Buffer.concat([Buffer.from(diccionario + '\nstream\n', 'latin1'), bytes, Buffer.from('\nendstream', 'latin1')]);
    };

    const idCatalogo = agregar(null);
    const idPaginas = agregar(null);
    const fuentes = Object.keys(FUENTES).map(function (clave) {
      const f = FUENTES[clave];
      return '/' + f.id + ' ' + agregar('<< /Type /Font /Subtype /Type1 /BaseFont /' + f.base +
        ' /Encoding /WinAnsiEncoding >>') + ' 0 R';
    });
    let imagenes = '';
    if (conLogo) {
      const l = logo();
      const idLogo = agregar(flujo('<< /Type /XObject /Subtype /Image /Width ' + l.ancho + ' /Height ' + l.alto +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ' + l.datos.length + ' >>', l.datos));
      imagenes = ' /XObject << /Im1 ' + idLogo + ' 0 R >>';
    }
    const recursos = '<< /ProcSet [/PDF /Text /ImageC] /Font << ' + fuentes.join(' ') + ' >>' + imagenes + ' >>';

    const hijas = paginas.map(function (pagina) {
      const contenido = zlib.deflateSync(Buffer.from(pagina.ops.join('\n'), 'latin1'));
      const idContenido = agregar(flujo('<< /Length ' + contenido.length + ' /Filter /FlateDecode >>', contenido));
      return agregar('<< /Type /Page /Parent ' + idPaginas + ' 0 R /MediaBox [0 0 ' + ANCHO_HOJA + ' ' + ALTO_HOJA + ']' +
        ' /Resources ' + recursos + ' /Contents ' + idContenido + ' 0 R >>');
    });
    objetos[idPaginas - 1] = '<< /Type /Pages /Kids [' + hijas.map(function (id) { return id + ' 0 R'; }).join(' ') +
      '] /Count ' + hijas.length + ' >>';

    const fecha = datos.fecha || new Date();
    const idInfo = agregar('<< /Title ' + textoUnicode(datos.titulo) + ' /Author ' + textoUnicode(datos.autor) +
      ' /Subject ' + textoUnicode(datos.asunto) + ' /Creator ' + textoUnicode('Encuesta APS') +
      ' /Producer ' + textoUnicode('Encuesta APS — Red de Salud de Ladera E.S.E.') +
      ' /CreationDate ' + fechaPdf(fecha) + ' /ModDate ' + fechaPdf(fecha) + ' >>');
    objetos[idCatalogo - 1] = '<< /Type /Catalog /Pages ' + idPaginas + ' 0 R /Lang (es-CO)' +
      ' /ViewerPreferences << /DisplayDocTitle true >> >>';

    const partes = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
    let posicion = partes[0].length;
    const lugares = objetos.map(function (objeto, i) {
      const cuerpo = Buffer.isBuffer(objeto) ? objeto : Buffer.from(objeto, 'latin1');
      const cabeza = Buffer.from((i + 1) + ' 0 obj\n', 'latin1');
      const cierre = Buffer.from('\nendobj\n', 'latin1');
      const lugar = posicion;
      partes.push(cabeza, cuerpo, cierre);
      posicion += cabeza.length + cuerpo.length + cierre.length;
      return lugar;
    });
    const id = crypto.createHash('md5')
      .update(String(datos.titulo || '') + '|' + fecha.toISOString() + '|' + paginas.length + '|' + posicion).digest('hex');
    const xref = 'xref\n0 ' + (objetos.length + 1) + '\n0000000000 65535 f \n' +
      lugares.map(function (lugar) { return String(lugar).padStart(10, '0') + ' 00000 n \n'; }).join('');
    partes.push(Buffer.from(xref + 'trailer\n<< /Size ' + (objetos.length + 1) + ' /Root ' + idCatalogo + ' 0 R /Info ' +
      idInfo + ' 0 R /ID [<' + id + '> <' + id + '>] >>\nstartxref\n' + posicion + '\n%%EOF\n', 'latin1'));
    return Buffer.concat(partes);
  }

  return { nuevaPagina: nuevaPagina, paginas: paginas, terminar: terminar };
}

module.exports = { crearDocumento, medir, partir, aBytes, ANCHO_HOJA, ALTO_HOJA };
