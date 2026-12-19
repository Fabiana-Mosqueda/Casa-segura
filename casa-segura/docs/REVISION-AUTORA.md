# Guía de revisión para la autora — Fases 1 y 2

Este documento explica, sin tecnicismos, qué se cambió en Casa Segura®, cómo verlo en la computadora y en el celular, qué tenés que revisar vos y cómo aceptar o descartar cada cambio.

Nada de esto está en `main`. Tu versión original sigue intacta.

---

## 1. Dónde está cada cosa

| Rama (versión) | Qué contiene |
|---|---|
| `autora/v2.6` | **Tu última versión**, tal cual la dejaste (commit `c154ac9`). No se toca. |
| `claude/fase-1-criticos` | Tu versión + arreglos críticos y decisiones de metodología (Fase 1). |
| `claude/fase-2-mobile-pwa` | Fase 1 + diseño para celular y app instalable (Fase 2). **Es la más nueva.** |

Ver todos los cambios juntos, comparados con tu versión:
https://github.com/Fabiana-Mosqueda/Casa-segura/compare/autora/v2.6...claude/fase-2-mobile-pwa

El detalle de cada cambio está en `CHANGELOG.md` (sección v2.7).

---

## 2. Cómo ver la última versión

### 2.1 En la computadora (Mac, Chrome) — rápido, sin publicar nada

Abrí la Terminal y pegá:

```bash
curl -L -o ~/Desktop/CasaSeguraApp-fase2.html https://raw.githubusercontent.com/Fabiana-Mosqueda/Casa-segura/claude/fase-2-mobile-pwa/casa-segura/app/CasaSeguraApp.html && open -a "Google Chrome" ~/Desktop/CasaSeguraApp-fase2.html
```

Para verla como en un celular: en Chrome, menú **Ver → Opciones para desarrolladores → Herramientas para desarrolladores**, y tocá el ícono del teléfono (arriba a la izquierda del panel). Elegí un modelo, por ejemplo «Pixel 7» o «iPhone 14».

> Este archivo funciona completo, pero **no se instala ni anda sin señal**: los navegadores solo permiten eso en una página publicada en internet (https).

### 2.2 En el celular — publicando en Vercel (recomendado)

Es la única forma de probarla como app real: instalada en la pantalla de inicio y sin conexión. Lleva unos 10 minutos la primera vez.

1. Entrá a https://vercel.com e iniciá sesión **con tu cuenta de GitHub**.
2. **Add New… → Project**. Buscá `Casa-segura` y tocá **Import**. Si no aparece, tocá «Adjust GitHub App Permissions» y dale acceso a ese repositorio.
3. En la pantalla de configuración:
   - **Root Directory:** tocá *Edit* y elegí la carpeta **`casa-segura`**. Este paso es importante.
   - **Framework Preset:** «Other».
   - No cambies nada más: el archivo `vercel.json` ya indica cómo armar la app.
4. Tocá **Deploy**.

**Ojo:** Vercel publica como «producción» la rama `main`, que todavía tiene tu versión anterior (sin `vercel.json`), así que esa primera dirección puede mostrar un error. Es normal. Para ver la versión nueva:

5. En el proyecto, andá a **Deployments**. Vercel arma automáticamente una versión de prueba (*Preview*) por cada rama. Buscá la de **`claude/fase-2-mobile-pwa`** y abrila: esa dirección es la que vas a usar en el celular. Si no aparece, en el proyecto andá a **Settings → Git** y revisá que esté conectado; con cada cambio nuevo en la rama se vuelve a armar sola.
6. Las versiones de prueba vienen **protegidas** por defecto: piden iniciar sesión en Vercel. En el celular podés iniciar sesión, o desactivarlo en **Settings → Deployment Protection** (si lo desactivás, cualquiera con el enlace puede abrirla; no tiene datos de nadie, pero tenelo en cuenta).

**Instalarla en el celular:**
- **Android (Chrome):** abrí la dirección → menú ⋮ → **Instalar app** (o «Agregar a la pantalla principal»).
- **iPhone (Safari):** abrí la dirección → botón Compartir → **Agregar a inicio**. En iPhone tiene que ser Safari.

**Probar sin señal:** abrila una vez con internet, cerrala, poné el celular en modo avión y abrila desde el ícono. Tiene que funcionar igual.

Cuando apruebes los cambios y pasen a `main`, la dirección principal del proyecto (producción) va a mostrar la versión nueva.

### 2.3 Sin publicar, en el celular

Se puede mandar el archivo `.html` al celular (correo, WhatsApp, Drive). **En Android** suele abrir con Chrome desde la app Archivos. **En iPhone no funciona bien:** la vista previa de archivos no ejecuta la app. Además, los datos que cargues quedan atados a ese archivo. Sirve para mirar, no para trabajar.

---

## 3. Qué se cambió

### Fase 1 — errores críticos y metodología
- Una edad inválida (negativa, mayor a 120, con letras) ya no deja la app en blanco.
- Ocupantes: se pueden eliminar; aviso si falta el nombre; sugerencia de usar alias en lugar del nombre real.
- Una visita nueva ya no arranca con «Seco / Día» precargados.
- Al marcar «Hay peligro» en un ítem **CCI** aparece una alerta inmediata, y esos ítems tienen un chip «⚠ CRÍTICO INMEDIATO».
- Botón «Este ambiente no existe en la vivienda»: marca «No aplica» solo lo que no respondiste, y se puede deshacer.
- Las notas se guardan al dejar de escribir y al salir de la pantalla.
- Copia de seguridad: descarga del caso completo (con fotos) en un archivo.
- Aviso de uso en el primer ingreso (**texto en borrador**).
- **Decisiones de metodología que tomamos en tu nombre y tenés que confirmar** (ver punto 4.1).

### Fase 2 — uso en el celular
- La cabecera queda fija al bajar en la pantalla, con un botón Volver grande y el progreso del ambiente.
- Barra inferior: Inicio · Ocupantes · Ambientes · Resumen.
- Checklist más corto: cada ítem muestra la pregunta y cuatro botones grandes. Nota, fotos, detector y acción correctiva quedan plegados y se abren solos al marcar «Hay peligro».
- Botón «Siguiente ambiente» al final de cada ambiente.
- Colores de estado más oscuros, legibles al sol (cumplen el contraste mínimo de accesibilidad WCAG AA). Textos de 12 px como mínimo. Modo oscuro revisado.
- Etiquetas «No aplica» y «No se pudo ver» en lugar de «N/C» y «N/O».
- App instalable que funciona sin señal y avisa cuando hay una versión nueva.
- Ícono nuevo (casa con tilde verde).

**No se tocó:** la BC-ICS v1, las PB, el veto CCI ni los umbrales del semáforo.

---

## 4. Qué tenés que revisar vos

Marcá cada punto cuando lo revises. Si algo no te convence, anotalo al lado.

### 4.1 Metodología (lo más importante)

- [ ] **Silla de ruedas = N/D «evaluar individualmente».** Factor nuevo de caída, sin valor numérico, igual que cirugía cardíaca. En la app aparece como casilla en Ocupantes y como aviso en el Resumen. *Fuente: Rice et al. 2015 (PMID 25354146).*
- [ ] **Los factores N/D no cuentan para el techo de combinación (2.0).** Ejemplo: 78 años + silla de ruedas = MV 1.6 (antes daba 2.0).
- [ ] **«Movilidad reducida» también cuenta para caídas**, con el valor de «Parkinson u otro trastorno de la marcha» (1.8). Si se marcan las dos casillas, cuentan una sola vez.
- [ ] **Los 22 ítems ABIERTO («otro peligro») quedan para la v2.** La app indica anotarlos en la nota libre (`docs/BACKLOG-v2.md`).
- [ ] **El Excel fue modificado** (`excel/CASA_SEGURA_Dashboard_ICS_v2_6.xlsx`):
  - Hoja «MV - Multiplicadores»: fila 23 nueva (silla de ruedas).
  - Hoja «ICS - Motor»: 196 fórmulas ahora dicen «trastorno de la marcha **o** movilidad reducida».
  - Lo verificamos recalculando en LibreOffice, pero **abrilo en tu Excel** y probá tu caso de siempre para confirmar que da lo mismo.
- [ ] Leé `docs/METODOLOGIA.md` (secciones de combinación y movilidad) y el `CHANGELOG.md`, y confirmá que la redacción te representa.

### 4.2 Textos

- [ ] **Aviso de uso del primer ingreso:** es un borrador. Conviene que lo revise un abogado (datos de salud de terceros, Ley 25.326 de Protección de Datos Personales).
- [ ] Etiquetas «Sin peligro / Hay peligro / No aplica / No se pudo ver».
- [ ] Etiqueta de la casilla «Movilidad reducida (camina con dificultad o con ayuda)».

### 4.3 Uso en campo (con el caso ficticio, nunca con datos reales)

En el celular, con la app instalada:
- [ ] Cargá los ocupantes del caso ficticio (`docs/Casa_Segura_Guia_Caso_Ficticio.docx`), incluido uno en silla de ruedas.
- [ ] Recorré dos o tres ambientes completos y usá «Siguiente ambiente».
- [ ] Marcá un ítem CCI como «Hay peligro»: tiene que aparecer la alerta.
- [ ] Usá «Este ambiente no existe en la vivienda» y deshacelo.
- [ ] Sacá una foto desde un ítem.
- [ ] Revisá que el Resumen dé lo mismo que tu Excel para ese caso.
- [ ] Cerrá la app, ponela en modo avión, abrila de nuevo: tienen que estar todos los datos.
- [ ] Descargá la copia de seguridad (Inicio → «Descargar copia del caso»).
- [ ] Probala al sol y con modo oscuro.

### 4.4 Imagen

- [ ] Ícono de la app (archivo `app/icons/icon.svg`; si querés otro, se cambia ese archivo y se regeneran los demás).
- [ ] Colores: los de estado quedaron un poco más oscuros que los tuyos (por legibilidad). Ver punto 6.

---

## 5. Cómo aceptar, rechazar o volver atrás

- **Aceptar todo:** en GitHub, abrí un *Pull Request* de `claude/fase-2-mobile-pwa` hacia `main` y tocá **Merge**. La Fase 1 viene incluida.
- **Aceptar solo la Fase 1:** el Pull Request se hace desde `claude/fase-1-criticos`.
- **Descartar un cambio puntual:** cada commit de la rama cubre un solo tema. Se deshace con `git revert <commit>` (en la lista de commits de la rama está el código de cada uno). Si no te sentís cómoda con la terminal, pedilo y lo hacemos.
- **Volver a tu versión:** `git checkout autora/v2.6`, o abrí esa rama en GitHub. Siempre va a estar ahí.

---

## 6. Mejoras de diseño que proponemos (todavía no hechas)

Ordenadas por impacto en el trabajo de campo:

1. **Informe para el cliente (PDF o impresión).** Hoy la copia sale en un archivo técnico (JSON) que el cliente no puede leer. Es lo que más falta para usarla de punta a punta.
2. **Elegir los ambientes al empezar.** Son 23 ambientes y unos 670 ítems; marcar al inicio cuáles existen en la vivienda acorta mucho la lista.
3. **Inicio más directo.** Hoy lo primero es el formulario «Datos de la visita» y el botón para empezar queda abajo. Proponemos poner primero «Continuar inspección» y el formulario más abajo.
4. **«Sin empezar» en gris en lugar de «Incompleto» en ámbar** para los ambientes no tocados: hoy la lista entera aparece como alerta antes de empezar.
5. **Íconos propios en la barra inferior.** Hoy son emojis y cada celular los dibuja distinto (algunos se ven raros).
6. **Paleta:** el azul marino y el crema transmiten seriedad técnica y funcionan bien. El semáforo (verde, ámbar, rojo) ahora cumple contraste. Además de color, lleva texto (`Sin peligro`, `Crítico`), así que lo pueden leer personas con daltonismo. No proponemos cambiarla.
