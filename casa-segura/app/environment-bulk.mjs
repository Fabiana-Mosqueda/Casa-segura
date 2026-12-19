/**
 * "Este ambiente no existe en la vivienda": marca N/C solo los ítems sin responder.
 * Nunca pisa respuestas ya dadas (en particular los hallazgos "No" con acciones correctivas).
 * Devuelve { values, changed } donde changed son los códigos modificados.
 */
export function markMissingEnvironment(values = {}, codes = []) {
  const next = { ...values };
  const changed = [];
  for (const code of codes) {
    if (next[code] === undefined) { next[code] = 'N/C'; changed.push(code); }
  }
  return { values: next, changed };
}

/** Deshace lo anterior: quita todas las respuestas N/C del ambiente. */
export function clearNotApplicable(values = {}) {
  const next = {};
  const changed = [];
  for (const [code, answer] of Object.entries(values)) {
    if (answer === 'N/C') changed.push(Number(code)); else next[code] = answer;
  }
  return { values: next, changed };
}

export function allNotApplicable(values = {}, codes = []) {
  return codes.length > 0 && codes.every((code) => values[code] === 'N/C');
}
