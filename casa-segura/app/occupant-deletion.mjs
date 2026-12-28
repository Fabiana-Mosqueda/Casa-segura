export const OCCUPANT_DELETE_JOURNAL_KEY = 'cs-occupant-delete-pending';
const OCCUPANTS_KEY = 'cs-ocupantes';
const DEFAULT_CASE_ID = 'principal';

function readOccupants(storage, fallback = []) {
  const raw = storage.getItem(OCCUPANTS_KEY);
  if (raw == null) return fallback;
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('La lista de ocupantes guardada no es válida.');
  return parsed;
}

async function finishDeletion({ personId, storage, store, fallbackOccupants = [] }) {
  await store.deleteAssessment(DEFAULT_CASE_ID, personId);
  const current = readOccupants(storage, fallbackOccupants);
  const next = current.filter((person) => String(person.id) !== String(personId));
  storage.setItem(OCCUPANTS_KEY, JSON.stringify(next));
  storage.removeItem(OCCUPANT_DELETE_JOURNAL_KEY);
  return next;
}

export async function deleteOccupantAndAccessibility({ personId, occupants, storage = globalThis.localStorage, store }) {
  if (!personId || !Array.isArray(occupants) || !storage || !store) throw new Error('No se pudo preparar el borrado de la persona y su evaluación.');
  // Flush the current list before journaling so recovery retains any recent edits.
  storage.setItem(OCCUPANTS_KEY, JSON.stringify(occupants));
  storage.setItem(OCCUPANT_DELETE_JOURNAL_KEY, JSON.stringify({ personId: String(personId), startedAt: new Date().toISOString() }));
  try {
    return await finishDeletion({ personId: String(personId), storage, store, fallbackOccupants: occupants });
  } catch (error) {
    throw new Error(`La eliminación quedó pendiente de recuperación y no se confirmó como completa: ${error.message || error}`);
  }
}

export async function recoverPendingOccupantDeletion({ storage = globalThis.localStorage, store }) {
  if (!storage || !store) throw new Error('No se pudo recuperar la eliminación pendiente.');
  const raw = storage.getItem(OCCUPANT_DELETE_JOURNAL_KEY);
  if (!raw) return null;
  let journal;
  try { journal = JSON.parse(raw); } catch { throw new Error('El registro de eliminación pendiente está dañado; no se borraron más datos.'); }
  if (!journal?.personId) throw new Error('El registro de eliminación pendiente no identifica a la persona.');
  try { return await finishDeletion({ personId: String(journal.personId), storage, store }); }
  catch (error) { throw new Error(`La eliminación sigue pendiente; los datos no se consideran borrados por completo: ${error.message || error}`); }
}
