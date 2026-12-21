/* =========================================================================
   Encuesta_APS — La ficha en PDF, armada en el servidor (RN-235)
   -------------------------------------------------------------------------
   Pinta en PDF el mismo modelo de la hoja impresa (imprimir_ficha.js,
   RN-232): las mismas preguntas, en el mismo orden, con los números del
   instrumento y las respuestas en palabras. Lo que cambia es el papel: la
   hoja del navegador la pone impresion.css y aquí se dibuja con _pdf.js,
   sin navegador, para poder sacar cientos de archivos de una vez.

   DOS FORMAS
     ficha     la ficha completa, como la hoja del navegador: cada familia,
               cada persona y el final empiezan en hoja nueva.
     persona   la hoja de una persona para su historia clínica
               (FICHA_IMPRESA.paraUnaPersona): su vivienda, su familia y lo
               suyo, sin nada propio de los demás integrantes. Su nombre y su
               documento van en el encabezado de cada página.

   CÓMO SE ARMA LA PÁGINA
     Todo es una pila de bloques que se miden antes de dibujarse. Un bloque
     que no cabe pasa entero a la hoja siguiente; el título de una sección
     va siempre con su primer renglón, y una tabla que sigue en otra hoja
     repite sus títulos. El encabezado y el pie de cada página se dibujan al
     final, cuando ya se sabe cuántas hay.
   ========================================================================= */

'use strict';

const PDF = require('./_pdf');

const COLOR = {
  tinta900: '#0b1220', tinta700: '#2b3648', tinta600: '#414d60', tinta500: '#5a6578',
  tinta300: '#a8b0bf', tinta200: '#d3d8e1', tinta50: '#f6f7f9',
  marca800: '#00365a', marca700: '#004a7c', marca600: '#0060a0', marca300: '#9cc4e2', marca50: '#f1f7fc',
  ok700: '#06724a', alerta700: '#a81c1c', aviso700: '#8a4e05', aviso600: '#c2700a', aviso50: '#fcf4e8',
  blanco: '#ffffff'
};

const MARGEN_X = 34;                       // 12 mm a cada lado
const ARRIBA = 48;                         // 16 mm: encima va el encabezado de la página
const ARRIBA_PRIMERA = 34;                 // la primera trae su propio encabezado
const ABAJO = PDF.ALTO_HOJA - 42;          // 14 mm: debajo va el pie
const ANCHO = PDF.ANCHO_HOJA - 2 * MARGEN_X;

/* Tamaño de la letra y alto del renglón, en puntos. */
const LETRA = {
  rotulo: 6.6, item: 6.2, valor: 8.3, nota: 6.8, sub: 7.8, parte: 10.4, placa: 8.2,
  cintaTitulo: 10.4, cintaDato: 7.3, tabla: 7.5, tablaCabeza: 6.4, apoyo: 6.5, marca: 6.1, margen: 6.3
};
const RENGLON = {
  rotulo: 8, valor: 10.2, nota: 8.4, sub: 9.4, parte: 12.4, cintaTitulo: 12.6, cintaDato: 9,
  tabla: 9.2, tablaCabeza: 7.8, apoyo: 8
};
const RELLENO = { x: 5, arriba: 3.2, abajo: 3.8 };

/* Línea base de un texto de `tamano` en un renglón de `alto`: el texto queda
   centrado entre su ascendente y su descendente (Helvetica: 0,718 y 0,207). */
function base(alto, tamano) {
  return (alto - 0.925 * tamano) / 2 + 0.718 * tamano;
}

function vacia(v) {
  return v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
}

function cantidad(numero, uno, varios) { return numero + ' ' + (numero === 1 ? uno : varios); }

/* Corta un texto con «…» para que quepa en `ancho` (encabezados y pies). */
function recortar(texto, fuente, tamano, ancho) {
  const limpio = String(texto || '');
  if (PDF.medir(limpio, fuente, tamano) <= ancho) return limpio;
  const letras = Array.from(limpio);
  let fin = letras.length;
  while (fin > 1 && PDF.medir(letras.slice(0, fin).join('') + '…', fuente, tamano) > ancho) fin--;
  return letras.slice(0, fin).join('').trim() + '…';
}

function escribir(p, x, yArriba, lineas, estilo) {
  lineas.forEach(function (linea, i) {
    p.texto(x, yArriba + i * estilo.renglon + base(estilo.renglon, estilo.tamano), linea,
      { fuente: estilo.fuente, tamano: estilo.tamano, color: estilo.color });
  });
}

/* Varios bloques que van juntos en la misma hoja. */
function juntos(bloques) {
  const lista = bloques.filter(Boolean);
  return {
    alto: lista.reduce(function (s, b) { return s + b.alto; }, 0),
    dibujar: function (p, y) {
      let cursor = y;
      lista.forEach(function (b) { b.dibujar(p, cursor); cursor += b.alto; });
    }
  };
}

function espacio(alto) {
  return { alto: alto, dibujar: function () {} };
}

/* =========================================================================
   El flujo: pone los bloques uno tras otro y abre hojas cuando hace falta
   ========================================================================= */

function crearFlujo(doc, etiqueta) {
  const estado = { pagina: null, y: 0, etiqueta: etiqueta };

  function nueva() {
    const primera = doc.paginas.length === 0;
    estado.pagina = doc.nuevaPagina();
    estado.pagina.etiqueta = estado.etiqueta;
    estado.y = primera ? ARRIBA_PRIMERA : ARRIBA;
    estado.inicio = estado.y;
  }

  function enBlanco() { return !estado.pagina || estado.y <= estado.inicio + 0.01; }

  function poner(bloque) {
    if (!bloque) return;
    if (!estado.pagina) nueva();
    if (estado.y + bloque.alto > ABAJO && !enBlanco()) nueva();
    bloque.dibujar(estado.pagina, estado.y);
    estado.y += bloque.alto;
  }

  return {
    poner: poner,
    /* Un espacio que no se deja al comienzo de una hoja. */
    espacio: function (alto) {
      if (enBlanco()) return;
      if (estado.y + alto > ABAJO) { nueva(); return; }
      estado.y += alto;
    },
    saltar: function () { if (!enBlanco()) nueva(); },
    etiqueta: function (texto) {
      estado.etiqueta = texto;
      if (estado.pagina && enBlanco()) estado.pagina.etiqueta = texto;
    },
    /* Una tabla: la cabeza va con la primera fila, y se repite en cada hoja
       nueva. `antes` va pegado a la cabeza (el título de la tabla). */
    tabla: function (tabla, antes) {
      if (tabla.filas.length === 0) { poner(juntos([].concat(antes || [], [tabla.cabeza]))); return; }
      poner(juntos([].concat(antes || [], [tabla.cabeza, tabla.filas[0]])));
      tabla.filas.slice(1).forEach(function (fila) {
        if (estado.y + fila.alto > ABAJO && !enBlanco()) {
          nueva();
          poner(tabla.cabeza);
        }
        poner(fila);
      });
    }
  };
}

/* =========================================================================
   Las preguntas: renglones de celdas, como en la hoja del navegador
   ========================================================================= */

const VISTO = 9;   // el visto de una opción marcada y su separación

/* El número del ítem en letra fija, seguido de su punto en la letra del
   texto (el punto de Courier deja un hueco antes). Devuelve su ancho. */
function anchoDeItem(item, tamano) {
  return item ? PDF.medir(item, 'mono', tamano) + PDF.medir('.', 'negrita', tamano) : 0;
}

function dibujarItem(p, x, yBase, item, tamano) {
  const ancho = p.texto(x, yBase, item, { fuente: 'mono', tamano: tamano, color: COLOR.marca700 });
  p.texto(x + ancho, yBase, '.', { fuente: 'negrita', tamano: tamano, color: COLOR.marca700 });
}

function medirRotulo(r, ancho) {
  const prefijo = r.item || '';
  const anchoPrefijo = prefijo ? anchoDeItem(prefijo, LETRA.item) + 3 : 0;
  const lineas = r.etiqueta ? PDF.partir(r.etiqueta, 'normal', LETRA.rotulo, ancho, ancho - anchoPrefijo) : [''];
  return { prefijo: prefijo, anchoPrefijo: anchoPrefijo, lineas: lineas, alto: lineas.length * RENGLON.rotulo };
}

function dibujarRotulo(p, x, y, rotulo) {
  if (rotulo.prefijo) dibujarItem(p, x, y + base(RENGLON.rotulo, LETRA.rotulo), rotulo.prefijo, LETRA.item);
  rotulo.lineas.forEach(function (linea, i) {
    p.texto(x + (i === 0 ? rotulo.anchoPrefijo : 0), y + i * RENGLON.rotulo + base(RENGLON.rotulo, LETRA.rotulo), linea,
      { fuente: 'normal', tamano: LETRA.rotulo, color: COLOR.tinta600 });
  });
}

/* La respuesta: un texto, o la lista de opciones marcadas con su visto. Una
   lista corta en media fila va corrida; una larga, en tres, dos o una
   columna según lo que miden sus opciones (lo mismo que la hoja). */
function medirValor(r, ancho) {
  if (r.valores.length <= 1) {
    const fuente = r.falta ? 'cursiva' : 'normal';
    const lineas = PDF.partir(r.valores[0] || '', fuente, LETRA.valor, ancho);
    return {
      alto: lineas.length * RENGLON.valor,
      dibujar: function (p, x, y) {
        escribir(p, x, y, lineas, { fuente: fuente, tamano: LETRA.valor, renglon: RENGLON.valor,
          color: r.falta ? COLOR.aviso700 : COLOR.tinta900 });
      }
    };
  }

  const largo = r.valores.reduce(function (mayor, v) { return Math.max(mayor, v.length); }, 0);
  const columnas = r.ancho === 6 ? 0 : largo <= 36 ? 3 : largo <= 76 ? 2 : 1;
  const puestos = [];
  let alto = 0;

  if (columnas === 0) {
    /* Corrida: una opción tras otra, y la que no cabe pasa al renglón siguiente. */
    let x = 0;
    let y = 0;
    r.valores.forEach(function (v) {
      const una = VISTO + PDF.medir(v, 'normal', LETRA.valor);
      if (x > 0 && x + una > ancho) { x = 0; y += RENGLON.valor; }
      const lineas = una > ancho ? PDF.partir(v, 'normal', LETRA.valor, ancho - VISTO) : [v];
      puestos.push({ x: x, y: y, lineas: lineas });
      if (lineas.length > 1) { y += lineas.length * RENGLON.valor; x = 0; } else x += una + 10;
    });
    alto = y + (x > 0 ? RENGLON.valor : 0);
  } else {
    const anchoColumna = ancho / columnas;
    for (let i = 0; i < r.valores.length; i += columnas) {
      let altoFila = 0;
      r.valores.slice(i, i + columnas).forEach(function (v, k) {
        const lineas = PDF.partir(v, 'normal', LETRA.valor, anchoColumna - VISTO - (columnas > 1 ? 6 : 0));
        puestos.push({ x: k * anchoColumna, y: alto, lineas: lineas });
        altoFila = Math.max(altoFila, lineas.length * RENGLON.valor);
      });
      alto += altoFila + 1;
    }
  }

  return {
    alto: alto,
    dibujar: function (p, x, y) {
      puestos.forEach(function (puesto) {
        p.visto(x + puesto.x, y + puesto.y + (RENGLON.valor - 6.4) / 2, 6.4, COLOR.ok700);
        escribir(p, x + puesto.x + VISTO, y + puesto.y, puesto.lineas,
          { fuente: 'normal', tamano: LETRA.valor, renglon: RENGLON.valor, color: COLOR.tinta900 });
      });
    }
  };
}

/* Un renglón: las celdas reparten el ancho según lo que pide cada una. */
function bloqueFila(renglon, borde) {
  const total = renglon.reduce(function (s, r) { return s + (r.ancho || 12); }, 0) || 12;
  let x = 0;
  const celdas = renglon.map(function (r) {
    const ancho = ANCHO * (r.ancho || 12) / total;
    const interior = ancho - 2 * RELLENO.x;
    const rotulo = medirRotulo(r, interior);
    const valor = medirValor(r, interior);
    const celda = { x: x, ancho: ancho, rotulo: rotulo, valor: valor,
      alto: RELLENO.arriba + rotulo.alto + 1.2 + valor.alto + RELLENO.abajo };
    x += ancho;
    return celda;
  });
  const alto = Math.max.apply(null, celdas.map(function (c) { return c.alto; }));
  return {
    alto: alto,
    dibujar: function (p, y) {
      p.rect(MARGEN_X, y, ANCHO, alto, { borde: borde || COLOR.tinta300, grosor: 0.6 });
      celdas.forEach(function (c, i) {
        if (i > 0) p.linea(MARGEN_X + c.x, y, MARGEN_X + c.x, y + alto, { color: COLOR.tinta200, grosor: 0.6 });
        dibujarRotulo(p, MARGEN_X + c.x + RELLENO.x, y + RELLENO.arriba, c.rotulo);
        c.valor.dibujar(p, MARGEN_X + c.x + RELLENO.x, y + RELLENO.arriba + c.rotulo.alto + 1.2);
      });
    }
  };
}

function bloqueTituloSub(texto) {
  const lineas = PDF.partir(texto, 'negrita', LETRA.sub, ANCHO - 2 * RELLENO.x);
  const alto = 3.4 + lineas.length * RENGLON.sub + 3.4;
  return {
    alto: alto,
    dibujar: function (p, y) {
      p.rect(MARGEN_X, y, ANCHO, alto, { relleno: COLOR.marca50, borde: COLOR.tinta300, grosor: 0.6 });
      escribir(p, MARGEN_X + RELLENO.x, y + 3.4, lineas, { fuente: 'negrita', tamano: LETRA.sub, renglon: RENGLON.sub, color: COLOR.marca800 });
    }
  };
}

/* El número de la parte en su placa y el título, con una raya debajo. */
function bloqueTitular(numero, titulo) {
  const lineas = PDF.partir(titulo, 'negrita', LETRA.parte, ANCHO - 24);
  const contenido = Math.max(15, lineas.length * RENGLON.parte);
  const alto = 10 + contenido + 5 + 6;
  return {
    alto: alto,
    dibujar: function (p, y) {
      const arriba = y + 10;
      p.rect(MARGEN_X, arriba + (contenido - 15) / 2, 15, 15, { relleno: COLOR.marca600, radio: 3.2 });
      const ancho = PDF.medir(numero, 'negrita', LETRA.placa);
      p.texto(MARGEN_X + (15 - ancho) / 2, arriba + (contenido - 15) / 2 + base(15, LETRA.placa), numero,
        { fuente: 'negrita', tamano: LETRA.placa, color: COLOR.blanco });
      escribir(p, MARGEN_X + 23, arriba + (contenido - lineas.length * RENGLON.parte) / 2, lineas,
        { fuente: 'negrita', tamano: LETRA.parte, renglon: RENGLON.parte, color: COLOR.tinta900 });
      p.linea(MARGEN_X, arriba + contenido + 5, MARGEN_X + ANCHO, arriba + contenido + 5, { color: COLOR.tinta300, grosor: 0.7 });
    }
  };
}

/* Nota pegada a un título, con borde (la subsección sin respuestas). */
function bloqueNotaEnCaja(texto) {
  const lineas = PDF.partir(texto, 'normal', LETRA.nota, ANCHO - 2 * RELLENO.x);
  const alto = 4.5 + lineas.length * RENGLON.nota + 4.5;
  return {
    alto: alto,
    dibujar: function (p, y) {
      p.rect(MARGEN_X, y, ANCHO, alto, { borde: COLOR.tinta300, grosor: 0.6 });
      escribir(p, MARGEN_X + RELLENO.x, y + 4.5, lineas, { fuente: 'normal', tamano: LETRA.nota, renglon: RENGLON.nota, color: COLOR.tinta500 });
    }
  };
}

/* Nota suelta debajo de los renglones («Sin dato, porque…»). */
function bloqueNota(texto, arriba) {
  const lineas = PDF.partir(texto, 'normal', LETRA.nota, ANCHO);
  const margen = arriba === undefined ? 3 : arriba;
  return {
    alto: margen + lineas.length * RENGLON.nota,
    dibujar: function (p, y) {
      escribir(p, MARGEN_X, y + margen, lineas, { fuente: 'normal', tamano: LETRA.nota, renglon: RENGLON.nota, color: COLOR.tinta500 });
    }
  };
}

/* Aviso en caja ámbar (lo que le falta a la familia o a la ficha). */
function bloqueCajaAviso(texto) {
  const lineas = PDF.partir(texto, 'negrita', 7.4, ANCHO - 20);
  const alto = 6 + lineas.length * 9.2 + 6;
  return {
    alto: 9 + alto,
    dibujar: function (p, y) {
      p.rect(MARGEN_X, y + 9, ANCHO, alto, { borde: COLOR.aviso600, grosor: 0.8, radio: 4.5 });
      escribir(p, MARGEN_X + 10, y + 9 + 6, lineas, { fuente: 'negrita', tamano: 7.4, renglon: 9.2, color: COLOR.aviso700 });
    }
  };
}

/* De quién es la hoja: el hogar y la familia, o la persona. */
function bloqueCinta(titulo, datos) {
  const interior = ANCHO - 2 * 10;
  const lineasTitulo = PDF.partir(titulo, 'negrita', LETRA.cintaTitulo, interior);
  const lineasDatos = datos.filter(function (d) { return !vacia(d); }).reduce(function (todas, d) {
    return todas.concat(PDF.partir(d, 'normal', LETRA.cintaDato, interior));
  }, []);
  const alto = 6.5 + lineasTitulo.length * RENGLON.cintaTitulo + (lineasDatos.length ? 1.5 : 0) +
    lineasDatos.length * RENGLON.cintaDato + 6.5;
  return {
    alto: alto + 8,
    dibujar: function (p, y) {
      p.rect(MARGEN_X, y, ANCHO, alto, { relleno: COLOR.marca50, borde: COLOR.marca600, grosor: 0.8, radio: 5.5 });
      escribir(p, MARGEN_X + 10, y + 6.5, lineasTitulo,
        { fuente: 'negrita', tamano: LETRA.cintaTitulo, renglon: RENGLON.cintaTitulo, color: COLOR.marca800 });
      escribir(p, MARGEN_X + 10, y + 6.5 + lineasTitulo.length * RENGLON.cintaTitulo + 1.5, lineasDatos,
        { fuente: 'normal', tamano: LETRA.cintaDato, renglon: RENGLON.cintaDato, color: COLOR.tinta700 });
    }
  };
}

/* «Tenga en cuenta»: lo que hay que saber antes de leer la ficha. */
function bloqueAvisos(avisos) {
  if (!avisos || avisos.length === 0) return null;
  const interior = ANCHO - 20 - 9;
  const lineas = avisos.map(function (a) { return PDF.partir(a, 'normal', 7.4, interior); });
  const alto = 6.5 + 10 + 1.5 + lineas.reduce(function (s, l) { return s + l.length * 9.2; }, 0) + 6.5;
  return {
    alto: 9 + alto,
    dibujar: function (p, y) {
      const arriba = y + 9;
      p.rect(MARGEN_X, arriba, ANCHO, alto, { relleno: COLOR.aviso50, borde: COLOR.aviso600, grosor: 0.8, radio: 5.5 });
      p.texto(MARGEN_X + 10, arriba + 6.5 + base(10, 7.6), 'Tenga en cuenta', { fuente: 'negrita', tamano: 7.6, color: COLOR.aviso700 });
      let cursor = arriba + 6.5 + 10 + 1.5;
      lineas.forEach(function (grupo) {
        p.punto(MARGEN_X + 12.5, cursor + 4.6, 1.3, COLOR.aviso700);
        escribir(p, MARGEN_X + 19, cursor, grupo, { fuente: 'normal', tamano: 7.4, renglon: 9.2, color: COLOR.aviso700 });
        cursor += grupo.length * 9.2;
      });
    }
  };
}

/* =========================================================================
   Tablas: personas, alertas, acciones y seguimientos
   ========================================================================= */

/* Cada celda es una lista de párrafos { texto, estilo, prefijo } o una
   marca { marca, color }. Un texto suelto es un párrafo normal. */
function parrafosDe(celda) {
  if (celda && celda.marca) return celda;
  if (celda && Array.isArray(celda.parrafos)) return celda;
  return { parrafos: [{ texto: vacia(celda) ? '—' : String(celda), estilo: 'normal' }] };
}

const ESTILOS_CELDA = {
  normal: { fuente: 'normal', tamano: LETRA.tabla, renglon: RENGLON.tabla, color: COLOR.tinta900 },
  fuerte: { fuente: 'negrita', tamano: LETRA.tabla, renglon: RENGLON.tabla, color: COLOR.tinta900 },
  apoyo: { fuente: 'normal', tamano: LETRA.apoyo, renglon: RENGLON.apoyo, color: COLOR.tinta600 }
};

function medirCelda(celda, ancho) {
  const c = parrafosDe(celda);
  if (c.marca) {
    const anchoMarca = PDF.medir(c.marca, 'negrita', LETRA.marca) + 9;
    return { alto: 10, dibujar: function (p, x, y) {
      p.rect(x, y + 0.5, Math.min(anchoMarca, ancho), 9.5, { borde: c.color || COLOR.tinta600, grosor: 0.7, radio: 4.75 });
      p.texto(x + 4.5, y + 0.5 + base(9.5, LETRA.marca), c.marca, { fuente: 'negrita', tamano: LETRA.marca, color: c.color || COLOR.tinta700 });
    } };
  }
  const piezas = c.parrafos.filter(function (pa) { return !vacia(pa.texto) || pa.prefijo; }).map(function (pa) {
    const estilo = ESTILOS_CELDA[pa.estilo] || ESTILOS_CELDA.normal;
    const anchoPrefijo = pa.prefijo ? PDF.medir(pa.prefijo, 'mono', estilo.tamano - 0.6) + 4 : 0;
    const lineas = PDF.partir(pa.texto || '', estilo.fuente, estilo.tamano, ancho, ancho - anchoPrefijo);
    return { estilo: estilo, lineas: lineas, prefijo: pa.prefijo, anchoPrefijo: anchoPrefijo };
  });
  return {
    alto: piezas.reduce(function (s, pz) { return s + pz.lineas.length * pz.estilo.renglon; }, 0),
    dibujar: function (p, x, y) {
      let cursor = y;
      piezas.forEach(function (pz) {
        if (pz.prefijo) {
          p.texto(x, cursor + base(pz.estilo.renglon, pz.estilo.tamano), pz.prefijo,
            { fuente: 'mono', tamano: pz.estilo.tamano - 0.6, color: COLOR.tinta900 });
        }
        pz.lineas.forEach(function (linea, i) {
          p.texto(x + (i === 0 ? pz.anchoPrefijo : 0), cursor + i * pz.estilo.renglon + base(pz.estilo.renglon, pz.estilo.tamano),
            linea, { fuente: pz.estilo.fuente, tamano: pz.estilo.tamano, color: pz.estilo.color });
        });
        cursor += pz.lineas.length * pz.estilo.renglon;
      });
    }
  };
}

/**
 * @param columnas [{ texto, item, ancho (fracción) }]: las que no dicen su
 *                 ancho se reparten lo que queda
 * @param filas    [[celda]]
 * @returns { cabeza: bloque, filas: [bloque] }
 */
function tabla(columnas, filas) {
  const fijo = columnas.reduce(function (s, c) { return s + (c.ancho || 0); }, 0);
  const libres = columnas.filter(function (c) { return !c.ancho; }).length;
  const anchos = columnas.map(function (c) { return ANCHO * (c.ancho || (libres ? (1 - fijo) / libres : 0)); });
  const xs = anchos.map(function (a, i) { return anchos.slice(0, i).reduce(function (s, v) { return s + v; }, 0); });
  const pad = { x: 4.5, arriba: 3, abajo: 3.6 };

  function bloqueDeFila(celdas, cabeza) {
    const medidas = celdas.map(function (celda, i) {
      const interior = anchos[i] - 2 * pad.x;
      if (cabeza) {
        const prefijo = celda.item || '';
        const anchoPrefijo = prefijo ? anchoDeItem(prefijo, LETRA.tablaCabeza - 0.4) + 3 : 0;
        const lineas = PDF.partir(celda.texto, 'negrita', LETRA.tablaCabeza, interior, interior - anchoPrefijo);
        return { alto: lineas.length * RENGLON.tablaCabeza, dibujar: function (p, x, y) {
          if (prefijo) dibujarItem(p, x, y + base(RENGLON.tablaCabeza, LETRA.tablaCabeza), prefijo, LETRA.tablaCabeza - 0.4);
          lineas.forEach(function (linea, k) {
            p.texto(x + (k === 0 ? anchoPrefijo : 0), y + k * RENGLON.tablaCabeza + base(RENGLON.tablaCabeza, LETRA.tablaCabeza), linea,
              { fuente: 'negrita', tamano: LETRA.tablaCabeza, color: COLOR.tinta700 });
          });
        } };
      }
      return medirCelda(celda, interior);
    });
    const alto = pad.arriba + Math.max.apply(null, medidas.map(function (m) { return m.alto; })) + pad.abajo;
    return {
      alto: alto,
      dibujar: function (p, y) {
        p.rect(MARGEN_X, y, ANCHO, alto, cabeza ? { relleno: COLOR.tinta50, borde: COLOR.tinta300, grosor: 0.6 }
          : { borde: COLOR.tinta300, grosor: 0.6 });
        medidas.forEach(function (m, i) {
          if (i > 0) p.linea(MARGEN_X + xs[i], y, MARGEN_X + xs[i], y + alto, { color: COLOR.tinta300, grosor: 0.6 });
          m.dibujar(p, MARGEN_X + xs[i] + pad.x, y + pad.arriba);
        });
      }
    };
  }

  return {
    cabeza: bloqueDeFila(columnas, true),
    filas: filas.map(function (fila) { return bloqueDeFila(fila, false); })
  };
}

/* =========================================================================
   Las partes de la ficha
   ========================================================================= */

/* Una subsección: su título con el primer renglón; los dos últimos con la
   nota de lo que no aplica. `antes` va pegado al comienzo (el titular de la
   parte, la cinta de la familia o de la persona). */
function ponerSubseccion(flujo, sub, antes) {
  const titulo = bloqueTituloSub(sub.titulo);
  if (sub.renglones.length === 0) {
    flujo.poner(juntos([].concat(antes || [], [titulo, bloqueNotaEnCaja('No aplica o no se preguntó: ' + sub.sinDato + '.')])));
    return;
  }
  const filas = sub.renglones.map(function (r) { return bloqueFila(r); });
  const nota = sub.sinDato !== '' ? bloqueNota('Sin dato, porque no aplica o es opcional: ' + sub.sinDato + '.') : null;
  if (filas.length <= 3) {
    flujo.poner(juntos([].concat(antes || [], [titulo], filas, [nota])));
  } else {
    flujo.poner(juntos([].concat(antes || [], [titulo, filas[0]])));
    filas.slice(1, -2).forEach(function (f) { flujo.poner(f); });
    flujo.poner(juntos(filas.slice(-2).concat([nota])));
  }
  flujo.espacio(8);
}

function ponerParte(flujo, numero, titulo, subsecciones, antes) {
  subsecciones.forEach(function (sub, i) {
    ponerSubseccion(flujo, sub, i === 0 ? [].concat(antes || [], [bloqueTitular(numero, titulo)]) : null);
  });
}

const PARTES = {
  4: 'Procesos cuidadores, deteriorantes y condiciones de salud relacionadas con la familia',
  5: 'Procesos cuidadores, deteriorantes y condiciones de salud de los integrantes de la familia',
  6: 'Plan de cuidado'
};

function cintaDeFamilia(familia) {
  const caracterizados = familia.personasTotal || familia.personas.length;
  return bloqueCinta('Hogar ' + familia.hogar + ' · Familia ' + familia.numero + (familia.alias ? ' · ' + familia.alias : ''), [
    [familia.codigo, familia.cf, familia.tipo,
      familia.faltan > 0 ? caracterizados + ' de ' + familia.declarados + ' integrantes caracterizados'
        : cantidad(caracterizados, 'integrante', 'integrantes')]
      .filter(function (v) { return !vacia(v); }).join(' · '),
    familia.codigoPlano ? 'En el archivo plano: ' + familia.codigoPlano : null,
    familia.antecedentes.length > 0 ? 'Ya caracterizada antes: ' + familia.antecedentes.join('; ') + '.' : null
  ]);
}

function cintaDePersona(p, familia) {
  return bloqueCinta(p.nombre, [
    ['Familia ' + familia.numero + ', integrante ' + p.numero + ' de ' + Math.max(familia.declarados, familia.personasTotal || familia.personas.length),
      p.documento, p.edad, p.sexo, p.rol, p.visita ? 'caracterizada en la visita ' + p.visita : null]
      .filter(function (v) { return !vacia(v); }).join(' · ')
  ]);
}

function ponerFamilia(flujo, familia) {
  ponerParte(flujo, '4', PARTES[4], familia.subsecciones, [cintaDeFamilia(familia)]);
  if (familia.faltan > 0) {
    flujo.poner(bloqueCajaAviso((familia.faltan === 1
      ? 'Falta 1 integrante de esta familia por caracterizar: se declaró'
      : 'Faltan ' + familia.faltan + ' integrantes de esta familia por caracterizar: se declararon') +
      ' en el ítem 51 y no ' + (familia.faltan === 1 ? 'estaba' : 'estaban') + ' en la visita.'));
    flujo.espacio(6);
  }
}

function ponerPersona(flujo, p, familia) {
  ponerParte(flujo, '5', PARTES[5], p.subsecciones, [cintaDePersona(p, familia)]);
}

const MARCAS = {
  inmediata: COLOR.alerta700, prioritaria: COLOR.aviso700, regular: COLOR.tinta700
};

function ponerAlertas(flujo, modelo, deUnaPersona) {
  const riesgo = modelo.riesgo;
  const conteo = riesgo ? [cantidad(riesgo.inmediatas, 'inmediata', 'inmediatas'),
    cantidad(riesgo.prioritarias, 'prioritaria', 'prioritarias'), cantidad(riesgo.regulares, 'regular', 'regulares')].join(' · ') : '';
  const subtitulo = riesgo
    ? (deUnaPersona ? 'Riesgo familiar: ' + riesgo.etiqueta + '. De su vivienda, su familia y suyas: ' + conteo
      : riesgo.etiqueta + ': ' + conteo)
    : 'Riesgo sin calcular';
  const antes = [bloqueTitular('!', deUnaPersona ? 'Alertas de su vivienda, su familia y suyas' : 'Alertas de la ficha'),
    bloqueTituloSub(subtitulo)];
  if (modelo.alertas.length === 0) {
    flujo.poner(juntos(antes.concat([bloqueNotaEnCaja(deUnaPersona ? 'No hay alertas de su vivienda, de su familia ni suyas.'
      : 'La ficha no generó alertas.')])));
    flujo.espacio(8);
    return;
  }
  flujo.tabla(tabla(
    [{ texto: 'Prioridad', ancho: 0.12 }, { texto: 'Alerta', ancho: 0.42 }, { texto: 'A quién se refiere', ancho: 0.22 },
      { texto: 'Plazo' }, { texto: 'Conducta', ancho: 0.12 }],
    modelo.alertas.map(function (a) {
      return [
        { marca: a.prioridadTexto, color: MARCAS[a.prioridad] || COLOR.tinta700 },
        { parrafos: [{ texto: a.titulo, estilo: 'fuerte' }, { texto: a.descripcion, estilo: 'apoyo' },
          a.sivigila ? { texto: 'Se notifica a SIVIGILA.', estilo: 'apoyo' } : null].filter(Boolean) },
        { parrafos: [{ texto: a.quien, estilo: 'normal' }, { texto: a.plan, estilo: 'apoyo' }] },
        a.plazo,
        { marca: a.conConducta ? 'Con conducta' : 'Sin conducta', color: a.conConducta ? COLOR.ok700 : COLOR.alerta700 }
      ];
    })), antes);
  flujo.espacio(8);
}

function control(c) {
  if (!c) return { parrafos: [{ texto: 'Pendiente', estilo: 'apoyo' }] };
  return { parrafos: [{ texto: [c.fecha, c.estado].filter(Boolean).join(' · ') || '—', estilo: 'fuerte' },
    c.motivo ? { texto: 'Motivo: ' + c.motivo, estilo: 'apoyo' } : null].filter(Boolean) };
}

function ponerPlan(flujo, plan, encabezado) {
  const titulo = (function () {
    const lineas = PDF.partir(plan.titulo, 'negrita', 8.2, ANCHO);
    return { alto: 4 + lineas.length * 10.4 + 2, dibujar: function (p, y) {
      escribir(p, MARGEN_X, y + 4, lineas, { fuente: 'negrita', tamano: 8.2, renglon: 10.4, color: COLOR.tinta900 });
    } };
  })();
  const llaves = plan.llaves.map(function (r) { return bloqueFila(r); });
  flujo.poner(juntos([].concat(encabezado || [], [titulo], llaves)));
  if (plan.acciones.length > 0) {
    flujo.tabla(tabla([
      { item: plan.numeros.accion[0], texto: 'Quién la ejecuta', ancho: 0.18 },
      { item: plan.numeros.accion[1], texto: 'Acción / Intervención (CUPS / NoCUPS)' },
      { item: plan.numeros.accion[2], texto: 'Respuesta', ancho: 0.24 }
    ], plan.acciones.map(function (a) {
      return [
        a.quien,
        { parrafos: [{ texto: a.nombre || (a.codigo ? '' : '—'), estilo: 'fuerte', prefijo: a.codigo || null },
          { texto: a.procedimiento, estilo: 'apoyo' }] },
        { parrafos: [{ texto: a.respuesta || '—', estilo: 'fuerte' },
          a.institucion ? { texto: 'A ' + a.institucion, estilo: 'apoyo' } : null,
          a.derivada ? { texto: a.cita ? 'Cita el ' + a.cita : 'Sin cita asignada', estilo: 'apoyo' } : null].filter(Boolean) }
      ];
    })), [espacio(5)]);
  }
  if (plan.seguimientos.length > 0) {
    flujo.tabla(tabla([
      { item: plan.numeros.seguimiento[0], texto: 'Responsable', ancho: 0.16 },
      { item: plan.numeros.seguimiento[1], texto: 'Acción de cuidado concertada' },
      { item: plan.numeros.seguimiento[2], texto: '1.er seguimiento', ancho: 0.24 },
      { item: plan.numeros.seguimiento[3], texto: '2.º seguimiento', ancho: 0.24 }
    ], plan.seguimientos.map(function (s) {
      return [s.quien, s.accion, control(s.primero), control(s.segundo)];
    })), [espacio(5)]);
  }
  flujo.espacio(9);
}

function ponerPlanes(flujo, modelo, deUnaPersona) {
  const grupos = [
    { titulo: '6.1 Cuidado de la vivienda', planes: [modelo.planVivienda] },
    { titulo: '6.2 Cuidado de la familia', planes: modelo.planesFamilia },
    { titulo: '6.3 Cuidado de la persona', planes: modelo.planesPersona }
  ];
  grupos.forEach(function (grupo, i) {
    const encabezado = [i === 0 ? bloqueTitular('6', deUnaPersona ? 'Plan de cuidado de su vivienda, su familia y el suyo' : PARTES[6]) : null,
      bloqueTituloSub(grupo.titulo)].filter(Boolean);
    const llenos = grupo.planes.filter(function (p) { return p && p.conDatos; });
    const vacios = grupo.planes.filter(function (p) { return p && !p.conDatos; });
    if (llenos.length === 0) {
      flujo.poner(juntos(encabezado.concat([bloqueNotaEnCaja('Sin acciones ni seguimientos registrados.')])));
      flujo.espacio(8);
      return;
    }
    llenos.forEach(function (p, k) { ponerPlan(flujo, p, k === 0 ? encabezado : null); });
    if (vacios.length > 0) {
      flujo.poner(bloqueNota('Sin plan registrado: ' + vacios.map(function (p) { return p.titulo; }).join('; ') + '.', 0));
      flujo.espacio(8);
    }
  });
}

/* =========================================================================
   Encabezado, resumen y pie
   ========================================================================= */

function bloqueEncabezado(modelo, persona) {
  const ALTO_LOGO = 42;
  /* A la derecha, lo que identifica la hoja: el código de la ficha o, en la
     de una persona, su documento y la fecha en que se le caracterizó. */
  const derecha = persona
    ? [['Documento', persona.documento || 'Sin documento', 'mono'],
      ['Caracterizada el', persona.fechaCaracterizacion || modelo.fechaVisita || 'Sin fecha', 'negrita']]
    : [['Ficha', modelo.codigo || 'Sin código', 'mono']].concat(modelo.codigoPlano ? [['Archivo plano', modelo.codigoPlano, 'mono']] : []);
  const anchoDerecha = Math.min(200, derecha.reduce(function (mayor, par) {
    return Math.max(mayor, PDF.medir(par[0], 'normal', 6.6), PDF.medir(par[1], par[2], 8.2));
  }, 0));
  const anchoLogo = ALTO_LOGO * 261 / 240;
  const xTextos = MARGEN_X + anchoLogo + 10;
  const anchoTextos = ANCHO - anchoLogo - 10 - anchoDerecha - 14;
  const titulo = 'Ficha de caracterización SI-APS';
  const tamanoTitulo = PDF.medir(titulo, 'negrita', 15) <= anchoTextos ? 15 : 12.5;
  const sub = PDF.partir(persona ? 'Copia individual para la historia clínica. Formulario para identificación APS – Equipos Básicos de Salud'
    : 'Formulario para identificación APS – Equipos Básicos de Salud', 'normal', 7.6, anchoTextos);
  const altoTextos = 9 + 19 + sub.length * 9.4;
  const altoDerecha = derecha.length * 21;
  const alto = Math.max(ALTO_LOGO, altoTextos, altoDerecha) + 8;
  return {
    alto: alto + 6,
    dibujar: function (p, y) {
      p.logo(MARGEN_X, y, ALTO_LOGO);
      p.texto(xTextos, y + 8, 'Red de Salud de Ladera E.S.E.', { tamano: 7.4, color: COLOR.tinta600 });
      p.texto(xTextos, y + 25, titulo, { fuente: 'negrita', tamano: tamanoTitulo, color: COLOR.marca800 });
      escribir(p, xTextos, y + 29, sub, { fuente: 'normal', tamano: 7.6, renglon: 9.4, color: COLOR.tinta600 });
      derecha.forEach(function (par, i) {
        const etiqueta = recortar(par[0], 'normal', 6.6, anchoDerecha);
        const valor = recortar(par[1], par[2], 8.2, anchoDerecha);
        const derechaX = MARGEN_X + ANCHO;
        p.texto(derechaX - PDF.medir(etiqueta, 'normal', 6.6), y + 7 + i * 21, etiqueta, { tamano: 6.6, color: COLOR.tinta500 });
        p.texto(derechaX - PDF.medir(valor, par[2], 8.2), y + 16.5 + i * 21, valor, { fuente: par[2], tamano: 8.2, color: COLOR.tinta900 });
      });
      p.linea(MARGEN_X, y + alto, MARGEN_X + ANCHO, y + alto, { color: COLOR.marca600, grosor: 1.4 });
    }
  };
}

function ponerIndiceDePersonas(flujo, modelo) {
  if (modelo.personas.length === 0 && modelo.hogaresSinCaracterizar.length === 0) return;
  const varias = modelo.visitas.length > 1;
  const titulo = bloqueTituloSub('Quiénes están en esta ficha');
  if (modelo.personas.length > 0) {
    const columnas = [{ texto: 'Hogar', ancho: 0.075 }, { texto: 'Familia', ancho: 0.085 }, { texto: 'Persona' },
      { texto: 'Documento', ancho: 0.17 }, { texto: 'Edad', ancho: 0.1 }, { texto: 'Sexo', ancho: 0.09 },
      { texto: 'Rol en la familia', ancho: 0.2 }];
    if (varias) columnas.push({ texto: 'Visita', ancho: 0.07 });
    flujo.tabla(tabla(columnas, modelo.personas.map(function (p) {
      const fila = [p.hogar, p.familia, { parrafos: [{ texto: p.nombre, estilo: 'fuerte' }] }, p.documento, p.edad, p.sexo, p.rol];
      if (varias) fila.push(p.visita || 1);
      return fila;
    })), [espacio(10), titulo]);
  } else {
    flujo.poner(juntos([espacio(10), titulo]));
  }
  if (varias) {
    flujo.poner(bloqueNota('Visitas: ' + modelo.visitas.map(function (v) {
      return v.numero + '. ' + (v.fecha || 'sin fecha') + (v.responsable ? ', ' + v.responsable : '') +
        ' (' + cantidad(v.integrantes, 'persona', 'personas') + ')';
    }).join(' · ') + '.'));
  }
  if (modelo.hogaresSinCaracterizar.length > 0) {
    flujo.poner(bloqueNota('Sin caracterizar: ' + modelo.hogaresSinCaracterizar.map(function (h) { return 'hogar ' + h; }).join(', ') +
      '. Declarado en el ítem 28; no estaba en la visita.'));
  }
  flujo.espacio(8);
}

function bloquePie(modelo) {
  const historia = [
    modelo.guardadaEl ? 'Guardada en el dispositivo el ' + modelo.guardadaEl + '.' : null,
    modelo.subidaEl ? 'Subida a la base el ' + modelo.subidaEl + '.' : null,
    modelo.modificadaEl.length > 0 ? 'Modificada el ' + modelo.modificadaEl.join('; ') + '.' : null
  ].filter(Boolean).join(' ');
  const textos = [historia, 'Contiene datos personales y datos sensibles de salud (Ley 1581 de 2012). Úselo sólo para la ' +
    'atención y la gestión institucional, guárdelo bajo llave y destrúyalo cuando ya no lo necesite. Impreso' +
    (modelo.impresaPor ? ' por ' + modelo.impresaPor : '') + ' el ' + modelo.impresaEl + '.'].filter(Boolean);
  const lineas = textos.reduce(function (todas, t) { return todas.concat(PDF.partir(t, 'normal', LETRA.nota, ANCHO)); }, []);
  return {
    alto: 16 + 7 + lineas.length * RENGLON.nota,
    dibujar: function (p, y) {
      p.linea(MARGEN_X, y + 16, MARGEN_X + ANCHO, y + 16, { color: COLOR.tinta300, grosor: 0.6 });
      escribir(p, MARGEN_X, y + 23, lineas, { fuente: 'normal', tamano: LETRA.nota, renglon: RENGLON.nota, color: COLOR.tinta600 });
    }
  };
}

/* El encabezado y el pie de cada página, cuando ya se sabe cuántas son. */
function marcarPaginas(doc, modelo, derechaArriba) {
  const total = doc.paginas.length;
  const pie = 'Datos sensibles de salud (Ley 1581 de 2012). Impresa' + (modelo.impresaPor ? ' por ' + modelo.impresaPor : '') +
    ' el ' + modelo.impresaEl;
  doc.paginas.forEach(function (p, i) {
    const numero = 'Página ' + (i + 1) + ' de ' + total;
    const anchoNumero = PDF.medir(numero, 'normal', LETRA.margen);
    p.texto(MARGEN_X, PDF.ALTO_HOJA - 22, recortar(pie, 'normal', LETRA.margen, ANCHO - anchoNumero - 20),
      { tamano: LETRA.margen, color: COLOR.tinta600 });
    p.texto(MARGEN_X + ANCHO - anchoNumero, PDF.ALTO_HOJA - 22, numero, { tamano: LETRA.margen, color: COLOR.tinta600 });
    if (i === 0) return;
    const derecha = recortar(derechaArriba, 'mono', LETRA.margen, 220);
    const anchoDerecha = PDF.medir(derecha, 'mono', LETRA.margen);
    p.texto(MARGEN_X, 30, recortar(p.etiqueta || '', 'normal', LETRA.margen, ANCHO - anchoDerecha - 20),
      { tamano: LETRA.margen, color: COLOR.tinta600 });
    p.texto(MARGEN_X + ANCHO - anchoDerecha, 30, derecha, { fuente: 'mono', tamano: LETRA.margen, color: COLOR.tinta900 });
  });
}

/* =========================================================================
   Las dos formas
   ========================================================================= */

function etiquetaDeLaFicha(modelo) {
  return 'Ficha SI-APS · Red de Salud de Ladera E.S.E.' + (modelo.equipo ? ' · ' + modelo.equipo : '') +
    (modelo.fechaVisita ? ' · ' + modelo.fechaVisita : '');
}

function pintarFicha(doc, modelo) {
  const flujo = crearFlujo(doc, etiquetaDeLaFicha(modelo));
  flujo.poner(bloqueEncabezado(modelo, null));
  modelo.resumen.forEach(function (r, i) { flujo.poner(juntos([i === 0 ? espacio(8) : null, bloqueFila(r)])); });
  flujo.poner(bloqueAvisos(modelo.avisos));
  ponerIndiceDePersonas(flujo, modelo);
  modelo.partes.forEach(function (parte) { ponerParte(flujo, parte.numero, parte.titulo, parte.subsecciones); });

  if (!modelo.sinConsentimiento) {
    modelo.familias.forEach(function (familia) {
      flujo.etiqueta(etiquetaDeLaFicha(modelo));
      flujo.saltar();
      ponerFamilia(flujo, familia);
      familia.personas.forEach(function (p) {
        flujo.etiqueta('Familia ' + p.familia + ' · Integrante ' + p.numero + ': ' + p.nombre);
        flujo.saltar();
        ponerPersona(flujo, p, familia);
      });
    });
    if (modelo.familias.length === 0) flujo.poner(bloqueCajaAviso('La ficha no tiene familias ni integrantes caracterizados.'));
    flujo.etiqueta(etiquetaDeLaFicha(modelo));
    flujo.saltar();
    ponerAlertas(flujo, modelo, false);
    ponerPlanes(flujo, modelo, false);
  }
  flujo.poner(bloquePie(modelo));
  marcarPaginas(doc, modelo, modelo.codigo || '');
}

function pintarPersona(doc, modelo) {
  const p = modelo.persona;
  const familia = modelo.familias[0];
  const flujo = crearFlujo(doc, p.nombre + ' · Caracterización SI-APS' +
    (p.fechaCaracterizacion ? ' del ' + p.fechaCaracterizacion : '') + ' · Red de Salud de Ladera E.S.E.');
  flujo.poner(bloqueEncabezado(modelo, p));
  flujo.poner(juntos([espacio(10), cintaDePersona(p, familia)]));
  modelo.resumen.forEach(function (r, i) {
    flujo.poner(juntos([i === 0 ? bloqueTituloSub('La visita en que se caracterizó') : null, bloqueFila(r)]));
  });
  flujo.poner(bloqueAvisos(modelo.avisos));
  flujo.espacio(4);
  modelo.partes.forEach(function (parte) { ponerParte(flujo, parte.numero, parte.titulo, parte.subsecciones); });
  flujo.espacio(6);
  ponerFamilia(flujo, familia);
  flujo.espacio(6);
  ponerPersona(flujo, p, familia);
  flujo.espacio(6);
  ponerAlertas(flujo, modelo, true);
  ponerPlanes(flujo, modelo, true);
  flujo.poner(bloquePie(modelo));
  marcarPaginas(doc, modelo, p.documento || 'Sin documento');
}

/**
 * El PDF de un modelo de FICHA_IMPRESA: la ficha completa (armar) o la de
 * una persona (paraUnaPersona).
 * @returns Buffer
 */
function fichaEnPdf(modelo, opciones) {
  const deUnaPersona = Boolean(modelo.persona);
  const doc = PDF.crearDocumento({
    titulo: deUnaPersona
      ? 'Caracterización SI-APS de ' + modelo.persona.nombre + (modelo.persona.fechaCaracterizacion ? ' (' + modelo.persona.fechaCaracterizacion + ')' : '')
      : 'Ficha SI-APS ' + (modelo.codigo || ''),
    autor: 'Red de Salud de Ladera E.S.E.',
    asunto: 'Ficha de caracterización SI-APS ' + (modelo.codigo || '') + '. Datos sensibles de salud (Ley 1581 de 2012).',
    fecha: (opciones && opciones.ahora) || new Date()
  });
  if (deUnaPersona) pintarPersona(doc, modelo);
  else pintarFicha(doc, modelo);
  return doc.terminar();
}

module.exports = { fichaEnPdf };
