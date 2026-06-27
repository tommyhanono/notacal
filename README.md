# 📅 NotaCal

**Convierte lo que dictas o escribes en un evento de Google Calendar — sin instalar nada, sin autorizar tu cuenta, sin backend.**

NotaCal es una PWA 100% estática (HTML + CSS + JS vanilla) pensada para iPhone:
escribes o **dictas con el micrófono nativo del teclado** una frase como
_«mañana 3pm reunión con Ana en la oficina»_, NotaCal la entiende **en el dispositivo**
(parser en español, zona horaria fija America/Panama) y te arma un enlace pre-llenado de
Google Calendar. Un toque y el evento queda en tu cuenta de Google → se sincroniza
nativo a tu Mac y iPhone.

## 🔗 Links

- **App en vivo:** https://tommyhanono.github.io/notacal/
- **Auto-tests del parser:** https://tommyhanono.github.io/notacal/tests.html
- **Repo:** https://github.com/tommyhanono/notacal

> Si la URL en vivo aún no responde, revisa **DEPLOY.md** (GitHub Pages tarda 1-2 min en publicar tras el primer push).

---

## ✅ Qué funciona YA, sin ningún setup tuyo

Todo el **núcleo** funciona apenas abres la app — cero configuración, cero login:

- **Capturar por texto o dictado.** Textarea grande; dicta con el micrófono del teclado.
- **Parsing en el dispositivo** (español panameño), zona horaria **America/Panama (UTC-5)** siempre:
  - Relativas: `mañana`, `pasado mañana`, `hoy`, `el lunes`, `este viernes`, `el viernes que viene`, `en 2 horas`, `en 30 minutos`.
  - Horas: `8pm`, `8:30 pm`, `8 de la noche`, `9 de la mañana`, `a mediodía`, `a medianoche`, `14:30`.
  - Rangos: `de 4 a 6`.
  - Fechas absolutas: `15 de marzo`, `3 de julio`, `10/07/2026`, `2027-01-05`.
  - Recurrencias: `todos los lunes`, `cada martes`, `los miércoles`, `cada día`, `cada mes`.
- **Tarjeta de preview 100% editable** (red de seguridad ante cualquier error de parsing):
  Título, Fecha, Hora inicio/fin, Ubicación, Notas y selector de Repetición — todo pre-llenado y editable.
- **Multi-evento:** _«reunión el lunes 10am y dentista el jueves 3pm»_ → dos tarjetas independientes.
- **Botón “Agregar a Google Calendar”:** abre el enlace `render?action=TEMPLATE` pre-llenado
  (con recurrencia `recur=RRULE:…` cuando aplica). Confirmas con un toque (preview editable de Google).
- **Botón “Descargar .ics”:** fallback offline que abre directo el Calendario de iOS.
- **Recientes:** las últimas 20 capturas; tócalas para reabrir, editar y re-agendar.
- **Ajustes:** tema (auto / claro / oscuro / alto contraste) y el upgrade opcional de IA.
- **PWA instalable y offline:** service worker que cachea el shell para apertura instantánea.
- **Accesible:** dark mode, alto contraste, tipografía legible, botones grandes para el pulgar, labels correctos, estados de carga y error.

> **Filosofía:** una confirmación de un toque por evento **es el comportamiento deseado**
> (sirve de preview editable). NotaCal **nunca** toca tu Google Calendar por detrás ni pide permisos.

---

## 🧠 ¿Cómo entiende las fechas?

Dos capas, ambas **en el dispositivo**:

1. **Capa propia de heurísticas en español** (`parser.js`) — autosuficiente; resuelve todo lo de arriba.
2. **chrono-node** vendorizado en `vendor/chrono.min.js` (bundle local, **sin CDN**) como refuerzo en el
   navegador para frases que la capa propia no cubra.

Todo se resuelve contra la **hora local actual** en **America/Panama (UTC-5, sin horario de verano)**.

---

## 🧪 Pruebas

- **En el navegador:** abre `tests.html` (corre ~24 frases con chrono activo).
- **En la terminal:** `node test.js` → imprime PASS/FAIL por frase. Estado actual: **25/25 PASS**.

---

## 📲 Instalar en el iPhone (opcional)

1. Abre la URL en vivo en Safari.
2. Compartir → **Añadir a pantalla de inicio**.
3. Ábrela como app a pantalla completa. Funciona offline.

### Atajo de Siri (bonus)
Dicta por Siri y que NotaCal auto-procese: la app acepta `?t=<texto>` en la URL.
Pasos para crear el Atajo en **DEPLOY.md → “Atajo de iOS (opcional)”**.

---

## ⚡ Upgrade opcional de IA (no necesario para el core)

Si algún día quieres títulos más limpios y un resumen en bullets para las Notas, puedes
conectar un pequeño proxy (Google Apps Script → API de Anthropic, modelo Claude Haiku).
**Son ~3 minutos y es 100% opcional.** Instrucciones en **AI-UPGRADE.md**.
Sin esto, todo funciona igual con el parser local. La app **degrada con gracia**: si la IA
no está configurada o falla, usa el parsing local.

---

## 🗂️ Estructura

```
index.html      Pantalla principal (Capturar / Recientes / Ajustes)
styles.css      Estilos: mobile-first, dark mode, alto contraste
app.js          Lógica de UI
parser.js       Parser de español → evento(s)  (núcleo)
calendar.js     Enlace de Google Calendar + generación de .ics
storage.js      localStorage (historial + ajustes)
ai.js           Cliente del upgrade opcional de IA
sw.js           Service worker (cache del shell)
manifest.json   Manifiesto PWA
vendor/         chrono-node vendorizado (bundle local) + su licencia MIT
icons/          Íconos 192 y 512
tests.html      Auto-tests en el navegador
test.js         Auto-tests (también corre con `node test.js`)
ai-proxy/Code.gs  Proxy de IA para pegar en Apps Script (opcional)
```

---

## 🔒 Privacidad

- No hay servidores propios ni cuentas. El historial y los ajustes viven **solo en tu dispositivo** (localStorage).
- **Cero secretos en el repo.** La API key de Anthropic (si activas el upgrade) vive **solo** en
  Script Properties de tu Apps Script, nunca aquí.

---

Hecho para funcionar **sin fricción**: abre, dicta, toca, listo.
