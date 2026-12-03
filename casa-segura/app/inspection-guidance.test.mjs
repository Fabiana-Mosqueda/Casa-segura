import { describe, expect, it } from 'vitest';
import { guidanceForItem, smokeDetectorRecommendation } from './inspection-guidance.mjs';

describe('ayudas de observación', () => {
  it('no da por verificada de noche una observación diurna', () => {
    const guidance = guidanceForItem('Iluminación insuficiente.', { luz: 'día' });
    expect(guidance.message).toMatch(/no confirma.*nocturna/i);
    expect(guidance.message).toContain('N/O');
  });
  it('permite indicar observación diurna y nocturna', () => {
    expect(guidanceForItem('Iluminación insuficiente.', { luz: 'ambas' }).message).toMatch(/día y noche/i);
  });
  it('orienta a N/O si no se identificó la planta y no infiere toxicidad por aspecto', () => {
    const message = guidanceForItem('Plantas ornamentales tóxicas al alcance de niños o mascotas.').message;
    expect(message).toContain('N/O');
    expect(message).toMatch(/sequedad o pelusas.*no identifican toxicidad/i);
  });
  it('genera sugerencia preventiva con alternativa económica sin afirmar obligación universal', () => {
    const recommendation = smokeDetectorRecommendation({}, 'No');
    expect(recommendation).toMatchObject({ titulo: expect.stringMatching(/no es una obligación/i), prioridad: expect.any(String), alternativa: expect.any(String), normativa: expect.stringMatching(/no determina obligaciones legales/i) });
    expect(recommendation.alternativa).toMatch(/presupuesto es limitado/i);
    expect(smokeDetectorRecommendation({ presencia: 'presente', estado: 'en-servicio', funcionamiento: 'funciona' })).toBeNull();
  });
});
