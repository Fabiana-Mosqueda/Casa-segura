import { describe, expect, it } from 'vitest';
import { guidedState } from './guided.mjs';

const env = (a, answered, total = 3, missing = false) => ({ a, answered, total, missing });
const base = { occupantCount: 1, occupantsValid: true, guide: {}, environments: [env('Ingreso', 0), env('Cocina', 0)] };

describe('inspección asistida', () => {
  it('arranca por ocupantes', () => {
    expect(guidedState({ ...base, occupantCount: 0 }).current.key).toBe('ocupantes');
  });
  it('no avanza si hay ocupantes con datos inválidos', () => {
    expect(guidedState({ ...base, occupantsValid: false }).current.key).toBe('ocupantes');
  });
  it('pide confirmar los ambientes antes del recorrido', () => {
    expect(guidedState(base).current.key).toBe('ambientes');
  });
  it('en el recorrido prioriza el ambiente a medias y saltea los que no existen', () => {
    const state = guidedState({ ...base, guide: { ambientesConfirmados: true }, environments: [env('Ingreso', 3), env('Garaje', 3, 3, true), env('Living', 0), env('Cocina', 1)] });
    expect(state.current.key).toBe('recorrido');
    expect(state.nextEnvironment).toBe('Cocina');
    expect(state).toMatchObject({ presentCount: 3, completedEnvironments: 1 });
  });
  it('con todo respondido pasa a resumen, después a informe y termina', () => {
    const answered = { ...base, environments: [env('Ingreso', 3), env('Cocina', 3)] };
    expect(guidedState({ ...answered, guide: { ambientesConfirmados: true } }).current.key).toBe('resumen');
    expect(guidedState({ ...answered, guide: { ambientesConfirmados: true, resumenVisto: true } }).current.key).toBe('informe');
    const end = guidedState({ ...answered, guide: { ambientesConfirmados: true, resumenVisto: true, informeVisto: true } });
    expect(end).toMatchObject({ finished: true, current: null, nextEnvironment: null });
  });
  it('el avance suma por pasos y, en el recorrido, por ítem respondido', () => {
    expect(guidedState({ ...base, occupantCount: 0 }).percent).toBe(0);
    expect(guidedState(base).percent).toBe(10);
    const midway = guidedState({ ...base, guide: { ambientesConfirmados: true }, environments: [env('Ingreso', 3), env('Cocina', 0)] });
    expect(midway).toMatchObject({ percent: 50, answeredItems: 3, totalItems: 6 });
    const end = guidedState({ ...base, guide: { ambientesConfirmados: true, resumenVisto: true, informeVisto: true }, environments: [env('Ingreso', 3)] });
    expect(end.percent).toBe(100);
  });
});
