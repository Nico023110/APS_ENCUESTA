/* =========================================================
   Encuesta_APS — Reportes de productividad (vista «Productividad»)
   ---------------------------------------------------------
   Para la coordinación del EBS (la coordinadora y los líderes de zona), el
   administrador y el maestro: «productividad.ver». Es una de las vistas del
   apartado «Reportes» y se abre desde su menú lateral (tableros.js).
   El personal asistencial la abre con «productividad.ver.propia»: elige
   entre «Mi productividad» y «Mi EBS», sin agrupar ni filtrar por persona
   (el servidor lo hace cumplir).

   Pide a /api/productividad las cuentas de un período agrupadas por
   territorio (lo primero que se ve), EBS, comuna, barrio, persona o fecha,
   con filtros de EBS, comuna y persona, y pinta:
     - las cifras del período (fichas, viviendas, hogares, familias,
       personas, días con actividad, promedio por día, plan pendiente);
     - las fichas por día (o por semana, si el período es largo);
     - por territorio, el gráfico «Viviendas por territorio» (el que estaba
       en Inicio hasta el 04/12/2026), con «Tabla» para ver la tabla;
     - por lo demás, la tabla del agrupamiento, ordenable, con quienes no
       tienen fichas en cero y apagados;
   y descarga lo mismo como CSV para Excel.

   Todo lo que viene del servidor se pinta con textContent.
   ========================================================= */

(function () {
  'use strict';

  if (typeof SESION === 'undefined') return;

  const $ = function (id) { return document.getElementById(id); };
  const PERMISO = 'productividad.ver';
  const PERMISO_PROPIO = 'productividad.ver.propia';
  /* Puede entrar quien tiene cualquiera de los dos; lo propio, si sólo
     tiene el segundo. */
  function puedeVer() { return SESION.puede(PERMISO) || SESION.puede(PERMISO_PROPIO); }
  function soloPropia() { return !SESION.puede(PERMISO) && SESION.puede(PERMISO_PROPIO); }
  /* «mia» o «ebs»: qué ve el personal asistencial. */
  let ambito = 'mia';
  /* Más días que esto y el gráfico pasa a semanas: barras de un día en un
     año no se leen. */
  const MAX_DIAS_POR_DIA = 62;

  const AGRUPACIONES = {
    ebs: 'EBS', comuna: 'Comuna', territorio: 'Territorio', barrio: 'Barrio',
    persona: 'Persona', dia: 'Día', semana: 'Semana', mes: 'Mes'
  };
  const POR_FECHA = ['dia', 'semana', 'mes'];

  /* Columnas de la tabla y del CSV, en orden. */
  const COLUMNAS = [
    { clave: 'fichas', titulo: 'Fichas' },
    { clave: 'viviendas', titulo: 'Viviendas' },
    { clave: 'hogares', titulo: 'Hogares' },
    { clave: 'familias', titulo: 'Familias' },
    { clave: 'personas', titulo: 'Personas' },
    { clave: 'planPendiente', titulo: 'Plan pendiente' },
    { clave: 'incompletas', titulo: 'Incompletas' },
    { clave: 'diasActivos', titulo: 'Días con fichas' },
    { clave: 'promedio', titulo: 'Fichas por día' },
    { clave: 'ultima', titulo: 'Última ficha' }
  ];

  let ultimo = null;
  let orden = null;
  /* Por territorio: gráfico o tabla, y si se ven todos los territorios. Se
     conservan al cambiar el período o los filtros. */
  let territorioEnTabla = false;
  let territoriosCompletos = false;
  /* Las barras crecen sólo cuando llegan datos, no al reordenar o alternar. */
  let crecerBarras = false;
  /* Lo escrito en el buscador de la tabla: se conserva al reordenar y al
     cambiar los filtros. */
  let busquedaTabla = '';

  /* ---------------------------------------------------------
     Utilidades
     --------------------------------------------------------- */

  function elemento(etiqueta, clase, texto) {
    const el = document.createElement(etiqueta);
    if (clase) el.className = clase;
    if (texto !== undefined && texto !== null) el.textContent = texto;
    return el;
  }

  function fechaIso(fecha) {
    return fecha.getFullYear() + '-' + String(fecha.getMonth() + 1).padStart(2, '0') + '-' +
      String(fecha.getDate()).padStart(2, '0');
  }

  function deIso(texto) {
    const p = String(texto || '').split('-').map(Number);
    return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
  }

  function cantidad(n) {
    return typeof formatearCantidad === 'function' ? formatearCantidad(n) : String(n);
  }

  function decimal(n) {
    return n.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }

  function fechaCorta(iso, conAnio) {
    if (!iso) return '—';
    const opciones = { day: 'numeric', month: 'short' };
    if (conAnio) opciones.year = 'numeric';
    return deIso(iso).toLocaleDateString('es-CO', opciones);
  }

  function nombreMes(iso) {
    const texto = deIso(iso + '-01').toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }

  /* Períodos de un toque. La semana empieza el lunes. */
  function periodoRapido(cual) {
    const hoy = new Date();
    const y = hoy.getFullYear();
    const m = hoy.getMonth();
    if (cual === 'hoy') return { desde: fechaIso(hoy), hasta: fechaIso(hoy) };
    if (cual === 'semana') {
      const lunes = new Date(y, m, hoy.getDate() - ((hoy.getDay() + 6) % 7));
      return { desde: fechaIso(lunes), hasta: fechaIso(hoy) };
    }
    if (cual === 'mes-anterior') return { desde: fechaIso(new Date(y, m - 1, 1)), hasta: fechaIso(new Date(y, m, 0)) };
    return { desde: fechaIso(new Date(y, m, 1)), hasta: fechaIso(hoy) };
  }

  function mostrarError(texto) {
    $('productividadError').textContent = texto;
    $('productividadError').hidden = !texto;
  }

  function ocupado(activo) {
    ['btnProductividadGenerar', 'btnProductividadDescargar'].forEach(function (id) { $(id).disabled = activo; });
    $('formProductividad').setAttribute('aria-busy', activo ? 'true' : 'false');
    $('productividadResultado').classList.toggle('is-actualizando', activo);
  }

  function filtros() {
    let persona = $('productividadPersona').value;
    if (soloPropia()) {
      const usuario = SESION.usuario() || {};
      persona = ambito === 'mia' && usuario.funcionarioId ? String(usuario.funcionarioId) : '';
    }
    return {
      desde: $('productividadDesde').value,
      hasta: $('productividadHasta').value,
      fecha: $('productividadFecha').value,
      agrupar: $('productividadAgrupar').value,
      ebs: $('productividadEbs').value,
      comuna: $('productividadComuna').value,
      persona: persona
    };
  }

  function validar(f) {
    if (!f.desde || !f.hasta) return 'Indique las dos fechas del período.';
    if (f.desde > f.hasta) return 'La fecha inicial es posterior a la final.';
    return null;
  }

  /* «Contar por»: la fecha de la visita (ítem 16) o el día en que la ficha
     se guardó en la app. Casi todas se pasan a la app días después de la
     visita, así que «hoy» por visita suele salir vacío aunque hoy se haya
     registrado mucho. */
  function porRegistro(fecha) { return fecha === 'registro'; }

  function textoCriterio(fecha) {
    return porRegistro(fecha) ? 'Por fecha de registro' : 'Por fecha de visita';
  }

  function pintarCriterio() {
    const fecha = porRegistro($('productividadFecha').value)
      ? 'Cuenta las fichas por el día en que se guardaron en la app, aunque la visita sea de otra fecha.'
      : 'Cuenta las fichas por la fecha de la visita (ítem 16): las que se pasan a la app otro día aparecen en el día de su visita.';
    const alcance = soloPropia()
      ? '«Mi EBS» suma las fichas de todo el equipo; no muestra el detalle de cada compañero.'
      : 'Por EBS y por persona aparecen también, en cero, quienes no tienen fichas en el período.';
    $('productividadCriterio').textContent = fecha + ' ' + alcance;
  }

  /* Cambia «Contar por» desde el aviso de un período vacío. */
  function contarPor(fecha) {
    $('productividadFecha').value = fecha;
    if (combos.has('productividadFecha')) combos.get('productividadFecha').sincronizar();
    pintarCriterio();
    generar();
  }

  /* Cómo se nombra un grupo de fecha. */
  function etiquetaDeGrupo(fila, agrupar) {
    if (agrupar === 'dia') return fechaCorta(fila.clave, true);
    if (agrupar === 'semana') return 'Semana del ' + fechaCorta(fila.clave, true);
    if (agrupar === 'mes') return nombreMes(fila.clave);
    return fila.etiqueta;
  }

  function promedio(fila) {
    return fila.diasActivos > 0 ? fila.fichas / fila.diasActivos : 0;
  }

  /* ---------------------------------------------------------
     Búsqueda por texto: sin mayúsculas ni tildes, y cada palabra escrita
     debe aparecer («ana ebs007» encuentra «Ana Pérez — … · EBS007»).
     --------------------------------------------------------- */

  function normalizar(texto) {
    return String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }

  function coincide(texto, consulta) {
    const t = normalizar(texto);
    return normalizar(consulta).split(/\s+/).filter(Boolean).every(function (palabra) { return t.indexOf(palabra) !== -1; });
  }

  /* ---------------------------------------------------------
     Filtros con búsqueda
     ---------------------------------------------------------
     Cada <select> sigue siendo el valor real —lo que se envía y lo que se
     restaura—, oculto. Encima va un campo que filtra sus opciones mientras
     se escribe: flechas para moverse, Enter para elegir, Escape para dejar
     lo que estaba, y una «x» para quitar el filtro. Reusa el aspecto de la
     lista del buscador de CUPS (combo-cups). */

  const combos = new Map();

  function crearCombo(select) {
    const campo = select.closest('.field');
    const etiqueta = campo && campo.querySelector('label[for="' + select.id + '"]');
    const contenedor = elemento('div', 'combo-cups combo-filtro');
    const entrada = elemento('input', 'combo-filtro__entrada');
    entrada.type = 'text';
    entrada.id = select.id + 'Buscar';
    entrada.autocomplete = 'off';
    entrada.spellcheck = false;
    entrada.setAttribute('role', 'combobox');
    entrada.setAttribute('aria-autocomplete', 'list');
    entrada.setAttribute('aria-expanded', 'false');
    const lista = elemento('ul', 'combo-cups__lista combo-filtro__lista');
    lista.id = select.id + 'Lista';
    lista.setAttribute('role', 'listbox');
    lista.hidden = true;
    entrada.setAttribute('aria-controls', lista.id);
    const limpiar = elemento('button', 'combo-filtro__limpiar');
    limpiar.type = 'button';
    limpiar.setAttribute('aria-label', 'Quitar el filtro' + (etiqueta ? ' de ' + etiqueta.textContent.toLowerCase() : ''));
    limpiar.appendChild(elemento('i', 'ph ph-x')).setAttribute('aria-hidden', 'true');
    /* Sin filtro elegido, la flecha dice que es una lista; con filtro, la
       «x» ocupa su lugar. */
    const flecha = elemento('i', 'ph ph-caret-down combo-filtro__flecha');
    flecha.setAttribute('aria-hidden', 'true');
    contenedor.appendChild(entrada);
    contenedor.appendChild(flecha);
    contenedor.appendChild(limpiar);
    contenedor.appendChild(lista);
    select.parentNode.insertBefore(contenedor, select);
    select.hidden = true;
    select.tabIndex = -1;
    if (etiqueta) etiqueta.htmlFor = entrada.id;

    let visibles = [];
    let activa = -1;

    const opcionTodos = function () { return select.querySelector('option[value=""]'); };

    function sincronizar() {
      const elegida = select.options[select.selectedIndex];
      entrada.value = elegida && (elegida.value || !opcionTodos()) ? elegida.textContent : '';
      entrada.placeholder = opcionTodos() ? opcionTodos().textContent : '';
      limpiar.hidden = !select.value || !opcionTodos();
      flecha.hidden = !limpiar.hidden;
    }

    function marcar(i) {
      activa = i;
      Array.from(lista.children).forEach(function (li, j) {
        li.classList.toggle('combo-cups__opcion--activa', j === i);
      });
      const li = lista.children[i];
      if (li && li.id) {
        entrada.setAttribute('aria-activedescendant', li.id);
        if (li.scrollIntoView) li.scrollIntoView({ block: 'nearest' });
      } else {
        entrada.removeAttribute('aria-activedescendant');
      }
    }

    function pintarLista(consulta) {
      visibles = Array.from(select.options).filter(function (o) { return !consulta || coincide(o.textContent, consulta); });
      lista.innerHTML = '';
      if (visibles.length === 0) {
        lista.appendChild(elemento('li', 'combo-cups__aviso', 'Nada coincide con «' + consulta + '».'));
      }
      visibles.forEach(function (opcion, i) {
        const li = elemento('li', 'combo-cups__opcion combo-filtro__opcion' + (opcion.value ? '' : ' combo-filtro__todos'),
          opcion.textContent);
        li.id = lista.id + '-' + i;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', opcion.value === select.value ? 'true' : 'false');
        /* mousedown y no click: el campo no pierde el foco antes de elegir. */
        li.addEventListener('mousedown', function (evento) { evento.preventDefault(); elegir(opcion); });
        lista.appendChild(li);
      });
      marcar(consulta ? (visibles.length ? 0 : -1) : visibles.findIndex(function (o) { return o.value === select.value; }));
    }

    function abrir(consulta) {
      pintarLista(consulta);
      lista.hidden = false;
      entrada.setAttribute('aria-expanded', 'true');
    }

    function cerrar() {
      lista.hidden = true;
      entrada.setAttribute('aria-expanded', 'false');
      entrada.removeAttribute('aria-activedescendant');
    }

    function elegir(opcion) {
      const cambio = select.value !== opcion.value;
      select.value = opcion.value;
      cerrar();
      sincronizar();
      if (cambio) select.dispatchEvent(new Event('change'));
    }

    entrada.addEventListener('focus', function () { entrada.select(); abrir(''); });
    entrada.addEventListener('input', function () { abrir(entrada.value); });
    entrada.addEventListener('blur', function () { cerrar(); sincronizar(); });
    entrada.addEventListener('keydown', function (evento) {
      if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
        evento.preventDefault();
        if (lista.hidden) { abrir(''); return; }
        const paso = evento.key === 'ArrowDown' ? 1 : -1;
        marcar(Math.max(0, Math.min(visibles.length - 1, activa + paso)));
      } else if (evento.key === 'Enter') {
        /* Enter elige; no envía el formulario. */
        evento.preventDefault();
        if (!lista.hidden && visibles[activa]) elegir(visibles[activa]);
      } else if (evento.key === 'Escape' && !lista.hidden) {
        evento.preventDefault();
        cerrar();
        sincronizar();
      }
    });
    limpiar.addEventListener('click', function () {
      if (opcionTodos()) elegir(opcionTodos());
      entrada.focus();
    });
    /* Si el valor cambia por código (al restaurar o al repintar las
       opciones), el texto lo sigue. */
    select.addEventListener('change', sincronizar);

    combos.set(select.id, { sincronizar: sincronizar });
    sincronizar();
    /* Quien lo crea (también los tableros, tableros.js) lo resincroniza
       cuando cambia las opciones o el valor por código. */
    return sincronizar;
  }

  /* ---------------------------------------------------------
     Filtros que dependen de lo que hay en el período
     --------------------------------------------------------- */

  function llenarSelect(select, opciones, todos) {
    const actual = select.value;
    const textoActual = select.selectedIndex >= 0 ? select.options[select.selectedIndex].textContent : actual;
    select.innerHTML = '';
    select.appendChild(elemento('option', null, todos)).value = '';
    opciones.forEach(function (o) {
      const opcion = elemento('option', null, o.detalle ? o.etiqueta + ' — ' + o.detalle : o.etiqueta);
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
    if (combos.has(select.id)) combos.get(select.id).sincronizar();
  }

  function pintarOpciones(op) {
    llenarSelect($('productividadEbs'), op.ebs.map(function (c) { return { valor: c, etiqueta: c }; }),
      soloPropia() ? 'Todos mis EBS' : 'Todos los EBS');
    llenarSelect($('productividadComuna'), op.comunas, 'Todas las comunas');
    if (!soloPropia()) llenarSelect($('productividadPersona'), op.personas, 'Todo el personal');
  }

  /* ---------------------------------------------------------
     Resumen del período
     ---------------------------------------------------------
     Las fichas (el trabajo) abren la cadena de lo que alcanzaron:
     viviendas, hogares, familias y personas, con la razón que une cada
     nivel con el anterior (la misma cadena del tablero de población).
     Debajo, el ritmo (días con fichas y promedio) y lo que quedó
     pendiente, con su punto ámbar y su texto. Las ocho cifras llevan
     reporte__cifra-valor y van en este orden: fichas, viviendas, hogares,
     familias, personas, días, promedio y plan pendiente. */

  function icono(nombre) {
    const i = elemento('i', 'ph ' + nombre);
    i.setAttribute('aria-hidden', 'true');
    return i;
  }

  function segun(n, uno, varios) { return n === 1 ? uno : varios; }

  /* «1,3 por familia»; vacío (pero con su renglón) si no hay con qué dividir. */
  function razon(parte, todo, texto) {
    return todo > 0 ? decimal(parte / todo) + ' ' + texto : '';
  }

  function pintarResumen(destino, datos) {
    const t = datos.totales;
    const panel = elemento('section', 'productividad__panel productividad__resumen');
    panel.setAttribute('aria-labelledby', 'productividadResumenTitulo');

    const cabecera = elemento('div', 'productividad__panel-cabecera');
    const titulo = elemento('h3', 'productividad__panel-titulo', 'Resumen del período');
    titulo.id = 'productividadResumenTitulo';
    cabecera.appendChild(titulo);
    const alcance = elemento('p', 'productividad__alcance');
    alcance.appendChild(icono('ph-calendar-blank'));
    alcance.appendChild(elemento('span', null, describirFiltros(datos)));
    cabecera.appendChild(alcance);
    panel.appendChild(cabecera);

    /* Cinco eslabones iguales en una rejilla: icono, cifra, nombre y
       detalle de cada uno caen en la misma fila que los de sus vecinos. */
    const cadena = elemento('ol', 'cadena productividad__cadena');
    cadena.setAttribute('aria-label', 'Las fichas del período y lo que alcanzaron');
    [
      { valor: t.fichas, uno: 'ficha', varios: 'fichas', icono: 'ph-clipboard-text',
        detalle: porRegistro(datos.periodo.fecha) ? 'guardadas en la app' : 'con la visita en el período' },
      { valor: t.viviendas, uno: 'vivienda', varios: 'viviendas', icono: 'ph-house-line', detalle: segun(t.viviendas, 'visitada', 'visitadas') },
      { valor: t.hogares, uno: 'hogar', varios: 'hogares', icono: 'ph-door-open', detalle: razon(t.hogares, t.viviendas, 'por vivienda') },
      { valor: t.familias, uno: 'familia', varios: 'familias', icono: 'ph-users-three', detalle: razon(t.familias, t.hogares, 'por hogar') },
      { valor: t.personas, uno: 'persona', varios: 'personas', icono: 'ph-user', detalle: razon(t.personas, t.familias, 'por familia') }
    ].forEach(function (n, i) {
      const li = elemento('li', 'cadena__nivel' + (i === 0 ? ' productividad__eslabon-fichas' : '') +
        (n.valor === 0 ? ' cadena__nivel--cero' : ''));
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
      li.appendChild(elemento('span', 'cadena__valor reporte__cifra-valor', cantidad(n.valor)));
      li.appendChild(elemento('span', 'cadena__etiqueta', segun(n.valor, n.uno, n.varios)));
      li.appendChild(elemento('span', 'cadena__detalle', n.detalle));
      cadena.appendChild(li);
    });
    panel.appendChild(cadena);

    /* Segunda franja, en las mismas cinco columnas: el ritmo (días con
       fichas y promedio) y lo pendiente (ámbar, con su texto). En cero, se
       apaga. Sólo días, promedio y plan pendiente son cifras del reporte
       (reporte__cifra-valor); las otras dos son avisos. */
    const prom = t.diasActivos > 0 ? t.fichas / t.diasActivos : 0;
    const indicadores = elemento('ul', 'productividad__indicadores');
    indicadores.setAttribute('aria-label', 'Ritmo y pendientes');
    const indicador = function (d) {
      const li = elemento('li', 'productividad__indicador' + (d.pendiente ? ' is-pendiente' : '') + (d.cero ? ' is-cero' : ''));
      li.appendChild(icono(d.icono));
      li.appendChild(elemento('span', 'productividad__indicador-valor' + (d.cifra ? ' reporte__cifra-valor' : ''), d.valor));
      li.appendChild(document.createTextNode(' '));
      li.appendChild(elemento('span', 'productividad__indicador-etiqueta', d.etiqueta));
      if (d.nota) li.appendChild(elemento('span', 'productividad__indicador-nota', d.nota));
      indicadores.appendChild(li);
    };
    indicador({ icono: 'ph-calendar-dots', valor: cantidad(t.diasActivos), cifra: true, cero: t.diasActivos === 0,
      etiqueta: segun(t.diasActivos, 'día con fichas', 'días con fichas') });
    indicador({ icono: 'ph-trend-up', valor: decimal(prom), cifra: true, cero: prom === 0, etiqueta: 'fichas por día con actividad' });
    indicador({ icono: 'ph-clipboard', valor: cantidad(t.planPendiente), cifra: true, pendiente: t.planPendiente > 0,
      cero: t.planPendiente === 0, etiqueta: 'con plan de cuidado pendiente' });
    indicador({ icono: 'ph-user-plus', valor: cantidad(t.integrantesPendientes), pendiente: t.integrantesPendientes > 0,
      cero: !t.integrantesPendientes, etiqueta: 'integrantes declarados por completar' });
    indicador({ icono: 'ph-warning-circle', valor: cantidad(t.incompletas), pendiente: t.incompletas > 0,
      cero: !t.incompletas, etiqueta: 'visitas cerradas como incompletas',
      nota: t.sinConsentimiento ? cantidad(t.sinConsentimiento) + ' sin consentimiento' : '' });
    panel.appendChild(indicadores);
    destino.appendChild(panel);
  }

  /* ---------------------------------------------------------
     Gráfico: fichas por día (o por semana)
     --------------------------------------------------------- */

  function serieDelPeriodo(datos) {
    const conteo = new Map(datos.porDia.map(function (d) { return [d.fecha, d.fichas]; }));
    const desde = deIso(datos.periodo.desde);
    const hasta = deIso(datos.periodo.hasta);
    const dias = Math.round((hasta - desde) / 86400000) + 1;
    const porSemana = dias > MAX_DIAS_POR_DIA;
    const serie = [];
    const cursor = new Date(desde);
    while (cursor <= hasta) {
      const iso = fechaIso(cursor);
      const valor = conteo.get(iso) || 0;
      if (porSemana) {
        const lunes = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - ((cursor.getDay() + 6) % 7));
        const clave = fechaIso(lunes);
        const ultimaSemana = serie[serie.length - 1];
        if (ultimaSemana && ultimaSemana.clave === clave) ultimaSemana.valor += valor;
        else serie.push({ clave: clave, valor: valor, texto: 'Semana del ' + fechaCorta(clave, true) });
      } else {
        serie.push({ clave: iso, valor: valor, texto: fechaCorta(iso, true) });
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return { serie: serie, porSemana: porSemana };
  }

  function topeRedondo(maximo) {
    if (maximo <= 4) return Math.max(maximo, 1);
    const paso = Math.pow(10, Math.floor(Math.log10(maximo)));
    return Math.ceil(maximo / (paso / 2)) * (paso / 2);
  }

  /* El gráfico se dibuja al ancho real de su panel (las letras miden lo
     mismo en el computador y en el celular) y se vuelve a dibujar si el
     panel cambia de ancho. */
  let observadorGrafico = null;
  const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];

  function diaYMes(iso) {
    const d = deIso(iso);
    return d.getDate() + ' ' + MESES_CORTOS[d.getMonth()];
  }

  function pintarGrafico(destino, datos) {
    const { serie, porSemana } = serieDelPeriodo(datos);
    const bloque = elemento('section', 'productividad__panel productividad__bloque');
    const cabecera = elemento('div', 'productividad__panel-cabecera');
    cabecera.appendChild(elemento('h3', 'reporte__subtitulo', porSemana ? 'Fichas por semana' : 'Fichas por día'));
    bloque.appendChild(cabecera);
    if (observadorGrafico) { observadorGrafico.disconnect(); observadorGrafico = null; }

    const maximo = serie.reduce(function (m, p) { return Math.max(m, p.valor); }, 0);
    if (maximo === 0) {
      const vacio = elemento('div', 'productividad__vacio');
      if (porRegistro(datos.periodo.fecha)) {
        vacio.appendChild(elemento('p', null, 'No se guardaron fichas en la app en este período.'));
      } else {
        vacio.appendChild(elemento('p', null, 'No hay fichas con la visita en este período. Las que se pasan a la app ' +
          'después de la visita aparecen en el día de su visita.'));
        /* El mismo botón de texto que «Quitar filtros» del tablero. */
        const cambiar = elemento('button', 'tablero-filtros__quitar');
        cambiar.type = 'button';
        cambiar.appendChild(elemento('i', 'ph ph-calendar-check')).setAttribute('aria-hidden', 'true');
        cambiar.appendChild(elemento('span', null, 'Contar por fecha de registro'));
        cambiar.addEventListener('click', function () { contarPor('registro'); });
        vacio.appendChild(cambiar);
      }
      bloque.appendChild(vacio);
      destino.appendChild(bloque);
      return;
    }

    /* La línea del promedio por día con fichas: sólo por día y con al
       menos dos días con fichas (con uno, la línea sería la barra). */
    const t = datos.totales;
    const prom = !porSemana && t.diasActivos > 1 && serie.length > 2 ? t.fichas / t.diasActivos : 0;
    if (prom) {
      const leyenda = elemento('p', 'productividad__leyenda');
      leyenda.appendChild(elemento('span', 'productividad__leyenda-linea')).setAttribute('aria-hidden', 'true');
      leyenda.appendChild(document.createTextNode('Promedio en los días con fichas: '));
      leyenda.appendChild(elemento('strong', null, decimal(prom)));
      cabecera.appendChild(leyenda);
    }

    const contenedor = elemento('div', 'productividad__grafico' + (crecerBarras ? ' productividad__grafico--crece' : ''));
    bloque.appendChild(contenedor);
    destino.appendChild(bloque);

    const contexto = { serie: serie, porSemana: porSemana, maximo: maximo, prom: prom };
    let dibujado = dibujarGrafico(contenedor, contexto);
    if (typeof ResizeObserver === 'function') {
      const observador = new ResizeObserver(function () {
        const ancho = Math.round(contenedor.clientWidth);
        if (ancho >= 240 && Math.abs(ancho - dibujado) > 4) {
          contenedor.classList.remove('productividad__grafico--crece');
          dibujado = dibujarGrafico(contenedor, contexto);
        }
      });
      observador.observe(contenedor);
      observadorGrafico = observador;
    }
  }

  /* Dibuja las columnas en `contenedor` y devuelve el ancho usado. */
  function dibujarGrafico(contenedor, c) {
    const serie = c.serie;
    const medido = Math.round(contenedor.clientWidth || 0);
    const ancho = medido >= 240 ? medido : 720;
    const angosto = ancho < 520;
    const alto = angosto ? 196 : 232;
    const margenIzq = 30;
    const margenDer = 2;
    const margenSup = 22;
    const margenInf = 28;
    const area = ancho - margenIzq - margenDer;
    const ranura = area / serie.length;
    /* Columnas de hasta 30 px (20 en el celular), con un tercio de la
       ranura como aire entre vecinas. */
    const grosor = Math.max(1.5, Math.min(angosto ? 20 : 30, ranura * 0.64));
    const tope = topeRedondo(Math.max(c.maximo, Math.ceil(c.prom)));
    const base = alto - margenInf;
    const escala = (base - margenSup) / tope;
    /* La cifra encima de cada columna, si cabe. */
    const conCifras = ranura >= 22;

    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + ancho + ' ' + alto);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', (c.porSemana ? 'Fichas por semana' : 'Fichas por día') + '; máximo ' +
      c.maximo + (c.prom ? '; promedio en los días con fichas ' + decimal(c.prom) : '') + '. El detalle está en la tabla.');

    const linea = function (y, clase) {
      const l = document.createElementNS(NS, 'line');
      l.setAttribute('x1', margenIzq); l.setAttribute('x2', ancho - margenDer);
      l.setAttribute('y1', y); l.setAttribute('y2', y);
      l.setAttribute('class', clase);
      svg.appendChild(l);
      return l;
    };
    const texto = function (x, y, contenido, ancla, clase) {
      const el = document.createElementNS(NS, 'text');
      el.setAttribute('x', x); el.setAttribute('y', y);
      el.setAttribute('text-anchor', ancla || 'start');
      el.setAttribute('class', clase || 'productividad__eje');
      el.textContent = contenido;
      svg.appendChild(el);
      return el;
    };

    /* Guías en el tope y en la mitad (si es entera); el cero es la base. */
    [tope / 2, tope].forEach(function (v) {
      if (v !== Math.round(v) || v === 0) return;
      const y = base - v * escala;
      linea(y, 'productividad__guia');
      texto(margenIzq - 8, y + 4, cantidad(v), 'end');
    });
    texto(margenIzq - 8, base + 4, '0', 'end');
    /* El promedio, detrás de las columnas: referencia, no dato. */
    if (c.prom) linea(base - c.prom * escala, 'productividad__promedio');

    const aviso = elemento('div', 'productividad__tooltip');
    aviso.hidden = true;

    serie.forEach(function (punto, i) {
      const centro = margenIzq + (i + 0.5) * ranura;
      const x = centro - grosor / 2;
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'productividad__columna');
      g.setAttribute('tabindex', '0');
      g.setAttribute('aria-label', punto.texto + ': ' + punto.valor + (punto.valor === 1 ? ' ficha' : ' fichas'));
      g.style.setProperty('--i', String(Math.min(i, 40)));

      /* El blanco del cursor es toda la ranura, no sólo la barra. */
      const zona = document.createElementNS(NS, 'rect');
      zona.setAttribute('x', margenIzq + i * ranura); zona.setAttribute('y', 0);
      zona.setAttribute('width', ranura); zona.setAttribute('height', base);
      zona.setAttribute('class', 'productividad__zona');
      g.appendChild(zona);

      let arriba = base;
      if (punto.valor > 0) {
        const h = Math.max(2, punto.valor * escala);
        const r = Math.min(4, grosor / 2, h);
        const y = base - h;
        arriba = y;
        const barra = document.createElementNS(NS, 'path');
        /* Punta redondeada de 4 px, cuadrada en la base. */
        barra.setAttribute('d', 'M' + x + ',' + base + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y +
          'H' + (x + grosor - r) + 'Q' + (x + grosor) + ',' + y + ' ' + (x + grosor) + ',' + (y + r) + 'V' + base + 'Z');
        barra.setAttribute('class', 'productividad__barra');
        g.appendChild(barra);
        if (conCifras) {
          const cifra = document.createElementNS(NS, 'text');
          cifra.setAttribute('x', centro); cifra.setAttribute('y', y - 6);
          cifra.setAttribute('text-anchor', 'middle');
          cifra.setAttribute('class', 'productividad__cifra');
          cifra.textContent = cantidad(punto.valor);
          g.appendChild(cifra);
        }
      } else {
        /* Un día sin fichas se marca en la base: el ritmo de la semana se
           sigue leyendo. */
        const cero = document.createElementNS(NS, 'rect');
        cero.setAttribute('x', x); cero.setAttribute('y', base - 3);
        cero.setAttribute('width', grosor); cero.setAttribute('height', 3);
        cero.setAttribute('rx', Math.min(1.5, grosor / 2));
        cero.setAttribute('class', 'productividad__cero');
        g.appendChild(cero);
      }

      const mostrar = function () {
        aviso.textContent = '';
        aviso.appendChild(elemento('strong', null, String(punto.valor)));
        aviso.appendChild(document.createTextNode(punto.valor === 1 ? ' ficha · ' : ' fichas · '));
        aviso.appendChild(document.createTextNode(punto.texto));
        aviso.hidden = false;
        aviso.style.left = (centro / ancho * 100) + '%';
        aviso.style.top = Math.max(0, arriba - (conCifras && punto.valor > 0 ? 18 : 4)) + 'px';
        g.classList.add('is-activa');
      };
      const ocultar = function () { aviso.hidden = true; g.classList.remove('is-activa'); };
      g.addEventListener('mouseenter', mostrar);
      g.addEventListener('focus', mostrar);
      g.addEventListener('mouseleave', ocultar);
      g.addEventListener('blur', ocultar);
      svg.appendChild(g);
    });

    linea(base, 'productividad__base');

    /* Fechas del eje: la primera, y después cada lunes (por día) o cada
       tantas semanas como quepan, sin que se pisen; la última si cabe. */
    const separacion = Math.max(1, Math.ceil((angosto ? 50 : 60) / ranura));
    let ultimaEtiqueta = -Infinity;
    const etiquetar = function (i) {
      const centro = margenIzq + (i + 0.5) * ranura;
      /* «28 nov» mide unos 34 px: pegada al borde derecho, se alinea a él. */
      if (centro + 18 > ancho) texto(ancho - margenDer, alto - 8, diaYMes(serie[i].clave), 'end');
      else texto(centro, alto - 8, diaYMes(serie[i].clave), 'middle');
      ultimaEtiqueta = i;
    };
    serie.forEach(function (punto, i) {
      if (i - ultimaEtiqueta < separacion) return;
      const lunes = c.porSemana || separacion === 1 || deIso(punto.clave).getDay() === 1;
      if (i === 0 || lunes) etiquetar(i);
    });
    const ultimo = serie.length - 1;
    if (ultimo > 0 && ultimo - ultimaEtiqueta >= separacion) etiquetar(ultimo);

    contenedor.textContent = '';
    contenedor.appendChild(svg);
    contenedor.appendChild(aviso);
    return ancho;
  }

  /* ---------------------------------------------------------
     Tabla
     --------------------------------------------------------- */

  function valorDe(fila, clave) {
    if (clave === 'promedio') return promedio(fila);
    if (clave === 'ultima') return fila.ultima || '';
    if (clave === 'grupo') return fila.clave || '';
    return fila[clave] || 0;
  }

  function ordenarFilas(filas, agrupar) {
    const o = orden || (POR_FECHA.indexOf(agrupar) !== -1
      ? { clave: 'grupo', asc: true } : { clave: 'fichas', asc: false });
    return filas.slice().sort(function (a, b) {
      let d;
      if (o.clave === 'grupo' && POR_FECHA.indexOf(agrupar) === -1) {
        d = String(a.etiqueta || '').localeCompare(String(b.etiqueta || ''), 'es', { numeric: true });
      } else {
        const va = valorDe(a, o.clave);
        const vb = valorDe(b, o.clave);
        d = va < vb ? -1 : va > vb ? 1 : 0;
      }
      if (d === 0) d = String(a.etiqueta || '').localeCompare(String(b.etiqueta || ''), 'es', { numeric: true });
      return o.asc ? d : -d;
    });
  }

  /* La tabla del agrupamiento y su buscador. El buscador oculta las filas
     que no coinciden mientras se escribe, sin volver a pedir nada; las
     cifras de arriba y la descarga siguen siendo del reporte completo. */
  function armarTabla(datos) {
    const filas = ordenarFilas(datos.filas, datos.agrupar);
    const maximo = filas.reduce(function (m, f) { return Math.max(m, f.fichas); }, 0) || 1;
    const o = orden || {};

    const envoltura = elemento('div', 'table-wrapper');
    const tabla = elemento('table', 'data-table productividad__tabla');
    const thead = elemento('thead');
    const cabecera = elemento('tr');
    [{ clave: 'grupo', titulo: AGRUPACIONES[datos.agrupar] }].concat(COLUMNAS).forEach(function (col) {
      const th = elemento('th');
      th.setAttribute('scope', 'col');
      if (col.clave !== 'grupo') th.className = 'productividad__num';
      const boton = elemento('button', 'productividad__orden', col.titulo);
      boton.type = 'button';
      if (o.clave === col.clave) {
        th.setAttribute('aria-sort', o.asc ? 'ascending' : 'descending');
        boton.appendChild(elemento('i', 'ph ' + (o.asc ? 'ph-caret-up' : 'ph-caret-down')));
      }
      boton.addEventListener('click', function () {
        orden = { clave: col.clave, asc: o.clave === col.clave ? !o.asc : col.clave === 'grupo' };
        pintar(ultimo);
      });
      th.appendChild(boton);
      cabecera.appendChild(th);
    });
    thead.appendChild(cabecera);
    tabla.appendChild(thead);

    const cuerpo = elemento('tbody');
    filas.forEach(function (f) {
      const tr = elemento('tr', f.fichas === 0 ? 'is-cero' : null);
      /* Lo que encuentra el buscador de la tabla: el nombre del grupo, su
         detalle (rol y EBS de una persona, comuna de un territorio) y su
         clave (la fecha AAAA-MM-DD de un día, el código de un EBS). */
      tr.dataset.texto = [etiquetaDeGrupo(f, datos.agrupar), f.detalle, f.clave].filter(Boolean).join(' ');
      const grupo = elemento('th', 'productividad__grupo');
      grupo.setAttribute('scope', 'row');
      grupo.appendChild(elemento('span', 'productividad__nombre', etiquetaDeGrupo(f, datos.agrupar)));
      if (f.detalle) grupo.appendChild(elemento('span', 'productividad__detalle', f.detalle));
      tr.appendChild(grupo);

      COLUMNAS.forEach(function (col) {
        const td = elemento('td', 'productividad__num');
        if (col.clave === 'fichas') {
          td.className += ' productividad__fichas';
          td.appendChild(elemento('span', null, cantidad(f.fichas)));
          const carril = elemento('span', 'productividad__carril');
          carril.setAttribute('aria-hidden', 'true');
          const relleno = elemento('span', 'productividad__relleno');
          relleno.style.setProperty('--proporcion', (f.fichas / maximo).toFixed(4));
          carril.appendChild(relleno);
          td.appendChild(carril);
        } else if (col.clave === 'promedio') {
          td.textContent = f.diasActivos ? decimal(promedio(f)) : '—';
        } else if (col.clave === 'ultima') {
          td.textContent = f.ultima ? fechaCorta(f.ultima, true) : '—';
        } else {
          td.textContent = cantidad(f[col.clave] || 0);
        }
        tr.appendChild(td);
      });
      cuerpo.appendChild(tr);
    });
    const sinCoincidencias = elemento('tr', 'productividad__sin-coincidencias');
    const celda = elemento('td');
    celda.colSpan = COLUMNAS.length + 1;
    sinCoincidencias.appendChild(celda);
    sinCoincidencias.hidden = true;
    cuerpo.appendChild(sinCoincidencias);
    tabla.appendChild(cuerpo);
    envoltura.appendChild(tabla);

    const buscador = elemento('label', 'productividad__buscador');
    buscador.appendChild(elemento('i', 'ph ph-magnifying-glass')).setAttribute('aria-hidden', 'true');
    const caja = elemento('input');
    caja.type = 'search';
    caja.id = 'productividadBuscarTabla';
    caja.autocomplete = 'off';
    caja.spellcheck = false;
    caja.placeholder = 'Buscar en la tabla…';
    caja.setAttribute('aria-label', 'Buscar en la tabla');
    caja.value = busquedaTabla;
    buscador.appendChild(caja);
    const cuenta = elemento('span', 'productividad__cuenta');
    cuenta.setAttribute('aria-live', 'polite');
    buscador.appendChild(cuenta);

    const filasDeDatos = Array.from(cuerpo.querySelectorAll('tr[data-texto]'));
    function filtrarFilas() {
      busquedaTabla = caja.value;
      let vistas = 0;
      filasDeDatos.forEach(function (tr) {
        const visible = !busquedaTabla.trim() || coincide(tr.dataset.texto, busquedaTabla);
        tr.hidden = !visible;
        if (visible) vistas++;
      });
      sinCoincidencias.hidden = vistas > 0;
      celda.textContent = 'Nada en la tabla coincide con «' + busquedaTabla.trim() + '».';
      cuenta.textContent = busquedaTabla.trim() ? cantidad(vistas) + ' de ' + cantidad(filasDeDatos.length) : '';
    }
    caja.addEventListener('input', filtrarFilas);
    filtrarFilas();

    return { envoltura: envoltura, buscador: buscador };
  }

  function pintarTabla(destino, datos) {
    const bloque = elemento('section', 'productividad__panel productividad__bloque');
    const nombreGrupo = AGRUPACIONES[datos.agrupar];
    const cabeceraTabla = elemento('div', 'productividad__cabecera-tabla');
    const titulo = elemento('h3', 'reporte__subtitulo', 'Por ' + (nombreGrupo === 'EBS' ? nombreGrupo : nombreGrupo.toLowerCase()));
    const conCeros = datos.filas.filter(function (f) { return f.fichas === 0; }).length;
    if (conCeros) {
      titulo.appendChild(elemento('span', 'productividad__ceros',
        cantidad(conCeros) + ' sin fichas en el período'));
    }
    cabeceraTabla.appendChild(titulo);
    bloque.appendChild(cabeceraTabla);

    if (datos.filas.length === 0) {
      bloque.appendChild(elemento('p', 'productividad__vacio', 'No hay nada que mostrar con estos filtros.'));
      destino.appendChild(bloque);
      return;
    }

    const tabla = armarTabla(datos);
    cabeceraTabla.appendChild(tabla.buscador);
    bloque.appendChild(tabla.envoltura);
    destino.appendChild(bloque);
  }

  /* ---------------------------------------------------------
     Por territorio: el gráfico de barras
     ---------------------------------------------------------
     Lo que antes estaba en Inicio (decisión del 04/12/2026), ahora del
     período y los filtros: una barra por territorio, con las viviendas
     visitadas y sus familias. Una sola serie, así que no lleva leyenda: el
     título dice qué se mide y cada barra lleva su cifra escrita. Las barras
     se miden contra el territorio con más viviendas. «Tabla» cambia el
     gráfico por la tabla del agrupamiento (con su buscador), que trae
     también hogares, personas, días y plan pendiente. */

  const TERRITORIOS_VISIBLES = 8;

  /* «T78 · El Hormiguero 1 (rural)» → código y nombre por separado. */
  function partesDeTerritorio(codigo) {
    const etiqueta = typeof etiquetaTerritorio === 'function' ? etiquetaTerritorio(codigo) : codigo;
    const corte = etiqueta.indexOf(' · ');
    return { codigo: codigo, nombre: corte === -1 ? '' : etiqueta.slice(corte + 3) };
  }

  function barraDeTerritorio(f, i, maximo) {
    const li = elemento('li', 'barra' + (f.clave ? '' : ' is-apagada'));
    li.style.setProperty('--proporcion', (f.viviendas / maximo).toFixed(4));
    li.style.setProperty('--orden', String(i));
    const nombre = elemento('span', 'barra__nombre');
    if (f.clave) {
      const partes = partesDeTerritorio(f.clave);
      nombre.appendChild(elemento('span', 'barra__codigo', partes.codigo));
      nombre.appendChild(document.createTextNode(partes.nombre || f.detalle || ''));
    } else {
      nombre.textContent = 'Sin territorio';
    }
    li.appendChild(nombre);
    const cifras = elemento('span', 'barra__cifras');
    cifras.appendChild(elemento('strong', null, cantidad(f.viviendas)));
    cifras.appendChild(document.createTextNode(' ' + (f.viviendas === 1 ? 'vivienda' : 'viviendas')));
    cifras.appendChild(elemento('span', 'barra__secundaria', ' · ' + cantidad(f.familias) + ' ' + (f.familias === 1 ? 'familia' : 'familias')));
    li.appendChild(cifras);
    const carril = elemento('span', 'barra__carril');
    carril.setAttribute('aria-hidden', 'true');
    carril.appendChild(elemento('span', 'barra__relleno'));
    li.appendChild(carril);
    return li;
  }

  function graficoDeTerritorios(datos) {
    /* De más a menos viviendas; lo que no tiene territorio, al final. */
    const filas = datos.filas.filter(function (f) { return f.viviendas > 0; }).sort(function (a, b) {
      return (!a.clave) - (!b.clave) || b.viviendas - a.viviendas || b.familias - a.familias ||
        String(a.clave).localeCompare(String(b.clave), 'es', { numeric: true });
    });
    const caja = elemento('div', 'productividad__territorios');
    const lista = elemento('ul', 'barras' + (crecerBarras ? ' barras--crece' : ''));
    const maximo = filas.reduce(function (m, f) { return Math.max(m, f.viviendas); }, 0) || 1;
    const visibles = territoriosCompletos ? filas : filas.slice(0, TERRITORIOS_VISIBLES);
    visibles.forEach(function (f, i) { lista.appendChild(barraDeTerritorio(f, i, maximo)); });
    caja.appendChild(lista);

    if (filas.length > TERRITORIOS_VISIBLES) {
      const mas = elemento('button', 'tablero-filtros__quitar productividad__mas');
      mas.type = 'button';
      mas.setAttribute('aria-expanded', territoriosCompletos ? 'true' : 'false');
      mas.appendChild(elemento('i', 'ph ' + (territoriosCompletos ? 'ph-caret-up' : 'ph-caret-down'))).setAttribute('aria-hidden', 'true');
      mas.appendChild(elemento('span', null, territoriosCompletos
        ? 'Ver sólo los ' + TERRITORIOS_VISIBLES + ' con más viviendas'
        : 'Ver los ' + cantidad(filas.filter(function (f) { return f.clave; }).length) + ' territorios'));
      mas.addEventListener('click', function () {
        territoriosCompletos = !territoriosCompletos;
        pintar(ultimo);
        const nuevo = $('productividadResultado').querySelector('.productividad__mas');
        if (nuevo) nuevo.focus();
      });
      caja.appendChild(mas);
    }
    return caja;
  }

  function pintarTerritorios(destino, datos) {
    const bloque = elemento('section', 'productividad__panel productividad__bloque');
    const cabecera = elemento('div', 'productividad__cabecera-tabla');
    const titulo = elemento('h3', 'reporte__subtitulo', territorioEnTabla ? 'Por territorio' : 'Viviendas por territorio');
    cabecera.appendChild(titulo);
    bloque.appendChild(cabecera);

    if (datos.filas.length === 0) {
      bloque.appendChild(elemento('p', 'productividad__vacio', 'No hay viviendas visitadas con estos filtros.'));
      destino.appendChild(bloque);
      return;
    }

    const conTerritorio = datos.filas.filter(function (f) { return f.clave && f.viviendas > 0; }).length;
    titulo.appendChild(elemento('span', 'productividad__cuantos',
      cantidad(conTerritorio) + (conTerritorio === 1 ? ' territorio' : ' territorios')));

    const acciones = elemento('div', 'productividad__acciones');
    const tabla = armarTabla(datos);
    tabla.buscador.hidden = !territorioEnTabla;
    acciones.appendChild(tabla.buscador);
    /* El mismo botón «Tabla» de los paneles del tablero de población. */
    const alternar = elemento('button', 'tpanel__alternar');
    alternar.type = 'button';
    alternar.id = 'productividadAlternarTerritorio';
    alternar.setAttribute('aria-pressed', territorioEnTabla ? 'true' : 'false');
    alternar.setAttribute('aria-label', 'Ver «Viviendas por territorio» como ' + (territorioEnTabla ? 'gráfico' : 'tabla'));
    alternar.appendChild(elemento('i', 'ph ' + (territorioEnTabla ? 'ph-chart-bar' : 'ph-table'))).setAttribute('aria-hidden', 'true');
    alternar.appendChild(elemento('span', null, territorioEnTabla ? 'Gráfico' : 'Tabla'));
    alternar.addEventListener('click', function () {
      territorioEnTabla = !territorioEnTabla;
      pintar(ultimo);
      const nuevo = $('productividadAlternarTerritorio');
      if (nuevo) nuevo.focus();
    });
    acciones.appendChild(alternar);
    cabecera.appendChild(acciones);

    if (territorioEnTabla) bloque.appendChild(tabla.envoltura);
    else bloque.appendChild(graficoDeTerritorios(datos));
    destino.appendChild(bloque);
  }

  /* ---------------------------------------------------------
     Pintado y pedido
     --------------------------------------------------------- */

  /* El período y su criterio primero; después, los filtros. */
  function describirFiltros(datos) {
    const partes = [fechaCorta(datos.periodo.desde, true) + ' a ' + fechaCorta(datos.periodo.hasta, true),
      textoCriterio(datos.periodo.fecha)];
    if (soloPropia()) partes.push(ambito === 'mia' ? 'Mis fichas' : 'Todo mi EBS');
    const elegido = function (id) {
      const s = $(id);
      return s.value ? s.options[s.selectedIndex].textContent : null;
    };
    ['productividadEbs', 'productividadComuna', 'productividadPersona'].forEach(function (id) {
      const t = elegido(id);
      if (t) partes.push(t);
    });
    return partes.join(' · ');
  }

  function pintar(datos) {
    const destino = $('productividadResultado');
    destino.innerHTML = '';
    /* Visible antes de pintar: el gráfico se mide con el ancho de su panel. */
    destino.hidden = false;
    pintarResumen(destino, datos);
    pintarGrafico(destino, datos);
    if (datos.agrupar === 'territorio') pintarTerritorios(destino, datos);
    else pintarTabla(destino, datos);
    crecerBarras = false;
    $('btnProductividadDescargar').hidden = false;
  }

  async function generar(evento) {
    if (evento) evento.preventDefault();
    const f = filtros();
    const problema = validar(f);
    if (problema) { mostrarError(problema); return; }
    mostrarError('');
    ocupado(true);
    try {
      const consulta = new URLSearchParams();
      Object.keys(f).forEach(function (k) { if (f[k]) consulta.set(k, f[k]); });
      const respuesta = await fetch('/api/productividad?' + consulta.toString());
      const cuerpo = await respuesta.json().catch(function () { return {}; });
      if (!respuesta.ok) throw new Error(cuerpo.error || 'HTTP ' + respuesta.status);
      if (!ultimo || ultimo.agrupar !== cuerpo.agrupar) orden = null;
      ultimo = cuerpo;
      crecerBarras = true;
      pintarOpciones(cuerpo.opciones);
      pintar(cuerpo);
    } catch (error) {
      mostrarError('No fue posible generar el reporte: ' + error.message);
    } finally {
      ocupado(false);
    }
  }

  /* ---------------------------------------------------------
     CSV para Excel: «;» como separador (Excel en español lo abre en
     columnas) y BOM para que respete las tildes.
     --------------------------------------------------------- */

  function celdaCsv(valor) {
    let texto = valor === null || valor === undefined ? '' : String(valor);
    /* Una celda que empieza por = + - @ Excel la toma por fórmula. */
    if (/^[=+\-@]/.test(texto)) texto = "'" + texto;
    return /[";\r\n]/.test(texto) ? '"' + texto.replace(/"/g, '""') + '"' : texto;
  }

  function descargar() {
    if (!ultimo) return;
    const d = ultimo;
    const lineas = [];
    lineas.push(['Reporte de productividad'].map(celdaCsv).join(';'));
    lineas.push(['Período', d.periodo.desde + ' a ' + d.periodo.hasta].map(celdaCsv).join(';'));
    lineas.push(['Contado por', porRegistro(d.periodo.fecha) ? 'Fecha de registro en la app' : 'Fecha de la visita (ítem 16)']
      .map(celdaCsv).join(';'));
    lineas.push(['Filtros', describirFiltros(d).split(' · ').slice(2).join(' · ') || 'Ninguno'].map(celdaCsv).join(';'));
    lineas.push('');
    const titulos = [AGRUPACIONES[d.agrupar], 'Detalle'].concat(COLUMNAS.map(function (c) { return c.titulo; }))
      .concat(['Sin consentimiento', 'Integrantes por completar', 'Primera ficha']);
    lineas.push(titulos.map(celdaCsv).join(';'));
    const fila = function (nombre, detalle, f) {
      return [nombre, detalle || '', f.fichas, f.viviendas, f.hogares, f.familias, f.personas, f.planPendiente,
        f.incompletas, f.diasActivos, f.diasActivos ? decimal(promedio(f)) : '', f.ultima || '',
        f.sinConsentimiento, f.integrantesPendientes, f.primera || ''].map(celdaCsv).join(';');
    };
    ordenarFilas(d.filas, d.agrupar).forEach(function (f) {
      lineas.push(fila(etiquetaDeGrupo(f, d.agrupar), f.detalle, f));
    });
    lineas.push(fila('Total', '', d.totales));

    const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = 'productividad_' + d.agrupar + '_' + d.periodo.desde + '_' + d.periodo.hasta + '.csv';
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* ---------------------------------------------------------
     Entrada
     --------------------------------------------------------- */

  function fijarPeriodo(cual) {
    const p = periodoRapido(cual);
    $('productividadDesde').value = p.desde;
    $('productividadHasta').value = p.hasta;
    document.querySelectorAll('[data-periodo-rapido]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.dataset.periodoRapido === cual ? 'true' : 'false');
    });
  }

  function abrirVista() {
    if (!puedeVer()) return;
    cambiarVista('productividad');
    /* La primera vez se genera sola, con el mes en curso por territorio. */
    if (!ultimo) generar();
  }

  let iniciado = false;

  document.addEventListener('DOMContentLoaded', function () {
    /* Una sola vez: un segundo DOMContentLoaded duplicaría los oyentes y
       cada cambio de filtro pediría el reporte dos veces. */
    if (iniciado || !puedeVer() || !$('formProductividad')) return;
    iniciado = true;
    if (soloPropia()) prepararVistaPropia();
    ['productividadFecha', 'productividadAgrupar', 'productividadEbs', 'productividadComuna', 'productividadPersona'].forEach(function (id) {
      crearCombo($(id));
    });
    pintarCriterio();
    fijarPeriodo('mes');
    $('formProductividad').addEventListener('submit', generar);
    $('btnProductividadDescargar').addEventListener('click', descargar);
    document.querySelectorAll('[data-periodo-rapido]').forEach(function (boton) {
      boton.addEventListener('click', function () { fijarPeriodo(boton.dataset.periodoRapido); generar(); });
    });
    ['productividadDesde', 'productividadHasta'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        document.querySelectorAll('[data-periodo-rapido]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
      });
    });
    /* Contar, agrupar y filtrar responden al cambiar, sin pulsar «Generar». */
    $('productividadFecha').addEventListener('change', function () { pintarCriterio(); generar(); });
    ['productividadAgrupar', 'productividadEbs', 'productividadComuna', 'productividadPersona'].forEach(function (id) {
      $(id).addEventListener('change', function () { generar(); });
    });
  });

  /* El personal asistencial: «Mi productividad» o «Mi EBS», sin agrupar ni
     filtrar por persona. */
  function prepararVistaPropia() {
    $('productividadSub').textContent = 'Lo que usted y su EBS han caracterizado en un período: fichas, viviendas, hogares, familias y personas, por comuna, territorio, barrio o fecha.';
    const porPersona = $('productividadAgrupar').querySelector('option[value="persona"]');
    if (porPersona) porPersona.remove();
    const campoPersona = $('productividadPersona').closest('.field');
    if (campoPersona) campoPersona.hidden = true;
    const grupo = $('productividadAmbito');
    grupo.hidden = false;
    grupo.querySelectorAll('[data-ambito]').forEach(function (boton) {
      boton.addEventListener('click', function () {
        ambito = boton.dataset.ambito;
        grupo.querySelectorAll('[data-ambito]').forEach(function (b) {
          b.setAttribute('aria-pressed', b === boton ? 'true' : 'false');
        });
        generar();
      });
    });
  }

  window.PRODUCTIVIDAD = { abrir: abrirVista, crearCombo: crearCombo };
})();
