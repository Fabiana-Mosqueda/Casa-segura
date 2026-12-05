import { describe, expect, it } from 'vitest';
import { webcrypto } from 'node:crypto';
import { createCorrectiveAction, createInMemoryInspectionStore, itemRecordKey, processPhoto } from './inspection-data.mjs';
describe('datos de inspección por ítem', () => {
  it('genera claves compuestas sin colisiones entre instancias e ítems', () => { expect(itemRecordKey('principal', '005-001')).not.toBe(itemRecordKey('Baño 1', '005-001')); expect(itemRecordKey('principal', '005-001')).not.toBe(itemRecordKey('principal', '005-002')); });
  it('guarda nota y respuesta juntas en el registro de la clave del ítem', async () => { const store = createInMemoryInspectionStore(); await store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem: '005-001', respuesta: 'No', nota: 'Piso mojado al momento de la visita' }); expect(await store.getItemRecord('principal', '005-001')).toMatchObject({ respuesta: 'No', nota: 'Piso mojado al momento de la visita' }); expect(await store.getItemRecord('Baño 1', '005-001')).toBeNull(); });
  it('anexa la acción correctiva y conserva respuesta, nota y trazabilidad del hallazgo original', async () => {
    const store = createInMemoryInspectionStore();
    await store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem: '001-001', respuesta: 'No', respuestaRegistradaEn: '2026-12-03T10:00:00.000Z', nota: 'Cargador conectado', catalogVersion: '1.0.0' });
    const action = createCorrectiveAction({ descripcion: 'Se desconectó el cargador', hallazgoOriginal: { respuesta: 'No', respuestaRegistradaEn: '2026-12-03T10:00:00.000Z', nota: 'Cargador conectado', catalogVersion: '1.0.0' }, catalogVersion: '1.0.0', now: () => new Date('2026-12-03T10:05:00.000Z'), idFactory: () => 'action-1' });
    await store.addCorrectiveAction('principal', '001-001', action);
    expect(await store.getItemRecord('principal', '001-001')).toMatchObject({ respuesta: 'No', respuestaRegistradaEn: '2026-12-03T10:00:00.000Z', nota: 'Cargador conectado', accionesCorrectivas: [{ id: 'action-1', descripcion: 'Se desconectó el cargador', fechaHora: '2026-12-03T10:05:00.000Z', hallazgoOriginal: { respuesta: 'No', nota: 'Cargador conectado', catalogVersion: '1.0.0' } }] });
  });
  it('no permite registrar acción correctiva sin un hallazgo No ni alterar ese hallazgo', async () => {
    const store = createInMemoryInspectionStore();
    await store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem: '001-001', respuesta: 'Sí' });
    const action = createCorrectiveAction({ descripcion: 'Acción', hallazgoOriginal: { respuesta: 'No' }, idFactory: () => 'action-2' });
    await expect(store.addCorrectiveAction('principal', '001-001', action)).rejects.toThrow('Hay peligro');
    expect((await store.getItemRecord('principal', '001-001')).respuesta).toBe('Sí');
  });
  it('rechaza sobrescribir o borrar un No protegido y permite agregar acciones sin alterar trazabilidad', async () => {
    const store = createInMemoryInspectionStore();
    await store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem: '001-001', respuesta: 'No', respuestaRegistradaEn: '2026-12-03T10:00:00.000Z', nota: 'Hallazgo original', catalogVersion: '1.0.0' });
    const original = { respuesta: 'No', respuestaRegistradaEn: '2026-12-03T10:00:00.000Z', nota: 'Hallazgo original', catalogVersion: '1.0.0' };
    const action1 = createCorrectiveAction({ descripcion: 'Primera corrección', hallazgoOriginal: original, catalogVersion: '1.0.0', now: () => new Date('2026-12-03T10:05:00.000Z'), idFactory: () => 'action-1' });
    await store.addCorrectiveAction('principal', '001-001', action1);
    await expect(store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem: '001-001', respuesta: 'Sí' })).rejects.toThrow('No se puede modificar');
    await expect(store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem: '001-001', respuesta: null })).rejects.toThrow('No se puede modificar');
    const timestampAttempts = [
      '2026-12-03T10:01:00.000Z',
      undefined,
      null,
      '',
    ];
    for (const respuestaRegistradaEn of timestampAttempts) {
      await expect(store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem: '001-001', respuesta: 'No', respuestaRegistradaEn })).rejects.toThrow('marca temporal');
    }
    await store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem: '001-001', respuesta: 'No', nota: 'Nota de seguimiento', accionesCorrectivas: [] });
    expect(await store.getItemRecord('principal', '001-001')).toMatchObject({ respuesta: 'No', respuestaRegistradaEn: original.respuestaRegistradaEn, nota: 'Nota de seguimiento', accionesCorrectivas: [{ id: 'action-1', hallazgoOriginal: { respuesta: 'No', respuestaRegistradaEn: original.respuestaRegistradaEn, nota: 'Hallazgo original' } }] });
    const action2 = createCorrectiveAction({ descripcion: 'Segunda medida', hallazgoOriginal: original, catalogVersion: '1.0.0', now: () => new Date('2026-12-03T10:10:00.000Z'), idFactory: () => 'action-2' });
    await store.addCorrectiveAction('principal', '001-001', action2);
    expect(await store.getItemRecord('principal', '001-001')).toMatchObject({ respuesta: 'No', respuestaRegistradaEn: original.respuestaRegistradaEn, nota: 'Nota de seguimiento', accionesCorrectivas: [{ id: 'action-1', hallazgoOriginal: { respuesta: 'No', respuestaRegistradaEn: original.respuestaRegistradaEn, nota: 'Hallazgo original' } }, { id: 'action-2', hallazgoOriginal: { respuesta: 'No', respuestaRegistradaEn: original.respuestaRegistradaEn, nota: 'Hallazgo original' } }] });
  });

  it.each(['Sí', 'N/C', 'N/O'])('no permite cambiar el hallazgo protegido a %s y conserva las acciones', async (respuesta) => {
    const store = createInMemoryInspectionStore();
    const idItem = '001-001';
    const originalTimestamp = '2026-12-03T10:00:00.000Z';
    await store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem, respuesta: 'No', respuestaRegistradaEn: originalTimestamp, nota: 'Hallazgo original' });
    const firstAction = createCorrectiveAction({ descripcion: 'Primera medida', hallazgoOriginal: { respuesta: 'No', respuestaRegistradaEn: originalTimestamp, nota: 'Hallazgo original' }, idFactory: () => `protected-${respuesta}` });
    await store.addCorrectiveAction('principal', idItem, firstAction);

    await expect(store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem, respuesta })).rejects.toThrow('No se puede modificar');

    expect(await store.getItemRecord('principal', idItem)).toMatchObject({ respuesta: 'No', respuestaRegistradaEn: originalTimestamp, accionesCorrectivas: [{ id: `protected-${respuesta}` }] });
    const secondAction = createCorrectiveAction({ descripcion: 'Segunda medida', hallazgoOriginal: { respuesta: 'No', respuestaRegistradaEn: originalTimestamp, nota: 'Hallazgo original' }, idFactory: () => `second-${respuesta}` });
    await store.addCorrectiveAction('principal', idItem, secondAction);
    expect(await store.getItemRecord('principal', idItem)).toMatchObject({ respuesta: 'No', respuestaRegistradaEn: originalTimestamp, accionesCorrectivas: [{ id: `protected-${respuesta}` }, { id: `second-${respuesta}` }] });
  });
  it('serializa escrituras concurrentes: una acción guardada protege el No y una acción obsoleta se rechaza', async () => {
    const store = createInMemoryInspectionStore();
    const idItem = '001-001';
    await store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem, respuesta: 'No', respuestaRegistradaEn: '2026-12-03T09:00:00.000Z', nota: 'Original' });
    const action = createCorrectiveAction({ descripcion: 'Se desconectó el cargador', hallazgoOriginal: { respuesta: 'No', respuestaRegistradaEn: '2026-12-03T09:00:00.000Z', nota: 'Original' }, idFactory: () => 'concurrent-action' });
    const committedFirst = await Promise.allSettled([
      store.addCorrectiveAction('principal', idItem, action),
      store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem, respuesta: 'Sí', respuestaRegistradaEn: '2026-12-03T09:01:00.000Z' }),
    ]);
    expect(committedFirst[0].status).toBe('fulfilled');
    expect(committedFirst[1].status).toBe('rejected');
    expect(await store.getItemRecord('principal', idItem)).toMatchObject({ respuesta: 'No', accionesCorrectivas: [{ id: 'concurrent-action' }] });

    const otherStore = createInMemoryInspectionStore();
    await otherStore.saveItemRecord({ idAmbienteInstancia: 'principal', idItem, respuesta: 'No', respuestaRegistradaEn: '2026-12-03T09:00:00.000Z', nota: 'Original' });
    const staleAction = createCorrectiveAction({ descripcion: 'Acción basada en una respuesta antigua', hallazgoOriginal: { respuesta: 'No', respuestaRegistradaEn: '2026-12-03T09:00:00.000Z', nota: 'Original' }, idFactory: () => 'stale-action' });
    const answerFirst = await Promise.allSettled([
      otherStore.saveItemRecord({ idAmbienteInstancia: 'principal', idItem, respuesta: 'Sí', respuestaRegistradaEn: '2026-12-03T09:01:00.000Z' }),
      otherStore.addCorrectiveAction('principal', idItem, staleAction),
    ]);
    expect(answerFirst[0].status).toBe('fulfilled');
    expect(answerFirst[1].status).toBe('rejected');
    expect(await otherStore.getItemRecord('principal', idItem)).toMatchObject({ respuesta: 'Sí', accionesCorrectivas: [] });
  });

  it('mantiene inspecciones antiguas válidas sin exigir campos nuevos', async () => {
    const store = createInMemoryInspectionStore();
    await store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem: '001-001', respuesta: 'No', nota: 'Registro anterior' });
    expect(await store.getItemRecord('principal', '001-001')).toMatchObject({ respuesta: 'No', nota: 'Registro anterior', accionesCorrectivas: [] });
    await store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem: '001-001', nota: 'Nota actualizada' });
    expect(await store.getItemRecord('principal', '001-001')).toMatchObject({ respuesta: 'No', nota: 'Nota actualizada', accionesCorrectivas: [] });
    await store.saveItemRecord({ idAmbienteInstancia: 'principal', idItem: '001-001', respuesta: 'No', respuestaRegistradaEn: '2026-12-03T11:00:00.000Z' });
    expect(await store.getItemRecord('principal', '001-001')).toMatchObject({ respuesta: 'No', respuestaRegistradaEn: '2026-12-03T11:00:00.000Z', accionesCorrectivas: [] });
  });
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
describe('contexto de visita', () => {
  it('persiste clima y observación de día, noche o ambas sin migrar datos anteriores', async () => {
    const store = createInMemoryInspectionStore();
    const visit = { startedAt: '2026-12-03T10:00:00.000Z', clima: 'lluvia', luz: 'ambas', nota: 'Se observó con luz natural y artificial' };
    await store.saveVisit(visit);
    expect(await store.getVisit()).toMatchObject({ ...visit, id: 'principal' });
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