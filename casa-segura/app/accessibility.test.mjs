import { describe, expect, it } from 'vitest';
import { calculateICS } from '../engine/ics-engine.mjs';
import catalogMetadata from '../catalog/metadata.json';
import catalogItems from '../catalog/items.json';
import factors from '../catalog/factores-mv.json';
import {
  ACCESSIBILITY_QUESTIONS,
  ACCESSIBILITY_MODULE_ID,
  QUESTION_STATUS,
  accessibilityCompletion,
  accessibilityReportReadiness,
  accessibilityPersonKey,
  createAccessibilityAssessment,
  setAccessibilityOverall,
  updateAccessibilityProfile,
  updateAccessibilityQuestion,
  validateAccessibilityAssessment,
} from './accessibility.mjs';

const make = (personId = 'person-1') => createAccessibilityAssessment({ personId, idFactory: () => `assessment-${personId}`, now: () => new Date('2026-12-28T15:00:00.000Z') });
const catalog = { metadata: catalogMetadata, items: catalogItems, factoresMV: factors };

describe('modelo de evaluación cualitativa de accesibilidad', () => {
  it('inicializa doce preguntas sin asignarles un estado seguro', () => {
    const assessment = make();
    expect(assessment.moduleId).toBe(ACCESSIBILITY_MODULE_ID);
    expect(ACCESSIBILITY_QUESTIONS).toHaveLength(12);
    expect(Object.values(assessment.questions)).toHaveLength(12);
    expect(Object.values(assessment.questions).every((question) => question.estado === QUESTION_STATUS.UNANSWERED)).toBe(true);
    expect(accessibilityCompletion(assessment)).toMatchObject({ key: 'not-performed', label: 'No se realizó', answered: 0, total: 12 });
  });

  it('mantiene exactamente los cinco ámbitos requeridos y distribuye las doce preguntas sin vacíos', () => {
    const distribution = Object.fromEntries([...new Set(ACCESSIBILITY_QUESTIONS.map((question) => question.domain))].sort().map((domain) => [domain, ACCESSIBILITY_QUESTIONS.filter((question) => question.domain === domain).length]));
    expect(distribution).toEqual({
      'Asistencia y cuidados': 1,
      'Autonomía y transferencias': 2,
      'Caídas y pedido de ayuda': 1,
      'Evacuación': 1,
      'Vivienda': 7,
    });
    expect(Object.values(distribution).every((count) => count > 0)).toBe(true);
    expect(Object.values(distribution).reduce((sum, count) => sum + count, 0)).toBe(12);
  });

  it('distingue informe cargando, listo y con error de recuperación', () => {
    expect(accessibilityReportReadiness(null)).toBe('loading');
    expect(accessibilityReportReadiness({ assessments: [], photos: [] })).toBe('ready');
    expect(accessibilityReportReadiness(null, 'IndexedDB no disponible')).toBe('error');
  });

  it('separa personas y conserva perfil temporal, permanente y apoyo sin inferir autonomía', () => {
    const temporary = updateAccessibilityProfile(make('temporary'), { wheelchairUse: 'temporal', autonomy: 'ayuda_parcial', support: 'variable', environmentsUsed: ['Ingreso', 'Baños'] }, ['Ingreso', 'Baños']);
    const permanent = updateAccessibilityProfile(make('permanent'), { wheelchairUse: 'permanente', autonomy: 'autonoma', support: 'no', environmentsUsed: ['Living'] }, ['Ingreso', 'Baños', 'Living']);
    expect(temporary.profile).toMatchObject({ wheelchairUse: 'temporal', autonomy: 'ayuda_parcial', support: 'variable' });
    expect(permanent.profile).toMatchObject({ wheelchairUse: 'permanente', autonomy: 'autonoma', support: 'no' });
    expect(temporary.key).not.toBe(permanent.key);
    expect(accessibilityPersonKey('principal', 'a')).not.toBe(accessibilityPersonKey('principal', 'b'));
    expect(() => updateAccessibilityProfile(temporary, { environmentsUsed: ['inventado'] }, ['Ingreso', 'Baños'])).toThrow(/ambiente/i);
  });

  it('exige justificación para No aplica antes de guardar', () => {
    const assessment = make();
    expect(() => updateAccessibilityQuestion(assessment, 'P3', { estado: QUESTION_STATUS.NOT_APPLICABLE })).toThrow(/justificación/i);
    const updated = updateAccessibilityQuestion(assessment, 'P3', { justificacionNoAplica: 'El ingreso evaluado es el único acceso habitual.' });
    const saved = updateAccessibilityQuestion(updated, 'P3', { estado: QUESTION_STATUS.NOT_APPLICABLE });
    expect(validateAccessibilityAssessment(saved)).toBe(true);
    expect(saved.questions.P3).toMatchObject({ estado: QUESTION_STATUS.NOT_APPLICABLE, justificacionNoAplica: 'El ingreso evaluado es el único acceso habitual.' });
    expect(() => validateAccessibilityAssessment({ ...saved, questions: { ...saved.questions, P3: { ...saved.questions.P3, justificacionNoAplica: '' } } })).toThrow(/justificación/i);
  });

  it('distingue respuesta pendiente, verificación pendiente y evaluación realizada', () => {
    const assessment = make();
    const partlyAnswered = updateAccessibilityQuestion(assessment, 'P1', { estado: QUESTION_STATUS.ADEQUATE });
    expect(accessibilityCompletion(partlyAnswered).label).toBe('Pendiente');
    const allAnswered = ACCESSIBILITY_QUESTIONS.reduce((current, question) => {
      const state = question.id === 'P12' ? QUESTION_STATUS.VERIFY : QUESTION_STATUS.ADEQUATE;
      return updateAccessibilityQuestion(current, question.id, { estado: state });
    }, assessment);
    expect(accessibilityCompletion(allAnswered)).toMatchObject({ key: 'pending', label: 'Pendiente', answered: 12 });
    const verified = updateAccessibilityQuestion(allAnswered, 'P12', { estado: QUESTION_STATUS.IMPROVEMENTS });
    expect(accessibilityCompletion(verified)).toMatchObject({ key: 'performed', label: 'Fue realizada', answered: 12 });
  });

  it('mantiene el estado general manual, sin derivarlo de las respuestas', () => {
    const assessment = updateAccessibilityQuestion(make(), 'P1', { estado: QUESTION_STATUS.UNSAFE });
    expect(assessment.overall.estado).toBe('');
    expect(() => setAccessibilityOverall(assessment, QUESTION_STATUS.UNSAFE, '')).toThrow(/justificación/i);
    const updated = setAccessibilityOverall(assessment, QUESTION_STATUS.IMPROVEMENTS, 'Criterio profesional registrado por quien evalúa.');
    expect(updated.overall).toEqual({ estado: QUESTION_STATUS.IMPROVEMENTS, justificacion: 'Criterio profesional registrado por quien evalúa.' });
  });

  it('registra ancho observado o declarado sin imponer un mínimo normativo', () => {
    const observed = updateAccessibilityQuestion(make(), 'P4', { estado: QUESTION_STATUS.VERIFY, anchoLibreCm: 61.5, fuenteAncho: 'observado' });
    expect(observed.questions.P4).toMatchObject({ anchoLibreCm: 61.5, fuenteAncho: 'observado' });
    const declared = updateAccessibilityQuestion(observed, 'P4', { anchoLibreCm: 55, fuenteAncho: 'declarado' });
    expect(declared.questions.P4.anchoLibreCm).toBe(55);
    expect(() => updateAccessibilityQuestion(declared, 'P4', { anchoLibreCm: -1 })).toThrow(/mayor que cero/i);
  });

  it('ofrece recomendación profesional solo en P1, P2, P6 y P10', () => {
    for (const questionId of ['P1', 'P2', 'P6', 'P10']) {
      expect(updateAccessibilityQuestion(make(), questionId, { recomendarEvaluacionProfesional: true }).questions[questionId].recomendarEvaluacionProfesional).toBe(true);
    }
    expect(updateAccessibilityQuestion(make(), 'P3', { recomendarEvaluacionProfesional: true }).questions.P3.recomendarEvaluacionProfesional).toBe(false);
  });

  it('mantiene silla de ruedas como factor N/D en el catálogo', () => {
    const wheelchair = factors.find((entry) => entry.factor === 'Usuario de silla de ruedas (no deambula)');
    expect(wheelchair).toMatchObject({ valor: null });
  });

  it('no cambia el resultado ICS al registrar una evaluación de accesibilidad', () => {
    const occupants = [{ id: 'person-1', edad: 7, factors: ['Usuario de silla de ruedas (no deambula)'] }];
    const responses = {};
    const before = calculateICS({ catalog, responses, occupants });
    const moduleAssessment = updateAccessibilityQuestion(make('person-1'), 'P1', { estado: QUESTION_STATUS.UNSAFE, observacion: 'Evaluación funcional independiente.' });
    expect(moduleAssessment.questions.P1.estado).toBe(QUESTION_STATUS.UNSAFE);
    const after = calculateICS({ catalog, responses, occupants });
    expect(after).toEqual(before);
  });
});
