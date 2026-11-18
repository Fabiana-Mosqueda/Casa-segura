import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const JSZip = require('jszip');
const ExcelJS = require('exceljs');

// Artifact Tool exports valid default spreadsheet namespaces using an `x:` prefix.
// ExcelJS currently expects unprefixed OOXML tags, so normalize the in-memory copy.
export async function loadExcelJSWorkbook(path) {
  const zip = await JSZip.loadAsync(await readFile(path));
  for (const name of Object.keys(zip.files)) {
    if (!name.startsWith('xl/') || !name.endsWith('.xml')) continue;
    let xml = await zip.file(name).async('string');
    if (!xml.includes('<x:')) continue;
    xml = xml.replaceAll('<x:', '<').replaceAll('</x:', '</')
      .replace('xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"',
        'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"');
    zip.file(name, xml);
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await zip.generateAsync({ type: 'nodebuffer' }));
  return workbook;
}
