export const CASE_RESET_JOURNAL_KEY = 'cs-case-reset-pending';

export async function completeCaseReset({ storage = globalThis.localStorage, accessibilityStore, inspectionStore, removeKeys, freshVisit }) {
  if (!storage || !accessibilityStore || !inspectionStore || !Array.isArray(removeKeys) || !freshVisit) throw new Error('Faltan datos para completar el reinicio.');
  await accessibilityStore.clearAll();
  await inspectionStore.clearAll();
  await inspectionStore.saveVisit(freshVisit);
  for (const key of removeKeys) storage.removeItem(key);
  storage.removeItem(CASE_RESET_JOURNAL_KEY);
}

export async function beginCaseReset(options) {
  const { storage = globalThis.localStorage, freshVisit } = options;
  if (!storage || !freshVisit) throw new Error('No se pudo registrar el reinicio pendiente.');
  storage.setItem(CASE_RESET_JOURNAL_KEY, JSON.stringify({ startedAt: new Date().toISOString() }));
  try { await completeCaseReset({ ...options, storage }); }
  catch (error) { throw new Error(`El reinicio quedó parcialmente aplicado y pendiente de recuperación; no se confirma como completo: ${error.message || error}`); }
}

export async function recoverPendingCaseReset(options) {
  const { storage = globalThis.localStorage } = options;
  if (!storage) throw new Error('No se pudo revisar el estado del reinicio pendiente.');
  if (!storage.getItem(CASE_RESET_JOURNAL_KEY)) return false;
  try { await completeCaseReset({ ...options, storage }); return true; }
  catch (error) { throw new Error(`El reinicio sigue pendiente; al reabrir se intentará completar de nuevo: ${error.message || error}`); }
}
