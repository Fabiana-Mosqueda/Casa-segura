# Changelog
## v2.7 (en preparación) — Fase 1 de la auditoría técnica
Sin cambios en BC-ICS v1, PB ni CCI. **MV pasa a v1.2** (catálogo 1.1.0) por un único factor nuevo, sin valor numérico:

- **MV v1.2 — nuevo factor de CAÍDA «Usuario de silla de ruedas (no deambula)» = N/D (evidencia insuficiente).** Se trata igual que «Cirugía cardíaca reciente»: el riesgo existe, pero ocurre en los traslados y no al caminar, y la evidencia (Rice et al. 2015, PMID 25354146) no permite fijar una magnitud. Se agregó en la hoja «MV - Multiplicadores» (fila 23) y se corrieron las referencias de «ICS - Motor»; recalculado en LibreOffice, el libro da resultados idénticos a la versión anterior. En la app: casilla nueva en Ocupantes y aviso «Evaluar individualmente» en el Resumen. *Pendiente de validación de la autora.*
- **«Movilidad reducida» ahora también cuenta para caídas:** usa el factor existente «Parkinson u otro trastorno de la marcha» (MV 1.8), sin agregar valores nuevos a la tabla, y conserva el de ahogamiento (1.4). Si se marcan las dos casillas, cuentan como un solo factor. Se aplicó igual en la app y en las fórmulas de «ICS - Motor» (196 condiciones: «trastorno de la marcha **o** movilidad reducida»). Verificado en LibreOffice: marcar solo movilidad reducida da exactamente lo mismo, en las 28 filas de caída, que marcar solo trastorno de la marcha.
- **Ítems de «otro peligro» (22 ABIERTOS): se dejan para la v2** (decisión v2.7). La app sigue sin mostrarlos; al final de cada checklist indica anotar esos peligros en la nota libre de la visita. Registrado en `docs/BACKLOG-v2.md`.
- **Motor — regla de combinación de caídas:** el techo 2.0 por «2 o más factores» ahora cuenta **solo factores con valor numérico**. Un factor N/D (silla de ruedas, cirugía cardíaca, antihipertensivos) no puede subir el MV. Ejemplo: 78 años en silla de ruedas = 1.6 (antes 2.0). El Excel no tiene columnas para factores N/D, así que su resultado no cambia.

> **Límite de autoría.** Todo lo anterior a esta versión es trabajo de la autora: termina en el commit `c154ac9`, que queda fijado en la rama `autora/v2.6` (no se le agregan commits). Desde acá los cambios vienen de la auditoría técnica, en la rama `claude/fase-1-criticos`, y no tocan `main` hasta que la autora los apruebe.
> Para volver a la versión de la autora: `git checkout autora/v2.6` (o abrir esa rama en GitHub). Para descartar un arreglo puntual: `git revert <commit>` (cada commit de la rama cubre un tema).
- Una edad inválida ya no deja la app en blanco: se valida al cargar (entero 0–120) y los datos viejos inválidos muestran un aviso con acceso a Ocupantes. Red de seguridad ante errores inesperados.
- Ocupantes: se pueden eliminar; aviso si falta el nombre; sugerencia de usar alias; ya no aparece "niño <5" cuando la edad está vacía.
- Datos de la visita: una inspección nueva ya no arranca con "Seco / Día" precargados.
- Al marcar "Hay peligro" en un ítem CCI aparece una alerta inmediata; los ítems CCI se identifican con un chip visible.
- Botón "Este ambiente no existe en la vivienda": marca N/C solo los ítems sin responder (reversible).
- Las notas se guardan al dejar de escribir y al salir de la pantalla, no en cada tecla.
- Copia de seguridad: descarga del caso completo (JSON con fotos) y pedido de almacenamiento persistente.
- Aviso de uso en el primer ingreso (texto en borrador, pendiente de revisión).
- Build de producción minificado (1,54 MB → 0,5 MB); se quitan `build_app.py`, `tsconfig.json`, `typescript` y la copia `dist/test.html`.

### Fase 2 — uso en el celular e instalación (rama `claude/fase-2-mobile-pwa`, sobre la Fase 1)
Sin cambios de metodología ni de cálculo: solo pantalla, navegación e instalación.
- **Diseño para celular:** la cabecera queda fija al desplazarse (antes se perdía), con botón Volver grande y el progreso del ambiente. Barra inferior con Inicio · Ocupantes · Ambientes · Resumen. En tablet o computadora la app se ve como una columna centrada.
- **Checklist más corto:** cada ítem muestra solo la pregunta y las cuatro respuestas (botones más altos, con ✓ en la elegida). Nota, fotos, detector de humo y acción correctiva quedan en «Nota, fotos y acciones», que se abre solo al marcar «Hay peligro». Botón «Siguiente ambiente» al final.
- **Lectura:** colores de estado más oscuros para cumplir contraste mínimo (WCAG AA) en sol y en pantalla chica; textos de al menos 12 px; fuentes del sistema (no se descarga nada); modo oscuro revisado. Etiquetas «No aplica» y «No se pudo ver» en lugar de «N/C» y «N/O». Los errores técnicos se muestran en lenguaje común.
- **App instalable (PWA):** `npm run build` genera además `dist/` para publicar en Vercel: se instala desde el navegador («Agregar a pantalla de inicio»), abre sin barra del navegador y **funciona sin señal** una vez abierta con conexión. Cuando se publica una versión nueva aparece el aviso «Hay una versión nueva» y se actualiza solo si la persona toca «Actualizar». Ícono nuevo en `app/icons/` (se regenera con `node tools/generate_icons.mjs`).
- **Seguridad de la versión publicada:** política de contenido (CSP) que solo permite código del propio sitio y cabeceras en `vercel.json`. El HTML suelto `app/CasaSeguraApp.html` sigue funcionando con doble clic, pero sin instalación ni modo sin conexión (los navegadores no lo permiten en archivos locales).

### Fase 3 — Inicio, ambientes, informe en PDF y tema (aprobada por la autora; pasa a `main`)
Sin cambios de metodología ni de cálculo.
- **Informe en PDF:** pantalla «Informe» con marca Casa Segura®, método ICS de Fabiana Mosqueda y © al pie. Incluye resultado general, ocupantes, resultado por ambiente, peligros en orden de prioridad (CCI primero, después por aporte PB × MV) con observaciones, acciones y fotos, avisos «evaluar en persona», ítems no vistos, guía de lectura y firmas. Las condiciones de salud no se incluyen salvo que se tilde la opción. Se guarda con «Guardar como PDF» del navegador, siempre en colores claros y tamaño A4.
- **Inicio más directo:** botón principal con el próximo paso; datos de la visita plegados; campo nuevo «Referencia del caso» (sin datos personales).
- **Elegir ambientes de la vivienda** desde la lista: destildar marca «No aplica» solo lo no respondido (misma regla que «Este ambiente no existe»); los ambientes que no existen quedan agrupados al final y «Siguiente ambiente» los saltea.
- **«Sin empezar»** (gris) para ambientes sin ninguna respuesta, en lugar de «Incompleto» (ámbar).
- **Íconos propios (SVG)** en la barra inferior y en Inicio, en lugar de emojis.
- **Modo oscuro por defecto** con botón sol/luna para pasar a claro; la elección queda guardada en el dispositivo.
- **Vercel sin configuración:** `vercel.json` pasa a la raíz del repositorio; al importar el proyecto no hay que cambiar ninguna opción.

### Inspección asistida
- Al empezar, Inicio ofrece **«Inspección asistida»** o **«Elegir manualmente»** (cada sección cuando se quiera). Se puede cambiar de modo en cualquier momento; queda guardado en el dispositivo y se reinicia con «Reiniciar caso».
- La asistida tiene 3 pasos: **ocupantes → ambientes → informe**. No hace falta recorrer toda la vivienda: se elige un ambiente y, al completarlo, la app pregunta **«¿Seguís con otro ambiente o terminás?»** («Otro ambiente» / «Terminar → informe»). Desde el informe se puede «Sumar un ambiente».
- Una barra sobre el menú inferior muestra el paso, el **porcentaje de avance y cuánto falta** (ocupantes 10 %, ambientes 70 % según los ítems respondidos de los ambientes elegidos, informe 20 %) y el botón del paso siguiente.
- **El informe cubre solo los ambientes inspeccionados** (uno o varios) y lista aparte los «no inspeccionados en esta visita», con la aclaración de que el resultado no corresponde a toda la vivienda. El estado de la vivienda del motor ya ignoraba los ambientes sin respuestas: el cálculo no cambia.
- Lógica en `app/guided.mjs` (función pura, con pruebas).

## v2.6 (piloto)
- Etiquetas de respuesta centradas en peligro y posibilidad de deshacer respuestas.
- ABIERTO no respondido queda fuera de la evaluación; respondido “No” requiere revisión y no suma al ICS.
- Dashboard con Total evaluable y cobertura coherentes; BC-ICS v1 permanece congelada.

## v2.5 (piloto)
- Dashboard reparado (COUNTIF) y checklist con índice por ambiente; BC-ICS v1 cargada y congelada (671 filas).
- MV v1.1 auditada contra literatura: rodilla 1.8→1.4; cirugía cardíaca y antihipertensivos sin valor (N/D); diabetes y embarazo incorporados.
- App web móvil (prototipo) y guía de uso con caso ficticio; anexo de riesgo sísmico (independiente).
