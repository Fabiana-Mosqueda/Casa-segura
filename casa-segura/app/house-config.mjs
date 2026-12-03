export const HOUSE_CONFIG_SCHEMA_VERSION = 1;
const RELATION_TYPES = new Set(['INTEGRATED', 'CONNECTED']);
const ROUTE_KINDS = new Set(['INGRESO', 'CIRCULACION', 'ACCESO']);
const EVALUATION_SCOPES = new Set(['INDEPENDENT', 'JOINT']);

export class HouseConfigValidationError extends Error {
  constructor(issues) {
    super('Configuración de vivienda inválida: ' + issues.join(' '));
    this.name = 'HouseConfigValidationError';
    this.issues = issues;
  }
}

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasText = (value) => typeof value === 'string' && value.trim().length > 0;

export function validateHouseConfig(config, { catalogEnvironmentIds } = {}) {
  const issues = [];
  if (!isRecord(config)) throw new HouseConfigValidationError(['Se requiere un objeto de configuración.']);
  if (config.schemaVersion !== HOUSE_CONFIG_SCHEMA_VERSION) issues.push(`schemaVersion debe ser ${HOUSE_CONFIG_SCHEMA_VERSION}.`);
  if (!hasText(config.houseId)) issues.push('houseId debe ser un ID estable no vacío.');
  if (!Number.isInteger(config.revision) || config.revision < 1) issues.push('revision debe ser un entero positivo.');

  const listKeys = ['levels', 'spaces', 'relations', 'accessRoutes', 'evaluationUnits'];
  for (const key of listKeys) if (!Array.isArray(config[key])) issues.push(`${key} debe ser una lista.`);
  if (issues.length) throw new HouseConfigValidationError(issues);
  if (config.levels.length === 0) issues.push('Debe existir al menos una planta o nivel.');
  if (config.spaces.length === 0) issues.push('Debe existir al menos un espacio físico.');

  const ids = new Set();
  const claimId = (value, label) => {
    if (!hasText(value) || value !== value.trim()) {
      issues.push(`${label} necesita un ID estable no vacío y sin espacios externos.`);
      return false;
    }
    if (ids.has(value)) {
      issues.push(`ID duplicado: ${value}.`);
      return false;
    }
    ids.add(value);
    return true;
  };
  const levelById = new Map();
  const levelOrders = new Set();
  config.levels.forEach((level, index) => {
    const label = `levels[${index}]`;
    if (!isRecord(level)) { issues.push(`${label} debe ser un objeto.`); return; }
    claimId(level.id, `${label}.id`);
    if (!hasText(level.name)) issues.push(`${label}.name debe ser un texto no vacío.`);
    if (!Number.isInteger(level.order)) issues.push(`${label}.order debe ser un entero.`);
    else if (levelOrders.has(level.order)) issues.push(`Hay dos niveles con el orden ${level.order}.`);
    else levelOrders.add(level.order);
    if (hasText(level.id)) levelById.set(level.id, level);
  });

  const spaceById = new Map();
  const knownCatalogIds = catalogEnvironmentIds == null ? null : new Set(catalogEnvironmentIds);
  config.spaces.forEach((space, index) => {
    const label = `spaces[${index}]`;
    if (!isRecord(space)) { issues.push(`${label} debe ser un objeto.`); return; }
    claimId(space.id, `${label}.id`);
    if (!hasText(space.name)) issues.push(`${label}.name debe ser un texto no vacío.`);
    if (!hasText(space.type)) issues.push(`${label}.type debe ser un tipo no vacío.`);
    if (!Array.isArray(space.levelIds) || space.levelIds.length === 0) issues.push(`${label}.levelIds debe referenciar al menos un nivel.`);
    else {
      if (new Set(space.levelIds).size !== space.levelIds.length) issues.push(`${label}.levelIds no puede repetir niveles.`);
      for (const levelId of space.levelIds) if (!levelById.has(levelId)) issues.push(`${label} referencia un nivel inexistente: ${levelId}.`);
    }
    if (space.catalogEnvironmentId != null) {
      if (!hasText(space.catalogEnvironmentId)) issues.push(`${label}.catalogEnvironmentId debe ser un ID de catálogo no vacío o null.`);
      else if (knownCatalogIds && !knownCatalogIds.has(space.catalogEnvironmentId)) issues.push(`${label} referencia un ambiente de catálogo inexistente: ${space.catalogEnvironmentId}.`);
    }
    if (hasText(space.id)) spaceById.set(space.id, space);
  });

  const relationPairs = new Set();
  config.relations.forEach((relation, index) => {
    const label = `relations[${index}]`;
    if (!isRecord(relation)) { issues.push(`${label} debe ser un objeto.`); return; }
    claimId(relation.id, `${label}.id`);
    if (!RELATION_TYPES.has(relation.type)) issues.push(`${label}.type debe ser INTEGRATED o CONNECTED.`);
    if (!spaceById.has(relation.fromSpaceId)) issues.push(`${label}.fromSpaceId referencia un espacio inexistente: ${relation.fromSpaceId}.`);
    if (!spaceById.has(relation.toSpaceId)) issues.push(`${label}.toSpaceId referencia un espacio inexistente: ${relation.toSpaceId}.`);
    if (relation.fromSpaceId === relation.toSpaceId) issues.push(`${label} no puede relacionar un espacio consigo mismo.`);
    const pair = [relation.fromSpaceId, relation.toSpaceId].sort().join('|') + '|' + relation.type;
    if (relationPairs.has(pair)) issues.push(`${label} duplica una relación existente.`);
    relationPairs.add(pair);
  });

  config.accessRoutes.forEach((route, index) => {
    const label = `accessRoutes[${index}]`;
    if (!isRecord(route)) { issues.push(`${label} debe ser un objeto.`); return; }
    claimId(route.id, `${label}.id`);
    if (!hasText(route.name)) issues.push(`${label}.name debe ser un texto no vacío.`);
    if (!ROUTE_KINDS.has(route.kind)) issues.push(`${label}.kind debe ser INGRESO, CIRCULACION o ACCESO.`);
    if (!Array.isArray(route.spaceIds) || route.spaceIds.length < 2) issues.push(`${label}.spaceIds debe describir un recorrido por al menos dos espacios, en orden.`);
    else {
      if (new Set(route.spaceIds).size !== route.spaceIds.length) issues.push(`${label}.spaceIds no puede repetir espacios.`);
      for (const spaceId of route.spaceIds) if (!spaceById.has(spaceId)) issues.push(`${label} referencia un espacio inexistente: ${spaceId}.`);
    }
  });

  const assignedSpaces = new Set();
  config.evaluationUnits.forEach((unit, index) => {
    const label = `evaluationUnits[${index}]`;
    if (!isRecord(unit)) { issues.push(`${label} debe ser un objeto.`); return; }
    claimId(unit.id, `${label}.id`);
    if (!hasText(unit.name)) issues.push(`${label}.name debe ser un texto no vacío.`);
    if (!EVALUATION_SCOPES.has(unit.scope)) issues.push(`${label}.scope debe ser INDEPENDENT o JOINT.`);
    if (!Array.isArray(unit.spaceIds) || unit.spaceIds.length === 0) issues.push(`${label}.spaceIds debe incluir al menos un espacio físico.`);
    else {
      if (new Set(unit.spaceIds).size !== unit.spaceIds.length) issues.push(`${label}.spaceIds no puede repetir espacios.`);
      if (unit.scope === 'INDEPENDENT' && unit.spaceIds.length !== 1) issues.push(`${label} INDEPENDENT debe incluir exactamente un espacio.`);
      if (unit.scope === 'JOINT' && unit.spaceIds.length < 2) issues.push(`${label} JOINT debe incluir al menos dos espacios.`);
      for (const spaceId of unit.spaceIds) {
        const space = spaceById.get(spaceId);
        if (!space) issues.push(`${label} referencia un espacio inexistente: ${spaceId}.`);
        else {
          if (!space.catalogEnvironmentId) issues.push(`${label} incluye ${spaceId}, que no tiene plantilla de catálogo; ese espacio no puede producir ICS.`);
          if (assignedSpaces.has(spaceId)) issues.push(`${spaceId} está asignado a más de una unidad de evaluación.`);
          assignedSpaces.add(spaceId);
        }
      }
      const mappedTemplates = unit.spaceIds.map((spaceId) => spaceById.get(spaceId)?.catalogEnvironmentId).filter(Boolean);
      if (new Set(mappedTemplates).size !== mappedTemplates.length) issues.push(`${label} repite una plantilla de catálogo; mantenga esas ocurrencias en unidades independientes para evitar colisiones de itemId.`);
    }
    if (unit.scope === 'JOINT') {
      if (!isRecord(unit.jointDecision) || !hasText(unit.jointDecision.rationale)) issues.push(`${label} JOINT requiere jointDecision.rationale explícito.`);
    } else if (unit.jointDecision != null) issues.push(`${label} INDEPENDENT no debe incluir una decisión de evaluación conjunta.`);
  });

  if (issues.length) throw new HouseConfigValidationError(issues);
  return true;
}

// Los IDs se reciben del dominio llamante y no se derivan de nombres editables.
// La relación física INTEGRATED nunca crea ni combina unidades de evaluación.
export function createHouseConfig(input, options = {}) {
  validateHouseConfig(input, options);
  return {
    schemaVersion: HOUSE_CONFIG_SCHEMA_VERSION,
    houseId: input.houseId,
    revision: input.revision,
    levels: input.levels.map(({ id, name, order }) => ({ id, name, order })),
    spaces: input.spaces.map(({ id, name, type, levelIds, catalogEnvironmentId }) => ({
      id, name, type, levelIds: [...levelIds],
      ...(catalogEnvironmentId == null ? {} : { catalogEnvironmentId })
    })),
    relations: input.relations.map(({ id, fromSpaceId, toSpaceId, type }) => ({ id, fromSpaceId, toSpaceId, type })),
    accessRoutes: input.accessRoutes.map(({ id, name, kind, spaceIds }) => ({ id, name, kind, spaceIds: [...spaceIds] })),
    evaluationUnits: input.evaluationUnits.map(({ id, name, spaceIds, scope, jointDecision }) => ({
      id, name, spaceIds: [...spaceIds], scope,
      ...(jointDecision == null ? {} : { jointDecision: { ...jointDecision } })
    }))
  };
}