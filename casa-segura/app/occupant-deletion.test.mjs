import { describe, expect, it } from 'vitest';
import { deleteOccupantAndAccessibility, recoverPendingOccupantDeletion, OCCUPANT_DELETE_JOURNAL_KEY } from './occupant-deletion.mjs';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

describe('eliminación coordinada de ocupante y evaluación', () => {
  it('persiste inmediatamente el cambio y elimina los registros de accesibilidad', async () => {
    const storage = memoryStorage();
    const occupants = [{ id: 'a', nombre: 'A' }, { id: 'b', nombre: 'B' }];
    storage.setItem('cs-ocupantes', JSON.stringify(occupants));
    let deleted = null;
    const store = { async deleteAssessment(caseId, personId) { deleted = [caseId, personId]; } };
    const next = await deleteOccupantAndAccessibility({ personId: 'a', occupants, storage, store });
    expect(next).toEqual([{ id: 'b', nombre: 'B' }]);
    expect(JSON.parse(storage.getItem('cs-ocupantes'))).toEqual(next);
    expect(deleted).toEqual(['principal', 'a']);
    expect(storage.getItem(OCCUPANT_DELETE_JOURNAL_KEY)).toBeNull();
  });

  it('mantiene el journal si IndexedDB falla y completa el borrado al recuperar', async () => {
    const storage = memoryStorage();
    const occupants = [{ id: 'a' }, { id: 'b' }];
    storage.setItem('cs-ocupantes', JSON.stringify(occupants));
    const brokenStore = { async deleteAssessment() { throw new Error('fallo temporal'); } };
    await expect(deleteOccupantAndAccessibility({ personId: 'a', occupants, storage, store: brokenStore })).rejects.toThrow(/pendiente de recuperación/i);
    expect(storage.getItem(OCCUPANT_DELETE_JOURNAL_KEY)).toBeTruthy();
    expect(JSON.parse(storage.getItem('cs-ocupantes'))).toEqual(occupants);
    await recoverPendingOccupantDeletion({ storage, store: { async deleteAssessment() {} } });
    expect(JSON.parse(storage.getItem('cs-ocupantes'))).toEqual([{ id: 'b' }]);
    expect(storage.getItem(OCCUPANT_DELETE_JOURNAL_KEY)).toBeNull();
  });

  it('no cambia la evaluación si no puede escribir el journal antes de empezar', async () => {
    const storage = memoryStorage();
    const occupants = [{ id: 'a' }];
    let deleted = false;
    storage.setItem = (key) => { if (key === OCCUPANT_DELETE_JOURNAL_KEY) throw new Error('cuota'); };
    await expect(deleteOccupantAndAccessibility({ personId: 'a', occupants, storage, store: { async deleteAssessment() { deleted = true; } } })).rejects.toThrow('cuota');
    expect(deleted).toBe(false);
  });

  it('recupera el cambio de ocupantes si falla la persistencia local después de borrar IndexedDB', async () => {
    const storage = memoryStorage();
    const occupants = [{ id: 'a' }, { id: 'b' }];
    storage.setItem('cs-ocupantes', JSON.stringify(occupants));
    const originalSet = storage.setItem;
    let failNextOccupantWrite = true;
    storage.setItem = (key, value) => {
      if (key === 'cs-ocupantes' && JSON.parse(String(value)).length === 1 && failNextOccupantWrite) {
        failNextOccupantWrite = false;
        throw new Error('fallo al persistir la lista');
      }
      originalSet(key, value);
    };
    let deleteCount = 0;
    const store = { async deleteAssessment() { deleteCount += 1; } };
    await expect(deleteOccupantAndAccessibility({ personId: 'a', occupants, storage, store })).rejects.toThrow(/pendiente de recuperación/i);
    expect(storage.getItem(OCCUPANT_DELETE_JOURNAL_KEY)).toBeTruthy();
    expect(JSON.parse(storage.getItem('cs-ocupantes'))).toEqual(occupants);
    await recoverPendingOccupantDeletion({ storage, store });
    expect(JSON.parse(storage.getItem('cs-ocupantes'))).toEqual([{ id: 'b' }]);
    expect(storage.getItem(OCCUPANT_DELETE_JOURNAL_KEY)).toBeNull();
    expect(deleteCount).toBe(2);
  });
});
