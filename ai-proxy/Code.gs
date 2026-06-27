/**
 * Code.gs — Proxy de IA para NotaCal (Google Apps Script Web App)
 * ============================================================================
 * SOLO actúa de intermediario entre la PWA y la API de Anthropic.
 *
 *  - NO pide ningún permiso de Google Calendar.
 *  - La API key vive ÚNICAMENTE en Script Properties (NUNCA en el repo).
 *  - Valida un APP_SECRET en cada request.
 *  - Devuelve { titulo, bullets:[...] } en JSON.
 *
 * Despliegue paso a paso: ver AI-UPGRADE.md
 *
 * Propiedades de script requeridas (Configuración del proyecto → Propiedades):
 *   ANTHROPIC_API_KEY = sk-ant-...   (tu clave; secreta)
 *   APP_SECRET        = (el secreto compartido que también pones en Ajustes de la app)
 *
 * Modelo: Claude Haiku (rápido y económico). ID vigente a 2026-06:
 *   claude-haiku-4-5   (alias estable de la última Haiku; equivale a
 *                       claude-haiku-4-5-20251001). Verifica en docs.claude.com.
 */

var ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
var MODELO = 'claude-haiku-4-5';
var ANTHROPIC_VERSION = '2023-06-01';

/**
 * Punto de entrada del Web App. Recibe POST con JSON { texto, secret }.
 */
function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var APP_SECRET = props.getProperty('APP_SECRET');
    var API_KEY = props.getProperty('ANTHROPIC_API_KEY');

    if (!API_KEY) return _json({ error: 'Falta ANTHROPIC_API_KEY en Script Properties' }, 500);

    var body = {};
    try { body = JSON.parse(e.postData.contents); } catch (err) {
      return _json({ error: 'JSON inválido' }, 400);
    }

    // Validación del secreto compartido.
    if (APP_SECRET && body.secret !== APP_SECRET) {
      return _json({ error: 'No autorizado' }, 401);
    }

    var texto = (body.texto || '').toString().slice(0, 4000);
    if (!texto.trim()) return _json({ error: 'Texto vacío' }, 400);

    var resultado = _llamarAnthropic(texto, API_KEY);
    return _json(resultado, 200);
  } catch (err) {
    return _json({ error: String(err) }, 500);
  }
}

/**
 * GET simple para verificar que el Web App está vivo (no expone secretos).
 */
function doGet() {
  return _json({ ok: true, servicio: 'NotaCal AI proxy', modelo: MODELO }, 200);
}

/**
 * Llama a la API de Anthropic pidiendo título limpio + bullets, en JSON.
 */
function _llamarAnthropic(texto, apiKey) {
  var prompt =
    'Eres un asistente que organiza notas para crear eventos de calendario.\n' +
    'A partir del siguiente texto dictado en español, devuelve EXCLUSIVAMENTE un objeto JSON ' +
    'válido (sin texto adicional, sin markdown) con esta forma:\n' +
    '{ "titulo": "<título corto y claro, máx 60 caracteres>", ' +
    '"bullets": ["punto 1", "punto 2", "..."] }\n' +
    'El título resume el evento. Los bullets (entre 3 y 6) resumen el tema o los puntos a tratar. ' +
    'No inventes datos que no estén en el texto. Texto:\n"""\n' + texto + '\n"""';

  var payload = {
    model: MODELO,
    max_tokens: 400,
    messages: [{ role: 'user', content: prompt }]
  };

  var res = UrlFetchApp.fetch(ANTHROPIC_URL, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': ANTHROPIC_VERSION
    },
    payload: JSON.stringify(payload)
  });

  var code = res.getResponseCode();
  var data;
  try { data = JSON.parse(res.getContentText()); } catch (err) {
    return { error: 'Respuesta no-JSON de Anthropic', code: code };
  }
  if (code !== 200) {
    return { error: 'Anthropic ' + code, detalle: (data && data.error) || data };
  }

  // El contenido es un array de bloques; tomamos el texto.
  var raw = '';
  if (data.content && data.content.length) {
    data.content.forEach(function (b) { if (b.type === 'text') raw += b.text; });
  }

  // Intentamos parsear el JSON que devolvió el modelo.
  var parsed = _extraerJSON(raw);
  if (parsed && (parsed.titulo || parsed.bullets)) {
    return {
      titulo: parsed.titulo || '',
      bullets: Array.isArray(parsed.bullets) ? parsed.bullets : []
    };
  }
  // Fallback: devolvemos el texto crudo como un bullet.
  return { titulo: '', bullets: raw ? [raw.trim()] : [] };
}

/**
 * Extrae el primer objeto JSON de un string (por si el modelo añade texto).
 */
function _extraerJSON(s) {
  if (!s) return null;
  var a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a === -1 || b === -1 || b < a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch (err) { return null; }
}

/**
 * Helper de respuesta JSON. (Apps Script no permite fijar el status HTTP en
 * ContentService; el cuerpo siempre incluye lo necesario para que la app
 * degrade con gracia.)
 */
function _json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
