import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ACCESSIBILITY_QUESTIONS,
  QUESTION_STATUS,
  QUESTION_STATUS_LABELS,
  accessibilityCompletion,
  createAccessibilityAssessment,
  setAccessibilityOverall,
  updateAccessibilityProfile,
  updateAccessibilityQuestion,
} from './accessibility.mjs';
import { getAccessibilityStore, MAX_ACCESSIBILITY_PHOTOS_PER_QUESTION, processAccessibilityPhoto } from './accessibility-data.mjs';

const UI = "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
const panel = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, padding: 14, margin: '10px 0' };
const input = { width: '100%', boxSizing: 'border-box', border: '1px solid var(--line)', borderRadius: 9, padding: '10px 11px', background: 'var(--paper)', color: 'var(--ink)', font: `14px ${UI}`, marginTop: 5 };
const fieldLabel = { display: 'block', color: 'var(--mute)', font: `700 12px ${UI}`, marginTop: 10 };
const button = { minHeight: 42, padding: '9px 12px', borderRadius: 9, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink)', font: `700 13px ${UI}`, cursor: 'pointer' };
const CASE_ID = 'principal';

export default function AccessibilityEvaluation({ person, environments, onBack }) {
  const [assessment, setAssessment] = useState(null);
  const assessmentRef = useRef(null);
  const [photos, setPhotos] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState('');
  const [loading, setLoading] = useState(true);
  const previewUrls = useRef([]);
  const saveQueue = useRef(Promise.resolve());
  const store = useMemo(() => getAccessibilityStore(), []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const existing = await store.getAssessment(CASE_ID, person.id);
        const current = existing || createAccessibilityAssessment({ personId: person.id, caseId: CASE_ID });
        if (!existing) await store.saveAssessment(current);
        const savedPhotos = existing ? await store.listPhotos(existing.id) : [];
        if (active) {
          assessmentRef.current = current;
          setAssessment(current);
          setPhotos(savedPhotos);
          if (existing?.updatedAt) setSavedAt(existing.updatedAt);
          setError('');
        }
      } catch (loadError) {
        if (active) setError(loadError.message || 'No se pudo abrir la evaluación.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; previewUrls.current.forEach((url) => URL.revokeObjectURL(url)); };
  }, [person.id, store]);

  useEffect(() => {
    const urls = photos.map((photo) => URL.createObjectURL(photo.blob));
    previewUrls.current = urls;
    setPhotos((current) => current.map((photo, index) => ({ ...photo, previewUrl: urls[index] })));
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [photos.length]);

  const save = async (candidate) => {
    const next = { ...candidate, updatedAt: new Date().toISOString() };
    assessmentRef.current = next;
    setAssessment(next);
    setSaving(true);
    const write = saveQueue.current.catch(() => {}).then(() => store.saveAssessment(next));
    saveQueue.current = write;
    try { await write; setSavedAt(next.updatedAt); setError(''); }
    catch (saveError) { setError(saveError.message || 'No se pudo guardar la evaluación.'); }
    finally { if (saveQueue.current === write) setSaving(false); }
  };

  const editProfile = (patch) => {
    try { void save(updateAccessibilityProfile(assessmentRef.current, patch, environments)); }
    catch (editError) { setError(editError.message); }
  };
  const editQuestion = (questionId, patch) => {
    try { void save(updateAccessibilityQuestion(assessmentRef.current, questionId, patch)); }
    catch (editError) { setError(editError.message); }
  };
  const editOverall = (estado, justificacion) => {
    try { void save(setAccessibilityOverall(assessmentRef.current, estado, justificacion)); }
    catch (editError) { setError(editError.message); }
  };
  const addPhoto = async (event, questionId) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !assessmentRef.current || !assessment) return;
    try {
      const photo = await processAccessibilityPhoto(file, { assessment: assessmentRef.current, questionId });
      const saved = await store.addPhoto(photo);
      setPhotos((current) => [...current, saved]);
      setError('');
    } catch (photoError) {
      setError(photoError.message || 'No se pudo guardar la fotografía.');
    }
  };
  const deletePhoto = async (photo) => {
    if (!window.confirm('¿Borrar esta fotografía de la evaluación de accesibilidad?')) return;
    try {
      await store.deletePhoto(photo.id);
      setPhotos((current) => current.filter((entry) => entry.id !== photo.id));
      setError('');
    } catch (deleteError) { setError(deleteError.message || 'No se pudo borrar la fotografía.'); }
  };

  if (loading) return <div role="status" style={{ ...panel, color: 'var(--mute)', fontFamily: UI }}>Cargando evaluación de accesibilidad…</div>;
  if (!assessment) return <div style={panel}><div role="alert" style={{ color: '#a32622', fontFamily: UI }}>{error || 'No se pudo cargar la evaluación.'}</div><button onClick={onBack} style={{ ...button, marginTop: 10 }}>Volver a ocupantes</button></div>;
  const progress = accessibilityCompletion(assessment);

  return (
    <section aria-label={`Evaluación de accesibilidad para ${person.nombre || 'persona'}`} style={{ fontFamily: UI, color: 'var(--ink)', padding: '0 12px 24px' }}>
      <header style={{ position: 'sticky', top: 0, zIndex: 2, background: 'var(--navy)', color: '#fff', margin: '0 -12px 12px', padding: '12px 14px', borderRadius: '0 0 12px 12px' }}>
        <button onClick={onBack} style={{ ...button, minHeight: 38, marginRight: 9 }}>‹ Volver</button>
        <strong>Accesibilidad y asistencia · {person.nombre || 'Persona'}</strong>
      </header>
      <div style={{ ...panel, background: 'var(--notebg)', lineHeight: 1.5, fontSize: 13 }}>
        Evaluación cualitativa independiente del ICS. No modifica el índice ni sus resultados. Basarse en información declarada y observaciones seguras; no pedir ni realizar transferencias o pruebas físicas que puedan causar lesiones.
        <div style={{ marginTop: 7 }}><strong>Avance:</strong> {progress.label} · {progress.answered} de {progress.total} preguntas con estado. Este rótulo describe el grado de realización, no si la vivienda es accesible.</div>
        <div style={{ marginTop: 4, fontSize: 12, color: 'var(--mute)' }}>{saving ? 'Guardando…' : savedAt ? `Guardado en este dispositivo · ${new Date(savedAt).toLocaleString()}` : 'Los cambios se guardan en este dispositivo.'}</div>
      </div>
      {error && <div role="alert" style={{ ...panel, color: '#a32622', borderColor: '#a32622' }}>{error}</div>}

      <section style={panel}>
        <h2 style={{ fontSize: 17, margin: '0 0 4px' }}>Perfil declarado</h2>
        <p style={{ fontSize: 12, color: 'var(--mute)', margin: '4px 0' }}>No inferir autonomía ni necesidad de ayuda por edad, diagnóstico o dispositivo.</p>
        <label style={fieldLabel}>Uso de silla</label>
        <select aria-label="Uso de silla" value={assessment.profile.wheelchairUse} onChange={(event) => editProfile({ wheelchairUse: event.target.value })} style={input}>
          <option value="">Sin consignar</option><option value="temporal">Temporal</option><option value="permanente">Permanente</option>
        </select>
        <label style={fieldLabel}>Autonomía declarada</label>
        <select aria-label="Autonomía declarada" value={assessment.profile.autonomy} onChange={(event) => editProfile({ autonomy: event.target.value })} style={input}>
          <option value="">Sin consignar</option><option value="autonoma">Autónoma</option><option value="ayuda_parcial">Requiere ayuda parcial</option><option value="asistencia_permanente">Requiere asistencia permanente</option>
        </select>
        <label style={fieldLabel}>Disponibilidad de cuidador o persona de apoyo</label>
        <select aria-label="Disponibilidad de apoyo" value={assessment.profile.support} onChange={(event) => editProfile({ support: event.target.value })} style={input}>
          <option value="">Sin consignar</option><option value="si">Sí</option><option value="no">No</option><option value="variable">Variable</option>
        </select>
        <div style={{ ...fieldLabel, marginTop: 14 }}>Ambientes que utiliza habitualmente</div>
        {environments.map((environment) => <label key={environment} style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 38, fontSize: 13 }}>
          <input type="checkbox" checked={assessment.profile.environmentsUsed.includes(environment)} onChange={(event) => editProfile({ environmentsUsed: event.target.checked ? [...assessment.profile.environmentsUsed, environment] : assessment.profile.environmentsUsed.filter((entry) => entry !== environment) })} />{environment}
        </label>)}
      </section>

      <section style={panel}>
        <h2 style={{ fontSize: 17, margin: '0 0 4px' }}>Estado general cualitativo</h2>
        <p style={{ fontSize: 12, color: 'var(--mute)', margin: '4px 0' }}>Selección manual; no se calcula a partir de las doce preguntas. Requiere justificación profesional.</p>
        <label style={fieldLabel}>Estado general</label>
        <select aria-label="Estado general cualitativo" value={assessment.overall.estado} onChange={(event) => editOverall(event.target.value, assessmentRef.current.overall.justificacion)} style={input}>
          <option value="">Sin consignar</option>
          <option value={QUESTION_STATUS.ADEQUATE}>Adecuada</option>
          <option value={QUESTION_STATUS.IMPROVEMENTS}>Requiere mejoras</option>
          <option value={QUESTION_STATUS.UNSAFE}>Insegura</option>
          <option value={QUESTION_STATUS.VERIFY}>Pendiente de verificar</option>
          <option value={QUESTION_STATUS.NOT_APPLICABLE}>No aplica</option>
        </select>
        <label style={fieldLabel}>Justificación profesional</label>
        <textarea aria-label="Justificación profesional del estado general" rows={3} value={assessment.overall.justificacion} onChange={(event) => {
          const state = assessmentRef.current.overall.estado;
          if (state) editOverall(state, event.target.value);
          else void save({ ...assessmentRef.current, overall: { ...assessmentRef.current.overall, justificacion: event.target.value } });
        }} style={{ ...input, resize: 'vertical' }} placeholder="Escribí la justificación antes de seleccionar el estado general." />
      </section>

      {ACCESSIBILITY_QUESTIONS.map((question) => {
        const answer = assessment.questions[question.id];
        const questionPhotos = photos.filter((photo) => photo.questionId === question.id);
        return <article key={question.id} style={panel}>
          <div style={{ color: 'var(--mute)', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>{question.domain} · {question.id}</div>
          <h3 style={{ fontSize: 15, lineHeight: 1.45, margin: '5px 0 9px' }}>{question.text}</h3>
          <label style={fieldLabel}>Estado</label>
          <select aria-label={`${question.id} estado`} value={answer.estado} onChange={(event) => editQuestion(question.id, { estado: event.target.value })} style={input}>
            {Object.values(QUESTION_STATUS).map((status) => <option key={status} value={status}>{QUESTION_STATUS_LABELS[status]}</option>)}
          </select>
          <label style={fieldLabel}>Ambientes relacionados, si corresponde</label>
          {environments.map((environment) => <label key={environment} style={{ display: 'inline-flex', gap: 5, alignItems: 'center', margin: '6px 12px 0 0', fontSize: 12 }}>
            <input type="checkbox" checked={answer.ambientes.includes(environment)} onChange={(event) => editQuestion(question.id, { ambientes: event.target.checked ? [...answer.ambientes, environment] : answer.ambientes.filter((entry) => entry !== environment) })} />{environment}
          </label>)}
          {question.id === 'P4' && <>
            <label style={fieldLabel}>Ancho libre (cm), si se pudo medir o declarar</label>
            <input aria-label="Ancho libre en centímetros" type="number" inputMode="decimal" min="0" step="0.1" value={answer.anchoLibreCm ?? ''} onChange={(event) => editQuestion(question.id, { anchoLibreCm: event.target.value === '' ? null : Number(event.target.value) })} style={input} />
            <label style={fieldLabel}>Origen del dato</label>
            <select aria-label="Origen del ancho" value={answer.fuenteAncho} onChange={(event) => editQuestion(question.id, { fuenteAncho: event.target.value })} style={input}>
              <option value="">Sin consignar</option><option value="observado">Observado</option><option value="declarado">Declarado</option>
            </select>
            <div style={{ color: 'var(--mute)', fontSize: 12, marginTop: 5 }}>Se registra el dato sin compararlo con dimensiones mínimas ni emitir juicio normativo.</div>
          </>}
          <label style={fieldLabel}>Observación</label>
          <textarea aria-label={`${question.id} observación`} rows={2} value={answer.observacion} onChange={(event) => editQuestion(question.id, { observacion: event.target.value })} style={{ ...input, resize: 'vertical' }} placeholder="Información declarada u observación segura" />
          <label style={fieldLabel}>Recomendación</label>
          <textarea aria-label={`${question.id} recomendación`} rows={2} value={answer.recomendacion} onChange={(event) => editQuestion(question.id, { recomendacion: event.target.value })} style={{ ...input, resize: 'vertical' }} placeholder="Orientación acordada, si corresponde" />
          {question.professionalReview && <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, marginTop: 10 }}>
            <input type="checkbox" checked={answer.recomendarEvaluacionProfesional} onChange={(event) => editQuestion(question.id, { recomendarEvaluacionProfesional: event.target.checked })} />
            <span>Recomendar evaluación profesional (terapia ocupacional o kinesiología). Es una recomendación de quien evalúa, no un diagnóstico ni una derivación automática.</span>
          </label>}
          <label style={fieldLabel}>Justificación de «No aplica» (obligatoria si se selecciona ese estado)</label>
          <textarea aria-label={`${question.id} justificación de no aplica`} rows={2} value={answer.justificacionNoAplica} onChange={(event) => editQuestion(question.id, { justificacionNoAplica: event.target.value })} style={{ ...input, resize: 'vertical' }} placeholder="Explicá brevemente por qué no aplica" />
          <div style={{ borderTop: '1px solid var(--line)', marginTop: 12, paddingTop: 9 }}>
            <div style={{ color: 'var(--mute)', fontSize: 12 }}>Fotografías opcionales ({questionPhotos.length}/{MAX_ACCESSIBILITY_PHOTOS_PER_QUESTION})</div>
            <div style={{ color: 'var(--mute)', fontSize: 11, marginTop: 3 }}>Evitá caras, documentos y datos identificatorios. Las fotos quedan asociadas solo a esta evaluación y pregunta.</div>
            {questionPhotos.length < MAX_ACCESSIBILITY_PHOTOS_PER_QUESTION && <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <label style={{ ...button, flex: 1, textAlign: 'center' }}>📷 Cámara<input aria-label={`${question.id} agregar foto con cámara`} type="file" accept="image/*" capture="environment" onChange={(event) => addPhoto(event, question.id)} style={{ display: 'none' }} /></label>
              <label style={{ ...button, flex: 1, textAlign: 'center' }}>🖼 Galería<input aria-label={`${question.id} agregar foto de galería`} type="file" accept="image/*" onChange={(event) => addPhoto(event, question.id)} style={{ display: 'none' }} /></label>
            </div>}
            {questionPhotos.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {questionPhotos.map((photo) => <figure key={photo.id} style={{ width: 92, margin: 0 }}>
                <img src={photo.previewUrl} alt={`Evidencia de ${question.id}`} style={{ width: 92, height: 76, objectFit: 'cover', borderRadius: 7 }} />
                <button onClick={() => deletePhoto(photo)} style={{ ...button, width: '100%', minHeight: 34, padding: 4 }}>Borrar</button>
                <figcaption style={{ fontSize: 9, color: 'var(--mute)' }}>{new Date(photo.fechaHora).toLocaleString()}</figcaption>
              </figure>)}
            </div>}
          </div>
        </article>;
      })}
      <button onClick={onBack} style={{ ...button, width: '100%', marginTop: 5 }}>Volver a ocupantes</button>
    </section>
  );
}
