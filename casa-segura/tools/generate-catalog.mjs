import { buildCatalog, validateSchema, writeCatalog, EXPECTED_COUNTS } from './catalog-lib.mjs';

try {
  const catalog = await buildCatalog();
  await validateSchema(catalog);
  await writeCatalog(catalog);
  console.log('Catálogo generado: ' + catalog.items.length + ' ítems (' + EXPECTED_COUNTS.RESERVADO + ' reservados, ' + EXPECTED_COUNTS.ABIERTO + ' abiertos, ' + EXPECTED_COUNTS.HALLAZGO + ' hallazgos) y ' + catalog.factoresMV.length + ' factores MV.');
} catch (error) {
  console.error('No se generó catalog/: ' + error.message);
  process.exitCode = 1;
}