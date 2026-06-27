# ⚡ AI-UPGRADE — Resúmenes con IA (opcional, ~3 minutos)

> **Esto NO es necesario para que NotaCal funcione.** El núcleo (parser local + enlace a
> Google Calendar + .ics) funciona sin nada de esto. Este upgrade solo agrega, cuando
> procesas una captura, **un título más limpio** y **un resumen en 3-6 bullets** para el
> campo Notas, usando la API de Anthropic (modelo **Claude Haiku**, rápido y económico).
>
> Si no lo configuras, o si el servicio falla, NotaCal **degrada con gracia** y usa el
> parsing local. Nunca bloquea el core.

## Arquitectura

```
PWA (Ajustes: endpoint + APP_SECRET)
   │  POST { texto, secret }
   ▼
Google Apps Script Web App  (ai-proxy/Code.gs)   ← valida APP_SECRET
   │  x-api-key + anthropic-version: 2023-06-01
   ▼
API de Anthropic  (Claude Haiku)  →  { titulo, bullets:[...] }
```

- La **API key vive SOLO** en *Script Properties* del Apps Script. **Nunca** en el repo ni en la app.
- El Apps Script **no pide ningún permiso de Google Calendar**: es solo un proxy HTTP.

---

## Tu APP_SECRET (ya generado, listo para usar)

```
7UyQwskIvxeCFbenofZsC3YHw5zxOSU2_k4fJCctEhXL5tav
```

Usa **exactamente este valor** tanto en *Script Properties* (paso 3) como en la app (paso 6),
o genera otro si prefieres (cualquier string largo y aleatorio sirve).

---

## Pasos

### 1) Crear el Apps Script
1. Ve a **https://script.google.com** → **Nuevo proyecto**.
2. Borra el contenido de `Código.gs` y pega **todo** el archivo `ai-proxy/Code.gs` de este repo.
3. Nombra el proyecto, p.ej. **“NotaCal AI proxy”**.

### 2) Conseguir tu API key de Anthropic
1. Entra a **https://console.anthropic.com** → **API Keys** → crea una.
2. Cópiala (empieza con `sk-ant-…`). **No la pegues en ningún archivo del repo.**

### 3) Guardar los secretos en Script Properties
En el editor de Apps Script:
1. ⚙️ **Configuración del proyecto** (Project Settings).
2. Baja a **Propiedades de la secuencia de comandos** (Script Properties) → **Añadir propiedad**:
   - `ANTHROPIC_API_KEY` = `sk-ant-…` (tu clave)
   - `APP_SECRET` = `7UyQwskIvxeCFbenofZsC3YHw5zxOSU2_k4fJCctEhXL5tav`
3. Guarda.

### 4) Desplegar como Web App
1. **Implementar → Nueva implementación** (Deploy → New deployment).
2. Tipo: **Aplicación web** (Web app).
3. **Ejecutar como:** *Yo* (tu cuenta).
4. **Quién tiene acceso:** **Cualquier persona** (Anyone).
   > Necesario para que la PWA pueda llamarlo. La protección la da el `APP_SECRET`.
5. **Implementar** → autoriza los permisos que pida (solo *conectar a servicios externos*; **no** Calendar).
6. Copia la **URL del Web App**: termina en `…/exec`.

### 5) (Opcional) Probar el endpoint
Pega la URL `…/exec` en el navegador (GET) → debe responder algo como:
```json
{ "ok": true, "servicio": "NotaCal AI proxy", "modelo": "claude-haiku-4-5" }
```

### 6) Conectarlo en la app
1. Abre NotaCal → **Ajustes** → sección **Upgrade de IA**.
2. **Endpoint:** pega la URL `…/exec`.
3. **APP_SECRET:** pega `7UyQwskIvxeCFbenofZsC3YHw5zxOSU2_k4fJCctEhXL5tav`.
4. **Guardar** → toca **Probar IA**. Debe decir “IA responde ✓”.

¡Listo! A partir de ahora, al **Procesar** una captura de un solo evento, NotaCal pedirá a la IA
un título limpio y bullets para las Notas. Todo sigue editable en la tarjeta.

---

## Notas

- **Modelo:** `claude-haiku-4-5` (alias estable de la última Claude Haiku; equivale a
  `claude-haiku-4-5-20251001`). Si Anthropic publica uno nuevo, cambia `MODELO` en `Code.gs`.
  Verifica el id vigente en **https://docs.claude.com**.
- **Costo:** Haiku es muy barato; cada captura son pocos cientos de tokens.
- **Privacidad:** el texto de tu captura viaja a tu Apps Script y de ahí a Anthropic **solo**
  cuando el upgrade está activado. Si lo dejas vacío, nada sale del dispositivo.
- **Re-desplegar `Code.gs`:** tras editar, **Implementar → Gestionar implementaciones →** edita la
  existente y sube la versión (así la URL `…/exec` no cambia).
