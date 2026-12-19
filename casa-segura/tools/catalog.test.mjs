import { describe, expect, it } from 'vitest';
import { buildCatalog, readCatalogFiles, validateCatalogFiles, validateSchema } from './catalog-lib.mjs';

describe('catálogo Casa Segura v1.1.0', () => {
  it('genera los conteos congelados y IDs desde el índice BMPD', async () => {
    const catalog = await buildCatalog();
    expect(catalog.items).toHaveLength(671);
    expect(catalog.items.filter((item) => item.tipo === 'RESERVADO')).toHaveLength(87);
    expect(catalog.items.filter((item) => item.tipo === 'ABIERTO')).toHaveLength(22);
    expect(catalog.items.filter((item) => item.tipo === 'HALLAZGO')).toHaveLength(562);
    expect(new Set(catalog.items.map((item) => item.id)).size).toBe(671);
    expect(catalog.items.find((item) => item.id === '005-001')?.ambiente).toBe('Baños');
    expect(catalog.metadata).toEqual({ catalogVersion: '1.1.0', bcics: 'v1 congelada', mv: 'v1.2' });
    await expect(validateSchema(catalog)).resolves.toBe(true);
  });

  it('expresa N/D como null con motivo y conserva los valores numéricos MV', async () => {
    const catalog = await buildCatalog();
    const unavailable = catalog.factoresMV.filter((factor) => factor.valor === null);
    expect(unavailable).toHaveLength(3);
    expect(unavailable.map((factor) => factor.factor)).toEqual([
      'Cirugía cardíaca reciente <6 meses',
      'Antihipertensivos (uso regular, sin OH documentada)',
      'Usuario de silla de ruedas (no deambula)'
    ]);
    expect(unavailable.every((factor) => factor.motivo && !String(factor.valor).includes('N/D'))).toBe(true);
    expect(catalog.factoresMV.filter((factor) => typeof factor.valor === 'number')).toHaveLength(31);
  });

  it('preserva el riesgo secundario como dato y lo declara pendiente de decisión', async () => {
    const catalog = await buildCatalog();
    expect(catalog.items.some((item) => item.riesgoSecundario !== '—')).toBe(true);
    expect(catalog.decisionesPendientes).toContainEqual(expect.objectContaining({
      id: 'riesgo-secundario-en-calculos',
      detalle: expect.stringContaining('no se usa en cálculos')
    }));
  });

  it('valida los archivos generados contra el esquema, el Excel y ambos exports de data/', async () => {
    const actual = await readCatalogFiles();
    const validation = await validateCatalogFiles();
    expect(actual.items).toHaveLength(671);
    expect(validation).toEqual({
      items: 671,
      factoresMV: 34,
      tipos: { RESERVADO: 87, ABIERTO: 22, HALLAZGO: 562 }
    });
  });
});