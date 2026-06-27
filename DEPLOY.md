# 🚀 DEPLOY — NotaCal

## Estado: **NADA QUE HACER para el core** ✅

El repo se creó, se hizo push a `main` y se habilitó **GitHub Pages** automáticamente
(rama `main`, carpeta raíz). La app es 100% estática, así que **funciona apenas Pages publica**.

- **App en vivo:** https://tommyhanono.github.io/notacal/
- **Tests:** https://tommyhanono.github.io/notacal/tests.html
- **Repo:** https://github.com/tommyhanono/notacal

> GitHub Pages tarda **1-2 minutos** en publicar tras el primer push. Si abres la URL y da 404,
> espera un momento y recarga.

---

## ✔️ Checklist de verificación manual (rápida)

Hazla desde el iPhone (ideal) o cualquier navegador:

1. [ ] Abre **https://tommyhanono.github.io/notacal/** → carga la pantalla “Capturar”.
2. [ ] Escribe o dicta: `mañana 3pm reunión con Ana` → toca **Procesar**.
3. [ ] Aparece una tarjeta con Título “Reunión con Ana”, Fecha = mañana, Hora 15:00–16:00.
4. [ ] Toca **Agregar a Google Calendar** → se abre Google con el evento pre-llenado.
       Confirma con un toque → queda en tu cuenta y sincroniza a Mac/iPhone.
5. [ ] Vuelve y toca **Descargar .ics** → en iOS abre el Calendario nativo con el evento.
6. [ ] Prueba multi-evento: `reunión el lunes 10am y dentista el jueves 3pm` → **dos tarjetas**.
7. [ ] Abre **Recientes** → ves las capturas; toca una para reabrir.
8. [ ] Abre **Ajustes** → cambia el tema; opcionalmente pega el endpoint de IA (ver AI-UPGRADE.md).
9. [ ] (PWA) Safari → Compartir → **Añadir a pantalla de inicio**; ábrela offline.
10. [ ] Abre **/tests.html** → debe decir **25/25 PASS 🎉**.

> Si el enlace `render` de Google diera problemas en iOS, usa **Descargar .ics** como método
> principal: genera un `.ics` válido que abre directo el Calendario de iOS.

---

## 🔁 Cómo se hizo el deploy (referencia / re-deploy)

Comandos exactos usados (por si necesitas re-crear o re-deployar):

```bash
cd ~/notacal

# 1) Inicializar git y primer commit
git init -b main
git add -A
git commit -m "NotaCal: PWA de voz/texto a Google Calendar (core completo + tests)"

# 2) Crear el repo en GitHub y push (requiere gh autenticado)
gh repo create notacal --public --source=. --remote=origin --push \
  --description "PWA que convierte voz/texto en eventos de Google Calendar (español, sin backend)"

# 3) Habilitar GitHub Pages (rama main, carpeta raíz) vía API
gh api -X POST repos/tommyhanono/notacal/pages \
  -f "source[branch]=main" -f "source[path]=/" 2>/dev/null \
  || gh api -X PUT repos/tommyhanono/notacal/pages \
       -f "source[branch]=main" -f "source[path]=/"

# 4) Ver el estado de Pages y la URL
gh api repos/tommyhanono/notacal/pages --jq '.html_url, .status'
```

### Actualizar la app después
```bash
cd ~/notacal
git add -A
git commit -m "cambios"
git push
```
Pages redeploya solo en ~1 min. **Importante:** si tocas archivos del shell, sube
`CACHE_VERSION` en `sw.js` para invalidar la caché del service worker en los dispositivos.

---

## 📱 Atajo de iOS (opcional, bonus)

Dicta por Siri → NotaCal auto-procesa vía el parámetro `?t=<texto>`.

1. Abre la app **Atajos** → **+** (nuevo atajo).
2. Acción **“Dictar texto”** (Dictate Text). Idioma: Español.
3. Acción **“Codificar URL”** (URL Encode) sobre el resultado del dictado.
4. Acción **“Abrir URLs”** (Open URLs) con:
   `https://tommyhanono.github.io/notacal/?t=` + (el texto codificado del paso 3).
   - Tip: escribe la base y, justo después del `t=`, inserta la **variable** del paso 3.
5. Nombra el atajo, p.ej. **“Agendar”**. Ahora di: _“Oye Siri, Agendar”_, dicta la frase,
   y NotaCal se abre y procesa sola.

> Alternativa sin “Codificar URL”: muchas frases simples funcionan pegando el texto directo
> tras `?t=`. La codificación solo es necesaria si la frase trae caracteres especiales.

---

## 🧰 Si `gh` NO estuviera autenticado (no fue el caso aquí)

`gh auth status` confirmó que **sí** está autenticado, así que el deploy se hizo solo.
Si en el futuro no lo estuviera:

```bash
gh auth login          # seguir el flujo del navegador
# luego repetir los pasos 2-4 de arriba
```

O bien, crear el repo a mano en github.com, y:
```bash
cd ~/notacal
git init -b main && git add -A && git commit -m "NotaCal"
git remote add origin https://github.com/tommyhanono/notacal.git
git push -u origin main
# Activar Pages en: Settings → Pages → Source: Deploy from a branch → main / (root)
```
