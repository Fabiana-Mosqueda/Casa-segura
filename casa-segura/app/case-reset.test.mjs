import { describe, expect, it } from 'vitest';
import { beginCaseReset, recoverPendingCaseReset, CASE_RESET_JOURNAL_KEY } from './case-reset.mjs';

function memoryStorage() {
  const values = new Map([['cs-ocupantes', '[{"id":"a"}]'], ['keep', 'yes']]);
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

const options = (storage, inspectionStore) => ({
  storage,
  accessibilityStore: { clearAll: async () => {} },
  inspectionStore,
  removeKeys: ['cs-ocupantes'],
  freshVisit: { startedAt: 'now' },
});

describe('reinicio con journal de recuperación', () => {
  it('completa el reinicio y quita el journal solo al final', async () => {
    const storage = memoryStorage();
    let visit = null;
    const inspectionStore = { clearAll: async () => {}, saveVisit: async (value) => { visit = value; } };
    await beginCaseReset(options(storage, inspectionStore));
    expect(storage.getItem('cs-ocupantes')).toBeNull();
    expect(storage.getItem(CASE_RESET_JOURNAL_KEY)).toBeNull();
    expect(visit).toEqual({ startedAt: 'now' });
    expect(storage.getItem('keep')).toBe('yes');
  });

  it('conserva el journal ante un fallo parcial y permite reintentar de forma idempotente', async () => {
    const storage = memoryStorage();
    let accessibilityClears = 0;
    const accessibilityStore = { clearAll: async () => { accessibilityClears += 1; } };
    let fail = true;
    const inspectionStore = { clearAll: async () => { if (fail) throw new Error('fallo simulado'); }, saveVisit: async () => {} };
    const config = { ...options(storage, inspectionStore), accessibilityStore };
    await expect(beginCaseReset(config)).rejects.toThrow(/parcialmente aplicado/i);
    expect(storage.getItem(CASE_RESET_JOURNAL_KEY)).toBeTruthy();
    fail = false;
    expect(await recoverPendingCaseReset(config)).toBe(true);
    expect(accessibilityClears).toBe(2);
    expect(storage.getItem(CASE_RESET_JOURNAL_KEY)).toBeNull();
    expect(storage.getItem('cs-ocupantes')).toBeNull();
  });
});
