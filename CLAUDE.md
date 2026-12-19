# Casa Segura® — memoria del proyecto

Reglas del proyecto y de la metodología (BC-ICS congelada, PB, MV, CCI, datos ficticios): **`casa-segura/AGENTS.md`**. Leelo antes de tocar cálculo, catálogo o Excel.

## Contexto
- Autora: Fabiana Mosqueda, técnica en Higiene y Seguridad; no programa. Quien pide los cambios trabaja con ella. Explicá en lenguaje llano qué cambió y qué tiene que revisar ella.
- **Límite de autoría:** la rama `autora/v2.6` (commit `c154ac9`) es la última versión hecha por la autora y su punto de vuelta atrás. Se conserva tal cual, sin commits nuevos.
- **Estado:** v2.7 (auditoría técnica + mejoras) está en `main`, aprobada por la autora. Todavía no está publicada: la autora la importa en Vercel (`vercel.json` en la raíz, sin configuración extra). El repositorio es público; pasarlo a privado es decisión de ella.
- **Decisiones de metodología provisorias** (v2.7, ver `CHANGELOG.md`): silla de ruedas = N/D; los factores N/D no cuentan para el techo 2.0 de combinación; «Movilidad reducida» usa el factor de trastorno de la marcha para caídas; los ítems ABIERTO quedan para la v2. Esperan confirmación de la autora: tratalas como provisorias.

## Documentos
- `casa-segura/docs/REVISION-AUTORA.md`: guía para la autora (cómo publicar, qué cambió, qué revisar). Actualizala cuando cambie algo que ella ve o tiene que revisar.
- `casa-segura/docs/BACKLOG-v2.md` y `casa-segura/docs/ROADMAP.md`: pendientes para v2/v3, incluidos los técnicos que quedaron de la auditoría.
- `casa-segura/docs/auditoria/Auditoria_Casa_Segura_SDD.md`: diagnóstico inicial y plan por fases (incluye la ruta a Google Play).

## Gotchas del código (`casa-segura/`)
- Toda la UI está en `app/CasaSeguraApp.jsx`, con estilos en línea. Los colores se declaran como `const NOMBRE = '#hex'` y se registran en `COLOR_NAMES` de `tools/build_app.mjs`, que los reemplaza por variables CSS. Así funciona el tema: oscuro por defecto, claro con `data-theme="light"`, impresión siempre en claro. Un color que no esté en esa lista no cambia con el tema. Los fondos con texto blanco usan `SOLID_*`.
- Las reglas viven en módulos puros con pruebas (`app/*.mjs` + `*.test.mjs`, `engine/ics-engine.mjs`). Una regla nueva va ahí con su prueba, y el JSX solo la usa. Inspección asistida: `app/guided.mjs`. Informe PDF: componente `Informe` (solo ambientes inspeccionados, impresión con `window.print()`).
- `npm run build` genera `app/CasaSeguraApp.html` (versionado: recompilalo y commitealo junto con el JSX) y `dist/` (PWA, no versionado). `__PWA__` define si se registra el service worker.
- Catálogo: Excel → `data/` → `catalog/` (`npm run catalog:generate`); las pruebas exigen que coincidan. Para editar el Excel se usa LibreOffice headless con Python UNO: recalcular y comparar celdas antes y después. Los resultados del libro cambian solo por decisión de la autora.
- Persistencia: `localStorage` (`cs-ocupantes`, `cs-respuestas`, `cs-navigation`, `cs-tema`, `cs-modo`, `cs-guia`, …) + IndexedDB `casa-segura-inspection`. Una clave nueva que guarde datos del caso se suma a la lista que borra «Reiniciar caso» (las preferencias del dispositivo, como el tema, se conservan).

## Antes de dar algo por terminado
1. Desde `casa-segura/`: `npm test`, `npm run build`, `npm run catalog:validate`, `npm run dashboard:verify`.
2. Probalo en el navegador (Playwright, 360 px) sirviendo `dist/` por http; el service worker no funciona en `file://`. Las capturas van fuera del repositorio.
3. Entrada en `CHANGELOG.md` y en la guía de la autora; un commit por tema. Los hitos se marcan con ramas: desde el entorno remoto no se pueden subir etiquetas.
