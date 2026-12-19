# Casa Segura® — Inspección técnica domiciliaria de riesgos (ICS)

Sistema para inspeccionar viviendas y priorizar peligros con el **Índice de Criticidad Sistémica (ICS)**.
Estado: **v2.7 — piloto de campo** (BC-ICS v1 congelada, MV v1.2). App instalable con informe en PDF.

## Estructura
- `excel/` — libro de trabajo (fuente de verdad hoy): BMPD (671 ítems, 23 ambientes), BC-ICS, MV, Ficha de Hogar, Dashboard.
- `data/` — exportación de la BC-ICS (`bc_ics.json/.csv`, 671 filas) y de los multiplicadores (`mv.json`). Generada desde el Excel.
- `app/` — prototipo web móvil (`CasaSeguraApp.jsx` es el código; `CasaSeguraApp.html` el build publicado).
- `catalog/` y `engine/` — catálogo versionado y motor puro que consume la app.
- `tools/build_app.mjs` — compila la app con esbuild (`npm install && npm run build`). Genera `app/CasaSeguraApp.html` (archivo único, se abre con doble clic) y `dist/` (app instalable que funciona sin conexión).

## Publicar (Vercel)
Importar el repositorio en https://vercel.com (Add New → Project → Import → Deploy) sin cambiar ninguna opción: el `vercel.json` de la raíz indica cómo construirla. Cada cambio en `main` se publica solo. Paso a paso en `docs/REVISION-AUTORA.md`.
- `docs/` — guía con caso ficticio, anexo de riesgo sísmico, metodología y roadmap.

## Modelo en una línea
`ICS del hallazgo = PB × MV`, suma por ambiente; cualquier hallazgo con **CCI = Sí** pasa el ambiente y la vivienda a Crítico sin sumar. Detalle en `docs/METODOLOGIA.md`.

## Privacidad
La Ficha de Hogar contiene datos de salud. **No subas casos reales** al repositorio (ver `.gitignore`). Usá repositorio privado.
