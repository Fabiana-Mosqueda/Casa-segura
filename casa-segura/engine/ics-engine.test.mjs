import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { calculateICS } from './ics-engine.mjs';

const catalog = {
  metadata: JSON.parse(readFileSync(new URL('../catalog/metadata.json', import.meta.url), 'utf8')),
  items: JSON.parse(readFileSync(new URL('../catalog/items.json', import.meta.url), 'utf8')),
  factoresMV: JSON.parse(readFileSync(new URL('../catalog/factores-mv.json', import.meta.url), 'utf8'))
};

function item(environment, code) {
  const id = String(code).padStart(3, '0');
  const found = catalog.items.find((entry) => entry.ambiente === environment && entry.id.endsWith('-' + id));
  if (!found) throw new Error('No existe ' + environment + ' ítem ' + code);
  return found;
}

function answers(environment, values, target = {}) {
  for (const [code, answer] of Object.entries(values)) target[item(environment, Number(code)).id] = answer;
  return target;
}

const ana = {
  id: 'ana', name: 'Ana', age: 78,
  factors: ['Post-operatorio de CADERA <6 meses', 'Medicación sedante, hipnótica o benzodiacepinas']
};
const martin = { id: 'martin', name: 'Martín', age: 45, factors: [] };
const tomas = { id: 'tomas', name: 'Tomás', age: 3, factors: [] };

describe('motor ICS puro', () => {
  it('a) reproduce Ingreso 16.0 y Baños 25.5 en el caso ficticio', () => {
    const responses = {};
    answers('Ingreso', { 1: 'No', 2: 'No', 3: 'Sí', 4: 'No', 5: 'N/C', 6: 'Sí', 7: 'No', 8: 'Sí', 9: 'Sí', 10: 'N/O' }, responses);
    answers('Baños', { 1: 'No', 2: 'No', 3: 'N/C', 4: 'Sí', 5: 'No', 6: 'Sí', 7: 'No', 8: 'No', 9: 'No' }, responses);
    const result = calculateICS({ catalog, responses, occupants: [ana, martin, tomas] });
    expect(result.porAmbiente.Ingreso.ics).toBe(16.0);
    expect(result.porAmbiente.Baños.ics).toBe(25.5);
  });

  it('b) aplica el veto CCI al ambiente y a la vivienda sin sumarlo al ICS', () => {
    const cci = catalog.items.find((entry) => entry.tipo === 'HALLAZGO' && entry.cci === 'Sí');
    expect(cci).toBeDefined();
    const other = catalog.items.find((entry) => entry.ambiente === cci.ambiente && entry.tipo === 'HALLAZGO' && entry.cci !== 'Sí' && Number.isInteger(entry.pb));
    expect(other).toBeDefined();
    const responses = { [cci.id]: 'No', [other.id]: 'No' };
    const result = calculateICS({ catalog, responses, occupants: [martin] });
    const environment = result.porAmbiente[cci.ambiente];
    expect(environment.cciVeto).toBe(true);
    expect(environment.estado).toBe('CRITICO');
    expect(environment.ics).toBe(other.pb);
    expect(environment.aportes.map((entry) => entry.itemId)).toContain(other.id);
    expect(environment.aportes.map((entry) => entry.itemId)).not.toContain(cci.id);
    expect(result.vivienda.cciVeto).toBe(true);
    expect(result.vivienda.estado).toBe('CRITICO');
  });

  it('c) aplica MV 1.4 a una embarazada de tercer trimestre sola', () => {
    const responses = { [item('Baños', 1).id]: 'No' };
    const occupant = { id: 'embarazada', name: 'Embarazada', age: 30, factors: ['Embarazo (3er trimestre)'] };
    const result = calculateICS({ catalog, responses, occupants: [occupant] });
    expect(result.porAmbiente.Baños.ics).toBe(2.8);
  });

  it('d) cuenta N/O como no observable y reduce la cobertura', () => {
    const first = item('Ingreso', 1);
    const second = item('Ingreso', 2);
    const withNoObservable = calculateICS({ catalog, responses: { [first.id]: 'Sí', [second.id]: 'N/O' } });
    const withConformingAnswer = calculateICS({ catalog, responses: { [first.id]: 'Sí', [second.id]: 'Sí' } });
    const environment = withNoObservable.porAmbiente.Ingreso;
    expect(environment.noObservables).toBe(1);
    expect(environment.pendientes).toBe(environment.total - 2);
    expect(environment.cobertura).toBe(1 / environment.total);
    expect(environment.cobertura).toBeLessThan(withConformingAnswer.porAmbiente.Ingreso.cobertura);
  });

  it('e) asigna MV 1.0 y advierte cuando el factor es N/D', () => {
    const nd = catalog.factoresMV.find((entry) => entry.valor === null && entry.riesgo === 'CAÍDA');
    expect(nd).toBeDefined();
    const result = calculateICS({
      catalog,
      responses: { [item('Ingreso', 1).id]: 'No' },
      occupants: [{ id: 'persona', name: 'Persona', age: 45, factors: [nd.factor] }]
    });
    expect(result.porAmbiente.Ingreso.ics).toBe(2.0);
    expect(result.advertencias).toEqual(expect.arrayContaining([
      expect.objectContaining({ tipo: 'MV_ND', ocupanteId: 'persona', factor: nd.factor, mvAplicado: 1.0, motivo: nd.motivo })
    ]));
  });

  it('excluye ABIERTO sin respuesta de Total, Pendientes y Cobertura', () => {
    const hallazgos = catalog.items.filter((entry) => entry.ambiente === 'Ingreso' && entry.tipo === 'HALLAZGO');
    const responses = Object.fromEntries(hallazgos.map((entry) => [entry.id, 'Sí']));
    const environment = calculateICS({ catalog, responses }).porAmbiente.Ingreso;
    expect(environment.total).toBe(hallazgos.length);
    expect(environment.pendientes).toBe(0);
    expect(environment.cobertura).toBe(1);
  });

  it('marca ABIERTO respondido No para revisión y no lo suma al ICS', () => {
    const open = catalog.items.find((entry) => entry.tipo === 'ABIERTO');
    const finding = catalog.items.find((entry) => entry.ambiente === open.ambiente && entry.tipo === 'HALLAZGO' && entry.cci !== 'Sí');
    const result = calculateICS({ catalog, responses: { [open.id]: 'No', [finding.id]: 'No' }, occupants: [martin] });
    const environment = result.porAmbiente[open.ambiente];
    expect(environment.estado).toBe('REVISION_REQUERIDA');
    expect(environment.requiereRevision).toBe(true);
    expect(environment.itemsAbiertosRevision).toContain(open.id);
    expect(environment.ics).toBe(finding.pb);
    expect(result.vivienda.requiereRevisionAbiertos).toBe(true);
    expect(result.vivienda.puedeCerrar).toBe(false);
  });
});

describe('factor sin valor: usuario de silla de ruedas (MV v1.2)', () => {
  const realCatalog = {
    metadata: JSON.parse(readFileSync(new URL('../catalog/metadata.json', import.meta.url), 'utf8')),
    items: JSON.parse(readFileSync(new URL('../catalog/items.json', import.meta.url), 'utf8')).filter((item) => item.tipo === 'HALLAZGO'),
    factoresMV: JSON.parse(readFileSync(new URL('../catalog/factores-mv.json', import.meta.url), 'utf8'))
  };
  const fall = realCatalog.items.find((item) => item.riesgoPrimario === 'Caída' && item.cci === 'No');
  const run = (occupant) => calculateICS({ catalog: realCatalog, responses: { [fall.id]: 'No' }, occupants: [occupant] });
  it('sola aplica MV 1.0 y deja una advertencia MV_ND', () => {
    const result = run({ id: 'p', age: 50, factors: ['Usuario de silla de ruedas (no deambula)'] });
    expect(result.porAmbiente[fall.ambiente].aportes[0].mv).toBe(1);
    expect(result.advertencias).toEqual([expect.objectContaining({ tipo: 'MV_ND', factor: 'Usuario de silla de ruedas (no deambula)' })]);
  });
  it('no cuenta para la combinación: 78 años en silla queda en el MV de la edad (1.6), no en el techo 2.0', () => {
    const result = run({ id: 'p', age: 78, factors: ['Usuario de silla de ruedas (no deambula)'] });
    expect(result.porAmbiente[fall.ambiente].aportes[0].mv).toBe(1.6);
    expect(result.advertencias).toHaveLength(1);
  });
  it('la combinación sigue aplicando con dos factores con valor', () => {
    const result = run({ id: 'p', age: 78, factors: ['Usuario de silla de ruedas (no deambula)', 'Déficit visual no corregido'] });
    expect(result.porAmbiente[fall.ambiente].aportes[0].mv).toBe(2);
  });
});

describe('movilidad reducida (decisión v2.7)', () => {
  const realCatalog = {
    metadata: JSON.parse(readFileSync(new URL('../catalog/metadata.json', import.meta.url), 'utf8')),
    items: JSON.parse(readFileSync(new URL('../catalog/items.json', import.meta.url), 'utf8')).filter((item) => item.tipo === 'HALLAZGO'),
    factoresMV: JSON.parse(readFileSync(new URL('../catalog/factores-mv.json', import.meta.url), 'utf8'))
  };
  // Mismos factores que la casilla «Movilidad reducida» de la app.
  const movilidad = ['Adulto mayor con movilidad reducida', 'Parkinson u otro trastorno de la marcha'];
  const mvFor = (riesgo, occupant) => {
    const item = realCatalog.items.find((entry) => entry.riesgoPrimario === riesgo && entry.cci === 'No');
    return calculateICS({ catalog: realCatalog, responses: { [item.id]: 'No' }, occupants: [occupant] }).porAmbiente[item.ambiente].aportes[0].mv;
  };
  it('aplica 1.8 en caídas y 1.4 en ahogamiento', () => {
    expect(mvFor('Caída', { id: 'p', age: 50, factors: movilidad })).toBe(1.8);
    expect(mvFor('Ahogamiento', { id: 'p', age: 50, factors: movilidad })).toBe(1.4);
  });
  it('junto con Parkinson cuenta una sola vez (no activa la combinación)', () => {
    expect(mvFor('Caída', { id: 'p', age: 50, factors: [...movilidad, 'Parkinson u otro trastorno de la marcha'] })).toBe(1.8);
  });
  it('con 75+ años sí combina (dos factores con valor)', () => {
    expect(mvFor('Caída', { id: 'p', age: 78, factors: movilidad })).toBe(2);
  });
});
