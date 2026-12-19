import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadExcelJSWorkbook } from './exceljs-loader.mjs';

const require = createRequire(import.meta.url);
const Ajv = require('ajv');
export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const EXPECTED_COUNTS = Object.freeze({ total: 671, RESERVADO: 87, ABIERTO: 22, HALLAZGO: 562, mv: 34 });
export const BC_FIELDS = Object.freeze([
  'Ambiente', 'Código', 'Peligro (BMPD)', 'PB (1-5)', 'Fundamento del PB', 'CCI',
  'Riesgo Dominante Primario', 'Riesgo Dominante Secundario', 'Consecuencia esperada',
  'Responsable sugerido', 'Plazo', 'Validado (Sí/No)', 'Revisó', 'Fecha de validación'
]);
const MV_DATA_FIELDS = Object.freeze([
  'riesgo', 'Factor de vulnerabilidad', 'MV sugerido', 'Fundamento (criterio metodológico Casa Segura)',
  'Referencia / Evidencia científica', 'Alcance de la evidencia', 'Auditoría', 'Nota de auditoría / acción'
]);
const MV_RISKS = new Set([
  'CAÍDA', 'QUEMADURA', 'INTOXICACIÓN / EXPOSICIÓN', 'ELECTROCUCIÓN', 'AHOGAMIENTO', 'ATRAPAMIENTO / APLASTAMIENTO'
]);

function normalizeExcelValue(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (value && typeof value === 'object') {
    if ('result' in value) return normalizeExcelValue(value.result);
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text || '').join('');
    if ('text' in value && typeof value.text === 'string') return value.text;
  }
  return value === undefined ? null : value;
}

function parseCsv(text) {
  const source = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { field += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field.length === 0) quoted = true;
    else if (char === ',') { row.push(field); field = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      if (!(row.length === 1 && row[0] === '' && rows.length === 0)) rows.push(row);
      row = [];
    } else field += char;
  }
  if (quoted) throw new Error('CSV inválido: comillas sin cerrar.');
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((entry) => !(entry.length === 1 && entry[0] === ''));
}

function objectForHeaders(headers, values) {
  return Object.fromEntries(headers.map((header, index) => [header, normalizeExcelValue(values[index])]));
}

function recordKey(row) {
  return String(row.Ambiente) + '::' + String(Number(row.Código));
}

function assertRowsEqual(label, leftRows, rightRows, fields, keyFn) {
  if (leftRows.length !== rightRows.length) {
    throw new Error(label + ': cantidad distinta (' + leftRows.length + ' vs ' + rightRows.length + ').');
  }
  const rightByKey = new Map();
  for (const row of rightRows) {
    const key = keyFn(row);
    if (rightByKey.has(key)) throw new Error(label + ': clave duplicada en destino: ' + key);
    rightByKey.set(key, row);
  }
  for (const left of leftRows) {
    const key = keyFn(left);
    const right = rightByKey.get(key);
    if (!right) throw new Error(label + ': falta la clave ' + key + '.');
    for (const field of fields) {
      if (!assertValueEqual(left[field], right[field])) {
        throw new Error(label + ': diferencia en ' + key + ', campo "' + field + '": ' + JSON.stringify(left[field]) + ' vs ' + JSON.stringify(right[field]));
      }
    }
  }
}

function assertValueEqual(left, right) {
  return Object.is(left, right) || (left instanceof Date && right === left.toISOString().slice(0, 10));
}

function asCsvValue(header, value) {
  if (value === '') return null;
  if ((header === 'Código' || header === 'PB (1-5)') && /^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  return value;
}

async function readWorkbook(root) {
  const workbook = await loadExcelJSWorkbook(resolve(root, 'excel/CASA_SEGURA_Dashboard_ICS_v2_6.xlsx'));
  const bcSheet = workbook.getWorksheet('BC-ICS');
  const mvSheet = workbook.getWorksheet('MV - Multiplicadores');
  const bmpdSheet = workbook.getWorksheet('BMPD - Checklist');
  if (!bcSheet || !mvSheet || !bmpdSheet) throw new Error('Faltan hojas fuente requeridas en el libro Excel.');
  const bcHeaders = bcSheet.getRow(4).values.slice(1).map(normalizeExcelValue);
  assert.deepStrictEqual(bcHeaders, BC_FIELDS, 'Los encabezados BC-ICS del Excel cambiaron.');
  const excelItems = [];
  for (let rowNumber = 5; rowNumber <= bcSheet.rowCount; rowNumber += 1) {
    const record = objectForHeaders(BC_FIELDS, BC_FIELDS.map((_, index) => bcSheet.getRow(rowNumber).getCell(index + 1).value));
    if (record.Ambiente == null && record.Código == null) continue;
    excelItems.push(record);
  }
  const environmentMap = new Map();
  const environmentExpectedCounts = new Map();
  for (let rowNumber = 3; rowNumber <= bmpdSheet.rowCount; rowNumber += 1) {
    const label = normalizeExcelValue(bmpdSheet.getRow(rowNumber).getCell(16).value);
    const count = normalizeExcelValue(bmpdSheet.getRow(rowNumber).getCell(17).value);
    if (typeof label !== 'string') continue;
    const match = label.match(/^(\d{3})\s*·\s*(.+)$/);
    if (!match) continue;
    const [, environmentId, name] = match;
    if (environmentMap.has(name)) throw new Error('Ambiente duplicado en el índice BMPD: ' + name);
    environmentMap.set(name, environmentId);
    environmentExpectedCounts.set(name, Number(count));
  }
  if (environmentMap.size !== 23) throw new Error('El índice BMPD debe definir 23 ambientes; detectados: ' + environmentMap.size + '.');
  const observedByEnvironment = new Map();
  for (const row of excelItems) observedByEnvironment.set(row.Ambiente, (observedByEnvironment.get(row.Ambiente) || 0) + 1);
  for (const [name, expected] of environmentExpectedCounts) {
    if (observedByEnvironment.get(name) !== expected) throw new Error('Conteo distinto para ambiente ' + name + ': BMPD=' + expected + ', BC-ICS=' + observedByEnvironment.get(name) + '.');
  }
  for (const name of observedByEnvironment.keys()) if (!environmentMap.has(name)) throw new Error('Ambiente de BC-ICS no presente en el índice BMPD: ' + name + '.');

  const mvHeaders = mvSheet.getRow(5).values.slice(1).map(normalizeExcelValue);
  if (mvHeaders[1] !== 'Factor de vulnerabilidad' || mvHeaders[2] !== 'MV sugerido') throw new Error('Encabezados inesperados en la hoja MV.');
  const excelFactors = [];
  let currentRisk = null;
  for (let rowNumber = 7; rowNumber <= mvSheet.rowCount; rowNumber += 1) {
    const values = Array.from({ length: 8 }, (_, index) => normalizeExcelValue(mvSheet.getRow(rowNumber).getCell(index + 1).value));
    if (typeof values[0] === 'string' && MV_RISKS.has(values[0]) && values.every((value) => value === values[0])) {
      currentRisk = values[0];
      continue;
    }
    const factorName = values[1];
    const mvValue = values[2];
    const hasCatalogValue = typeof mvValue === 'number' || (typeof mvValue === 'string' && mvValue.startsWith('N/D'));
    if (!hasCatalogValue || typeof factorName !== 'string' || !factorName.trim() || factorName === 'Factor de vulnerabilidad') continue;
    if (!currentRisk) throw new Error('Factor MV sin categoría de riesgo en la fila ' + rowNumber + '.');
    excelFactors.push({
      riesgo: currentRisk,
      'Factor de vulnerabilidad': factorName,
      'MV sugerido': values[2],
      'Fundamento (criterio metodológico Casa Segura)': values[3],
      'Referencia / Evidencia científica': values[4],
      'Alcance de la evidencia': values[5],
      'Auditoría': values[6],
      'Nota de auditoría / acción': values[7]
    });
  }
  return { excelItems, excelFactors, environmentMap };
}

function buildCsvRecords(csvText) {
  const [headers, ...rows] = parseCsv(csvText);
  if (!headers) throw new Error('CSV BC-ICS vacío.');
  assert.deepStrictEqual(headers, BC_FIELDS, 'Los encabezados de data/bc_ics.csv no coinciden con BC-ICS v1.');
  return rows.map((values) => Object.fromEntries(headers.map((header, index) => [header, asCsvValue(header, values[index] ?? '')])));
}

function classifyItem(row) {
  if (row['Peligro (BMPD)'] === 'RESERVADO') return 'RESERVADO';
  if (row['Peligro (BMPD)'] === 'Otro peligro identificado por el inspector.') return 'ABIERTO';
  return 'HALLAZGO';
}

function assertItemCounts(items) {
  const counts = { total: items.length, RESERVADO: 0, ABIERTO: 0, HALLAZGO: 0 };
  for (const item of items) counts[item.tipo] += 1;
  if (JSON.stringify(counts) !== JSON.stringify({ total: EXPECTED_COUNTS.total, RESERVADO: EXPECTED_COUNTS.RESERVADO, ABIERTO: EXPECTED_COUNTS.ABIERTO, HALLAZGO: EXPECTED_COUNTS.HALLAZGO })) {
    throw new Error('Conteos de catálogo inesperados: ' + JSON.stringify(counts));
  }
  const ids = new Set(items.map((item) => item.id));
  if (ids.size !== items.length) throw new Error('Hay IDs de ítem duplicados.');
}

export async function buildCatalog(root = PROJECT_ROOT) {
  const { excelItems, excelFactors, environmentMap } = await readWorkbook(root);
  const jsonItems = JSON.parse(await readFile(resolve(root, 'data/bc_ics.json'), 'utf8'));
  const csvItems = buildCsvRecords(await readFile(resolve(root, 'data/bc_ics.csv'), 'utf8'));
  const jsonFactors = JSON.parse(await readFile(resolve(root, 'data/mv.json'), 'utf8'));
  if (!Array.isArray(jsonItems) || !Array.isArray(jsonFactors)) throw new Error('Los archivos JSON de data/ deben contener listas.');
  assertRowsEqual('BC-ICS Excel vs data/bc_ics.json', excelItems, jsonItems, BC_FIELDS, recordKey);
  assertRowsEqual('BC-ICS Excel vs data/bc_ics.csv', excelItems, csvItems, BC_FIELDS, recordKey);
  assertRowsEqual('MV Excel vs data/mv.json', excelFactors, jsonFactors, MV_DATA_FIELDS, (row) => row.riesgo + '::' + row['Factor de vulnerabilidad']);
  if (excelItems.length !== EXPECTED_COUNTS.total) throw new Error('Se esperaban 671 ítems en el Excel; se encontraron ' + excelItems.length + '.');
  if (excelFactors.length !== EXPECTED_COUNTS.mv) throw new Error('Se esperaban ' + EXPECTED_COUNTS.mv + ' factores MV; se encontraron ' + excelFactors.length + '.');

  const items = excelItems.map((row) => {
    const environmentId = environmentMap.get(row.Ambiente);
    const code = Number(row.Código);
    if (!environmentId || !Number.isInteger(code) || code < 1 || code > 999) throw new Error('No se puede formar ID estable para ' + row.Ambiente + ' / ' + row.Código + '.');
    return {
      id: environmentId + '-' + String(code).padStart(3, '0'),
      ambiente: row.Ambiente,
      texto: row['Peligro (BMPD)'],
      tipo: classifyItem(row),
      pb: row['PB (1-5)'],
      cci: row.CCI,
      riesgoPrimario: row['Riesgo Dominante Primario'],
      riesgoSecundario: row['Riesgo Dominante Secundario'],
      consecuencia: row['Consecuencia esperada'],
      responsable: row['Responsable sugerido'],
      plazo: row.Plazo,
      trazabilidad: {
        validado: row['Validado (Sí/No)'],
        'revisó': row.Revisó,
        fecha: row['Fecha de validación']
      }
    };
  });
  assertItemCounts(items);
  const factoresMV = excelFactors.map((row) => {
    const isUnavailable = typeof row['MV sugerido'] === 'string' && /^N\/D\b/.test(row['MV sugerido']);
    return {
      riesgo: row.riesgo,
      factor: row['Factor de vulnerabilidad'],
      valor: isUnavailable ? null : row['MV sugerido'],
      motivo: isUnavailable ? row['Nota de auditoría / acción'] : null,
      fundamento: row['Fundamento (criterio metodológico Casa Segura)'],
      referencia: row['Referencia / Evidencia científica'],
      alcance: row['Alcance de la evidencia'],
      auditoria: row['Auditoría'],
      nota: row['Nota de auditoría / acción']
    };
  });
  return {
    metadata: { catalogVersion: '1.1.0', bcics: 'v1 congelada', mv: 'v1.2' },
    items,
    factoresMV,
    decisionesPendientes: [{
      id: 'riesgo-secundario-en-calculos',
      detalle: 'Riesgo secundario se conserva como dato; no se usa en cálculos hasta una decisión metodológica explícita.'
    }]
  };
}

export async function validateSchema(catalog, root = PROJECT_ROOT) {
  const schema = JSON.parse(await readFile(resolve(root, 'catalog/schema/catalog.schema.json'), 'utf8'));
  const ajv = new Ajv({ allErrors: true, strict: true });
  const validate = ajv.compile(schema);
  if (!validate(catalog)) throw new Error('Catálogo inválido según JSON Schema: ' + ajv.errorsText(validate.errors, { separator: '; ' }));
  assertItemCounts(catalog.items);
  const unavailable = catalog.factoresMV.filter((factor) => factor.valor === null);
  if (unavailable.some((factor) => typeof factor.motivo !== 'string' || !factor.motivo.trim())) throw new Error('Todo factor MV nulo debe incluir un motivo.');
  return true;
}

export async function writeCatalog(catalog, root = PROJECT_ROOT) {
  const directory = resolve(root, 'catalog');
  await mkdir(directory, { recursive: true });
  const files = [
    ['metadata.json', catalog.metadata],
    ['items.json', catalog.items],
    ['factores-mv.json', catalog.factoresMV],
    ['decisiones-pendientes.json', catalog.decisionesPendientes]
  ];
  for (const [name, value] of files) await writeFile(resolve(directory, name), JSON.stringify(value, null, 2) + '\n', 'utf8');
}

export async function readCatalogFiles(root = PROJECT_ROOT) {
  const directory = resolve(root, 'catalog');
  return {
    metadata: JSON.parse(await readFile(resolve(directory, 'metadata.json'), 'utf8')),
    items: JSON.parse(await readFile(resolve(directory, 'items.json'), 'utf8')),
    factoresMV: JSON.parse(await readFile(resolve(directory, 'factores-mv.json'), 'utf8')),
    decisionesPendientes: JSON.parse(await readFile(resolve(directory, 'decisiones-pendientes.json'), 'utf8'))
  };
}

export async function validateCatalogFiles(root = PROJECT_ROOT) {
  const actual = await readCatalogFiles(root);
  await validateSchema(actual, root);
  const expected = await buildCatalog(root);
  assert.deepStrictEqual(actual, expected, 'Los archivos de catalog/ no coinciden con el Excel y data/. Ejecutá npm run catalog:generate.');
  return { items: actual.items.length, factoresMV: actual.factoresMV.length, tipos: { RESERVADO: 87, ABIERTO: 22, HALLAZGO: 562 } };
}
