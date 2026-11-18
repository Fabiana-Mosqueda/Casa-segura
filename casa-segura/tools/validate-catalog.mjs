import { validateCatalogFiles } from './catalog-lib.mjs';

try {
  const result = await validateCatalogFiles();
  console.log('Catálogo válido: ' + result.items + ' ítems (' + result.tipos.RESERVADO + ' RESERVADO, ' + result.tipos.ABIERTO + ' ABIERTO, ' + result.tipos.HALLAZGO + ' HALLAZGO), ' + result.factoresMV + ' factores MV; Excel = data/ = catalog/.');
} catch (error) {
  console.error('Validación fallida: ' + error.message);
  process.exitCode = 1;
}