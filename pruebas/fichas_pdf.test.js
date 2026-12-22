/* =========================================================================
   Pruebas — Fichas en PDF, en lote (RN-235)
   -------------------------------------------------------------------------
   Sin base de datos: la base y la sesión simuladas, y las fichas inventadas
   de _ficha_ficticia.js.
     1. quién recibe la ficha entera: una sola regla (roles.js) para abrirla,
        imprimirla y bajarla en lote;
     2. el PDF: bien formado, con tildes, y el de una persona sin los datos
        de los demás;
     3. los nombres de los archivos: documento y fecha de caracterización;
     4. el ZIP que se escribe mientras se arma;
     5. el resumen: qué entra con cada filtro y con cada rol;
     6. la descarga: auditoría antes del primer byte, PDF suelto o ZIP,
        topes, y qué pasa si quien descarga se va;
     7. el endpoint: sesión, permiso y método.
       node pruebas/fichas_pdf.test.js
   ========================================================================= */

'use strict';

const path = require('path');
const zlib = require('zlib');
const { EventEmitter } = require('events');

const RAIZ = path.join(__dirname, '..');
const roles = require(path.join(RAIZ, 'roles.js'));
const PDF = require(path.join(RAIZ, 'api', '_pdf.js'));
const { crc32 } = require(path.join(RAIZ, 'api', '_xlsx.js'));
const { crearZip } = require(path.join(RAIZ, 'api', '_zip.js'));
const { fichaCompleta, fichaIncompleta } = require('./_ficha_ficticia');

let pasadas = 0;
let fallidas = 0;
function verificar(nombre, condicion, detalle) {
  if (condicion) { pasadas++; console.log('  OK   ' + nombre); }
  else { fallidas++; console.log('  FALLA ' + nombre + (detalle !== undefined ? '  -> ' + String(detalle).slice(0, 600) : '')); }
}

/* ------------------------------------------------------------------ */
/* La base simulada: cuatro fichas.
     1  fichaCompleta, EBS12, la diligenció 101 el 2026-11-20; Samuel llegó
        en la visita 2 (CF002), el 2026-12-03, con 102.
     2  fichaIncompleta, EBS12, de 102, territorio T49.
     3  fichaIncompleta con otro código, EBS13, de 103, el 2026-11-10.
     4  fichaIncompleta con otro código, EBS12, de 101, el mismo día que la
        2 y con las mismas personas (la segunda, sin documento).
   La EAPB de todos es Coosalud (ESS024), salvo 9990000101 en la 1 (SOS),
   9990000106 en la 1 (sin afiliación) y 9990000202 en la 3 (Sura, que no
   está en la lista de EAPB con contrato: va por su NIT). */

function copia(objeto) { return JSON.parse(JSON.stringify(objeto)); }

/* cat.eapb, lo que hace falta. */
const CATALOGO_EAPB = {
  ESS024: { nit: '800249241', nombre: 'COOSALUD ESS EPS-S' },
  EPS018: { nit: '805001157', nombre: 'ENTIDAD PROMOTORA DE SALUD SERVICIO OCCIDENTAL DE SALUD S.A. S.O.S.' },
  EPS010: { nit: '800088702', nombre: 'EPS SURAMERICANA S.A.' }
};

function ponerEapb(encuesta, numeroId, codigo) {
  encuesta.familias.forEach(function (familia) {
    (familia.integrantes || []).forEach(function (integrante) {
      if (integrante.numeroId === numeroId) integrante.eapb = codigo;
    });
  });
}

const ENCUESTAS = {};
ENCUESTAS['1'] = (function () {
  const e = fichaCompleta('76001-EBS12-EJEM-0001-20261120');
  e.familias[2].integrantes[e.familias[2].integrantes.length - 1].visitaNumero = 2;
  ponerEapb(e, '9990000101', 'EPS018');
  return e;
})();
ENCUESTAS['2'] = fichaIncompleta('76001-EBS12-EJEM-0002-20261120');
ENCUESTAS['3'] = (function () {
  const e = fichaIncompleta('76001-EBS13-EJEM-0003-20261110');
  e.fechaDiligenciamiento = '2026-11-10';
  e.equipoSaludId = 'EBS13';
  ponerEapb(e, '9990000202', 'EPS010');
  return e;
})();
ENCUESTAS['4'] = (function () {
  const e = fichaIncompleta('76001-EBS12-EJEM-0004-20261120');
  e.familias[0].integrantes[1].numeroId = null;
  return e;
})();

const FICHAS = [
  { id: '1', codigo: '76001-EBS12-EJEM-0001-20261120', equipo_salud_id: '12', responsable_id: '101', fecha: '2026-11-20',
    equipo: 'EBS12', territorio: 'T48', autorizados: [], visitas: [{ numero: 2, fecha: '2026-12-03', responsable: '102' }] },
  { id: '2', codigo: '76001-EBS12-EJEM-0002-20261120', equipo_salud_id: '12', responsable_id: '102', fecha: '2026-11-20',
    equipo: 'EBS12', territorio: 'T49', autorizados: [], visitas: [] },
  { id: '3', codigo: '76001-EBS13-EJEM-0003-20261110', equipo_salud_id: '13', responsable_id: '103', fecha: '2026-11-10',
    equipo: 'EBS13', territorio: 'T48', autorizados: [], visitas: [] },
  { id: '4', codigo: '76001-EBS12-EJEM-0004-20261120', equipo_salud_id: '12', responsable_id: '101', fecha: '2026-11-20',
    equipo: 'EBS12', territorio: 'T48', autorizados: [], visitas: [] }
];

/* Los integrantes, en el orden en que los lee api/_ficha_completa.js. */
function personasDe(id) {
  const filas = [];
  ENCUESTAS[id].familias.forEach(function (familia) {
    (familia.integrantes || []).forEach(function (integrante) {
      const posicion = filas.length + 1;
      const eapb = integrante.eapb ? CATALOGO_EAPB[integrante.eapb] : null;
      filas.push({ ficha_id: id, integrante_id: String(Number(id) * 100 + posicion), numero_id: integrante.numeroId,
        visita: integrante.visitaNumero || 1, posicion: String(posicion),
        eapb_nit: integrante.eapb ? (eapb ? eapb.nit : integrante.eapb) : null, eapb_nombre: eapb ? eapb.nombre : null });
    });
  });
  return filas;
}

const NOMBRES = { 101: 'Auxiliar Uno', 102: 'Enfermera Dos', 103: 'Médico Tres' };

function crearBase(opciones) {
  const o = opciones || {};
  const registro = { consultas: [], auditorias: [], eventos: o.eventos || [], lecturas: 0 };
  const pool = {
    query: async function (sql, p) {
      registro.consultas.push(sql);
      if (/FROM aps\.ficha f\s+JOIN aps\.equipo_salud/.test(sql) && /consentimiento/.test(sql)) {
        registro.alcance = p[2];
        const filas = (o.fichas || FICHAS).filter(function (f) {
          const dentro = function (fecha) { return fecha >= p[0] && fecha <= p[1]; };
          return (p[2] === null || p[2].map(String).indexOf(String(f.equipo_salud_id)) !== -1) &&
            (dentro(f.fecha) || f.visitas.some(function (v) { return dentro(v.fecha); }));
        });
        return { rows: copia(filas) };
      }
      if (/row_number\(\) OVER/.test(sql)) {
        if (o.personas) return { rows: o.personas(p[0]) };
        return { rows: [].concat.apply([], p[0].map(personasDe)) };
      }
      if (/FROM cat\.territorio/.test(sql)) {
        return { rows: p[0].map(function (c) { return { codigo: c, nombre: c === 'T48' ? 'San Cayetano' : 'Otro territorio' }; }) };
      }
      if (/SELECT id, nombre_completo FROM aps\.funcionario/.test(sql)) {
        return { rows: p[0].map(function (id) { return { id: id, nombre_completo: NOMBRES[id] }; }) };
      }
      if (/INSERT INTO aud\.acceso_sensible/.test(sql)) {
        registro.eventos.push('auditoria');
        if (o.auditoriaFalla) throw new Error('auditoría caída');
        registro.auditorias.push(p);
        return { rows: [{ accesos: o.auditoriaIncompleta ? p[0].length - 1 : p[0].length, eventos: 1 }] };
      }
      if (/FROM cat\.parametro/.test(sql)) return { rows: [{ valor: '006' }] };
      if (/FROM aps\.ficha f\s+JOIN aps\.funcionario r/.test(sql)) {
        return { rows: p[0].map(function (id) {
          const f = FICHAS.find(function (x) { return x.id === String(id); });
          return { id: id, nombre_completo: NOMBRES[f.responsable_id] };
        }) };
      }
      if (/FROM aps\.visita_ficha v\s+JOIN aps\.funcionario/.test(sql)) {
        const filas = [];
        p[0].forEach(function (id) {
          const f = FICHAS.find(function (x) { return x.id === String(id); });
          f.visitas.forEach(function (v) {
            filas.push({ ficha_id: id, numero: v.numero, fecha: v.fecha, integrantes: 1, nombre_completo: NOMBRES[v.responsable] });
          });
        });
        return { rows: filas };
      }
      if (/familia_antecedente/.test(sql)) return { rows: [] };
      throw new Error('consulta inesperada: ' + sql.slice(0, 200));
    }
  };
  return { pool: pool, registro: registro };
}

/* Los módulos que tocan la base o la sesión, simulados antes de cargar el
   lote. La lectura de fichas devuelve las encuestas inventadas. */
let lecturas = 0;
let usuarioDeLaSesion = null;
let permisoPedido = null;
const poner = function (archivo, exportado) {
  const ruta = path.join(RAIZ, 'api', archivo);
  require.cache[ruta] = { id: ruta, filename: ruta, loaded: true, exports: exportado, children: [], paths: [] };
};
let baseActual = crearBase();
poner('_db.js', { obtenerPool: function () { return baseActual.pool; }, aLaVez: function (p, t) { return Promise.all(t.map(function (f) { return f(); })); } });
poner('_auth.js', { requerirSesion: async function (req, res, opciones) {
  permisoPedido = opciones && opciones.permiso;
  if (!usuarioDeLaSesion) { res.status(401).json({ error: 'Debe iniciar sesión' }); return null; }
  if (opciones && opciones.permiso && !roles.puede(usuarioDeLaSesion.rol, opciones.permiso)) {
    res.status(403).json({ error: 'Su rol no permite esta acción', codigo: 'sin_permiso' });
    return null;
  }
  return usuarioDeLaSesion;
} });
poner('_ficha_completa.js', {
  leerFichasCompletas: async function (pool, ids) {
    lecturas++;
    return ids.map(String).filter(function (id) { return ENCUESTAS[id]; }).map(function (id) {
      return { id: id, encuesta: copia(ENCUESTAS[id]), meta: { estado: 'cerrada', personasPorHabitacion: 2, hacinamiento: false,
        consecutivoVivienda: Number(id), familias: ENCUESTAS[id].familias.map(function (f, i) { return { consecutivo: i + 1 }; }) } };
    });
  },
  nombresDeAcciones: async function () { return { 'NC-AMB-07': 'Visita de seguimiento' }; }
});

const LOTE = require(path.join(RAIZ, 'api', '_fichas_pdf.js'));
const manejador = require(path.join(RAIZ, 'api', 'fichas_pdf.js'));
const FICHA_IMPRESA = require(path.join(RAIZ, 'imprimir_ficha.js'));
const { fichaEnPdf } = require(path.join(RAIZ, 'api', '_ficha_pdf.js'));

function usuario(rol, extra) {
  return Object.assign({ id: 1, rol: rol, equipoSaludId: 12, equiposApoyo: [], funcionarioId: 101, nombre: 'Quien Descarga', documento: '1' }, extra || {});
}

/* Lo que hay dentro de un PDF: el texto de sus contenidos, sin las imágenes. */
function textoDelPdf(pdf) {
  const crudo = pdf.toString('latin1');
  const re = /<<((?:(?!>>\s*stream)[\s\S])*?)>>\s*stream\r?\n/g;
  let texto = '';
  let m;
  while ((m = re.exec(crudo)) !== null) {
    const largo = /\/Length (\d+)/.exec(m[1]);
    if (!largo || /\/Subtype\s*\/Image/.test(m[1])) continue;
    const datos = pdf.slice(m.index + m[0].length, m.index + m[0].length + Number(largo[1]));
    try { texto += zlib.inflateSync(datos).toString('latin1') + '\n'; } catch (error) { texto += datos.toString('latin1'); }
  }
  return texto;
}
const enPdf = function (texto) { return Buffer.from(PDF.aBytes(texto)).toString('latin1'); };

/* El PDF bien formado: cabecera, tabla xref que apunta a cada objeto, y fin. */
function pdfBienFormado(pdf) {
  const crudo = pdf.toString('latin1');
  if (crudo.indexOf('%PDF-1.4') !== 0 || !/%%EOF\s*$/.test(crudo)) return 'sin cabecera o sin %%EOF';
  const inicio = Number(/startxref\s+(\d+)/.exec(crudo.slice(-64))[1]);
  if (crudo.slice(inicio, inicio + 4) !== 'xref') return 'startxref no apunta a xref';
  const filas = crudo.slice(inicio).split(/\r?\n/);
  const total = Number(filas[1].split(' ')[1]);
  for (let i = 1; i < total; i++) {
    const desplazamiento = Number(filas[2 + i].slice(0, 10));
    if (!new RegExp('^' + i + ' 0 obj').test(crudo.slice(desplazamiento, desplazamiento + 16))) return 'xref del objeto ' + i + ' no apunta a él';
  }
  return null;
}

/* El ZIP leído al revés, desde el directorio central. */
function leerZip(buffer) {
  const fin = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const total = buffer.readUInt16LE(fin + 10);
  const tamano = buffer.readUInt32LE(fin + 12);
  const inicio = buffer.readUInt32LE(fin + 16);
  const archivos = [];
  let p = inicio;
  for (let i = 0; i < total; i++) {
    if (buffer.readUInt32LE(p) !== 0x02014b50) return { error: 'directorio central dañado en ' + p };
    const largoNombre = buffer.readUInt16LE(p + 28);
    const local = buffer.readUInt32LE(p + 42);
    const tamanoArchivo = buffer.readUInt32LE(p + 20);
    if (buffer.readUInt32LE(local) !== 0x04034b50) return { error: 'cabecera local dañada en ' + local };
    const datosEn = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const datos = buffer.slice(datosEn, datosEn + tamanoArchivo);
    archivos.push({
      nombre: buffer.slice(p + 46, p + 46 + largoNombre).toString('utf8'),
      utf8: (buffer.readUInt16LE(p + 8) & 0x0800) !== 0,
      metodo: buffer.readUInt16LE(p + 10),
      crcBien: crc32(datos) === buffer.readUInt32LE(p + 16) && buffer.readUInt32LE(local + 14) === buffer.readUInt32LE(p + 16),
      datos: datos
    });
    p += 46 + largoNombre + buffer.readUInt16LE(p + 30) + buffer.readUInt16LE(p + 32);
  }
  return { archivos: archivos, cierraBien: p === inicio + tamano && fin === inicio + tamano && fin + 22 === buffer.length };
}

/* Una respuesta HTTP simulada que acepta escribir por partes. */
function respuestaFalsa(opciones) {
  const o = opciones || {};
  const res = new EventEmitter();
  res.cabeceras = {};
  res.trozos = [];
  res.eventos = o.eventos || [];
  res.statusCode = 200;
  res.cuerpo = null;
  res.terminada = false;
  res.destroyed = false;
  res.headersSent = false;
  res.setHeader = function (k, v) { res.cabeceras[k] = v; };
  res.status = function (n) { res.statusCode = n; return res; };
  res.json = function (c) { res.cuerpo = c; res.headersSent = true; res.terminada = true; res.eventos.push('json'); return res; };
  res.write = function (b) {
    res.headersSent = true;
    res.eventos.push('write');
    res.trozos.push(Buffer.from(b));
    if (o.cortarTras && res.trozos.length >= o.cortarTras && !res.destroyed) {
      res.destroyed = true;
      setImmediate(function () { res.emit('close'); });
    }
    /* A veces el búfer se llena: hay que esperar «drain». */
    const lleno = res.trozos.length % 2 === 0;
    if (lleno) setImmediate(function () { res.emit('drain'); });
    return !lleno;
  };
  res.end = function (b) {
    if (b) res.trozos.push(Buffer.from(b));
    res.headersSent = true;
    res.terminada = true;
    res.eventos.push('end');
    setImmediate(function () { res.emit('close'); });
  };
  res.destroy = function () { res.destroyed = true; res.eventos.push('destroy'); };
  res.contenido = function () { return Buffer.concat(res.trozos); };
  return res;
}

const NOV = { desde: '2026-11-01', hasta: '2026-11-30' };
const DIC = { desde: '2026-12-01', hasta: '2026-12-31' };

async function principal() {
  /* ------------------------------------------------------------------ */
  console.log('\n=== 1. Quién recibe la ficha entera ===');

  verificar('«fichas.pdf» lo tienen todos los niveles, como la impresión de una ficha',
    ['tecnico', 'profesional', 'coordinacion', 'administrador', 'maestro'].every(function (n) {
      return roles.PERMISOS_POR_NIVEL[n].indexOf('fichas.pdf') !== -1;
    }));
  const ficha = { equipoSaludId: 12, responsableId: 101, autorizados: [] };
  const decide = function (u, f) { return roles.accesoAFichaCompleta(u, Object.assign({}, ficha, f || {})).decision; };
  verificar('El técnico: la suya sí, la de otra persona de su EBS no, salvo autorizado',
    decide(usuario('auxiliar_enfermeria')) === 'si' &&
    decide(usuario('auxiliar_enfermeria', { funcionarioId: 102 })) === 'sin_permiso' &&
    decide(usuario('auxiliar_enfermeria', { id: 7, funcionarioId: 102 }), { autorizados: ['7'] }) === 'si');
  verificar('El profesional: cualquiera de su EBS o de los que apoya; de otro EBS, «no existe»',
    decide(usuario('enfermeria', { funcionarioId: 999 })) === 'si' &&
    decide(usuario('enfermeria', { equipoSaludId: 13 })) === 'fuera_de_alcance' &&
    decide(usuario('enfermeria', { equipoSaludId: null, equiposApoyo: [12] })) === 'si');
  verificar('Coordinación, administrador y maestro: cualquiera',
    ['lider_ebs', 'coordinador_ebs', 'administrador', 'maestro'].every(function (rol) {
      return decide(usuario(rol, { equipoSaludId: 99, funcionarioId: 999 })) === 'si';
    }));
  verificar('Un rol que no existe no recibe nada', decide(usuario('inventado')) === 'sin_rol');

  /* ------------------------------------------------------------------ */
  console.log('\n=== 2. El PDF ===');

  verificar('Las letras con tilde van en WinAnsi y los símbolos sin equivalente se escriben con letras',
    Buffer.from(PDF.aBytes('Lucía Ñ ≥ 3')).equals(Buffer.from([0x4c, 0x75, 0x63, 0xed, 0x61, 0x20, 0xd1, 0x20, 0x3e, 0x3d, 0x20, 0x33])),
    Buffer.from(PDF.aBytes('Lucía Ñ ≥ 3')).toString('hex'));
  const renglones = PDF.partir('Una frase bastante larga que no cabe en un renglón angosto', 'normal', 8, 80);
  verificar('El texto se parte en renglones que caben',
    renglones.length > 2 && renglones.every(function (r) { return PDF.medir(r, 'normal', 8) <= 80.01; }), JSON.stringify(renglones));

  const pdfDe = (function () {
    const { obtenerMotor } = require(path.join(RAIZ, 'api', '_validacion.js'));
    const { crearTraductorDeRespuestas } = require(path.join(RAIZ, 'respuestas_ficha.js'));
    const { CAMPOS_FICHA } = require(path.join(RAIZ, 'campos_ficha.js'));
    const vm = require('vm');
    const motor = obtenerMotor();
    const catalogo = function (n) { try { return vm.runInContext(n, motor); } catch (error) { return motor.CATALOGOS_ANEXO[n] || null; } };
    const opciones = {
      motor: Object.assign(Object.create(motor), { sinCodigoDeRegla: require(path.join(RAIZ, 'api', '_excel_fichas.js')).sinCodigoDeRegla }),
      traductor: crearTraductorDeRespuestas(motor, catalogo), campos: CAMPOS_FICHA, copia: null,
      ahora: new Date('2026-12-21T15:00:00Z'), impresaPor: 'Quien Imprime',
      impresion: { estado: 'cerrada', personasPorHabitacion: 2.67, hacinamiento: true, responsable: 'Auxiliar Uno',
        visitas: [{ numero: 2, fecha: '2026-12-03', integrantes: 1, responsable: 'Enfermera Dos' }], antecedentes: {}, acciones: {}, codigosPlano: {} }
    };
    return function (encuesta) { return FICHA_IMPRESA.armar(copia(encuesta), opciones); };
  })();

  const modelo = pdfDe(ENCUESTAS['1']);
  const entera = fichaEnPdf(modelo, { ahora: new Date('2026-12-21T15:00:00Z') });
  verificar('La ficha completa sale como un PDF bien formado', pdfBienFormado(entera) === null, pdfBienFormado(entera));
  const textoEntera = textoDelPdf(entera);
  verificar('  con todas sus personas y el pie de cada página',
    modelo.personas.every(function (p) { return textoEntera.indexOf(String(p.integrante.numeroId)) !== -1; }) &&
    textoEntera.indexOf(enPdf('Datos sensibles de salud (Ley 1581 de 2012)').replace(/[()]/g, function (c) { return '\\' + c; })) !== -1);

  const ana = FICHA_IMPRESA.paraUnaPersona(modelo, 0);
  const pdfAna = fichaEnPdf(ana, { ahora: new Date('2026-12-21T15:00:00Z') });
  const textoAna = textoDelPdf(pdfAna);
  const otras = modelo.personas.slice(1);
  verificar('La hoja de una persona es un PDF bien formado, con su nombre y su documento',
    pdfBienFormado(pdfAna) === null && textoAna.indexOf('9990000101') !== -1 && textoAna.indexOf(enPdf('Lucía')) !== -1);
  verificar('  y sin el documento de ningún otro integrante, ni en el PDF ni en lo que se pinta',
    otras.every(function (p) {
      return textoAna.indexOf(String(p.integrante.numeroId)) === -1 && JSON.stringify(ana).indexOf(String(p.integrante.numeroId)) === -1;
    }), otras.map(function (p) { return p.integrante.numeroId; }).join(','));
  verificar('  ni su nombre',
    otras.every(function (p) { return JSON.stringify(ana).indexOf(p.nombre) === -1 && textoAna.indexOf(enPdf(p.integrante.primerNombre)) === -1; }),
    otras.filter(function (p) { return JSON.stringify(ana).indexOf(p.nombre) !== -1; }).map(function (p) { return p.nombre; }).join(', '));
  verificar('  con su familia (la 1, de 4) y las alertas de su vivienda, su familia y suyas, no las de los demás',
    ana.familias.length === 1 && ana.familias[0].numero === 1 && ana.familias[0].personasTotal === 4 &&
    ana.alertas.length > 0 && ana.alertas.length < modelo.alertas.length &&
    ana.alertas.every(function (a) { return !a.ruta || !/^familias\[\d+\]\.integrantes\[(\d+)\]/.test(a.ruta) || /^familias\[0\]\.integrantes\[0\]/.test(a.ruta); }),
    ana.alertas.length + ' de ' + modelo.alertas.length);

  const samuel = modelo.personas[modelo.personas.length - 1];
  verificar('Quien llegó en la visita 2 (CF002) tiene la fecha de esa visita',
    samuel.visita === 2 && samuel.fechaIso === '2026-12-03' && modelo.personas[0].fechaIso === '2026-11-20');
  const pdfSamuel = textoDelPdf(fichaEnPdf(FICHA_IMPRESA.paraUnaPersona(modelo, modelo.personas.length - 1), { ahora: new Date() }));
  verificar('  y su hoja lo dice: «Caracterizada el 03/12/2026»… o como la escriba la hoja',
    pdfSamuel.indexOf(enPdf(samuel.fechaCaracterizacion)) !== -1, samuel.fechaCaracterizacion);

  /* ------------------------------------------------------------------ */
  console.log('\n=== 3. Los nombres de los archivos ===');

  const f1 = { id: '1', codigo: '76001-EBS12-EJEM-0001-20261120' };
  verificar('Documento y fecha de caracterización: 9990000101_20261120',
    LOTE.nombreDePersona(f1, { numeroId: '9990000101', fecha: '2026-11-20', posicion: 1 }) === '9990000101_20261120');
  verificar('Sin puntos, espacios ni barras en el nombre',
    LOTE.nombreDePersona(f1, { numeroId: ' 1.144/099 023 ', fecha: '2026-11-20', posicion: 1 }) === '1144099023_20261120');
  verificar('Sin documento: el código de la ficha y su lugar en ella',
    LOTE.nombreDePersona(f1, { numeroId: '', fecha: '2026-11-20', posicion: 3 }) === 'SIN-DOCUMENTO_76001-EBS12-EJEM-0001-20261120_I3_20261120');
  const usados = new Set();
  verificar('La misma persona dos veces el mismo día: _2',
    LOTE.nombreUnico('9990000101_20261120', usados) === '9990000101_20261120.pdf' &&
    LOTE.nombreUnico('9990000101_20261120', usados) === '9990000101_20261120_2.pdf');
  verificar('La ficha completa, con su código', LOTE.nombreDeFicha(f1) === '76001-EBS12-EJEM-0001-20261120');
  verificar('El ZIP dice qué trae: modo, período y filtros',
    LOTE.nombreDelLote({ modo: 'persona', desde: '2026-11-01', hasta: '2026-11-30', ebs: 'EBS12', territorio: '' }) ===
      'Fichas_PDF_por_integrante_20261101_20261130_EBS12.zip' &&
    LOTE.nombreDelLote({ modo: 'ficha', desde: '2026-11-01', hasta: '2026-11-30', ebs: '', territorio: 'T48' }) ===
      'Fichas_PDF_completas_20261101_20261130_T48.zip');

  /* ------------------------------------------------------------------ */
  console.log('\n=== 4. El ZIP ===');

  const partes = [];
  const zip = crearZip(async function (b) { partes.push(b); }, { fecha: new Date('2026-12-21T20:30:00Z') });
  await zip.agregar('uno.pdf', Buffer.from('%PDF-1.4 uno'));
  await zip.agregar('Ñandú_dos.txt', Buffer.from('dos'));
  await zip.agregar('vacío.txt', Buffer.alloc(0));
  const total = await zip.terminar();
  const leido = leerZip(Buffer.concat(partes));
  verificar('Se lee de vuelta: tres archivos, sin comprimir, nombres en UTF-8 y CRC correctos',
    !leido.error && leido.cierraBien && leido.archivos.length === 3 &&
    leido.archivos.map(function (a) { return a.nombre; }).join('|') === 'uno.pdf|Ñandú_dos.txt|vacío.txt' &&
    leido.archivos.every(function (a) { return a.metodo === 0 && a.utf8 && a.crcBien; }) &&
    leido.archivos[0].datos.toString() === '%PDF-1.4 uno' && total === Buffer.concat(partes).length, JSON.stringify(leido.error || leido.cierraBien));
  let cerrado = false;
  try { await zip.agregar('otro', Buffer.from('x')); } catch (error) { cerrado = true; }
  verificar('Cerrado, no admite más archivos', cerrado);

  /* ------------------------------------------------------------------ */
  console.log('\n=== 5. El resumen ===');

  const pedido = function (extra) { return LOTE.validarPedido(Object.assign({ formato: 'resumen' }, NOV, extra || {})); };
  verificar('El pedido se valida: fechas reales, un año como máximo, modo, filtros y búsqueda',
    LOTE.validarPedido({ desde: '2026-02-30', hasta: '2026-03-01' }).error &&
    LOTE.validarPedido({ desde: '2025-01-01', hasta: '2026-01-02' }).error &&
    !LOTE.validarPedido({ desde: '2025-01-01', hasta: '2026-01-01' }).error &&
    LOTE.validarPedido({ desde: '2026-11-30', hasta: '2026-11-01' }).error &&
    LOTE.validarPedido(Object.assign({ modo: 'todo' }, NOV)).error &&
    LOTE.validarPedido(Object.assign({ ebs: "EBS12' OR 1=1" }, NOV)).error &&
    LOTE.validarPedido(Object.assign({ responsable: 'abc' }, NOV)).error &&
    LOTE.validarPedido(Object.assign({ eapb: "SOS' --" }, NOV)).error &&
    pedido({ eapb: 'COOSALUD' }).eapb === 'COOSALUD' && pedido().eapb === '' &&
    LOTE.validarPedido(Object.assign({ buscar: '<script>' }, NOV)).error &&
    LOTE.validarPedido(Object.assign({ buscar: '123' }, NOV)).error &&
    !pedido().error && pedido().modo === 'persona' && pedido().formato === 'resumen');
  verificar('Un documento con puntos se busca sin ellos; un código de ficha, sin importar mayúsculas',
    pedido({ buscar: '9.990.000.101' }).buscar.documento === '9990000101' &&
    pedido({ buscar: '76001-ebs12-ejem-0002-20261120' }).buscar.codigo === '76001-EBS12-EJEM-0002-20261120');

  const resumir = async function (u, extra, base) {
    baseActual = base || crearBase();
    return LOTE.resumir(baseActual.pool, pedido(extra), u);
  };

  const profesional = usuario('enfermeria', { funcionarioId: 102 });
  let r = await resumir(profesional);
  verificar('Noviembre, por integrante, el profesional del EBS12: las 8 + 2 + 2 personas de sus fichas, menos quien llegó en diciembre',
    r.archivos === 11 && r.fichas === 3 && r.personas === 11 && r.sinDocumento === 1 && r.ajenas === 0, JSON.stringify(r));
  verificar('  la consulta va acotada a sus EBS, sin datos de personas en el resumen',
    String(baseActual.registro.alcance) === '12' && JSON.stringify(r).indexOf('9990000') === -1 && r.nombreArchivo === 'Fichas_PDF_por_integrante_20261101_20261130.zip');
  verificar('  opciones: su EBS, los territorios con nombre, y sólo él mismo entre quienes caracterizaron',
    r.opciones.ebs.join() === 'EBS12' &&
    JSON.stringify(r.opciones.territorios) === JSON.stringify([{ codigo: 'T48', nombre: 'San Cayetano' }, { codigo: 'T49', nombre: 'Otro territorio' }]) &&
    JSON.stringify(r.opciones.responsables) === JSON.stringify([{ id: '102', nombre: 'Enfermera Dos' }]), JSON.stringify(r.opciones));

  r = await resumir(profesional, DIC);
  verificar('Diciembre: sólo Samuel, que llegó en la visita del 3', r.archivos === 1 && r.fichas === 1 && r.nombreArchivo === null);
  r = await resumir(profesional, Object.assign({ modo: 'ficha' }, DIC));
  verificar('  por ficha, diciembre trae la ficha entera de esa visita', r.archivos === 1 && r.personas === 8);
  r = await resumir(profesional, { modo: 'ficha' });
  verificar('Por ficha, noviembre: tres fichas con sus 12 personas', r.archivos === 3 && r.personas === 12 && r.sinDocumento === 0);

  const tecnico = usuario('auxiliar_enfermeria', { funcionarioId: 101 });
  r = await resumir(tecnico);
  verificar('El técnico sólo baja las que diligenció (7 + 2 personas); las de otra persona de su EBS se cuentan sin decir cuáles',
    r.archivos === 9 && r.fichas === 2 && r.ajenas === 1, JSON.stringify(r));
  r = await resumir(usuario('auxiliar_enfermeria', { id: 9, funcionarioId: 101 }), null, crearBase({
    fichas: FICHAS.map(function (f) { return f.id === '2' ? Object.assign({}, f, { autorizados: ['9'] }) : f; })
  }));
  verificar('  con una autorización vigente, también esa', r.archivos === 11 && r.ajenas === 0, JSON.stringify(r));

  const coordinacion = usuario('lider_ebs', { equipoSaludId: null, funcionarioId: 500 });
  r = await resumir(coordinacion);
  verificar('La coordinación ve todos los EBS y a todo el personal',
    baseActual.registro.alcance === null && r.archivos === 13 && r.opciones.ebs.join() === 'EBS12,EBS13' &&
    r.opciones.responsables.map(function (p) { return p.nombre; }).join() === 'Auxiliar Uno,Enfermera Dos,Médico Tres', JSON.stringify(r.opciones));
  verificar('  las EAPB del período, por entidad y con su nombre corto, «Sin afiliación» al final',
    JSON.stringify(r.opciones.eapbs) === JSON.stringify([{ clave: 'COOSALUD', nombre: 'Coosalud' }, { clave: 'SOS', nombre: 'SOS' },
      { clave: '800088702', nombre: 'Sura' }, { clave: 'SIN_AFILIACION', nombre: 'Sin afiliación' }]), JSON.stringify(r.opciones.eapbs));
  r = await resumir(coordinacion, { ebs: 'EBS13' });
  verificar('  filtro por EBS', r.archivos === 2 && r.fichas === 1 && r.nombreArchivo === 'Fichas_PDF_por_integrante_20261101_20261130_EBS13.zip');
  r = await resumir(coordinacion, { territorio: 'T49' });
  verificar('  por territorio: los EBS que se ofrecen son los de ese territorio, los territorios todos',
    r.archivos === 2 && r.opciones.ebs.join() === 'EBS12' && r.opciones.territorios.length === 2);
  r = await resumir(coordinacion, { responsable: '102' });
  verificar('  por quien caracterizó', r.archivos === 2 && r.fichas === 1);
  r = await resumir(coordinacion, Object.assign({ responsable: '102' }, DIC));
  verificar('  en la visita 2 cuenta quien hizo esa visita, no quien diligenció la ficha', r.archivos === 1);
  r = await resumir(coordinacion, { eapb: 'COOSALUD' });
  verificar('  por EAPB: las personas que tenían esa EAPB en esa visita, y el ZIP lo dice',
    r.archivos === 10 && r.fichas === 4 && r.nombreArchivo === 'Fichas_PDF_por_integrante_20261101_20261130_COOSALUD.zip' &&
    r.opciones.eapbs.length === 4, JSON.stringify(r));
  r = await resumir(coordinacion, { eapb: '800088702' });
  verificar('  una EAPB sin contrato va por su NIT; los EBS que se ofrecen son los de quienes están en ella',
    r.archivos === 1 && r.fichas === 1 && r.opciones.ebs.join() === 'EBS13', JSON.stringify(r));
  r = await resumir(coordinacion, { eapb: 'SIN_AFILIACION' });
  verificar('  «Sin afiliación»: quien no tiene EAPB', r.archivos === 1 && r.fichas === 1, JSON.stringify(r));
  r = await resumir(coordinacion, { eapb: 'SOS', modo: 'ficha' });
  verificar('  por ficha, entran enteras las fichas con alguien de esa EAPB', r.archivos === 1 && r.personas === 8, JSON.stringify(r));
  r = await resumir(tecnico, { eapb: 'COOSALUD' });
  verificar('  con filtro de EAPB no se cuentan las fichas que no puede imprimir', r.archivos === 7 && r.ajenas === 0, JSON.stringify(r));
  r = await resumir(coordinacion, { buscar: '9.990.000.201' });
  verificar('  por documento: esa persona en cada ficha donde está', r.archivos === 3 && r.fichas === 3);
  r = await resumir(coordinacion, { buscar: '76001-ebs12-ejem-0001-20261120' });
  verificar('  por código de ficha: sus personas del período', r.archivos === 7 && r.fichas === 1);

  r = await resumir(usuario('enfermeria', { equipoSaludId: null, equiposApoyo: [] }));
  verificar('Sin EBS asignado no hay fichas que consultar', r.sinEquipo === true);

  /* ------------------------------------------------------------------ */
  console.log('\n=== 6. La descarga ===');

  const descargar = async function (u, extra, opciones) {
    const o = opciones || {};
    const eventos = [];
    baseActual = o.base || crearBase({ eventos: eventos });
    if (o.base) baseActual.registro.eventos = eventos;
    const res = respuestaFalsa({ eventos: eventos, cortarTras: o.cortarTras });
    usuarioDeLaSesion = u;
    const callar = console.error;
    console.error = function () {};
    await manejador({ method: 'POST', body: Object.assign({ formato: 'pdf' }, NOV, extra || {}), query: {}, headers: {} }, res);
    console.error = callar;
    await new Promise(function (listo) { setImmediate(listo); });
    return { res: res, eventos: eventos, registro: baseActual.registro };
  };

  let d = await descargar(profesional);
  const zipNov = leerZip(d.res.contenido());
  const nombres = zipNov.archivos ? zipNov.archivos.map(function (a) { return a.nombre; }) : [];
  verificar('Noviembre por integrante: un ZIP con un PDF por persona',
    d.res.statusCode === 200 && d.res.cabeceras['Content-Type'] === 'application/zip' &&
    d.res.cabeceras['X-Nombre-Archivo'] === 'Fichas_PDF_por_integrante_20261101_20261130.zip' &&
    d.res.cabeceras['X-Archivos'] === '11' && zipNov.cierraBien && zipNov.archivos.length === 11, JSON.stringify(nombres));
  verificar('  cada uno <documento>_<AAAAMMDD>.pdf; la persona repetida el mismo día, con _2; sin documento, con la ficha',
    nombres.indexOf('9990000101_20261120.pdf') !== -1 && nombres.indexOf('9990107_20261120.pdf') !== -1 &&
    nombres.indexOf('9990000201_20261120.pdf') !== -1 && nombres.indexOf('9990000201_20261120_2.pdf') !== -1 &&
    nombres.indexOf('SIN-DOCUMENTO_76001-EBS12-EJEM-0004-20261120_I2_20261120.pdf') !== -1 &&
    nombres.indexOf('9990000108_20261203.pdf') === -1, nombres.join(', '));
  verificar('  cada PDF bien formado y con la persona que dice su nombre',
    zipNov.archivos.every(function (a) {
      const documento = a.nombre.split('_')[0];
      return pdfBienFormado(a.datos) === null && (documento === 'SIN-DOCUMENTO' || textoDelPdf(a.datos).indexOf(documento) !== -1);
    }));
  verificar('  la auditoría va antes del primer byte', d.eventos.indexOf('auditoria') !== -1 && d.eventos.indexOf('auditoria') < d.eventos.indexOf('write'),
    d.eventos.slice(0, 4).join(','));
  const aud = d.registro.auditorias[0];
  const detalle = aud ? JSON.parse(aud[5]) : {};
  verificar('  una fila por persona (ficha e integrante), quién y el grupo «impresion_lote»',
    aud && aud[0].length === 11 && aud[1].length === 11 && aud[1].every(Boolean) && aud[0][0] === '1' && aud[1][0] === '101' &&
    aud[2] === 102 && aud[3] === 'impresion_lote', JSON.stringify(aud && aud.slice(0, 4)));
  verificar('  y el evento del lote, sin documentos', aud && aud[4] === 'pdf_por_integrante' && detalle.archivos === 11 &&
    detalle.archivo === 'Fichas_PDF_por_integrante_20261101_20261130.zip' && aud[5].indexOf('9990000') === -1, aud && aud[5]);
  verificar('  y el turno queda libre al terminar', LOTE.enCurso.total === 0 && LOTE.enCurso.usuarios.size === 0);

  d = await descargar(usuario('lider_ebs', { equipoSaludId: null, funcionarioId: 500 }), { eapb: 'SOS' });
  const detalleEapb = d.registro.auditorias[0] ? JSON.parse(d.registro.auditorias[0][5]) : {};
  verificar('Con filtro de EAPB sale sólo esa persona, y el evento guarda la EAPB del filtro',
    d.res.cabeceras['X-Nombre-Archivo'] === '9990000101_20261120.pdf' && detalleEapb.filtros && detalleEapb.filtros.eapb === 'SOS' &&
    detalleEapb.archivos === 1, JSON.stringify(detalleEapb));

  d = await descargar(profesional, DIC);
  verificar('Un solo archivo: el PDF mismo, con el documento y la fecha de su visita',
    d.res.cabeceras['Content-Type'] === 'application/pdf' && d.res.cabeceras['X-Nombre-Archivo'] === '9990000108_20261203.pdf' &&
    d.res.cabeceras['Content-Disposition'] === 'attachment; filename="9990000108_20261203.pdf"' &&
    pdfBienFormado(d.res.contenido()) === null && Number(d.res.cabeceras['Content-Length']) === d.res.contenido().length);

  d = await descargar(coordinacion, { modo: 'ficha' });
  const zipFichas = leerZip(d.res.contenido());
  verificar('Por ficha: un PDF por ficha, con su código, y una fila de auditoría por ficha',
    zipFichas.archivos && zipFichas.archivos.map(function (a) { return a.nombre; }).sort().join() ===
      ['76001-EBS12-EJEM-0001-20261120.pdf', '76001-EBS12-EJEM-0002-20261120.pdf', '76001-EBS12-EJEM-0004-20261120.pdf',
        '76001-EBS13-EJEM-0003-20261110.pdf'].join() &&
    d.registro.auditorias[0][0].length === 4 && d.registro.auditorias[0][1].every(function (x) { return x === null; }) &&
    d.registro.auditorias[0][4] === 'pdf_por_ficha');

  d = await descargar(profesional, null, { base: crearBase({ auditoriaFalla: true }) });
  verificar('Si la auditoría falla, no sale nada', d.res.statusCode === 500 && d.res.trozos.length === 0 && d.eventos.indexOf('write') === -1);
  d = await descargar(profesional, null, { base: crearBase({ auditoriaIncompleta: true }) });
  verificar('  ni si quedó incompleta', d.res.statusCode === 500 && d.res.trozos.length === 0);
  d = await descargar(profesional, { buscar: '1234567' });
  verificar('Sin nada que entregar: 404, sin auditoría', d.res.statusCode === 404 && d.registro.auditorias.length === 0);

  d = await descargar(profesional, null, { base: crearBase({ personas: function (ids) {
    const filas = [];
    for (let i = 1; i <= LOTE.MAX_ARCHIVOS + 1; i++) filas.push({ ficha_id: ids[0], integrante_id: String(i), numero_id: String(10000000 + i), visita: 1, posicion: String(i) });
    return filas;
  } }) });
  verificar('Más de ' + LOTE.MAX_ARCHIVOS + ' archivos: 400 antes de generar nada', d.res.statusCode === 400 && d.res.cuerpo.codigo === 'tope' &&
    d.registro.auditorias.length === 0);

  LOTE.enCurso.usuarios.add('1');
  LOTE.enCurso.total++;
  d = await descargar(profesional);
  verificar('Una descarga a la vez por persona: 429', d.res.statusCode === 429 && d.res.cuerpo.codigo === 'en_curso');
  LOTE.enCurso.usuarios.delete('1');
  LOTE.enCurso.total++;
  d = await descargar(profesional);
  verificar('  y dos a la vez en todo el servidor', d.res.statusCode === 429 && d.res.cuerpo.codigo === 'ocupado');
  LOTE.enCurso.total -= 2;

  const leidasAntes = lecturas;
  d = await descargar(coordinacion, null, { cortarTras: 2 });
  verificar('Si quien descarga se va, se deja de generar y el turno queda libre',
    d.res.eventos.indexOf('end') === -1 && d.res.trozos.length <= 3 && LOTE.enCurso.total === 0 && lecturas - leidasAntes === 1,
    d.res.trozos.length + ' trozos, ' + d.res.eventos.join(','));

  /* ------------------------------------------------------------------ */
  console.log('\n=== 7. El endpoint ===');

  usuarioDeLaSesion = profesional;
  let res = respuestaFalsa();
  await manejador({ method: 'GET', body: {}, query: {}, headers: {} }, res);
  verificar('Sólo POST: 405, sin caché', res.statusCode === 405 && res.cabeceras['Cache-Control'] === 'no-store');
  res = respuestaFalsa();
  baseActual = crearBase();
  await manejador({ method: 'POST', body: Object.assign({ formato: 'resumen' }, NOV), query: {}, headers: {} }, res);
  verificar('Pide sesión con el permiso «fichas.pdf» y responde el resumen', permisoPedido === 'fichas.pdf' && res.statusCode === 200 && res.cuerpo.archivos === 11);
  usuarioDeLaSesion = null;
  res = respuestaFalsa();
  await manejador({ method: 'POST', body: Object.assign({ formato: 'pdf' }, NOV), query: {}, headers: {} }, res);
  verificar('Sin sesión no responde nada por su cuenta', res.statusCode === 401 && res.trozos.length === 0);
  usuarioDeLaSesion = usuario('enfermeria', { equipoSaludId: null, equiposApoyo: [] });
  res = respuestaFalsa();
  await manejador({ method: 'POST', body: Object.assign({ formato: 'pdf' }, NOV), query: {}, headers: {} }, res);
  verificar('Sin EBS asignado: 403 con el motivo', res.statusCode === 403 && res.cuerpo.codigo === 'sin_equipo');
  usuarioDeLaSesion = profesional;
  res = respuestaFalsa();
  await manejador({ method: 'POST', body: { formato: 'pdf', desde: '2026-11-01' }, query: {}, headers: {} }, res);
  verificar('Un pedido mal formado: 400', res.statusCode === 400);

  console.log('\n---------------------------------------------');
  console.log('Pasadas: ' + pasadas + '   Fallidas: ' + fallidas);
  if (fallidas > 0) process.exitCode = 1;
}

principal().catch(function (error) {
  console.error(error);
  process.exitCode = 1;
});
