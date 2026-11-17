import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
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

function checklistRowsById(checklist) {
  const byId = new Map();
  let section = null;
  for (let row = 1; row <= checklist.rowCount; row += 1) {
    const code = checklist.getCell(row, 1).value;
    if (typeof code === 'string') {
      const match = code.match(/^(\d{3})\s+/);
      if (match) section = match[1];
    } else if (Number.isInteger(code) && section) {
      byId.set(`${section}-${String(code).padStart(3, '0')}`, {
        row,
        code,
        text: checklist.getCell(row, 2).value,
        environment: checklist.getCell(row, 3).value
      });
    }
  }
  return byId;
}

export async function verifyResponseCellMappings(path = resolve(PROJECT_ROOT, 'excel/CASA_SEGURA_Dashboard_ICS_v2_6.xlsx')) {
  const workbook = await loadExcelJSWorkbook(path);
  const checklist = workbook.getWorksheet('BMPD - Checklist');
  const motor = workbook.getWorksheet('ICS - Motor');
  assert(checklist && motor, 'Falta la hoja Checklist o ICS - Motor.');
  const sourceRows = checklistRowsById(checklist);
  const catalogById = new Map(catalog.items.map((entry) => [entry.id, entry]));
  let checked = 0;
  for (let row = 206; row <= 789; row += 1) {
    const id = motor.getCell(row, 1).value;
    const source = sourceRows.get(id);
    const item = catalogById.get(id);
    assert(source && item, `No se encontró el ítem de checklist/catálogo para ${id}.`);
    const formula = motor.getCell(row, 5).formula ?? '';
    const match = formula.match(/'BMPD - Checklist'!\$D\$(\d+)/);
    assert(match, `La respuesta de ${id} no referencia una celda del checklist.`);
    const referencedRow = Number(match[1]);
    assert.equal(referencedRow, source.row, `Referencia incorrecta para ${id}.`);
    assert.equal(checklist.getCell(referencedRow, 1).value, source.code, `Código distinto para ${id}.`);
    assert.equal(checklist.getCell(referencedRow, 2).value, item.texto, `Texto distinto al catálogo para ${id}.`);
    checked += 1;
  }
  assert.equal(checked, 584, 'Se deben verificar las 584 filas evaluables.');
  return { checked, living: sourceRows.get('002-001').row, bathrooms: sourceRows.get('005-001').row };
}

export function isExcelAvailable() {
  const excelPath = 'C:\\Program Files\\Microsoft Office\\root\\Office16\\EXCEL.EXE';
  return process.platform === 'win32' && existsSync(excelPath);
}

export async function evaluateWorkbookFixtureWithExcel() {
  if (!isExcelAvailable()) {
    throw new Error('El test de fórmulas requiere Microsoft Excel instalado para evaluación COM.');
  }
  const sourcePath = resolve(PROJECT_ROOT, 'excel/CASA_SEGURA_Dashboard_ICS_v2_6.xlsx');
  const workbook = await loadExcelJSWorkbook(sourcePath);
  const rowsById = checklistRowsById(workbook.getWorksheet('BMPD - Checklist'));
  const responses = fictionalResponses();
  const setup = {
    occupants: [
      { row: 6, id: '01', name: 'Ana', age: 78 },
      { row: 7, id: '02', name: 'Martín', age: 45 },
      { row: 8, id: '03', name: 'Tomás', age: 3 }
    ],
    answers: Object.entries(responses).map(([id, value]) => {
      const source = rowsById.get(id);
      assert(source, `No se encontró fila de checklist para respuesta del caso: ${id}.`);
      return { row: source.row, value };
    })
  };
  const directory = await mkdtemp(join(tmpdir(), 'casa-segura-excel-'));
  const workbookCopy = join(directory, 'fixture.xlsx');
  const scriptPath = join(directory, 'evaluate.ps1');
  const powershell = `
$ErrorActionPreference = 'Stop'
$excel = $null
$book = $null
try {
  $excel = New-Object -ComObject Excel.Application
  $excel.Visible = $false
  $excel.DisplayAlerts = $false
  $excel.AskToUpdateLinks = $false
  $book = $excel.Workbooks.Open($args[0], 0, $false)
  $dashboard = $book.Worksheets.Item('CASA SEGURA - Dashboard de Resu')
  $blankTotal = [double]$dashboard.Range('C25').Value2
  $setup = ConvertFrom-Json -InputObject $args[1]
  $ficha = $book.Worksheets.Item('Ficha de Hogar')
  foreach ($person in $setup.occupants) {
    $ficha.Cells([int]$person.row, 1).Value2 = [string]$person.id
    $ficha.Cells([int]$person.row, 2).Value2 = [string]$person.name
    $ficha.Cells([int]$person.row, 3).Value2 = [double]$person.age
  }
  $motor = $book.Worksheets.Item('ICS - Motor')
  $motor.Range('D4').Value2 = 'Sí'
  $motor.Range('G4').Value2 = 'Sí'
  $checklist = $book.Worksheets.Item('BMPD - Checklist')
  foreach ($answer in $setup.answers) {
    $checklist.Cells([int]$answer.row, 4).Value2 = [string]$answer.value
  }
  $excel.CalculateFullRebuild()
  $incomeRow = 0
  $bathroomRow = 0
  for ($row = 2; $row -le 24; $row++) {
    if ($dashboard.Cells($row, 2).Value2 -eq 'Ingreso') { $incomeRow = $row }
    if ($dashboard.Cells($row, 2).Value2 -eq 'Baños') { $bathroomRow = $row }
  }
  if ($incomeRow -eq 0 -or $bathroomRow -eq 0) { throw 'No se encontraron Ingreso/Baños en Dashboard.' }
  $result = @{ blankTotal = $blankTotal; Ingreso = [double]$dashboard.Cells($incomeRow, 7).Value2; Bathrooms = [double]$dashboard.Cells($bathroomRow, 7).Value2 }
  ConvertTo-Json -InputObject $result -Compress
} finally {
  if ($book -ne $null) { $book.Close($false) | Out-Null }
  if ($excel -ne $null) { $excel.Quit() | Out-Null; [void][Runtime.InteropServices.Marshal]::ReleaseComObject($excel) }
}
`;
  try {
    await copyFile(sourcePath, workbookCopy);
    await writeFile(scriptPath, `\uFEFF${powershell}`, 'utf8');
    const run = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, workbookCopy, JSON.stringify(setup)], {
      encoding: 'utf8',
      timeout: 120_000,
      windowsHide: true
    });
    if (run.error) throw run.error;
    assert.equal(run.status, 0, `Excel COM no pudo evaluar el workbook: ${run.stderr || run.stdout}`);
    const resultLine = run.stdout.trim().split(/\r?\n/).at(-1);
    const result = JSON.parse(resultLine);
    assert.equal(result.blankTotal, 562, 'El Dashboard vacío debe contar 562 HALLAZGO.');
    assert.equal(result.Ingreso, 16.0, 'La fórmula del workbook debe calcular Ingreso 16.0.');
    assert.equal(result.Bathrooms, 25.5, 'La fórmula del workbook debe calcular Baños 25.5.');
    return result;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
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
