/*
 * parser.js — Núcleo de NotaCal
 * ------------------------------------------------------------------
 * Parser de lenguaje natural en español (panameño) → evento(s) de calendario.
 *
 * Diseño:
 *   - Capa propia de heurísticas en español: es AUTOSUFICIENTE (no necesita
 *     chrono para funcionar; así los auto-tests corren en Node sin dependencias).
 *   - chrono-node (vendor/chrono.min.js) se usa como RED DE REFUERZO en el
 *     navegador: si nuestra capa no encuentra fecha/hora, intentamos con chrono.
 *   - Zona horaria FIJA America/Panama (UTC-5, sin horario de verano).
 *
 * Todas las fechas internas se manejan como "fecha de pared" (wall clock) de
 * Panamá usando un Date construido con Date.UTC(...). Es decir, leemos los
 * componentes con getUTC* y los interpretamos como hora local de Panamá. Esto
 * evita bugs si la máquina del usuario no está en zona horaria de Panamá.
 *
 * Exporta (UMD): window.NotaCalParser  ó  module.exports
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.NotaCalParser = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var TZ_OFFSET = '-05:00'; // Panamá: siempre UTC-5
  var PANAMA_OFFSET_MS = 5 * 3600 * 1000;

  // ----- Tablas de referencia -------------------------------------------------

  // Días de la semana (forma "folded": sin acentos, minúsculas) → índice JS (0=domingo)
  var DOW = {
    domingo: 0, lunes: 1, martes: 2, miercoles: 3,
    jueves: 4, viernes: 5, sabado: 6
  };
  // Índice JS → código BYDAY de iCal/RRULE
  var BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

  // Meses (folded) → índice 0-11
  var MESES = {
    enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5,
    julio: 6, agosto: 7, septiembre: 8, setiembre: 8, octubre: 9,
    noviembre: 10, diciembre: 11,
    ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5, jul: 6,
    ago: 7, sep: 8, set: 8, oct: 9, nov: 10, dic: 11
  };

  // Números escritos → valor
  var NUMS = {
    un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5,
    seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
    media: 0.5
  };

  // ----- Utilidades de texto --------------------------------------------------

  // "Folding": minúsculas + acentos a 1:1 (preserva longitud → los índices
  // coinciden con el texto original, clave para extraer el título recortando).
  function fold(str) {
    var out = '';
    for (var i = 0; i < str.length; i++) {
      var c = str[i].toLowerCase();
      switch (c) {
        case 'á': c = 'a'; break;
        case 'é': c = 'e'; break;
        case 'í': c = 'i'; break;
        case 'ó': c = 'o'; break;
        case 'ú': case 'ü': c = 'u'; break;
        case 'ñ': c = 'n'; break;
      }
      out += c;
    }
    return out;
  }

  // ----- Utilidades de fecha (wall clock de Panamá) ---------------------------

  // Componentes de "ahora" en hora de pared de Panamá, a partir de un Date real.
  function panamaWallNow(now) {
    var d = new Date(now.getTime() - PANAMA_OFFSET_MS);
    return new Date(Date.UTC(
      d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(),
      d.getUTCHours(), d.getUTCMinutes(), 0
    ));
  }

  function makeWall(y, mo, da, h, mi) {
    return new Date(Date.UTC(y, mo, da, h || 0, mi || 0, 0));
  }
  function addDays(wall, n) {
    var d = new Date(wall.getTime());
    d.setUTCDate(d.getUTCDate() + n);
    return d;
  }
  function addMonths(wall, n) {
    var d = new Date(wall.getTime());
    d.setUTCMonth(d.getUTCMonth() + n);
    return d;
  }
  function setTime(wall, h, mi) {
    return makeWall(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate(), h, mi);
  }
  // Instante real (epoch ms) de una hora de pared de Panamá.
  function realInstantMs(wall) {
    return wall.getTime() + PANAMA_OFFSET_MS;
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  // ISO con offset de Panamá, p.ej. 2026-06-27T15:00:00-05:00
  function toISO(wall) {
    return wall.getUTCFullYear() + '-' + pad2(wall.getUTCMonth() + 1) + '-' +
      pad2(wall.getUTCDate()) + 'T' + pad2(wall.getUTCHours()) + ':' +
      pad2(wall.getUTCMinutes()) + ':00' + TZ_OFFSET;
  }

  // ----- Conversión de horas (meridiano) -------------------------------------

  // Convierte (hora 1-23, pista) a hora 24h.
  // pista: 'am','pm','manana','madrugada','tarde','noche' o null (heurística).
  function mapHour(h, hint) {
    if (hint === 'am' || hint === 'manana' || hint === 'madrugada') {
      return h === 12 ? 0 : h;
    }
    if (hint === 'tarde') {
      return h < 12 ? h + 12 : h;
    }
    if (hint === 'noche') {
      if (h === 12) return 0;
      return h < 12 ? h + 12 : h;
    }
    if (hint === 'pm') {
      return h < 12 ? h + 12 : h;
    }
    // Sin pista: heurística panameña razonable.
    if (h === 0) return 0;
    if (h >= 13 && h <= 23) return h; // ya es formato 24h
    if (h === 12) return 12;          // mediodía
    if (h >= 1 && h <= 7) return h + 12; // 1-7 → tarde/noche
    return h;                          // 8-11 → mañana
  }

  function normMeridiem(raw) {
    if (!raw) return null;
    var r = raw.replace(/[.\s]/g, '');
    if (r === 'am') return 'am';
    if (r === 'pm') return 'pm';
    if (/manana/.test(raw)) return 'manana';
    if (/tarde/.test(raw)) return 'tarde';
    if (/noche/.test(raw)) return 'noche';
    if (/madrugada/.test(raw)) return 'madrugada';
    if (/mediodia/.test(raw)) return 'pm';
    return null;
  }

  // ----- Motor de "consumo" de texto -----------------------------------------
  // Marcamos rangos consumidos para que no se vuelvan a emparejar y para armar
  // el título con lo que sobra.
  function Engine(orig) {
    this.orig = orig;
    this.norm = fold(orig);
    this.consumed = new Array(orig.length);
  }
  // String de búsqueda: lo consumido se reemplaza por espacios.
  Engine.prototype.search = function () {
    var s = '';
    for (var i = 0; i < this.norm.length; i++) {
      s += this.consumed[i] ? ' ' : this.norm[i];
    }
    return s;
  };
  Engine.prototype.consume = function (start, len) {
    for (var i = start; i < start + len; i++) this.consumed[i] = true;
  };
  // Busca un regex sobre el texto no consumido; devuelve el match (con .index) o null.
  Engine.prototype.find = function (re) {
    return this.search().match(re);
  };
  // Título: lo que quedó sin consumir, limpio.
  Engine.prototype.leftover = function () {
    var s = '';
    for (var i = 0; i < this.orig.length; i++) {
      s += this.consumed[i] ? ' ' : this.orig[i];
    }
    return s;
  };

  // ----- Detección de recurrencia (RRULE) ------------------------------------

  function detectRecurrence(eng) {
    var s = eng.search();
    var m;

    // Diario
    m = s.match(/\b(todos los dias|cada dia|a diario|diariamente|diario)\b/);
    if (m) { eng.consume(m.index, m[0].length); return { rrule: 'FREQ=DAILY', dow: null }; }

    // Semanal por día(s): "todos los lunes", "cada martes", "los miercoles [y jueves]"
    m = s.match(/\b(?:todos los|cada|los)\s+(domingo|lunes|martes|miercoles|jueves|viernes|sabado)s?(?:\s+y\s+(domingo|lunes|martes|miercoles|jueves|viernes|sabado)s?)?/);
    if (m) {
      eng.consume(m.index, m[0].length);
      var dias = [BYDAY[DOW[m[1]]]];
      var firstDow = DOW[m[1]];
      if (m[2]) dias.push(BYDAY[DOW[m[2]]]);
      return { rrule: 'FREQ=WEEKLY;BYDAY=' + dias.join(','), dow: firstDow };
    }

    // Semanal genérico
    m = s.match(/\b(cada semana|todas las semanas|semanalmente|semanal)\b/);
    if (m) { eng.consume(m.index, m[0].length); return { rrule: 'FREQ=WEEKLY', dow: null }; }

    // Mensual
    m = s.match(/\b(cada mes|todos los meses|mensualmente|mensual)\b/);
    if (m) { eng.consume(m.index, m[0].length); return { rrule: 'FREQ=MONTHLY', dow: null }; }

    // Anual
    m = s.match(/\b(cada ano|todos los anos|anualmente|anual)\b/);
    if (m) { eng.consume(m.index, m[0].length); return { rrule: 'FREQ=YEARLY', dow: null }; }

    return { rrule: null, dow: null };
  }

  // ----- Detección de hora ----------------------------------------------------
  // Devuelve { sh, sm, eh, em (opc), index, len } o null.
  function detectTime(eng) {
    var s = eng.search();
    var m;

    // mediodía / medianoche
    m = s.match(/\b(medio\s?dia|media\s?noche)\b/);
    if (m) {
      eng.consume(m.index, m[0].length);
      var noon = /medio/.test(m[1]);
      return { sh: noon ? 12 : 0, sm: 0 };
    }

    // Rango "de X[:MM] a Y[:MM] [meridiano]"
    m = s.match(/\bde\s+(?:las?\s+)?(\d{1,2})(?::(\d{2}))?\s+(?:a|hasta)\s+(?:las?\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?|de\s+la\s+manana|de\s+la\s+tarde|de\s+la\s+noche)?\b/);
    if (m) {
      eng.consume(m.index, m[0].length);
      var hint = normMeridiem(m[5]);
      var sRaw = parseInt(m[1], 10), eRaw = parseInt(m[3], 10);
      var sh = mapHour(sRaw, hint);
      var eh;
      if (hint) {
        eh = mapHour(eRaw, hint);
      } else {
        // Sin meridiano: si el inicio quedó en pm y el fin es < 12, asúmelo pm también.
        eh = (sh >= 12 && eRaw < 12) ? eRaw + 12 : mapHour(eRaw, null);
        if (eh <= sh) eh = (eRaw < 12 ? eRaw + 12 : eRaw);
      }
      return {
        sh: sh, sm: m[2] ? parseInt(m[2], 10) : 0,
        eh: eh, em: m[4] ? parseInt(m[4], 10) : 0
      };
    }

    // "X[:MM] am/pm"
    m = s.match(/\b(?:a\s+las?\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)\b/);
    if (m) {
      eng.consume(m.index, m[0].length);
      return { sh: mapHour(parseInt(m[1], 10), normMeridiem(m[3])), sm: m[2] ? parseInt(m[2], 10) : 0 };
    }

    // "X[:MM] de la manana/tarde/noche/madrugada"
    m = s.match(/\b(?:a\s+las?\s+)?(\d{1,2})(?::(\d{2}))?\s+(?:de\s+la|por\s+la|en\s+la)\s+(manana|tarde|noche|madrugada)\b/);
    if (m) {
      eng.consume(m.index, m[0].length);
      return { sh: mapHour(parseInt(m[1], 10), m[3]), sm: m[2] ? parseInt(m[2], 10) : 0 };
    }

    // "a la(s) X[:MM] [y media|y cuarto] [horas]"
    m = s.match(/\ba\s+las?\s+(\d{1,2})(?::(\d{2}))?(?:\s+y\s+(media|cuarto))?(?:\s*(?:horas?|hrs?|h))?\b/);
    if (m) {
      eng.consume(m.index, m[0].length);
      var min = m[2] ? parseInt(m[2], 10) : 0;
      if (m[3] === 'media') min = 30;
      if (m[3] === 'cuarto') min = 15;
      return { sh: mapHour(parseInt(m[1], 10), null), sm: min };
    }

    // "a la una"
    m = s.match(/\ba\s+la\s+una\b/);
    if (m) { eng.consume(m.index, m[0].length); return { sh: 13, sm: 0 }; }

    // 24h suelto "HH:MM"
    m = s.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (m) {
      eng.consume(m.index, m[0].length);
      var hh = parseInt(m[1], 10);
      return { sh: hh, sm: parseInt(m[2], 10) };
    }

    return null;
  }

  // ----- Detección de duración relativa "en N ..." ---------------------------
  function detectDuration(eng) {
    var s = eng.search();
    var m = s.match(/\ben\s+(\d+|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|media)\s+(horas?|minutos?|mins?|dias?|semanas?|meses|mes)\b/);
    if (!m) return null;
    eng.consume(m.index, m[0].length);
    var n = /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : NUMS[m[1]];
    var unit = m[2];
    var kind;
    if (/^h/.test(unit)) kind = 'hour';
    else if (/^min/.test(unit) || /^minuto/.test(unit)) kind = 'min';
    else if (/^dia/.test(unit)) kind = 'day';
    else if (/^semana/.test(unit)) kind = 'week';
    else kind = 'month';
    return { n: n, kind: kind };
  }

  // ----- Detección de fecha ---------------------------------------------------
  // Devuelve { wall (Date base sin hora), hadDate } o null si no hay fecha.
  function detectDate(eng, wallNow) {
    var s = eng.search();
    var m;

    // pasado mañana
    m = s.match(/\bpasado\s+manana\b/);
    if (m) { eng.consume(m.index, m[0].length); return addDays(wallNow, 2); }

    // anteayer / antier
    m = s.match(/\b(anteayer|antier)\b/);
    if (m) { eng.consume(m.index, m[0].length); return addDays(wallNow, -2); }

    // ayer
    m = s.match(/\bayer\b/);
    if (m) { eng.consume(m.index, m[0].length); return addDays(wallNow, -1); }

    // hoy / esta noche / hoy en la noche
    m = s.match(/\bhoy\b/);
    if (m) { eng.consume(m.index, m[0].length); return wallNow; }
    m = s.match(/\besta\s+(manana|tarde|noche|madrugada)\b/);
    if (m) { eng.consume(m.index, m[0].length); return wallNow; }

    // mañana (como día) — el "de la mañana" ya fue consumido por detectTime
    m = s.match(/\bmanana\b/);
    if (m) { eng.consume(m.index, m[0].length); return addDays(wallNow, 1); }

    // Fecha ISO "YYYY-MM-DD"
    m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    if (m) {
      eng.consume(m.index, m[0].length);
      return makeWall(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), 0, 0);
    }

    // "D de <mes> [de YYYY]"
    m = s.match(/\b(?:el\s+)?(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)(?:\s+(?:de\s+|del\s+)?(\d{4}))?\b/);
    if (m) {
      eng.consume(m.index, m[0].length);
      var dd = parseInt(m[1], 10), mo = MESES[m[2]];
      var yy = m[3] ? parseInt(m[3], 10) : wallNow.getUTCFullYear();
      var w = makeWall(yy, mo, dd, 0, 0);
      // Sin año explícito y ya pasó → el próximo año.
      if (!m[3] && w.getTime() < makeWall(wallNow.getUTCFullYear(), wallNow.getUTCMonth(), wallNow.getUTCDate(), 0, 0).getTime()) {
        w = makeWall(yy + 1, mo, dd, 0, 0);
      }
      return w;
    }

    // Numérico latino "D/M[/YYYY]" o "D-M[-YYYY]"
    m = s.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
    if (m) {
      eng.consume(m.index, m[0].length);
      var d2 = parseInt(m[1], 10), mo2 = parseInt(m[2], 10) - 1;
      var y2 = m[3] ? parseInt(m[3], 10) : wallNow.getUTCFullYear();
      if (y2 < 100) y2 += 2000;
      var w2 = makeWall(y2, mo2, d2, 0, 0);
      if (!m[3] && w2.getTime() < makeWall(wallNow.getUTCFullYear(), wallNow.getUTCMonth(), wallNow.getUTCDate(), 0, 0).getTime()) {
        w2 = makeWall(y2 + 1, mo2, d2, 0, 0);
      }
      return w2;
    }

    // Día de la semana: [este|el|próximo|que viene] <wd>
    m = s.match(/\b(este|el|los|la|proximo|proxima)?\s*(domingo|lunes|martes|miercoles|jueves|viernes|sabado)\b(\s+que\s+viene|\s+proximo)?/);
    if (m) {
      eng.consume(m.index, m[0].length);
      var target = DOW[m[2]];
      var quals = ((m[1] || '') + ' ' + (m[3] || '')).trim();
      var esEste = /\beste\b/.test(quals);
      var esProx = /proximo|que viene/.test(quals);
      var base = (target - wallNow.getUTCDay() + 7) % 7;
      var ahead;
      if (esEste) {
        ahead = base; // "este lunes" → puede ser hoy
      } else if (esProx) {
        ahead = base === 0 ? 7 : base + 7; // "próximo": la semana siguiente
      } else {
        ahead = base === 0 ? 7 : base; // "el lunes" → el próximo (no hoy)
      }
      return addDays(wallNow, ahead);
    }

    // "el día N" / "el N" (de este mes; si pasó → próximo mes)
    m = s.match(/\bel\s+(?:dia\s+)?(\d{1,2})\b/);
    if (m) {
      eng.consume(m.index, m[0].length);
      var dn = parseInt(m[1], 10);
      var w3 = makeWall(wallNow.getUTCFullYear(), wallNow.getUTCMonth(), dn, 0, 0);
      if (w3.getTime() < makeWall(wallNow.getUTCFullYear(), wallNow.getUTCMonth(), wallNow.getUTCDate(), 0, 0).getTime()) {
        w3 = addMonths(w3, 1);
      }
      return w3;
    }

    return null;
  }

  // ----- Detección de ubicación ("en ...") -----------------------------------
  // Conservador: lo temporal ("en 2 horas", "en la mañana") ya fue consumido.
  function detectLocation(eng) {
    var s = eng.search();
    // "en [el/la/los/las] <lugar>" hasta una coma, conector o fin.
    var re = /\ben\s+((?:el|la|los|las)\s+)?([a-z0-9][a-z0-9\sñáéíóúü.#'-]*?)(?=\s+(?:el|los|la|las|este|cada|todos|manana|hoy|a\s+las|de\s+la|por\s+la)\b|[,;]|$)/;
    var m = s.match(re);
    if (!m) return null;
    // Evita falsos positivos temporales remanentes.
    var cand = (m[1] || '') + m[2];
    if (/^\s*(\d+\s+)?(hora|minuto|dia|semana|mes|punto|la\s+manana|la\s+tarde|la\s+noche)/.test(cand)) return null;
    var start = m.index + m[0].indexOf(m[1] || m[2]);
    // Tomamos el texto original (con mayúsculas/acentos) en ese rango.
    var rawLoc = eng.orig.substr(start, m[0].length - (m[0].length - ((m[1] || '') + m[2]).length)).trim();
    if (!rawLoc) return null;
    eng.consume(start, ((m[1] || '') + m[2]).length);
    return rawLoc.replace(/\s+/g, ' ').trim();
  }

  // ----- Limpieza de título ---------------------------------------------------
  function cleanTitle(raw) {
    var t = raw.replace(/\s+/g, ' ').trim();
    // Quita signos sueltos y conectores colgantes al inicio/fin.
    t = t.replace(/^[\s,;:.\-]+|[\s,;:.\-]+$/g, '');
    var fillers = ['a', 'al', 'de', 'del', 'el', 'la', 'los', 'las', 'y', 'e', 'o', 'en', 'para', 'con', 'que', 'las', 'los'];
    var changed = true;
    while (changed) {
      changed = false;
      var words = t.split(' ');
      if (words.length && fillers.indexOf(fold(words[0])) !== -1) { words.shift(); changed = true; }
      if (words.length && fillers.indexOf(fold(words[words.length - 1])) !== -1) { words.pop(); changed = true; }
      t = words.join(' ');
    }
    t = t.replace(/^[\s,;:.\-]+|[\s,;:.\-]+$/g, '').trim();
    if (!t) return 'Evento';
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  // ----- ¿El segmento tiene pista de fecha/hora? (para multi-evento) ----------
  function hasDateCue(norm) {
    return /\b(hoy|manana|ayer|anteayer|antier|domingo|lunes|martes|miercoles|jueves|viernes|sabado|mediodia|medianoche|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b/.test(norm)
      || /\b\d{1,2}\s*(am|pm|:\d{2})/.test(norm)
      || /\bde\s+la\s+(manana|tarde|noche|madrugada)\b/.test(norm)
      || /\ba\s+las?\s+\d/.test(norm)
      || /\ben\s+(\d+|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|media)\s+(hora|minuto|min|dia|semana|mes)/.test(norm)
      || /\b\d{1,2}[\/\-]\d{1,2}/.test(norm)
      || /\b\d{4}-\d{2}-\d{2}\b/.test(norm)
      || /\b(todos los|cada|los)\s+(dia|lunes|martes|miercoles|jueves|viernes|sabado|domingo|semana|mes)/.test(norm);
  }

  // ----- Parse de un solo segmento → evento ----------------------------------
  function parseSegment(text, nowReal) {
    var wallNow = panamaWallNow(nowReal);
    var eng = new Engine(text.trim());

    var rec = detectRecurrence(eng);
    var time = detectTime(eng);
    var dur = detectDuration(eng);
    var dateBase = detectDate(eng, wallNow);

    var advertencias = [];
    var allDay = false;
    var start, end;
    var hadDate = !!dateBase || !!dur;

    // ---- Resolver fecha/hora ----
    if (dur && (dur.kind === 'hour' || dur.kind === 'min')) {
      // "en 2 horas" / "en 30 minutos": instante completo relativo a ahora.
      var ms = dur.kind === 'hour' ? dur.n * 3600000 : dur.n * 60000;
      start = new Date(wallNow.getTime() + ms);
      end = new Date(start.getTime() + 3600000);
    } else {
      var base;
      if (dur && dur.kind === 'day') base = addDays(wallNow, dur.n);
      else if (dur && dur.kind === 'week') base = addDays(wallNow, dur.n * 7);
      else if (dur && dur.kind === 'month') base = addMonths(wallNow, dur.n);
      else if (dateBase) base = dateBase;
      else if (rec.dow !== null && rec.dow !== undefined) {
        // Recurrencia semanal sin fecha → próxima ocurrencia de ese día.
        var ahead = (rec.dow - wallNow.getUTCDay() + 7) % 7;
        base = addDays(wallNow, ahead);
      } else if (time) {
        base = wallNow; // hora sin día → hoy
      } else {
        base = wallNow; // ni fecha ni hora
      }

      if (time) {
        start = setTime(base, time.sh, time.sm);
        if (time.eh !== undefined) {
          end = setTime(base, time.eh, time.em);
          if (end.getTime() <= start.getTime()) end = new Date(start.getTime() + 3600000);
        } else {
          end = new Date(start.getTime() + 3600000);
        }
        // Solo hora (sin día explícito) y ya pasó → mañana (salvo recurrente).
        if (!dateBase && !dur && !rec.rrule && realInstantMs(start) <= nowReal.getTime()) {
          start = addDays(start, 1);
          end = addDays(end, 1);
        }
      } else {
        // Sin hora.
        if (dateBase || dur || rec.rrule) {
          // Hay día (o recurrencia): evento de todo el día.
          allDay = true;
          start = setTime(base, 0, 0);
          end = start;
        } else {
          // Ni fecha ni hora: no se pudo parsear nada temporal.
          allDay = true;
          start = setTime(base, 0, 0);
          end = start;
        }
      }
    }

    var parsedOk = !!(dateBase || dur || time || rec.rrule);

    var ubicacion = detectLocation(eng) || '';
    var titulo = cleanTitle(eng.leftover());
    if (!parsedOk && (titulo === 'Evento' || !titulo)) {
      // Nada parseable: vuelca el texto crudo como título para corregir a mano.
      titulo = text.trim().replace(/\s+/g, ' ').slice(0, 120) || 'Evento';
    }

    var enPasado = realInstantMs(start) < nowReal.getTime();
    if (enPasado) advertencias.push('La fecha/hora parece estar en el pasado.');
    if (!parsedOk) advertencias.push('No se reconoció fecha ni hora; revisa y completa los campos.');

    return {
      titulo: titulo,
      inicio: start,           // Date wall-clock (UTC-based)
      fin: end,                // Date wall-clock
      allDay: allDay,
      ubicacion: ubicacion,
      notas: text.trim(),      // texto original = red de seguridad
      rrule: rec.rrule,        // p.ej. "FREQ=WEEKLY;BYDAY=MO" o null
      isoInicio: toISO(start),
      isoFin: toISO(end),
      textoOriginal: text.trim(),
      parsedOk: parsedOk,
      enPasado: enPasado,
      advertencias: advertencias
    };
  }

  // ----- Separación multi-evento ---------------------------------------------
  function splitSegments(text) {
    // Cortes por: " y ", ";", saltos de línea, "además", "también", "luego".
    var foldedFull = fold(text);
    // Partimos manteniendo índices: usamos un regex sobre el texto foldeado y
    // cortamos el original en las mismas posiciones.
    var parts = [];
    var re = /\s+y\s+|\s*;\s*|\s*\n+\s*|\s+ademas\s+|\s+tambien\s+|\s+luego\s+/g;
    var last = 0, m;
    while ((m = re.exec(foldedFull)) !== null) {
      parts.push(text.slice(last, m.index));
      last = m.index + m[0].length;
    }
    parts.push(text.slice(last));
    parts = parts.map(function (p) { return p.trim(); }).filter(function (p) { return p.length; });

    // Multi-evento solo si 2+ partes tienen pista temporal.
    var conPista = parts.filter(function (p) { return hasDateCue(fold(p)); });
    if (parts.length >= 2 && conPista.length >= 2) {
      return parts;
    }
    return [text.trim()];
  }

  // ----- API pública ----------------------------------------------------------

  // Intenta reforzar con chrono (solo en navegador) si la capa propia falló.
  function tryChrono(text, nowReal, evento) {
    if (typeof window === 'undefined' || !window.chrono || !window.chrono.es) return evento;
    if (evento.parsedOk) return evento;
    try {
      var results = window.chrono.es.parse(text, nowReal, { forwardDate: true });
      if (!results || !results.length) return evento;
      var r = results[0];
      var startReal = r.start.date();
      // Pasamos del instante real al wall-clock de Panamá.
      var wall = panamaWallNow(startReal);
      var hasTime = r.start.isCertain('hour');
      var start, end, allDay;
      if (hasTime) {
        start = wall; end = new Date(wall.getTime() + 3600000); allDay = false;
        if (r.end) {
          var we = panamaWallNow(r.end.date());
          if (we.getTime() > start.getTime()) end = we;
        }
      } else {
        start = setTime(wall, 0, 0); end = start; allDay = true;
      }
      evento.inicio = start;
      evento.fin = end;
      evento.allDay = allDay;
      evento.isoInicio = toISO(start);
      evento.isoFin = toISO(end);
      evento.parsedOk = true;
      evento.enPasado = realInstantMs(start) < nowReal.getTime();
      evento.advertencias = evento.enPasado ? ['La fecha/hora parece estar en el pasado.'] : [];
      return evento;
    } catch (e) {
      return evento;
    }
  }

  // parse(texto, [nowReal]) → array de eventos.
  function parse(text, nowReal) {
    if (!text || !text.trim()) return [];
    nowReal = nowReal || new Date();
    var segmentos = splitSegments(text);
    var eventos = segmentos.map(function (seg) {
      var ev = parseSegment(seg, nowReal);
      ev = tryChrono(seg, nowReal, ev);
      return ev;
    });
    return eventos;
  }

  return {
    version: VERSION,
    parse: parse,
    parseSegment: parseSegment,
    splitSegments: splitSegments,
    // utilidades expuestas para la UI y los tests
    util: {
      fold: fold,
      toISO: toISO,
      panamaWallNow: panamaWallNow,
      makeWall: makeWall,
      setTime: setTime,
      addDays: addDays,
      realInstantMs: realInstantMs,
      pad2: pad2,
      TZ_OFFSET: TZ_OFFSET,
      BYDAY: BYDAY,
      DOW: DOW
    }
  };
});
