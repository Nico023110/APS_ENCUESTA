/* =========================================================================
   APS APP — Cargar la población capitada de cada mes (RN-231)
   -------------------------------------------------------------------------
   Uso:
     node bd/cargar_poblacion_capitada.js --carpeta "<BASES_POBLACION_EAPB>" --mes 2026-11            (ensayo)
     node bd/cargar_poblacion_capitada.js --carpeta "<BASES_POBLACION_EAPB>" --mes 2026-11 --cargar

     Un solo archivo (se puede repetir --archivo):
     node bd/cargar_poblacion_capitada.js --archivo "<…/SOS_2026-11.xlsx>" [--cargar]

     Contra la copia local:
     node -r ./bd/base_local.js bd/cargar_poblacion_capitada.js …

   Sin --cargar sólo lee los archivos y dice qué cargaría; no se conecta a la
   base. Con --cargar escribe en la base de DATABASE_URL (en .env.local es
   Neon, la de producción: se muestra antes de escribir) en una transacción:
   o queda todo o no queda nada.

   Los archivos se reconocen por su nombre, como están en
   BASES_POBLACION_EAPB: EAPB_AÑO-MES, con _CONTRIBUTIVO o _SUBSIDIADO si la
   base trae sólo uno («MALLAMAS_2026-11_CONTRIBUTIVO.xlsx»). Con --carpeta
   se toman los de ese mes; lo demás (nominales, consolidados) se ignora.

   Cada base reemplaza la que había de la misma EAPB y régimen. Una de un mes
   anterior al que ya está cargado se rechaza: devolvería la capita a un mes
   pasado sin que se note.

   De cada persona se lee el tipo y el número de documento, el régimen y la
   novedad que anota la EAPB (bd/23_poblacion_capitada.sql dice por qué nada
   más). Qué se toma de cada una:
   - Emssanar: todas sus hojas (afiliados, víctimas y movilidad, que es el
     contributivo). De qué hoja viene no se guarda: ser víctima no hace falta
     para saber si capita.
   - SOS: se comprueba que el período que trae sea el del nombre.
   - Nueva EPS: sólo los ACTIVOS, y una vez cada uno (trae varias filas por
     afiliado).
   - Quien tiene como IPS primaria otra que no es Ladera no se carga.
   La salida nunca muestra datos de personas: sólo cuentas.
   ========================================================================= */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { leerXlsx, nombresDeHojas } = require(path.join(__dirname, 'leer_xlsx.js'));
const CRUCE = require(path.join(__dirname, '..', 'cruce.js'));
const { EAPB, REGIMENES } = require(path.join(__dirname, '..', 'api', '_poblacion_capitada.js'));

const POR_TANDA = 10000;

/* ---------- Lectura de los archivos ---------- */

const NOMBRE_DE_ARCHIVO = new RegExp('^(' + EAPB.map(function (e) { return e.codigo; }).join('|') +
  ')_(\\d{4})-(0[1-9]|1[0-2])(?:_(CONTRIBUTIVO|SUBSIDIADO))?\\.(xlsx|csv|txt)$', 'i');

/** @returns {{eapb:string, mes:string, regimen:string|null, formato:string}|null} */
function datosDelNombre(archivo) {
  const m = NOMBRE_DE_ARCHIVO.exec(path.basename(archivo));
  if (!m) return null;
  return {
    eapb: m[1].toUpperCase(),
    mes: m[2] + '-' + m[3],
    regimen: m[4] ? m[4].charAt(0).toUpperCase() : null,
    formato: m[5].toLowerCase()
  };
}

function valor(texto) {
  if (texto === null || texto === undefined) return null;
  const limpio = String(texto).replace(/\s+/g, ' ').trim();
  return limpio === '' || /^(NULL|#N\/A)$/i.test(limpio) ? null : limpio;
}

/* Los textos planos separados por un signo. Asmet encierra cada línea entre
   comillas. Sólo se usan columnas de códigos y números: la codificación de
   los nombres no importa. */
function filasDeTexto(buffer, separador) {
  const lineas = buffer.toString('latin1').replace(/^ï»¿/, '').split(/\r?\n/);
  return lineas.filter(function (l) { return l.trim() !== ''; }).map(function (l) {
    const limpia = l.trim().replace(/^"(.*)"$/, '$1');
    return limpia.split(separador).map(function (c) { return c.replace(/^"+|"+$/g, ''); });
  });
}

/* Las tablas de un archivo: cada hoja (o el texto) desde la fila de
   encabezados, que no siempre es la primera (Mallamas trae dos de título). */
function tablasDelArchivo(buffer, formato, columnaNumero) {
  const hojas = formato === 'xlsx'
    ? nombresDeHojas(buffer).map(function (h) { return { nombre: h, filas: leerXlsx(buffer, { hoja: h }).filas }; })
    : [{ nombre: '', filas: filasDeTexto(buffer, separadorDe(buffer)) }];

  return hojas.map(function (hoja) {
    const i = hoja.filas.slice(0, 10).findIndex(function (f) {
      return f && f.some(function (c) { return columnaNumero.indexOf(valor(c)) >= 0; });
    });
    if (i < 0) return null;
    return {
      nombre: hoja.nombre,
      columnas: hoja.filas[i].map(valor),
      filas: hoja.filas.slice(i + 1).filter(function (f) { return f && f.some(function (c) { return valor(c) !== null; }); })
    };
  }).filter(Boolean);
}

function separadorDe(buffer) {
  const primera = buffer.subarray(0, 4096).toString('latin1').split(/\r?\n/)[0];
  return ['|', ';', '\t', ','].reduce(function (mejor, s) {
    return primera.split(s).length > primera.split(mejor).length ? s : mejor;
  }, '|');
}

/* «Subsidiado», «S», «RS»; «Contributivo», «C», «RC», «MRC» (movilidad al
   régimen contributivo). */
function regimenDe(texto) {
  const t = String(texto || '').toUpperCase();
  if (/^(S|RS|SUBSIDIADO)\b/.test(t)) return 'S';
  if (/^(C|RC|MRC|CONTRIBUTIVO)\b/.test(t)) return 'C';
  return null;
}

/* 20261130 → 30/11/2026. */
function fechaLegible(texto) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(texto || ''));
  return m ? m[3] + '/' + m[2] + '/' + m[1] : null;
}

/* Qué columna es cada cosa en la base de cada EAPB. `numero` y `tipo` pueden
   cambiar de nombre de un mes a otro (Mallamas, Coosalud). `regimen` y `novedad` reciben
   un lector de columnas de la fila, y la hoja. Coosalud cambió las suyas en
   noviembre de 2026: se leen las dos formas. */
const LECTORES = {
  EMSSANAR: {
    tipo: ['TipoIdentificacion'], numero: ['NumeroIdentificacion'], ips: ['NombreIPS'],
    regimen: function (col, hoja) { return /MRC/i.test(hoja) ? 'C' : 'S'; },
    novedad: function (col) { return col('CausaRetiro'); }
  },
  SOS: {
    tipo: ['cdgo_tpo_idntfccn_afldo'], numero: ['nmro_idntfccn_afldo'], ips: ['DescripcionIPS'], periodo: 'Periodo',
    regimen: function (col) { return regimenDe(col('regimen')); },
    /* 99991231 es «sin fin». */
    novedad: function (col) {
      const fin = col('fn_vgnca_bnfcro');
      return fin && fin !== '99991231' ? 'Vigencia hasta el ' + (fechaLegible(fin) || fin) : null;
    }
  },
  MALLAMAS: {
    tipo: ['TpoDoc', 'Tipo_Doc'], numero: ['NumDoc', 'Num_doc'], ips: ['IpsPrimerNivel', 'IPS_Primer_Nivel'],
    /* «En proceso de movilidad a Subsidiado» sigue en el contributivo: lo
       dice el nombre del archivo, y queda como novedad. */
    regimen: function (col) { return regimenDe(col('Regimen')); },
    novedad: function (col) {
      const estado = col('Estado');
      const movilidad = col('Regimen');
      return [
        movilidad && !regimenDe(movilidad) ? movilidad : null,
        estado && estado.toUpperCase() !== 'AC' ? 'Estado ' + estado : null
      ].filter(Boolean).join('; ') || null;
    }
  },
  NUEVA_EPS: {
    tipo: ['AFI_TID_CODIGO'], numero: ['AFI_IDENTIFIC'], ips: ['IPT_RAZONSOC'],
    activo: function (col) { return String(col('AFI_ESAF_ESTADO_')).toUpperCase() === 'ACTIVO'; },
    regimen: function () { return 'N'; }
  },
  COOSALUD: {
    tipo: ['TIPO_ID', 'TIPO_IDENTIFICACION'], numero: ['NUMERO_ID', 'NUMERO_IDENTIFICACION'], ips: ['NOMBRE_IPS', 'IPS_PRIMARIA'],
    regimen: function (col) { return regimenDe(col('REGIMEN')); },
    /* «Activo» en el formato de antes, «VIGENTE» en el nuevo. «VIGENTE -
       PENDIENTE INICIO COBERTURA RC» o «… TRASLADO DE SALIDA» sí son novedad. */
    novedad: function (col) {
      const estado = col('ESTADO');
      return estado && !/^(ACTIVO|VIGENTE)$/i.test(estado) ? 'Estado ' + estado : null;
    }
  },
  ASMET_SALUD: {
    tipo: ['CODIGO_DOCUMENTO'], numero: ['NRO_IDENTIFICACION'],
    regimen: function () { return 'S'; }
  },
  AIC: {
    tipo: ['COD_TID_PAC'], numero: ['NUM_ID_PAC'], ips: ['RAZON_SOCIAL_SEDE'],
    regimen: function (col) { return regimenDe(col('REGIMEN')); },
    novedad: function (col) {
      const estado = col('ESTADO');
      return estado && estado.toUpperCase() !== 'VIGENTE' ? 'Estado ' + estado : null;
    }
  }
};

/**
 * Las personas de una base, por régimen y sin repetidas.
 * @param {{eapb:string, mes:string, regimen:string|null, formato:string}} datos
 * @returns {{porRegimen:object, resumen:object}} porRegimen: S|C|N → [{tipo, numero, novedad}]
 */
function leerBase(datos, buffer) {
  const lector = LECTORES[datos.eapb];
  const tablas = tablasDelArchivo(buffer, datos.formato, lector.numero);
  if (!tablas.length) throw new Error('No se encontró la columna ' + lector.numero.join(' o ') + '.');

  const resumen = { filas: 0, repetidas: 0, sinDocumento: 0, otraIps: 0, noActivas: 0, conNovedad: 0 };
  const porRegimen = {};
  const vistos = new Set();

  tablas.forEach(function (tabla) {
    const indice = function (nombres) {
      const i = (nombres || []).map(function (n) { return tabla.columnas.indexOf(n); }).find(function (n) { return n >= 0; });
      return i === undefined ? -1 : i;
    };
    const iTipo = indice(lector.tipo);
    const iNumero = indice(lector.numero);
    const iIps = indice(lector.ips);
    if (iTipo < 0) throw new Error('A la tabla «' + tabla.nombre + '» le falta la columna ' + lector.tipo.join(' o ') + '.');

    tabla.filas.forEach(function (f) {
      const col = function (nombre) { const i = tabla.columnas.indexOf(nombre); return i < 0 ? null : valor(f[i]); };
      resumen.filas++;

      if (lector.periodo) {
        const periodo = col(lector.periodo);
        if (periodo !== datos.mes.replace('-', '')) {
          throw new Error('El archivo dice ser de ' + datos.mes + ', pero trae filas del período ' + (periodo || '(vacío)') + '.');
        }
      }
      if (lector.activo && !lector.activo(col)) { resumen.noActivas++; return; }
      const ips = iIps < 0 ? null : valor(f[iIps]);
      if (ips && !/LADERA/i.test(ips)) { resumen.otraIps++; return; }

      /* Un número guardado como decimal llega «31234567.0». */
      const numero = CRUCE.documentoDeCruce(String(valor(f[iNumero]) || '').replace(/\.0+$/, ''));
      if (!numero) { resumen.sinDocumento++; return; }

      const regimen = lector.regimen(col, tabla.nombre) || datos.regimen;
      if (!regimen) {
        throw new Error('Hay filas sin régimen. Si la base trae sólo uno, dígalo en el nombre del archivo: ' +
          datos.eapb + '_' + datos.mes + '_SUBSIDIADO o _CONTRIBUTIVO.');
      }

      const tipo = (valor(f[iTipo]) || 'ND').toUpperCase().slice(0, 4);
      const clave = tipo + '|' + numero;
      if (vistos.has(clave)) { resumen.repetidas++; return; }
      vistos.add(clave);

      const novedad = lector.novedad ? lector.novedad(col) : null;
      if (novedad) resumen.conNovedad++;
      (porRegimen[regimen] = porRegimen[regimen] || []).push({ tipo: tipo, numero: numero, novedad: novedad });
    });
  });

  return { porRegimen: porRegimen, resumen: resumen };
}

/* ---------- Escritura ---------- */

/**
 * Reemplaza cada base (EAPB y régimen) por la nueva, todas en una transacción.
 * @param {{eapb:string, mes:string, archivo:string, huella:string, porRegimen:object}[]} bases
 */
async function cargar(cliente, bases) {
  const existe = (await cliente.query("SELECT to_regclass('cap.base') IS NOT NULL AS hay")).rows[0].hay;
  if (!existe) throw new Error('La base no tiene las tablas de cap: aplique antes npm run bd:migrar (archivo 23).');

  const cargadas = [];
  await cliente.query('BEGIN');
  try {
    for (const b of bases) {
      for (const regimen of Object.keys(b.porRegimen).sort()) {
        const personas = b.porRegimen[regimen];
        const anterior = (await cliente.query(`
          SELECT id, personas, to_char(mes, 'YYYY-MM') AS mes FROM cap.base WHERE eapb = $1 AND regimen = $2 FOR UPDATE
        `, [b.eapb, regimen])).rows[0] || null;
        if (anterior && anterior.mes > b.mes) {
          throw new Error(b.eapb + ': ya está cargada la base de ' + anterior.mes + ', más reciente que la de ' + b.mes + '.');
        }
        if (anterior) await cliente.query('DELETE FROM cap.base WHERE id = $1', [anterior.id]);

        const id = (await cliente.query(`
          INSERT INTO cap.base (eapb, regimen, mes, archivo, huella, personas)
          VALUES ($1, $2, ($3 || '-01')::date, $4, $5, $6) RETURNING id
        `, [b.eapb, regimen, b.mes, b.archivo, b.huella, personas.length])).rows[0].id;

        for (let i = 0; i < personas.length; i += POR_TANDA) {
          const tanda = personas.slice(i, i + POR_TANDA);
          await cliente.query(`
            INSERT INTO cap.afiliado (base_id, numero_id, tipo_id, novedad)
            SELECT $1, * FROM unnest($2::text[], $3::text[], $4::text[])
          `, [id, tanda.map(function (p) { return p.numero; }), tanda.map(function (p) { return p.tipo; }),
            tanda.map(function (p) { return p.novedad; })]);
        }

        const n = Number((await cliente.query('SELECT count(*) AS n FROM cap.afiliado WHERE base_id = $1', [id])).rows[0].n);
        if (n !== personas.length) throw new Error(b.eapb + ': se esperaban ' + personas.length + ' personas y quedaron ' + n + '.');
        cargadas.push({ eapb: b.eapb, regimen: regimen, mes: b.mes, personas: n, anterior: anterior });
      }
    }
    await cliente.query('COMMIT');
    return cargadas;
  } catch (error) {
    await cliente.query('ROLLBACK').catch(function () {});
    throw error;
  }
}

/* ---------- Programa ---------- */

function argumento(nombre) {
  const i = process.argv.indexOf(nombre);
  return i >= 0 ? process.argv[i + 1] : null;
}

function argumentos(nombre) {
  return process.argv.reduce(function (lista, a, i) {
    if (a === nombre && process.argv[i + 1]) lista.push(process.argv[i + 1]);
    return lista;
  }, []);
}

/* Los archivos del mes en BASES_POBLACION_EAPB: una carpeta por EAPB, y sólo
   lo que está directamente en ella. */
function archivosDelMes(carpeta, mes) {
  return fs.readdirSync(carpeta, { withFileTypes: true }).filter(function (d) { return d.isDirectory(); })
    .reduce(function (lista, d) {
      const dentro = path.join(carpeta, d.name);
      return lista.concat(fs.readdirSync(dentro, { withFileTypes: true })
        .filter(function (f) { const datos = f.isFile() && datosDelNombre(f.name); return datos && datos.mes === mes; })
        .map(function (f) { return path.join(dentro, f.name); }));
    }, []).sort();
}

function miles(n) {
  return Number(n).toLocaleString('es-CO');
}

function imprimir(base) {
  const r = base.resumen;
  console.log('\n  ' + base.archivo + '  (' + base.mes + ')');
  Object.keys(base.porRegimen).sort().forEach(function (regimen) {
    console.log('    ' + (REGIMENES[regimen] || 'Régimen sin indicar') + ': ' + miles(base.porRegimen[regimen].length) + ' personas');
  });
  console.log('    filas leídas: ' + miles(r.filas) +
    (r.repetidas ? '  · repetidas: ' + miles(r.repetidas) : '') +
    (r.sinDocumento ? '  · sin documento útil: ' + miles(r.sinDocumento) : '') +
    (r.otraIps ? '  · de otra IPS: ' + miles(r.otraIps) : '') +
    (r.noActivas ? '  · no activas: ' + miles(r.noActivas) : '') +
    (r.conNovedad ? '  · con novedad de la EAPB: ' + miles(r.conNovedad) : ''));
}

async function principal() {
  const carpeta = argumento('--carpeta');
  const mes = argumento('--mes');
  let archivos = argumentos('--archivo');
  if (carpeta && mes) archivos = archivos.concat(archivosDelMes(carpeta, mes));
  if (!archivos.length) {
    if (carpeta && mes) throw new Error('En esa carpeta no hay bases de ' + mes + '.');
    console.error('\nUso: node bd/cargar_poblacion_capitada.js --carpeta "<BASES_POBLACION_EAPB>" --mes AAAA-MM [--cargar]' +
      '\n     node bd/cargar_poblacion_capitada.js --archivo "<EAPB_AAAA-MM.xlsx>" [--cargar]\n');
    process.exit(1);
  }

  const bases = archivos.map(function (archivo) {
    const datos = datosDelNombre(archivo);
    if (!datos) {
      throw new Error('«' + path.basename(archivo) + '» no se llama como se espera: EAPB_AAAA-MM.xlsx, con EAPB ' +
        EAPB.map(function (e) { return e.codigo; }).join(', ') + '.');
    }
    const buffer = fs.readFileSync(archivo);
    let leida;
    try {
      leida = leerBase(datos, buffer);
    } catch (error) {
      throw new Error(path.basename(archivo) + ': ' + error.message);
    }
    const base = Object.assign({
      archivo: path.basename(archivo),
      huella: crypto.createHash('sha256').update(buffer).digest('hex')
    }, datos, leida);
    imprimir(base);
    return base;
  });

  /* Dos archivos de la misma EAPB y régimen se pisarían uno al otro. */
  const claves = new Set();
  bases.forEach(function (b) {
    Object.keys(b.porRegimen).forEach(function (regimen) {
      const clave = b.eapb + '|' + regimen;
      if (claves.has(clave)) throw new Error('Hay dos archivos de ' + b.eapb + ' con el mismo régimen. Cargue sólo uno.');
      claves.add(clave);
    });
  });

  if (process.argv.indexOf('--cargar') < 0) {
    console.log('\n  Ensayo: no se escribió nada. Para cargar, agregue --cargar.\n');
    return;
  }

  require('dotenv').config({ path: [path.join(__dirname, '..', '.env.local'), path.join(__dirname, '..', '.env')], quiet: true });
  const { Client } = require('pg');
  const { opcionesConexion } = require(path.join(__dirname, '..', 'api', '_db.js'));
  const cadena = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!cadena) throw new Error('No hay DATABASE_URL.');
  const url = new URL(cadena);
  console.log('\n  Base: ' + url.hostname + '/' + url.pathname.replace(/^\//, ''));

  const cliente = new Client(opcionesConexion(cadena));
  await cliente.connect();
  try {
    (await cargar(cliente, bases)).forEach(function (c) {
      console.log('  Cargada: ' + c.eapb + ' ' + (REGIMENES[c.regimen] || 'sin indicar régimen') + ', ' + c.mes + ': ' +
        miles(c.personas) + ' personas' +
        (c.anterior ? ' (reemplazó la de ' + c.anterior.mes + ', que tenía ' + miles(c.anterior.personas) + ')' : ''));
    });
    console.log('');
  } finally {
    await cliente.end();
  }
}

if (require.main === module) {
  principal().catch(function (error) {
    console.error('\nERROR: ' + error.message + '\n');
    process.exit(1);
  });
}

module.exports = { datosDelNombre, leerBase, regimenDe, archivosDelMes, cargar };
