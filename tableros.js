/* =========================================================
   Encuesta_APS — Apartado «Reportes» y tablero de población
   ---------------------------------------------------------
   Para la coordinación del EBS (la coordinadora y los líderes de zona), el
   administrador y el maestro. Se abre desde el menú del chip de usuario
   (sesion.js) con «Reportes».

   El apartado reúne tres vistas bajo un mismo menú lateral (#reportesMenu):
     - Tablero de población (esta vista): una sola página con lo esencial
       para el seguimiento —cuánto se caracterizó, quiénes requieren
       atención prioritaria, el riesgo de las familias y las necesidades por
       atender—; el detalle de cada ficha sale en las descargas;
     - Productividad (productividad.js);
     - Descargas (reporte.js): las fichas en Excel y el archivo plano SI-APS,
       cada una con su ítem en el menú.

   El tablero pide a /api/productividad?tablero=1 las cuentas de un período
   —de cada vivienda, su visita más reciente— con filtros de EBS, comuna y
   territorio; volver a abrirlo pinta sin pedir nada. El servidor manda
   códigos de catálogo y aquí se nombran con catalogos.js, la misma fuente
   que el formulario.

   Cada panel se describe primero como datos (una «especificación») y
   después se pinta; la tabla de cada panel y la descarga para Excel salen
   de la misma especificación, así que las cifras siempre coinciden.

   Todo lo que viene del servidor se pinta con textContent.
   ========================================================= */

(function () {
  'use strict';

  if (typeof SESION === 'undefined') return;

  const $ = function (id) { return document.getElementById(id); };
  const PERMISO = 'productividad.ver';
  const VISTAS_DEL_APARTADO = ['tableros', 'productividad', 'reporte'];
  /* «Todo el registro» empieza con el SI-APS (2024). */
  const INICIO_DEL_REGISTRO = '2024-01-01';

  /* ---------------------------------------------------------
     Utilidades
     --------------------------------------------------------- */

  function elemento(etiqueta, clase, texto) {
    const el = document.createElement(etiqueta);
    if (clase) el.className = clase;
    if (texto !== undefined && texto !== null) el.textContent = texto;
    return el;
  }

  function icono(nombre) {
    const i = elemento('i', 'ph ' + nombre);
    i.setAttribute('aria-hidden', 'true');
    return i;
  }

  function fechaIso(fecha) {
    return fecha.getFullYear() + '-' + String(fecha.getMonth() + 1).padStart(2, '0') + '-' +
      String(fecha.getDate()).padStart(2, '0');
  }

  function deIso(texto) {
    const p = String(texto || '').split('-').map(Number);
    return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
  }

  function fechaCorta(iso) {
    if (!iso) return '—';
    return deIso(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function cantidad(n) {
    return typeof formatearCantidad === 'function' ? formatearCantidad(n) : String(n);
  }

  /* «45,5 %»: coma decimal y espacio antes del signo, como se escribe en
     Colombia. Sin base no hay porcentaje. */
  function porcentaje(parte, total) {
    if (!total) return '—';
    return (parte / total * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' %';
  }

  function segun(n, uno, varios) { return n === 1 ? uno : varios; }

  /* ---------------------------------------------------------
     Catálogos que el instrumento no trae como lista
     --------------------------------------------------------- */

  /* Curso de vida de la Resolución 3280 de 2018, del mayor al menor: así se
     lee una pirámide. */
  const CURSOS_DE_VIDA = [
    { valor: 'vejez', etiqueta: 'Vejez (60 años y más)' },
    { valor: 'adultez', etiqueta: 'Adultez (29 a 59)' },
    { valor: 'juventud', etiqueta: 'Juventud (18 a 28)' },
    { valor: 'adolescencia', etiqueta: 'Adolescencia (12 a 17)' },
    { valor: 'infancia', etiqueta: 'Infancia (6 a 11)' },
    { valor: 'primera_infancia', etiqueta: 'Primera infancia (0 a 5)' }
  ];

  /* RN-221: la misma escala y los mismos nombres del semáforo del plan. */
  const RIESGO_FAMILIAR = [
    { valor: 'sin_riesgo', etiqueta: 'Sin riesgo', tono: 'ok' },
    { valor: 'bajo', etiqueta: 'Riesgo bajo', tono: 'bajo' },
    { valor: 'medio', etiqueta: 'Riesgo medio', tono: 'medio' },
    { valor: 'alto', etiqueta: 'Riesgo alto', tono: 'alto' }
  ];

  /* Lo que no es una categoría del dato sino su ausencia: va al final y
     apagado, para que no compita con lo que sí se registró. */
  const RESIDUALES = ['ninguna', 'no_aplica', 'sin_dato', 'sin_discapacidad', 'no_registra'];
  const ETIQUETAS_SUELTAS = { sin_dato: 'Sin dato', no_aplica: 'No aplica', ninguna: 'Ninguna', sin: 'Sin comuna' };

  function esResidual(valor) { return RESIDUALES.indexOf(valor) !== -1; }

  /* Una opción que el catálogo ya no ofrece sólo aparece si tiene datos. */
  function ofrecida(opcion, n) { return opcion.vigente !== false || n > 0; }

  function etiquetaComuna(valor) {
    if (!valor || valor === 'sin') return 'Sin comuna';
    return valor === 'Rural' ? 'Zona rural' : 'Comuna ' + valor;
  }

  function nombreTerritorio(valor) {
    return typeof etiquetaTerritorio === 'function' ? etiquetaTerritorio(valor) : valor;
  }

  /* ---------------------------------------------------------
     De la respuesta a las filas de un panel
     --------------------------------------------------------- */

  function serie(d, dim) { return (d.dimensiones && d.dimensiones[dim]) || []; }

  function total(d, clave) { return (d.totales && d.totales[clave]) || 0; }

  /* Cuenta por valor, sumando los sexos. */
  function conteoPorValor(d, dim) {
    const conteo = new Map();
    serie(d, dim).forEach(function (f) {
      conteo.set(f.valor, (conteo.get(f.valor) || 0) + f.n);
    });
    return conteo;
  }

  /* Filas con la etiqueta del catálogo. `escala`: la dimensión es una escala
     ordenada (el riesgo familiar) y se muestra completa, en su orden y con
     sus ceros; si no, sólo lo registrado, de mayor a menor. Lo residual
     siempre al final. */
  function filasDe(d, dim, lista, opciones) {
    const o = opciones || {};
    const conteo = conteoPorValor(d, dim);
    const filas = [];
    (lista || []).forEach(function (op, i) {
      if (o.excluir && o.excluir.indexOf(op.valor) !== -1) return;
      const n = conteo.get(op.valor) || 0;
      if (!ofrecida(op, n)) return;
      filas.push({ valor: op.valor, etiqueta: op.etiqueta, tono: op.tono, n: n, orden: i });
    });
    conteo.forEach(function (n, valor) {
      if (filas.some(function (f) { return f.valor === valor; })) return;
      if (o.excluir && o.excluir.indexOf(valor) !== -1) return;
      filas.push({ valor: valor, etiqueta: o.nombrar ? o.nombrar(valor) : (ETIQUETAS_SUELTAS[valor] || valor), n: n, orden: 900 });
    });
    const visibles = filas.filter(function (f) { return o.escala ? (f.n > 0 || f.orden < 900) && !(esResidual(f.valor) && f.n === 0) : f.n > 0; });
    visibles.forEach(function (f) { f.apagada = esResidual(f.valor); });
    return visibles.sort(function (a, b) {
      if (a.apagada !== b.apagada) return a.apagada ? 1 : -1;
      if (o.escala) return a.orden - b.orden;
      return b.n - a.n || a.orden - b.orden || String(a.etiqueta).localeCompare(String(b.etiqueta), 'es');
    });
  }

  /* Filas por sexo para las pirámides y los espejos. */
  function filasPorSexo(d, dim, lista, opciones) {
    const o = opciones || {};
    const porValor = new Map();
    serie(d, dim).forEach(function (f) {
      if (o.excluir && o.excluir.indexOf(f.valor) !== -1) return;
      const fila = porValor.get(f.valor) || { hombre: 0, mujer: 0, intersexual: 0 };
      if (f.sexo === 'hombre' || f.sexo === 'mujer' || f.sexo === 'intersexual') fila[f.sexo] += f.n;
      porValor.set(f.valor, fila);
    });
    const filas = [];
    (lista || []).forEach(function (op, i) {
      if (o.excluir && o.excluir.indexOf(op.valor) !== -1) return;
      const c = porValor.get(op.valor) || { hombre: 0, mujer: 0, intersexual: 0 };
      if (!ofrecida(op, c.hombre + c.mujer + c.intersexual)) return;
      filas.push({ valor: op.valor, etiqueta: op.etiqueta, hombre: c.hombre, mujer: c.mujer, intersexual: c.intersexual, orden: i });
    });
    porValor.forEach(function (c, valor) {
      if (filas.some(function (f) { return f.valor === valor; })) return;
      filas.push({ valor: valor, etiqueta: ETIQUETAS_SUELTAS[valor] || valor, hombre: c.hombre, mujer: c.mujer,
        intersexual: c.intersexual, orden: 900 });
    });
    const suma = function (f) { return f.hombre + f.mujer + f.intersexual; };
    const visibles = filas.filter(function (f) { return o.escala ? suma(f) > 0 || f.orden < 900 : suma(f) > 0; });
    visibles.forEach(function (f) { f.apagada = esResidual(f.valor); });
    return visibles.sort(function (a, b) {
      if (a.apagada !== b.apagada) return a.apagada ? 1 : -1;
      if (o.escala) return a.orden - b.orden;
      return suma(b) - suma(a) || a.orden - b.orden;
    });
  }

  function sumaDe(filas) { return filas.reduce(function (s, f) { return s + f.n; }, 0); }

  /* ---------------------------------------------------------
     El tablero y sus paneles
     ---------------------------------------------------------
     Sólo lo que sirve para el seguimiento, en una página. Cada panel: id,
     ancho (columnas de 12) y construir(d) → especificación { tipo, titulo,
     sub, item, ... } que pinta y tabula lo mismo. El ítem del instrumento
     va sólo en la descarga, para cruzarla con el anexo; en pantalla, cada
     panel dice en palabras qué cuenta. */

  const TABLERO = {
    titulo: 'Tablero de población',
    descripcion: 'Lo esencial para el seguimiento: cuánto se ha caracterizado, quiénes requieren atención primero y qué necesidades hay por atender.'
  };

  /* Suma las cuentas de una dimensión cuyos valores cumplen la condición. */
  function sumaSi(d, dim, condicion) {
    let n = 0;
    conteoPorValor(d, dim).forEach(function (cuenta, valor) { if (condicion(valor)) n += cuenta; });
    return n;
  }

  function es() {
    const valores = Array.prototype.slice.call(arguments);
    return function (valor) { return valores.indexOf(valor) !== -1; };
  }

  /* Las clasificaciones antropométricas que el catálogo marca con una
     prioridad de atención: déficit o exceso de peso. */
  function conAlertaNutricional(valor) {
    return CAT_CLASIFICACION_ANTROPOMETRICA.some(function (o) { return o.valor === valor && !!o.prioridad; });
  }

  const PANELES = [
    { id: 'cadena', ancho: 12, construir: function (d) {
      const sinCaracterizar = Math.max(0, total(d, 'hogaresDeclarados') - total(d, 'hogares'));
      return {
        tipo: 'cadena', titulo: 'Población caracterizada', sub: 'De cada vivienda cuenta su visita más reciente',
        niveles: [
          { etiqueta: 'Viviendas', icono: 'ph-house-line', valor: total(d, 'viviendas') },
          { etiqueta: 'Hogares', icono: 'ph-door-open', valor: total(d, 'hogares'),
            aviso: sinCaracterizar ? cantidad(sinCaracterizar) + segun(sinCaracterizar, ' hogar declarado sin caracterizar', ' hogares declarados sin caracterizar') : '' },
          { etiqueta: 'Familias', icono: 'ph-users-three', valor: total(d, 'familias') },
          { etiqueta: 'Personas', icono: 'ph-user', valor: total(d, 'personas') }
        ]
      };
    } },
    { id: 'prioritarios', ancho: 12, construir: function (d) {
      const personas = total(d, 'personas');
      const parte = function (n) { return porcentaje(n, personas) + ' de las personas'; };
      const preguntadas = total(d, 'preguntadasGestacion');
      return {
        tipo: 'tejas', titulo: 'Atención prioritaria', sub: 'Personas de los grupos que el plan de cuidado atiende primero',
        tejas: [
          { etiqueta: 'Gestantes', icono: 'ph-baby-carriage', valor: total(d, 'gestantes'),
            detalle: preguntadas ? 'de ' + cantidad(preguntadas) + segun(preguntadas, ' mujer a quien se preguntó', ' mujeres a quienes se preguntó') : 'nadie respondió la pregunta' },
          { etiqueta: 'Con discapacidad', icono: 'ph-wheelchair', valor: total(d, 'discapacidad'), detalle: parte(total(d, 'discapacidad')) },
          { etiqueta: 'Primera infancia', icono: 'ph-baby', valor: total(d, 'primeraInfancia'), detalle: '0 a 5 años · ' + porcentaje(total(d, 'primeraInfancia'), personas) },
          { etiqueta: 'Personas mayores', icono: 'ph-person-simple-walk', valor: total(d, 'mayores'), detalle: '60 años y más · ' + porcentaje(total(d, 'mayores'), personas) },
          { etiqueta: 'Víctimas del conflicto armado', icono: 'ph-hand-heart', valor: total(d, 'victimas'), detalle: parte(total(d, 'victimas')) }
        ]
      };
    } },
    { id: 'cursoVida', ancho: 7, construir: function (d) {
      return { tipo: 'espejo', titulo: 'Personas por curso de vida y sexo', sub: 'Edad cumplida el día de la visita (Resolución 3280)',
        item: '64 y 66', filas: filasPorSexo(d, 'cursoVida', CURSOS_DE_VIDA, { escala: true }) };
    } },
    { id: 'riesgo', ancho: 5, construir: function (d) {
      return { tipo: 'composicion', titulo: 'Riesgo familiar', sub: 'Familias según el riesgo que calcula la ficha con lo registrado',
        filas: filasDe(d, 'riesgoFamiliar', RIESGO_FAMILIAR, { escala: true }), base: total(d, 'familias'), unidad: ['familia', 'familias'] };
    } },
    /* Cada medidor dice qué parte de un grupo necesita una gestión; el total
       es quien respondió la pregunta, no toda la población. */
    { id: 'necesidades', ancho: 12, construir: function (d) {
      return { tipo: 'medidores', titulo: 'Necesidades por atender', sub: 'Qué parte de cada grupo necesita una gestión del equipo',
        medidores: [
          { etiqueta: 'Personas sin afiliación al sistema de salud', item: '75',
            n: sumaSi(d, 'regimen', es('no_afiliado')), total: total(d, 'personas'), unidad: ['persona', 'personas'] },
          { etiqueta: 'Personas con alguna barrera para recibir sus atenciones', item: '89',
            n: total(d, 'conBarreras'), total: total(d, 'respondieronBarreras'), unidad: ['persona que respondió', 'personas que respondieron'] },
          { etiqueta: 'Personas con una condición de salud que no reciben atención ni tratamiento', item: '103',
            n: sumaSi(d, 'tratamiento', es('no')), total: sumaSi(d, 'tratamiento', es('si', 'no')),
            unidad: ['persona con alguna condición', 'personas con alguna condición'] },
          { etiqueta: 'Personas con alerta nutricional por déficit o exceso de peso', item: '96',
            n: sumaSi(d, 'antropometria', conAlertaNutricional), total: sumaSi(d, 'antropometria', function () { return true; }),
            unidad: ['persona valorada', 'personas valoradas'] },
          { etiqueta: 'Menores de 6 meses sin lactancia materna exclusiva', item: '91',
            n: sumaSi(d, 'lactancia', es('no')), total: sumaSi(d, 'lactancia', es('si', 'no')), unidad: ['menor de 6 meses', 'menores de 6 meses'] },
          { etiqueta: 'Viviendas con hacinamiento', item: '33',
            n: total(d, 'hacinamiento'), total: total(d, 'viviendas'), unidad: ['vivienda', 'viviendas'] }
        ] };
    } },
    { id: 'enfermedades', ancho: 7, construir: function (d) {
      return { tipo: 'barras', titulo: 'Enfermedades crónicas diagnosticadas', sub: 'Personas con cada enfermedad no transmisible; una persona puede tener varias', item: '100',
        filas: filasDe(d, 'enfermedadesNT', CAT_ENFERMEDADES_NO_TRANSMISIBLES, { excluir: ['ninguna'] }),
        base: total(d, 'personas'), unidad: ['persona', 'personas'] };
    } },
    /* Con una comuna elegida, una barra por comuna ya no dice nada: se abre
       en sus territorios. */
    { id: 'ubicacion', ancho: 5, construir: function (d) {
      const comuna = d.filtros && d.filtros.comuna;
      if (comuna) {
        return { tipo: 'barras', titulo: 'Viviendas por territorio', sub: 'Dónde están las viviendas caracterizadas · ' + etiquetaComuna(comuna),
          filas: filasDe(d, 'territorio', [], { nombrar: nombreTerritorio }), base: total(d, 'viviendas'), unidad: ['vivienda', 'viviendas'] };
      }
      return { tipo: 'barras', titulo: 'Viviendas por comuna', sub: 'Dónde están las viviendas caracterizadas',
        filas: filasDe(d, 'comuna', [], { nombrar: etiquetaComuna }), base: total(d, 'viviendas'), unidad: ['vivienda', 'viviendas'] };
    } }
  ];

  /* ---------------------------------------------------------
     Tabla de una especificación (la misma para la vista de tabla y el CSV)
     --------------------------------------------------------- */

  function tablaDe(spec) {
    if (spec.tipo === 'cadena') {
      return { columnas: ['Nivel', 'Cantidad'],
        filas: spec.niveles.map(function (n) { return [n.etiqueta, n.valor]; }) };
    }
    if (spec.tipo === 'tejas') {
      return { columnas: ['Grupo', 'Personas', 'Detalle'],
        filas: spec.tejas.map(function (t) { return [t.etiqueta, t.valor, t.detalle || '']; }) };
    }
    if (spec.tipo === 'medidores') {
      return { columnas: ['Indicador', 'Cantidad', 'De', 'Porcentaje'],
        filas: spec.medidores.map(function (m) { return [m.etiqueta, m.n, m.total, porcentaje(m.n, m.total)]; }) };
    }
    if (spec.tipo === 'espejo') {
      const conIntersexual = spec.filas.some(function (f) { return f.intersexual > 0; });
      return { columnas: ['Categoría', 'Hombres', 'Mujeres'].concat(conIntersexual ? ['Intersexual'] : []).concat(['Total']),
        filas: spec.filas.map(function (f) {
          return [f.etiqueta, f.hombre, f.mujer].concat(conIntersexual ? [f.intersexual] : []).concat([f.hombre + f.mujer + f.intersexual]);
        }) };
    }
    /* La composición reparte su propio total: los grados suman el 100 %. */
    const base = spec.tipo === 'composicion' ? sumaDe(spec.filas) : spec.base;
    return { columnas: ['Categoría', 'Cantidad', 'Porcentaje'],
      filas: spec.filas.map(function (f) { return [f.etiqueta, f.n, porcentaje(f.n, base)]; }) };
  }

  function sinDatos(spec) {
    if (spec.tipo === 'cadena' || spec.tipo === 'tejas') return false;
    if (spec.tipo === 'medidores') return spec.medidores.every(function (m) { return !m.n && !m.total; });
    if (spec.tipo === 'espejo') return spec.filas.every(function (f) { return !(f.hombre + f.mujer + f.intersexual); });
    return spec.filas.every(function (f) { return !f.n; });
  }

  /* ---------------------------------------------------------
     Pintar las especificaciones
     --------------------------------------------------------- */

  function pintarCadena(spec) {
    const lista = elemento('ol', 'cadena tablero-cadena');
    spec.niveles.forEach(function (n, i) {
      const li = elemento('li', 'cadena__nivel' + (n.valor === 0 ? ' cadena__nivel--cero' : ''));
      if (i > 0) {
        const conector = elemento('span', 'cadena__conector');
        conector.setAttribute('aria-hidden', 'true');
        conector.appendChild(icono('ph-caret-right'));
        li.appendChild(conector);
      }
      const chip = elemento('span', 'cadena__icono');
      chip.setAttribute('aria-hidden', 'true');
      chip.appendChild(icono(n.icono));
      li.appendChild(chip);
      const valor = elemento('span', 'cadena__valor', cantidad(n.valor));
      valor.dataset.cifra = String(n.valor);
      li.appendChild(valor);
      li.appendChild(elemento('span', 'cadena__etiqueta', n.etiqueta));
      if (n.aviso) {
        const aviso = elemento('span', 'cadena__aviso');
        const punto = elemento('span', 'cadena__aviso-punto');
        punto.setAttribute('aria-hidden', 'true');
        aviso.appendChild(punto);
        aviso.appendChild(elemento('span', 'cadena__aviso-texto', n.aviso));
        li.appendChild(aviso);
      }
      lista.appendChild(li);
    });
    return lista;
  }

  function pintarTejas(spec) {
    const lista = elemento('ul', 'tejas');
    spec.tejas.forEach(function (t, i) {
      const li = elemento('li', 'teja' + (t.valor === 0 ? ' is-cero' : ''));
      li.style.setProperty('--orden', i);
      const chip = elemento('span', 'teja__icono');
      chip.setAttribute('aria-hidden', 'true');
      chip.appendChild(icono(t.icono));
      li.appendChild(chip);
      const valor = elemento('span', 'teja__valor', cantidad(t.valor));
      valor.dataset.cifra = String(t.valor);
      li.appendChild(valor);
      li.appendChild(elemento('span', 'teja__etiqueta', t.etiqueta));
      li.appendChild(elemento('span', 'teja__detalle', t.detalle || ''));
      lista.appendChild(li);
    });
    return lista;
  }

  /* Barras horizontales de una sola serie: la etiqueta arriba (se parte en
     renglones si es larga, nunca se corta), la cifra y su porcentaje a la
     derecha, y la barra de 10 px debajo. */
  function pintarBarras(spec) {
    const lista = elemento('ul', 'tbarras');
    const maximo = spec.filas.reduce(function (m, f) { return Math.max(m, f.n); }, 0) || 1;
    spec.filas.forEach(function (f, i) {
      const li = elemento('li', 'tbarra' + (f.apagada ? ' is-apagada' : '') + (f.n === 0 ? ' is-cero' : ''));
      li.style.setProperty('--orden', i);
      li.appendChild(elemento('span', 'tbarra__nombre', f.etiqueta));
      const cifras = elemento('span', 'tbarra__cifras');
      cifras.appendChild(elemento('strong', null, cantidad(f.n)));
      if (spec.base) cifras.appendChild(document.createTextNode(' · ' + porcentaje(f.n, spec.base)));
      li.appendChild(cifras);
      const carril = elemento('span', 'tbarra__carril');
      carril.setAttribute('aria-hidden', 'true');
      const relleno = elemento('span', 'tbarra__relleno');
      relleno.style.setProperty('--proporcion', (f.n / maximo).toFixed(4));
      carril.appendChild(relleno);
      li.appendChild(carril);
      lista.appendChild(li);
    });
    return lista;
  }

  /* Espejo: hombres a la izquierda (azul Ladera), mujeres a la derecha
     (frambuesa), la categoría en el eje. Las dos alas comparten la escala.
     Con etiquetas largas, la categoría pasa encima de las barras. */
  function pintarEspejo(spec) {
    const maximo = spec.filas.reduce(function (m, f) { return Math.max(m, f.hombre, f.mujer); }, 0) || 1;
    const largas = spec.filas.some(function (f) { return String(f.etiqueta).length > 26; });
    const bloque = elemento('div', 'espejo' + (largas ? ' espejo--arriba' : ''));

    const leyenda = elemento('div', 'espejo__leyenda');
    [['hombre', 'Hombres'], ['mujer', 'Mujeres']].forEach(function (s) {
      const item = elemento('span', 'espejo__serie espejo__serie--' + s[0]);
      const muestra = elemento('span', 'espejo__muestra');
      muestra.setAttribute('aria-hidden', 'true');
      item.appendChild(muestra);
      item.appendChild(elemento('span', null, s[1]));
      leyenda.appendChild(item);
    });
    bloque.appendChild(leyenda);

    const lista = elemento('ul', 'espejo__filas');
    spec.filas.forEach(function (f, i) {
      const li = elemento('li', 'espejo__fila' + (f.apagada ? ' is-apagada' : ''));
      li.style.setProperty('--orden', i);
      const lectura = elemento('span', 'tablero-sr', f.etiqueta + ': ' + cantidad(f.hombre) + segun(f.hombre, ' hombre', ' hombres') +
        ' y ' + cantidad(f.mujer) + segun(f.mujer, ' mujer', ' mujeres') + '.');
      li.appendChild(lectura);
      const ala = function (sexo) {
        const lado = elemento('span', 'espejo__ala espejo__ala--' + sexo);
        lado.setAttribute('aria-hidden', 'true');
        const cifra = elemento('span', 'espejo__cifra' + (f[sexo] === 0 ? ' is-cero' : ''), cantidad(f[sexo]));
        const barra = elemento('span', 'espejo__barra');
        barra.style.setProperty('--proporcion', (f[sexo] / maximo).toFixed(4));
        if (f[sexo] === 0) barra.classList.add('is-cero');
        /* La barra nace en el eje y la cifra queda en su punta, por fuera. */
        if (sexo === 'hombre') { lado.appendChild(cifra); lado.appendChild(barra); }
        else { lado.appendChild(barra); lado.appendChild(cifra); }
        return lado;
      };
      const nombre = elemento('span', 'espejo__nombre', f.etiqueta);
      nombre.setAttribute('aria-hidden', 'true');
      li.appendChild(ala('hombre'));
      li.appendChild(nombre);
      li.appendChild(ala('mujer'));
      lista.appendChild(li);
    });
    bloque.appendChild(lista);

    const intersexual = spec.filas.reduce(function (s, f) { return s + f.intersexual; }, 0);
    if (intersexual) {
      bloque.appendChild(elemento('p', 'tpanel__nota', 'Además, ' + cantidad(intersexual) +
        segun(intersexual, ' persona intersexual', ' personas intersexuales') + '; están en la tabla.'));
    }
    return bloque;
  }

  /* Composición de una escala graduada (el riesgo familiar): una barra
     partida con los colores del semáforo y, debajo, cada grado con su
     punto, su nombre y su cifra. El color nunca va solo. */
  function pintarComposicion(spec) {
    const bloque = elemento('div', 'composicion-barra');
    const suma = sumaDe(spec.filas) || 1;
    const barra = elemento('div', 'composicion-barra__barra');
    barra.setAttribute('aria-hidden', 'true');
    spec.filas.forEach(function (f) {
      if (!f.n) return;
      const tramo = elemento('span', 'composicion-barra__tramo tono--' + (f.tono || 'sin'));
      tramo.style.setProperty('--parte', (f.n / suma).toFixed(4));
      barra.appendChild(tramo);
    });
    bloque.appendChild(barra);
    const lista = elemento('ul', 'composicion-barra__lista');
    spec.filas.forEach(function (f) {
      const li = elemento('li', 'composicion-barra__grado' + (f.n === 0 ? ' is-cero' : ''));
      const punto = elemento('span', 'composicion-barra__punto tono--' + (f.tono || 'sin'));
      punto.setAttribute('aria-hidden', 'true');
      li.appendChild(punto);
      li.appendChild(elemento('span', 'composicion-barra__nombre', f.etiqueta));
      const cifras = elemento('span', 'composicion-barra__cifras');
      cifras.appendChild(elemento('strong', null, cantidad(f.n)));
      cifras.appendChild(document.createTextNode(' · ' + porcentaje(f.n, suma)));
      li.appendChild(cifras);
      lista.appendChild(li);
    });
    bloque.appendChild(lista);
    return bloque;
  }

  /* Medidores en lugar de donas: una proporción contra su total, en una
     pista del mismo azul más claro. */
  function pintarMedidores(spec) {
    const lista = elemento('ul', 'medidores');
    spec.medidores.forEach(function (m, i) {
      const li = elemento('li', 'medidor' + (m.n === 0 ? ' is-cero' : ''));
      li.style.setProperty('--orden', i);
      li.appendChild(elemento('span', 'medidor__valor', porcentaje(m.n, m.total)));
      const pista = elemento('span', 'medidor__pista');
      pista.setAttribute('aria-hidden', 'true');
      const relleno = elemento('span', 'medidor__relleno');
      relleno.style.setProperty('--proporcion', m.total ? Math.min(1, m.n / m.total).toFixed(4) : '0');
      pista.appendChild(relleno);
      li.appendChild(pista);
      li.appendChild(elemento('span', 'medidor__etiqueta', m.etiqueta));
      li.appendChild(elemento('span', 'medidor__detalle', m.total
        ? cantidad(m.n) + ' de ' + cantidad(m.total) + ' ' + segun(m.total, m.unidad[0], m.unidad[1])
        : 'Nada registrado en el período'));
      lista.appendChild(li);
    });
    return lista;
  }

  function pintarTabla(spec) {
    const t = tablaDe(spec);
    const envoltura = elemento('div', 'table-wrapper tpanel__tabla');
    const tabla = elemento('table', 'data-table tablero-tabla');
    const thead = elemento('thead');
    const cabecera = elemento('tr');
    t.columnas.forEach(function (c, i) {
      const th = elemento('th', i > 0 ? 'tablero-tabla__num' : null, c);
      th.setAttribute('scope', 'col');
      cabecera.appendChild(th);
    });
    thead.appendChild(cabecera);
    tabla.appendChild(thead);
    const cuerpo = elemento('tbody');
    t.filas.forEach(function (fila) {
      const tr = elemento('tr');
      fila.forEach(function (celda, i) {
        const td = elemento(i === 0 ? 'th' : 'td', i > 0 ? 'tablero-tabla__num' : null,
          typeof celda === 'number' ? cantidad(celda) : String(celda));
        if (i === 0) td.setAttribute('scope', 'row');
        tr.appendChild(td);
      });
      cuerpo.appendChild(tr);
    });
    tabla.appendChild(cuerpo);
    envoltura.appendChild(tabla);
    return envoltura;
  }

  const PINTORES = {
    cadena: pintarCadena, tejas: pintarTejas, barras: pintarBarras,
    espejo: pintarEspejo, composicion: pintarComposicion, medidores: pintarMedidores
  };

  let consecutivoTitulo = 0;

  function pintarPanel(panel, spec, orden, entra) {
    const seccion = elemento('section', 'tpanel tpanel--' + spec.tipo + (entra ? ' entra' : ''));
    seccion.style.setProperty('--ancho', panel.ancho);
    seccion.style.setProperty('--orden', Math.min(orden, 6));
    seccion.dataset.panel = panel.id;
    const idTitulo = 'tpanelTitulo' + (++consecutivoTitulo);
    seccion.setAttribute('aria-labelledby', idTitulo);

    const cabecera = elemento('header', 'tpanel__cabecera');
    const textos = elemento('div', 'tpanel__textos');
    const titulo = elemento('h3', 'tpanel__titulo', spec.titulo);
    titulo.id = idTitulo;
    textos.appendChild(titulo);
    if (spec.sub) textos.appendChild(elemento('p', 'tpanel__sub', spec.sub));
    cabecera.appendChild(textos);

    const acciones = elemento('div', 'tpanel__acciones');
    const vacio = sinDatos(spec);
    let alternar = null;
    if (!vacio && spec.tipo !== 'cadena' && spec.tipo !== 'tejas') {
      alternar = elemento('button', 'tpanel__alternar');
      alternar.type = 'button';
      alternar.setAttribute('aria-pressed', 'false');
      alternar.appendChild(icono('ph-table'));
      alternar.appendChild(elemento('span', null, 'Tabla'));
      alternar.setAttribute('aria-label', 'Ver «' + spec.titulo + '» como tabla');
      acciones.appendChild(alternar);
    }
    cabecera.appendChild(acciones);
    seccion.appendChild(cabecera);

    if (vacio) {
      seccion.appendChild(elemento('p', 'tpanel__vacio', 'Nada registrado en este período con estos filtros.'));
      return seccion;
    }

    const grafico = elemento('div', 'tpanel__grafico');
    grafico.appendChild(PINTORES[spec.tipo](spec));
    seccion.appendChild(grafico);

    if (alternar) {
      const tabla = pintarTabla(spec);
      tabla.hidden = true;
      seccion.appendChild(tabla);
      alternar.addEventListener('click', function () {
        const verTabla = alternar.getAttribute('aria-pressed') !== 'true';
        alternar.setAttribute('aria-pressed', verTabla ? 'true' : 'false');
        alternar.querySelector('i').className = 'ph ' + (verTabla ? 'ph-chart-bar' : 'ph-table');
        alternar.querySelector('span').textContent = verTabla ? 'Gráfico' : 'Tabla';
        alternar.setAttribute('aria-label', 'Ver «' + spec.titulo + '» como ' + (verTabla ? 'gráfico' : 'tabla'));
        tabla.hidden = !verTabla;
        grafico.hidden = verTabla;
      });
    }
    return seccion;
  }

  /* ---------------------------------------------------------
     Estado, consulta y pintado
     --------------------------------------------------------- */

  const estado = {
    datos: null,
    version: 0,
    consultando: false,
    consultadoEn: null
  };

  function mostrarError(texto) {
    $('tableroError').textContent = texto;
    $('tableroError').hidden = !texto;
  }

  function ocupado(activo) {
    estado.consultando = activo;
    const contenido = $('tableroContenido');
    contenido.classList.toggle('is-actualizando', activo && !!estado.datos);
    contenido.setAttribute('aria-busy', activo ? 'true' : 'false');
    $('tableroFiltros').setAttribute('aria-busy', activo ? 'true' : 'false');
  }

  function filtros() {
    return {
      desde: $('tableroDesde').value,
      hasta: $('tableroHasta').value,
      fecha: $('tableroFecha').value,
      ebs: $('tableroEbs').value,
      comuna: $('tableroComuna').value,
      territorio: $('tableroTerritorio').value
    };
  }

  function validar(f) {
    if (!f.desde || !f.hasta) return 'Indique las dos fechas del período.';
    if (f.desde > f.hasta) return 'La fecha inicial es posterior a la final.';
    return null;
  }

  /* «Contar por»: la fecha de la visita (ítem 16) o el día en que la ficha
     se guardó en la app (api/_tablero.js, FECHAS). */
  function porRegistro(d) { return !!(d && d.periodo && d.periodo.fecha === 'registro'); }

  function pintarFuente() {
    const fuente = $('tableroFuente');
    const d = estado.datos;
    if (!d) { fuente.hidden = true; return; }
    const partes = ['Fuente: fichas de Encuesta APS con consentimiento; de cada vivienda, su visita más reciente.'];
    if (d.rango && d.rango.primera) {
      const que = porRegistro(d) ? 'Registradas en la app' : 'Visitas';
      partes.push(d.rango.primera === d.rango.ultima ? que + ' del ' + fechaCorta(d.rango.primera) + '.'
        : que + ' del ' + fechaCorta(d.rango.primera) + ' al ' + fechaCorta(d.rango.ultima) + '.');
    }
    if (estado.consultadoEn) {
      /* «3:18 p. m.» ya termina en punto: no se le pone otro. */
      const hora = estado.consultadoEn.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
      partes.push('Consultado a las ' + hora + (/\.$/.test(hora) ? '' : '.'));
    }
    fuente.textContent = partes.join(' ');
    fuente.hidden = false;
  }

  /* Las cifras de la cadena y de las tejas cuentan desde cero cuando llegan
     datos nuevos: dice que acaban de cambiar (animarCifra, app.js). */
  function contarCifras(destino) {
    if (typeof animarCifra !== 'function') return;
    Array.from(destino.querySelectorAll('[data-cifra]')).forEach(function (el, i) {
      el.dataset.valor = '0';
      animarCifra(el, Number(el.dataset.cifra), 120 + i * 40);
    });
  }

  /* `motivo`: 'abrir' (se vuelve al tablero: los paneles entran), 'datos'
     (respuesta nueva: las cifras cuentan y las barras crecen, sin volver a
     entrar) o 'primera' (las dos cosas). */
  function pintar(motivo) {
    $('tableroTitulo').textContent = TABLERO.titulo;
    $('tableroDescripcion').textContent = TABLERO.descripcion;

    const destino = $('tableroContenido');
    destino.innerHTML = '';
    destino.classList.remove('tablero--crece');
    const d = estado.datos;
    $('btnTableroDescargar').disabled = !d || !total(d, 'viviendas');
    pintarFuente();

    if (!d) {
      if (estado.consultando) destino.appendChild(elemento('p', 'tablero__espera', 'Consultando la base…'));
      return;
    }

    if (!total(d, 'viviendas')) {
      const vacio = elemento('div', 'tablero__vacio');
      vacio.appendChild(icono('ph-magnifying-glass'));
      vacio.appendChild(elemento('p', 'tablero__vacio-titulo', 'No hay viviendas caracterizadas con estos filtros'));
      if (porRegistro(d)) {
        vacio.appendChild(elemento('p', 'tablero__vacio-texto',
          'Entran las fichas con consentimiento guardadas en la app en el período. Amplíe el período o quite algún filtro.'));
      } else {
        vacio.appendChild(elemento('p', 'tablero__vacio-texto',
          'Entran las fichas con consentimiento cuya visita fue en el período; las que se pasan a la app otro día ' +
          'aparecen en el día de su visita. Amplíe el período, quite algún filtro o cuente por fecha de registro.'));
        const cambiar = elemento('button', 'tablero-filtros__quitar', null);
        cambiar.type = 'button';
        cambiar.appendChild(icono('ph-calendar-check'));
        cambiar.appendChild(elemento('span', null, 'Contar por fecha de registro'));
        cambiar.addEventListener('click', function () {
          $('tableroFecha').value = 'registro';
          if (combos.has('tableroFecha')) combos.get('tableroFecha')();
          consultar();
        });
        vacio.appendChild(cambiar);
      }
      destino.appendChild(vacio);
      return;
    }

    const entra = motivo === 'abrir' || motivo === 'primera';
    PANELES.forEach(function (panel, i) {
      destino.appendChild(pintarPanel(panel, panel.construir(d), i, entra));
    });
    /* Las barras crecen desde su base al pintarse: una vez por pintado, nunca
       mientras se mira. */
    void destino.offsetWidth;
    destino.classList.add('tablero--crece');
    if (motivo === 'datos' || motivo === 'primera') contarCifras(destino);
  }

  async function consultar() {
    const f = filtros();
    const problema = validar(f);
    if (problema) { mostrarError(problema); return; }
    mostrarError('');
    const mia = ++estado.version;
    ocupado(true);
    if (!estado.datos) pintar();
    try {
      const consulta = new URLSearchParams({ tablero: '1' });
      Object.keys(f).forEach(function (k) { if (f[k]) consulta.set(k, f[k]); });
      const respuesta = await fetch('/api/productividad?' + consulta.toString());
      const cuerpo = await respuesta.json().catch(function () { return {}; });
      /* Si mientras tanto se pidió otra cosa, esta respuesta ya no vale. */
      if (mia !== estado.version) return;
      if (!respuesta.ok) throw new Error(cuerpo.error || 'HTTP ' + respuesta.status);
      const primera = !estado.datos;
      estado.datos = cuerpo;
      estado.consultadoEn = new Date();
      pintarOpciones(cuerpo.opciones || {});
      ocupado(false);
      pintar(primera ? 'primera' : 'datos');
    } catch (error) {
      if (mia !== estado.version) return;
      ocupado(false);
      mostrarError('No fue posible consultar el tablero: ' + error.message);
      if (!estado.datos) pintar();
    }
  }

  /* ---------------------------------------------------------
     Filtros
     --------------------------------------------------------- */

  const combos = new Map();

  function llenarSelect(select, opciones, todos) {
    const actual = select.value;
    const textoActual = select.selectedIndex >= 0 ? select.options[select.selectedIndex].textContent : actual;
    select.innerHTML = '';
    select.appendChild(elemento('option', null, todos)).value = '';
    opciones.forEach(function (o) {
      const opcion = elemento('option', null, o.etiqueta);
      opcion.value = o.valor;
      select.appendChild(opcion);
    });
    /* Conserva lo elegido aunque en este período no aparezca. */
    if (actual && !opciones.some(function (o) { return o.valor === actual; })) {
      const opcion = elemento('option', null, textoActual);
      opcion.value = actual;
      select.appendChild(opcion);
    }
    select.value = actual;
    if (combos.has(select.id)) combos.get(select.id)();
  }

  let opcionesRecibidas = { ebs: [], comunas: [], territorios: [] };

  function pintarOpciones(op) {
    opcionesRecibidas = {
      ebs: op.ebs || [], comunas: op.comunas || [], territorios: op.territorios || []
    };
    llenarSelect($('tableroEbs'), opcionesRecibidas.ebs.map(function (c) { return { valor: c, etiqueta: c }; }), 'Todos los EBS');
    llenarSelect($('tableroComuna'), opcionesRecibidas.comunas, 'Todas las comunas');
    pintarTerritorios();
  }

  /* Con una comuna elegida, sólo sus territorios. */
  function pintarTerritorios() {
    const comuna = $('tableroComuna').value;
    const lista = opcionesRecibidas.territorios
      .filter(function (t) { return !comuna || t.comuna === comuna; })
      .map(function (t) {
        return { valor: t.valor, etiqueta: typeof etiquetaTerritorio === 'function' ? etiquetaTerritorio(t.valor) : t.valor };
      });
    llenarSelect($('tableroTerritorio'), lista, 'Todos los territorios');
  }

  function hayFiltros() {
    return !!($('tableroEbs').value || $('tableroComuna').value || $('tableroTerritorio').value);
  }

  function actualizarQuitar() {
    $('btnTableroQuitar').hidden = !hayFiltros();
  }

  function periodoRapido(cual) {
    const hoy = new Date();
    const y = hoy.getFullYear();
    const m = hoy.getMonth();
    if (cual === 'mes') return { desde: fechaIso(new Date(y, m, 1)), hasta: fechaIso(hoy) };
    if (cual === 'trimestre') return { desde: fechaIso(new Date(y, m - 2, 1)), hasta: fechaIso(hoy) };
    if (cual === 'anio') return { desde: fechaIso(new Date(y, 0, 1)), hasta: fechaIso(hoy) };
    return { desde: INICIO_DEL_REGISTRO, hasta: fechaIso(hoy) };
  }

  function fijarPeriodo(cual) {
    const p = periodoRapido(cual);
    $('tableroDesde').value = p.desde;
    $('tableroHasta').value = p.hasta;
    document.querySelectorAll('[data-periodo-tablero]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.dataset.periodoTablero === cual ? 'true' : 'false');
    });
  }

  /* ---------------------------------------------------------
     Descarga para Excel: todos los paneles del tablero, con el ítem del
     instrumento de cada uno. «;» como separador y BOM, como el CSV de
     productividad.
     --------------------------------------------------------- */

  function celdaCsv(valor) {
    let texto = valor === null || valor === undefined ? '' : String(valor);
    /* Una celda que empieza por = + - @ Excel la toma por fórmula. */
    if (/^[=+\-@]/.test(texto)) texto = "'" + texto;
    return /[";\r\n]/.test(texto) ? '"' + texto.replace(/"/g, '""') + '"' : texto;
  }

  function describirFiltros() {
    const partes = [];
    ['tableroEbs', 'tableroComuna', 'tableroTerritorio'].forEach(function (id) {
      const s = $(id);
      if (s.value) partes.push(s.options[s.selectedIndex].textContent);
    });
    return partes.join(' · ') || 'Ninguno';
  }

  function descargar() {
    const d = estado.datos;
    if (!d) return;
    const lineas = [];
    const fila = function (celdas) { lineas.push(celdas.map(celdaCsv).join(';')); };
    fila([TABLERO.titulo]);
    fila(['Período', d.periodo.desde + ' a ' + d.periodo.hasta]);
    fila(['Contado por', porRegistro(d) ? 'Fecha de registro en la app' : 'Fecha de la visita (ítem 16)']);
    fila(['Filtros', describirFiltros()]);
    fila(['Fuente', 'Fichas con consentimiento; de cada vivienda, su visita más reciente']);
    PANELES.forEach(function (panel) {
      const spec = panel.construir(d);
      const t = tablaDe(spec);
      lineas.push('');
      fila([spec.titulo + (spec.item ? ' (ítem ' + spec.item + ')' : '')]);
      fila(t.columnas);
      t.filas.forEach(fila);
    });
    const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = 'tablero_poblacion_' + d.periodo.desde + '_' + d.periodo.hasta + '.csv';
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ---------------------------------------------------------
     El apartado: menú lateral y entrada
     --------------------------------------------------------- */

  const DESTINOS = {
    poblacion: { vista: 'tableros', permiso: PERMISO },
    productividad: { vista: 'productividad', permiso: ['productividad.ver', 'productividad.ver.propia'] },
    excel: { vista: 'reporte', descarga: 'excel', permiso: 'fichas.excel' },
    pdf: { vista: 'reporte', descarga: 'pdf', permiso: 'fichas.pdf' },
    siaps: { vista: 'reporte', descarga: 'siaps', permiso: 'reporte.generar' }
  };

  /* Un destino puede abrirse con cualquiera de sus permisos. */
  function permite(destino) {
    return [].concat(destino.permiso).some(function (p) { return SESION.puede(p); });
  }

  function puedeEntrar() {
    return Object.keys(DESTINOS).some(function (k) { return permite(DESTINOS[k]); });
  }

  function abrirTablero() {
    if (!SESION.puede(PERMISO)) return;
    cambiarVista('tableros');
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
    if (!estado.datos && !estado.consultando) consultar();
    else pintar('abrir');
  }

  function abrirReportes(destino) {
    const disponibles = Object.keys(DESTINOS).filter(function (k) { return permite(DESTINOS[k]); });
    if (disponibles.length === 0) return;
    const clave = disponibles.indexOf(destino) !== -1 ? destino : disponibles[0];
    const d = DESTINOS[clave];
    if (d.vista === 'tableros') abrirTablero();
    else if (d.vista === 'productividad' && window.PRODUCTIVIDAD) window.PRODUCTIVIDAD.abrir();
    else if (d.vista === 'reporte' && window.REPORTE_SISPRO) window.REPORTE_SISPRO.abrir(d.descarga);
  }

  /* Lo llama cambiarVista (app.js) en cada cambio de vista: el menú lateral
     aparece en las tres vistas del apartado, con la actual marcada, y la
     página se ensancha para el menú. En Descargas se marca la que está a la
     vista (data-descarga, reporte.js). */
  function alCambiarVista(nombre) {
    const enApartado = VISTAS_DEL_APARTADO.indexOf(nombre) !== -1 && puedeEntrar();
    const principal = document.querySelector('.app-main');
    if (principal) principal.classList.toggle('app-main--reportes', enApartado);
    const menu = $('reportesMenu');
    if (!menu) return;
    menu.hidden = !enApartado;
    const actual = nombre === 'tableros' ? 'poblacion' : nombre === 'productividad' ? 'productividad' :
      nombre === 'reporte' ? (($('view-reporte') && $('view-reporte').dataset.descarga) || 'excel') : null;
    let marcado = null;
    menu.querySelectorAll('[data-reporte]').forEach(function (item) {
      if (item.dataset.reporte === actual) { item.setAttribute('aria-current', 'page'); marcado = item; }
      else item.removeAttribute('aria-current');
    });
    /* En pantallas angostas el menú es una fila de píldoras que se desliza:
       la marcada queda a la vista. */
    if (marcado && menu.scrollWidth > menu.clientWidth) {
      const caja = menu.getBoundingClientRect();
      const item = marcado.getBoundingClientRect();
      if (item.left < caja.left || item.right > caja.right) menu.scrollLeft += item.left - caja.left - 8;
    }
  }

  let iniciado = false;

  document.addEventListener('DOMContentLoaded', function () {
    /* Una sola vez: un segundo DOMContentLoaded duplicaría los oyentes. */
    if (iniciado || !$('reportesMenu') || !puedeEntrar()) return;
    iniciado = true;

    $('reportesMenu').querySelectorAll('[data-reporte]').forEach(function (item) {
      const destino = DESTINOS[item.dataset.reporte];
      if (!destino || !permite(destino)) { item.hidden = true; return; }
      item.addEventListener('click', function () { abrirReportes(item.dataset.reporte); });
    });
    $('reportesMenu').querySelectorAll('.reportes-menu__grupo').forEach(function (grupo) {
      grupo.hidden = !grupo.querySelector('[data-reporte]:not([hidden])');
    });

    if (!SESION.puede(PERMISO) || !$('tableroFiltros')) return;

    /* Los filtros con búsqueda son los de productividad (crearCombo). */
    if (window.PRODUCTIVIDAD && typeof window.PRODUCTIVIDAD.crearCombo === 'function') {
      ['tableroFecha', 'tableroEbs', 'tableroComuna', 'tableroTerritorio'].forEach(function (id) {
        combos.set(id, window.PRODUCTIVIDAD.crearCombo($(id)));
      });
    }
    fijarPeriodo('todo');

    $('tableroFiltros').addEventListener('submit', function (evento) { evento.preventDefault(); consultar(); });
    document.querySelectorAll('[data-periodo-tablero]').forEach(function (boton) {
      boton.addEventListener('click', function () { fijarPeriodo(boton.dataset.periodoTablero); consultar(); });
    });
    ['tableroDesde', 'tableroHasta'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        document.querySelectorAll('[data-periodo-tablero]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
        consultar();
      });
    });
    /* «Contar por» no es un filtro: «Quitar filtros» no lo toca. */
    $('tableroFecha').addEventListener('change', function () { consultar(); });
    $('tableroEbs').addEventListener('change', function () { actualizarQuitar(); consultar(); });
    $('tableroComuna').addEventListener('change', function () {
      /* Un territorio de otra comuna deja de valer. */
      const territorio = $('tableroTerritorio').value;
      const comuna = $('tableroComuna').value;
      if (territorio && comuna && !opcionesRecibidas.territorios.some(function (t) { return t.valor === territorio && t.comuna === comuna; })) {
        $('tableroTerritorio').value = '';
      }
      pintarTerritorios();
      actualizarQuitar();
      consultar();
    });
    $('tableroTerritorio').addEventListener('change', function () { actualizarQuitar(); consultar(); });
    $('btnTableroQuitar').addEventListener('click', function () {
      ['tableroEbs', 'tableroComuna', 'tableroTerritorio'].forEach(function (id) {
        $(id).value = '';
        if (combos.has(id)) combos.get(id)();
      });
      pintarTerritorios();
      actualizarQuitar();
      consultar();
    });
    $('btnTableroDescargar').addEventListener('click', descargar);
  });

  window.REPORTES = { abrir: abrirReportes, alCambiarVista: alCambiarVista };
  window.TABLEROS = { abrir: abrirTablero };
})();
