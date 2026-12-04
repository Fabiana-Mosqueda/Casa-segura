import React, { useState, useEffect, useMemo, useRef } from 'react';
import catalogMetadata from '../catalog/metadata.json';
import catalogItems from '../catalog/items.json';
import catalogFactors from '../catalog/factores-mv.json';
import { calculateICS } from '../engine/ics-engine.mjs';
import { appStackFromHistoryState, hasAppHistoryBack, normalizeNavigationStack, pushAppRoute, restoreAppHistory } from './navigation.mjs';
import { createCorrectiveAction, DEFAULT_INSTANCE_ID, getInspectionStore, processPhoto } from './inspection-data.mjs';
import { guidanceForItem, smokeDetectorRecommendation } from './inspection-guidance.mjs';
import { summarizeCompletion } from './completion.mjs';

const CATALOG = { metadata: catalogMetadata, items: catalogItems, factoresMV: catalogFactors };
const APP_CATALOG = { ...CATALOG, items: catalogItems.filter((item) => item.tipo === 'HALLAZGO') };
const DATA = APP_CATALOG.items.map((item) => ({
  id: item.id,
  a: item.ambiente,
  c: Number(item.id.slice(item.id.indexOf('-') + 1)),
  t: item.texto,
  pb: item.pb,
  cci: item.cci === 'Sí',
  r: item.riesgoPrimario,
}));
const RESPONSE_IDS = new Map(DATA.map((item) => [item.a + '::' + item.c, item.id]));
const AMBIENTES = [...new Set(DATA.map((item) => item.a))];
const COPYRIGHT = '© 2026 Fabiana Mosqueda — Todos los derechos reservados · Ley 11.723';

/* ============================================================
   CASA SEGURA® — Inspector de Campo (prototipo)
   Checklist táctil por ambiente + cálculo real de ICS (PB×MV)
   con regla de veto CCI, calculado en el momento, sin Excel.
   ============================================================ */


const NAVY = '#16324F';
const NAVY_DARK = '#0E2238';
const PAPER = '#F5F3EE';
const CARD = '#FFFFFF';
const INK = '#20303F';
const MUTE = '#6B7A88';
const LINE = '#E2E0D8';
const GREEN = '#2E7D46';
const GREEN_BG = '#E7F3EA';
const AMBER = '#C97A1A';
const AMBER_BG = '#FBEEDD';
const RED = '#B23A2E';
const RED_BG = '#F7E7E4';
const RED_DARK = '#7A1F17';

const FONT_UI = "'IBM Plex Sans', ui-sans-serif, system-ui, -apple-system, sans-serif";
const FONT_MONO = "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace";
const FONT_DISPLAY = "'Barlow Semi Condensed', 'IBM Plex Sans', ui-sans-serif, sans-serif";

/* ---------- Condiciones de vulnerabilidad seleccionables ---------- */
const CONDITION_BINDINGS = [
  { key: 'postOpCadera', label: 'Post-operatorio de cadera (<6 meses)', factors: ['Post-operatorio de CADERA <6 meses'] },
  { key: 'postOpRodilla', label: 'Post-operatorio de rodilla (<6 meses)', factors: ['Post-operatorio de RODILLA (artroplastia) <6 meses'] },
  { key: 'parkinson', label: 'Parkinson u otro trastorno de la marcha', factors: ['Parkinson u otro trastorno de la marcha'] },
  { key: 'benzodiacepinas', label: 'Medicación sedante / benzodiacepinas', factors: ['Medicación sedante, hipnótica o benzodiacepinas'] },
  { key: 'antidepresivos', label: 'Antidepresivos (uso regular)', factors: ['Antidepresivos (uso regular)'] },
  { key: 'diabetesSinInsulina', label: 'Diabetes mellitus, sin insulina', factors: ['Diabetes mellitus tipo 2, sin tratamiento insulínico'] },
  { key: 'diabetesConInsulina', label: 'Diabetes con insulina / hipoglucemias', factors: ['Diabetes mellitus con tratamiento insulínico o hipoglucemias recurrentes'] },
  { key: 'deficitVisual', label: 'Déficit visual no corregido', factors: ['Déficit visual no corregido'] },
  { key: 'deterioroCognitivo', label: 'Deterioro cognitivo / demencia', factors: ['Deterioro cognitivo', 'Deterioro cognitivo / demencia'] },
  { key: 'epilepsia', label: 'Epilepsia no controlada', factors: ['Epilepsia no controlada'] },
  { key: 'movilidadReducida', label: 'Movilidad reducida', factors: ['Adulto mayor con movilidad reducida'] },
  { key: 'ndPica', label: 'Cond. del neurodesarrollo con pica', factors: ['Persona con condición del neurodesarrollo (ND) con conducta de pica'] },
  { key: 'embarazoPrimSegundo', label: 'Embarazada — 1er o 2do trimestre', factors: ['Embarazo (cualquier trimestre) — exposición a CO/gas'] },
  { key: 'embarazoTercero', label: 'Embarazada — 3er trimestre', factors: ['Embarazo (3er trimestre)', 'Embarazo (cualquier trimestre) — exposición a CO/gas'] },
];
const CONDICIONES = CONDITION_BINDINGS.map(({ key, label, factors }) => ({
  key,
  label,
  factors: factors.map((factorName) => {
    const factor = CATALOG.factoresMV.find((entry) => entry.factor === factorName);
    if (!factor) throw new Error('Factor MV ausente del catálogo: ' + factorName);
    return factor.factor;
  }),
}));

function factorsForOccupant(persona) {
  return CONDICIONES.filter((condition) => persona.cond && persona.cond[condition.key])
    .flatMap((condition) => condition.factors);
}

function responsesForEngine(respuestas) {
  const responses = {};
  for (const [ambiente, values] of Object.entries(respuestas || {})) {
    for (const [codigo, answer] of Object.entries(values || {})) {
      const itemId = RESPONSE_IDS.get(ambiente + '::' + Number(codigo));
      if (itemId) responses[itemId] = answer;
    }
  }
  return responses;
}

function calculateAppInspection(respuestas, ocupantes) {
  return calculateICS({
    catalog: APP_CATALOG,
    responses: responsesForEngine(respuestas),
    occupants: ocupantes.map((persona) => ({
      id: String(persona.id),
      name: persona.nombre,
      age: persona.edad == null || persona.edad === '' ? null : Number(persona.edad),
      factors: factorsForOccupant(persona),
    })),
  });
}
function uid() { return Math.random().toString(36).slice(2, 10); }

/* ---------- storage helpers ---------- */
async function loadJSON(key, fallback) {
  try {
    const value = window.localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch { return fallback; }
}
async function saveJSON(key, value) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* noop */ }
}

/* ================= UI bits ================= */
function Chip({ children, tone = 'mute' }) {
  const tones = {
    mute: { bg: '#EEECE4', fg: MUTE },
    green: { bg: GREEN_BG, fg: GREEN },
    amber: { bg: AMBER_BG, fg: AMBER },
    red: { bg: RED_BG, fg: RED },
  };
  const t = tones[tone];
  return (
    <span style={{
      display: 'inline-block', padding: '3px 10px', borderRadius: 999,
      fontFamily: FONT_MONO, fontSize: 12, fontWeight: 600, letterSpacing: 0.3,
      background: t.bg, color: t.fg,
    }}>{children}</span>
  );
}

function TopBar({ title, onBack }) {
  return (
    <div style={{
      background: NAVY, color: '#fff', padding: '14px 16px', display: 'flex',
      alignItems: 'center', gap: 10, position: 'sticky', top: 0, zIndex: 10,
    }}>
      {onBack && (
        <button onClick={onBack} style={{
          background: 'rgba(255,255,255,0.12)', border: 'none', color: '#fff',
          borderRadius: 8, width: 34, height: 34, fontSize: 18, cursor: 'pointer',
        }}>‹</button>
      )}
      <div>
        <div style={{ fontFamily: FONT_MONO, fontSize: 11, letterSpacing: 1.5, color: '#9FB6CC', textTransform: 'uppercase' }}>Casa Segura®</div>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 21, fontWeight: 600 }}>{title}</div>
      </div>
    </div>
  );
}

function BigButton({ children, onClick, sub, icon }) {
  return (
    <button onClick={onClick} style={{
      width: '100%', textAlign: 'left', background: CARD, border: `1px solid ${LINE}`,
      borderRadius: 14, padding: '16px 16px', marginBottom: 12, display: 'flex',
      alignItems: 'center', gap: 14, cursor: 'pointer', boxShadow: '0 1px 2px rgba(20,30,40,0.05)',
    }}>
      <div style={{
        width: 44, height: 44, borderRadius: 10, background: PAPER, display: 'flex',
        alignItems: 'center', justifyContent: 'center', fontSize: 20, flexShrink: 0,
      }}>{icon}</div>
      <div style={{ flex: 1 }}>
        <div style={{ fontFamily: FONT_UI, fontWeight: 700, fontSize: 16, color: INK }}>{children}</div>
        {sub && <div style={{ fontFamily: FONT_UI, fontSize: 13, color: MUTE, marginTop: 2 }}>{sub}</div>}
      </div>
      <div style={{ color: MUTE, fontSize: 18 }}>›</div>
    </button>
  );
}

/* ================= Home ================= */
function Home({ ocupantes, respuestas, onGo, visita, onVisitChange, errorDatos }) {
  const totalAmb = AMBIENTES.length;
  const iniciados = AMBIENTES.filter((a) => respuestas[a] && Object.keys(respuestas[a]).length > 0).length;
  return (
    <div style={{ padding: 16 }}>
      <div style={{ background: `linear-gradient(135deg, ${NAVY} 0%, ${NAVY_DARK} 100%)`, borderRadius: 16, padding: 20, color: '#fff', marginBottom: 20 }}>
        <div style={{ fontFamily: FONT_MONO, fontSize: 11, letterSpacing: 1.5, color: '#9FB6CC', textTransform: 'uppercase' }}>Prototipo de campo</div>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 26, fontWeight: 700, marginTop: 4 }}>Inspección en curso</div>
        <div style={{ display: 'flex', gap: 18, marginTop: 14 }}>
          <div><div style={{ fontFamily: FONT_MONO, fontSize: 26, fontWeight: 700 }}>{ocupantes.length}</div><div style={{ fontFamily: FONT_UI, fontSize: 12, color: '#B9CBDC' }}>ocupantes cargados</div></div>
          <div><div style={{ fontFamily: FONT_MONO, fontSize: 26, fontWeight: 700 }}>{iniciados}/{totalAmb}</div><div style={{ fontFamily: FONT_UI, fontSize: 12, color: '#B9CBDC' }}>ambientes iniciados</div></div>
        </div>
      </div>
      {errorDatos && <div role="alert" style={{ padding: 12, background: RED_BG, color: RED_DARK, borderRadius: 10, fontFamily: FONT_UI, fontSize: 13, marginBottom: 12 }}>{errorDatos}</div>}
      <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, marginBottom: 14 }}>
        <div style={{ fontFamily: FONT_UI, fontWeight: 700, color: INK, marginBottom: 8 }}>Datos de la visita (opcionales)</div>
        <div style={{ fontFamily: FONT_UI, fontSize: 12, color: MUTE, marginBottom: 10 }}>Inicio automático: {visita?.startedAt ? new Date(visita.startedAt).toLocaleString() : 'pendiente'}</div>
        <label style={lbl}>Clima</label><select value={visita?.clima || ''} onChange={(event) => onVisitChange({ ...visita, clima: event.target.value })} style={inp}><option value="">Sin especificar</option><option value="seco">Seco</option><option value="lluvia">Lluvia</option></select>
        <label style={lbl}>Luz observada</label><select value={visita?.luz || ''} onChange={(event) => onVisitChange({ ...visita, luz: event.target.value })} style={inp}><option value="">Sin especificar</option><option value="día">Día</option><option value="noche">Noche</option><option value="ambas">Ambas (día y noche)</option></select>
        <label style={lbl}>Nota libre</label><textarea value={visita?.nota || ''} onChange={(event) => onVisitChange({ ...visita, nota: event.target.value })} rows={2} placeholder="Observaciones de la visita" style={{ ...inp, resize: 'vertical' }} />
        <div style={{ fontFamily: FONT_UI, fontSize: 11, color: MUTE, marginTop: 9 }}>Se guarda con la inspección como dato contextual; no modifica el cálculo del ICS.</div>
      </div>
      <BigButton icon="👪" sub={ocupantes.length ? `${ocupantes.length} persona(s) cargada(s)` : 'Empezá por acá'} onClick={() => onGo('ficha')}>Ocupantes de la vivienda</BigButton>
      <BigButton icon="📋" sub="Elegí un ambiente y respondé el checklist" onClick={() => onGo('lista')}>Inspeccionar ambiente</BigButton>
      <BigButton icon="📊" sub="ICS real por ambiente, calculado al toque" onClick={() => onGo('resumen')}>Ver resumen de la vivienda</BigButton>
      <div style={{ marginTop: 8, padding: 14, background: '#EFEAE0', borderRadius: 12, fontFamily: FONT_UI, fontSize: 12.5, color: MUTE, lineHeight: 1.5 }}>Prototipo interactivo — simplificación deliberada: asume que todos los ocupantes cargados transitan todos los ambientes. No reemplaza la base de trabajo en Excel (BC-ICS / MV congeladas); es un banco de pruebas rápido para validar la lógica en campo.</div>
    </div>
  );
}
/* ================= Ficha de ocupantes ================= */
function FormPersona({ persona, onSave, onCancel }) {
  const [p, setP] = useState(persona || { id: uid(), nombre: '', edad: '', cond: {} });
  const toggle = (k) => setP((s) => ({ ...s, cond: { ...s.cond, [k]: !s.cond[k] } }));
  return (
    <div style={{ padding: 16 }}>
      <label style={lbl}>Nombre</label>
      <input value={p.nombre} onChange={(e) => setP({ ...p, nombre: e.target.value })}
        placeholder="Ej: Ana" style={inp} />
      <label style={lbl}>Edad</label>
      <input type="number" value={p.edad} onChange={(e) => setP({ ...p, edad: e.target.value === '' ? '' : Number(e.target.value) })}
        placeholder="Ej: 78" style={inp} />
      <label style={{ ...lbl, marginTop: 16 }}>Condiciones relevantes</label>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
        {CONDICIONES.map((c) => (
          <label key={c.key} style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
            background: p.cond[c.key] ? RED_BG : CARD, border: `1px solid ${p.cond[c.key] ? RED : LINE}`,
            borderRadius: 10, cursor: 'pointer', fontFamily: FONT_UI, fontSize: 14, color: INK,
          }}>
            <input type="checkbox" checked={!!p.cond[c.key]} onChange={() => toggle(c.key)} style={{ width: 18, height: 18 }} />
            {c.label}
          </label>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
        <button onClick={onCancel} style={btnGhost}>Cancelar</button>
        <button onClick={() => p.nombre.trim() && onSave(p)} style={btnPrimary}>Guardar</button>
      </div>
    </div>
  );
}
const lbl = { display: 'block', fontFamily: FONT_UI, fontSize: 12.5, fontWeight: 700, color: MUTE, marginTop: 10, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.4 };
const inp = { width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: 10, border: `1px solid ${LINE}`, fontFamily: FONT_UI, fontSize: 15, color: INK, background: CARD };
const btnPrimary = { flex: 1, padding: '12px 16px', borderRadius: 10, border: 'none', background: NAVY, color: '#fff', fontFamily: FONT_UI, fontWeight: 700, fontSize: 15, cursor: 'pointer' };
const btnGhost = { flex: 1, padding: '12px 16px', borderRadius: 10, border: `1px solid ${LINE}`, background: CARD, color: INK, fontFamily: FONT_UI, fontWeight: 700, fontSize: 15, cursor: 'pointer' };

function Ficha({ ocupantes, setOcupantes, onBack }) {
  const [editing, setEditing] = useState(null); // null | 'new' | persona
  if (editing) {
    return (
      <div>
        <TopBar title={editing === 'new' ? 'Nueva persona' : 'Editar persona'} onBack={() => setEditing(null)} />
        <FormPersona
          persona={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSave={(p) => {
            setOcupantes((prev) => {
              const exists = prev.some((x) => x.id === p.id);
              return exists ? prev.map((x) => (x.id === p.id ? p : x)) : [...prev, p];
            });
            setEditing(null);
          }}
        />
      </div>
    );
  }
  return (
    <div>
      <TopBar title="Ocupantes de la vivienda" onBack={onBack} />
      <div style={{ padding: 16 }}>
        {ocupantes.length === 0 && (
          <div style={{ fontFamily: FONT_UI, color: MUTE, fontSize: 14, marginBottom: 14 }}>
            Todavía no cargaste a nadie. Agregá al menos una persona para poder calcular el MV.
          </div>
        )}
        {ocupantes.map((p) => {
          const activas = CONDICIONES.filter((c) => p.cond && p.cond[c.key]);
          return (
            <div key={p.id} onClick={() => setEditing(p)} style={{
              background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, marginBottom: 10, cursor: 'pointer',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <div style={{ fontFamily: FONT_UI, fontWeight: 700, fontSize: 15.5, color: INK }}>{p.nombre}</div>
                <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: MUTE }}>{p.edad} años</div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {p.edad < 5 && <Chip tone="amber">niño &lt;5</Chip>}
                {p.edad >= 75 && <Chip tone="amber">75+</Chip>}
                {p.edad >= 65 && p.edad < 75 && <Chip tone="amber">65-74</Chip>}
                {activas.map((c) => <Chip key={c.key} tone="red">{c.label}</Chip>)}
                {activas.length === 0 && p.edad >= 5 && p.edad < 65 && <Chip>sin condiciones</Chip>}
              </div>
            </div>
          );
        })}
        <button onClick={() => setEditing('new')} style={{ ...btnPrimary, width: '100%', marginTop: 6 }}>+ Agregar persona</button>
      </div>
    </div>
  );
}

/* ================= Lista de ambientes ================= */
function statusFor(ambiente, inspection) {
  const result = inspection.porAmbiente[ambiente];
  const metrics = summarizeCompletion(result);
  const riskTones = { SIN_DATOS: 'mute', SIN_EVALUAR: 'mute', SIN_ITEMS_APLICABLES: 'mute', INCOMPLETO: 'amber', REQUIERE_VERIFICACION: 'amber', REQUIERE_REVISION: 'amber', REVISION_REQUERIDA: 'amber', CONTROLADO: 'green', MODERADO: 'amber', CRITICO: 'red' };
  const riskLabels = { SIN_DATOS: 'Sin empezar', SIN_EVALUAR: 'Sin evaluar', SIN_ITEMS_APLICABLES: 'Sin ítems aplicables', INCOMPLETO: 'Incompleto', REQUIERE_VERIFICACION: 'Requiere verificación', REQUIERE_REVISION: 'Revisión requerida', REVISION_REQUERIDA: 'Revisión requerida', CONTROLADO: 'Controlado', MODERADO: 'Moderado', CRITICO: 'Crítico' };
  const completionTones = { SIN_ITEMS_APLICABLES: 'mute', REQUIERE_VERIFICACION: 'amber', INCOMPLETO: 'amber', REQUIERE_REVISION: 'amber', COMPLETO: 'green' };
  return {
    ...metrics,
    noCount: result.no,
    ics: result.ics,
    anyCCI: result.cciVeto,
    tone: riskTones[metrics.riskStatus] || 'mute',
    label: result.cciVeto ? 'CRÍTICO (CCI)' : riskLabels[metrics.riskStatus],
    completionTone: completionTones[metrics.completionStatus],
  };
}
function ListaAmbientes({ respuestas, ocupantes, onOpen, onBack }) {
  const inspection = useMemo(() => calculateAppInspection(respuestas, ocupantes), [respuestas, ocupantes]);
  return (
    <div>
      <TopBar title="Elegí un ambiente" onBack={onBack} />
      <div style={{ padding: 16 }}>
        {AMBIENTES.map((a) => {
          const s = statusFor(a, inspection);
          const barColor = { mute: '#D8D5C9', green: GREEN, amber: AMBER, red: RED }[s.tone];
          return (
            <button key={a} onClick={() => onOpen(a)} style={{
              width: '100%', textAlign: 'left', display: 'flex', alignItems: 'stretch', gap: 0,
              background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, marginBottom: 10,
              overflow: 'hidden', cursor: 'pointer', padding: 0,
            }}>
              <div style={{ width: 6, background: barColor, flexShrink: 0 }} />
              <div style={{ flex: 1, padding: '12px 14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ fontFamily: FONT_UI, fontWeight: 700, fontSize: 15, color: INK }}>{a}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 4 }}>
                    {s.riskStatus !== s.completionStatus && <Chip tone={s.tone}>{s.label}</Chip>}
                    <Chip tone={s.completionTone}>{s.completionLabel}</Chip>
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: 10, rowGap: 3, marginTop: 7, fontFamily: FONT_MONO, fontSize: 11.5, color: MUTE }}>
                  <span>Evaluadas {s.evaluadas}/{s.aplicables}</span>
                  <span>N/C {s.noAplicables}</span>
                  <span>N/O {s.noObservadas}</span>
                  <span>Pendientes {s.pendientes}</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
/* ================= Checklist de un ambiente ================= */
const OPCIONES = [
  { value: 'Sí', label: 'Sin peligro' },
  { value: 'No', label: 'Hay peligro' },
  { value: 'N/C', label: 'N/C' },
  { value: 'N/O', label: 'N/O' },
];

function ChecklistAmbiente({ ambiente, respuestas, setRespuestas, onBack, catalogVersion, visita }) {
  const items = useMemo(() => DATA.filter((d) => d.a === ambiente), [ambiente]);
  const r = respuestas[ambiente] || {};
  const [notas, setNotas] = useState({});
  const [detalles, setDetalles] = useState({});
  const [accionesCorrectivas, setAccionesCorrectivas] = useState({});
  const [borradoresAcciones, setBorradoresAcciones] = useState({});
  const [fotos, setFotos] = useState({});
  const [errorDatos, setErrorDatos] = useState('');
  const previewUrls = useRef([]);
  useEffect(() => () => previewUrls.current.forEach((url) => URL.revokeObjectURL(url)), []);
  useEffect(() => {
    let active = true;
    (async () => {
      const urls = [];
      try {
        const store = await getInspectionStore();
        const records = await Promise.all(items.map((item) => store.getItemRecord(DEFAULT_INSTANCE_ID, item.id)));
        const photoGroups = await Promise.all(items.map((item) => store.listPhotos(DEFAULT_INSTANCE_ID, item.id)));
        const photoMap = {};
        photoGroups.forEach((group, index) => {
          const codigo = items[index].c;
          photoMap[codigo] = group.map((photo) => {
            const previewUrl = URL.createObjectURL(photo.blob);
            urls.push(previewUrl); previewUrls.current.push(previewUrl);
            return { ...photo, previewUrl };
          });
        });
        if (active) {
          setNotas(Object.fromEntries(records.filter(Boolean).map((record) => [Number(record.idItem.slice(record.idItem.indexOf('-') + 1)), record.nota || ''])));
          setDetalles(Object.fromEntries(records.filter((record) => record?.detalles).map((record) => [Number(record.idItem.slice(record.idItem.indexOf('-') + 1)), record.detalles])));
          setAccionesCorrectivas(Object.fromEntries(records.filter((record) => record?.accionesCorrectivas?.length).map((record) => [Number(record.idItem.slice(record.idItem.indexOf('-') + 1)), record.accionesCorrectivas])));
          setFotos(photoMap);
          setErrorDatos('');
        } else urls.forEach((url) => URL.revokeObjectURL(url));
      } catch (error) { if (active) setErrorDatos(error.message); }
    })();
    return () => { active = false; };
  }, [items]);
  const saveNote = async (codigo, nota) => {
    setNotas((previous) => ({ ...previous, [codigo]: nota }));
    const idItem = RESPONSE_IDS.get(ambiente + '::' + codigo);
    try {
      const store = await getInspectionStore();
      await store.saveItemRecord({ idAmbienteInstancia: DEFAULT_INSTANCE_ID, idItem, respuesta: r[codigo] || null, nota, catalogVersion });
      setErrorDatos('');
    } catch (error) { setErrorDatos(error.message); }
  };
  const saveDetail = async (codigo, field, value) => {
    const nextDetails = { ...(detalles[codigo] || {}), [field]: value };
    setDetalles((previous) => ({ ...previous, [codigo]: nextDetails }));
    const idItem = RESPONSE_IDS.get(ambiente + '::' + codigo);
    try {
      await (await getInspectionStore()).saveItemRecord({ idAmbienteInstancia: DEFAULT_INSTANCE_ID, idItem, respuesta: r[codigo] || null, nota: notas[codigo] || '', detalles: nextDetails, catalogVersion });
      setErrorDatos('');
    } catch (error) { setErrorDatos(error.message); }
  };
  const saveCorrectiveAction = async (codigo, idItem) => {
    const descripcion = String(borradoresAcciones[codigo] || '').trim();
    if (r[codigo] !== 'No') { setErrorDatos('Primero registrá “Hay peligro” para conservar el hallazgo original.'); return; }
    try {
      const store = await getInspectionStore();
      const record = await store.getItemRecord(DEFAULT_INSTANCE_ID, idItem);
      if (record && record.respuesta !== 'No') throw new Error('La respuesta cambió desde que se abrió este ítem. Recargalo y volvé a verificar antes de registrar la acción.');
      const responseRecord = await store.saveItemRecord({ idAmbienteInstancia: DEFAULT_INSTANCE_ID, idItem, ...(record ? {} : { respuesta: 'No', respuestaRegistradaEn: null }), nota: notas[codigo] || record?.nota || '', detalles: detalles[codigo] || record?.detalles || {}, catalogVersion: record?.catalogVersion || catalogVersion });
      if (responseRecord.respuesta !== 'No') throw new Error('La respuesta cambió mientras se registraba la acción. Recargá el ítem y volvé a verificar.');
      const action = createCorrectiveAction({ descripcion, hallazgoOriginal: { respuesta: 'No', respuestaRegistradaEn: responseRecord.respuestaRegistradaEn, nota: responseRecord.nota, catalogVersion: responseRecord.catalogVersion }, catalogVersion });
      const updated = await store.addCorrectiveAction(DEFAULT_INSTANCE_ID, idItem, action);
      setAccionesCorrectivas((previous) => ({ ...previous, [codigo]: updated.accionesCorrectivas }));
      setBorradoresAcciones((previous) => ({ ...previous, [codigo]: '' }));
      setErrorDatos('');
    } catch (error) { setErrorDatos(error.message); }
  };
  const setResp = (codigo, val) => {
    if ((accionesCorrectivas[codigo] || []).length) { setErrorDatos('La respuesta original está protegida porque ya tiene una acción correctiva registrada.'); return; }
    setRespuestas((prev) => {
      const values = { ...(prev[ambiente] || {}) };
      if (values[codigo] === val) delete values[codigo]; else values[codigo] = val;
      const next = { ...prev };
      if (Object.keys(values).length) next[ambiente] = values; else delete next[ambiente];
      return next;
    });
    const answer = r[codigo] === val ? null : val;
    const idItem = RESPONSE_IDS.get(ambiente + '::' + codigo);
    getInspectionStore().saveItemRecord({ idAmbienteInstancia: DEFAULT_INSTANCE_ID, idItem, respuesta: answer, respuestaRegistradaEn: answer ? new Date().toISOString() : null, nota: notas[codigo] || '', detalles: detalles[codigo] || {}, catalogVersion }).catch((error) => setErrorDatos(error.message));
  };
  const addPhoto = async (event, codigo, idItem) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    try {
      const photo = await processPhoto(file, { idAmbienteInstancia: DEFAULT_INSTANCE_ID, idItem, catalogVersion });
      await (await getInspectionStore()).addPhoto(photo);
      const previewUrl = URL.createObjectURL(photo.blob); previewUrls.current.push(previewUrl);
      setFotos((previous) => ({ ...previous, [codigo]: [...(previous[codigo] || []), { ...photo, previewUrl }] }));
      setErrorDatos('');
    } catch (error) { setErrorDatos(error.message); }
  };
  const deletePhoto = async (codigo, photo) => {
    try {
      await (await getInspectionStore()).deletePhoto(photo.id);
      URL.revokeObjectURL(photo.previewUrl);
      previewUrls.current = previewUrls.current.filter((url) => url !== photo.previewUrl);
      setFotos((previous) => ({ ...previous, [codigo]: (previous[codigo] || []).filter((entry) => entry.id !== photo.id) }));
    } catch (error) { setErrorDatos(error.message); }
  };
  return (
    <div>
      <TopBar title={ambiente} onBack={onBack} />
      <div style={{ padding: '10px 16px 100px' }}>
        {errorDatos && <div role="alert" style={{ fontFamily: FONT_UI, color: RED, fontSize: 13, marginBottom: 10 }}>{errorDatos}</div>}
        {items.map((it) => {
          const val = r[it.c]; const itemPhotos = fotos[it.c] || [];
          const guidance = guidanceForItem(it.t, { luz: visita?.luz || '' });
          const itemDetails = detalles[it.c] || {};
          const actions = accionesCorrectivas[it.c] || [];
          const recommendation = guidance?.kind === 'smoke' ? smokeDetectorRecommendation(itemDetails, val) : null;
          return (
            <div key={it.c} style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: 12, marginBottom: 10 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: MUTE, marginTop: 2 }}>#{it.c}</div>
                <div style={{ flex: 1, fontFamily: FONT_UI, fontSize: 14.5, color: INK, lineHeight: 1.4 }}>{it.t}{it.cci && <span style={{ color: RED, marginLeft: 6 }} title="Condición crítica inmediata">⚠</span>}</div>
              </div>
              {guidance?.kind === 'lighting' && <div style={{ fontFamily: FONT_UI, fontSize: 12, color: AMBER, background: AMBER_BG, borderRadius: 8, padding: 9, marginTop: 9 }}>{guidance.message}</div>}
              {guidance?.kind === 'plants' && <div style={{ fontFamily: FONT_UI, fontSize: 12, color: AMBER, background: AMBER_BG, borderRadius: 8, padding: 9, marginTop: 9 }}>{guidance.message}</div>}
              {guidance?.kind === 'smoke' && <div style={{ background: '#F2F5F7', borderRadius: 9, padding: 10, marginTop: 9 }}>
                <div style={{ fontFamily: FONT_UI, fontSize: 12, color: INK, marginBottom: 6 }}>Registro descriptivo del detector (no cambia la respuesta ni el ICS).</div>
                <label style={lbl}>Existencia</label><select value={itemDetails.presencia || ''} onChange={(event) => saveDetail(it.c, 'presencia', event.target.value)} style={inp}><option value="">Sin verificar</option><option value="presente">Presente</option><option value="ausente">Ausente</option></select>
                <label style={lbl}>Estado</label><select value={itemDetails.estado || ''} onChange={(event) => saveDetail(it.c, 'estado', event.target.value)} style={inp}><option value="">Sin verificar</option><option value="en-servicio">En servicio</option><option value="fuera-de-servicio">Fuera de servicio</option></select>
                <label style={lbl}>Funcionamiento</label><select value={itemDetails.funcionamiento || ''} onChange={(event) => saveDetail(it.c, 'funcionamiento', event.target.value)} style={inp}><option value="">Sin verificar</option><option value="funciona">Probado: funciona</option><option value="no-funciona">Probado: no funciona</option><option value="no-probado">No probado</option></select>
                {recommendation && <div style={{ fontFamily: FONT_UI, fontSize: 12, color: INK, background: '#FFF8E8', padding: 9, borderRadius: 7, marginTop: 8 }}><strong>{recommendation.titulo}</strong><div style={{ marginTop: 4 }}>{recommendation.prioridad}</div><div style={{ marginTop: 4 }}>{recommendation.alternativa}</div><div style={{ marginTop: 4, color: MUTE }}>{recommendation.normativa}</div><label style={{ ...lbl, marginTop: 8 }}>Alternativa acorde al presupuesto del hogar (opcional)</label><textarea value={itemDetails.alternativaEconomica || ''} onChange={(event) => saveDetail(it.c, 'alternativaEconomica', event.target.value)} rows={2} placeholder="Acuerdo o próximo paso factible" style={{ ...inp, resize: 'vertical' }} /></div>}
              </div>}
              <div style={{ fontFamily: FONT_UI, fontSize: 12, fontWeight: 600, color: MUTE, marginTop: 10 }}>¿Se observa este peligro?</div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                {OPCIONES.map((op) => {
                  const active = val === op.value; const tone = op.value === 'Sí' ? GREEN : op.value === 'No' ? RED : MUTE; const bg = op.value === 'Sí' ? GREEN_BG : op.value === 'No' ? RED_BG : '#EEECE4';
                  return <button key={op.value} disabled={actions.length > 0} onClick={() => setResp(it.c, op.value)} style={{ flex: 1, padding: '9px 4px', borderRadius: 9, cursor: actions.length ? 'not-allowed' : 'pointer', opacity: actions.length ? 0.65 : 1, border: active ? `2px solid ${tone}` : `1px solid ${LINE}`, background: active ? bg : CARD, color: active ? tone : MUTE, fontFamily: FONT_UI, fontWeight: 700, fontSize: 13 }}>{op.label}</button>;
                })}
              </div>
              {actions.length > 0 && <div style={{ marginTop: 9, padding: 9, background: GREEN_BG, borderRadius: 8, fontFamily: FONT_UI, fontSize: 12, color: INK }}><strong>Hallazgo original conservado: Hay peligro (No).</strong>{actions.map((action) => <div key={action.id} style={{ marginTop: 6 }}><div>Acción: {action.descripcion}</div><div style={{ color: MUTE }}>Registrada {new Date(action.fechaHora).toLocaleString()} · Catálogo {action.catalogVersion || 'sin versión registrada'}{action.hallazgoOriginal.nota && <> · Nota original: {action.hallazgoOriginal.nota}</>}</div></div>)}</div>}
              {val === 'No' && <div style={{ marginTop: 10, padding: 10, border: `1px solid ${LINE}`, borderRadius: 9 }}><label style={lbl}>Acción correctiva realizada durante la inspección (opcional)</label><textarea value={borradoresAcciones[it.c] || ''} onChange={(event) => setBorradoresAcciones((previous) => ({ ...previous, [it.c]: event.target.value }))} rows={2} placeholder="Qué hizo el inspector para corregir o reducir el peligro" style={{ ...inp, resize: 'vertical' }} /><button disabled={!String(borradoresAcciones[it.c] || '').trim()} onClick={() => saveCorrectiveAction(it.c, it.id)} style={{ ...btnGhost, marginTop: 6, opacity: String(borradoresAcciones[it.c] || '').trim() ? 1 : 0.55 }}>Registrar acción sin borrar el hallazgo</button></div>}
              <label style={{ ...lbl, marginTop: 12 }}>Nota (opcional)</label>
              <textarea value={notas[it.c] || ''} onChange={(event) => saveNote(it.c, event.target.value)} rows={2} placeholder="Observación del ítem" style={{ ...inp, resize: 'vertical' }} />
              <div style={{ fontFamily: FONT_UI, fontSize: 12, color: MUTE, marginTop: 12 }}>Fotos de evidencia ({itemPhotos.length}/3)</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                <label style={{ ...btnGhost, display: 'block', textAlign: 'center', cursor: 'pointer' }}>📷 Cámara<input type="file" accept="image/*" capture="environment" onChange={(event) => addPhoto(event, it.c, it.id)} style={{ display: 'none' }} /></label>
                <label style={{ ...btnGhost, display: 'block', textAlign: 'center', cursor: 'pointer' }}>🖼 Galería<input type="file" accept="image/*" onChange={(event) => addPhoto(event, it.c, it.id)} style={{ display: 'none' }} /></label>
              </div>
              <div style={{ fontFamily: FONT_UI, fontSize: 11, color: MUTE, marginTop: 5 }}>Evitá caras, número de casa y documentos.</div>
              {itemPhotos.length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>{itemPhotos.map((photo) => <div key={photo.id} style={{ width: 92 }}><img src={photo.previewUrl} alt="Evidencia del ítem" style={{ width: 92, height: 76, borderRadius: 8, objectFit: 'cover' }} /><button onClick={() => deletePhoto(it.c, photo)} style={{ ...btnGhost, width: '100%', padding: 5, fontSize: 11 }}>Borrar</button><div style={{ fontSize: 9, color: MUTE }}>{new Date(photo.fechaHora).toLocaleString()}</div></div>)}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
/* ================= Resumen ================= */
function Resumen({ respuestas, ocupantes, onBack, onOpenAmbiente }) {
  const inspection = useMemo(() => calculateAppInspection(respuestas, ocupantes), [respuestas, ocupantes]);
  const rows = AMBIENTES.map((a) => ({ a, ...statusFor(a, inspection) }));
  const totals = rows.reduce((sum, row) => ({
    total: sum.total + row.total,
    si: sum.si + row.evaluadas - row.noCount,
    no: sum.no + row.noCount,
    nc: sum.nc + row.noAplicables,
    noObservables: sum.noObservables + row.noObservadas,
    otros: sum.otros + row.otros,
    pendientes: sum.pendientes + row.pendientes,
  }), { total: 0, si: 0, no: 0, nc: 0, noObservables: 0, otros: 0, pendientes: 0 });
  const globalCCI = inspection.vivienda.cciVeto;
  const globalStatus = summarizeCompletion({ ...totals, estado: inspection.vivienda.estado, cciVeto: globalCCI });
  const homeTones = { SIN_DATOS: 'mute', SIN_EVALUAR: 'mute', SIN_ITEMS_APLICABLES: 'mute', INCOMPLETO: 'amber', REQUIERE_VERIFICACION: 'amber', REQUIERE_REVISION: 'amber', REVISION_REQUERIDA: 'amber', CONTROLADO: 'green', MODERADO: 'amber', CRITICO: 'red' };
  const globalTone = homeTones[globalStatus.riskStatus] || 'mute';
  const globalLabel = { SIN_DATOS: 'Sin datos aún', SIN_EVALUAR: 'Sin evaluar', SIN_ITEMS_APLICABLES: 'Sin ítems aplicables', INCOMPLETO: 'Incompleto', REQUIERE_VERIFICACION: 'Requiere verificación', REQUIERE_REVISION: 'Revisión requerida', REVISION_REQUERIDA: 'Revisión requerida', CONTROLADO: 'Controlado', MODERADO: 'Moderado', CRITICO: 'Crítico' }[globalStatus.riskStatus];
  const bg = { red: RED, amber: AMBER, green: GREEN, mute: MUTE }[globalTone];
  return (
    <div>
      <TopBar title="Resumen de la vivienda" onBack={onBack} />
      <div style={{ padding: 16 }}>
        <div style={{ background: bg, borderRadius: 14, padding: 18, color: '#fff', marginBottom: 16 }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase', opacity: 0.85 }}>Estado general</div>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, fontWeight: 700, marginTop: 2 }}>{globalLabel}</div>
          <div style={{ marginTop: 8, fontFamily: FONT_MONO, fontSize: 11.5, lineHeight: 1.7 }}>Evaluadas {globalStatus.evaluadas}/{globalStatus.aplicables} · N/C {globalStatus.noAplicables} · N/O {globalStatus.noObservadas} · Pendientes {globalStatus.pendientes}</div>
          {globalStatus.completionStatus !== 'COMPLETO' && globalStatus.completionStatus !== 'SIN_ITEMS_APLICABLES' && <div style={{ marginTop: 8, fontFamily: FONT_UI, fontSize: 13, fontWeight: 700 }}>Evaluación: {globalStatus.completionLabel}</div>}
          {globalCCI && <div style={{ fontFamily: FONT_UI, fontSize: 13, marginTop: 6, opacity: 0.95 }}>Hay al menos un hallazgo con Condición Crítica Inmediata — reportalo de inmediato, no esperes al informe.</div>}
        </div>

        {rows.map((r) => (
          <div key={r.a} onClick={() => onOpenAmbiente(r.a)} style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, marginBottom: 10, cursor: 'pointer' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div style={{ fontFamily: FONT_UI, fontWeight: 700, fontSize: 15, color: INK }}>{r.a}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 4 }}>
                {r.riskStatus !== r.completionStatus && <Chip tone={r.tone}>{r.label}</Chip>}
                <Chip tone={r.completionTone}>{r.completionLabel}</Chip>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8, fontFamily: FONT_MONO, fontSize: 11.5, color: MUTE }}>
              <span>Evaluadas {r.evaluadas}/{r.aplicables}</span>
              <span>N/C {r.noAplicables}</span>
              <span>N/O {r.noObservadas}</span>
              <span>Pendientes {r.pendientes}</span>
              <span>{r.noCount} hay peligro</span>
              {!r.anyCCI && <span>ICS real: {r.ics.toFixed(1)}</span>}
            </div>
          </div>
        ))}

        <div style={{ marginTop: 8, padding: 14, background: '#EFEAE0', borderRadius: 12, fontFamily: FONT_UI, fontSize: 12.5, color: MUTE, lineHeight: 1.5 }}>
          Umbrales de semáforo (provisionales, a calibrar con el piloto): 0 hallazgos = Controlado · ICS ≤ 20 = Moderado · ICS &gt; 20 = Crítico ·
          cualquier CCI = Crítico automático, sin importar la suma.
        </div>
      </div>
    </div>
  );
}
/* ================= App ================= */
export default function CasaSeguraApp() {
  const [screen, setScreen] = useState('home'); // home | ficha | lista | checklist | resumen
  const [ambienteActivo, setAmbienteActivo] = useState(null);
  const [navigationStack, setNavigationStack] = useState([{ screen: 'home', ambiente: null }]);
  const [ocupantes, setOcupantes] = useState([]);
  const [respuestas, setRespuestas] = useState({});
  const [catalogVersion, setCatalogVersion] = useState(CATALOG.metadata.catalogVersion);
  const [visita, setVisita] = useState(null);
  const [errorDatos, setErrorDatos] = useState('');
  const [resetArmed, setResetArmed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const saveTimer = useRef(null);
  const visitTimer = useRef(null);
  const resetTimer = useRef(null);

  useEffect(() => {
    (async () => {
      const o = await loadJSON('cs-ocupantes', []);
      const r = await loadJSON('cs-respuestas', {});
      const metadata = await loadJSON('cs-inspection-metadata', {});
      const navigation = await loadJSON('cs-navigation', null);
      const legacyContext = await loadJSON('cs-contexto-inspeccion', { clima: 'seco', momento: 'dia' }) || { clima: 'seco', momento: 'dia' };
      const legacyLight = legacyContext.momento === 'noche' ? 'noche' : legacyContext.momento === 'dia' ? 'día' : '';
      let visitData = { startedAt: new Date().toISOString(), clima: legacyContext.clima || '', luz: legacyLight, nota: '' };
      try {
        const store = getInspectionStore();
        const savedVisit = await store.getVisit();
        if (savedVisit) visitData = { ...visitData, ...savedVisit, startedAt: savedVisit.startedAt || visitData.startedAt };
        else await store.saveVisit(visitData);
        if (savedVisit && !savedVisit.id) await store.saveVisit(visitData);
      } catch (error) { setErrorDatos(error.message); }
      const restoredStack = normalizeNavigationStack(navigation, AMBIENTES);
      const restoredRoute = restoredStack[restoredStack.length - 1];
      restoreAppHistory(window.history, restoredStack);
      setOcupantes(o); setRespuestas(r);
      setNavigationStack(restoredStack);
      setScreen(restoredRoute.screen); setAmbienteActivo(restoredRoute.ambiente);
      setCatalogVersion(metadata && metadata.catalogVersion ? metadata.catalogVersion : CATALOG.metadata.catalogVersion);
      setVisita(visitData);
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    const onPopState = (event) => {
      const restoredStack = appStackFromHistoryState(event.state, AMBIENTES);
      if (!restoredStack) return;
      const route = restoredStack[restoredStack.length - 1];
      setNavigationStack(restoredStack); setScreen(route.screen); setAmbienteActivo(route.ambiente);
      saveJSON('cs-navigation', { stack: restoredStack });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveJSON('cs-ocupantes', ocupantes);
      saveJSON('cs-respuestas', respuestas);
      saveJSON('cs-inspection-metadata', { catalogVersion });
      saveJSON('cs-navigation', { stack: navigationStack });
    }, 400);
  }, [ocupantes, respuestas, catalogVersion, navigationStack, loaded]);

  useEffect(() => {
    if (!loaded || !visita) return;
    clearTimeout(visitTimer.current);
    visitTimer.current = setTimeout(() => getInspectionStore().saveVisit(visita).catch((error) => setErrorDatos(error.message)), 300);
    return () => clearTimeout(visitTimer.current);
  }, [visita, loaded]);
  const navigate = (nextScreen, ambiente = null) => {
    const nextStack = pushAppRoute(window.history, navigationStack, { screen: nextScreen, ambiente });
    setNavigationStack(nextStack); setScreen(nextScreen); setAmbienteActivo(ambiente);
    saveJSON('cs-navigation', { stack: nextStack });
  };
  const backTo = (fallbackScreen) => {
    if (hasAppHistoryBack(window.history)) window.history.back();
    else navigate(fallbackScreen);
  };

  const reset = async () => {
    if (!resetArmed) {
      setResetArmed(true);
      clearTimeout(resetTimer.current);
      resetTimer.current = setTimeout(() => setResetArmed(false), 4500);
      return;
    }
    clearTimeout(resetTimer.current); clearTimeout(saveTimer.current); clearTimeout(visitTimer.current);
    setResetArmed(false); setLoaded(false);
    const homeStack = [{ screen: 'home', ambiente: null }];
    const freshVisit = { startedAt: new Date().toISOString(), clima: '', luz: '', nota: '' };
    for (const key of ['cs-ocupantes', 'cs-respuestas', 'cs-inspection-metadata', 'cs-navigation', 'cs-contexto-inspeccion']) window.localStorage.removeItem(key);
    try { const store = getInspectionStore(); await store.clearAll(); await store.saveVisit(freshVisit); setErrorDatos(''); }
    catch (error) { setErrorDatos(`No se pudieron borrar todos los datos locales: ${error.message}`); }
    restoreAppHistory(window.history, homeStack);
    setNavigationStack(homeStack); setScreen('home'); setAmbienteActivo(null);
    setOcupantes([]); setRespuestas({}); setCatalogVersion(CATALOG.metadata.catalogVersion); setVisita(freshVisit); setLoaded(true);
  };

  return (
    <div style={{ fontFamily: FONT_UI, background: PAPER, minHeight: '100%', maxWidth: 480, margin: '0 auto', borderRadius: 18, overflow: 'hidden', border: `1px solid ${LINE}` }}>
      {screen === 'home' && <Home ocupantes={ocupantes} respuestas={respuestas} visita={visita} onVisitChange={setVisita} errorDatos={errorDatos} onGo={(value) => navigate(value)} />}
      {screen === 'ficha' && <Ficha ocupantes={ocupantes} setOcupantes={setOcupantes} onBack={() => backTo('home')} />}
      {screen === 'lista' && (
        <ListaAmbientes respuestas={respuestas} ocupantes={ocupantes} onBack={() => backTo('home')}
          onOpen={(a) => navigate('checklist', a)} />
      )}
      {screen === 'checklist' && (
        <ChecklistAmbiente ambiente={ambienteActivo} respuestas={respuestas} setRespuestas={setRespuestas} catalogVersion={catalogVersion} visita={visita}
          onBack={() => backTo('lista')} />
      )}
      {screen === 'resumen' && (
        <Resumen respuestas={respuestas} ocupantes={ocupantes} onBack={() => backTo('home')}
          onOpenAmbiente={(a) => navigate('checklist', a)} />
      )}
      {screen === 'home' && (
        <div style={{ padding: '0 16px 20px' }}>
          <button onClick={reset} style={{ ...btnGhost, width: '100%', color: RED_DARK, borderColor: RED }}>{resetArmed ? 'Tocá de nuevo para confirmar el borrado' : 'Reiniciar caso'}</button>
        </div>
      )}    <div role="contentinfo" style={{ padding: '8px 10px', textAlign: 'center', fontFamily: FONT_MONO, fontSize: 9, color: MUTE, background: CARD, borderTop: `1px solid ${LINE}` }}>
      {COPYRIGHT}
    </div>
    </div>
  );
}
