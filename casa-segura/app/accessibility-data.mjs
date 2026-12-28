import { MAX_PHOTOS_PER_ITEM, processImageEvidence } from './inspection-data.mjs';
import {
  ACCESSIBILITY_MODULE_ID,
  ACCESSIBILITY_MODULE_VERSION,
  accessibilityPersonKey,
  accessibilityQuestionKey,
  validateAccessibilityAssessment,
} from './accessibility.mjs';

export const MAX_ACCESSIBILITY_PHOTOS_PER_QUESTION = MAX_PHOTOS_PER_ITEM;
export const ACCESSIBILITY_DATABASE_NAME = 'casa-segura-accessibility';
const DATABASE_VERSION = 1;
const STORE_EVALUATIONS = 'evaluations';
const STORE_PHOTOS = 'photos';

const writeBarriers = new Map();

export function createWriteBarrier() {
  let queue = Promise.resolve();
  let clearing = false;
  let clearPromise = null;
  return {
    run(operation) {
      if (clearing) return Promise.reject(new Error('El almacenamiento está reiniciándose; esperá a que termine antes de volver a guardar.'));
      const result = queue.catch(() => {}).then(operation);
      queue = result.catch(() => {});
      return result;
    },
    clear(operation) {
      if (clearing) return clearPromise;
      clearing = true;
      const result = queue.catch(() => {}).then(operation);
      queue = result.catch(() => {});
      clearPromise = result.finally(() => { clearing = false; clearPromise = null; });
      return clearPromise;
    },
  };
}

function barrierFor(databaseName) {
  if (!writeBarriers.has(databaseName)) writeBarriers.set(databaseName, createWriteBarrier());
  return writeBarriers.get(databaseName);
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Error al leer datos de accesibilidad.'));
  });
}

function transactionResult(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Error en la transacción de accesibilidad.'));
    transaction.onabort = () => reject(transaction.error || new Error('La transacción de accesibilidad fue cancelada.'));
  });
}

function photoRecord(input) {
  if (!input?.id || !input?.assessmentId || !input?.personId || !input?.caseId || !input?.questionId || !input?.blob) {
    throw new Error('La fotografía debe quedar asociada al caso, persona, evaluación y pregunta.');
  }
  return {
    ...input,
    moduleId: ACCESSIBILITY_MODULE_ID,
    moduleVersion: ACCESSIBILITY_MODULE_VERSION,
    questionKey: accessibilityQuestionKey(input.assessmentId, input.questionId),
  };
}

export async function processAccessibilityPhoto(file, { assessment, questionId, ...imageOptions } = {}) {
  if (!assessment?.id || !assessment?.personId || !assessment?.caseId) throw new Error('Abrí una evaluación antes de adjuntar una fotografía.');
  const image = await processImageEvidence(file, imageOptions);
  return photoRecord({
    ...image,
    assessmentId: assessment.id,
    personId: assessment.personId,
    caseId: assessment.caseId,
    questionId,
  });
}

export function createInMemoryAccessibilityStore() {
  const evaluations = new Map();
  const photos = new Map();
  return {
    async getAssessment(caseId, personId) {
      return evaluations.get(accessibilityPersonKey(caseId, personId)) || null;
    },
    async listAssessments(caseId) {
      return [...evaluations.values()].filter((entry) => entry.caseId === String(caseId));
    },
    async saveAssessment(assessment) {
      validateAccessibilityAssessment(assessment);
      const saved = { ...assessment, key: accessibilityPersonKey(assessment.caseId, assessment.personId) };
      evaluations.set(saved.key, saved);
      return saved;
    },
    async deleteAssessment(caseId, personId) {
      const key = accessibilityPersonKey(caseId, personId);
      const current = evaluations.get(key);
      if (current) {
        evaluations.delete(key);
        for (const [id, photo] of photos) if (photo.assessmentId === current.id) photos.delete(id);
      }
      return current || null;
    },
    async listPhotos(assessmentId, questionId = null) {
      return [...photos.values()].filter((photo) => photo.assessmentId === assessmentId && (!questionId || photo.questionId === questionId));
    },
    async addPhoto(input) {
      const photo = photoRecord(input);
      const evaluation = evaluations.get(accessibilityPersonKey(photo.caseId, photo.personId));
      if (!evaluation || evaluation.id !== photo.assessmentId || evaluation.caseId !== photo.caseId || evaluation.personId !== photo.personId) {
        throw new Error('No se puede guardar la foto: la evaluación asociada no existe o no coincide con la persona y el caso.');
      }
      if (photos.has(photo.id)) throw new Error('La fotografía ya está registrada.');
      const current = [...photos.values()].filter((entry) => entry.questionKey === photo.questionKey).length;
      if (current >= MAX_ACCESSIBILITY_PHOTOS_PER_QUESTION) throw new Error('Se permiten hasta 3 fotografías por pregunta.');
      photos.set(photo.id, photo);
      return photo;
    },
    async deletePhoto(id) { photos.delete(id); },
    async exportAll(caseId) {
      const assessmentsInCase = await this.listAssessments(caseId);
      const ids = new Set(assessmentsInCase.map((entry) => entry.id));
      return { moduleId: ACCESSIBILITY_MODULE_ID, moduleVersion: ACCESSIBILITY_MODULE_VERSION, assessments: assessmentsInCase, photos: [...photos.values()].filter((photo) => ids.has(photo.assessmentId)) };
    },
    async clearAll() { evaluations.clear(); photos.clear(); },
  };
}

export function createIndexedDbAccessibilityStore(indexedDBApi = globalThis.indexedDB, { databaseName = ACCESSIBILITY_DATABASE_NAME } = {}) {
  if (!indexedDBApi) throw new Error('IndexedDB no está disponible en este navegador.');
  const writes = barrierFor(databaseName);
  const database = new Promise((resolve, reject) => {
    const open = indexedDBApi.open(databaseName, DATABASE_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains(STORE_EVALUATIONS)) db.createObjectStore(STORE_EVALUATIONS, { keyPath: 'key' });
      if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
        const photos = db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' });
        photos.createIndex('assessmentId', 'assessmentId', { unique: false });
        photos.createIndex('questionKey', 'questionKey', { unique: false });
        photos.createIndex('caseId', 'caseId', { unique: false });
      }
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error || new Error('No se pudo abrir el almacenamiento de accesibilidad.'));
  });

  return {
    async getAssessment(caseId, personId) {
      const db = await database;
      const tx = db.transaction(STORE_EVALUATIONS, 'readonly');
      const done = transactionResult(tx);
      const result = await requestResult(tx.objectStore(STORE_EVALUATIONS).get(accessibilityPersonKey(caseId, personId)));
      await done;
      return result || null;
    },
    async listAssessments(caseId) {
      const db = await database;
      const tx = db.transaction(STORE_EVALUATIONS, 'readonly');
      const done = transactionResult(tx);
      const results = await requestResult(tx.objectStore(STORE_EVALUATIONS).getAll());
      await done;
      return results.filter((entry) => entry.caseId === String(caseId));
    },
    async saveAssessment(assessment) {
      validateAccessibilityAssessment(assessment);
      const saved = { ...assessment, key: accessibilityPersonKey(assessment.caseId, assessment.personId) };
      return writes.run(async () => {
        const db = await database;
        const tx = db.transaction(STORE_EVALUATIONS, 'readwrite');
        const done = transactionResult(tx);
        tx.objectStore(STORE_EVALUATIONS).put(saved);
        await done;
        return saved;
      });
    },
    async deleteAssessment(caseId, personId) {
      return writes.run(async () => {
        const key = accessibilityPersonKey(caseId, personId);
        const db = await database;
        const tx = db.transaction([STORE_EVALUATIONS, STORE_PHOTOS], 'readwrite');
        const done = transactionResult(tx);
        const evaluations = tx.objectStore(STORE_EVALUATIONS);
        const photos = tx.objectStore(STORE_PHOTOS);
        let deleted = null;
        const get = evaluations.get(key);
        get.onsuccess = () => {
          deleted = get.result || null;
          if (!deleted) return;
          evaluations.delete(key);
          const photoKeys = photos.index('assessmentId').getAllKeys(deleted.id);
          photoKeys.onsuccess = () => { for (const photoKey of photoKeys.result) photos.delete(photoKey); };
        };
        await done;
        return deleted;
      });
    },
    async listPhotos(assessmentId, questionId = null) {
      const db = await database;
      const tx = db.transaction(STORE_PHOTOS, 'readonly');
      const done = transactionResult(tx);
      const index = tx.objectStore(STORE_PHOTOS).index(questionId ? 'questionKey' : 'assessmentId');
      const results = await requestResult(index.getAll(questionId ? accessibilityQuestionKey(assessmentId, questionId) : String(assessmentId)));
      await done;
      return results;
    },
    async addPhoto(input) {
      const photo = photoRecord(input);
      return writes.run(async () => {
        const db = await database;
        const tx = db.transaction([STORE_EVALUATIONS, STORE_PHOTOS], 'readwrite');
        const done = transactionResult(tx);
        const evaluations = tx.objectStore(STORE_EVALUATIONS);
        const store = tx.objectStore(STORE_PHOTOS);
        let validationError = null;
        const get = evaluations.get(accessibilityPersonKey(photo.caseId, photo.personId));
        get.onsuccess = () => {
          const existing = get.result;
          if (!existing || existing.id !== photo.assessmentId || existing.caseId !== photo.caseId || existing.personId !== photo.personId) {
            validationError = new Error('No se puede guardar la foto: la evaluación asociada no existe o no coincide con la persona y el caso.');
            tx.abort();
            return;
          }
          const count = store.index('questionKey').count(photo.questionKey);
          count.onsuccess = () => {
            if (count.result >= MAX_ACCESSIBILITY_PHOTOS_PER_QUESTION) {
              validationError = new Error('Se permiten hasta 3 fotografías por pregunta.');
              tx.abort();
            } else store.add(photo);
          };
        };
        try { await done; }
        catch (error) { if (validationError) throw validationError; throw error; }
        return photo;
      });
    },
    async deletePhoto(id) {
      return writes.run(async () => {
        const db = await database;
        const tx = db.transaction(STORE_PHOTOS, 'readwrite');
        const done = transactionResult(tx);
        tx.objectStore(STORE_PHOTOS).delete(id);
        await done;
      });
    },
    async exportAll(caseId) {
      const db = await database;
      const tx = db.transaction([STORE_EVALUATIONS, STORE_PHOTOS], 'readonly');
      const done = transactionResult(tx);
      const [allAssessments, allPhotos] = await Promise.all([
        requestResult(tx.objectStore(STORE_EVALUATIONS).getAll()),
        requestResult(tx.objectStore(STORE_PHOTOS).index('caseId').getAll(String(caseId))),
      ]);
      await done;
      return {
        moduleId: ACCESSIBILITY_MODULE_ID,
        moduleVersion: ACCESSIBILITY_MODULE_VERSION,
        assessments: allAssessments.filter((entry) => entry.caseId === String(caseId)),
        photos: allPhotos,
      };
    },
    async clearAll() {
      return writes.clear(async () => {
        const db = await database;
        const tx = db.transaction([STORE_EVALUATIONS, STORE_PHOTOS], 'readwrite');
        const done = transactionResult(tx);
        tx.objectStore(STORE_EVALUATIONS).clear();
        tx.objectStore(STORE_PHOTOS).clear();
        await done;
      });
    },
  };
}

let sharedAccessibilityStore;
export function getAccessibilityStore() {
  if (!sharedAccessibilityStore) sharedAccessibilityStore = createIndexedDbAccessibilityStore();
  return sharedAccessibilityStore;
}
