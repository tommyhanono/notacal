/*
 * ai.js — Upgrade OPCIONAL de IA (no obligatorio para el core)
 * ------------------------------------------------------------------
 * Si en Ajustes se configuró un endpoint (Google Apps Script proxy a la API
 * de Anthropic), al procesar enviamos el texto dictado para obtener:
 *   - un título más limpio
 *   - un resumen del tema en 3-6 bullets ("- ") para el campo Notas
 *
 * Degrada con gracia: si no hay endpoint, falla la red, o el servidor
 * responde mal → devuelve null y la app sigue con el parsing local.
 * NUNCA bloquea el core.
 *
 * UMD: window.NotaCalAI ó module.exports
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.NotaCalAI = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Llama al proxy de IA. Devuelve { titulo, bullets:[...] } o null.
  // cfg = { endpoint, secret }
  function mejorar(texto, cfg, timeoutMs) {
    timeoutMs = timeoutMs || 12000;
    return new Promise(function (resolve) {
      if (!cfg || !cfg.endpoint) { resolve(null); return; }
      if (typeof fetch === 'undefined') { resolve(null); return; }

      var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); resolve(null); }, timeoutMs);

      var opts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto: texto, secret: cfg.secret || '' })
      };
      if (ctrl) opts.signal = ctrl.signal;

      fetch(cfg.endpoint, opts)
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (data) {
          clearTimeout(timer);
          if (!data) { resolve(null); return; }
          // Aceptamos bullets como array o como string con líneas "- ".
          var bullets = [];
          if (Array.isArray(data.bullets)) bullets = data.bullets;
          else if (typeof data.bullets === 'string') {
            bullets = data.bullets.split('\n').map(function (s) { return s.replace(/^[-*\s]+/, '').trim(); }).filter(Boolean);
          }
          resolve({
            titulo: (typeof data.titulo === 'string' && data.titulo.trim()) ? data.titulo.trim() : null,
            bullets: bullets
          });
        })
        .catch(function () { clearTimeout(timer); resolve(null); });
    });
  }

  // Formatea bullets para el campo de notas.
  function bulletsAtexto(bullets) {
    if (!bullets || !bullets.length) return '';
    return bullets.map(function (b) { return '- ' + b; }).join('\n');
  }

  return { mejorar: mejorar, bulletsAtexto: bulletsAtexto };
});
