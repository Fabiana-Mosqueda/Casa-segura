import { describe, expect, it } from 'vitest';
import { webcrypto } from 'node:crypto';
import { createInMemoryInspectionStore, itemRecordKey, processPhoto } from './inspection-data.mjs';
describe('datos de inspección por ítem', () => {
  it('genera claves compuestas sin colisiones entre instancias e ítems', () => { expect(itemRecordKey('principal', '005-001')).not.toBe(itemRecordKey('Baño 1', '005-001')); expect(itemRecordKey('principal', '005-001')).not.toBe(itemRecordKey('principal', '005-002')); });
  it('guarda nota y respuesta juntas en el registro de la clave del ítem', async () => { const store = createInMemoryInspectionStore(); await store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem: '005-001', respuesta: 'No', nota: 'Piso mojado al momento de la visita' }); expect(await store.getItemRecord('principal', '005-001')).toMatchObject({ respuesta: 'No', nota: 'Piso mojado al momento de la visita' }); expect(await store.getItemRecord('Baño 1', '005-001')).toBeNull(); });
});
describe('fotos de evidencia', () => {
  it('limita a tres fotos por clave de ítem', async () => {
    const store = createInMemoryInspectionStore();
    for (let index = 1; index <= 3; index += 1) await store.addPhoto({ id: `p${index}`, idAmbienteInstancia: 'principal', idItem: '005-001' });
    await expect(store.addPhoto({ id: 'p4', idAmbienteInstancia: 'principal', idItem: '005-001' })).rejects.toThrow('hasta 3');
    expect(await store.listPhotos('principal', '005-001')).toHaveLength(3);
  });

  it('redimensiona, vuelve a codificar como JPEG y calcula SHA-256 sin guardar el original', async () => {
    const original = new Blob(['original con metadatos'], { type: 'image/jpeg' });
    const jpeg = new Blob(['jpeg limpio'], { type: 'image/jpeg' });
    const bitmap = { width: 2560, height: 1600, close() { this.closed = true; } };
    let dimensions; let encoding;
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: (_bitmap, _x, _y, width, height) => { dimensions = [width, height]; } }), toBlob: (callback, type, quality) => { encoding = [type, quality]; callback(jpeg); } };
    const photo = await processPhoto(original, { idAmbienteInstancia: 'principal', idItem: '005-001', catalogVersion: '1.0.0', createImageBitmapFn: async () => bitmap, createCanvasFn: () => canvas, cryptoApi: webcrypto, now: () => new Date('2026-11-20T12:30:00.000Z'), idFactory: () => 'photo-1' });
    expect(dimensions).toEqual([1280, 800]);
    expect(encoding).toEqual(['image/jpeg', 0.7]);
    expect(photo).toMatchObject({ id: 'photo-1', idAmbienteInstancia: 'principal', idItem: '005-001', catalogVersion: '1.0.0', fechaHora: '2026-11-20T12:30:00.000Z', mimeType: 'image/jpeg', blob: jpeg });
    expect(photo.hashSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(bitmap.closed).toBe(true);
    expect(photo.blob).not.toBe(original);
  });
});
describe('reinicio de inspección', () => {
  it('borra notas, fotos y datos de visita juntos', async () => {
    const store = createInMemoryInspectionStore();
    await store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem: '005-001', respuesta: 'No', nota: 'nota' });
    await store.addPhoto({ id: 'p1', idAmbienteInstancia: 'principal', idItem: '005-001', blob: new Blob(['foto']) });
    await store.saveVisit({ startedAt: '2026-11-20T12:30:00.000Z', clima: 'lluvia', luz: 'noche', nota: 'visita' });
    await store.clearAll();
    expect(await store.getItemRecord('principal', '005-001')).toBeNull();
    expect(await store.listPhotos('principal', '005-001')).toEqual([]);
    expect(await store.getVisit()).toBeNull();
  });
});