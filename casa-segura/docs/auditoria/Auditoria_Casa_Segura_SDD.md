> **Nota (v2.7):** auditoría hecha sobre la versión de la autora (commit `c154ac9`, rama `autora/v2.6`). Las Fases 1 y 2 del plan (sección 8) ya están aplicadas; ver `CHANGELOG.md` v2.7. Lo que quedó pendiente está en `docs/BACKLOG-v2.md`. Se conserva como registro del diagnóstico inicial.

# Casa Segura® — Auditoría técnica, SDD inverso y plan de remediación

**Repositorio auditado:** `Fabiana-Mosqueda/Casa-segura` (rama por defecto, commit `c154ac9`, *Merge PR #2 v2-fotos-notas*)
**Fecha:** 19/12/2026 · **Alcance:** todo el contenido de `casa-segura/` (app, motor, catálogo, tools, docs, build publicado).
**Método:** lectura completa del código; `npm ci` + `vitest` (50 tests OK, 1 omitido); `npm run build` (reproduce exactamente el HTML commiteado); prueba en Chromium headless a 360, 430, 768 y 1280 px; pruebas de inyección y de datos inválidos.

> **Leyenda para la creadora de la app:** cada hallazgo técnico tiene al lado un *"En criollo"*, que explica qué le pasa a quien usa la app.

---

## 1. Resumen ejecutivo y diagnóstico general

### 1.1 Stack detectado

| Capa | Tecnología | Evidencia |
|---|---|---|
| Lenguaje | JavaScript (ES2022, módulos `.mjs`) + JSX | `app/*.jsx`, `engine/*.mjs` |
| UI | React 18.3 (sin router, sin librería de componentes, **estilos 100 % inline**) | `app/CasaSeguraApp.jsx` |
| Build | esbuild 0.21 → **un único HTML autocontenido** (JS + CSS embebidos) | `tools/build_app.mjs` |
| Tests | Vitest 3 | `*.test.mjs` (8 archivos) |
| Datos | JSON versionado generado desde Excel (ExcelJS + JSZip), validado con AJV + JSON Schema | `catalog/`, `data/`, `tools/catalog-lib.mjs` |
| Persistencia | `localStorage` (ocupantes, respuestas, navegación) **+** IndexedDB (notas, detalles, acciones correctivas, fotos, datos de visita) | `CasaSeguraApp.jsx:110-118`, `app/inspection-data.mjs` |
| Backend / BD remota | **No existe** | — |
| CDN / dependencias externas en runtime | **Ninguna.** No hay `<script src>` ni `<link>` externos. Las fuentes IBM Plex / Barlow se *nombran* en CSS pero **nunca se cargan** (se usa la fuente del sistema). | `CasaSeguraApp.html` |
| Devdeps sin uso | `typescript` (no hay archivos `.ts`), `vite` (solo lo usa vitest internamente), `tools/build_app.py` (duplicado obsoleto del build en Node) | `package.json`, `tools/` |

### 1.2 Estado actual

Es una **SPA de React 100 % del lado del cliente**, *offline-capable* por diseño (todo vive en el navegador), empaquetada como un único `CasaSeguraApp.html` de **1,54 MB** que incluye la **versión de desarrollo de React** (sin minificar). No tiene servidor, cuentas de usuario, sincronización ni exportación.

Lo que está **muy bien hecho** (y hay que conservar):
- Motor de cálculo **puro y testeado** (`engine/ics-engine.mjs`), separado de la UI, con validación de entradas.
- Catálogo **versionado y validado contra el Excel** (671 filas: 562 HALLAZGO, 22 ABIERTO, 87 RESERVADO; 33 factores MV).
- Fotos: se re-codifican por canvas (**se borra el EXIF/GPS**), se limitan a 1280 px / JPEG 0,7, se guarda hash SHA-256 para integridad.
- Acciones correctivas que **no borran el hallazgo original** (trazabilidad), con protección transaccional en IndexedDB.
- React escapa todo el texto: **no hay XSS** (verificado inyectando `<img src=x onerror=alert(1)>` como nombre).
- Modo oscuro, `safe-area-inset` para *notch*, historial del navegador integrado (botón Atrás).

### 1.3 Madurez: **5 / 10**

Núcleo de dominio de nivel 7-8 (motor, catálogo, tests, trazabilidad); empaquetado, robustez de UI, privacidad y distribución de nivel 2-3.

### 1.4 Los 3 riesgos críticos antes de publicar

1. **La app se rompe sin recuperación aparente con un dato inválido, y los datos pueden perderse sin aviso.**
   Una edad negativa (p. ej. `-5`) hace que el motor lance `TypeError` → React desmonta todo → **pantalla en blanco**. Como el dato queda guardado, la pantalla en blanco vuelve cada vez que se abre "Inspeccionar" o "Resumen" (verificado). No hay *Error Boundary*. Además, todo vive solo en el navegador: sin exportación ni copia de seguridad; en iOS/Safari el almacenamiento de sitios no instalados puede borrarse tras 7 días sin uso.
   *En criollo:* un error de tipeo puede "colgar" la app, y un celular perdido o un navegador limpiado borra inspecciones enteras.

2. **Datos de salud sensibles sin marco legal ni técnico.**
   Se guardan **nombre + edad + condiciones médicas** (Parkinson, benzodiacepinas, epilepsia, embarazo, demencia, pica, etc.) en `localStorage` **en texto plano**, junto con fotos del interior del hogar. No hay consentimiento informado, política de privacidad, ni forma de borrar a una persona individual. En Argentina son *datos sensibles* (Ley 25.326, art. 2 y 7), y Google Play exige Política de Privacidad, formulario *Data Safety* y, por tratarse de datos de salud, la declaración de *Health apps*.

3. **El diagnóstico de riesgo es difícil de obtener y tiene sesgos silenciosos.**
   - El semáforo general **solo aparece cuando están respondidos los 562 ítems de los 23 ambientes** (incluidos Piscina, Gimnasio, Bodega, Ático…) y sin ningún N/O. No hay forma de marcar "este ambiente no existe".
   - Los 22 ítems ABIERTOS ("Otro peligro identificado por el inspector") **no se muestran nunca** en la app.
   - La casilla "Movilidad reducida" **solo afecta el riesgo de Ahogamiento**, no el de Caída.
   - Clima y Luz vienen **precargados en "Seco" y "Día"** en una instalación nueva, aunque la pantalla dice "opcionales".
   - Al marcar un ítem CCI (veto crítico) **no hay alerta inmediata**, pese a que la metodología exige advertir al ocupante en el momento.

---

## 2. SDD (Software Design Document) inverso

### 2.1 Propósito y alcance actual

Herramienta de campo para que una **técnica en Higiene y Seguridad** recorra una vivienda ambiente por ambiente, registre peligros de un checklist cerrado (BC-ICS v1, congelada), cargue la vulnerabilidad de los ocupantes, y obtenga el **Índice de Criticidad Sistémica (ICS)** por ambiente y para la vivienda, con un veto automático por **Condición Crítica Inmediata (CCI)**.

**Dentro del alcance hoy:** una sola inspección a la vez por dispositivo; un solo "instance" por ambiente (`DEFAULT_INSTANCE_ID = 'principal'`: no hay "Baño 1 / Baño 2"); todos los ocupantes se consideran expuestos a todos los ambientes.
**Fuera del alcance hoy:** informe PDF, exportación, múltiples viviendas/clientes, sincronización, cuentas, IA. (`house-config.mjs` modela plantas/espacios/unidades de evaluación pero **no está conectado** a la app.)

### 2.2 Arquitectura de alto nivel

```mermaid
flowchart TB
  subgraph Fuente["Fuente de verdad (fuera de la app)"]
    XLS["excel/CASA_SEGURA_Dashboard_ICS_v2_6.xlsx"]
  end
  subgraph Tools["tools/ (Node, en la PC de desarrollo)"]
    GEN["generate-catalog.mjs + catalog-lib.mjs"]
    VAL["validate-catalog.mjs (AJV + schema)"]
    BUILD["build_app.mjs (esbuild)"]
  end
  subgraph Catalogo["catalog/ (JSON versionado)"]
    ITEMS["items.json (671)"]
    MV["factores-mv.json (33)"]
    META["metadata.json"]
  end
  XLS --> GEN --> Catalogo
  Catalogo --> VAL
  Catalogo --> BUILD
  ENGINE["engine/ics-engine.mjs (motor puro)"] --> BUILD
  APPSRC["app/*.jsx + *.mjs"] --> BUILD
  BUILD --> HTML["app/CasaSeguraApp.html (1,54 MB, todo embebido)"]

  subgraph Navegador["Navegador del inspector"]
    HTML --> UI
    subgraph UI["React SPA"]
      HOME["Home + Datos de visita"]
      FICHA["Ocupantes (Ficha)"]
      LISTA["Lista de ambientes"]
      CHECK["Checklist del ambiente"]
      RES["Resumen de la vivienda"]
    end
    LS[("localStorage<br/>cs-ocupantes · cs-respuestas<br/>cs-navigation · cs-inspection-metadata")]
    IDB[("IndexedDB casa-segura-inspection<br/>items · photos · visits")]
    CALC["calculateAppInspection() → calculateICS()"]
    HOME --> FICHA & LISTA & RES
    LISTA --> CHECK
    RES --> CHECK
    FICHA -- ocupantes --> LS
    CHECK -- respuestas --> LS
    CHECK -- "respuesta + nota + fotos + acciones" --> IDB
    HOME -- visita --> IDB
    LS --> CALC --> LISTA & RES
  end
```

Observación de diseño: **la respuesta de cada ítem se guarda en dos lugares** (`localStorage` y IndexedDB). El cálculo usa `localStorage`; la protección de acciones correctivas usa IndexedDB. Si una de las dos escrituras falla, quedan desincronizadas.

### 2.3 User journey (paso a paso)

1. **Abre la app** → Home. Se crea automáticamente un registro de visita con fecha/hora de inicio (y, en instalaciones nuevas, Clima = "Seco" y Luz = "Día" sin que el usuario lo elija — *bug*).
2. **Ocupantes** → "+ Agregar persona": nombre (obligatorio, pero si está vacío "Guardar" no hace nada y no avisa), edad (sin validación de rango), 14 casillas de condición. No se puede **eliminar** a una persona.
3. **Inspeccionar ambiente** → lista de 23 ambientes con chips de estado (Sin empezar / Incompleto / Completo / Crítico…).
4. **Checklist del ambiente** (≈25 ítems): por ítem, cuatro botones *Sin peligro / Hay peligro / N/C / N/O* (tocar de nuevo = deshacer), nota, hasta 3 fotos (cámara o galería), y si es "Hay peligro", registro de acción correctiva. Ayudas contextuales para iluminación, detector de humo y plantas tóxicas.
5. Repite 3-4 por cada ambiente (562 ítems en total).
6. **Resumen** → tarjeta de estado general + fila por ambiente con conteos e "ICS real". El nivel de riesgo (Controlado / Moderado / Crítico) **solo se muestra si el ambiente está completo y sin N/O**, salvo CCI que se muestra siempre.
7. **Reiniciar caso** (doble toque) borra todo.

No existe paso 8 (informe, exportar, compartir): el diagnóstico solo se puede ver en pantalla.

### 2.4 Mapa de archivos y responsabilidades

| Archivo | Responsabilidad | ¿Lo usa la app? |
|---|---|---|
| `app/CasaSeguraApp.jsx` (705 líneas) | Toda la UI: 5 pantallas, estilos, tokens de color, persistencia `localStorage`, mapeo UI→motor, bindings de condiciones médicas | Sí (núcleo) |
| `engine/ics-engine.mjs` | Motor puro: valida entrada, calcula MV por persona/riesgo, ICS por ambiente, veto CCI, estado del semáforo | Sí |
| `app/completion.mjs` | Deriva "completitud" (pendientes, N/O, aplicables) y decide si se muestra el nivel de riesgo | Sí |
| `app/inspection-data.mjs` | Repositorio IndexedDB (ítems, fotos, visita), reglas de acciones correctivas, procesamiento de fotos | Sí |
| `app/navigation.mjs` | Pila de navegación + integración con `history` (botón Atrás) | Sí |
| `app/inspection-guidance.mjs` | Textos de ayuda por palabra clave del ítem (iluminación, humo, plantas) | Sí |
| `app/house-config.mjs` | Modelo de plantas/espacios/unidades de evaluación (v2) | **No** (solo tests) |
| `catalog/items.json`, `factores-mv.json`, `metadata.json` | Catálogo versionado (fuente para la app) | Sí |
| `catalog/schema/catalog.schema.json` | JSON Schema del catálogo | Solo tools |
| `data/bc_ics.json/.csv`, `data/mv.json` | Exportación cruda del Excel | Solo tools/tests |
| `tools/build_app.mjs` | Build esbuild → HTML único (con reemplazo de colores por regex) | Build |
| `tools/build_app.py` | Build anterior en Python | **Obsoleto** |
| `tools/catalog-lib.mjs`, `generate-catalog.mjs`, `validate-catalog.mjs`, `exceljs-loader.mjs` | Pipeline Excel → JSON + validación | Desarrollo |
| `tools/verify-dashboard-engine.mjs` | Verifica que el Dashboard Excel y el motor den lo mismo | Desarrollo |
| `app/CasaSeguraApp.html` | Build publicado (commiteado) | Es "la app" |
| `excel/`, `docs/` | Libro de trabajo, guía con caso ficticio, metodología, roadmap, backlog | Documentación |

---

## 3. Diccionario de variables, estado y lógica de negocio

### 3.1 Estado y estructuras clave

| Nombre | Dónde | Tipo / forma | Rol | Observación |
|---|---|---|---|---|
| `DATA` | JSX:13 | `[{id, a, c, t, pb, cci, r}]` | Ítems HALLAZGO en formato corto para la UI | Nombres de 1 letra (`a`, `c`, `t`, `r`): ilegibles |
| `APP_CATALOG` | JSX:12 | catálogo filtrado a `tipo === 'HALLAZGO'` | Lo que recibe el motor | **Excluye los 22 ABIERTOS** |
| `RESPONSE_IDS` | JSX:22 | `Map("Ambiente::código" → id)` | Traduce respuestas guardadas a IDs del catálogo | Clave por **nombre** de ambiente |
| `AMBIENTES` | JSX:23 | 23 strings | Orden de la lista | — |
| `CONDITION_BINDINGS` / `CONDICIONES` | JSX:53-77 | 14 casillas → nombres de factor MV | Puente UI ↔ factores MV | Hardcodeado; valida contra catálogo al arrancar (bien) |
| `OPCIONES` | JSX:356 | 4 respuestas | Botones del checklist | El motor acepta además `Otros`, inalcanzable |
| `screen`, `ambienteActivo`, `navigationStack` | JSX:580-582 | strings / pila | Navegación | — |
| `ocupantes` | JSX:583 | `[{id, nombre, edad, cond:{key:bool}}]` | Ficha de hogar | **Dato sensible**; `edad` puede ser `''`, negativa o 999 |
| `respuestas` | JSX:584 | `{ [ambiente]: { [código]: 'Sí'|'No'|'N/C'|'N/O' } }` | Respuestas del checklist | Duplicado en IndexedDB |
| `visita` | JSX:586 | `{startedAt, clima, luz, nota, id}` | Contexto de la visita | Default `seco/día` por error |
| `catalogVersion` | JSX:585 | `"1.0.0"` | Trazabilidad | El setter solo se usa al cargar/reset |
| `notas`, `detalles`, `accionesCorrectivas`, `borradoresAcciones`, `fotos` | JSX:366-370 | objetos por código | Estado local del checklist | Se recargan de IndexedDB al entrar |
| `DEFAULT_THRESHOLDS` | engine:4 | `{controlMax:0, moderateMax:20, minimumCoverage:null, provisional:true}` | Semáforo | Repetido como texto en Resumen (JSX:571) |
| `AGE_FACTORS` | engine:11 | riesgo → factor por edad | MV automático por edad | Cortes 5 / 65 / 75 hardcodeados |
| `MAX_PHOTOS_PER_ITEM` | inspection-data:2 | `3` | Límite de fotos | El "3" también está escrito a mano en mensajes y UI |
| Claves `localStorage` | JSX | `cs-ocupantes`, `cs-respuestas`, `cs-inspection-metadata`, `cs-navigation`, `cs-contexto-inspeccion` (legado) | Persistencia | Sin versión de esquema |
| IndexedDB | inspection-data:3-7 | BD `casa-segura-inspection` v1; stores `items`, `photos`, `visits` | Persistencia | Sin cifrado |

### 3.2 Cómo se calcula el riesgo

**Por hallazgo** (respuesta "Hay peligro" = `No`), si el ítem **no** es CCI:

```
aporte = PB × MV
PB  = severidad 1–5 del catálogo (distribución: 1→33, 2→294, 3→204, 4→24, 5→7 ítems)
MV  = máximo, entre todos los ocupantes, del MV de cada persona para el riesgo primario del ítem
MV persona (riesgo R) =
    2.0                          si R = CAÍDA y la persona tiene ≥2 factores de caída
    máx(valores de sus factores) si tiene alguno (factor con valor null → 1.0 + advertencia)
    1.0                          si no tiene ninguno
Factores automáticos por edad:
    CAÍDA: ≥75 → 1.6 · 65–74 → 1.3 · <5 → 1.5
    QUEMADURA: <5 → 1.6 · ≥65 → 1.5 ("sensibilidad térmica reducida")
    INTOXICACIÓN, ELECTROCUCIÓN, AHOGAMIENTO, ATRAPAMIENTO: <5 → 1.5–2.0
```

**Por ambiente:** `ICS = Σ aportes`.
- Si hay **algún** ítem CCI con `No` → **CRÍTICO** (veto, no suma; su aporte no se cuenta).
- Si no: `ICS ≤ 0` → CONTROLADO · `ICS ≤ 20` → MODERADO · `ICS > 20` → CRÍTICO.

**Vivienda:** CRÍTICO si hay veto o algún ambiente crítico; si no MODERADO si alguno lo es; si no CONTROLADO.

**Capa de completitud (app):** el estado de riesgo solo se *muestra* si el ambiente tiene 0 pendientes y 0 N/O. Si no, se muestra "Incompleto" o "Requiere verificación" (excepto CCI, que siempre se muestra).

*En criollo:* cada peligro suma "gravedad × qué tan vulnerable es la persona más frágil de la casa". Si la suma de un ambiente pasa 20, es crítico. Si aparece un peligro de los marcados como "crítico inmediato", el ambiente es crítico sin importar la suma.

### 3.3 Variables sin uso, duplicadas, mal nombradas o que deberían ir a configuración

**Sin uso / código muerto**
- `app/house-config.mjs` (156 líneas + tests): no lo importa la app.
- `tools/build_app.py`: duplicado obsoleto de `build_app.mjs`.
- `dist/test.html`: copia idéntica de `CasaSeguraApp.html`.
- Respuesta `Otros` y los campos `requiereRevision`, `itemsAbiertosRevision`, `coberturaBajoMinimo`, `puedeCerrar`, `advertencias` del motor: la UI no los muestra (las advertencias `MV_ND` se calculan y se descartan).
- `cobertura` se calcula pero `minimumCoverage = null` → nunca bloquea.
- `riesgoSecundario`, `consecuencia`, `responsable`, `plazo`, `trazabilidad` del catálogo: viajan en el bundle (≈350 KB de `items.json`) y no se usan.
- `typescript` en devDependencies sin un solo `.ts`.
- `loadJSON`/`saveJSON` declaradas `async` sin necesidad.

**Duplicadas**
- Mapas de tonos y etiquetas de estado repetidos 3 veces (`riskTones`, `riskLabels` en `statusFor`; `homeTones`, `globalLabel` en `Resumen`).
- Colores: definidos como hex en el JSX **y** en el CSS de `build_app.mjs`; el build los reemplaza con *regex* sobre el código fuente (frágil: renombrar una constante rompe el modo oscuro en silencio).
- Umbrales: en `DEFAULT_THRESHOLDS` y escritos a mano en el texto del Resumen.
- El texto del copyright está en el JSX, en `DECISIONES.md`, `AGENTS.md` y README.
- La respuesta se guarda en `localStorage` **y** en IndexedDB.

**Mal nombradas**
- `DATA[].a/c/t/r` → `ambiente`, `codigo`, `texto`, `riesgo`.
- `r` se usa a la vez para "respuestas del ambiente" (JSX:365) y para "fila" (JSX:550).
- `'principal'` aparece como `DEFAULT_INSTANCE_ID` y como literal suelto en `saveVisit`/`getVisit`.

**Hardcodeadas que deberían ir a `config/app-config.json` (versionado junto al catálogo)**
- Umbrales del semáforo (0 / 20), cobertura mínima.
- `CONDITION_BINDINGS` (14 casillas ↔ factores).
- `AGE_FACTORS` y los cortes de edad (5, 65, 75); techo de "combinación" = 2.0.
- Fotos: máximo por ítem (3), lado máximo (1280 px), calidad JPEG (0,7).
- Textos de ayuda (`inspection-guidance.mjs`) y la detección por *substring* del texto del ítem → mejor por **ID de ítem** (si cambia una coma en el texto, la ayuda desaparece).
- Tiempos de debounce (300/400 ms) y de confirmación de borrado (4500 ms).
- Etiquetas de estados y tonos.

### 3.4 Errores de lógica y casos borde detectados

| # | Severidad | Hallazgo | Ubicación | Efecto |
|---|---|---|---|---|
| L1 | **Crítica** | Edad negativa (o cualquier valor que el motor rechace) lanza excepción no capturada → pantalla en blanco persistente. Sin Error Boundary. | JSX:218, engine:51, JSX:318/521 | App inutilizable hasta editar la persona (nadie lo sabría) o reiniciar el caso. **Reproducido.** |
| L2 | Alta | Los 22 ítems **ABIERTO** se filtran (`tipo === 'HALLAZGO'`) | JSX:12 | El inspector no puede registrar "otro peligro"; la lógica de revisión del motor nunca se activa. |
| L3 | Alta | "Movilidad reducida" mapea a `Adulto mayor con movilidad reducida`, que **solo existe para AHOGAMIENTO** | JSX:64 + `factores-mv.json` | Marcarla no cambia nada en caídas (el 25 % de los hallazgos). Engaña al usuario. |
| L4 | Alta | En instalación nueva, `visita` toma `clima: 'seco'` y `luz: 'día'` del *fallback* de un dato legado | JSX:600-602 | Contexto de visita falso guardado como si se hubiera elegido; dispara la advertencia de iluminación diurna. **Reproducido.** |
| L5 | Alta | Marcar "Hay peligro" en un ítem **CCI** no dispara alerta inmediata (solo un ⚠ con `title`, invisible en táctil) | JSX:483, 547 | Contradice el protocolo CCI ("advertir en el momento"). |
| L6 | Alta | El nivel de riesgo general solo aparece con **562/562** ítems respondidos y 0 N/O; no hay "ambiente inexistente" ni "marcar todo N/C" | completion.mjs | En una casa sin piscina/gimnasio/bodega/ático hay que tocar N/C ≈ 25 veces por ambiente inexistente. |
| L7 | Media | Persona con edad vacía muestra el chip **"niño <5"** (`'' < 5` es `true` en JS) y el texto " años" | JSX:282-289 | La ficha dice "niño" pero el motor no aplica el factor de niño: incoherencia visual. |
| L8 | Media | No se puede **eliminar** un ocupante | `Ficha` | Para corregir hay que borrar todo el caso. |
| L9 | Media | `Incendio` (64 ítems) y otros 8 riesgos **no tienen MV** → siempre 1.0 | `factores-mv.json` | Un adulto mayor postrado no cambia el riesgo de incendio. Es una decisión metodológica (BC-ICS congelada), pero debe **mostrarse** como limitación en el resultado. |
| L10 | Media | Factor "sensibilidad térmica reducida" (QUEMADURA 1.5) se aplica a **cualquier** persona ≥65 por edad | engine:12, 88 | El nombre sugiere una condición clínica; se aplica automáticamente. Documentar o convertir en casilla. |
| L11 | Media | ICS = **suma no normalizada**: ambientes con más ítems aplicables tienden a "Crítico"; 7 hallazgos PB3 con MV 1 ya superan 20 | engine:200-210 | Umbral provisional (ya declarado); calibrar con piloto. |
| L12 | Media | Respuestas indexadas por **nombre de ambiente** + código | JSX:22, 88 | Si se renombra un ambiente en el catálogo, se pierden respuestas guardadas en silencio. Indexar por `item.id`. |
| L13 | Media | Doble escritura `localStorage` + IndexedDB de la respuesta; errores de IndexedDB solo se muestran como texto | JSX:438-447 | Desincronización posible; el cálculo podría usar una respuesta que la BD no tiene. |
| L14 | Baja | `saveNote` escribe en IndexedDB **en cada tecla** | JSX:402-410, 504 | Cientos de transacciones por nota en Android de gama baja. Debounce. |
| L15 | Baja | Nombre vacío: "Guardar" no hace nada ni avisa; edad sin `min`/`max` (acepta 999, decimales) | JSX:218, 235 | — |
| L16 | Baja | Fotos sin control de cuota total (3 × 562 ítems posibles) y errores crudos del navegador | inspection-data | Posible `QuotaExceededError` sin explicación. |
| L17 | Baja | `toLocaleString()` sin locale explícito | JSX:195, 501, 511 | Fecha en formato del sistema (en pruebas salió en formato EE. UU.). Usar `'es-AR'`. |

Divisiones por cero / `NaN`: el motor está protegido (`denominator === 0 ? 0`, `count()` en completion, `Math.max` solo con listas no vacías). **No se encontraron `NaN` posibles** con entradas válidas; el problema es que **las entradas no se validan en la UI** (L1).

---

## 4. Auditoría de UI/UX y diseño responsive

Medido en Chromium a 360, 430, 768 y 1280 px.

### 4.1 Adaptación

| Ancho | Resultado |
|---|---|
| 360–430 px | **Sin scroll horizontal** (`scrollWidth = clientWidth`). Layout correcto. |
| 768 px (tablet) | Columna fija de 480 px centrada; el resto de la pantalla vacío. Funciona, pero desaprovecha la tablet (ideal para checklist + panel lateral de fotos/resumen). |
| 1280 px (escritorio) | Igual: "teléfono" de 480 px con borde redondeado en medio de la pantalla. |

### 4.2 Problemas concretos

| # | Problema | Dónde | Recomendación |
|---|---|---|---|
| U1 | **La cabecera "sticky" no queda fija**: el contenedor raíz tiene `overflow: hidden`, lo que anula `position: sticky`. Verificado: tras desplazarse 3000 px la barra queda a −2999 px. En un checklist de **~9100 px de alto** el botón "Atrás" desaparece. | JSX:681 | Quitar `overflow: hidden` del raíz (o usar `overflow: clip`). |
| U2 | Botón Atrás de **34×34 px** (mínimo táctil: 48×48 dp Android / 44×44 pt iOS) y sin `aria-label` (el lector de pantalla lee "‹"). | JSX:145 | 48×48 y `aria-label="Volver"`. |
| U3 | Textos de **9 px** (copyright, fecha de foto) y 11 px (ayudas de foto, ayuda de visita). | JSX:511, 700 | Mínimo 12 px; cuerpo 16 px. |
| U4 | Contraste insuficiente (WCAG AA exige 4,5:1 para texto normal): gris `#6B7A88` sobre fondo papel **3,97:1**; chip ámbar `#C97A1A` sobre `#FBEEDD` **2,93:1**; blanco sobre ámbar (tarjeta "Incompleto") **3,34:1**; en modo oscuro blanco sobre verde/ámbar/rojo **2,2–3,0:1**. | tokens de color + CSS del build | Oscurecer `MUTE` a ≈ `#55636F`, ámbar de texto a ≈ `#8A5208`; en modo oscuro usar texto oscuro sobre fondos de estado. |
| U5 | Tarjetas clicables hechas con `<div onClick>` (ocupantes y filas del Resumen): no accesibles por teclado ni lector de pantalla. | JSX:277, 551 | `<button>` o `role="button"` + `tabIndex` + Enter. |
| U6 | Checklist de 25 ítems con nota + 2 botones de foto **siempre visibles** por ítem → página enorme y cansadora en campo. | `ChecklistAmbiente` | Mostrar solo la pregunta y los 4 botones; nota/fotos/acción en un desplegable o *bottom sheet* que se abre al marcar "Hay peligro" o al tocar "+ detalle". |
| U7 | Sin indicador de progreso dentro del ambiente ni botón "Siguiente ambiente". | idem | Barra de progreso fija abajo + "Siguiente ambiente ›". |
| U8 | Etiquetas "N/C" y "N/O" en los botones son jerga. | JSX:359-360 | "No aplica" / "No se pudo ver" (mantener el código interno). |
| U9 | ⚠ de CCI solo con `title` (tooltip que no existe en táctil). | JSX:483 | Chip visible "CRÍTICO INMEDIATO" + modal al marcar "Hay peligro". |
| U10 | Fuentes IBM Plex / Barlow declaradas pero nunca cargadas: el diseño final depende del teléfono. | JSX:48-50 | Empaquetar las fuentes (WOFF2 locales) o declarar solo `system-ui`. |
| U11 | Errores de IndexedDB mostrados como texto técnico (`error.message`). | varios | Mensajes humanos + acción sugerida. |
| U12 | Sin estado de carga: hasta que `loaded` es `true` se ve la Home vacía. | JSX:594-620 | *Splash* / *skeleton*. |
| U13 | "Reiniciar caso" está en la Home, siempre visible y cerca de los botones principales. | JSX:696-699 | Moverlo a un menú "Ajustes" con confirmación modal explícita. |

### 4.3 Para que se sienta app nativa

- Raíz a pantalla completa en móvil (`min-height: 100dvh`, sin borde ni radio externo); el "marco de teléfono" solo en ≥768 px, o mejor un layout de dos columnas en tablet.
- **Barra de navegación inferior** fija (Inicio · Ocupantes · Ambientes · Resumen) en lugar de volver siempre a Home.
- Botones de respuesta grandes (≥48 px), con color e ícono (✓ / ⚠ / — / ?), y **feedback háptico** (`navigator.vibrate(10)`) al responder.
- *Bottom sheets* para nota/fotos/acción; transiciones cortas entre pantallas.
- `overscroll-behavior: contain`, `-webkit-tap-highlight-color: transparent`, `user-select: none` en botones, `touch-action: manipulation` (elimina el retardo de doble toque).
- `<meta name="theme-color">` (barra de estado del color de la cabecera) y `display: standalone` (ver §6).
- Inputs: `inputmode="numeric"` en edad, `enterkeyhint`, `autocomplete="off"` en datos de salud.

---

## 5. Seguridad, privacidad y manejo de datos

### 5.1 Credenciales y secretos
**No se encontraron** API keys, tokens, contraseñas ni URLs de servicios en el código, el catálogo ni el HTML publicado. La app no hace ninguna llamada de red.

### 5.2 XSS / inyección
- Todo el contenido se renderiza con JSX (escapado automático). **No hay** `dangerouslySetInnerHTML`, `innerHTML` ni `eval`. Prueba con `<img src=x onerror=alert(1)>` como nombre: **no se inyectó**.
- El hash de URL usa `encodeURIComponent`, y el estado restaurado del historial se valida contra una lista blanca de pantallas y ambientes (`navigation.mjs`). Bien.
- Las fotos pasan por `createImageBitmap` + canvas → JPEG: no se guarda el archivo original (evita SVG/HTML disfrazados y elimina metadatos EXIF/GPS). Bien.
- **Falta** una *Content-Security-Policy*. Al ser un único HTML con script inline, usar `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-…'; style-src 'unsafe-inline'; img-src blob: data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'">` (el hash lo puede calcular el build).

### 5.3 Datos que la app guarda hoy

| Dato | Dónde | Sensibilidad | Recomendación |
|---|---|---|---|
| Nombre del ocupante | `localStorage` texto plano | Personal | **No guardar nombres reales**: usar alias ("Persona 1", "Abuela"). Es lo único que hace falta para el cálculo. |
| Edad | `localStorage` | Personal | Guardar **rango** (<5, 5–64, 65–74, 75+) en vez de edad exacta: el motor solo usa esos cortes. |
| Condiciones médicas (14) | `localStorage` | **Sensible (salud)** — Ley 25.326 art. 2/7; Play "Health" | Consentimiento expreso; cifrar en reposo; mostrar para qué se usa; borrado individual. |
| Respuestas del checklist (vulnerabilidades de la casa: armas, falta de cerco de piscina, CO, etc.) | `localStorage` + IndexedDB | Alta (seguridad física del hogar) | Cifrar; no exportar sin protección. |
| Fotos del interior | IndexedDB (Blob) | Alta | Ya se elimina EXIF (bien). Aviso ya presente "evitá caras, número de casa". Cifrar; política de retención. |
| Notas libres, acciones correctivas, nota de visita | IndexedDB | Variable (pueden contener dirección/nombres) | Aviso en el campo: "no escribas direcciones ni nombres". |
| Fecha/hora, clima, luz | IndexedDB | Baja | — |
| **Dirección** | No se pide | — | **Mantenerlo así.** |

Riesgos operativos:
- **Sin cifrado**: cualquiera con acceso al navegador/teléfono (o una extensión) lee todo.
- **Sin borrado selectivo** (solo "Reiniciar caso" total).
- **Sin exportación/backup** → pérdida total si se limpia el navegador. Llamar a `navigator.storage.persist()` y ofrecer exportar a archivo cifrado.
- **Sin separación por cliente**: si se inspecciona una segunda casa sin reiniciar, se mezclan datos.
- El repositorio contiene un Excel con hoja "Ficha de Hogar" y una guía con caso ficticio; el README pide repositorio privado. **No pude verificar la visibilidad del repo** desde este entorno; si es público, revisar que ningún archivo tenga datos reales (el `.gitignore` ya excluye `casos_reales/` y `*.real.xlsx`, bien).

### 5.4 Qué debe decir la Política de Privacidad (obligatoria en Play)
1. Responsable (persona/entidad, contacto, CUIT si aplica).
2. Qué datos se recolectan (tabla 5.3) y **que se almacenan solo en el dispositivo** (si se mantiene sin backend).
3. Finalidad: cálculo del índice de riesgo; no se usan para publicidad ni se comparten.
4. Datos de salud: base legal = consentimiento expreso; cómo revocarlo.
5. Fotos: cómo se procesan (sin metadatos), recomendación de no capturar personas.
6. Retención y borrado (botón "Borrar caso" / "Borrar persona"); qué pasa al desinstalar.
7. Derechos ARCO (acceso, rectificación, supresión) — Ley 25.326 y AAIP.
8. Menores: la app la usa un profesional, no está dirigida a niños, pero procesa datos de menores (edad) con consentimiento del adulto responsable.
9. Descargo: la app **no reemplaza** la evaluación de un profesional matriculado (estructura, gas, electricidad) ni determina obligaciones legales.

---

## 6. Preparación para PWA

Estado actual: **no es PWA**. No hay `manifest`, service worker, íconos, `theme-color` ni `apple-touch-icon`. El HTML solo tiene `charset` y `viewport` (correcto: `width=device-width, initial-scale=1, viewport-fit=cover`).

| Requisito | Hoy | Qué hacer |
|---|---|---|
| `manifest.webmanifest` | ❌ | Ver ejemplo abajo |
| Íconos 192×192 y 512×512 (+ *maskable*) | ❌ | Diseñar ícono; exportar `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (zona segura 80 %) |
| `display: standalone` | ❌ | En manifest |
| `theme_color` / `background_color` | ❌ | `#16324F` / `#F5F3EE` + `<meta name="theme-color">` (con variante `media="(prefers-color-scheme: dark)"`) |
| `start_url` / `scope` | ❌ | `"./"` y `"./"` (o `"./?source=pwa"`) |
| Service Worker | ❌ | *Cache-first* del `index.html` + íconos; versión de caché ligada a `catalogVersion` + versión de app; pantalla "Hay una actualización, recargar" |
| HTTPS | Sin hosting definido | GitHub Pages, Cloudflare Pages o Netlify (todos con HTTPS gratis) |
| iOS | ❌ | `<link rel="apple-touch-icon" href="icon-180.png">`, `<meta name="apple-mobile-web-app-capable" content="yes">`, `apple-mobile-web-app-status-bar-style`, *splash* opcional |
| Almacenamiento persistente | ❌ | `navigator.storage.persist()` al iniciar y mostrar estado |
| Build | HTML único 1,54 MB con React **de desarrollo** | En `build_app.mjs`: `minify: true`, `define: {'process.env.NODE_ENV': '"production"'}`. Medido: el JS baja a ≈ 355 KB + react-dom ≈ 130 KB. Separar `index.html`, `app.[hash].js`, `catalog.[hash].json` para que el SW cachee por versión. Quitar campos no usados del catálogo embebido. |

Ejemplo de manifest:

```json
{
  "name": "Casa Segura — Inspección de riesgos",
  "short_name": "Casa Segura",
  "description": "Checklist de inspección domiciliaria y cálculo del ICS.",
  "lang": "es-AR",
  "start_url": "./",
  "scope": "./",
  "display": "standalone",
  "orientation": "portrait",
  "theme_color": "#16324F",
  "background_color": "#F5F3EE",
  "icons": [
    { "src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

Lo bueno: como la app **no hace ninguna llamada de red**, el service worker es trivial y la app queda 100 % offline (ideal para sótanos, áticos y zonas sin señal).

---

## 7. Hoja de ruta hacia Google Play Store

### 7.1 Estrategia recomendada: **PWA primero → Capacitor**

| Criterio | TWA (Bubblewrap) | **Capacitor** | Reescribir (Kotlin/Flutter/RN) |
|---|---|---|---|
| Reutiliza el código actual | 100 % | ~100 % (la SPA se copia tal cual) | 0–30 % |
| Necesita hosting web | **Sí** (+ `assetlinks.json`) | No | No |
| Dónde viven los datos | En el almacenamiento de **Chrome** (se borra si el usuario limpia Chrome) | En el **WebView propio de la app** (sobrevive a limpiar Chrome) | Nativo |
| Datos de salud salen del teléfono | No, pero se sirve desde un dominio | No, ni siquiera hay dominio | — |
| Exportar/compartir PDF o backup | Web Share API limitada | Plugins `Filesystem` + `Share` | Nativo |
| Botón Atrás de Android | Lo maneja Chrome vía `history` (ya funciona) | Plugin `@capacitor/app` → `backButton` → `history.back()` | Nativo |
| Cámara | `<input capture>` (ya funciona) | Igual, u opcional `@capacitor/camera` | Nativo |
| Cifrado en reposo | No hay API estándar | Plugins de almacenamiento seguro / SQLite cifrado | Nativo |
| Actualizaciones | Instantáneas (cambiás la web) | Nueva versión en Play (o *live update*) | Nueva versión en Play |
| Esfuerzo | Bajo | Bajo-medio | Alto |

**Recomendación: Capacitor**, porque esta app es *offline-first*, maneja datos de salud y fotos que no deben depender del almacenamiento de Chrome, y su próxima necesidad real (roadmap) es **exportar informe PDF y hacer backup**, que en Capacitor son plugins oficiales. La PWA se hace igual en la Fase 2 porque es útil por sí misma (iPhone, PC) y valida el modo offline. **TWA** sería la opción si se prioriza actualizar sin pasar por la tienda y se acepta depender de Chrome. **No reescribir**: el motor y el catálogo son el activo más valioso y ya están probados.

### 7.2 Checklist de tienda y técnico

**Cuenta y proceso**
- [ ] Cuenta de desarrollador de Google Play (pago único) — decidir si es **personal u organización** (organización requiere D-U-N-S; personal exige verificación de identidad).
- [ ] Cuentas personales nuevas: **prueba cerrada con al menos 12 testers durante 14 días** antes de poder publicar en producción (verificar la regla vigente al momento de crear la cuenta). El piloto de campo sirve para esto.
- [ ] Nombre de la app y uso de "®": el propio backlog marca **confirmar el registro de marca** antes de usarlo; Play rechaza marcas que no se pueden acreditar.

**Fichas y formularios en Play Console**
- [ ] **Política de Privacidad** publicada en una URL pública (§5.4) y enlazada también *dentro* de la app.
- [ ] **Data Safety**: declarar "Información de salud", "Fotos", "Nombre" (o nada si se pasa a alias), "Datos almacenados solo en el dispositivo / no compartidos / cifrados (si aplica) / el usuario puede pedir el borrado".
- [ ] **Declaración de apps de salud** (Health apps declaration).
- [ ] Clasificación de contenido (cuestionario IARC). Ojo: el catálogo menciona armas y autolesión en el backlog; responder con precisión.
- [ ] Público objetivo: **adultos / profesionales** (no "familias con niños", para no entrar en la política de Familias).
- [ ] Capturas de teléfono (mín. 2), ícono 512×512, gráfico de funciones 1024×500, descripción corta (80 caracteres) y larga.
- [ ] Acceso a la app para el revisor: si hay pantalla de consentimiento, explicar en "Instrucciones de acceso".

**Técnicos (Android)**
- [ ] `targetSdkVersion` al nivel que Play exija en la fecha de envío (en 2025 era API 35; verificar el vigente).
- [ ] Formato **AAB** firmado; **Play App Signing** activado; guardar la *upload key* fuera de la PC (gestor de contraseñas + copia).
- [ ] `applicationId` definitivo (p. ej. `ar.com.casasegura.inspector`) — no se puede cambiar después.
- [ ] **Íconos adaptativos** (foreground + background, 108 dp, zona segura 66 dp) + ícono monocromo (Android 13+).
- [ ] *Splash screen* (Android 12+ API).
- [ ] **Permisos mínimos**: ninguno para cámara si se usa `<input capture>` (abre la app de cámara del sistema); `CAMERA` solo si se usa el plugin. **No** pedir ubicación, contactos ni almacenamiento.
- [ ] Botón Atrás: en la raíz (Home) debe **salir** de la app o pedir confirmación; en el resto, `history.back()`. Hoy `navigation.mjs` ya mantiene la pila: conectar al evento `backButton`.
- [ ] Edge-to-edge (Android 15 lo fuerza): ya se usan `safe-area-inset`, validar barra de navegación inferior.
- [ ] Probar en un Android de gama baja (2-3 GB RAM): 562 ítems + fotos en IndexedDB.

**Legal / producto**
- [ ] **Pantalla de primer uso** con descargo: "Casa Segura es una herramienta de apoyo para la inspección. No sustituye la evaluación de profesionales matriculados (gasista, electricista, ingeniero/a estructural), no certifica la seguridad de la vivienda ni determina obligaciones legales. Ante una Condición Crítica Inmediata, advertí a los ocupantes en el momento." + casilla de aceptación.
- [ ] Consentimiento del hogar para registrar datos de salud y fotos (en la app: casilla "El hogar dio su consentimiento", con fecha).
- [ ] El texto "Prototipo de campo" y "no reemplaza la base en Excel" debe cambiar en la versión de tienda.
- [ ] Registro de software ante la DNDA y consulta sobre autoría del código asistido (ya está en el backlog).

---

## 8. Plan de acción priorizado

### Fase 1 — Quick wins críticos (lógica, datos, seguridad) · ≈ 1–2 semanas

| # | Tarea | Resuelve | Esfuerzo |
|---|---|---|---|
| 1.1 | **Error Boundary** global con pantalla "Algo salió mal · Volver al inicio · Exportar datos" | L1 | S |
| 1.2 | Validar edad en el formulario (`min=0`, `max=120`, entero; mensaje si es inválida) y envolver `calculateAppInspection` en `try/catch` que muestre el error en vez de romper | L1, L15 | S |
| 1.3 | Quitar el *fallback* `{clima:'seco', momento:'dia'}`: la visita nueva arranca vacía | L4 | XS |
| 1.4 | Alerta modal al marcar "Hay peligro" en ítem CCI ("Advertí a los ocupantes ahora") + chip visible | L5, U9 | S |
| 1.5 | Arreglar chip "niño <5" con edad vacía; permitir **eliminar ocupante**; aviso si falta el nombre | L7, L8, L15 | S |
| 1.6 | "Movilidad reducida": decidir con la autora si debe mapear también a CAÍDA (y con qué factor) o renombrar la casilla a "Movilidad reducida (solo riesgo de ahogamiento)" | L3 | XS (código) + decisión metodológica |
| 1.7 | Botón por ambiente **"Este ambiente no existe en la vivienda"** (marca todos sus ítems N/C de una vez, reversible) | L6 | S |
| 1.8 | Mostrar los ítems **ABIERTO** (campo libre + PB/riesgo a definir) o, si se posponen, documentarlo en pantalla | L2 | M |
| 1.9 | Build de producción: `minify` + `NODE_ENV=production` (1,54 MB → ~0,5 MB) | rendimiento | XS |
| 1.10 | Debounce de notas (≥400 ms) | L14 | XS |
| 1.11 | `navigator.storage.persist()` + **Exportar / Importar caso** (JSON con fotos, opcionalmente cifrado con contraseña) | pérdida de datos | M |
| 1.12 | Privacidad mínima: alias en vez de nombre, rango de edad, aviso en notas, pantalla de consentimiento + descargo | §5 | S–M |
| 1.13 | Limpieza: borrar `build_app.py`, `dist/test.html`, `typescript`; centralizar tonos/etiquetas en un módulo; umbrales, bindings, límites de fotos y textos en `config/app-config.json` versionado | §3.3 | S |
| 1.14 | Tests nuevos para: edad inválida, edad vacía, binding de "movilidad reducida", visita nueva sin defaults | regresión | S |

### Fase 2 — Mobile-first y PWA · ≈ 2–3 semanas

| # | Tarea | Resuelve |
|---|---|---|
| 2.1 | Quitar `overflow: hidden` del raíz → cabecera fija real; botón Atrás 48×48 con `aria-label` | U1, U2 |
| 2.2 | Raíz a pantalla completa en móvil; barra de navegación inferior; layout 2 columnas en tablet | §4.3 |
| 2.3 | Checklist compacto: nota/fotos/acción en desplegable; barra de progreso; "Siguiente ambiente" | U6, U7 |
| 2.4 | Tokens de color con contraste AA (claro y oscuro); textos ≥12 px; `div onClick` → `button` | U3, U4, U5 |
| 2.5 | Etiquetas "No aplica" / "No se pudo ver"; mensajes de error humanos; *skeleton* de carga; "Reiniciar" a Ajustes | U8, U11–U13 |
| 2.6 | Fuentes locales WOFF2 o `system-ui` | U10 |
| 2.7 | Separar el build en `index.html` + JS/JSON con hash; CSP con hash del script | §5.2, §6 |
| 2.8 | `manifest.webmanifest`, íconos (192/512/maskable/180 iOS), `theme-color`, metas iOS | §6 |
| 2.9 | Service worker *cache-first* con versión = app + catálogo; aviso de actualización | §6 |
| 2.10 | Publicar en hosting HTTPS (GitHub Pages / Cloudflare Pages) con deploy automático desde `main` | §6 |
| 2.11 | Auditoría Lighthouse (PWA, accesibilidad ≥ 90) y prueba en Android real de gama baja + iPhone | QA |
| 2.12 | Pasar respuestas a una sola fuente (IndexedDB) indexada por `item.id`; migración automática desde `localStorage` | L12, L13 |

### Fase 3 — Publicación Android · ≈ 2–4 semanas (+14 días de prueba cerrada si la cuenta es personal nueva)

| # | Tarea |
|---|---|
| 3.1 | Crear proyecto **Capacitor** apuntando al build de Fase 2; definir `applicationId`, nombre, versión |
| 3.2 | Íconos adaptativos + monocromo, *splash* Android 12+, edge-to-edge |
| 3.3 | Botón Atrás nativo (`@capacitor/app`) conectado a `navigation.mjs`; en Home, salir con confirmación |
| 3.4 | Exportar informe/backup con `@capacitor/filesystem` + `@capacitor/share`; (opcional) almacenamiento cifrado |
| 3.5 | Generar *upload key*, activar Play App Signing, compilar **AAB** con `targetSdk` vigente |
| 3.6 | Publicar Política de Privacidad (URL) y enlazarla en la app |
| 3.7 | Completar en Play Console: Data Safety, Health apps declaration, clasificación de contenido, público objetivo, ficha de tienda |
| 3.8 | **Prueba cerrada** con el piloto (≥12 testers, 14 días si aplica); recoger fallos con un formulario |
| 3.9 | Producción con lanzamiento escalonado (10 % → 50 % → 100 %) |
| 3.10 | Plan de mantenimiento: cada cambio de catálogo = nueva `catalogVersion` + nueva versión de app; CHANGELOG |

---

### Anexo A — Evidencia de las pruebas

- `npx vitest run` → **8 archivos, 50 tests OK, 1 omitido**.
- `npm run build` → genera un HTML idéntico al commiteado (el build es reproducible).
- Edad `-5` → `pageerror: "La edad debe ser un número no negativo."` ×2, `body` vacío; tras recargar, la Home carga pero Lista/Resumen vuelven a fallar.
- Instalación limpia → `select` de visita = `['seco', 'día']`.
- Checklist "Cocina" a 360 px → alto del documento 9107 px; cabecera sticky en `top = -2999` tras desplazar 3000 px.
- Nombre `<img src=x onerror=alert(1)>` → 0 elementos `img[src=x]` en el DOM.
- Contrastes calculados con la fórmula WCAG 2.x (ver §4.2 U4).
