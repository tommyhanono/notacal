/*
 * test.js — Auto-tests del parser de NotaCal
 * ------------------------------------------------------------------
 * Corre ~24 frases en español (relativas, absolutas, con/sin hora, con
 * ubicación, recurrentes, multi-evento) contra una hora fija de referencia
 * y verifica el resultado del parser. Imprime PASS/FAIL con esperado vs. obtenido.
 *
 * - En Node:   node test.js   (usa solo la capa propia; sin chrono)
 * - En browser: tests.html (incluye chrono como refuerzo)
 *
 * UMD ligero: define window.NotaCalTests o module.exports.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    var Parser = require('./parser.js');
    module.exports = factory(Parser);
  } else {
    root.NotaCalTests = factory(root.NotaCalParser);
  }
})(typeof self !== 'undefined' ? self : this, function (Parser) {
  'use strict';

  // Referencia: viernes 26 de junio de 2026, 10:00 (hora de Panamá).
  var NOW = new Date('2026-06-26T10:00:00-05:00');

  // Helpers para leer componentes wall-clock (UTC-based).
  function Y(ev) { return ev.inicio.getUTCFullYear(); }
  function MO(ev) { return ev.inicio.getUTCMonth() + 1; }
  function DA(ev) { return ev.inicio.getUTCDate(); }
  function H(ev) { return ev.inicio.getUTCHours(); }
  function MI(ev) { return ev.inicio.getUTCMinutes(); }
  function EH(ev) { return ev.fin.getUTCHours(); }
  function DOW(ev) { return ev.inicio.getUTCDay(); }
  function ymd(ev) { return Y(ev) + '-' + (MO(ev) < 10 ? '0' : '') + MO(ev) + '-' + (DA(ev) < 10 ? '0' : '') + DA(ev); }
  function hm(ev) { return (H(ev) < 10 ? '0' : '') + H(ev) + ':' + (MI(ev) < 10 ? '0' : '') + MI(ev); }

  // Cada caso: { t: texto, multi?:n, check: (evs)=> [ok, detalle] }
  var CASES = [
    {
      t: 'mañana a las 3pm reunión con el equipo',
      check: function (e) {
        var ev = e[0];
        return [ymd(ev) === '2026-06-27' && hm(ev) === '15:00' && EH(ev) === 16 && /equipo/i.test(ev.titulo),
          'fecha=' + ymd(ev) + ' hora=' + hm(ev) + ' fin=' + EH(ev) + ' titulo=' + ev.titulo];
      }
    },
    {
      t: 'pasado mañana al mediodía almuerzo con Ana',
      check: function (e) {
        var ev = e[0];
        return [ymd(ev) === '2026-06-28' && hm(ev) === '12:00', 'fecha=' + ymd(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'el lunes a las 9 de la mañana dentista',
      check: function (e) {
        var ev = e[0];
        return [ymd(ev) === '2026-06-29' && DOW(ev) === 1 && hm(ev) === '09:00',
          'fecha=' + ymd(ev) + ' dow=' + DOW(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'este viernes a las 8pm cena',
      check: function (e) {
        var ev = e[0];
        return [ymd(ev) === '2026-06-26' && hm(ev) === '20:00', 'fecha=' + ymd(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'en 2 horas llamar a Juan',
      check: function (e) {
        var ev = e[0];
        return [ymd(ev) === '2026-06-26' && hm(ev) === '12:00', 'fecha=' + ymd(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'en 30 minutos sacar la basura',
      check: function (e) {
        var ev = e[0];
        return [ymd(ev) === '2026-06-26' && hm(ev) === '10:30', 'fecha=' + ymd(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'reunión de 4 a 6 con marketing',
      check: function (e) {
        var ev = e[0];
        return [hm(ev) === '16:00' && EH(ev) === 18, 'inicio=' + hm(ev) + ' fin=' + EH(ev)];
      }
    },
    {
      t: 'todos los lunes gym a las 7am',
      check: function (e) {
        var ev = e[0];
        return [ev.rrule === 'FREQ=WEEKLY;BYDAY=MO' && DOW(ev) === 1 && hm(ev) === '07:00',
          'rrule=' + ev.rrule + ' dow=' + DOW(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'cada martes clase de inglés a las 6pm',
      check: function (e) {
        var ev = e[0];
        return [ev.rrule === 'FREQ=WEEKLY;BYDAY=TU' && ymd(ev) === '2026-06-30' && hm(ev) === '18:00',
          'rrule=' + ev.rrule + ' fecha=' + ymd(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'los miércoles yoga a las 8am',
      check: function (e) {
        var ev = e[0];
        return [ev.rrule === 'FREQ=WEEKLY;BYDAY=WE' && ymd(ev) === '2026-07-01' && hm(ev) === '08:00',
          'rrule=' + ev.rrule + ' fecha=' + ymd(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: '15 de marzo cumpleaños de mamá',
      check: function (e) {
        var ev = e[0];
        return [ymd(ev) === '2027-03-15' && ev.allDay === true,
          'fecha=' + ymd(ev) + ' allDay=' + ev.allDay];
      }
    },
    {
      t: '3 de julio a las 9am cita médica',
      check: function (e) {
        var ev = e[0];
        return [ymd(ev) === '2026-07-03' && hm(ev) === '09:00', 'fecha=' + ymd(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'reunión el lunes 10am y dentista el jueves 3pm',
      multi: 2,
      check: function (e) {
        if (e.length < 2) return [false, 'eventos=' + e.length];
        var a = e[0], b = e[1];
        return [DOW(a) === 1 && H(a) === 10 && DOW(b) === 4 && H(b) === 15,
          'ev0 dow=' + DOW(a) + ' h=' + H(a) + ' | ev1 dow=' + DOW(b) + ' h=' + H(b)];
      }
    },
    {
      t: 'hoy a las 11:30 standup del equipo',
      check: function (e) {
        var ev = e[0];
        return [ymd(ev) === '2026-06-26' && hm(ev) === '11:30', 'fecha=' + ymd(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'cita a las 8 de la noche para ver película',
      check: function (e) {
        var ev = e[0];
        return [hm(ev) === '20:00', 'hora=' + hm(ev)];
      }
    },
    {
      t: 'mañana 9 de la mañana corte de pelo',
      check: function (e) {
        var ev = e[0];
        return [ymd(ev) === '2026-06-27' && hm(ev) === '09:00', 'fecha=' + ymd(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'a medianoche reiniciar el servidor',
      check: function (e) {
        var ev = e[0];
        // medianoche (00:00) ya pasó hoy → se mueve a mañana
        return [ymd(ev) === '2026-06-27' && hm(ev) === '00:00', 'fecha=' + ymd(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'el 30 de junio pago de alquiler',
      check: function (e) {
        var ev = e[0];
        return [ymd(ev) === '2026-06-30' && ev.allDay === true, 'fecha=' + ymd(ev) + ' allDay=' + ev.allDay];
      }
    },
    {
      t: '10/07/2026 a las 14:30 firma del contrato',
      check: function (e) {
        var ev = e[0];
        return [ymd(ev) === '2026-07-10' && hm(ev) === '14:30', 'fecha=' + ymd(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'examen el 2027-01-05',
      check: function (e) {
        var ev = e[0];
        return [ymd(ev) === '2027-01-05' && ev.allDay === true, 'fecha=' + ymd(ev) + ' allDay=' + ev.allDay];
      }
    },
    {
      t: 'cada día tomar vitaminas a las 8am',
      check: function (e) {
        var ev = e[0];
        return [ev.rrule === 'FREQ=DAILY' && ymd(ev) === '2026-06-26' && hm(ev) === '08:00',
          'rrule=' + ev.rrule + ' fecha=' + ymd(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'el viernes que viene a las 5pm barbería',
      check: function (e) {
        var ev = e[0];
        return [DOW(ev) === 5 && ymd(ev) === '2026-07-03' && hm(ev) === '17:00',
          'dow=' + DOW(ev) + ' fecha=' + ymd(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'reunión en la sala 3 mañana a las 2pm',
      check: function (e) {
        var ev = e[0];
        return [/sala/i.test(ev.ubicacion) && ymd(ev) === '2026-06-27' && hm(ev) === '14:00',
          'ubicacion=' + ev.ubicacion + ' fecha=' + ymd(ev) + ' hora=' + hm(ev)];
      }
    },
    {
      t: 'comprar pan y leche mañana',
      check: function (e) {
        var ev = e[0];
        return [e.length === 1 && ev.allDay === true && /pan/i.test(ev.titulo) && /leche/i.test(ev.titulo),
          'eventos=' + e.length + ' allDay=' + ev.allDay + ' titulo=' + ev.titulo];
      }
    },
    {
      t: 'asdfghjkl texto sin sentido',
      check: function (e) {
        var ev = e[0];
        return [ev.parsedOk === false && ev.notas === 'asdfghjkl texto sin sentido',
          'parsedOk=' + ev.parsedOk + ' notas=' + ev.notas];
      }
    }
  ];

  function run(opts) {
    opts = opts || {};
    var results = [];
    for (var i = 0; i < CASES.length; i++) {
      var c = CASES[i];
      var evs, ok, detail;
      try {
        evs = Parser.parse(c.t, NOW);
        var r = c.check(evs);
        ok = r[0]; detail = r[1];
      } catch (err) {
        ok = false; detail = 'EXCEPCIÓN: ' + (err && err.message);
      }
      results.push({ i: i + 1, texto: c.t, ok: ok, detail: detail });
    }
    return results;
  }

  return { CASES: CASES, run: run, NOW: NOW };
});

// Ejecución directa en Node.
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  var T = module.exports;
  var results = T.run();
  var pass = 0;
  console.log('\n=== NotaCal — Auto-tests del parser ===\n');
  results.forEach(function (r) {
    var tag = r.ok ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m';
    if (r.ok) pass++;
    console.log('[' + tag + '] #' + r.i + '  ' + r.texto);
    if (!r.ok) console.log('        → ' + r.detail);
  });
  console.log('\nResultado: ' + pass + '/' + results.length + ' PASS\n');
  process.exit(pass === results.length ? 0 : 1);
}
