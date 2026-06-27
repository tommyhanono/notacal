/*
 * app.js — Lógica de interfaz de NotaCal
 * ------------------------------------------------------------------
 * - Navegación entre vistas (Capturar / Recientes / Ajustes).
 * - Procesa el texto con el parser local (núcleo, sin setup).
 * - Renderiza tarjetas de preview 100% editables.
 * - Genera enlace de Google Calendar y .ics en vivo según se edita.
 * - Historial local, ajustes (tema + IA opcional), atajo ?t=…
 * - Registra el service worker para apertura instantánea offline.
 */
(function () {
  'use strict';

  var Parser = window.NotaCalParser;
  var Cal = window.NotaCalCal;
  var Store = window.NotaCalStore;
  var AI = window.NotaCalAI;
  var U = Parser.util;

  // ---------- Utilidades DOM ----------
  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $all(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  // Date wall (UTC-based) → "YYYY-MM-DD" para <input type=date>
  function dateInputVal(wall) {
    return wall.getUTCFullYear() + '-' + pad2(wall.getUTCMonth() + 1) + '-' + pad2(wall.getUTCDate());
  }
  // Date wall → "HH:MM" para <input type=time>
  function timeInputVal(wall) {
    return pad2(wall.getUTCHours()) + ':' + pad2(wall.getUTCMinutes());
  }
  // "YYYY-MM-DD" + "HH:MM" → Date wall
  function wallFromInputs(fecha, hora) {
    var d = (fecha || '').split('-');
    var t = (hora || '00:00').split(':');
    return U.makeWall(
      parseInt(d[0], 10), parseInt(d[1], 10) - 1, parseInt(d[2], 10),
      parseInt(t[0], 10) || 0, parseInt(t[1], 10) || 0
    );
  }

  var DIAS_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var MESES_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  function fechaLegible(wall, allDay) {
    var s = DIAS_ES[wall.getUTCDay()] + ' ' + wall.getUTCDate() + ' ' + MESES_ES[wall.getUTCMonth()] +
      ' ' + wall.getUTCFullYear();
    if (!allDay) s += ', ' + timeInputVal(wall);
    return s;
  }

  // ---------- Navegación ----------
  function mostrarVista(nombre) {
    $all('.view').forEach(function (v) {
      var on = v.id === 'view-' + nombre;
      v.classList.toggle('is-active', on);
      v.hidden = !on;
    });
    $all('.tab').forEach(function (t) {
      var on = t.getAttribute('data-view') === nombre;
      t.classList.toggle('is-active', on);
      if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
    if (nombre === 'recientes') renderRecientes();
  }

  // ---------- Estado ----------
  function setEstado(msg, tipo) {
    var el = $('#estado');
    el.textContent = msg || '';
    el.className = 'estado' + (tipo ? ' is-' + tipo : '');
  }

  // ---------- Construcción de evento desde una tarjeta ----------
  function leerEventoDeTarjeta(card) {
    var allDay = $('.f-allday', card).checked;
    var inicio = wallFromInputs($('.f-fecha', card).value, allDay ? '00:00' : $('.f-hora-ini', card).value);
    var fin;
    if (allDay) {
      fin = inicio;
    } else {
      var fFin = $('.f-fecha-fin', card).value || $('.f-fecha', card).value;
      fin = wallFromInputs(fFin, $('.f-hora-fin', card).value || $('.f-hora-ini', card).value);
      if (fin.getTime() <= inicio.getTime()) fin = new Date(inicio.getTime() + 3600000);
    }
    return {
      titulo: $('.f-titulo', card).value.trim() || 'Evento',
      inicio: inicio,
      fin: fin,
      allDay: allDay,
      ubicacion: $('.f-ubic', card).value.trim(),
      notas: $('.f-notas', card).value,
      rrule: $('.f-repeticion', card).value || null
    };
  }

  // Actualiza el href de Google y el estado visual al editar.
  function refrescarSalida(card) {
    var ev = leerEventoDeTarjeta(card);
    card._ev = ev;
    var a = $('.btn-google', card);
    a.href = Cal.googleUrl(ev);

    // Aviso de fecha en el pasado.
    var warn = $('.badge-warn', card);
    var enPasado = U.realInstantMs(ev.inicio) < Date.now();
    if (enPasado) {
      warn.hidden = false;
      warn.textContent = '⚠️ Fecha en el pasado';
    } else {
      warn.hidden = true;
    }
  }

  // ---------- Render de una tarjeta de evento ----------
  function renderTarjeta(ev) {
    var tpl = $('#tpl-evento');
    var card = tpl.content.firstElementChild.cloneNode(true);

    $('.f-titulo', card).value = ev.titulo || '';
    $('.f-allday', card).checked = !!ev.allDay;
    $('.f-fecha', card).value = dateInputVal(ev.inicio);
    $('.f-hora-ini', card).value = timeInputVal(ev.inicio);
    $('.f-fecha-fin', card).value = dateInputVal(ev.fin || ev.inicio);
    $('.f-hora-fin', card).value = timeInputVal(ev.fin || ev.inicio);
    $('.f-ubic', card).value = ev.ubicacion || '';
    $('.f-notas', card).value = ev.notas || '';
    $('.f-repeticion', card).value = ev.rrule || '';

    // Badge según parsing.
    var ok = $('.badge-ok', card);
    if (ev.parsedOk === false) {
      ok.textContent = '✏️ Revisa los datos';
      ok.classList.remove('badge-ok');
      ok.classList.add('badge-warn');
    }

    function aplicarAllDay() {
      card.classList.toggle('is-allday', $('.f-allday', card).checked);
      refrescarSalida(card);
    }
    aplicarAllDay();

    // Eventos en vivo: cualquier edición recalcula la salida.
    $all('input, textarea, select', card).forEach(function (el) {
      el.addEventListener('input', function () { refrescarSalida(card); });
      el.addEventListener('change', function () { refrescarSalida(card); });
    });
    $('.f-allday', card).addEventListener('change', aplicarAllDay);

    // Botón Google → al usarlo, guarda en historial.
    $('.btn-google', card).addEventListener('click', function () {
      marcarAgendado(card._ev);
    });

    // Botón .ics → descarga archivo.
    $('.btn-ics', card).addEventListener('click', function () {
      var ev2 = card._ev;
      descargarICS(ev2);
      marcarAgendado(ev2);
    });

    refrescarSalida(card);
    return card;
  }

  // ---------- Descarga de .ics ----------
  function descargarICS(ev) {
    try {
      var ics = Cal.icsForEvent(ev);
      var blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      var nombre = (ev.titulo || 'evento').replace(/[^\w\sñáéíóú-]/gi, '').replace(/\s+/g, '_').slice(0, 40) || 'evento';
      a.href = url; a.download = 'notacal-' + nombre + '.ics';
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
    } catch (e) {
      setEstado('No se pudo generar el .ics: ' + e.message, 'error');
    }
  }

  // ---------- Guardar en historial + ofrecer "Agendar otro" ----------
  function marcarAgendado(ev) {
    try {
      Store.agregarHistorial({
        texto: ev.notas || ev.titulo,
        titulo: ev.titulo,
        iso: U.toISO(ev.inicio),
        allDay: !!ev.allDay
      });
    } catch (e) {}
    setEstado('Guardado en Recientes ✓', 'ok');
    mostrarBotonOtro();
  }

  function mostrarBotonOtro() {
    if ($('#btn-otro')) return;
    var btn = document.createElement('button');
    btn.id = 'btn-otro';
    btn.className = 'btn btn-ghost';
    btn.style.marginTop = '16px';
    btn.textContent = '➕ Agendar otro';
    btn.addEventListener('click', limpiarTodo);
    $('#resultados').appendChild(btn);
  }

  // ---------- Procesar ----------
  function procesar() {
    var texto = $('#entrada').value;
    if (!texto || !texto.trim()) {
      setEstado('Escribe o dicta algo primero.', 'error');
      $('#entrada').focus();
      return;
    }
    setEstado('Procesando…', 'loading');
    $('#resultados').innerHTML = '';

    var eventos;
    try {
      eventos = Parser.parse(texto, new Date());
    } catch (e) {
      setEstado('Error al procesar: ' + e.message, 'error');
      return;
    }
    if (!eventos.length) {
      setEstado('No encontré nada para agendar.', 'error');
      return;
    }

    var frag = document.createDocumentFragment();
    var cards = [];
    eventos.forEach(function (ev) {
      var card = renderTarjeta(ev);
      cards.push(card);
      frag.appendChild(card);
    });
    $('#resultados').appendChild(frag);

    var hayPasado = eventos.some(function (e) { return e.enPasado; });
    var n = eventos.length;
    if (n > 1) setEstado('Detecté ' + n + ' eventos. Revisa cada uno y agrégalos.', 'ok');
    else if (hayPasado) setEstado('Listo. Ojo: la fecha parece estar en el pasado.', 'loading');
    else setEstado('Listo. Revisa y agrega a tu calendario.', 'ok');

    // Upgrade opcional de IA (solo si hay endpoint y es un único evento).
    var cfg = Store.leerConfig();
    if (cfg.endpoint && eventos.length === 1) {
      mejorarConIA(texto, cfg, cards[0]);
    }
  }

  function mejorarConIA(texto, cfg, card) {
    var prev = $('#estado').textContent;
    setEstado('Mejorando con IA…', 'loading');
    AI.mejorar(texto, cfg).then(function (res) {
      if (!res) { setEstado(prev, 'ok'); return; }
      if (res.titulo) $('.f-titulo', card).value = res.titulo;
      var bullets = AI.bulletsAtexto(res.bullets);
      if (bullets) $('.f-notas', card).value = bullets;
      refrescarSalida(card);
      setEstado('Mejorado con IA ✓ — revisa el título y las notas.', 'ok');
    });
  }

  function limpiarTodo() {
    $('#entrada').value = '';
    $('#resultados').innerHTML = '';
    setEstado('', '');
    $('#entrada').focus();
  }

  // ---------- Recientes ----------
  function renderRecientes() {
    var cont = $('#lista-recientes');
    cont.innerHTML = '';
    var hist = Store.leerHistorial();
    if (!hist.length) {
      cont.innerHTML = '<p class="vacio">Aún no hay capturas. Agenda algo desde «Capturar».</p>';
      return;
    }
    hist.forEach(function (item) {
      var b = document.createElement('button');
      b.className = 'reciente';
      var t = document.createElement('span'); t.className = 'r-titulo'; t.textContent = item.titulo || item.texto || 'Evento';
      var m = document.createElement('span'); m.className = 'r-meta';
      var fecha = '';
      try { fecha = fechaLegible(wallDesdeISO(item.iso), item.allDay); } catch (e) {}
      m.textContent = fecha || item.iso || '';
      b.appendChild(t); b.appendChild(m);
      b.addEventListener('click', function () {
        mostrarVista('capturar');
        $('#entrada').value = item.texto || item.titulo || '';
        procesar();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      cont.appendChild(b);
    });
  }

  // ISO "….-05:00" → wall Date (UTC-based) leyendo los componentes locales.
  function wallDesdeISO(iso) {
    var m = /(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || '');
    if (!m) return U.panamaWallNow(new Date());
    return U.makeWall(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  }

  // ---------- Ajustes ----------
  function aplicarTema(tema) {
    if (tema && tema !== 'auto') document.documentElement.setAttribute('data-tema', tema);
    else document.documentElement.removeAttribute('data-tema');
  }

  function cargarAjustes() {
    var cfg = Store.leerConfig();
    $('#sel-tema').value = cfg.tema || 'auto';
    $('#cfg-endpoint').value = cfg.endpoint || '';
    $('#cfg-secret').value = cfg.secret || '';
    aplicarTema(cfg.tema);
  }

  function guardarAjustes() {
    var cfg = {
      tema: $('#sel-tema').value,
      endpoint: $('#cfg-endpoint').value.trim(),
      secret: $('#cfg-secret').value.trim()
    };
    Store.guardarConfig(cfg);
    aplicarTema(cfg.tema);
    setEstadoCfg('Guardado ✓', 'ok');
  }

  function setEstadoCfg(msg, tipo) {
    var el = $('#estado-cfg');
    el.textContent = msg || '';
    el.className = 'estado' + (tipo ? ' is-' + tipo : '');
  }

  function probarIA() {
    var cfg = {
      endpoint: $('#cfg-endpoint').value.trim(),
      secret: $('#cfg-secret').value.trim()
    };
    if (!cfg.endpoint) { setEstadoCfg('Pega primero un endpoint.', 'error'); return; }
    setEstadoCfg('Probando…', 'loading');
    AI.mejorar('reunión de prueba mañana a las 3pm para validar el endpoint', cfg).then(function (res) {
      if (res) setEstadoCfg('IA responde ✓ Título: "' + (res.titulo || '(sin título)') + '"', 'ok');
      else setEstadoCfg('No hubo respuesta válida. Revisa endpoint y secreto.', 'error');
    });
  }

  // ---------- Inicialización ----------
  function init() {
    // Versión.
    if ($('#ver')) $('#ver').textContent = 'v' + (Parser.version || '1.0.0');

    // Tabs.
    $all('.tab').forEach(function (t) {
      t.addEventListener('click', function () { mostrarVista(t.getAttribute('data-view')); });
    });

    // Capturar.
    $('#btn-procesar').addEventListener('click', procesar);
    $('#btn-limpiar').addEventListener('click', limpiarTodo);
    // Cmd/Ctrl+Enter para procesar rápido.
    $('#entrada').addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); procesar(); }
    });

    // Recientes.
    $('#btn-borrar-hist').addEventListener('click', function () {
      Store.borrarHistorial();
      renderRecientes();
    });

    // Ajustes.
    cargarAjustes();
    $('#btn-guardar-cfg').addEventListener('click', guardarAjustes);
    $('#btn-probar-ia').addEventListener('click', probarIA);
    $('#sel-tema').addEventListener('change', function () {
      aplicarTema($('#sel-tema').value);
    });

    // Atajo iOS: ?t=texto → autoprocesa.
    try {
      var params = new URLSearchParams(window.location.search);
      var t = params.get('t');
      if (t) {
        $('#entrada').value = t;
        mostrarVista('capturar');
        procesar();
      }
    } catch (e) {}

    // Service worker.
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
