/* =========================================================================
   APS APP — Población capitada: reconocer, revisar, archivar y cargar lo que
   llega (RN-231)
   -------------------------------------------------------------------------
   Lo corre la tarea programada (bd/capita_automatica.ps1), después de que
   bd/capita_correo.ps1 guarda los adjuntos del correo. También a mano:

     node bd/capita_automatica.js            (ensayo: dice qué haría)
     node bd/capita_automatica.js --cargar   (archiva y carga)

   La configuración está en bd/capita_automatica.local.json (fuera de git:
   lleva correos). El modelo, en bd/capita_automatica.ejemplo.json.

   Carpetas, dentro de BASES_POBLACION_EAPB\_AUTOMATICO:
     correo\       lo que bajó del correo, cada archivo con su «.datos.json»
     entrada\      lo que una persona deja a mano (p. ej. de un portal)
     por_revisar\  lo que no se cargó solo, con un .txt que dice por qué
     vistos_descargas.txt  lo que ya se miró en Descargas
     registro.csv  todo lo que se hizo: sólo cuentas, nunca personas

   Un archivo se carga solo únicamente si pasa todo esto; si no, queda en
   por_revisar y se avisa:
   - Se reconoce por sus COLUMNAS, no por su nombre: cada EAPB tiene las suyas.
   - Si vino del correo, lo mandó un remitente autorizado.
   - Se sabe el mes sin contradicciones (ver determinarMes), no es futuro ni
     más viejo que el mes pasado.
   - No trae muchas menos ni muchas más personas que la base vigente: quien no
     viene deja de capitar, así que un archivo cortado sacaría a miles.
   - Trae los regímenes que traía el archivo de la base vigente.
   Los zip se abren; lo que no es una base de población se descarta.

   DESCARGAS (configuración: descargas, sitios)
   Si la cuenta no puede usarse en el Outlook de escritorio, la persona baja
   el adjunto de Outlook web con un clic y aquí se toma de su carpeta
   Descargas. Ahí sólo se lee: nunca se borra, mueve ni cambia nada, y lo que
   no es una base no se copia ni se anota. Cuenta lo bajado desde la fecha
   «desde» y de los sitios autorizados (Windows guarda de dónde vino cada
   descarga); lo de otro sitio queda por revisar.

   SERVIDOR (configuración: servidor)
   Desde la mudanza la base está en la máquina virtual y su PostgreSQL sólo
   escucha dentro de ella. Con «servidor» (la carpeta compartida de allá, p.
   ej. \\Prime.saludladera.gov.co\bases_eapb$) este equipo no se conecta a
   ninguna base: reconoce, revisa lo que puede revisar sin ella (remitente,
   sitio, que se pueda leer, el mes), la archiva aquí con su nombre y deja una
   copia en _AUTOMATICO\entrada de allá. La misma tarea, corriendo en la
   máquina virtual (bd/capita_servidor.ps1 la instala), hace los demás
   controles contra su base y la carga. Lo que pasó allá (registro.csv,
   ultima_falla.txt) se trae aquí y se avisa como lo de siempre.
   ========================================================================= */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { entradasDelZip, leerEntrada, leerXlsx, nombresDeHojas } = require(path.join(__dirname, 'leer_xlsx.js'));
const carga = require(path.join(__dirname, 'cargar_poblacion_capitada.js'));
const { EAPB, REGIMENES } = require(path.join(__dirname, '..', 'api', '_poblacion_capitada.js'));

const TAMANO_MAXIMO = 300 * 1024 * 1024;
const ENTRADAS_MAXIMAS = 20;
/* Una base que lleva más que esto en la entrada del servidor: la tarea de
   allá no está corriendo. */
const ESPERA_MAXIMA_SERVIDOR_MS = 90 * 60 * 1000;

/* Columnas que sólo tiene la base de cada EAPB, juntas en una misma tabla. */
const FIRMAS = {
  EMSSANAR: ['NombreIPS', 'TipoIdentificacion', 'NumeroIdentificacion', 'CausaRetiro', 'OrigenAfiliado'],
  SOS: ['cdgo_tpo_idntfccn_afldo', 'nmro_idntfccn_afldo', 'DescripcionIPS', 'fn_vgnca_bnfcro', 'Periodo'],
  NUEVA_EPS: ['IPT_RAZONSOC', 'AFI_TID_CODIGO', 'AFI_IDENTIFIC', 'AFI_ESAF_ESTADO_'],
  COOSALUD: ['NOMBRE_IPS', 'TIPO_ID', 'NUMERO_ID', 'REGIMEN', 'CODIGO_EPS', 'ESTADO'],
  ASMET_SALUD: ['SERIAL_FOSYGA', 'CODIGO_DOCUMENTO', 'NRO_IDENTIFICACION', 'GEOREFERENCIACION'],
  AIC: ['COD_TID_PAC', 'NUM_ID_PAC', 'RAZON_SOCIAL_SEDE', 'REDPRIMARIA']
};
const FIRMAS_MALLAMAS = [
  ['SerialBDUA', 'TpoDoc', 'NumDoc', 'IpsPrimerNivel'],
  ['SerialBDUA', 'Tipo_Doc', 'Num_doc', 'IPS_Primer_Nivel']
];
/* El formato con que Coosalud mandó noviembre y diciembre de 2026. */
const FIRMA_COOSALUD_2 = ['CODARS', 'TIPO_IDENTIFICACION', 'NUMERO_IDENTIFICACION', 'IPS_PRIMARIA', 'REGIMEN', 'ESTADO'];
const TODAS_LAS_FIRMAS = Object.keys(FIRMAS).map(function (e) { return { eapb: e, columnas: FIRMAS[e] }; })
  .concat(FIRMAS_MALLAMAS.map(function (c) { return { eapb: 'MALLAMAS', columnas: c }; }))
  .concat([{ eapb: 'COOSALUD', columnas: FIRMA_COOSALUD_2 }]);

/* Como se llaman las carpetas de BASES_POBLACION_EAPB. */
const CARPETAS = { NUEVA_EPS: 'NUEVA EPS', ASMET_SALUD: 'ASMET SALUD' };

const MESES = [['ENERO', 'ENE'], ['FEBRERO', 'FEB'], ['MARZO', 'MAR'], ['ABRIL', 'ABR'], ['MAYO', 'MAY'], ['JUNIO', 'JUN'],
  ['JULIO', 'JUL'], ['AGOSTO', 'AGO'], ['SEPTIEMBRE', 'SETIEMBRE', 'SEPT', 'SEP'], ['OCTUBRE', 'OCT'], ['NOVIEMBRE', 'NOV'],
  ['DICIEMBRE', 'DIC']];

/* ---------- Reconocer ---------- */

function formatoDe(nombre) {
  const m = /\.(xlsx|csv|txt|zip)$/i.exec(nombre);
  return m ? m[1].toLowerCase() : null;
}

function coincide(fila) {
  const celdas = new Set((fila || []).map(function (c) { return String(c === null || c === undefined ? '' : c).trim().replace(/^"+|"+$/g, ''); }));
  const firma = TODAS_LAS_FIRMAS.find(function (f) { return f.columnas.every(function (c) { return celdas.has(c); }); });
  return firma ? firma.eapb : null;
}

/** @returns {string|null} la EAPB de la base, por sus columnas; null si no es una base. */
function reconocer(nombre, buffer) {
  const formato = formatoDe(nombre);
  if (formato === 'xlsx') {
    for (const hoja of nombresDeHojas(buffer)) {
      const filas = leerXlsx(buffer, { hoja: hoja }).filas.slice(0, 10);
      for (const fila of filas) {
        const eapb = coincide(fila);
        if (eapb) return eapb;
      }
    }
    return null;
  }
  if (formato === 'csv' || formato === 'txt') {
    const lineas = buffer.subarray(0, 65536).toString('latin1').replace(/^ï»¿/, '').split(/\r?\n/).slice(0, 10);
    for (const linea of lineas) {
      for (const separador of ['|', ';', '\t', ',']) {
        const eapb = coincide(linea.trim().split(separador));
        if (eapb) return eapb;
      }
    }
  }
  return null;
}

/* Un zip, por lo que trae adentro; lo demás, tal cual. */
function desempacar(nombre, buffer) {
  if (formatoDe(nombre) !== 'zip') return [{ nombre: nombre, buffer: buffer, exterior: null }];
  const entradas = entradasDelZip(buffer);
  const nombres = Array.from(entradas.keys()).filter(function (n) { return /\.(xlsx|csv|txt)$/i.test(n); });
  if (nombres.length > ENTRADAS_MAXIMAS) throw new Error('El zip trae demasiados archivos (' + nombres.length + ').');
  return nombres.map(function (n) {
    return { nombre: path.basename(n), buffer: leerEntrada(buffer, entradas, n, TAMANO_MAXIMO), exterior: nombre };
  });
}

/* ---------- El mes ---------- */

/* Lo que agregan el navegador y Windows a un archivo repetido («13326_11_26
   (1).zip», «… - copia (2).xlsx»): no es parte del nombre. Sin quitarlo, la
   base de noviembre de Nueva EPS bajada otra vez en diciembre no dejaba leer
   su mes y se cargó como la de diciembre (09/12/2026). */
const MARCA_DE_REPETIDO = /(?:\s*\(\d{1,3}\)|\s*-\s*(?:COPIA|COPY))+\s*$/;

/** El mes que dice un texto («SOS … NOV 2026», «13326_10_26», «2026-11»). @returns {string|null} AAAA-MM */
function mesDeTexto(texto, llegada) {
  const t = String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\.[A-Z]{3,4}$/, '')
    .replace(MARCA_DE_REPETIDO, '');
  let m = /(?:^|\D)(20\d{2})[-_. ]?(0[1-9]|1[0-2])(?!\d)/.exec(t);
  if (m) return m[1] + '-' + m[2];
  m = /(?:^|\D)(0[1-9]|1[0-2])[-_](2\d)$/.exec(t);
  if (m) return '20' + m[2] + '-' + m[1];

  const palabras = t.split(/[^A-Z0-9]+/);
  const hallados = [];
  palabras.forEach(function (p) {
    const letras = /^([A-Z]+)(?:20\d{2})?$/.exec(p);
    const i = letras ? MESES.findIndex(function (formas) { return formas.indexOf(letras[1]) >= 0; }) : -1;
    if (i >= 0 && hallados.indexOf(i) < 0) hallados.push(i);
  });
  /* Dos meses en un texto («ENE A MAR»): no es el de una base. */
  if (hallados.length !== 1) return null;
  const mes = String(hallados[0] + 1).padStart(2, '0');
  const anio = /(?:^|\D|[A-Z])(20\d{2})(?!\d)/.exec(t);
  if (anio) return anio[1] + '-' + mes;
  /* Sin año: el más cercano a la llegada (diciembre que llega en enero). */
  const llego = Number(llegada.slice(0, 4)) * 12 + Number(llegada.slice(5, 7)) - 1;
  const anioLlegada = Number(llegada.slice(0, 4));
  const mejor = [anioLlegada - 1, anioLlegada, anioLlegada + 1].sort(function (a, b) {
    return Math.abs(a * 12 + hallados[0] - llego) - Math.abs(b * 12 + hallados[0] - llego);
  })[0];
  return mejor + '-' + mes;
}

/**
 * El mes de la base. Manda el nombre del archivo (o del zip). Si no lo dice,
 * el mes en que llegó, siempre que el asunto no diga otro: un hilo viejo
 * («RE: base de octubre») no puede fechar una base de noviembre.
 * @returns {{mes:string|null, deducido:boolean, problema:string|null}}
 */
function determinarMes(nombres, asunto, llegada) {
  const delNombre = nombres.map(function (n) { return mesDeTexto(n, llegada); }).filter(Boolean)
    .filter(function (m, i, todos) { return todos.indexOf(m) === i; });
  if (delNombre.length > 1) return { mes: null, deducido: false, problema: 'El nombre dice dos meses distintos: ' + delNombre.join(' y ') + '.' };
  if (delNombre.length) return { mes: delNombre[0], deducido: false, problema: null };

  const llego = llegada.slice(0, 7);
  const delAsunto = mesDeTexto(asunto, llegada);
  if (delAsunto && delAsunto !== llego) {
    return { mes: null, deducido: false, problema: 'El archivo no dice el mes, el asunto dice ' + delAsunto + ' y llegó en ' + llego + '.' };
  }
  return { mes: llego, deducido: !delAsunto, problema: null };
}

function mesAnterior(mes) {
  const n = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 2;
  return Math.floor(n / 12) + '-' + String(n % 12 + 1).padStart(2, '0');
}

/* «MALLAMAS CONTRIBUTIVO NOVIEMBRE…» → C. Los dos, o ninguno, no dicen nada. */
function regimenDelNombre(nombre) {
  const c = /CONTRIB/i.test(nombre);
  const s = /SUBSID/i.test(nombre);
  return c === s ? null : c ? 'C' : 'S';
}

/* ---------- Remitente ---------- */

/** «persona@eps.com» exacto, o «@eps.com» para todo el dominio. */
function remitenteAutorizado(remitente, autorizados) {
  const r = String(remitente || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(r)) return false;
  return (autorizados || []).some(function (a) {
    const regla = String(a).trim().toLowerCase();
    return regla.charAt(0) === '@' ? regla.length > 1 && r.slice(r.indexOf('@')) === regla : r === regla;
  });
}

/* ---------- Controles ---------- */

/**
 * Por qué no se puede cargar sola. Vacío si puede.
 * @param {object} base la leída: eapb, mes, regimen, porRegimen
 * @param {{eapb:string, regimen:string, mes:string, personas:number, archivo:string}[]} vigentes
 */
function motivosParaRevisar(base, vigentes, limites, mesActual) {
  const motivos = [];
  const miles = function (n) { return Number(n).toLocaleString('es-CO'); };
  const regimenes = Object.keys(base.porRegimen);
  const propias = vigentes.filter(function (v) { return v.eapb === base.eapb; });

  if (!regimenes.length) motivos.push('No trae ninguna persona de la Red Ladera.');
  if (base.mes > mesActual) motivos.push('Es de un mes que no ha llegado (' + base.mes + ').');
  if (base.mes < mesAnterior(mesActual)) motivos.push('Es de ' + base.mes + ', más vieja que el mes pasado.');

  regimenes.forEach(function (regimen) {
    const hay = propias.find(function (v) { return v.regimen === regimen; });
    const nuevas = base.porRegimen[regimen].length;
    if (!hay) return;
    if (hay.mes > base.mes) { motivos.push('Ya está cargada la de ' + hay.mes + ', más reciente.'); return; }
    const cambio = (nuevas - hay.personas) / Math.max(1, hay.personas);
    if (cambio < -limites.caidaMaxima || cambio > limites.aumentoMaximo) {
      motivos.push((REGIMENES[regimen] || 'Base') + ': trae ' + miles(nuevas) + ' personas y la vigente (' + hay.mes + ') tiene ' +
        miles(hay.personas) + ' (' + (cambio > 0 ? '+' : '') + Math.round(cambio * 100) + ' %).');
    }
  });

  /* El régimen que venía en el mismo archivo y ahora no está: hoja cortada o
     con otro nombre. No aplica a los que dicen ser de un solo régimen. */
  if (!base.regimen) {
    const archivos = propias.filter(function (v) { return regimenes.indexOf(v.regimen) >= 0; }).map(function (v) { return v.archivo; });
    propias.filter(function (v) { return regimenes.indexOf(v.regimen) < 0 && archivos.indexOf(v.archivo) >= 0; }).forEach(function (v) {
      motivos.push('No trae el régimen ' + (REGIMENES[v.regimen] || 'sin indicar').toLowerCase() + ', que la vigente sí traía.');
    });
  }
  return motivos;
}

/** El sitio del que se bajó, según la marca que deja el navegador. */
function sitioDeDescarga(ruta) {
  try {
    const m = /^HostUrl=(.+)$/m.exec(fs.readFileSync(ruta + ':Zone.Identifier', 'utf8'));
    return m ? new URL(m[1].trim()).hostname.toLowerCase() : null;
  } catch (error) {
    return null;
  }
}

/* ---------- Archivos ---------- */

function sello(fecha) {
  return fecha.toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '_');
}

function nombreSeguro(nombre) {
  return path.basename(String(nombre)).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(-120);
}

/* En BASES_POBLACION_EAPB con el nombre de siempre. Nunca se pisa: si ya hay
   otro distinto (una base corregida), el anterior cambia de nombre. */
function archivar(carpeta, base, buffer, ahora) {
  const destino = path.join(carpeta, CARPETAS[base.eapb] || base.eapb);
  fs.mkdirSync(destino, { recursive: true });
  const nombre = base.eapb + '_' + base.mes + (base.regimen ? '_' + (base.regimen === 'C' ? 'CONTRIBUTIVO' : 'SUBSIDIADO') : '');
  const ruta = path.join(destino, nombre + '.' + base.formato);
  if (fs.existsSync(ruta)) {
    if (crypto.createHash('sha256').update(fs.readFileSync(ruta)).digest('hex') === base.huella) return ruta;
    fs.renameSync(ruta, path.join(destino, nombre + '_reemplazada_' + sello(ahora) + '.' + base.formato));
  }
  fs.writeFileSync(ruta, buffer, { flag: 'wx' });
  return ruta;
}

function pendientes(carpeta, origen) {
  if (!fs.existsSync(carpeta)) return [];
  return fs.readdirSync(carpeta, { withFileTypes: true })
    .filter(function (f) { return f.isFile() && formatoDe(f.name) && f.name.indexOf('~$') !== 0; })
    .map(function (f) {
      const ruta = path.join(carpeta, f.name);
      const datos = ruta + '.datos.json';
      const info = fs.statSync(ruta);
      const sidecar = origen === 'correo' && fs.existsSync(datos)
        ? JSON.parse(fs.readFileSync(datos, 'utf8').replace(/^﻿/, '')) : {};
      return {
        ruta: ruta, origen: origen, tamano: info.size,
        nombre: sidecar.nombre || f.name,
        remitente: sidecar.remitente || null,
        asunto: sidecar.asunto || '',
        llegada: /^\d{4}-\d{2}-\d{2}/.test(sidecar.recibido || '') ? sidecar.recibido.slice(0, 10) : fechaLocal(info.mtime)
      };
    });
}

/* Lo nuevo de Descargas, sin tocarlo. Un archivo de hace segundos puede estar
   bajándose todavía: se deja para la próxima. */
function pendientesDeDescargas(config, vistos, ahora) {
  if (!config.descargas || !fs.existsSync(config.descargas)) return [];
  return fs.readdirSync(config.descargas, { withFileTypes: true })
    .filter(function (f) { return f.isFile() && formatoDe(f.name) && f.name.indexOf('~$') !== 0; })
    .map(function (f) {
      const ruta = path.join(config.descargas, f.name);
      const info = fs.statSync(ruta);
      return {
        ruta: ruta, origen: 'descargas', tamano: info.size, nombre: f.name, remitente: null, asunto: '',
        llegada: fechaLocal(info.mtime), bajado: info.mtime,
        clave: crypto.createHash('sha256').update(f.name + '|' + info.size + '|' + Math.round(info.mtimeMs)).digest('hex').slice(0, 32)
      };
    })
    .filter(function (p) {
      return p.tamano >= 10240 && p.llegada >= (config.desde || '') && ahora - p.bajado > 30000 && !vistos.has(p.clave);
    });
}

function fechaLocal(fecha) {
  return fecha.getFullYear() + '-' + String(fecha.getMonth() + 1).padStart(2, '0') + '-' + String(fecha.getDate()).padStart(2, '0');
}

function quitar(pendiente) {
  fs.rmSync(pendiente.ruta, { force: true });
  fs.rmSync(pendiente.ruta + '.datos.json', { force: true });
}

/* ---------- Servidor (máquina virtual) ---------- */

/** La carpeta de entrada del servidor. Si no se llega, no se toca nada. */
function entradaDelServidor(servidor) {
  const entrada = path.join(servidor, '_AUTOMATICO', 'entrada');
  if (!fs.existsSync(entrada)) {
    throw new Error('No se llega a la carpeta del servidor (' + servidor + '). Revise que la máquina virtual esté encendida y que ' +
      'la carpeta compartida exista. Las bases quedan aquí esperando.');
  }
  return entrada;
}

/* Copia el archivo ya archivado (con su nombre: EAPB_AAAA-MM…) a la entrada
   del servidor. Se escribe como .parcial y después se renombra, para que la
   tarea de allá nunca tome uno a medio copiar. */
function enviarAlServidor(entrada, ruta, ahora) {
  const extension = path.extname(ruta);
  const raiz = path.basename(ruta, extension);
  let nombre = raiz + extension;
  for (let n = 2; fs.existsSync(path.join(entrada, nombre)); n++) nombre = raiz + '_' + n + extension;
  const final = path.join(entrada, nombre);
  const parcial = final + '.parcial';
  fs.copyFileSync(ruta, parcial);
  fs.utimesSync(parcial, ahora, ahora);
  fs.renameSync(parcial, final);
  return nombre;
}

/* Lee un registro.csv (el de celda()): fecha;resultado;archivo;detalle. */
function filasDelRegistro(texto) {
  return texto.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map(function (linea) {
    const partes = linea.replace(/^"|"$/g, '').split('";"').map(function (p) { return p.replace(/""/g, '"').replace(/^'(?=[=+\-@])/, ''); });
    return partes.length === 4 ? { fecha: partes[0], resultado: partes[1], archivo: partes[2], detalle: partes[3] } : null;
  }).filter(function (fila) { return fila && fila.fecha !== 'fecha'; });
}

/**
 * Lo que pasó en el servidor desde la última vez: lo nuevo de su registro, su
 * última falla y las bases que se quedan esperando en su entrada. La primera
 * vez sólo toma nota de dónde va (no repite la historia).
 * @returns {{resultado:string, archivo:string, detalle:string}[]}
 */
function novedadesDelServidor(local, servidor, ahora, guardar) {
  const rutaEstado = path.join(local, 'servidor_visto.json');
  const remoto = path.join(servidor, '_AUTOMATICO');
  const estado = fs.existsSync(rutaEstado) ? JSON.parse(fs.readFileSync(rutaEstado, 'utf8')) : null;
  const nuevo = Object.assign({ registro: 0, falla: '', esperando: '' }, estado || {});
  const salida = [];

  const registro = path.join(remoto, 'registro.csv');
  const texto = fs.existsSync(registro) ? fs.readFileSync(registro) : Buffer.alloc(0);
  if (estado) {
    const desde = texto.length >= nuevo.registro ? nuevo.registro : 0;
    filasDelRegistro(texto.subarray(desde).toString('utf8')).forEach(function (fila) {
      salida.push({ resultado: fila.resultado, archivo: 'En el servidor: ' + fila.archivo, detalle: fila.detalle });
    });
  }
  nuevo.registro = texto.length;

  const rutaFalla = path.join(remoto, 'ultima_falla.txt');
  const falla = fs.existsSync(rutaFalla) ? fs.readFileSync(rutaFalla, 'utf8').replace(/^\uFEFF/, '').trim() : '';
  const ayer = fechaLocal(new Date(ahora.getTime() - 86400000));
  if (falla && falla !== nuevo.falla && falla.slice(0, 10) >= ayer) {
    salida.push({ resultado: 'por revisar', archivo: 'La tarea del servidor', detalle: falla.slice(11) || falla });
  }
  nuevo.falla = falla;

  const entrada = path.join(remoto, 'entrada');
  const esperando = (fs.existsSync(entrada) ? fs.readdirSync(entrada) : []).filter(function (n) {
    return formatoDe(n) && ahora - fs.statSync(path.join(entrada, n)).mtimeMs > ESPERA_MAXIMA_SERVIDOR_MS;
  });
  const hoy = fechaLocal(ahora);
  if (esperando.length && nuevo.esperando !== hoy) {
    salida.push({ resultado: 'por revisar', archivo: 'La tarea del servidor', detalle: (esperando.length === 1 ? 'Una base lleva' : esperando.length + ' bases llevan') +
      ' más de hora y media esperando en la máquina virtual: revise allá la tarea «Encuesta APS - poblacion capitada».' });
    nuevo.esperando = hoy;
  }

  if (guardar) fs.writeFileSync(rutaEstado, JSON.stringify(nuevo));
  return salida;
}

/* ---------- Proceso ---------- */

/**
 * Lee y decide, sin escribir nada.
 * @returns {{accion:'cargar'|'revisar'|'descartar'|'repetida', base?:object, motivos:string[]}[]}
 */
function decidir(pendiente, vigentes, config, mesActual) {
  if (pendiente.origen === 'correo' && !remitenteAutorizado(pendiente.remitente, config.remitentes)) {
    return [{ accion: 'revisar', motivos: ['El remitente no está autorizado.'] }];
  }
  if (pendiente.tamano > TAMANO_MAXIMO) return [{ accion: 'revisar', motivos: ['El archivo es demasiado grande.'] }];

  let partes;
  try {
    partes = desempacar(pendiente.nombre, fs.readFileSync(pendiente.ruta));
  } catch (error) {
    return [{ accion: 'revisar', motivos: ['No se pudo abrir: ' + error.message] }];
  }

  const sitio = pendiente.origen === 'descargas' ? sitioDeDescarga(pendiente.ruta) : null;
  const decisiones = partes.map(function (parte) {
    let eapb = null;
    try { eapb = reconocer(parte.nombre, parte.buffer); } catch (error) {
      return { accion: 'revisar', motivos: ['No se pudo leer: ' + error.message] };
    }
    if (!eapb) return { accion: 'descartar', motivos: ['No es una base de población capitada.'] };

    if (pendiente.origen === 'descargas' && (config.sitios || []).indexOf(sitio) < 0) {
      return { accion: 'revisar', motivos: [eapb + ': no se bajó de un sitio autorizado (' + (sitio || 'sin origen') + ').'] };
    }

    const mes = determinarMes([parte.nombre, parte.exterior].filter(Boolean), pendiente.asunto, pendiente.llegada);
    if (mes.problema) return { accion: 'revisar', motivos: [eapb + ': ' + mes.problema] };
    const datos = {
      eapb: eapb, mes: mes.mes, formato: formatoDe(parte.nombre),
      regimen: regimenDelNombre([parte.nombre, parte.exterior].filter(Boolean).join(' '))
    };
    /* Sólo Mallamas viene en un archivo por régimen: en las demás el nombre
       puede decirlo («Subsidiado») sin que falte el otro. */
    if (eapb !== 'MALLAMAS') datos.regimen = null;

    const huella = crypto.createHash('sha256').update(parte.buffer).digest('hex');
    if (vigentes.some(function (v) { return v.huella === huella && v.mes === mes.mes; })) {
      return { accion: 'repetida', motivos: [eapb + ' ' + mes.mes + ': ya estaba cargada.'] };
    }
    let leida;
    try { leida = carga.leerBase(datos, parte.buffer); } catch (error) {
      return { accion: 'revisar', motivos: [eapb + ': ' + error.message] };
    }
    const base = Object.assign({ huella: huella, buffer: parte.buffer, deducido: mes.deducido }, datos, leida);
    const motivos = motivosParaRevisar(base, vigentes, config, mesActual);
    return { accion: motivos.length ? 'revisar' : 'cargar', base: base, motivos: motivos.map(function (m) { return eapb + ' ' + mes.mes + ': ' + m; }) };
  });
  return decisiones.length ? decisiones : [{ accion: 'descartar', motivos: ['El zip no trae bases.'] }];
}

async function leerVigentes(cliente) {
  return (await cliente.query(`
    SELECT eapb, regimen, to_char(mes, 'YYYY-MM') AS mes, personas, archivo, huella FROM cap.base
  `)).rows;
}

function resumenDe(base) {
  return base.eapb + ' ' + base.mes + (base.deducido ? ' (mes tomado de la fecha de llegada)' : '') + ': ' +
    Object.keys(base.porRegimen).sort().map(function (r) {
      return (REGIMENES[r] || 'sin indicar régimen').toLowerCase() + ' ' + base.porRegimen[r].length.toLocaleString('es-CO');
    }).join(', ');
}

/**
 * @param {object|null} cliente pg conectado; null con config.servidor
 * @param {object} config carpeta, remitentes, caidaMaxima, aumentoMaximo, servidor
 * @param {{cargar:boolean, ahora?:Date}} opciones
 * @returns {Promise<{resultado:string, archivo:string, detalle:string}[]>}
 */
async function procesar(cliente, config, opciones) {
  const ahora = opciones.ahora || new Date();
  const mesActual = fechaLocal(ahora).slice(0, 7);
  const raiz = path.join(config.carpeta, '_AUTOMATICO');
  const revisar = path.join(raiz, 'por_revisar');
  ['correo', 'entrada', 'por_revisar'].forEach(function (c) { fs.mkdirSync(path.join(raiz, c), { recursive: true }); });
  /* Con servidor: antes de mirar nada, que se llegue a él. */
  const entradaServidor = config.servidor ? entradaDelServidor(config.servidor) : null;

  const archivoVistos = path.join(raiz, 'vistos_descargas.txt');
  const vistos = new Set(fs.existsSync(archivoVistos) ? fs.readFileSync(archivoVistos, 'utf8').split(/\r?\n/) : []);
  const lista = pendientes(path.join(raiz, 'correo'), 'correo').concat(pendientes(path.join(raiz, 'entrada'), 'entrada'),
    pendientesDeDescargas(config, vistos, ahora));
  /* Las más viejas primero: si llegan dos meses juntos, queda el último. */
  lista.sort(function (a, b) { return a.llegada.localeCompare(b.llegada) || a.nombre.localeCompare(b.nombre); });

  const salida = [];
  for (const p of lista) {
    /* Sin base aquí: los controles contra la vigente los hace el servidor. */
    const vigentes = cliente ? await leerVigentes(cliente) : [];
    const decisiones = decidir(p, vigentes, config, mesActual);
    const anotar = function (resultado, detalle) { salida.push({ resultado: resultado, archivo: p.nombre, detalle: detalle }); };
    const aRevisar = [];

    /* En Descargas hay de todo: si nada es una base, no es asunto de aquí. */
    const ajeno = p.origen === 'descargas' && decisiones.every(function (d) { return !d.base && (d.accion === 'descartar' || !/^[A-Z_]+[: ]/.test(d.motivos[0])); });
    if (ajeno) {
      if (opciones.cargar) fs.appendFileSync(archivoVistos, p.clave + '\r\n');
      continue;
    }

    for (const d of decisiones) {
      if (d.accion === 'cargar' && !opciones.cargar) { anotar(entradaServidor ? 'se enviaría al servidor' : 'se cargaría', resumenDe(d.base)); continue; }
      if (d.accion === 'cargar' && entradaServidor) {
        try {
          const ruta = archivar(config.carpeta, d.base, d.base.buffer, ahora);
          enviarAlServidor(entradaServidor, ruta, ahora);
          anotar('enviada al servidor', resumenDe(d.base));
        } catch (error) {
          aRevisar.push(d.base.eapb + ' ' + d.base.mes + ': no se pudo enviar al servidor (' + error.message + ').');
        }
      } else if (d.accion === 'cargar') {
        try {
          /* Primero el archivo, con su nombre: es lo que queda como fuente. */
          const ruta = archivar(config.carpeta, d.base, d.base.buffer, ahora);
          await carga.cargar(cliente, [Object.assign({}, d.base, { archivo: path.basename(ruta) })]);
          anotar('cargada', resumenDe(d.base));
        } catch (error) {
          aRevisar.push(d.base.eapb + ' ' + d.base.mes + ': no se pudo cargar (' + error.message + ').');
        }
      } else if (d.accion === 'revisar') {
        aRevisar.push(...d.motivos);
      } else {
        /* Lo que una persona dejó a mano no se borra sin decirle por qué. */
        if (d.accion === 'descartar' && p.origen === 'entrada') aRevisar.push(...d.motivos);
        else anotar(d.accion === 'repetida' ? 'ya estaba' : 'descartado', d.motivos.join(' '));
      }
    }

    if (aRevisar.length) anotar('por revisar', aRevisar.join(' '));
    if (!opciones.cargar) continue;
    if (aRevisar.length) {
      const nombre = sello(ahora) + '_' + crypto.randomBytes(3).toString('hex') + '_' + nombreSeguro(p.nombre);
      if (p.origen === 'descargas') fs.copyFileSync(p.ruta, path.join(revisar, nombre));
      else fs.renameSync(p.ruta, path.join(revisar, nombre));
      fs.writeFileSync(path.join(revisar, nombre + '.txt'), '﻿' + aRevisar.join('\r\n') + '\r\n\r\nLlegó el ' + p.llegada +
        (p.remitente ? ', de ' + p.remitente : '') + '.\r\n');
    }
    if (p.origen === 'descargas') fs.appendFileSync(archivoVistos, p.clave + '\r\n');
    else quitar(p);
  }
  if (entradaServidor) salida.push(...novedadesDelServidor(raiz, config.servidor, ahora, opciones.cargar));
  if (opciones.cargar && salida.length) registrar(path.join(raiz, 'registro.csv'), salida, ahora);
  return salida;
}

/* Un texto que empiece por = + - @ sería una fórmula al abrirlo en Excel. */
function celda(texto) {
  const t = String(texto).replace(/[\r\n;]+/g, ' ').replace(/"/g, '""');
  return '"' + (/^[=+\-@]/.test(t) ? "'" : '') + t + '"';
}

function registrar(ruta, salida, ahora) {
  const nuevo = !fs.existsSync(ruta);
  fs.appendFileSync(ruta, (nuevo ? '﻿fecha;resultado;archivo;detalle\r\n' : '') + salida.map(function (s) {
    return [fechaLocal(ahora) + ' ' + ahora.toTimeString().slice(0, 5), s.resultado, s.archivo, s.detalle].map(celda).join(';');
  }).join('\r\n') + '\r\n');
}

/* ---------- Programa ---------- */

function leerConfig(ruta) {
  const c = JSON.parse(fs.readFileSync(ruta, 'utf8').replace(/^﻿/, ''));
  if (!c.carpeta || !fs.existsSync(c.carpeta)) throw new Error('La carpeta de la configuración no existe.');
  if (!c.baseEsperada && !c.servidor) throw new Error('Falta baseEsperada (o servidor) en la configuración.');
  return Object.assign({ remitentes: [], caidaMaxima: 0.2, aumentoMaximo: 0.35 }, c);
}

async function principal() {
  const i = process.argv.indexOf('--config');
  const config = leerConfig(i >= 0 ? process.argv[i + 1] : path.join(__dirname, 'capita_automatica.local.json'));
  const cargar = process.argv.indexOf('--cargar') >= 0;
  if (config.servidor) {
    /* La base está en el servidor: aquí no se conecta a ninguna. */
    const salida = await procesar(null, config, { cargar: cargar });
    salida.forEach(function (s) { console.log('[' + s.resultado + '] ' + s.archivo + ' — ' + s.detalle); });
    if (!salida.length) console.log('Nada pendiente.');
    return;
  }
  require('dotenv').config({ path: [path.join(__dirname, '..', '.env.local'), path.join(__dirname, '..', '.env')], quiet: true });
  const { Client } = require('pg');
  const { opcionesConexion } = require(path.join(__dirname, '..', 'api', '_db.js'));
  const cadena = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!cadena) throw new Error('No hay DATABASE_URL.');
  /* Cuando la base cambie de sitio, esto se detiene en vez de escribir en
     una que nadie esperaba. */
  const url = new URL(cadena);
  const destino = url.hostname + url.pathname;
  if (destino !== config.baseEsperada) throw new Error('La base configurada no es la que se espera: revise baseEsperada.');

  const cliente = new Client(opcionesConexion(cadena));
  await cliente.connect();
  try {
    const salida = await procesar(cliente, config, { cargar: cargar });
    salida.forEach(function (s) { console.log('[' + s.resultado + '] ' + s.archivo + ' — ' + s.detalle); });
    if (!salida.length) console.log('Nada pendiente.');
  } finally {
    await cliente.end();
  }
}

if (require.main === module) {
  principal().catch(function (error) {
    /* Por la salida normal: PowerShell 5.1 envuelve lo demás en un error suyo. */
    console.log('ERROR: ' + error.message);
    process.exit(1);
  });
}

module.exports = { reconocer, desempacar, mesDeTexto, determinarMes, regimenDelNombre, remitenteAutorizado,
  motivosParaRevisar, archivar, procesar, sitioDeDescarga, mesAnterior, celda, filasDelRegistro, novedadesDelServidor, leerConfig, EAPB };
