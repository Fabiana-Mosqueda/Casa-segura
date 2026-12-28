export const ACCESSIBILITY_MODULE_ID = 'wheelchair-accessibility';
export const ACCESSIBILITY_MODULE_VERSION = 1;

export const QUESTION_STATUS = Object.freeze({
  UNANSWERED: 'SIN_RESPONDER',
  ADEQUATE: 'ADECUADA',
  IMPROVEMENTS: 'REQUIERE_MEJORAS',
  UNSAFE: 'INSEGURA',
  VERIFY: 'PENDIENTE_VERIFICAR',
  NOT_APPLICABLE: 'NO_APLICA',
});

export const QUESTION_STATUS_LABELS = Object.freeze({
  [QUESTION_STATUS.UNANSWERED]: 'Sin responder',
  [QUESTION_STATUS.ADEQUATE]: 'Adecuada',
  [QUESTION_STATUS.IMPROVEMENTS]: 'Requiere mejoras',
  [QUESTION_STATUS.UNSAFE]: 'Insegura',
  [QUESTION_STATUS.VERIFY]: 'Pendiente de verificar',
  [QUESTION_STATUS.NOT_APPLICABLE]: 'No aplica',
});

export const ACCESSIBILITY_QUESTIONS = Object.freeze([
  { id: 'P1', domain: 'Autonomía y transferencias', text: '¿Las transferencias habituales entre silla de ruedas, cama, inodoro u otras superficies se realizan en condiciones adecuadas?', professionalReview: true },
  { id: 'P2', domain: 'Autonomía y transferencias', text: '¿La persona puede maniobrar y utilizar los frenos de su silla en las condiciones habituales de la vivienda?', professionalReview: true },
  { id: 'P3', domain: 'Vivienda', text: '¿El ingreso a la vivienda permite el acceso habitual de la persona? Considerar accesos, rampas y desniveles.' },
  { id: 'P4', domain: 'Vivienda', text: '¿Cuál es el ancho libre observado o declarado de puertas y pasos? Registrar en centímetros cuando sea posible.' },
  { id: 'P5', domain: 'Vivienda', text: '¿Los ambientes permiten maniobrar y realizar los giros necesarios para las actividades habituales?' },
  { id: 'P6', domain: 'Vivienda', text: '¿El baño permite el uso habitual, las transferencias y la asistencia cuando corresponda?', professionalReview: true },
  { id: 'P7', domain: 'Vivienda', text: '¿Los elementos de uso frecuente están al alcance de la persona? Considerar interruptores, mesadas y otros elementos cotidianos.' },
  { id: 'P8', domain: 'Vivienda', text: '¿Los recorridos habituales presentan desniveles, obstáculos, superficies inestables u otras dificultades?' },
  { id: 'P9', domain: 'Vivienda', text: '¿El dormitorio permite el acceso, la circulación, las transferencias y las actividades habituales?' },
  { id: 'P10', domain: 'Asistencia y cuidados', text: 'Cuando necesita ayuda, ¿la asistencia está disponible y puede realizarse con espacio, ayudas técnicas y condiciones seguras para ambas personas?', professionalReview: true },
  { id: 'P11', domain: 'Caídas y pedido de ayuda', text: 'Si se produce una caída o una emergencia, ¿la persona dispone de un medio adecuado para pedir ayuda?' },
  { id: 'P12', domain: 'Evacuación', text: '¿Existe una alternativa de evacuación prevista y compatible con las condiciones reales de la persona y de la vivienda?' },
]);

const VALID_QUESTION_STATUSES = new Set(Object.values(QUESTION_STATUS));
const PROFILE_VALUES = Object.freeze({
  wheelchairUse: new Set(['temporal', 'permanente', '']),
  autonomy: new Set(['autonoma', 'ayuda_parcial', 'asistencia_permanente', '']),
  support: new Set(['si', 'no', 'variable', '']),
});
const OVERALL_STATES = new Set([
  QUESTION_STATUS.ADEQUATE,
  QUESTION_STATUS.IMPROVEMENTS,
  QUESTION_STATUS.UNSAFE,
  QUESTION_STATUS.VERIFY,
  QUESTION_STATUS.NOT_APPLICABLE,
]);
const questionIds = new Set(ACCESSIBILITY_QUESTIONS.map((question) => question.id));

function emptyQuestion() {
  return {
    estado: QUESTION_STATUS.UNANSWERED,
    observacion: '',
    recomendacion: '',
    recomendarEvaluacionProfesional: false,
    ambientes: [],
    anchoLibreCm: null,
    fuenteAncho: '',
    justificacionNoAplica: '',
  };
}

export function createAccessibilityAssessment({ personId, caseId = 'principal', idFactory = () => globalThis.crypto?.randomUUID?.() || `access-${Date.now()}-${Math.random().toString(36).slice(2)}`, now = () => new Date() } = {}) {
  if (!personId) throw new Error('Se requiere el identificador existente de la persona evaluada.');
  if (!caseId) throw new Error('Se requiere el identificador del caso.');
  return {
    id: idFactory(),
    key: accessibilityPersonKey(caseId, personId),
    moduleId: ACCESSIBILITY_MODULE_ID,
    moduleVersion: ACCESSIBILITY_MODULE_VERSION,
    caseId: String(caseId),
    personId: String(personId),
    createdAt: now().toISOString(),
    updatedAt: now().toISOString(),
    profile: { wheelchairUse: '', autonomy: '', support: '', environmentsUsed: [] },
    overall: { estado: '', justificacion: '' },
    questions: Object.fromEntries(ACCESSIBILITY_QUESTIONS.map(({ id }) => [id, emptyQuestion()])),
  };
}

export function accessibilityPersonKey(caseId, personId) {
  if (!caseId || !personId) throw new Error('Se requieren el caso y la persona para asociar la evaluación.');
  return JSON.stringify([String(caseId), String(personId)]);
}

export function accessibilityQuestionKey(assessmentId, questionId) {
  if (!assessmentId || !questionIds.has(questionId)) throw new Error('Se requiere una evaluación y una pregunta válidas.');
  return JSON.stringify([String(assessmentId), questionId]);
}

export function updateAccessibilityQuestion(assessment, questionId, patch) {
  if (!questionIds.has(questionId)) throw new Error('La pregunta no pertenece al módulo de accesibilidad.');
  const current = assessment?.questions?.[questionId] || emptyQuestion();
  const next = { ...current, ...patch };
  if (!VALID_QUESTION_STATUSES.has(next.estado)) throw new Error('Seleccioná un estado válido para la pregunta.');
  if (next.estado === QUESTION_STATUS.NOT_APPLICABLE && !String(next.justificacionNoAplica || '').trim()) {
    throw new Error('Escribí una justificación breve para indicar que esta pregunta no aplica.');
  }
  if (next.anchoLibreCm != null && (!Number.isFinite(Number(next.anchoLibreCm)) || Number(next.anchoLibreCm) < 0)) {
    throw new Error('El ancho libre debe ser un número de centímetros igual o mayor que cero.');
  }
  const definition = ACCESSIBILITY_QUESTIONS.find((question) => question.id === questionId);
  next.recomendarEvaluacionProfesional = Boolean(definition.professionalReview && next.recomendarEvaluacionProfesional);
  return { ...assessment, questions: { ...assessment.questions, [questionId]: next } };
}

export function updateAccessibilityProfile(assessment, patch, allowedEnvironments = []) {
  const profile = { ...assessment.profile, ...patch };
  for (const [field, values] of Object.entries(PROFILE_VALUES)) {
    if (!values.has(profile[field] ?? '')) throw new Error(`Valor no válido en el perfil: ${field}.`);
  }
  if (!Array.isArray(profile.environmentsUsed)) throw new Error('Elegí los ambientes habituales de la lista disponible.');
  const allowed = new Set(allowedEnvironments.map(String));
  if (profile.environmentsUsed.some((environment) => !allowed.has(String(environment)))) throw new Error('El perfil contiene un ambiente que no está disponible en Casa Segura.');
  profile.environmentsUsed = [...new Set(profile.environmentsUsed.map(String))];
  return { ...assessment, profile };
}

export function setAccessibilityOverall(assessment, estado, justificacion) {
  if (!OVERALL_STATES.has(estado)) throw new Error('Elegí un estado general cualitativo válido.');
  if (!String(justificacion || '').trim()) throw new Error('El estado general requiere una justificación escrita.');
  return { ...assessment, overall: { estado, justificacion: String(justificacion).trim() } };
}

export function accessibilityCompletion(assessment) {
  const answers = ACCESSIBILITY_QUESTIONS.map(({ id }) => assessment?.questions?.[id] || emptyQuestion());
  const answered = answers.filter((question) => question.estado !== QUESTION_STATUS.UNANSWERED).length;
  if (answered === 0) return { key: 'not-performed', label: 'No se realizó', answered, total: answers.length };
  if (answered < answers.length || answers.some((question) => question.estado === QUESTION_STATUS.VERIFY)) {
    return { key: 'pending', label: 'Pendiente', answered, total: answers.length };
  }
  return { key: 'performed', label: 'Fue realizada', answered, total: answers.length };
}

export function accessibilityReportReadiness(data, error = '') {
  if (error) return 'error';
  if (!data) return 'loading';
  return 'ready';
}

export function validateAccessibilityAssessment(assessment) {
  if (!assessment || assessment.moduleId !== ACCESSIBILITY_MODULE_ID || assessment.moduleVersion !== ACCESSIBILITY_MODULE_VERSION) {
    throw new Error('La evaluación no corresponde a una versión compatible del módulo.');
  }
  if (!assessment.id || !assessment.caseId || !assessment.personId) throw new Error('Faltan identificadores de la evaluación.');
  for (const { id } of ACCESSIBILITY_QUESTIONS) {
    const question = assessment.questions?.[id] || emptyQuestion();
    if (!VALID_QUESTION_STATUSES.has(question.estado)) throw new Error(`Estado no válido en ${id}.`);
    if (question.estado === QUESTION_STATUS.NOT_APPLICABLE && !String(question.justificacionNoAplica || '').trim()) {
      throw new Error(`${id}: escribí una justificación para «No aplica».`);
    }
    if (!Array.isArray(question.ambientes)) throw new Error(`${id}: la lista de ambientes relacionados no es válida.`);
  }
  if (assessment.overall?.estado && (!OVERALL_STATES.has(assessment.overall.estado) || !String(assessment.overall.justificacion || '').trim())) {
    throw new Error('El estado general manual necesita un estado y una justificación.');
  }
  return true;
}
