/*
 * calendar.js — Generación de enlace de Google Calendar y de archivo .ics
 * ------------------------------------------------------------------
 * Recibe eventos con fechas "wall clock" de Panamá (Date construido con
 * Date.UTC, leído con getUTC*) y produce:
 *   - URL render (action=TEMPLATE) pre-llenada para Google Calendar.
 *   - Texto .ics válido (RFC 5545) como fallback offline para iOS.
 *
 * Las fechas con hora se exportan en UTC con sufijo Z (inequívoco). Como
 * Panamá es UTC-5 fijo, instante_real = wall + 5h.
 *
 * UMD: window.NotaCalCal ó module.exports
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.NotaCalCal = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PANAMA_OFFSET_MS = 5 * 3600 * 1000;
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // wall (UTC-based) → instante real UTC
  function toRealUTC(wall) {
    return new Date(wall.getTime() + PANAMA_OFFSET_MS);
  }
  // Date UTC → "YYYYMMDDTHHMMSSZ"
  function fmtUTC(d) {
    return d.getUTCFullYear() + pad2(d.getUTCMonth() + 1) + pad2(d.getUTCDate()) +
      'T' + pad2(d.getUTCHours()) + pad2(d.getUTCMinutes()) + pad2(d.getUTCSeconds()) + 'Z';
  }
  // wall → "YYYYMMDD" (fecha de pared, para todo el día)
  function fmtDateOnly(wall) {
    return wall.getUTCFullYear() + pad2(wall.getUTCMonth() + 1) + pad2(wall.getUTCDate());
  }
  function addUTCDays(d, n) {
    var x = new Date(d.getTime());
    x.setUTCDate(x.getUTCDate() + n);
    return x;
  }

  // ----- Cadena de fechas para el parámetro "dates" de Google -----------------
  function googleDates(ev) {
    if (ev.allDay) {
      var start = fmtDateOnly(ev.inicio);
      // Google usa fin EXCLUSIVO en todo-el-día → +1 día.
      var endWall = addUTCDays(ev.inicio, 1);
      return start + '/' + fmtDateOnly(endWall);
    }
    var s = fmtUTC(toRealUTC(ev.inicio));
    var e = fmtUTC(toRealUTC(ev.fin));
    return s + '/' + e;
  }

  // ----- URL render de Google Calendar ---------------------------------------
  function googleUrl(ev) {
    var p = new URLSearchParams();
    p.set('action', 'TEMPLATE');
    p.set('text', ev.titulo || 'Evento');
    p.set('dates', googleDates(ev));
    var details = ev.notas || '';
    if (details) p.set('details', details);
    if (ev.ubicacion) p.set('location', ev.ubicacion);
    if (ev.rrule) p.set('recur', 'RRULE:' + ev.rrule);
    // ctz ayuda a Google a mostrar en la zona correcta (las horas ya van en Z).
    p.set('ctz', 'America/Panama');
    return 'https://calendar.google.com/calendar/render?' + p.toString();
  }

  // ----- Generación de .ics ---------------------------------------------------
  function escapeICS(str) {
    return String(str)
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');
  }
  // Plegado de líneas a 75 octetos (RFC 5545). Aproximación por caracteres.
  function foldLine(line) {
    if (line.length <= 75) return line;
    var out = line.slice(0, 75);
    var rest = line.slice(75);
    while (rest.length > 74) {
      out += '\r\n ' + rest.slice(0, 74);
      rest = rest.slice(74);
    }
    out += '\r\n ' + rest;
    return out;
  }

  function uid() {
    var rnd = Math.random().toString(36).slice(2, 10);
    var t = (typeof Date.now === 'function') ? Date.now() : 0;
    return t + '-' + rnd + '@notacal';
  }

  // Devuelve el texto .ics de uno o varios eventos.
  function icsForEvents(eventos) {
    var now = new Date();
    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//NotaCal//ES//',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH'
    ];
    eventos.forEach(function (ev) {
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + uid());
      lines.push('DTSTAMP:' + fmtUTC(now));
      if (ev.allDay) {
        lines.push('DTSTART;VALUE=DATE:' + fmtDateOnly(ev.inicio));
        lines.push('DTEND;VALUE=DATE:' + fmtDateOnly(addUTCDays(ev.inicio, 1)));
      } else {
        lines.push('DTSTART:' + fmtUTC(toRealUTC(ev.inicio)));
        lines.push('DTEND:' + fmtUTC(toRealUTC(ev.fin)));
      }
      lines.push(foldLine('SUMMARY:' + escapeICS(ev.titulo || 'Evento')));
      if (ev.notas) lines.push(foldLine('DESCRIPTION:' + escapeICS(ev.notas)));
      if (ev.ubicacion) lines.push(foldLine('LOCATION:' + escapeICS(ev.ubicacion)));
      if (ev.rrule) lines.push('RRULE:' + ev.rrule);
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  function icsForEvent(ev) { return icsForEvents([ev]); }

  return {
    googleUrl: googleUrl,
    googleDates: googleDates,
    icsForEvent: icsForEvent,
    icsForEvents: icsForEvents,
    _util: { fmtUTC: fmtUTC, fmtDateOnly: fmtDateOnly, toRealUTC: toRealUTC }
  };
});
