/**
 * Inspección asistida: decide en qué paso está la persona y adónde llevarla.
 * Función pura (sin pantalla) para poder probarla. No cambia respuestas ni el cálculo del ICS.
 */
export const GUIDED_STEPS = [
  { key: 'ocupantes', title: 'Ocupantes', hint: 'Cargá quiénes viven en la casa: el índice depende de su vulnerabilidad.' },
  { key: 'ambientes', title: 'Ambientes de la casa', hint: 'Destildá los ambientes que no existen y confirmá.' },
  { key: 'recorrido', title: 'Recorrido', hint: 'Respondé el checklist ambiente por ambiente.' },
  { key: 'resumen', title: 'Resumen', hint: 'Revisá el resultado por ambiente y los avisos.' },
  { key: 'informe', title: 'Informe', hint: 'Generá el PDF para entregar.' },
];

/** Peso de cada paso en la barra de avance (suman 100). */
export const STEP_WEIGHTS = { ocupantes: 10, ambientes: 10, recorrido: 60, resumen: 10, informe: 10 };

/**
 * @param {object} input
 * @param {number} input.occupantCount
 * @param {boolean} input.occupantsValid
 * @param {{ambientesConfirmados?: boolean, resumenVisto?: boolean, informeVisto?: boolean}} input.guide
 * @param {{a: string, total: number, answered: number, missing: boolean}[]} input.environments  en orden de recorrido
 */
export function guidedState({ occupantCount, occupantsValid, guide = {}, environments = [] }) {
  const present = environments.filter((env) => !env.missing);
  const pending = present.filter((env) => env.answered < env.total);
  const done = {
    ocupantes: occupantCount > 0 && occupantsValid,
    ambientes: Boolean(guide.ambientesConfirmados),
    recorrido: present.length > 0 && pending.length === 0,
    resumen: Boolean(guide.resumenVisto),
    informe: Boolean(guide.informeVisto),
  };
  const steps = GUIDED_STEPS.map((step, index) => ({ ...step, number: index + 1, done: done[step.key] }));
  const current = steps.find((step) => !step.done) || null;
  // Primero el ambiente que quedó a medias; si no, el próximo sin empezar.
  const nextEnvironment = (pending.find((env) => env.answered > 0) || pending[0])?.a || null;
  const completedEnvironments = present.length - pending.length;
  // Avance total (0–100): el recorrido pesa más y avanza con cada ítem respondido.
  const totalItems = present.reduce((sum, env) => sum + env.total, 0);
  const answeredItems = present.reduce((sum, env) => sum + Math.min(env.answered, env.total), 0);
  const recorrido = done.recorrido ? 1 : (done.ambientes && totalItems > 0 ? answeredItems / totalItems : 0);
  const percent = Math.round(
    STEP_WEIGHTS.ocupantes * Number(done.ocupantes) + STEP_WEIGHTS.ambientes * Number(done.ambientes)
    + STEP_WEIGHTS.recorrido * recorrido + STEP_WEIGHTS.resumen * Number(done.resumen) + STEP_WEIGHTS.informe * Number(done.informe));
  return { steps, current, finished: current === null, nextEnvironment, presentCount: present.length, completedEnvironments, percent, answeredItems, totalItems };
}
