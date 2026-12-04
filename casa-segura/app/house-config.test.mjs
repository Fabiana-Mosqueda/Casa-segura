import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createHouseConfig, HouseConfigValidationError } from './house-config.mjs';

const catalogItems = JSON.parse(readFileSync(new URL('../catalog/items.json', import.meta.url), 'utf8'));
const catalogEnvironmentIds = new Set(catalogItems.map((item) => item.id.split('-')[0]));
const environmentId = (name) => {
  const item = catalogItems.find((entry) => entry.ambiente === name);
  if (!item) throw new Error(`Falta el ambiente de catálogo ${name}.`);
  return item.id.split('-')[0];
};
const level = (id, name, order) => ({ id, name, order });
const space = (id, name, type, levelIds, catalogEnvironmentId) => ({ id, name, type, levelIds, ...(catalogEnvironmentId ? { catalogEnvironmentId } : {}) });
function base(overrides = {}) {
  return {
    schemaVersion: 1,
    houseId: 'house-01',
    revision: 1,
    levels: [level('level-pb', 'Planta baja', 0)],
    spaces: [space('space-ingreso', 'Ingreso', 'INGRESO', ['level-pb'], environmentId('Ingreso'))],
    relations: [],
    accessRoutes: [],
    evaluationUnits: [{ id: 'eval-ingreso', name: 'Ingreso', spaceIds: ['space-ingreso'], scope: 'INDEPENDENT' }],
    ...overrides,
  };
}
const create = (input) => createHouseConfig(input, { catalogEnvironmentIds });

describe('modelo físico de configuración flexible', () => {
  it('registra el ingreso por cochera como recorrido de espacios existentes', () => {
    const config = create(base({
      spaces: [
        space('space-garage', 'Cochera', 'COCHERA', ['level-pb'], environmentId('Garaje / Cochera')),
        space('space-ingreso', 'Ingreso', 'INGRESO', ['level-pb'], environmentId('Ingreso')),
      ],
      relations: [{ id: 'rel-garage-entry', fromSpaceId: 'space-garage', toSpaceId: 'space-ingreso', type: 'CONNECTED' }],
      accessRoutes: [{ id: 'route-main', name: 'Ingreso principal por cochera', kind: 'INGRESO', spaceIds: ['space-garage', 'space-ingreso'] }],
      evaluationUnits: [
        { id: 'eval-garage', name: 'Cochera', spaceIds: ['space-garage'], scope: 'INDEPENDENT' },
        { id: 'eval-entry', name: 'Ingreso', spaceIds: ['space-ingreso'], scope: 'INDEPENDENT' },
      ],
    }));
    expect(config.accessRoutes[0].spaceIds).toEqual(['space-garage', 'space-ingreso']);
    expect(config.spaces[0].catalogEnvironmentId).toBe(environmentId('Garaje / Cochera'));
  });

  it('registra living-comedor integrado sin convertirlo automáticamente en evaluación conjunta', () => {
    const config = create(base({
      spaces: [
        space('space-living', 'Living', 'LIVING', ['level-pb'], environmentId('Living')),
        space('space-dining', 'Comedor', 'COMEDOR', ['level-pb'], environmentId('Comedor')),
      ],
      relations: [{ id: 'rel-open-plan', fromSpaceId: 'space-living', toSpaceId: 'space-dining', type: 'INTEGRATED' }],
      evaluationUnits: [
        { id: 'eval-living', name: 'Living', spaceIds: ['space-living'], scope: 'INDEPENDENT' },
        { id: 'eval-dining', name: 'Comedor', spaceIds: ['space-dining'], scope: 'INDEPENDENT' },
      ],
    }));
    expect(config.relations[0].type).toBe('INTEGRATED');
    expect(config.evaluationUnits.map((unit) => unit.spaceIds)).toEqual([['space-living'], ['space-dining']]);
  });

  it('permite declarar evaluación conjunta solo como decisión explícita con justificación', () => {
    const config = create(base({
      spaces: [
        space('space-living', 'Living', 'LIVING', ['level-pb'], environmentId('Living')),
        space('space-dining', 'Comedor', 'COMEDOR', ['level-pb'], environmentId('Comedor')),
      ],
      relations: [{ id: 'rel-open-plan', fromSpaceId: 'space-living', toSpaceId: 'space-dining', type: 'INTEGRATED' }],
      evaluationUnits: [{ id: 'eval-social-area', name: 'Área social', spaceIds: ['space-living', 'space-dining'], scope: 'JOINT', jointDecision: { rationale: 'Decisión metodológica explícita, pendiente de validación.' } }],
    }));
    expect(config.evaluationUnits[0].scope).toBe('JOINT');
    expect(config.evaluationUnits[0].jointDecision.rationale).toContain('explícita');
  });

  it('representa varios dormitorios con IDs propios y evaluaciones independientes del mismo ambiente catálogo', () => {
    const bedrooms = [1, 2, 3].map((number) => space(`space-bedroom-${number}`, `Dormitorio ${number}`, 'DORMITORIO', ['level-pb'], environmentId('Dormitorio')));
    const units = bedrooms.map((bedroom, index) => ({ id: `eval-bedroom-${index + 1}`, name: bedroom.name, spaceIds: [bedroom.id], scope: 'INDEPENDENT' }));
    const config = create(base({ spaces: bedrooms, evaluationUnits: units }));
    expect(config.spaces.map((entry) => entry.id)).toEqual(['space-bedroom-1', 'space-bedroom-2', 'space-bedroom-3']);
    expect(config.evaluationUnits).toHaveLength(3);
    expect(new Set(config.spaces.map((entry) => entry.catalogEnvironmentId))).toEqual(new Set([environmentId('Dormitorio')]));
  });

  it('admite vivienda de una y de varias plantas y espacios que abarcan niveles', () => {
    const singleFloor = create(base());
    expect(singleFloor.levels).toHaveLength(1);
    const multiFloor = create(base({
      levels: [level('level-pb', 'Planta baja', 0), level('level-pa', 'Planta alta', 1), level('level-exterior', 'Exterior', -1)],
      spaces: [
        space('space-garage', 'Cochera', 'COCHERA', ['level-pb'], environmentId('Garaje / Cochera')),
        space('space-stair-exterior', 'Escalera exterior', 'ESCALERA_EXTERIOR', ['level-exterior', 'level-pa']),
        space('space-upper-hall', 'Distribuidor planta alta', 'CIRCULACION', ['level-pa'], environmentId('Pasillos y Circulaciones')),
      ],
      relations: [
        { id: 'rel-garage-stair', fromSpaceId: 'space-garage', toSpaceId: 'space-stair-exterior', type: 'CONNECTED' },
        { id: 'rel-stair-hall', fromSpaceId: 'space-stair-exterior', toSpaceId: 'space-upper-hall', type: 'CONNECTED' },
      ],
      accessRoutes: [{ id: 'route-upper-floor', name: 'Acceso a planta alta desde cochera', kind: 'INGRESO', spaceIds: ['space-garage', 'space-stair-exterior', 'space-upper-hall'] }],
      evaluationUnits: [
        { id: 'eval-garage', name: 'Cochera', spaceIds: ['space-garage'], scope: 'INDEPENDENT' },
        { id: 'eval-upper-hall', name: 'Distribuidor planta alta', spaceIds: ['space-upper-hall'], scope: 'INDEPENDENT' },
      ],
    }));
    expect(multiFloor.levels).toHaveLength(3);
    expect(multiFloor.accessRoutes[0].spaceIds).toContain('space-stair-exterior');
    expect(multiFloor.spaces.find((entry) => entry.id === 'space-stair-exterior')).not.toHaveProperty('catalogEnvironmentId');
  });

  it('permite una galería sin plantilla de catálogo y no le asigna datos de evaluación ni ICS', () => {
    const config = create(base({
      spaces: [space('space-gallery', 'Galería', 'GALERIA', ['level-pb'])],
      evaluationUnits: [],
    }));
    expect(config.spaces[0]).toEqual({ id: 'space-gallery', name: 'Galería', type: 'GALERIA', levelIds: ['level-pb'] });
    expect(config.spaces[0]).not.toHaveProperty('catalogEnvironmentId');
    expect(config.spaces[0]).not.toHaveProperty('ics');
    expect(config.evaluationUnits).toEqual([]);
  });

  it('mantiene evaluaciones independientes aunque dos espacios estén conectados', () => {
    const config = create(base({
      spaces: [
        space('space-laundry', 'Lavadero', 'LAVADERO', ['level-pb'], environmentId('Lavadero')),
        space('space-patio', 'Patio', 'PATIO', ['level-pb'], environmentId('Patio')),
      ],
      relations: [{ id: 'rel-laundry-patio', fromSpaceId: 'space-laundry', toSpaceId: 'space-patio', type: 'CONNECTED' }],
      evaluationUnits: [
        { id: 'eval-laundry', name: 'Lavadero', spaceIds: ['space-laundry'], scope: 'INDEPENDENT' },
        { id: 'eval-patio', name: 'Patio', spaceIds: ['space-patio'], scope: 'INDEPENDENT' },
      ],
    }));
    expect(config.relations[0].type).toBe('CONNECTED');
    expect(config.evaluationUnits.map((unit) => unit.scope)).toEqual(['INDEPENDENT', 'INDEPENDENT']);
  });

  it('rechaza IDs duplicados y relaciones, rutas o unidades que apuntan a entidades inexistentes', () => {
    const duplicate = base({ spaces: [space('same', 'A', 'ROOM', ['level-pb'], environmentId('Ingreso')), space('same', 'B', 'ROOM', ['level-pb'], environmentId('Living'))] });
    expect(() => create(duplicate)).toThrow(HouseConfigValidationError);
    expect(() => create(base({ relations: [{ id: 'bad-relation', fromSpaceId: 'space-ingreso', toSpaceId: 'missing', type: 'CONNECTED' }] }))).toThrow(/espacio inexistente/);
    expect(() => create(base({ accessRoutes: [{ id: 'bad-route', name: 'Ruta inválida', kind: 'INGRESO', spaceIds: ['space-ingreso', 'missing'] }] }))).toThrow(/espacio inexistente/);
    expect(() => create(base({ evaluationUnits: [{ id: 'bad-unit', name: 'Unidad inválida', spaceIds: ['missing'], scope: 'INDEPENDENT' }] }))).toThrow(/espacio inexistente/);
    expect(() => create(base({ spaces: [space('space-ingreso', 'Ingreso', 'INGRESO', ['missing-level'], environmentId('Ingreso'))] }))).toThrow(/nivel inexistente/);
  });

  it('rechaza referencias a ambientes de catálogo desconocidos y joint sin fundamento', () => {
    expect(() => create(base({ spaces: [space('space-ingreso', 'Ingreso', 'INGRESO', ['level-pb'], '999')] }))).toThrow(/ambiente de catálogo inexistente/);
    const joint = base({
      spaces: [space('space-living', 'Living', 'LIVING', ['level-pb'], environmentId('Living')), space('space-dining', 'Comedor', 'COMEDOR', ['level-pb'], environmentId('Comedor'))],
      evaluationUnits: [{ id: 'eval-joint', name: 'Área social', spaceIds: ['space-living', 'space-dining'], scope: 'JOINT' }],
    });
    expect(() => create(joint)).toThrow(/jointDecision.rationale/);
  });
});