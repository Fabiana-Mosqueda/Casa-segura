import { describe, expect, it } from 'vitest';
import { createInMemoryInspectionStore, itemRecordKey } from './inspection-data.mjs';
describe('datos de inspección por ítem', () => {
  it('genera claves compuestas sin colisiones entre instancias e ítems', () => { expect(itemRecordKey('principal', '005-001')).not.toBe(itemRecordKey('Baño 1', '005-001')); expect(itemRecordKey('principal', '005-001')).not.toBe(itemRecordKey('principal', '005-002')); });
  it('guarda nota y respuesta juntas en el registro de la clave del ítem', async () => { const store = createInMemoryInspectionStore(); await store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem: '005-001', respuesta: 'No', nota: 'Piso mojado al momento de la visita' }); expect(await store.getItemRecord('principal', '005-001')).toMatchObject({ respuesta: 'No', nota: 'Piso mojado al momento de la visita' }); expect(await store.getItemRecord('Baño 1', '005-001')).toBeNull(); });
});