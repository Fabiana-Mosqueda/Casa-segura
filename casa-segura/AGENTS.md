# Contexto para agentes de código (Codex u otros)

Proyecto: Casa Segura® — inspección domiciliaria de riesgos. Autora: técnica en Higiene y Seguridad (Mendoza, Argentina, zona sísmica 4). Idioma de trabajo: **español rioplatense**.

## Reglas que NO se rompen
1. **BC-ICS v1 está congelada**: no agregar/quitar columnas ni cambiar la fórmula. Mejoras = nueva versión (v2), documentada en `CHANGELOG.md`.
2. **PB** mide solo la severidad de la consecuencia (escala 1–5). Probabilidad y vulnerabilidad se tratan aparte (MV y reglas).
3. **CCI** es un veto independiente de la suma. No convertirlo en un número.
4. **MV**: se aplica el máximo entre los ocupantes expuestos (no promedio, no suma). La evidencia científica respalda el fenómeno; **el valor numérico del MV es decisión metodológica propia**. No igualar un MV a un RR/OR de un paper. Donde no hay evidencia, se marca "insuficiente" (no inventar precisión).
5. Honestidad metodológica > completar la tabla.
6. Controles pendientes por diseño: completitud (sin ítems en blanco) y cobertura mínima por ambiente (umbral numérico aún sin fijar).

## Estado conocido
- La clasificación PB/CCI/Riesgo de la BC-ICS es una **preclasificación automática**; validar primero CCI=Sí, PB=5 y "General/Multirriesgo" (hoja de auditoría).
- El Dashboard de Excel todavía usa un proxy (No × 10); el ICS real (PB×MV) está en la app y en la guía.
- Umbrales de semáforo de la app (0 / ≤20 / >20) son provisionales.

## Cómo trabajar
- Datos canónicos: `data/`. Regenerar desde el Excel antes de tocar la app.
- Probar con el caso ficticio de `docs/`. Nunca usar datos reales de clientes.
## Arquitectura objetivo
Catálogo versionado → motor de cálculo único y puro → apps e informes que lo consumen.

## Reglas de IA
- La IA solo propone: nunca calcula el ICS ni cambia respuestas.
- Su salida se limita a códigos del catálogo o a «ítem abierto».
- Toda salida queda como sugerencia, con nivel de confianza y registro de quién la aceptó o rechazó.
- Lo no concluyente se marca N/O; nunca se convierte en «Sí».
- Los números del informe salen del motor de cálculo; la IA solo redacta sobre datos ya calculados.

## Propiedad intelectual
© 2026 Fabiana Mosqueda — Todos los derechos reservados · Ley 11.723
npm run build depende de Python (tools/build_app.py) y está fuera de uso hasta el Paso 3, donde se porta a Node. No instalar Python ni modificar el build antes.
