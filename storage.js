/*
 * storage.js — Persistencia local de NotaCal (localStorage)
 * ------------------------------------------------------------------
 * - Historial de capturas recientes (máx. 20).
 * - Configuración del upgrade opcional de IA (endpoint + secret).
 * Todo vive SOLO en este dispositivo. Sin servidores, sin cuentas.
 *
 * UMD: window.NotaCalStore ó module.exports
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.NotaCalStore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KEY_HIST = 'notacal.historial.v1';
  var KEY_CFG = 'notacal.config.v1';
  var MAX = 20;

  function ls() {
    try { return (typeof localStorage !== 'undefined') ? localStorage : null; }
    catch (e) { return null; }
  }

  function leerHistorial() {
    var s = ls(); if (!s) return [];
    try {
      var raw = s.getItem(KEY_HIST);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  // Guarda una captura. item = { texto, titulo, iso, ts }
  function agregarHistorial(item) {
    var s = ls(); if (!s) return;
    var arr = leerHistorial();
    item.ts = item.ts || Date.now();
    arr.unshift(item);
    if (arr.length > MAX) arr = arr.slice(0, MAX);
    try { s.setItem(KEY_HIST, JSON.stringify(arr)); } catch (e) {}
  }

  function borrarHistorial() {
    var s = ls(); if (!s) return;
    try { s.removeItem(KEY_HIST); } catch (e) {}
  }

  function leerConfig() {
    var s = ls(); if (!s) return { endpoint: '', secret: '', tema: 'auto' };
    try {
      var raw = s.getItem(KEY_CFG);
      var cfg = raw ? JSON.parse(raw) : {};
      return {
        endpoint: cfg.endpoint || '',
        secret: cfg.secret || '',
        tema: cfg.tema || 'auto'
      };
    } catch (e) { return { endpoint: '', secret: '', tema: 'auto' }; }
  }

  function guardarConfig(cfg) {
    var s = ls(); if (!s) return;
    try { s.setItem(KEY_CFG, JSON.stringify(cfg)); } catch (e) {}
  }

  return {
    leerHistorial: leerHistorial,
    agregarHistorial: agregarHistorial,
    borrarHistorial: borrarHistorial,
    leerConfig: leerConfig,
    guardarConfig: guardarConfig,
    MAX: MAX
  };
});
