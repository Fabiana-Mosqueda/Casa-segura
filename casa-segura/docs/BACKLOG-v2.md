# Backlog v2 — hallazgos del piloto 1

Fuente: `HALLAZGOS-PILOTO-1.md` adjunto. Estos puntos quedan como propuestas y decisiones pendientes; no modifican BC-ICS v1, el motor ni el catálogo en esta rama.

## Diseño y alcance

- Definir plantas, ambientes existentes, espacios abiertos que se unen y ambientes repetibles con `idAmbienteInstancia` (Baño 1/2, Dormitorio 1/2/3).
- Definir perfiles de vivienda que sugieran N/C (gas, escaleras, pileta, menores, embarazo, mayores y mascotas) y su revisión manual.
- Evaluar modo rápido para ítems CCI, PB 4–5 y los aplicables a ocupantes.
- Definir el cierre por ambiente (sin hallazgos, con hallazgos o no recorrido), la cobertura y el tratamiento de ítems CCI sin revisar.
- Diseñar el informe PDF: alcance, limitaciones, prioridades, fotos, acciones, responsable, plazo, ambientes no recorridos y firma. Validar el texto de acciones antes de usarlo.
- Evaluar módulos optativos por perfil (recién nacido/lactante, embarazo y persona mayor) con fuentes reconocidas.
- El posible módulo de medios de autolesión requiere diseño aislado, sin diagnóstico ni nombre, fuera del informe familiar y revisión legal previa; no incluir multiplicadores.

- **Ítems de «otro peligro» (22 ABIERTOS, uno por ambiente):** decidido en v2.7 dejarlos para la v2. Diseñar cómo el inspector describe el peligro y cómo se le asigna PB, CCI y riesgo dominante (en campo o en revisión posterior). El motor ya los admite: un ABIERTO con «No» pone el ambiente en «Revisión requerida» y no suma al ICS. Mientras tanto, la app pide anotarlos en la nota libre de la visita.

## Contenido metodológico para revisión en v2

- Revisar PB de ventanas en planta alta con profesional competente.
- Definir criterios medibles para barandas y ventanas: altura, separación, escalabilidad y topes de apertura.
- Aclarar la aplicabilidad del protector de hornalla y el uso de N/C con nota de revisión.
- Definir cómo registrar pisos exteriores considerando lluvia/mojado y la condición al momento de la visita.
- Hasta que existan instancias repetibles, documentar el peor caso y cuál ambiente se observó.
- Revisar los ítems genéricos y los 29 candidatos de `Revision_items_ambiguos.xlsx`.

## Pendientes técnicos de la auditoría (v2.7)

Plan completo y diagnóstico en `docs/auditoria/Auditoria_Casa_Segura_SDD.md` (sección 8). Hecho: Fases 1 y 2, salvo lo de esta lista.

- **Importar un caso** desde el JSON que hoy se exporta (auditoría 1.11). Hoy solo se descarga; no hay restauración.
- **Consentimiento del hogar** para datos de salud y fotos: casilla con fecha en la visita (1.12).
- **Configuración versionada** (`config/app-config.json`): umbrales, vínculos de condiciones, límites de fotos y textos fuera del código (1.13).
- **Una sola fuente de datos** (2.12): hoy las respuestas viven en `localStorage` (`cs-respuestas`) y los registros (notas, fotos, acciones) en IndexedDB. Unificar en IndexedDB por `item.id`, con migración. Es la base para el punto siguiente.
- **Varias inspecciones por dispositivo**: hoy hay un solo caso en curso; «Reiniciar caso» lo borra.
- **Exposición por ocupante y ambiente**: la app asume que todos los ocupantes transitan todos los ambientes (`house-config.mjs` es el modelo previsto, todavía sin usar en la app).
- **Prueba en celulares reales** (Android de gama baja e iPhone) y auditoría Lighthouse (2.11).
- **Revisión legal** del aviso de primer uso y del texto del informe (descargo, Ley 25.326).
- **Repositorio público**: el README pide repositorio privado; decisión de la autora.
- **Google Play (auditoría Fase 3)**: Capacitor, íconos adaptativos, botón Atrás nativo, exportar con Filesystem/Share, AAB firmado, política de privacidad, Data Safety, prueba cerrada.

## Otros pendientes

- Confirmar con profesional correspondiente el uso del signo ® para la marca.
- Consultar sobre el registro del software ante DNDA y la autoría del código asistido.