export const MAX_AGE = 120;

/** true si se cargó una edad (aunque sea inválida). */
export function hasAge(edad) {
  return edad !== '' && edad !== null && edad !== undefined;
}

/** Lista de problemas de un ocupante (vacía si está todo bien). */
export function occupantIssues(persona) {
  const issues = [];
  if (!String(persona?.nombre ?? '').trim()) issues.push('Escribí un nombre o alias.');
  if (hasAge(persona?.edad)) {
    const edad = Number(persona.edad);
    if (!Number.isInteger(edad) || edad < 0 || edad > MAX_AGE) issues.push(`La edad tiene que ser un número entero entre 0 y ${MAX_AGE}.`);
  }
  return issues;
}

/** Ocupantes guardados con datos que el motor rechazaría (p. ej. de versiones anteriores). */
export function invalidOccupants(ocupantes) {
  return (ocupantes || []).filter((persona) => occupantIssues(persona).length > 0);
}

/** Etiqueta del grupo de edad; coincide con los cortes del motor (5 / 65 / 75). */
export function ageGroupLabel(edad) {
  if (!hasAge(edad)) return null;
  const value = Number(edad);
  if (!Number.isFinite(value)) return null;
  if (value < 5) return 'niño <5';
  if (value >= 75) return '75+';
  if (value >= 65) return '65-74';
  return null;
}

/** Datos de visita para una inspección nueva: solo se precargan si había un dato legado real. */
export function initialVisit(legacyContext, now = new Date()) {
  const legacyLight = legacyContext?.momento === 'noche' ? 'noche' : legacyContext?.momento === 'dia' ? 'día' : '';
  return { startedAt: now.toISOString(), clima: legacyContext?.clima || '', luz: legacyLight, nota: '' };
}
