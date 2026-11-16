import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateICS } from '../engine/ics-engine.mjs';
import { loadExcelJSWorkbook } from './exceljs-loader.mjs';
export const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const catalog = {
  metadata: JSON.parse(await readFile(resolve(PROJECT_ROOT, 'catalog/metadata.json'), 'utf8')),
  items: JSON.parse(await readFile(resolve(PROJECT_ROOT, 'catalog/items.json'), 'utf8')),
  factoresMV: JSON.parse(await readFile(resolve(PROJECT_ROOT, 'catalog/factores-mv.json'), 'utf8'))
};

const FIXTURE_OCCUPANTS = [
  { id: 'ana', name: 'Ana', age: 78, factors: ['Post-operatorio de CADERA <6 meses', 'Medicación sedante, hipnótica o benzodiacepinas'] },
  { id: 'martin', name: 'Martín', age: 45, factors: [] },
  { id: 'tomas', name: 'Tomás', age: 3, factors: [] }
];

function item(environment, code) {
  const suffix = '-' + String(code).padStart(3, '0');
  const found = catalog.items.find((entry) => entry.ambiente === environment && entry.id.endsWith(suffix));
  if (!found) throw new Error(`No existe ${environment} ítem ${code} en el catálogo.`);
  return found;
}

function fictionalResponses() {
  const responses = {};
  for (const [environment, entries] of Object.entries({
    Ingreso: { 1: 'No', 2: 'No', 3: 'Sí', 4: 'No', 5: 'N/C', 6: 'Sí', 7: 'No', 8: 'Sí', 9: 'Sí', 10: 'N/O' },
    Baños: { 1: 'No', 2: 'No', 3: 'N/C', 4: 'Sí', 5: 'No', 6: 'Sí', 7: 'No', 8: 'No', 9: 'No' }
  })) {
    for (const [code, answer] of Object.entries(entries)) responses[item(environment, Number(code)).id] = answer;
  }
  return responses;
}

const AGE_FACTORS = {
  'CAÍDA': { older75: 'Adulto mayor 75+ años', older65: 'Adulto mayor 65–74 años', child: 'Niño menor de 5 años' },
  'QUEMADURA': { older65: 'Adulto mayor con sensibilidad térmica reducida', child: 'Niño menor de 5 años' },
  'AHOGAMIENTO': { child: 'Niño menor de 5 años' },
  'INTOXICACIÓN / EXPOSICIÓN': { child: 'Niño menor de 5 años' },
  'ELECTROCUCIÓN': { child: 'Niño menor de 5 años' },
  'ATRAPAMIENTO / APLASTAMIENTO': { child: 'Niño menor de 5 años' }
};

function ageFactor(age, risk) {
  if (age == null) return null;
  if (risk === 'CAÍDA') {
    if (age >= 75) return AGE_FACTORS[risk].older75;
    if (age >= 65) return AGE_FACTORS[risk].older65;
  }
  if (age >= 65 && AGE_FACTORS[risk]?.older65) return AGE_FACTORS[risk].older65;
  if (age < 5 && AGE_FACTORS[risk]?.child) return AGE_FACTORS[risk].child;
  return null;
}

// Independent mirror of the rows written to “ICS - Motor”.
export function calculateDashboardMirror({ responses, occupants }) {
  const perEnvironment = {};
  for (const environment of ['Ingreso', 'Baños']) {
    let ics = 0;
    for (const candidate of catalog.items) {
      if (candidate.ambiente !== environment || candidate.tipo !== 'HALLAZGO' || responses[candidate.id] !== 'No' || candidate.cci === 'Sí') continue;
      const risk = String(candidate.riesgoPrimario).trim().replace(/\s+/g, ' ').toLocaleUpperCase('es-AR');
      const applicableMV = occupants.map((occupant) => {
        const available = catalog.factoresMV.filter((factor) => factor.riesgo === risk);
        const selectedNames = new Set(occupant.factors);
        const automatic = ageFactor(occupant.age, risk);
        const selected = [];
        if (automatic) {
          const match = available.find((factor) => factor.factor === automatic);
          if (match) selected.push(match);
        }
        for (const factor of available) {
          if (selectedNames.has(factor.factor) && !selected.some((chosen) => chosen.factor === factor.factor)) selected.push(factor);
        }
        if (risk === 'CAÍDA' && selected.length >= 2) return 2.0;
        return selected.length ? Math.max(...selected.map((factor) => factor.valor ?? 1.0)) : 1.0;
      });
      const mv = applicableMV.length ? Math.max(...applicableMV) : 1.0;
      ics += candidate.pb * mv;
    }
    perEnvironment[environment] = ics;
  }
  return perEnvironment;
}

export function calculateFictionalCase() {
  const responses = fictionalResponses();
  const motor = calculateICS({ catalog, responses, occupants: FIXTURE_OCCUPANTS });
  const dashboard = calculateDashboardMirror({ responses, occupants: FIXTURE_OCCUPANTS });
  return { motor, dashboard };
}

export async function verifyDashboardWorkbook(path = resolve(PROJECT_ROOT, 'excel/CASA_SEGURA_Dashboard_ICS_v2_6.xlsx')) {
  const workbook = await loadExcelJSWorkbook(path);
  const dashboard = workbook.getWorksheet('CASA SEGURA - Dashboard de Resu');
  const motor = workbook.getWorksheet('ICS - Motor');
  const bc = workbook.getWorksheet('BC-ICS');
  assert(dashboard && motor && bc, 'Falta una hoja requerida del Dashboard o del motor auxiliar.');

  const formulas = {
    ics: dashboard.getCell('G2').formula,
    status: dashboard.getCell('H2').formula,
    pending: dashboard.getCell('I2').formula,
    coverage: dashboard.getCell('J2').formula,
    itemPB: motor.getCell('F206').formula,
    itemCCI: motor.getCell('G206').formula,
    itemMV: motor.getCell('I206').formula,
    itemICS: motor.getCell('J206').formula,
    mvSource: motor.getCell('E35').formula,
    fallCount: motor.getCell('F35').formula,
    cciVeto: motor.getCell('K206').formula
    ,itemResponse: motor.getCell('E206').formula
    ,itemCounted: motor.getCell('M206').formula
    ,total: dashboard.getCell('C2').formula
  };
  assert.match(formulas.ics, /'ICS - Motor'!\$J\$206:\$J\$789/);
  assert.match(formulas.status, /'ICS - Motor'!\$K\$206:\$K\$789/);
  assert.match(formulas.pending, /N\/C/);
  assert.match(formulas.coverage, /\(D2\+E2\)\/\(C2-/);
  assert.match(formulas.itemPB, /'BC-ICS'!\$D\$5/);
  assert.match(formulas.itemCCI, /'BC-ICS'!\$F\$5/);
  assert.match(formulas.itemMV, /MAXIFS\(\$G\$35:\$G\$202/);
  assert.match(formulas.mvSource, /'MV - Multiplicadores'!/);
  assert.match(formulas.fallCount, /\$D\$4="Sí"/);
  assert.match(formulas.fallCount, /\$G\$4="Sí"/);
  assert.match(formulas.itemICS, /F206\*I206/);
  assert.match(formulas.itemICS, /G206<>"Sí"/);
  assert.match(formulas.cciVeto, /AND\(E206="No",G206="Sí"\)/);
  assert.match(formulas.itemResponse, /IF\('BMPD - Checklist'!\$D\$14=""/);
  assert.match(formulas.itemCounted, /D206="HALLAZGO"/);
  assert.match(formulas.itemCounted, /D206="ABIERTO"/);
  assert.match(formulas.itemCounted, /E206<>""/);
  assert.match(formulas.total, /"HALLAZGO"/);
  assert.match(formulas.total, /"ABIERTO"/);
  assert.match(formulas.total, /\$M\$206:\$M\$789,1/);
  assert.equal(bc.getRow(4).cellCount, 14, 'La BC-ICS v1 debe conservar sus 14 columnas.');
  return formulas;
}

export async function verifyExcelEngineCase() {
  const { motor, dashboard } = calculateFictionalCase();
  assert.equal(motor.porAmbiente.Ingreso.ics, 16.0);
  assert.equal(motor.porAmbiente.Baños.ics, 25.5);
  assert.equal(dashboard.Ingreso, motor.porAmbiente.Ingreso.ics);
  assert.equal(dashboard.Baños, motor.porAmbiente.Baños.ics);
  await verifyDashboardWorkbook();
  return { Ingreso: dashboard.Ingreso, Baños: dashboard.Baños };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await verifyExcelEngineCase();
  console.log(`Excel ↔ motor verificado: Ingreso ${result.Ingreso.toFixed(1)}; Baños ${result.Baños.toFixed(1)}.`);
}
