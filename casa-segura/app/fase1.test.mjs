import { describe, expect, it } from 'vitest';
import { ageGroupLabel, initialVisit, invalidOccupants, occupantIssues } from './occupants.mjs';
import { allNotApplicable, clearNotApplicable, markMissingEnvironment } from './environment-bulk.mjs';

describe('validación de ocupantes', () => {
  it('rechaza edad negativa, decimal o mayor a 120, y nombre vacío', () => {
    expect(occupantIssues({ nombre: 'Ana', edad: -5 })).toHaveLength(1);
    expect(occupantIssues({ nombre: 'Ana', edad: 2.5 })).toHaveLength(1);
    expect(occupantIssues({ nombre: 'Ana', edad: 999 })).toHaveLength(1);
    expect(occupantIssues({ nombre: '  ', edad: 30 })).toEqual(['Escribí un nombre o alias.']);
  });
  it('acepta edad vacía y edades válidas', () => {
    expect(occupantIssues({ nombre: 'Ana', edad: '' })).toEqual([]);
    expect(occupantIssues({ nombre: 'Ana', edad: 0 })).toEqual([]);
    expect(occupantIssues({ nombre: 'Ana', edad: 120 })).toEqual([]);
  });
  it('detecta ocupantes guardados que romperían el cálculo', () => {
    expect(invalidOccupants([{ nombre: 'A', edad: 30 }, { nombre: 'B', edad: -1 }]).map((p) => p.nombre)).toEqual(['B']);
  });
});

describe('etiqueta de grupo de edad', () => {
  it('no muestra "niño <5" cuando la edad está vacía', () => {
    expect(ageGroupLabel('')).toBeNull();
    expect(ageGroupLabel(null)).toBeNull();
  });
  it('usa los mismos cortes que el motor', () => {
    expect(ageGroupLabel(4)).toBe('niño <5');
    expect(ageGroupLabel(5)).toBeNull();
    expect(ageGroupLabel(65)).toBe('65-74');
    expect(ageGroupLabel(75)).toBe('75+');
  });
});

describe('visita nueva', () => {
  it('arranca sin clima ni luz si no hay dato legado', () => {
    expect(initialVisit(null, new Date('2026-01-01T00:00:00Z'))).toEqual({ startedAt: '2026-01-01T00:00:00.000Z', clima: '', luz: '', nota: '' });
  });
  it('conserva un dato legado real', () => {
    expect(initialVisit({ clima: 'lluvia', momento: 'noche' })).toMatchObject({ clima: 'lluvia', luz: 'noche' });
  });
});

describe('ambiente inexistente', () => {
  it('marca N/C solo lo pendiente y no pisa hallazgos', () => {
    const { values, changed } = markMissingEnvironment({ 1: 'No', 2: 'Sí' }, [1, 2, 3, 4]);
    expect(values).toEqual({ 1: 'No', 2: 'Sí', 3: 'N/C', 4: 'N/C' });
    expect(changed).toEqual([3, 4]);
  });
  it('se puede deshacer quitando los N/C', () => {
    const { values, changed } = clearNotApplicable({ 1: 'No', 3: 'N/C', 4: 'N/C' });
    expect(values).toEqual({ 1: 'No' });
    expect(changed).toEqual([3, 4]);
  });
  it('reconoce un ambiente marcado entero como N/C', () => {
    expect(allNotApplicable({ 1: 'N/C', 2: 'N/C' }, [1, 2])).toBe(true);
    expect(allNotApplicable({ 1: 'N/C' }, [1, 2])).toBe(false);
  });
});
