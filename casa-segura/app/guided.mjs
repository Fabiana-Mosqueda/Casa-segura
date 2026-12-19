/**
 * Inspección asistida: decide en qué paso está la persona y adónde llevarla.
 * Función pura (sin pantalla) para poder probarla. No cambia respuestas ni el cálculo del ICS.
 *
 * Flujo: ocupantes → ambientes (se elige uno; al completarlo, la persona decide si sigue con
 * otro o termina) → informe. No hace falta recorrer toda la vivienda.
 */
export const GUIDED_STEPS = [
  { key: 'ocupantes', title: 'Ocupantes', hint: 'Cargá quiénes viven en la casa: el índice depende de su vulnerabilidad.' },
  { key: 'recorrido', title: 'Ambientes', hint: 'Elegí un ambiente y respondé su checklist. Podés hacer uno solo o varios.' },
  { key: 'informe', title: 'Informe', hint: 'Generá el PDF para entregar.' },
];

/** Peso de cada paso en la barra de avance (suman 100). */
export const STEP_WEIGHTS = { ocupantes: 10, recorrido: 70, informe: 20 };

/**
 * @param {object} input
 * @param {number} input.occupantCount
 * @param {boolean} input.occupantsValid
 * @param {{recorridoTerminado?: boolean, informeVisto?: boolean}} input.guide
 * @param {{a: string, total: number, answered: number, missing: boolean}[]} input.environments  en orden de recorrido
 */
export function guidedState({ occupantCount, occupantsValid, guide = {}, environments = [] }) {
  const present = environments.filter((env) => !env.missing);
  const started = present.filter((env) => env.answered > 0);
  const inProgress = started.filter((env) => env.answered < env.total);
  const completed = started.filter((env) => env.answered >= env.total);
  const done = {
    ocupantes: occupantCount > 0 && occupantsValid,
    recorrido: Boolean(guide.recorridoTerminado) && started.length > 0,
    informe: Boolean(guide.informeVisto),
  };
  const steps = GUIDED_STEPS.map((step, index) => ({ ...step, number: index + 1, done: done[step.key] }));
  const current = steps.find((step) => !step.done) || null;
  // Avance (0–100). En el recorrido cuenta los ítems de los ambientes elegidos; llega al total
  // recién cuando la persona decide terminar.
  const startedItems = started.reduce((sum, env) => sum + env.total, 0);
  const answeredItems = started.reduce((sum, env) => sum + Math.min(env.answered, env.total), 0);
  const recorrido = done.recorrido ? 1 : (startedItems > 0 ? 0.9 * answeredItems / startedItems : 0);
  const percent = Math.round(STEP_WEIGHTS.ocupantes * Number(done.ocupantes) + STEP_WEIGHTS.recorrido * recorrido + STEP_WEIGHTS.informe * Number(done.informe));
  return {
    steps,
    current,
    finished: current === null,
    percent,
    /** Ambiente empezado y sin terminar, para retomarlo. */
    resumeEnvironment: inProgress[0]?.a || null,
    /** Ambientes que se pueden elegir: existen en la vivienda y no están completos. */
    availableEnvironments: present.filter((env) => env.answered < env.total).map((env) => env.a),
    inspectedEnvironments: started.map((env) => env.a),
    completedEnvironments: completed.map((env) => env.a),
    canFinish: started.length > 0,
    answeredItems,
    startedItems,
  };
}
