import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { calculateICS } from '../engine/ics-engine.mjs';
import { summarizeCompletion } from './completion.mjs';

const catalog = {
  metadata: JSON.parse(readFileSync(new URL('../catalog/metadata.json', import.meta.url), 'utf8')),
  items: JSON.parse(readFileSync(new URL('../catalog/items.json', import.meta.url), 'utf8')).filter((item) => item.tipo === 'HALLAZGO'),
  factoresMV: JSON.parse(readFileSync(new URL('../catalog/factores-mv.json', import.meta.url), 'utf8')),
};
const ingreso = catalog.items.filter((item) => item.ambiente === 'Ingreso');
function inspect(answerAt) {
  const responses = {};
  ingreso.forEach((item, index) => {
    const answer = answerAt(index);
    if (answer != null) responses[item.id] = answer;
  });
  const result = calculateICS({ catalog, responses }).porAmbiente.Ingreso;
  return { result, view: summarizeCompletion(result) };
}

describe('presentación de completitud por ambiente', () => {
  it('muestra Sin ítems aplicables si todas las respuestas son N/C, nunca Controlado', () => {
    const { result, view } = inspect(() => 'N/C');
    expect(result.nc).toBe(ingreso.length);
    expect(view).toMatchObject({ aplicables: 0, evaluadas: 0, pendientes: 0, completionStatus: 'SIN_ITEMS_APLICABLES', completionLabel: 'Sin ítems aplicables', riskStatus: 'SIN_ITEMS_APLICABLES' });
    expect(view.riskStatus).not.toBe('CONTROLADO');
  });

  it('mantiene N/O como aplicable y exige verificación cuando todas son N/O', () => {
    const { result, view } = inspect(() => 'N/O');
    expect(result.noObservables).toBe(ingreso.length);
    expect(view).toMatchObject({ aplicables: ingreso.length, evaluadas: 0, noObservadas: ingreso.length, pendientes: 0, completionStatus: 'REQUIERE_VERIFICACION', riskStatus: 'REQUIERE_VERIFICACION' });
    expect(view.riskStatus).not.toBe('CONTROLADO');
  });

  it('muestra la evaluación completa para todas Sin peligro', () => {
    const { result, view } = inspect(() => 'Sí');
    expect(result.ics).toBe(0);
    expect(view).toMatchObject({ evaluadas: ingreso.length, aplicables: ingreso.length, noAplicables: 0, noObservadas: 0, pendientes: 0, completionStatus: 'COMPLETO', riskStatus: 'CONTROLADO' });
  });

  it('muestra la evaluación completa para todas Hay peligro y conserva el ICS del motor', () => {
    const { result, view } = inspect(() => 'No');
    expect(result.ics).toBeGreaterThan(0);
    expect(view).toMatchObject({ evaluadas: ingreso.length, aplicables: ingreso.length, pendientes: 0, completionStatus: 'COMPLETO' });
  });

  it('desglosa una combinación de las cuatro categorías y mantiene las otras pendientes', () => {
    const answers = ['Sí', 'No', 'N/C', 'N/O'];
    const { result, view } = inspect((index) => answers[index] ?? null);
    expect(result).toMatchObject({ si: 1, no: 1, nc: 1, noObservables: 1, pendientes: ingreso.length - 4 });
    expect(view).toMatchObject({ evaluadas: 2, aplicables: ingreso.length - 1, noAplicables: 1, noObservadas: 1, pendientes: ingreso.length - 4, completionStatus: 'REQUIERE_VERIFICACION' });
  });

  it('un ambiente sin ninguna respuesta queda «Sin empezar», no «Incompleto»', () => {
    const { view } = inspect(() => null);
    expect(view).toMatchObject({ evaluadas: 0, pendientes: ingreso.length, completionStatus: 'SIN_EMPEZAR', completionLabel: 'Sin empezar', riskStatus: 'SIN_EMPEZAR' });
  });

  it('excluye N/C del total aplicable pero mantiene las preguntas vacías como pendientes', () => {
    const { result, view } = inspect((index) => index === 0 ? 'N/C' : null);
    expect(result.pendientes).toBe(ingreso.length - 1);
    expect(view).toMatchObject({ aplicables: ingreso.length - 1, evaluadas: 0, noAplicables: 1, pendientes: ingreso.length - 1, completionStatus: 'INCOMPLETO', riskStatus: 'INCOMPLETO' });
  });

  it('considera completo el ambiente evaluado con N/C en algunos ítems', () => {
    const { result, view } = inspect((index) => index === 0 ? 'N/C' : 'Sí');
    expect(result.pendientes).toBe(0);
    expect(view).toMatchObject({ evaluadas: ingreso.length - 1, aplicables: ingreso.length - 1, noAplicables: 1, pendientes: 0, completionStatus: 'COMPLETO', riskStatus: 'CONTROLADO' });
  });

  it('no presenta Controlado si hay respuestas seguras junto con pendientes o N/O', () => {
    const pending = inspect((index) => index === 0 ? 'Sí' : null).view;
    const notObserved = inspect((index) => index === 0 ? 'Sí' : 'N/O').view;
    expect(pending).toMatchObject({ completionStatus: 'INCOMPLETO', riskStatus: 'INCOMPLETO' });
    expect(notObserved).toMatchObject({ completionStatus: 'REQUIERE_VERIFICACION', riskStatus: 'REQUIERE_VERIFICACION' });
  });

  it('no presenta Controlado si hay respuestas seguras junto con Otros', () => {
    const view = inspect((index) => index === 0 ? 'Sí' : index === 1 ? 'Otros' : 'Sí').view;
    expect(view).toMatchObject({ completionStatus: 'REQUIERE_REVISION', riskStatus: 'REQUIERE_REVISION' });
  });
});
