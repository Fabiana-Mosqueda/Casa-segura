const ALLOWED_ANSWERS = new Set(['Sí', 'No', 'N/C', 'N/O', 'Otros']);
const FALL_RISK = 'CAÍDA';

export const DEFAULT_THRESHOLDS = Object.freeze({
  controlMax: 0,
  moderateMax: 20,
  minimumCoverage: null,
  provisional: true
});

const AGE_FACTORS = Object.freeze({
  'QUEMADURA': { older65: 'Adulto mayor con sensibilidad térmica reducida', child: 'Niño menor de 5 años' },
  'AHOGAMIENTO': { child: 'Niño menor de 5 años' },
  'INTOXICACIÓN / EXPOSICIÓN': { child: 'Niño menor de 5 años' },
  'ELECTROCUCIÓN': { child: 'Niño menor de 5 años' },
  'ATRAPAMIENTO / APLASTAMIENTO': { child: 'Niño menor de 5 años' },
  'CAÍDA': {
    older75: 'Adulto mayor 75+ años',
    older65: 'Adulto mayor 65–74 años',
    child: 'Niño menor de 5 años'
  }
});

function normalizeRisk(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleUpperCase('es-AR');
}

function normalizeFactors(factors) {
  if (factors == null) return [];
  if (!Array.isArray(factors)) throw new TypeError('occupant.factors debe ser una lista de nombres de factores MV.');
  return factors.map((factor) => {
    if (typeof factor === 'string') return factor;
    if (factor && typeof factor.factor === 'string') return factor.factor;
    throw new TypeError('Cada factor del ocupante debe ser un nombre de factor MV.');
  });
}

function validateInput({ catalog, responses, occupants, exposureByEnvironment, thresholds }) {
  if (!catalog || !Array.isArray(catalog.items) || !Array.isArray(catalog.factoresMV)) {
    throw new TypeError('Se requiere un catálogo con items y factoresMV.');
  }
  if (!responses || typeof responses !== 'object' || Array.isArray(responses)) {
    throw new TypeError('responses debe ser un objeto indexado por ID de catálogo.');
  }
  if (!Array.isArray(occupants)) throw new TypeError('occupants debe ser una lista.');
  const ids = new Set();
  for (const occupant of occupants) {
    if (!occupant || typeof occupant.id !== 'string' || !occupant.id.trim()) throw new TypeError('Cada ocupante necesita un id estable.');
    if (ids.has(occupant.id)) throw new Error('ID de ocupante duplicado: ' + occupant.id);
    ids.add(occupant.id);
    if (occupant.age != null && (!Number.isFinite(occupant.age) || occupant.age < 0)) throw new TypeError('La edad debe ser un número no negativo.');
    normalizeFactors(occupant.factors);
  }
  if (exposureByEnvironment != null && (typeof exposureByEnvironment !== 'object' || Array.isArray(exposureByEnvironment))) {
    throw new TypeError('exposureByEnvironment debe mapear ambientes a listas de IDs de ocupantes.');
  }
  const config = { ...DEFAULT_THRESHOLDS, ...(thresholds || {}) };
  if (!Number.isFinite(config.controlMax) || config.controlMax < 0) throw new TypeError('controlMax debe ser un número no negativo.');
  if (!Number.isFinite(config.moderateMax) || config.moderateMax < config.controlMax) throw new TypeError('moderateMax debe ser mayor o igual que controlMax.');
  if (config.minimumCoverage !== null && (!Number.isFinite(config.minimumCoverage) || config.minimumCoverage < 0 || config.minimumCoverage > 1)) {
    throw new TypeError('minimumCoverage debe ser null o una proporción entre 0 y 1.');
  }
  return config;
}

function validateResponses(catalogItems, responses) {
  const itemById = new Map(catalogItems.map((item) => [item.id, item]));
  for (const [itemId, answer] of Object.entries(responses)) {
    const item = itemById.get(itemId);
    if (!item) throw new Error('Respuesta para ID inexistente en el catálogo: ' + itemId);
    if (item.tipo === 'RESERVADO') throw new Error('El ítem reservado ' + itemId + ' no admite respuestas.');
    if (!ALLOWED_ANSWERS.has(answer)) throw new Error('Respuesta inválida para ' + itemId + ': ' + String(answer));
  }
  return itemById;
}

function ageFactorFor(age, risk) {
  if (age == null) return null;
  if (risk === FALL_RISK) {
    if (age >= 75) return AGE_FACTORS[FALL_RISK].older75;
    if (age >= 65) return AGE_FACTORS[FALL_RISK].older65;
    if (age < 5) return AGE_FACTORS[FALL_RISK].child;
    return null;
  }
  const mapping = AGE_FACTORS[risk];
  if (!mapping) return null;
  if (age < 5 && mapping.child) return mapping.child;
  if (age >= 65 && mapping.older65) return mapping.older65;
  return null;
}

function calculatePersonMV(occupant, risk, catalogFactors, warnings) {
  const riskKey = normalizeRisk(risk);
  const riskFactors = catalogFactors.filter((entry) => normalizeRisk(entry.riesgo) === riskKey);
  const selected = [];
  const ageName = ageFactorFor(occupant.age, riskKey);
  if (ageName) {
    const ageFactor = riskFactors.find((entry) => entry.factor === ageName);
    if (ageFactor) selected.push(ageFactor);
  }

  const knownFactorNames = new Set(catalogFactors.map((entry) => entry.factor));
  for (const factorName of normalizeFactors(occupant.factors)) {
    if (!knownFactorNames.has(factorName)) throw new Error('Factor MV desconocido para ' + occupant.id + ': ' + factorName);
    const match = riskFactors.find((entry) => entry.factor === factorName);
    if (match && !selected.some((entry) => entry.factor === match.factor)) selected.push(match);
  }

  const values = selected.map((factor) => {
    if (factor.valor !== null) return factor.valor;
    const warningKey = [occupant.id, riskKey, factor.factor].join('|');
    if (!warnings.has(warningKey)) {
      warnings.set(warningKey, {
        tipo: 'MV_ND',
        ocupanteId: occupant.id,
        ocupante: occupant.name ?? occupant.id,
        riesgo: riskKey,
        factor: factor.factor,
        mvAplicado: 1.0,
        motivo: factor.motivo
      });
    }
    return 1.0;
  });

  // Techo por combinación: solo cuentan los factores con valor numérico.
  // Un factor N/D (evidencia insuficiente) no puede empujar el MV hacia arriba.
  if (riskKey === FALL_RISK && selected.filter((factor) => factor.valor !== null).length >= 2) return 2.0;
  if (values.length === 0) return 1.0;
  return Math.max(...values);
}

function exposedOccupants(environment, occupants, exposureByEnvironment) {
  if (exposureByEnvironment == null || !Object.hasOwn(exposureByEnvironment, environment)) return occupants;
  const ids = exposureByEnvironment[environment];
  if (!Array.isArray(ids)) throw new TypeError('La exposición de ' + environment + ' debe ser una lista de IDs.');
  const byId = new Map(occupants.map((occupant) => [occupant.id, occupant]));
  return ids.map((id) => {
    const occupant = byId.get(id);
    if (!occupant) throw new Error('Ocupante de exposición desconocido en ' + environment + ': ' + id);
    return occupant;
  });
}

function maxMVForRisk(environment, risk, occupants, exposureByEnvironment, factors, warnings) {
  const exposed = exposedOccupants(environment, occupants, exposureByEnvironment);
  if (exposed.length === 0) return 1.0;
  return Math.max(...exposed.map((occupant) => calculatePersonMV(occupant, risk, factors, warnings)));
}

function environmentStatus({ answered, cciVeto, requiresOpenReview, ics, thresholds }) {
  if (cciVeto) return 'CRITICO';
  if (requiresOpenReview) return 'REVISION_REQUERIDA';
  if (answered === 0) return 'SIN_DATOS';
  if (ics <= thresholds.controlMax) return 'CONTROLADO';
  if (ics <= thresholds.moderateMax) return 'MODERADO';
  return 'CRITICO';
}

function homeStatus(environments, cciVeto, anyAnswered) {
  if (cciVeto || environments.some((entry) => entry.estado === 'CRITICO')) return 'CRITICO';
  if (environments.some((entry) => entry.estado === 'REVISION_REQUERIDA')) return 'REVISION_REQUERIDA';
  if (environments.some((entry) => entry.estado === 'MODERADO')) return 'MODERADO';
  if (anyAnswered) return 'CONTROLADO';
  return 'SIN_DATOS';
}
export function calculateICS({
  catalog,
  responses = {},
  occupants = [],
  exposureByEnvironment = null,
  thresholds = {}
}) {
  const config = validateInput({ catalog, responses, occupants, exposureByEnvironment, thresholds });
  validateResponses(catalog.items, responses);
  const evaluableItems = catalog.items.filter((item) => item.tipo === 'HALLAZGO' || item.tipo === 'ABIERTO');
  const environments = [...new Set(evaluableItems.map((item) => item.ambiente))];
  const warnings = new Map();
  const perEnvironment = {};

  for (const environment of environments) {
    const environmentItems = evaluableItems.filter((item) => item.ambiente === environment);
    const items = environmentItems.filter((item) => item.tipo !== 'ABIERTO' || responses[item.id] !== undefined);
    const counts = { si: 0, no: 0, nc: 0, noObservables: 0, otros: 0 };
    const answered = [];
    for (const item of items) {
      const answer = responses[item.id];
      if (answer === undefined) continue;
      answered.push({ item, answer });
      if (answer === 'Sí') counts.si += 1;
      else if (answer === 'No') counts.no += 1;
      else if (answer === 'N/C') counts.nc += 1;
      else if (answer === 'N/O') counts.noObservables += 1;
      else if (answer === 'Otros') counts.otros += 1;
    }
    const pendientes = items.length - counts.si - counts.no - counts.nc - counts.noObservables - counts.otros;
    const denominator = items.length - counts.nc;
    const cobertura = denominator === 0 ? 0 : (counts.si + counts.no) / denominator;
    const noItems = answered.filter(({ answer }) => answer === 'No').map(({ item }) => item);
    const cciItems = noItems.filter((item) => item.cci === 'Sí');
    const openReviewItems = noItems.filter((item) => item.tipo === 'ABIERTO');
    let ics = 0;
    const aportes = [];
    for (const item of noItems) {
      if (item.tipo === 'ABIERTO') continue;
      if (item.cci === 'Sí') continue;
      if (!Number.isInteger(item.pb) || item.pb < 1 || item.pb > 5) throw new Error('PB no numérico para el hallazgo ' + item.id + '.');
      const mv = maxMVForRisk(environment, item.riesgoPrimario, occupants, exposureByEnvironment, catalog.factoresMV, warnings);
      const aporte = item.pb * mv;
      ics += aporte;
      aportes.push({ itemId: item.id, pb: item.pb, mv, aporte });
    }
    const thresholdStatus = environmentStatus({
      answered: answered.length,
      cciVeto: cciItems.length > 0,
      requiresOpenReview: openReviewItems.length > 0,
      ics,
      thresholds: config
    });
    const belowCoverageMinimum = config.minimumCoverage === null ? null : cobertura < config.minimumCoverage;
    perEnvironment[environment] = {
      ambiente: environment,
      total: items.length,
      ...counts,
      pendientes,
      cobertura,
      denominadorCobertura: denominator,
      ics,
      cciVeto: cciItems.length > 0,
      itemsCCI: cciItems.map((item) => item.id),
      aportes,
      estado: thresholdStatus,
      coberturaBajoMinimo: belowCoverageMinimum,
      requiereRevision: counts.otros > 0 || openReviewItems.length > 0,
      itemsAbiertosRevision: openReviewItems.map((item) => item.id)
    };
  }

  const rows = Object.values(perEnvironment);
  const totalPendientes = rows.reduce((sum, row) => sum + row.pendientes, 0);
  const totalOtros = rows.reduce((sum, row) => sum + row.otros, 0);
  const cciVeto = rows.some((row) => row.cciVeto);
  const requiereRevisionAbiertos = rows.some((row) => row.itemsAbiertosRevision.length > 0);
  const anyAnswered = rows.some((row) => row.si + row.no + row.nc + row.noObservables + row.otros > 0);
  const estado = homeStatus(rows, cciVeto, anyAnswered);
  const coberturaBloqueante = config.minimumCoverage !== null && rows.some((row) => row.coberturaBajoMinimo === true);

  return {
    porAmbiente: perEnvironment,
    vivienda: {
      estado,
      cciVeto,
      ambientesCriticos: rows.filter((row) => row.estado === 'CRITICO').map((row) => row.ambiente),
      pendientes: totalPendientes,
      otros: totalOtros,
      requiereRevisionAbiertos,
      puedeCerrar: totalPendientes === 0 && totalOtros === 0 && !coberturaBloqueante && !requiereRevisionAbiertos
    },
    advertencias: [...warnings.values()],
    configuracion: {
      semaforo: { controladoHasta: config.controlMax, moderadoHasta: config.moderateMax, criticoPorEncimaDe: config.moderateMax, provisional: config.provisional },
      coberturaMinima: config.minimumCoverage
    }
  };
}
