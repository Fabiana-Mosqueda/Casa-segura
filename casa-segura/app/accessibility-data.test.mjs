import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createAccessibilityAssessment } from './accessibility.mjs';
import {
  ACCESSIBILITY_DATABASE_NAME,
  MAX_ACCESSIBILITY_PHOTOS_PER_QUESTION,
  createInMemoryAccessibilityStore,
  createIndexedDbAccessibilityStore,
  createWriteBarrier,
  processAccessibilityPhoto,
} from './accessibility-data.mjs';

const assessment = (personId, id = `assessment-${personId}`) => createAccessibilityAssessment({ personId, idFactory: () => id });
const photo = (id, evaluation, questionId = 'P1') => ({
  id,
  assessmentId: evaluation.id,
  personId: evaluation.personId,
  caseId: evaluation.caseId,
  questionId,
  fechaHora: '2026-12-28T16:00:00.000Z',
  hashSha256: `${id}-hash`,
  mimeType: 'image/jpeg',
  width: 1280,
  height: 720,
  blob: new Blob([id], { type: 'image/jpeg' }),
});

let databaseCounter = 0;
const indexedStore = () => createIndexedDbAccessibilityStore(new IDBFactory(), { databaseName: `accessibility-test-${++databaseCounter}` });

describe('persistencia del módulo de accesibilidad', () => {
  it('usa una base separada y conserva evaluaciones al volver a leerlas', async () => {
    expect(ACCESSIBILITY_DATABASE_NAME).toBe('casa-segura-accessibility');
    const store = createInMemoryAccessibilityStore();
    const first = assessment('person-1');
    const second = assessment('person-2');
    await store.saveAssessment(first);
    await store.saveAssessment(second);
    expect(await store.getAssessment('principal', 'person-1')).toMatchObject({ id: first.id, personId: 'person-1' });
    expect(await store.listAssessments('principal')).toHaveLength(2);
    expect(await store.listAssessments('otro-caso')).toEqual([]);
  });

  it('asocia cada foto a caso, persona, evaluación, pregunta y fecha, sin idItem de catálogo', async () => {
    const store = createInMemoryAccessibilityStore();
    const evaluation = assessment('person-1');
    await store.saveAssessment(evaluation);
    const saved = await store.addPhoto(photo('photo-1', evaluation, 'P4'));
    expect(saved).toMatchObject({
      caseId: 'principal', personId: 'person-1', assessmentId: evaluation.id,
      questionId: 'P4', fechaHora: '2026-12-28T16:00:00.000Z', moduleVersion: 1,
    });
    expect(saved).not.toHaveProperty('idItem');
    expect(saved).not.toHaveProperty('catalogVersion');
    expect(await store.listPhotos(evaluation.id, 'P4')).toHaveLength(1);
  });

  it('limita las fotos a tres por pregunta y permite tres distintas en otra pregunta', async () => {
    const store = createInMemoryAccessibilityStore();
    const evaluation = assessment('person-1');
    await store.saveAssessment(evaluation);
    expect(MAX_ACCESSIBILITY_PHOTOS_PER_QUESTION).toBe(3);
    for (let index = 1; index <= 3; index += 1) await store.addPhoto(photo(`p1-${index}`, evaluation, 'P1'));
    await expect(store.addPhoto(photo('p1-4', evaluation, 'P1'))).rejects.toThrow(/hasta 3/i);
    await store.addPhoto(photo('p2-1', evaluation, 'P2'));
    expect(await store.listPhotos(evaluation.id, 'P1')).toHaveLength(3);
    expect(await store.listPhotos(evaluation.id, 'P2')).toHaveLength(1);
  });

  it('eliminar una persona elimina solo su evaluación y sus fotos; exporta el módulo con versión', async () => {
    const store = createInMemoryAccessibilityStore();
    const first = assessment('person-1');
    const second = assessment('person-2');
    await store.saveAssessment(first);
    await store.saveAssessment(second);
    await store.addPhoto(photo('photo-1', first));
    await store.addPhoto(photo('photo-2', second));
    const exported = await store.exportAll('principal');
    expect(exported).toMatchObject({ moduleId: 'wheelchair-accessibility', moduleVersion: 1 });
    expect(exported.assessments).toHaveLength(2);
    expect(exported.photos).toHaveLength(2);
    await store.deleteAssessment('principal', 'person-1');
    expect(await store.getAssessment('principal', 'person-1')).toBeNull();
    expect(await store.listPhotos(first.id)).toEqual([]);
    expect(await store.getAssessment('principal', 'person-2')).toMatchObject({ id: second.id });
    expect(await store.listPhotos(second.id)).toHaveLength(1);
  });

  it('limpia evaluaciones y fotos al reiniciar el módulo', async () => {
    const store = createInMemoryAccessibilityStore();
    const evaluation = assessment('person-1');
    await store.saveAssessment(evaluation);
    await store.addPhoto(photo('photo-1', evaluation));
    await store.clearAll();
    expect(await store.listAssessments('principal')).toEqual([]);
    expect(await store.exportAll('principal')).toMatchObject({ assessments: [], photos: [] });
  });

  it('procesa una foto sin inventar idItem ni versión del catálogo', async () => {
    const evaluation = assessment('person-1');
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage() {} }),
      toBlob: (callback) => callback(new Blob(['jpeg'], { type: 'image/jpeg' })),
    };
    const processed = await processAccessibilityPhoto(new Blob(['input'], { type: 'image/png' }), {
      assessment: evaluation,
      questionId: 'P3',
      createImageBitmapFn: async () => ({ width: 2400, height: 1200, close() {} }),
      createCanvasFn: () => canvas,
      cryptoApi: { randomUUID: () => 'photo-id', subtle: { digest: async () => new Uint8Array([1, 2, 3]).buffer } },
      now: () => new Date('2026-12-28T16:30:00.000Z'),
    });
    expect(processed).toMatchObject({ id: 'photo-id', assessmentId: evaluation.id, personId: 'person-1', questionId: 'P3', width: 1280, mimeType: 'image/jpeg' });
    expect(processed.hashSha256).toBe('010203');
    expect(processed).not.toHaveProperty('idItem');
    expect(processed).not.toHaveProperty('catalogVersion');
  });

  it('bloquea la primera fotografía hasta que exista una evaluación guardada', async () => {
    const store = indexedStore();
    const evaluation = assessment('person-first-photo');
    await expect(store.addPhoto(photo('orphan', evaluation, 'P1'))).rejects.toThrow(/evaluación asociada no existe/i);
    expect((await store.exportAll('principal')).photos).toEqual([]);
    await store.saveAssessment(evaluation);
    await expect(store.addPhoto(photo('valid-after-save', evaluation, 'P1'))).resolves.toMatchObject({ assessmentId: evaluation.id });
  });

  it('crea y lee evaluaciones en la implementación IndexedDB real simulada', async () => {
    const store = indexedStore();
    const evaluation = assessment('indexed-person');
    await store.saveAssessment(evaluation);
    expect(await store.getAssessment('principal', 'indexed-person')).toMatchObject({ id: evaluation.id, personId: 'indexed-person' });
    expect(await store.listAssessments('principal')).toHaveLength(1);
  });

  it('valida la asociación de persona, caso y evaluación al guardar fotos', async () => {
    const store = indexedStore();
    const evaluation = assessment('indexed-person');
    await store.saveAssessment(evaluation);
    await expect(store.addPhoto(photo('wrong-person', { ...evaluation, personId: 'other' }))).rejects.toThrow(/evaluación asociada no existe/i);
    await expect(store.addPhoto({ ...photo('wrong-case', evaluation), caseId: 'other-case' })).rejects.toThrow(/evaluación asociada no existe/i);
    await expect(store.addPhoto({ ...photo('wrong-assessment', evaluation), assessmentId: 'other-assessment' })).rejects.toThrow(/evaluación asociada no existe/i);
    expect((await store.exportAll('principal')).photos).toEqual([]);
  });

  it('limita a tres fotos concurrentes por pregunta en IndexedDB', async () => {
    const store = indexedStore();
    const evaluation = assessment('concurrent-person');
    await store.saveAssessment(evaluation);
    const results = await Promise.allSettled(Array.from({ length: 6 }, (_, index) => store.addPhoto(photo(`concurrent-${index}`, evaluation, 'P4'))));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(3);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(3);
    expect(await store.listPhotos(evaluation.id, 'P4')).toHaveLength(3);
  });

  it('aborta una escritura duplicada sin perder la evaluación ni la foto anterior', async () => {
    const store = indexedStore();
    const evaluation = assessment('abort-person');
    await store.saveAssessment(evaluation);
    await store.addPhoto(photo('same-id', evaluation));
    await expect(store.addPhoto(photo('same-id', evaluation, 'P2'))).rejects.toBeTruthy();
    expect(await store.getAssessment('principal', 'abort-person')).toMatchObject({ id: evaluation.id });
    expect(await store.listPhotos(evaluation.id)).toHaveLength(1);
  });

  it('borra evaluación y fotos en una transacción IndexedDB', async () => {
    const store = indexedStore();
    const evaluation = assessment('delete-indexed-person');
    await store.saveAssessment(evaluation);
    await store.addPhoto(photo('delete-a', evaluation, 'P1'));
    await store.addPhoto(photo('delete-b', evaluation, 'P2'));
    await store.deleteAssessment('principal', evaluation.personId);
    expect(await store.getAssessment('principal', evaluation.personId)).toBeNull();
    expect(await store.listPhotos(evaluation.id)).toEqual([]);
  });

  it('serializa escrituras previas, bloquea nuevas y deja el reinicio recuperable ante fallo', async () => {
    const barrier = createWriteBarrier();
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const order = [];
    const first = barrier.run(async () => { order.push('write-start'); await gate; order.push('write-end'); });
    const reset = barrier.clear(async () => { order.push('clear'); throw new Error('fallo simulado'); });
    await expect(barrier.run(async () => order.push('late-write'))).rejects.toThrow(/reiniciándose/i);
    release();
    await first;
    await expect(reset).rejects.toThrow('fallo simulado');
    expect(order).toEqual(['write-start', 'write-end', 'clear']);
    await barrier.run(async () => order.push('recovery-write'));
    expect(order.at(-1)).toBe('recovery-write');
  });
});
