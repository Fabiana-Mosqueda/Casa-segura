# Guía para la autora — qué cambió, cómo publicarla y qué revisar

Este documento explica, sin tecnicismos, qué se cambió en Casa Segura®, cómo publicarla para usarla en el celular, qué conviene que revises y cómo volver atrás si algo no te convence.

Los cambios ya están en `main` (los aprobaste). Tu versión anterior sigue guardada aparte y se puede recuperar en cualquier momento (punto 5).

---

## 1. Dónde está cada cosa

| Rama (versión) | Qué contiene |
|---|---|
| `main` | **La versión actual**, con todos los cambios. Es la que se publica. |
| `autora/v2.6` | **Tu versión anterior**, tal cual la dejaste (commit `c154ac9`). No se toca. |
| `claude/fase-1-criticos` y `claude/fase-2-mobile-pwa` | Registro de cada etapa del trabajo. |

Ver todos los cambios juntos, comparados con tu versión:
https://github.com/Fabiana-Mosqueda/Casa-segura/compare/autora/v2.6...main

El detalle de cada cambio está en `CHANGELOG.md` (sección v2.7).

---

## 2. Publicarla en Vercel (una sola vez, unos 5 minutos)

Es la forma de usarla como app real: instalada en el celular y funcionando sin señal. Es gratis.

1. Entrá a https://vercel.com y tocá **Sign Up** (o *Log In*) → **Continue with GitHub**, con la cuenta dueña del repositorio.
2. Tocá **Add New… → Project**.
3. Buscá **Casa-segura** y tocá **Import**. Si no aparece, tocá «Adjust GitHub App Permissions» y dale acceso a ese repositorio.
4. **No cambies nada** en la pantalla de configuración: el archivo `vercel.json` del repositorio ya le dice a Vercel cómo armar la app. Tocá **Deploy**.
5. En uno o dos minutos aparece «Congratulations!» y una dirección del estilo `casa-segura-xxxx.vercel.app`. **Esa es la dirección de tu app.**

Después de eso, **cada cambio que se suba a `main` se publica solo** en esa misma dirección. Las personas que ya la tienen instalada ven el aviso «Hay una versión nueva» y la actualizan con un toque, sin perder datos.

Opcional: en el proyecto de Vercel, **Settings → Domains** permite elegir un nombre más prolijo (por ejemplo `casasegura.vercel.app`, si está libre) o usar un dominio propio.

### Instalarla en el celular
- **Android (Chrome):** abrí la dirección → menú ⋮ → **Instalar app** (o «Agregar a la pantalla principal»).
- **iPhone (Safari):** abrí la dirección → botón Compartir → **Agregar a inicio**. En iPhone tiene que ser Safari.

**Probar sin señal:** abrila una vez con internet, cerrala, poné el celular en modo avión y abrila desde el ícono. Tiene que funcionar igual.

### Verla en la computadora sin publicar
Abrí la Terminal y pegá:

```bash
curl -L -o ~/Desktop/CasaSeguraApp.html https://raw.githubusercontent.com/Fabiana-Mosqueda/Casa-segura/main/casa-segura/app/CasaSeguraApp.html && open -a "Google Chrome" ~/Desktop/CasaSeguraApp.html
```

Ese archivo funciona completo, pero no se instala ni anda sin señal (los navegadores solo lo permiten en una página publicada).

---

## 3. Qué se cambió

### Errores críticos y metodología
- Una edad inválida ya no deja la app en blanco.
- Ocupantes: se pueden eliminar; aviso si falta el nombre; sugerencia de usar alias.
- Una visita nueva ya no arranca con «Seco / Día» precargados.
- Alerta inmediata al marcar «Hay peligro» en un ítem **CCI**, y chip «⚠ CRÍTICO INMEDIATO» en esos ítems.
- Las notas se guardan al dejar de escribir y al salir de la pantalla.
- Copia de seguridad del caso completo (con fotos) en un archivo.
- Aviso de uso en el primer ingreso (**texto en borrador**).
- Cuatro decisiones de metodología (punto 4.1).

### Uso en el celular
- Cabecera fija con botón Volver grande y progreso del ambiente; barra inferior Inicio · Ocupantes · Ambientes · Resumen, con íconos propios.
- Checklist corto: pregunta y cuatro botones grandes; nota, fotos y acciones se abren solas al marcar «Hay peligro». Botón «Siguiente ambiente».
- Colores de estado legibles al sol (contraste WCAG AA) y textos de 12 px como mínimo.
- **Modo oscuro por defecto**, con un botón (sol/luna) en Inicio para pasar a modo claro; la elección queda guardada en ese celular. También está en Inicio → Ajustes y datos.
- App instalable que funciona sin señal y avisa cuando hay una versión nueva.

### Inicio, ambientes e informe
- **Dos formas de trabajar:** al empezar, Inicio pregunta «¿Cómo querés hacer la inspección?».
  - **Inspección asistida:** 3 pasos (ocupantes → ambientes → informe). Elegís **un ambiente** y lo respondés; al completarlo, la app pregunta **«¿Seguís con otro ambiente o terminás?»**. Podés hacer uno solo o varios. Una barra abajo muestra el **porcentaje de avance y cuánto falta**. La × de la barra pasa a modo manual.
  - **Elegir manualmente:** vas a cada sección cuando quieras, como antes.
  - El **informe muestra solo los ambientes inspeccionados** y aclara cuáles no se recorrieron en la visita.
- **Inicio más directo:** un botón grande indica el próximo paso («Empezar: cargar ocupantes», «Continuar: Cocina»…). Los datos de la visita quedan plegados.
- **Referencia del caso** (en Datos de la visita): un nombre corto sin datos personales, por ejemplo «Caso 012 — Barrio Norte». Aparece en el informe y en el nombre del PDF.
- **Elegir los ambientes de la vivienda:** en Ambientes → «Elegir», destildás los que no existen y la lista se acorta. Marca «No aplica» solo en lo que estaba sin responder (nunca borra un «Hay peligro»), y se deshace volviendo a tildar.
- Los ambientes no empezados dicen **«Sin empezar» en gris**, no «Incompleto» en ámbar.
- **Informe en PDF** (Inicio → Informe en PDF, o desde Resumen): con el nombre Casa Segura®, tu nombre como autora del método y el © al pie. Incluye resultado general, ocupantes, resultado por ambiente, peligros en orden de prioridad (con observaciones, acciones realizadas y fotos), avisos para evaluar en persona, lo que no se pudo ver, cómo leer el índice y espacio para firmas. Se elige si incluir fotos y si incluir condiciones de salud (por defecto **no** se incluyen). Siempre se imprime con colores claros, aunque la app esté en modo oscuro.
  - **Para guardarlo:** tocá «Guardar PDF o imprimir» y en el cuadro elegí **«Guardar como PDF»**. En iPhone: Compartir → Guardar en Archivos.

**No se tocó:** la BC-ICS v1, las PB, el veto CCI ni los umbrales del semáforo.

---

## 4. Qué conviene revisar

Marcá cada punto cuando lo revises.

### 4.1 Metodología (lo más importante)
- [ ] **Silla de ruedas = N/D «evaluar individualmente».** Factor de caída sin valor numérico, igual que cirugía cardíaca. *Fuente: Rice et al. 2015 (PMID 25354146).*
- [ ] **Los factores N/D no cuentan para el techo de combinación (2.0).** Ejemplo: 78 años + silla de ruedas = MV 1.6.
- [ ] **«Movilidad reducida» también cuenta para caídas**, con el valor de «Parkinson u otro trastorno de la marcha» (1.8).
- [ ] **Los 22 ítems de «otro peligro» quedan para la v2** (`docs/BACKLOG-v2.md`).
- [ ] **Excel modificado:** fila 23 nueva en «MV - Multiplicadores» y 196 fórmulas de «ICS - Motor» (marcha **o** movilidad reducida). Abrilo en tu Excel y probá tu caso de siempre.

### 4.2 Textos
- [ ] **Aviso de uso del primer ingreso:** es un borrador; conviene que lo revise un abogado (Ley 25.326 de Protección de Datos Personales).
- [ ] **Texto final del informe** («Cómo leer este informe» y el descargo de responsabilidad).
- [ ] Etiquetas «Sin peligro / Hay peligro / No aplica / No se pudo ver».

### 4.3 Prueba en campo (con el caso ficticio `docs/Casa_Segura_Guia_Caso_Ficticio.docx`, nunca con datos reales)
- [ ] Instalala en el celular, elegí **Inspección asistida** y cargá los ocupantes del caso, incluido uno en silla de ruedas.
- [ ] Hacé **un solo ambiente**, terminá y revisá el informe; después probá «Sumar un ambiente».
- [ ] En Ambientes → «Elegir», destildá los que no existen en esa casa.
- [ ] Recorré dos o tres ambientes con «Siguiente ambiente». Marcá un ítem CCI y verificá la alerta.
- [ ] Sacá una foto desde un ítem y escribí una observación.
- [ ] Generá el **informe en PDF** y revisá que se entienda para el cliente.
- [ ] Compará el Resumen con tu Excel para el mismo caso.
- [ ] Modo avión: cerrá y abrí la app; tienen que estar todos los datos.
- [ ] Probá el modo claro y el oscuro, al sol.

### 4.4 Imagen
- [ ] Ícono de la app (`casa-segura/app/icons/icon.svg`; si querés otro, se cambia ese archivo y se regeneran los demás con `node tools/generate_icons.mjs`).

---

## 5. Volver atrás

- **Toda la versión anterior:** abrí la rama `autora/v2.6` en GitHub, o en la Terminal `git checkout autora/v2.6`. Siempre va a estar ahí.
- **Un cambio puntual:** cada commit cubre un solo tema; se deshace con `git revert <commit>`. Si no te sentís cómoda con la terminal, pedilo y lo hacemos.
- **En Vercel:** en **Deployments** está cada versión publicada; con «Promote to Production» se vuelve a una anterior en un toque.

---

## 6. Próximos pasos sugeridos
1. Ordenar cómo se guardan los datos en el dispositivo (un solo registro por ítem), para preparar varias inspecciones por dispositivo.
2. Varias inspecciones guardadas a la vez (hoy hay una sola en curso por dispositivo).
3. Ítems de «otro peligro» (v2).
4. Revisión legal del aviso y del informe antes de publicar en tiendas (Google Play).
