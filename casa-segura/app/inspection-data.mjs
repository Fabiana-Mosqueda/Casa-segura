export const DEFAULT_INSTANCE_ID = 'principal';
export const MAX_PHOTOS_PER_ITEM = 3;
const DATABASE_NAME = 'casa-segura-inspection';
const DATABASE_VERSION = 1;
const STORE_ITEMS = 'items';
const STORE_PHOTOS = 'photos';
const STORE_VISITS = 'visits';

export function itemRecordKey(idAmbienteInstancia, idItem) {
  if (!idAmbienteInstancia || !idItem) throw new Error('Se requieren idAmbienteInstancia e idItem.');
  return JSON.stringify([String(idAmbienteInstancia), String(idItem)]);
}
function ensureItemRecord(record) {
  const idAmbienteInstancia = record.idAmbienteInstancia || DEFAULT_INSTANCE_ID;
  const idItem = String(record.idItem || '');
  return { ...record, idAmbienteInstancia, idItem, key: itemRecordKey(idAmbienteInstancia, idItem), nota: String(record.nota || ''), respuesta: record.respuesta ?? null, accionesCorrectivas: Array.isArray(record.accionesCorrectivas) ? record.accionesCorrectivas : [] };
}

function mergeItemRecord(currentRecord, incomingRecord) {
  const incoming = ensureItemRecord(incomingRecord);
  const current = ensureItemRecord(currentRecord || { idAmbienteInstancia: incoming.idAmbienteInstancia, idItem: incoming.idItem });
  const requestedAnswer = Object.hasOwn(incomingRecord, 'respuesta') ? incomingRecord.respuesta ?? null : current.respuesta;
  const hasCorrectiveActions = current.accionesCorrectivas.length > 0;
  if (hasCorrectiveActions && requestedAnswer !== 'No') {
    throw new Error('No se puede modificar ni borrar la respuesta Hay peligro (No): el ítem tiene acciones correctivas registradas.');
  }
  const hasIncomingAnswerTimestamp = Object.hasOwn(incomingRecord, 'respuestaRegistradaEn');
  const currentHasAnswerTimestamp = Object.hasOwn(currentRecord || {}, 'respuestaRegistradaEn');
  if (hasCorrectiveActions && hasIncomingAnswerTimestamp && (!currentHasAnswerTimestamp || !Object.is(incomingRecord.respuestaRegistradaEn, current.respuestaRegistradaEn))) {
    throw new Error('No se puede modificar ni borrar la marca temporal del hallazgo original: el ítem tiene acciones correctivas registradas.');
  }
  return ensureItemRecord({ ...current, ...incoming, respuesta: requestedAnswer, accionesCorrectivas: current.accionesCorrectivas });
}

export function createCorrectiveAction({ descripcion, hallazgoOriginal, catalogVersion, now = () => new Date(), idFactory = () => globalThis.crypto?.randomUUID?.() || 'accion-' + Date.now() + '-' + Math.random().toString(36).slice(2) } = {}) {
  const text = String(descripcion || '').trim();
  if (!text) throw new Error('Describí la acción correctiva realizada.');
  if (!hallazgoOriginal || hallazgoOriginal.respuesta !== 'No') throw new Error('La acción debe conservar un hallazgo original Hay peligro (No).');
  const fechaHora = now().toISOString();
  return {
    id: idFactory(),
    fechaHora,
    descripcion: text,
    catalogVersion: catalogVersion || hallazgoOriginal.catalogVersion || null,
    hallazgoOriginal: {
      respuesta: 'No',
      respuestaRegistradaEn: hallazgoOriginal.respuestaRegistradaEn || null,
      nota: String(hallazgoOriginal.nota || ''),
      catalogVersion: hallazgoOriginal.catalogVersion || catalogVersion || null,
    },
  };
}

function appendAction(record, action) {
  if (action?.hallazgoOriginal?.respuesta !== 'No') throw new Error('La acción debe conservar el hallazgo original Hay peligro (No).');
  if (record.respuesta !== 'No') throw new Error('Solo se registra una acción correctiva si el hallazgo original sigue siendo Hay peligro (No).');
  if ((record.respuestaRegistradaEn || null) !== (action.hallazgoOriginal.respuestaRegistradaEn || null)) throw new Error('El hallazgo cambió desde que se preparó la acción correctiva; recargá el ítem y volvé a verificarlo.');
  if (record.accionesCorrectivas.some((entry) => entry.id === action.id)) return record;
  return ensureItemRecord({ ...record, respuesta: 'No', accionesCorrectivas: [...record.accionesCorrectivas, action] });
}
export function createInMemoryInspectionStore() {
  const items = new Map(); const photos = new Map(); let visit = null;
  return {
    async getItemRecord(instanceId, itemId) { return items.get(itemRecordKey(instanceId, itemId)) || null; },
    async saveItemRecord(record) { const value = mergeItemRecord(items.get(itemRecordKey(record.idAmbienteInstancia || DEFAULT_INSTANCE_ID, record.idItem)) || null, record); items.set(value.key, value); return value; },
    async addCorrectiveAction(instanceId, itemId, action) { const key = itemRecordKey(instanceId, itemId); const current = items.get(key) || ensureItemRecord({ idAmbienteInstancia: instanceId, idItem: itemId }); const updated = appendAction(current, action); items.set(key, updated); return updated; },
    async listPhotos(instanceId, itemId) { const key = itemRecordKey(instanceId, itemId); return [...photos.values()].filter((photo) => photo.itemKey === key); },
    async addPhoto(photo) { const itemKey = itemRecordKey(photo.idAmbienteInstancia, photo.idItem); if ([...photos.values()].filter((entry) => entry.itemKey === itemKey).length >= MAX_PHOTOS_PER_ITEM) throw new Error('Se permiten hasta 3 fotos por ítem.'); const saved = { ...photo, itemKey }; photos.set(saved.id, saved); return saved; },
    async deletePhoto(id) { photos.delete(id); },
    async getVisit() { return visit; },
    async saveVisit(value) { visit = { ...value, id: 'principal' }; return visit; },
    async clearAll() { items.clear(); photos.clear(); visit = null; },
    async exportAll() { return { items: [...items.values()], photos: [...photos.values()], visit }; },
  };
}
function requestResult(request) { return new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error || new Error('Error de IndexedDB.')); }); }
function transactionResult(tx) { return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error || new Error('Error en la transacción IndexedDB.')); tx.onabort = () => reject(tx.error || new Error('Transacción IndexedDB cancelada.')); }); }
export function createIndexedDbInspectionStore(indexedDBApi = globalThis.indexedDB) {
  if (!indexedDBApi) throw new Error('IndexedDB no está disponible en este navegador.');
  const database = new Promise((resolve, reject) => {
    const request = indexedDBApi.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => { const db = request.result; if (!db.objectStoreNames.contains(STORE_ITEMS)) db.createObjectStore(STORE_ITEMS, { keyPath: 'key' }); if (!db.objectStoreNames.contains(STORE_PHOTOS)) { const store = db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' }); store.createIndex('itemKey', 'itemKey', { unique: false }); } if (!db.objectStoreNames.contains(STORE_VISITS)) db.createObjectStore(STORE_VISITS, { keyPath: 'id' }); };
    request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error || new Error('No se pudo abrir IndexedDB.'));
  });
  return {
    async getItemRecord(instanceId, itemId) { const db = await database; const tx = db.transaction(STORE_ITEMS, 'readonly'); const done = transactionResult(tx); const value = await requestResult(tx.objectStore(STORE_ITEMS).get(itemRecordKey(instanceId, itemId))); await done; return value || null; },
    async saveItemRecord(record) { const db = await database; const tx = db.transaction(STORE_ITEMS, 'readwrite'); const done = transactionResult(tx); const store = tx.objectStore(STORE_ITEMS); const key = itemRecordKey(record.idAmbienteInstancia || DEFAULT_INSTANCE_ID, record.idItem); let validationError = null; const get = store.get(key); get.onsuccess = () => { try { store.put(mergeItemRecord(get.result || null, record)); } catch (error) { validationError = error; tx.abort(); } }; try { await done; } catch (error) { if (validationError) throw validationError; throw error; } return this.getItemRecord(record.idAmbienteInstancia || DEFAULT_INSTANCE_ID, record.idItem); },
    async addCorrectiveAction(instanceId, itemId, action) { const db = await database; const tx = db.transaction(STORE_ITEMS, 'readwrite'); const done = transactionResult(tx); const store = tx.objectStore(STORE_ITEMS); const key = itemRecordKey(instanceId, itemId); let validationError = null; const get = store.get(key); get.onsuccess = () => { try { const current = ensureItemRecord(get.result || { idAmbienteInstancia: instanceId, idItem: itemId }); store.put(appendAction(current, action)); } catch (error) { validationError = error; tx.abort(); } }; try { await done; } catch (error) { if (validationError) throw validationError; throw error; } return this.getItemRecord(instanceId, itemId); },
    async listPhotos(instanceId, itemId) { const db = await database; const tx = db.transaction(STORE_PHOTOS, 'readonly'); const done = transactionResult(tx); const values = await requestResult(tx.objectStore(STORE_PHOTOS).index('itemKey').getAll(itemRecordKey(instanceId, itemId))); await done; return values; },
    async addPhoto(photo) { const db = await database; const tx = db.transaction(STORE_PHOTOS, 'readwrite'); const done = transactionResult(tx); const store = tx.objectStore(STORE_PHOTOS); const itemKey = itemRecordKey(photo.idAmbienteInstancia, photo.idItem); let full = false; const get = store.index('itemKey').getAll(itemKey); get.onsuccess = () => { if (get.result.length >= MAX_PHOTOS_PER_ITEM) full = true; else store.put({ ...photo, itemKey }); }; await done; if (full) throw new Error('Se permiten hasta 3 fotos por ítem.'); return { ...photo, itemKey }; },
    async deletePhoto(id) { const db = await database; const tx = db.transaction(STORE_PHOTOS, 'readwrite'); const done = transactionResult(tx); tx.objectStore(STORE_PHOTOS).delete(id); await done; },
    async getVisit() { const db = await database; const tx = db.transaction(STORE_VISITS, 'readonly'); const done = transactionResult(tx); const value = await requestResult(tx.objectStore(STORE_VISITS).get('principal')); await done; return value || null; },
    async saveVisit(value) { const db = await database; const tx = db.transaction(STORE_VISITS, 'readwrite'); const done = transactionResult(tx); const saved = { ...value, id: 'principal' }; tx.objectStore(STORE_VISITS).put(saved); await done; return saved; },
    async exportAll() { const db = await database; const tx = db.transaction([STORE_ITEMS, STORE_PHOTOS, STORE_VISITS], 'readonly'); const done = transactionResult(tx); const [itemValues, photoValues, visit] = await Promise.all([requestResult(tx.objectStore(STORE_ITEMS).getAll()), requestResult(tx.objectStore(STORE_PHOTOS).getAll()), requestResult(tx.objectStore(STORE_VISITS).get('principal'))]); await done; return { items: itemValues, photos: photoValues, visit: visit || null }; },
    async clearAll() { const db = await database; const tx = db.transaction([STORE_ITEMS, STORE_PHOTOS, STORE_VISITS], 'readwrite'); const done = transactionResult(tx); for (const name of [STORE_ITEMS, STORE_PHOTOS, STORE_VISITS]) tx.objectStore(name).clear(); await done; },
  };
}
export async function processImageEvidence(file, {
  createImageBitmapFn = globalThis.createImageBitmap,
  createCanvasFn = () => document.createElement('canvas'),
  cryptoApi = globalThis.crypto,
  now = () => new Date(),
  idFactory = () => cryptoApi.randomUUID(),
} = {}) {
  if (!file?.type?.startsWith('image/')) throw new Error('Elegí una imagen.');
  if (!createImageBitmapFn || !cryptoApi?.subtle) throw new Error('Este navegador no permite procesar la foto de forma segura.');
  const bitmap = await createImageBitmapFn(file);
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = createCanvasFn();
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('No se pudo preparar la imagen.');
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((value) => value ? resolve(value) : reject(new Error('No se pudo comprimir la foto.')), 'image/jpeg', 0.7);
    });
    const digest = await cryptoApi.subtle.digest('SHA-256', await blob.arrayBuffer());
    const hashSha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
    return { id: idFactory(), fechaHora: now().toISOString(), hashSha256, mimeType: 'image/jpeg', width, height, blob };
  } finally {
    bitmap.close?.();
  }
}

export async function processPhoto(file, options = {}) {
  const {
    idAmbienteInstancia = DEFAULT_INSTANCE_ID,
    idItem,
    catalogVersion,
  } = options;
  if (!idItem || !catalogVersion) throw new Error('Faltan el ID del ítem o la versión del catálogo.');
  const processed = await processImageEvidence(file, options);
  return { ...processed, idAmbienteInstancia, idItem: String(idItem), catalogVersion };
}

let sharedStore;
export function getInspectionStore() { if (!sharedStore) sharedStore = createIndexedDbInspectionStore(); return sharedStore; }
