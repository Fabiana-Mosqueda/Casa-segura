import { describe, expect, it } from 'vitest';
import { guidedState } from './guided.mjs';

const env = (a, answered, total = 4, missing = false) => ({ a, answered, total, missing });
const base = { occupantCount: 1, occupantsValid: true, guide: {}, environments: [env('Ingreso', 0), env('Cocina', 0), env('Garaje', 0, 4, true)] };

describe('inspección asistida', () => {
  it('arranca por ocupantes y no avanza con datos inválidos', () => {
    expect(guidedState({ ...base, occupantCount: 0 }).current.key).toBe('ocupantes');
    expect(guidedState({ ...base, occupantsValid: false }).current.key).toBe('ocupantes');
  });

  it('después pide elegir un ambiente; no ofrece los que no existen', () => {
    const state = guidedState(base);
    expect(state.current.key).toBe('recorrido');
    expect(state.availableEnvironments).toEqual(['Ingreso', 'Cocina']);
    expect(state.canFinish).toBe(false);
  });

  it('con un solo ambiente completo ya se puede terminar, sin recorrer el resto', () => {
    const state = guidedState({ ...base, environments: [env('Ingreso', 4), env('Cocina', 0)] });
    expect(state).toMatchObject({ canFinish: true, completedEnvironments: ['Ingreso'], availableEnvironments: ['Cocina'], resumeEnvironment: null });
    expect(state.current.key).toBe('recorrido');
    const finished = guidedState({ ...base, guide: { recorridoTerminado: true }, environments: [env('Ingreso', 4), env('Cocina', 0)] });
    expect(finished.current.key).toBe('informe');
  });

  it('ofrece retomar el ambiente que quedó a medias', () => {
    expect(guidedState({ ...base, environments: [env('Ingreso', 4), env('Cocina', 2)] }).resumeEnvironment).toBe('Cocina');
  });

  it('«terminar» sin ningún ambiente respondido no cuenta', () => {
    expect(guidedState({ ...base, guide: { recorridoTerminado: true } }).current.key).toBe('recorrido');
  });

  it('el avance suma por pasos y, en el recorrido, por ítem de los ambientes elegidos', () => {
    expect(guidedState({ ...base, occupantCount: 0 }).percent).toBe(0);
    expect(guidedState(base).percent).toBe(10);
    expect(guidedState({ ...base, environments: [env('Ingreso', 2), env('Cocina', 0)] }).percent).toBe(10 + Math.round(70 * 0.9 * 0.5));
    expect(guidedState({ ...base, guide: { recorridoTerminado: true }, environments: [env('Ingreso', 4)] }).percent).toBe(80);
    const end = guidedState({ ...base, guide: { recorridoTerminado: true, informeVisto: true }, environments: [env('Ingreso', 4)] });
    expect(end).toMatchObject({ finished: true, percent: 100 });
  });
});
