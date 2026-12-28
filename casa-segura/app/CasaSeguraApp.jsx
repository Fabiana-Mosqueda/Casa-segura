import React, { useState, useEffect, useMemo, useRef } from 'react';
import catalogMetadata from '../catalog/metadata.json';
import catalogItems from '../catalog/items.json';
import catalogFactors from '../catalog/factores-mv.json';
import { calculateICS, DEFAULT_THRESHOLDS } from '../engine/ics-engine.mjs';
import { appStackFromHistoryState, hasAppHistoryBack, normalizeNavigationStack, pushAppRoute, replaceAppRoute, restoreAppHistory } from './navigation.mjs';
import { createCorrectiveAction, DEFAULT_INSTANCE_ID, getInspectionStore, processPhoto } from './inspection-data.mjs';
import { guidanceForItem, smokeDetectorRecommendation } from './inspection-guidance.mjs';
import { summarizeCompletion } from './completion.mjs';
import { ageGroupLabel, hasAge, initialVisit, invalidOccupants, MAX_AGE, occupantIssues } from './occupants.mjs';
import { allNotApplicable, clearNotApplicable, markMissingEnvironment } from './environment-bulk.mjs';
import { GUIDED_STEPS, guidedState } from './guided.mjs';
import { ACCESSIBILITY_MODULE_ID, ACCESSIBILITY_QUESTIONS, QUESTION_STATUS_LABELS, accessibilityCompletion, accessibilityReportReadiness } from './accessibility.mjs';
import { getAccessibilityStore } from './accessibility-data.mjs';
import AccessibilityEvaluation from './AccessibilityEvaluation.jsx';
import { deleteOccupantAndAccessibility, recoverPendingOccupantDeletion, OCCUPANT_DELETE_JOURNAL_KEY } from './occupant-deletion.mjs';
import { beginCaseReset, recoverPendingCaseReset, CASE_RESET_JOURNAL_KEY } from './case-reset.mjs';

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
const NOTICE_KEY = 'cs-aviso-aceptado';
const NOTICE_VERSION = 1;
const STATUS_TONES = { SIN_EMPEZAR: 'mute', SIN_DATOS: 'mute', SIN_EVALUAR: 'mute', SIN_ITEMS_APLICABLES: 'mute', INCOMPLETO: 'amber', REQUIERE_VERIFICACION: 'amber', REQUIERE_REVISION: 'amber', REVISION_REQUERIDA: 'amber', CONTROLADO: 'green', MODERADO: 'amber', CRITICO: 'red' };
const STATUS_LABELS = { SIN_EMPEZAR: 'Sin empezar', SIN_DATOS: 'Sin empezar', SIN_EVALUAR: 'Sin evaluar', SIN_ITEMS_APLICABLES: 'Sin ítems aplicables', INCOMPLETO: 'Incompleto', REQUIERE_VERIFICACION: 'Requiere verificación', REQUIERE_REVISION: 'Revisión requerida', REVISION_REQUERIDA: 'Revisión requerida', CONTROLADO: 'Controlado', MODERADO: 'Moderado', CRITICO: 'Crítico' };
const COMPLETION_TONES = { SIN_EMPEZAR: 'mute', SIN_ITEMS_APLICABLES: 'mute', REQUIERE_VERIFICACION: 'amber', INCOMPLETO: 'amber', REQUIERE_REVISION: 'amber', COMPLETO: 'green' };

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
const MUTE = '#55636F';
const LINE = '#E2E0D8';
const GREEN = '#246A39';
const GREEN_BG = '#E7F3EA';
const AMBER = '#8A5208';
const AMBER_BG = '#FBEEDD';
const RED = '#A3342A';
const RED_BG = '#F7E7E4';
const RED_DARK = '#7A1F17';
// Fondos de estado con texto blanco: mismos valores en modo claro y oscuro (contraste ≥ 6:1).
const SOLID_GREEN = '#246A39';
const SOLID_AMBER = '#8A5208';
const SOLID_RED = '#A3342A';
const SOLID_MUTE = '#55636F';
// Acento de navegación: azul marino en claro; en oscuro el build lo cambia por un celeste legible.
const ACCENT = '#16324F';

// Fuentes del sistema: no se descarga nada y se ven nativas en Android e iOS.
const FONT_UI = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const FONT_MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
const FONT_DISPLAY = FONT_UI;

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
  // Movilidad reducida usa el factor de caída de trastorno de la marcha (decisión v2.7) y conserva el de ahogamiento.
  { key: 'movilidadReducida', label: 'Movilidad reducida (camina con dificultad o con ayuda)', factors: ['Adulto mayor con movilidad reducida', 'Parkinson u otro trastorno de la marcha'] },
  { key: 'sillaRuedas', label: 'Usuario de silla de ruedas (no camina)', factors: ['Usuario de silla de ruedas (no deambula)'] },
  { key: 'ndPica', label: 'Cond. del neurodesarrollo con pica', factors: ['Persona con condición del neurodesarrollo (ND) con conducta de pica'] },
  { key: 'embarazoPrimSegundo', label: 'Embarazada — 1er o 2do trimestre', factors: ['Embarazo (cualquier trimestre) — exposición a CO/gas'] },
  { key: 'embarazoTercero', label: 'Embarazada — 3er trimestre', factors: ['Embarazo (3er trimestre)', 'Embarazo (cualquier trimestre) — exposición a CO/gas'] },
];
const FACTORS_WITHOUT_VALUE = new Set(CATALOG.factoresMV.filter((entry) => entry.valor === null).map((entry) => entry.factor));
const CONDICIONES = CONDITION_BINDINGS.map(({ key, label, factors }) => ({
  key,
  label,
  sinValor: factors.every((factorName) => FACTORS_WITHOUT_VALUE.has(factorName)),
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
/** Calcula sin romper la pantalla: si hay datos inválidos devuelve el error para mostrarlo. */
function safeAppInspection(respuestas, ocupantes) {
  const invalid = invalidOccupants(ocupantes);
  if (invalid.length) return { error: `Hay datos inválidos en ${invalid.map((p) => p.nombre || 'una persona sin nombre').join(', ')}. Corregilos en Ocupantes para poder calcular.` };
  try { return { inspection: calculateAppInspection(respuestas, ocupantes) }; }
  catch (error) { return { error: 'No se pudo calcular el índice: ' + error.message }; }
}
/** Mensaje entendible para errores de almacenamiento del navegador. */
function friendlyError(error) {
  const name = error?.name || '';
  if (name === 'QuotaExceededError') return 'No queda espacio en el dispositivo para guardar. Descargá una copia del caso y liberá espacio (por ejemplo, borrando fotos que ya no necesites).';
  if (name === 'InvalidStateError' || name === 'UnknownError' || name === 'SecurityError') return 'El navegador no permitió guardar los datos (puede pasar en modo incógnito). Abrí la app en una ventana normal.';
  return error?.message || String(error);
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

function TopBar({ title, onBack, subtitle, progress }) {
  return (
    <header style={{
      background: NAVY, color: '#fff', padding: '12px 16px', paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))',
      position: 'sticky', top: 0, zIndex: 10,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {onBack && (
          <button onClick={onBack} aria-label="Volver" style={{
            background: 'rgba(255,255,255,0.14)', border: 'none', color: '#fff', flexShrink: 0,
            borderRadius: 12, width: 48, height: 48, fontSize: 26, lineHeight: 1, cursor: 'pointer',
          }}>‹</button>
        )}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 12, letterSpacing: 1.2, color: '#9FB6CC', textTransform: 'uppercase' }}>{subtitle || 'Casa Segura®'}</div>
          <h1 style={{ fontFamily: FONT_DISPLAY, fontSize: 21, fontWeight: 700, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</h1>
        </div>
      </div>
      {progress != null && (
        <div role="progressbar" aria-label="Progreso del ambiente" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} style={{ height: 6, background: 'rgba(255,255,255,0.18)', borderRadius: 999, marginTop: 10, overflow: 'hidden' }}>
          <div style={{ width: `${Math.round(progress * 100)}%`, height: '100%', background: '#7FD19B', transition: 'width .2s' }} />
        </div>
      )}
    </header>
  );
}

/* Íconos propios (SVG): se ven iguales en todos los celulares, a diferencia de los emojis. */
const ICON_PATHS = {
  home: 'M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5.5h4V20',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.4c2.1.8 3.5 2.8 3.5 5.6',
  list: 'M9 4h6v3H9zM7 5.5H5.5V21h13V5.5H17M8.5 11.5l1.5 1.5 3-3M8.5 17l1.5 1.5 3-3M15 12h1.5M15 17.5h1.5',
  chart: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  report: 'M14 3H6.5v18h11V6.5L14 3Zm0 0v3.5h3.5M9 12h6M9 15.5h6M9 8.5h2',
  sun: 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z',
  play: 'M8 5.5v13l10-6.5-10-6.5Z',
  print: 'M7 9V3.5h10V9M7 17.5H4.5V10h15v7.5H17M7 14h10v6.5H7z',
};
function Icon({ name, size = 24, strokeWidth = 1.8 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block', flexShrink: 0 }}>
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

const TABS = [
  { screen: 'home', label: 'Inicio', icon: 'home' },
  { screen: 'ficha', label: 'Ocupantes', icon: 'people' },
  { screen: 'lista', label: 'Ambientes', icon: 'list' },
  { screen: 'resumen', label: 'Resumen', icon: 'chart' },
];
function BottomNav({ current, onSelect }) {
  return (
    <nav className="cs-noprint" aria-label="Secciones" style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 20, maxWidth: 480, margin: '0 auto', background: CARD, borderTop: `1px solid ${LINE}`, paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      <div style={{ display: 'flex', maxWidth: 480, margin: '0 auto' }}>
        {TABS.map((tab) => {
          const active = tab.screen === current;
          return (
            <button key={tab.screen} onClick={() => onSelect(tab.screen)} aria-current={active ? 'page' : undefined} style={{ flex: 1, minHeight: 60, border: 'none', background: 'transparent', color: active ? ACCENT : MUTE, fontFamily: FONT_UI, fontSize: 12, fontWeight: active ? 700 : 500, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, borderTop: active ? `3px solid ${ACCENT}` : '3px solid transparent' }}>
              <Icon name={tab.icon} size={24} strokeWidth={active ? 2.2 : 1.8} />{tab.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/* ---------- Tema: oscuro por defecto; «claro» queda guardado en el dispositivo ---------- */
const THEME_KEY = 'cs-tema';
const MODE_KEY = 'cs-modo';
const GUIDE_KEY = 'cs-guia';
function readTheme() {
  try { return window.localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
}
function applyTheme(theme) {
  if (typeof document === 'undefined') return;
  if (theme === 'light') document.documentElement.setAttribute('data-theme', 'light');
  else document.documentElement.removeAttribute('data-theme');
}
// Se aplica antes de dibujar la primera pantalla, para que no parpadee.
if (typeof window !== 'undefined') applyTheme(readTheme());

/* ---------- PWA: service worker y aviso de versión nueva ---------- */
// __PWA__ lo define el build: true solo en la versión instalable (dist/). En el HTML suelto
// (abierto como archivo) no hay service worker posible, así que no se intenta registrar.
function usePwaUpdate() {
  const [waiting, setWaiting] = useState(null);
  const updateRequested = useRef(false);
  useEffect(() => {
    const enabled = typeof __PWA__ !== 'undefined' && __PWA__;
    if (!enabled || !('serviceWorker' in navigator) || !window.isSecureContext) return undefined;
    // Recargar solo cuando la persona pidió actualizar: en la primera instalación el service worker
    // también toma el control (clients.claim) y no hay que recargar en medio del trabajo.
    let reloading = false;
    const onControllerChange = () => { if (updateRequested.current && !reloading) { reloading = true; window.location.reload(); } };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    navigator.serviceWorker.register('./sw.js').then((registration) => {
      // Solo avisamos si ya había una versión controlando la página (no en la primera instalación).
      const offer = (worker) => { if (worker && navigator.serviceWorker.controller) setWaiting(worker); };
      offer(registration.waiting);
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => { if (worker.state === 'installed') offer(worker); });
      });
    }).catch(() => { /* sin service worker la app sigue funcionando en línea */ });
    return () => navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
  }, []);
  const applyUpdate = () => { updateRequested.current = true; waiting?.postMessage({ type: 'SKIP_WAITING' }); };
  return { updateReady: Boolean(waiting), applyUpdate, dismiss: () => setWaiting(null) };
}

function UpdateBanner({ onUpdate, onDismiss }) {
  return (
    <div className="cs-noprint" role="status" style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(68px + env(safe-area-inset-bottom, 0px))', zIndex: 30, padding: '0 12px', pointerEvents: 'none' }}>
      <div style={{ maxWidth: 456, margin: '0 auto', background: NAVY_DARK, color: '#fff', borderRadius: 14, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10, boxShadow: '0 6px 20px rgba(0,0,0,0.25)', pointerEvents: 'auto', fontFamily: FONT_UI }}>
        <div style={{ flex: 1, fontSize: 14, lineHeight: 1.4 }}>Hay una versión nueva de la app. Tus datos quedan guardados.</div>
        <button onClick={onDismiss} style={{ background: 'transparent', color: '#fff', border: '1px solid rgba(255,255,255,0.4)', borderRadius: 10, minHeight: 44, padding: '0 12px', cursor: 'pointer' }}>Después</button>
        <button onClick={onUpdate} style={{ background: '#fff', color: NAVY_DARK, border: 'none', borderRadius: 10, minHeight: 44, padding: '0 14px', fontWeight: 700, cursor: 'pointer' }}>Actualizar</button>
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
        alignItems: 'center', justifyContent: 'center', fontSize: 20, flexShrink: 0, color: ACCENT,
      }}>{ICON_PATHS[icon] ? <Icon name={icon} /> : icon}</div>
      <div style={{ flex: 1 }}>
        <div style={{ fontFamily: FONT_UI, fontWeight: 700, fontSize: 16, color: INK }}>{children}</div>
        {sub && <div style={{ fontFamily: FONT_UI, fontSize: 13, color: MUTE, marginTop: 2 }}>{sub}</div>}
      </div>
      <div style={{ color: MUTE, fontSize: 18 }}>›</div>
    </button>
  );
}

function CalcError({ message, onFix }) {
  return (
    <div role="alert" style={{ padding: 14, background: RED_BG, color: RED_DARK, borderRadius: 12, fontFamily: FONT_UI, fontSize: 14, lineHeight: 1.45, marginBottom: 12 }}>
      {message}
      {onFix && <button onClick={onFix} style={{ ...btnPrimary, display: 'block', width: '100%', marginTop: 10 }}>Ir a Ocupantes</button>}
    </div>
  );
}

/* ================= Home ================= */
const CODES_BY_AMBIENTE = new Map(AMBIENTES.map((a) => [a, DATA.filter((d) => d.a === a).map((d) => d.c)]));
/** Avance de cada ambiente sin pasar por el motor (solo cuenta respuestas). */
function environmentProgress(respuestas, ambiente) {
  const codes = CODES_BY_AMBIENTE.get(ambiente) || [];
  const values = respuestas[ambiente] || {};
  const answered = codes.filter((code) => values[code] !== undefined).length;
  return { total: codes.length, answered, missing: allNotApplicable(values, codes) };
}
function ThemeToggle({ theme, onToggle, style }) {
  const dark = theme === 'dark';
  return (
    <button onClick={onToggle} aria-label={dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'} title={dark ? 'Modo claro' : 'Modo oscuro'} style={{
      width: 44, height: 44, borderRadius: 12, border: '1px solid rgba(255,255,255,0.25)', background: 'rgba(255,255,255,0.08)',
      color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', ...style,
    }}><Icon name={dark ? 'sun' : 'moon'} size={20} /></button>
  );
}
const heroLink = { display: 'block', margin: '10px auto 0', background: 'transparent', border: 'none', color: '#C9D8E6', fontFamily: FONT_UI, fontSize: 13.5, textDecoration: 'underline', textUnderlineOffset: 3, cursor: 'pointer', minHeight: 36, padding: '4px 8px' };
function HeroButton({ icon, title, sub, onClick, ghost }) {
  return (
    <button onClick={onClick} style={{ width: '100%', marginTop: 10, minHeight: 60, borderRadius: 12, border: ghost ? '1px solid rgba(255,255,255,0.45)' : 'none', background: ghost ? 'transparent' : '#fff', color: ghost ? '#fff' : '#0E2238', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', textAlign: 'left' }}>
      <Icon name={icon} size={22} />
      <span style={{ flex: 1 }}>
        <span style={{ display: 'block', fontFamily: FONT_UI, fontWeight: 700, fontSize: 16 }}>{title}</span>
        <span style={{ display: 'block', fontFamily: FONT_UI, fontSize: 13, color: ghost ? '#C9D8E6' : '#3C4B58', marginTop: 2, lineHeight: 1.35 }}>{sub}</span>
      </span>
    </button>
  );
}

/* Barra de la inspección asistida: dice en qué paso está la persona y ofrece el siguiente.
   Al completar un ambiente pregunta si sigue con otro o termina: no hace falta recorrer toda la casa. */
function GuidedBar({ guided, screen, ambienteActivo, activeProgress, onAction, onExit }) {
  const step = guided.current;
  let text; let actions = [];
  if (!step) { text = 'Inspección asistida completa ✓'; actions = [{ label: 'Ir al inicio', key: 'home' }]; }
  else if (step.key === 'ocupantes') {
    text = 'Cargá al menos una persona (con edad válida).';
    if (screen !== 'ficha') actions = [{ label: 'Ir a Ocupantes', key: 'go' }];
  } else if (step.key === 'recorrido') {
    if (screen === 'checklist' && activeProgress) {
      const left = activeProgress.total - activeProgress.answered;
      if (left > 0) text = `${ambienteActivo}: faltan ${left} ítem${left === 1 ? '' : 's'}.`;
      else {
        text = `✓ ${ambienteActivo} completo. ¿Seguís con otro ambiente o terminás?`;
        actions = [...(guided.availableEnvironments.length ? [{ label: 'Otro ambiente', key: 'pick', ghost: true }] : []), { label: 'Terminar → informe', key: 'finish' }];
      }
    } else if (screen === 'lista') {
      text = guided.canFinish ? 'Elegí otro ambiente o terminá acá.' : 'Tocá el ambiente que vas a inspeccionar.';
      if (guided.canFinish) actions = [{ label: 'Terminar → informe', key: 'finish' }];
    } else if (screen === 'ficha') {
      text = 'Ocupantes listos. Ahora elegí un ambiente.';
      actions = [{ label: 'Elegir ambiente ›', key: 'go' }];
    } else {
      text = guided.resumeEnvironment ? `Quedó a medias: ${guided.resumeEnvironment}.` : 'Elegí un ambiente para inspeccionar.';
      actions = [{ label: guided.resumeEnvironment ? `Seguir con ${guided.resumeEnvironment} ›` : 'Elegir ambiente ›', key: 'go' }];
    }
  } else if (screen === 'informe') {
    text = 'Guardá el PDF con el botón de arriba.';
    actions = [{ label: 'Sumar un ambiente', key: 'reopen', ghost: true }, { label: 'Terminar ✓', key: 'informeListo' }];
  } else {
    text = 'Último paso: el informe.';
    actions = [{ label: 'Ver informe ›', key: 'go' }];
  }
  return (
    <div className="cs-noprint" role="region" aria-label="Inspección asistida" style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(61px + env(safe-area-inset-bottom, 0px))', zIndex: 19, maxWidth: 480, margin: '0 auto', background: NAVY_DARK, color: '#fff', padding: '12px 12px 10px', boxShadow: '0 -4px 14px rgba(0,0,0,0.18)', fontFamily: FONT_UI }}>
      <div role="progressbar" aria-label="Avance de la inspección" aria-valuemin={0} aria-valuemax={100} aria-valuenow={guided.percent} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 5, background: 'rgba(255,255,255,0.15)' }}>
        <div style={{ width: `${guided.percent}%`, height: '100%', background: '#7FD19B', transition: 'width .3s' }} />
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12, color: '#B9CBDC', letterSpacing: 0.3 }}>{step ? `Paso ${step.number} de ${GUIDED_STEPS.length} · ${step.title} · ` : ''}<strong style={{ color: '#fff' }}>{guided.percent} %</strong>{guided.percent < 100 ? ` · falta ${100 - guided.percent} %` : ''}</div>
          <div style={{ fontSize: 14, lineHeight: 1.35, marginTop: 2 }}>{text}</div>
        </div>
        <button onClick={onExit} aria-label="Salir de la inspección asistida" title="Pasar a modo manual" style={{ flexShrink: 0, width: 36, height: 36, marginTop: -4, border: 'none', background: 'transparent', color: '#B9CBDC', fontSize: 20, cursor: 'pointer' }}>×</button>
      </div>
      {actions.length > 0 && (
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          {actions.map((action) => (
            <button key={action.key} onClick={() => onAction(action.key)} style={{ flex: 1, minHeight: 44, borderRadius: 10, border: action.ghost ? '1px solid rgba(255,255,255,0.5)' : 'none', background: action.ghost ? 'transparent' : '#fff', color: action.ghost ? '#fff' : '#0E2238', fontFamily: FONT_UI, fontWeight: 700, fontSize: 14, padding: '0 10px', cursor: 'pointer' }}>{action.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function Home({ ocupantes, respuestas, onGo, onContinue, visita, onVisitChange, errorDatos, onExport, storagePersisted, theme, onToggleTheme, modo, onChooseMode, guided, onGuidedContinue }) {
  const progress = AMBIENTES.map((a) => ({ a, ...environmentProgress(respuestas, a) }));
  const enVivienda = progress.filter((p) => !p.missing);
  const completos = enVivienda.filter((p) => p.answered === p.total).length;
  const siguiente = enVivienda.find((p) => p.answered > 0 && p.answered < p.total) || enVivienda.find((p) => p.answered < p.total);
  const visitaResumen = [visita?.referencia, visita?.clima && `Clima: ${visita.clima}`, visita?.luz && `Luz: ${visita.luz}`, visita?.nota && 'con nota'].filter(Boolean).join(' · ');
  let primary;
  if (!ocupantes.length) primary = { label: 'Empezar: cargar ocupantes', sub: 'El índice depende de quién vive en la casa', go: () => onGo('ficha') };
  else if (siguiente) primary = { label: `${siguiente.answered ? 'Continuar' : 'Inspeccionar'}: ${siguiente.a}`, sub: siguiente.answered ? `${siguiente.answered} de ${siguiente.total} ítems respondidos` : 'Siguiente ambiente sin empezar', go: () => onContinue(siguiente.a) };
  else primary = { label: 'Ver el informe final', sub: 'Todos los ambientes están respondidos', go: () => onGo('informe') };
  return (
    <div style={{ padding: 16, paddingTop: 'calc(16px + env(safe-area-inset-top, 0px))' }}>
      <div style={{ background: `linear-gradient(135deg, ${NAVY} 0%, ${NAVY_DARK} 100%)`, borderRadius: 16, padding: 20, color: '#fff', marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 12, letterSpacing: 1.5, color: '#B9CBDC', textTransform: 'uppercase' }}>Casa Segura®</div>
            <h1 style={{ fontFamily: FONT_DISPLAY, fontSize: 26, fontWeight: 700, margin: '4px 0 0' }}>Inspección en curso</h1>
          </div>
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </div>
        <div style={{ display: 'flex', gap: 22, marginTop: 14 }}>
          <div><div style={{ fontFamily: FONT_MONO, fontSize: 26, fontWeight: 700 }}>{ocupantes.length}</div><div style={{ fontFamily: FONT_UI, fontSize: 12, color: '#B9CBDC' }}>ocupantes</div></div>
          <div><div style={{ fontFamily: FONT_MONO, fontSize: 26, fontWeight: 700 }}>{completos}/{enVivienda.length}</div><div style={{ fontFamily: FONT_UI, fontSize: 12, color: '#B9CBDC' }}>ambientes completos</div></div>
        </div>
        {modo === null && (
          <div style={{ marginTop: 16 }}>
            <div style={{ fontFamily: FONT_UI, fontSize: 15, fontWeight: 700, marginBottom: 10 }}>¿Cómo querés hacer la inspección?</div>
            <HeroButton icon="play" title="Inspección asistida" sub="Te guío paso a paso: ocupantes, ambientes, recorrido e informe" onClick={() => onChooseMode('asistida')} />
            <HeroButton ghost icon="list" title="Elegir manualmente" sub="Vas a cada sección cuando quieras" onClick={() => onChooseMode('manual')} />
          </div>
        )}
        {modo === 'asistida' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 16, fontFamily: FONT_UI }}>
              <span style={{ fontSize: 13, color: '#C9D8E6' }}>Avance de la inspección</span>
              <span style={{ fontSize: 13 }}><strong style={{ fontSize: 18 }}>{guided.percent} %</strong>{guided.percent < 100 ? <span style={{ color: '#C9D8E6' }}> · falta {100 - guided.percent} %</span> : null}</span>
            </div>
            <div role="progressbar" aria-label="Avance de la inspección" aria-valuemin={0} aria-valuemax={100} aria-valuenow={guided.percent} style={{ height: 8, background: 'rgba(255,255,255,0.18)', borderRadius: 999, marginTop: 6, overflow: 'hidden' }}>
              <div style={{ width: `${guided.percent}%`, height: '100%', background: '#7FD19B', borderRadius: 999, transition: 'width .3s' }} />
            </div>
            <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
              {guided.steps.map((step) => <div key={step.key} title={step.title} style={{ flex: 1, textAlign: 'center', fontFamily: FONT_UI, fontSize: 11, color: step.done ? '#7FD19B' : step === guided.current ? '#fff' : '#9FB6CC', fontWeight: step === guided.current ? 700 : 400, lineHeight: 1.3 }}><div aria-hidden="true">{step.done ? '✓' : step === guided.current ? '●' : '○'}</div>{step.title.split(' ')[0]}</div>)}
            </div>
            <HeroButton icon="play"
              title={guided.finished ? 'Inspección terminada ✓' : `Paso ${guided.current.number} de ${GUIDED_STEPS.length}: ${guided.current.title}`}
              sub={guided.finished ? 'Podés volver a abrir el informe cuando quieras' : guided.current.key === 'recorrido' && guided.resumeEnvironment ? `Seguir con: ${guided.resumeEnvironment}` : guided.current.key === 'recorrido' && guided.completedEnvironments.length ? `${guided.completedEnvironments.length} ambiente(s) listo(s): elegí otro o terminá` : guided.current.hint}
              onClick={onGuidedContinue} />
            <button onClick={() => onChooseMode('manual')} style={heroLink}>Cambiar a modo manual</button>
          </>
        )}
        {modo === 'manual' && (
          <>
            <HeroButton icon="play" title={primary.label} sub={primary.sub} onClick={primary.go} />
            <button onClick={() => onChooseMode('asistida')} style={heroLink}>Usar la inspección asistida</button>
          </>
        )}
      </div>
      {errorDatos && <div role="alert" style={{ padding: 12, background: RED_BG, color: RED_DARK, borderRadius: 10, fontFamily: FONT_UI, fontSize: 13, marginBottom: 12 }}>{errorDatos}</div>}
      <BigButton icon="people" sub={ocupantes.length ? `${ocupantes.length} persona(s) cargada(s)` : 'Empezá por acá'} onClick={() => onGo('ficha')}>Ocupantes de la vivienda</BigButton>
      <BigButton icon="list" sub="Elegí los ambientes y respondé el checklist" onClick={() => onGo('lista')}>Ambientes</BigButton>
      <BigButton icon="chart" sub="ICS por ambiente, calculado al instante" onClick={() => onGo('resumen')}>Resumen de la vivienda</BigButton>
      <BigButton icon="report" sub="Para entregar: guardalo como PDF o imprimilo" onClick={() => onGo('informe')}>Informe en PDF</BigButton>
      <details style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: '4px 14px', marginBottom: 12 }}>
        <summary style={{ fontFamily: FONT_UI, fontWeight: 700, color: INK, padding: '12px 0', cursor: 'pointer' }}>Datos de la visita <span style={{ fontWeight: 400, color: MUTE, fontSize: 13 }}>· {visitaResumen || 'opcionales'}</span></summary>
        <div style={{ fontFamily: FONT_UI, fontSize: 12, color: MUTE, marginBottom: 10 }}>Inicio automático: {visita?.startedAt ? new Date(visita.startedAt).toLocaleString('es-AR') : 'pendiente'}</div>
        <label style={lbl}>Referencia del caso (sin datos personales)</label><input value={visita?.referencia || ''} onChange={(event) => onVisitChange({ ...visita, referencia: event.target.value })} placeholder="Ej.: Caso 012 — Barrio Norte" style={inp} />
        <label style={lbl}>Clima</label><select value={visita?.clima || ''} onChange={(event) => onVisitChange({ ...visita, clima: event.target.value })} style={inp}><option value="">Sin especificar</option><option value="seco">Seco</option><option value="lluvia">Lluvia</option></select>
        <label style={lbl}>Luz observada</label><select value={visita?.luz || ''} onChange={(event) => onVisitChange({ ...visita, luz: event.target.value })} style={inp}><option value="">Sin especificar</option><option value="día">Día</option><option value="noche">Noche</option><option value="ambas">Ambas (día y noche)</option></select>
        <label style={lbl}>Nota libre</label><textarea value={visita?.nota || ''} onChange={(event) => onVisitChange({ ...visita, nota: event.target.value })} rows={2} placeholder="Observaciones de la visita" style={{ ...inp, resize: 'vertical' }} />
        <div style={{ fontFamily: FONT_UI, fontSize: 12, color: MUTE, margin: '9px 0 12px' }}>Se guarda con la inspección como dato contextual; no modifica el cálculo del ICS.</div>
      </details>
      <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, marginBottom: 12 }}>
        <div style={{ fontFamily: FONT_UI, fontWeight: 700, color: INK }}>Copia de seguridad</div>
        <div style={{ fontFamily: FONT_UI, fontSize: 13, color: MUTE, marginTop: 4, lineHeight: 1.45 }}>Los datos se guardan solo en este dispositivo{storagePersisted === false ? ' y el navegador podría borrarlos si falta espacio' : ''}. Descargá una copia al terminar cada visita. El archivo incluye datos de salud y fotos: guardalo en un lugar protegido.</div>
        <button onClick={onExport} style={{ ...btnGhost, width: '100%', marginTop: 10 }}>Descargar copia del caso</button>
      </div>
      <div style={{ marginTop: 8, padding: 14, background: '#EFEAE0', borderRadius: 12, fontFamily: FONT_UI, fontSize: 12.5, color: MUTE, lineHeight: 1.5 }}>Prototipo de campo — simplificación deliberada: asume que todos los ocupantes cargados transitan todos los ambientes. No reemplaza la base de trabajo en Excel (BC-ICS / MV congeladas); es un banco de pruebas rápido para validar la lógica en campo.</div>
    </div>
  );
}
/* ================= Ficha de ocupantes ================= */
function FormPersona({ persona, onSave, onCancel, onDelete }) {
  const [p, setP] = useState(persona || { id: uid(), nombre: '', edad: '', cond: {} });
  const [issues, setIssues] = useState([]);
  const [deleteArmed, setDeleteArmed] = useState(false);
  const toggle = (k) => setP((s) => ({ ...s, cond: { ...s.cond, [k]: !s.cond[k] } }));
  const trySave = () => {
    const found = occupantIssues(p);
    setIssues(found);
    if (!found.length) onSave({ ...p, nombre: p.nombre.trim(), edad: hasAge(p.edad) ? Number(p.edad) : '' });
  };
  return (
    <div style={{ padding: 16 }}>
      <label style={lbl} htmlFor="persona-nombre">Nombre o alias</label>
      <input id="persona-nombre" value={p.nombre} onChange={(e) => setP({ ...p, nombre: e.target.value })}
        placeholder="Ej: Abuela, Persona 1" autoComplete="off" style={inp} />
      <div style={{ fontFamily: FONT_UI, fontSize: 12, color: MUTE, marginTop: 4 }}>Preferí un alias: el nombre real no hace falta para el cálculo.</div>
      <label style={lbl} htmlFor="persona-edad">Edad</label>
      <input id="persona-edad" type="number" inputMode="numeric" min={0} max={MAX_AGE} step={1} value={p.edad} onChange={(e) => setP({ ...p, edad: e.target.value === '' ? '' : Number(e.target.value) })}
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
            <span>{c.label}{c.sinValor && <span style={{ display: 'block', fontSize: 12, color: MUTE, marginTop: 2 }}>Sin multiplicador (evidencia insuficiente): se registra y se avisa en el resumen.</span>}</span>
          </label>
        ))}
      </div>
      {issues.length > 0 && <div role="alert" style={{ marginTop: 16, padding: 12, background: RED_BG, color: RED_DARK, borderRadius: 10, fontFamily: FONT_UI, fontSize: 14 }}>{issues.map((issue) => <div key={issue}>{issue}</div>)}</div>}
      <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
        <button onClick={onCancel} style={btnGhost}>Cancelar</button>
        <button onClick={trySave} style={btnPrimary}>Guardar</button>
      </div>
      {onDelete && <button onClick={() => { if (deleteArmed) onDelete(p.id); else { setDeleteArmed(true); setTimeout(() => setDeleteArmed(false), 4500); } }} style={{ ...btnGhost, width: '100%', marginTop: 12, color: RED_DARK, borderColor: RED }}>{deleteArmed ? 'Tocá de nuevo para eliminar a esta persona' : 'Eliminar persona'}</button>}
    </div>
  );
}
const lbl = { display: 'block', fontFamily: FONT_UI, fontSize: 12.5, fontWeight: 700, color: MUTE, marginTop: 10, marginBottom: 4, textTransform: 'uppercase', letterSpacing: 0.4 };
const inp = { width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: 10, border: `1px solid ${LINE}`, fontFamily: FONT_UI, fontSize: 15, color: INK, background: CARD };
const btnPrimary = { flex: 1, minHeight: 48, padding: '12px 16px', borderRadius: 10, border: 'none', background: NAVY, color: '#fff', fontFamily: FONT_UI, fontWeight: 700, fontSize: 15, cursor: 'pointer' };
const btnGhost = { flex: 1, minHeight: 48, padding: '12px 16px', borderRadius: 10, border: `1px solid ${LINE}`, background: CARD, color: INK, fontFamily: FONT_UI, fontWeight: 700, fontSize: 15, cursor: 'pointer' };

function Ficha({ ocupantes, setOcupantes, onBack, onOpenAccessibility, onDeletionStart, onOccupantsDeleted }) {
  const [editing, setEditing] = useState(null); // null | 'new' | persona
  const [accessibilityAssessments, setAccessibilityAssessments] = useState([]);
  const [accessibilityError, setAccessibilityError] = useState('');
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    let active = true;
    getAccessibilityStore().listAssessments(DEFAULT_INSTANCE_ID).then((items) => {
      if (active) setAccessibilityAssessments(items);
    }).catch((error) => { if (active) setAccessibilityError(error.message || 'No se pudieron leer las evaluaciones de accesibilidad.'); });
    return () => { active = false; };
  }, []);
  const deletePerson = async (id) => {
    if (deleting) return;
    setDeleting(true);
    onDeletionStart();
    try {
    const evaluation = await getAccessibilityStore().getAssessment(DEFAULT_INSTANCE_ID, id).catch((error) => {
      setAccessibilityError(error.message || 'No se pudo verificar la evaluación asociada.');
      return undefined;
    });
    if (evaluation === undefined) return;
    let photos = [];
    if (evaluation) {
      try { photos = await getAccessibilityStore().listPhotos(evaluation.id); }
      catch (error) { setAccessibilityError(error.message || 'No se pudo verificar cuántas fotografías se borrarían. La persona se conservó.'); return; }
    }
    if (evaluation && !window.confirm(`Esta persona tiene una evaluación de accesibilidad asociada y ${photos.length} fotografía(s). Se eliminarán la evaluación y esas fotos junto con la persona. ¿Confirmás el borrado?`)) return;
      const nextOccupants = await deleteOccupantAndAccessibility({ personId: id, occupants, storage: window.localStorage, store: getAccessibilityStore() });
      onOccupantsDeleted(nextOccupants);
      setAccessibilityAssessments((previous) => previous.filter((entry) => entry.personId !== id));
      setAccessibilityError('');
      setEditing(null);
    } catch (error) { setAccessibilityError(error.message || 'La eliminación no se completó. Se conserva un registro para intentar recuperarla.'); }
    finally { setDeleting(false); }
  };
  if (editing) {
    return (
      <div>
        <TopBar title={editing === 'new' ? 'Nueva persona' : 'Editar persona'} onBack={() => setEditing(null)} />
        {accessibilityError && <div role="alert" style={{ padding: 10, margin: '10px 16px 0', color: RED_DARK, background: RED_BG, borderRadius: 8, fontFamily: FONT_UI, fontSize: 13 }}>{accessibilityError}</div>}
        <FormPersona
          persona={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onDelete={editing === 'new' ? null : deletePerson}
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
        {accessibilityError && <div role="alert" style={{ padding: 10, marginBottom: 10, color: RED_DARK, background: RED_BG, borderRadius: 8 }}>{accessibilityError}</div>}
        {ocupantes.length === 0 && (
          <div style={{ fontFamily: FONT_UI, color: MUTE, fontSize: 14, marginBottom: 14 }}>
            Todavía no cargaste a nadie. Agregá al menos una persona para poder calcular el MV.
          </div>
        )}
        {ocupantes.map((p) => {
          const activas = CONDICIONES.filter((c) => p.cond && p.cond[c.key]);
          const accessibility = accessibilityAssessments.find((entry) => entry.personId === p.id);
          return (
            <div key={p.id} style={{ display: 'block', width: '100%', textAlign: 'left', background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, marginBottom: 10 }}>
              <button onClick={() => setEditing(p)} style={{ display: 'block', width: '100%', border: 0, padding: 0, textAlign: 'left', background: 'transparent', color: INK, cursor: 'pointer' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <div style={{ fontFamily: FONT_UI, fontWeight: 700, fontSize: 15.5, color: INK }}>{p.nombre}</div>
                <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: MUTE }}>{hasAge(p.edad) ? `${p.edad} años` : 'edad sin cargar'}</div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {occupantIssues(p).length > 0 && <Chip tone="red">datos a corregir</Chip>}
                {ageGroupLabel(p.edad) && <Chip tone="amber">{ageGroupLabel(p.edad)}</Chip>}
                {activas.map((c) => <Chip key={c.key} tone="red">{c.label}</Chip>)}
                {activas.length === 0 && !ageGroupLabel(p.edad) && <Chip>sin condiciones</Chip>}
              </div>
              </button>
              {(p.cond?.sillaRuedas || accessibility) && <div style={{ marginTop: 10 }}>
                {!p.cond?.sillaRuedas && accessibility && <div style={{ color: AMBER, fontFamily: FONT_UI, fontSize: 12, marginBottom: 6 }}>La silla de ruedas ya no está marcada en la ficha. La evaluación y sus fotografías se conservaron.</div>}
                {accessibility && <div style={{ color: MUTE, fontFamily: FONT_UI, fontSize: 11, marginBottom: 6 }}>{accessibilityCompletion(accessibility).label}</div>}
                <button onClick={() => onOpenAccessibility(p.id)} style={{ ...btnGhost, width: '100%', minHeight: 42 }}>{accessibility ? 'Abrir evaluación de accesibilidad' : 'Iniciar evaluación de accesibilidad'}</button>
              </div>}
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
  return {
    ...metrics,
    noCount: result.no,
    ics: result.ics,
    anyCCI: result.cciVeto,
    tone: STATUS_TONES[metrics.riskStatus] || 'mute',
    label: result.cciVeto ? 'CRÍTICO (CCI)' : STATUS_LABELS[metrics.riskStatus],
    completionTone: COMPLETION_TONES[metrics.completionStatus],
  };
}
/** Guarda en el dispositivo un cambio masivo de respuestas sin pisar notas ni detalles. */
async function saveBulkAnswers(ambiente, codes, respuesta, catalogVersion) {
  const store = getInspectionStore();
  const registradaEn = respuesta ? new Date().toISOString() : null;
  for (const codigo of codes) {
    const idItem = RESPONSE_IDS.get(ambiente + '::' + codigo);
    const record = await store.getItemRecord(DEFAULT_INSTANCE_ID, idItem);
    await store.saveItemRecord({ idAmbienteInstancia: DEFAULT_INSTANCE_ID, idItem, respuesta, respuestaRegistradaEn: registradaEn, nota: record?.nota || '', detalles: record?.detalles || {}, catalogVersion: record?.catalogVersion || catalogVersion });
  }
}
function EnvironmentRow({ a, s, onOpen }) {
  const barColor = { mute: '#D8D5C9', green: GREEN, amber: AMBER, red: RED }[s.tone];
  return (
    <button onClick={() => onOpen(a)} style={{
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
        {s.completionStatus === 'SIN_EMPEZAR' ? (
          <div style={{ marginTop: 6, fontFamily: FONT_UI, fontSize: 13, color: MUTE }}>{s.pendientes} ítems por revisar</div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: 10, rowGap: 3, marginTop: 7, fontFamily: FONT_MONO, fontSize: 12, color: MUTE }}>
            <span>Evaluadas {s.evaluadas}/{s.aplicables}</span>
            <span>No aplica {s.noAplicables}</span>
            <span>No vistos {s.noObservadas}</span>
            <span>Pendientes {s.pendientes}</span>
          </div>
        )}
      </div>
    </button>
  );
}
function ListaAmbientes({ respuestas, setRespuestas, ocupantes, onOpen, onBack, onFixOccupants, catalogVersion, guidedHint = null }) {
  const { inspection, error } = useMemo(() => safeAppInspection(respuestas, ocupantes), [respuestas, ocupantes]);
  const [choosing, setChoosing] = useState(false);
  const [saveError, setSaveError] = useState('');
  const missing = new Set(AMBIENTES.filter((a) => environmentProgress(respuestas, a).missing));
  const present = AMBIENTES.filter((a) => !missing.has(a));
  const toggleEnvironment = (a) => {
    const codes = CODES_BY_AMBIENTE.get(a);
    const values = respuestas[a] || {};
    const result = missing.has(a) ? clearNotApplicable(values) : markMissingEnvironment(values, codes);
    if (!result.changed.length) return;
    setRespuestas((prev) => {
      const next = { ...prev };
      if (Object.keys(result.values).length) next[a] = result.values; else delete next[a];
      return next;
    });
    saveBulkAnswers(a, result.changed, missing.has(a) ? null : 'N/C', catalogVersion)
      .then(() => setSaveError(''))
      .catch((err) => setSaveError(friendlyError(err)));
  };
  return (
    <div>
      <TopBar title="Ambientes" subtitle={`${present.length} de ${AMBIENTES.length} en esta vivienda`} onBack={onBack} />
      <div style={{ padding: 16 }}>
        {error && <CalcError message={error} onFix={onFixOccupants} />}
        {saveError && <div role="alert" style={{ padding: 12, background: RED_BG, color: RED_DARK, borderRadius: 10, fontFamily: FONT_UI, fontSize: 13, marginBottom: 12 }}>{saveError}</div>}
        {guidedHint && <div role="note" style={{ background: NAVY, color: '#fff', borderRadius: 12, padding: '12px 14px', marginBottom: 14, fontFamily: FONT_UI, fontSize: 14.5, lineHeight: 1.45 }}><strong>¿Qué ambiente inspeccionás?</strong><div style={{ color: '#C9D8E6', fontSize: 13.5 }}>{guidedHint}</div></div>}
        <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ flex: 1, fontFamily: FONT_UI, fontSize: 14, color: INK, lineHeight: 1.4 }}>
              <strong>¿Qué ambientes tiene esta vivienda?</strong>
              <div style={{ color: MUTE, fontSize: 13 }}>Destildá los que no existen y la lista se acorta.</div>
            </div>
            <button onClick={() => setChoosing((v) => !v)} aria-expanded={choosing} style={{ ...btnGhost, flex: 'none', padding: '10px 14px' }}>{choosing ? 'Listo' : 'Elegir'}</button>
          </div>
          {choosing && (
            <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 6 }}>
              {AMBIENTES.map((a) => {
                const on = !missing.has(a);
                return (
                  <label key={a} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '6px 10px', borderRadius: 10, border: `1px solid ${on ? NAVY : LINE}`, background: on ? PAPER : 'transparent', fontFamily: FONT_UI, fontSize: 14, color: on ? INK : MUTE, cursor: 'pointer' }}>
                    <input type="checkbox" checked={on} onChange={() => toggleEnvironment(a)} style={{ width: 20, height: 20, accentColor: '#16324F' }} />{a}
                  </label>
                );
              })}
              <div style={{ gridColumn: '1 / -1', fontFamily: FONT_UI, fontSize: 12.5, color: MUTE, lineHeight: 1.45, marginTop: 4 }}>Destildar marca «No aplica» solo en los ítems sin responder: nunca borra un «Hay peligro» ya cargado. Volver a tildar lo deshace.</div>
            </div>
          )}
        </div>
        {!error && present.map((a) => <EnvironmentRow key={a} a={a} s={statusFor(a, inspection)} onOpen={onOpen} />)}
        {!error && missing.size > 0 && (
          <details style={{ marginTop: 6 }}>
            <summary style={{ fontFamily: FONT_UI, fontSize: 14, fontWeight: 700, color: MUTE, padding: '10px 0', cursor: 'pointer' }}>No existen en esta vivienda ({missing.size})</summary>
            {[...missing].map((a) => <EnvironmentRow key={a} a={a} s={statusFor(a, inspection)} onOpen={onOpen} />)}
          </details>
        )}
      </div>
    </div>
  );
}
/* ================= Checklist de un ambiente ================= */
const OPCIONES = [
  { value: 'Sí', label: 'Sin peligro' },
  { value: 'No', label: 'Hay peligro' },
  { value: 'N/C', label: 'No aplica' },
  { value: 'N/O', label: 'No se pudo ver' },
];

function ChecklistAmbiente({ ambiente, respuestas, setRespuestas, onBack, onNext, catalogVersion, visita }) {
  const items = useMemo(() => DATA.filter((d) => d.a === ambiente), [ambiente]);
  const r = respuestas[ambiente] || {};
  const [notas, setNotas] = useState({});
  const [detalles, setDetalles] = useState({});
  const [accionesCorrectivas, setAccionesCorrectivas] = useState({});
  const [borradoresAcciones, setBorradoresAcciones] = useState({});
  const [fotos, setFotos] = useState({});
  const [errorDatos, setErrorDatos] = useState('');
  const [recoveryBlocked, setRecoveryBlocked] = useState(false);
  const [cciAlert, setCciAlert] = useState(null);
  const [bulkArmed, setBulkArmed] = useState(false);
  const [abiertos, setAbiertos] = useState({});
  const previewUrls = useRef([]);
  const noteTimers = useRef({});
  const pendingNotes = useRef({});
  const noteContext = useRef({ ambiente, catalogVersion });
  noteContext.current = { ambiente, catalogVersion };
  const codes = items.map((item) => item.c);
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
      } catch (error) { if (active) setErrorDatos(friendlyError(error)); }
    })();
    return () => { active = false; };
  }, [items]);
  // Las notas se guardan 500 ms después de la última tecla (y al salir de la pantalla), no en cada tecla.
  // No se envía la respuesta: el registro conserva la que ya tenía.
  const flushNote = (codigo) => {
    if (!Object.hasOwn(pendingNotes.current, codigo)) return;
    const nota = pendingNotes.current[codigo];
    delete pendingNotes.current[codigo];
    const { ambiente: amb, catalogVersion: version } = noteContext.current;
    const idItem = RESPONSE_IDS.get(amb + '::' + codigo);
    getInspectionStore().saveItemRecord({ idAmbienteInstancia: DEFAULT_INSTANCE_ID, idItem, nota, catalogVersion: version })
      .then(() => setErrorDatos(''))
      .catch((error) => setErrorDatos(friendlyError(error)));
  };
  const saveNote = (codigo, nota) => {
    setNotas((previous) => ({ ...previous, [codigo]: nota }));
    pendingNotes.current[codigo] = nota;
    clearTimeout(noteTimers.current[codigo]);
    noteTimers.current[codigo] = setTimeout(() => flushNote(codigo), 500);
  };
  useEffect(() => () => {
    Object.values(noteTimers.current).forEach(clearTimeout);
    Object.keys(pendingNotes.current).forEach(flushNote);
  }, []);
  const saveDetail = async (codigo, field, value) => {
    const nextDetails = { ...(detalles[codigo] || {}), [field]: value };
    setDetalles((previous) => ({ ...previous, [codigo]: nextDetails }));
    const idItem = RESPONSE_IDS.get(ambiente + '::' + codigo);
    try {
      await (await getInspectionStore()).saveItemRecord({ idAmbienteInstancia: DEFAULT_INSTANCE_ID, idItem, respuesta: r[codigo] || null, nota: notas[codigo] || '', detalles: nextDetails, catalogVersion });
      setErrorDatos('');
    } catch (error) { setErrorDatos(friendlyError(error)); }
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
    } catch (error) { setErrorDatos(friendlyError(error)); }
  };
  const setResp = (codigo, val) => {
    if ((accionesCorrectivas[codigo] || []).length) { setErrorDatos('La respuesta original está protegida porque ya tiene una acción correctiva registrada.'); return; }
    const item = items.find((entry) => entry.c === codigo);
    try { navigator.vibrate?.(12); } catch { /* sin vibración */ }
    if (val === 'No' && r[codigo] !== 'No' && item?.cci) setCciAlert(item);
    setRespuestas((prev) => {
      const values = { ...(prev[ambiente] || {}) };
      if (values[codigo] === val) delete values[codigo]; else values[codigo] = val;
      const next = { ...prev };
      if (Object.keys(values).length) next[ambiente] = values; else delete next[ambiente];
      return next;
    });
    const answer = r[codigo] === val ? null : val;
    const idItem = RESPONSE_IDS.get(ambiente + '::' + codigo);
    getInspectionStore().saveItemRecord({ idAmbienteInstancia: DEFAULT_INSTANCE_ID, idItem, respuesta: answer, respuestaRegistradaEn: answer ? new Date().toISOString() : null, nota: notas[codigo] || '', detalles: detalles[codigo] || {}, catalogVersion }).catch((error) => setErrorDatos(friendlyError(error)));
  };
  const saveBulk = (changed, respuesta) => {
    const registradaEn = respuesta ? new Date().toISOString() : null;
    const store = getInspectionStore();
    Promise.all(changed.map((codigo) => store.saveItemRecord({ idAmbienteInstancia: DEFAULT_INSTANCE_ID, idItem: RESPONSE_IDS.get(ambiente + '::' + codigo), respuesta, respuestaRegistradaEn: registradaEn, nota: notas[codigo] || '', detalles: detalles[codigo] || {}, catalogVersion })))
      .then(() => setErrorDatos(''))
      .catch((error) => setErrorDatos(friendlyError(error)));
  };
  const markEnvironmentMissing = () => {
    if (!bulkArmed) { setBulkArmed(true); setTimeout(() => setBulkArmed(false), 4500); return; }
    setBulkArmed(false);
    const { changed } = markMissingEnvironment(r, codes);
    if (!changed.length) return;
    setRespuestas((prev) => ({ ...prev, [ambiente]: markMissingEnvironment(prev[ambiente] || {}, codes).values }));
    saveBulk(changed, 'N/C');
  };
  const undoEnvironmentMissing = () => {
    const { changed } = clearNotApplicable(r);
    if (!changed.length) return;
    setRespuestas((prev) => {
      const { values } = clearNotApplicable(prev[ambiente] || {});
      const next = { ...prev };
      if (Object.keys(values).length) next[ambiente] = values; else delete next[ambiente];
      return next;
    });
    saveBulk(changed, null);
  };
  const pendingCount = codes.filter((codigo) => r[codigo] === undefined).length;
  const answeredCount = codes.length - pendingCount;
  const nextAmbiente = AMBIENTES.slice(AMBIENTES.indexOf(ambiente) + 1).find((a) => !environmentProgress(respuestas, a).missing) || null;
  const addPhoto = async (event, codigo, idItem) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    try {
      const photo = await processPhoto(file, { idAmbienteInstancia: DEFAULT_INSTANCE_ID, idItem, catalogVersion });
      await (await getInspectionStore()).addPhoto(photo);
      const previewUrl = URL.createObjectURL(photo.blob); previewUrls.current.push(previewUrl);
      setFotos((previous) => ({ ...previous, [codigo]: [...(previous[codigo] || []), { ...photo, previewUrl }] }));
      setErrorDatos('');
    } catch (error) { setErrorDatos(friendlyError(error)); }
  };
  const deletePhoto = async (codigo, photo) => {
    try {
      await (await getInspectionStore()).deletePhoto(photo.id);
      URL.revokeObjectURL(photo.previewUrl);
      previewUrls.current = previewUrls.current.filter((url) => url !== photo.previewUrl);
      setFotos((previous) => ({ ...previous, [codigo]: (previous[codigo] || []).filter((entry) => entry.id !== photo.id) }));
    } catch (error) { setErrorDatos(friendlyError(error)); }
  };
  return (
    <div>
      <TopBar title={ambiente} onBack={onBack} subtitle={`${answeredCount}/${codes.length} respondidos`} progress={codes.length ? answeredCount / codes.length : 0} />
      <div style={{ padding: '10px 16px 24px' }}>
        {errorDatos && <div role="alert" style={{ fontFamily: FONT_UI, color: RED, fontSize: 13, marginBottom: 10 }}>{errorDatos}</div>}
        <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: 12, marginBottom: 12 }}>
          {allNotApplicable(r, codes) ? (
            <>
              <div style={{ fontFamily: FONT_UI, fontSize: 14, color: INK }}>Todos los ítems de este ambiente están marcados como “no corresponde” (N/C).</div>
              <button onClick={undoEnvironmentMissing} style={{ ...btnGhost, width: '100%', marginTop: 8 }}>Deshacer: quitar los N/C de este ambiente</button>
            </>
          ) : pendingCount > 0 && (
            <>
              <div style={{ fontFamily: FONT_UI, fontSize: 13, color: MUTE }}>¿La vivienda no tiene este ambiente?</div>
              <button onClick={markEnvironmentMissing} style={{ ...btnGhost, width: '100%', marginTop: 8 }}>{bulkArmed ? `Tocá de nuevo: marcar N/C los ${pendingCount} ítems sin responder` : 'Este ambiente no existe en la vivienda'}</button>
            </>
          )}
        </div>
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
                <div style={{ flex: 1, fontFamily: FONT_UI, fontSize: 14.5, color: INK, lineHeight: 1.4 }}>{it.cci && <span style={{ display: 'inline-block', marginRight: 6, marginBottom: 4 }}><Chip tone="red">⚠ CRÍTICO INMEDIATO</Chip></span>}{it.t}</div>
              </div>
              {guidance?.kind === 'lighting' && <div style={{ fontFamily: FONT_UI, fontSize: 12, color: AMBER, background: AMBER_BG, borderRadius: 8, padding: 9, marginTop: 9 }}>{guidance.message}</div>}
              {guidance?.kind === 'plants' && <div style={{ fontFamily: FONT_UI, fontSize: 12, color: AMBER, background: AMBER_BG, borderRadius: 8, padding: 9, marginTop: 9 }}>{guidance.message}</div>}
               <div style={{ fontFamily: FONT_UI, fontSize: 12, fontWeight: 600, color: MUTE, marginTop: 10 }}>¿Se observa este peligro?</div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                {OPCIONES.map((op) => {
                  const active = val === op.value; const tone = op.value === 'Sí' ? GREEN : op.value === 'No' ? RED : MUTE; const bg = op.value === 'Sí' ? GREEN_BG : op.value === 'No' ? RED_BG : '#EEECE4'; const activeTone = active ? tone : INK;
                  return <button key={op.value} disabled={actions.length > 0} onClick={() => setResp(it.c, op.value)} aria-pressed={active} style={{ flex: 1, minHeight: 52, padding: '8px 4px', borderRadius: 10, lineHeight: 1.2, cursor: actions.length ? 'not-allowed' : 'pointer', opacity: actions.length ? 0.65 : 1, border: active ? `2px solid ${tone}` : `1px solid ${LINE}`, background: active ? bg : CARD, color: activeTone, fontFamily: FONT_UI, fontWeight: 700, fontSize: 13 }}>{active ? '✓ ' : ''}{op.label}</button>;
                })}
              </div>
              {actions.length > 0 && <div style={{ marginTop: 9, padding: 9, background: GREEN_BG, borderRadius: 8, fontFamily: FONT_UI, fontSize: 12, color: INK }}><strong>Hallazgo original conservado: Hay peligro (No).</strong>{actions.map((action) => <div key={action.id} style={{ marginTop: 6 }}><div>Acción: {action.descripcion}</div><div style={{ color: MUTE }}>Registrada {new Date(action.fechaHora).toLocaleString('es-AR')} · Catálogo {action.catalogVersion || 'sin versión registrada'}{action.hallazgoOriginal.nota && <> · Nota original: {action.hallazgoOriginal.nota}</>}</div></div>)}</div>}
              {(() => {
                const open = abiertos[it.c] ?? val === 'No';
                const extras = [itemPhotos.length ? `📷 ${itemPhotos.length}` : '', notas[it.c] ? '📝' : '', actions.length ? '✔ acción' : ''].filter(Boolean).join(' · ');
                return (
                  <>
                    <button onClick={() => setAbiertos((previous) => ({ ...previous, [it.c]: !open }))} aria-expanded={open} style={{ marginTop: 10, width: '100%', minHeight: 44, display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'transparent', border: `1px dashed ${LINE}`, borderRadius: 10, padding: '8px 12px', color: INK, fontFamily: FONT_UI, fontSize: 14, cursor: 'pointer' }}>
                      <span>{guidance?.kind === 'smoke' ? 'Detector, nota y fotos' : 'Nota, fotos y acciones'}{extras ? <span style={{ color: MUTE }}> · {extras}</span> : null}</span>
                      <span aria-hidden="true">{open ? '▴' : '▾'}</span>
                    </button>
                    {open && (
                      <div>
              {guidance?.kind === 'smoke' && <div style={{ background: PAPER, borderRadius: 9, padding: 10, marginTop: 9 }}>
                <div style={{ fontFamily: FONT_UI, fontSize: 12, color: INK, marginBottom: 6 }}>Registro descriptivo del detector (no cambia la respuesta ni el ICS).</div>
                <label style={lbl}>Existencia</label><select value={itemDetails.presencia || ''} onChange={(event) => saveDetail(it.c, 'presencia', event.target.value)} style={inp}><option value="">Sin verificar</option><option value="presente">Presente</option><option value="ausente">Ausente</option></select>
                <label style={lbl}>Estado</label><select value={itemDetails.estado || ''} onChange={(event) => saveDetail(it.c, 'estado', event.target.value)} style={inp}><option value="">Sin verificar</option><option value="en-servicio">En servicio</option><option value="fuera-de-servicio">Fuera de servicio</option></select>
                <label style={lbl}>Funcionamiento</label><select value={itemDetails.funcionamiento || ''} onChange={(event) => saveDetail(it.c, 'funcionamiento', event.target.value)} style={inp}><option value="">Sin verificar</option><option value="funciona">Probado: funciona</option><option value="no-funciona">Probado: no funciona</option><option value="no-probado">No probado</option></select>
                {recommendation && <div style={{ fontFamily: FONT_UI, fontSize: 12, color: INK, background: AMBER_BG, padding: 9, borderRadius: 7, marginTop: 8 }}><strong>{recommendation.titulo}</strong><div style={{ marginTop: 4 }}>{recommendation.prioridad}</div><div style={{ marginTop: 4 }}>{recommendation.alternativa}</div><div style={{ marginTop: 4, color: MUTE }}>{recommendation.normativa}</div><label style={{ ...lbl, marginTop: 8 }}>Alternativa acorde al presupuesto del hogar (opcional)</label><textarea value={itemDetails.alternativaEconomica || ''} onChange={(event) => saveDetail(it.c, 'alternativaEconomica', event.target.value)} rows={2} placeholder="Acuerdo o próximo paso factible" style={{ ...inp, resize: 'vertical' }} /></div>}
              </div>}
              {val === 'No' && <div style={{ marginTop: 10, padding: 10, border: `1px solid ${LINE}`, borderRadius: 9 }}><label style={lbl}>Acción correctiva realizada durante la inspección (opcional)</label><textarea value={borradoresAcciones[it.c] || ''} onChange={(event) => setBorradoresAcciones((previous) => ({ ...previous, [it.c]: event.target.value }))} rows={2} placeholder="Qué hizo el inspector para corregir o reducir el peligro" style={{ ...inp, resize: 'vertical' }} /><button disabled={!String(borradoresAcciones[it.c] || '').trim()} onClick={() => saveCorrectiveAction(it.c, it.id)} style={{ ...btnGhost, marginTop: 6, opacity: String(borradoresAcciones[it.c] || '').trim() ? 1 : 0.55 }}>Registrar acción sin borrar el hallazgo</button></div>}
              <label style={{ ...lbl, marginTop: 12 }}>Nota (opcional)</label>
              <textarea value={notas[it.c] || ''} onChange={(event) => saveNote(it.c, event.target.value)} rows={2} placeholder="Observación del ítem" style={{ ...inp, resize: 'vertical' }} />
              <div style={{ fontFamily: FONT_UI, fontSize: 12, color: MUTE, marginTop: 12 }}>Fotos de evidencia ({itemPhotos.length}/3)</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                <label style={{ ...btnGhost, display: 'block', textAlign: 'center', cursor: 'pointer' }}>📷 Cámara<input type="file" accept="image/*" capture="environment" onChange={(event) => addPhoto(event, it.c, it.id)} style={{ display: 'none' }} /></label>
                <label style={{ ...btnGhost, display: 'block', textAlign: 'center', cursor: 'pointer' }}>🖼 Galería<input type="file" accept="image/*" onChange={(event) => addPhoto(event, it.c, it.id)} style={{ display: 'none' }} /></label>
              </div>
              <div style={{ fontFamily: FONT_UI, fontSize: 12, color: MUTE, marginTop: 5 }}>Evitá caras, número de casa y documentos.</div>
              {itemPhotos.length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>{itemPhotos.map((photo) => <div key={photo.id} style={{ width: 92 }}><img src={photo.previewUrl} alt="Evidencia del ítem" style={{ width: 92, height: 76, borderRadius: 8, objectFit: 'cover' }} /><button onClick={() => deletePhoto(it.c, photo)} aria-label="Borrar foto" style={{ ...btnGhost, width: '100%', minHeight: 40, padding: 5, fontSize: 13 }}>Borrar</button><div style={{ fontSize: 12, color: MUTE }}>{new Date(photo.fechaHora).toLocaleString('es-AR')}</div></div>)}</div>}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          );
        })}
        {nextAmbiente && onNext && <button onClick={() => onNext(nextAmbiente)} style={{ ...btnPrimary, width: '100%', marginBottom: 12 }}>Siguiente ambiente: {nextAmbiente} ›</button>}
        <div style={{ padding: 12, background: '#EFEAE0', borderRadius: 12, fontFamily: FONT_UI, fontSize: 13, color: MUTE, lineHeight: 1.45 }}>
          ¿Viste un peligro que no está en esta lista? Anotalo en la <strong>nota libre de los datos de la visita</strong> (pantalla de inicio), indicando el ambiente. Los ítems de «otro peligro» con su propia clasificación llegan en la v2. Si es una condición crítica, avisá a los ocupantes en el momento.
        </div>
      </div>
      {cciAlert && (
        <div role="alertdialog" aria-modal="true" aria-labelledby="cci-title" style={{ position: 'fixed', inset: 0, background: 'rgba(10,20,30,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, zIndex: 50 }}>
          <div style={{ background: CARD, borderRadius: 16, padding: 20, maxWidth: 420, width: '100%', borderTop: `6px solid ${RED}` }}>
            <div id="cci-title" style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 700, color: RED_DARK }}>⚠ Condición Crítica Inmediata</div>
            <div style={{ fontFamily: FONT_UI, fontSize: 15, color: INK, marginTop: 10, lineHeight: 1.45 }}>{cciAlert.t}</div>
            <div style={{ fontFamily: FONT_UI, fontSize: 15, color: INK, marginTop: 10, lineHeight: 1.45 }}><strong>Advertí ahora a los ocupantes.</strong> No esperes al informe. El ambiente y la vivienda quedan en estado Crítico.</div>
            <button autoFocus onClick={() => setCciAlert(null)} style={{ ...btnPrimary, width: '100%', marginTop: 16, background: SOLID_RED }}>Entendido</button>
          </div>
        </div>
      )}
    </div>
  );
}
/* ================= Resumen ================= */
function Resumen({ respuestas, ocupantes, onBack, onOpenAmbiente, onFixOccupants, onReport }) {
  const { inspection, error } = useMemo(() => safeAppInspection(respuestas, ocupantes), [respuestas, ocupantes]);
  if (error) return (<div><TopBar title="Resumen de la vivienda" onBack={onBack} /><div style={{ padding: 16 }}><CalcError message={error} onFix={onFixOccupants} /></div></div>);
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
  const globalTone = STATUS_TONES[globalStatus.riskStatus] || 'mute';
  const globalLabel = globalStatus.riskStatus === 'SIN_DATOS' ? 'Sin datos aún' : STATUS_LABELS[globalStatus.riskStatus];
  const bg = { red: SOLID_RED, amber: SOLID_AMBER, green: SOLID_GREEN, mute: SOLID_MUTE }[globalTone];
  return (
    <div>
      <TopBar title="Resumen de la vivienda" onBack={onBack} />
      <div style={{ padding: 16 }}>
        <div style={{ background: bg, borderRadius: 14, padding: 18, color: '#fff', marginBottom: 16 }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase', opacity: 0.85 }}>Estado general</div>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, fontWeight: 700, marginTop: 2 }}>{globalLabel}</div>
          <div style={{ marginTop: 8, fontFamily: FONT_MONO, fontSize: 12, lineHeight: 1.7 }}>Evaluadas {globalStatus.evaluadas}/{globalStatus.aplicables} · No aplica {globalStatus.noAplicables} · No vistos {globalStatus.noObservadas} · Pendientes {globalStatus.pendientes}</div>
          {globalStatus.completionStatus !== 'COMPLETO' && globalStatus.completionStatus !== 'SIN_ITEMS_APLICABLES' && <div style={{ marginTop: 8, fontFamily: FONT_UI, fontSize: 13, fontWeight: 700 }}>Evaluación: {globalStatus.completionLabel}</div>}
          {globalCCI && <div style={{ fontFamily: FONT_UI, fontSize: 13, marginTop: 6, opacity: 0.95 }}>Hay al menos un hallazgo con Condición Crítica Inmediata — reportalo de inmediato, no esperes al informe.</div>}
        </div>
        {inspection.advertencias.length > 0 && (
          <div role="note" style={{ background: AMBER_BG, border: `1px solid ${AMBER}`, borderRadius: 12, padding: 14, marginBottom: 16, fontFamily: FONT_UI, fontSize: 14, color: INK, lineHeight: 1.45 }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>Evaluar individualmente</div>
            {[...new Map(inspection.advertencias.map((w) => [w.ocupanteId + '|' + w.factor, w])).values()].map((w) => (
              <div key={w.ocupanteId + w.factor} style={{ marginTop: 4 }}>• <strong>{w.ocupante}</strong>: «{w.factor}» no tiene multiplicador propio (evidencia insuficiente), así que el índice no mide ese riesgo con precisión: revisalo en persona{w.riesgo === 'CAÍDA' ? ' (en silla de ruedas, sobre todo los traslados: cama, inodoro, ducha)' : ''}.</div>
            ))}
          </div>
        )}

        {[...rows.filter((r) => !environmentProgress(respuestas, r.a).missing), null, ...rows.filter((r) => environmentProgress(respuestas, r.a).missing)].map((r) => r === null ? (
          rows.some((x) => environmentProgress(respuestas, x.a).missing) && <div key="__missing" style={{ fontFamily: FONT_UI, fontSize: 13, fontWeight: 700, color: MUTE, margin: '14px 0 8px' }}>No existen en esta vivienda</div>
        ) : (
          <button key={r.a} onClick={() => onOpenAmbiente(r.a)} style={{ display: 'block', width: '100%', textAlign: 'left', background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, marginBottom: 10, cursor: 'pointer', color: INK }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div style={{ fontFamily: FONT_UI, fontWeight: 700, fontSize: 15, color: INK }}>{r.a}</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 4 }}>
                {r.riskStatus !== r.completionStatus && <Chip tone={r.tone}>{r.label}</Chip>}
                <Chip tone={r.completionTone}>{r.completionLabel}</Chip>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8, fontFamily: FONT_MONO, fontSize: 12, color: MUTE }}>
              <span>Evaluadas {r.evaluadas}/{r.aplicables}</span>
              <span>No aplica {r.noAplicables}</span>
              <span>No vistos {r.noObservadas}</span>
              <span>Pendientes {r.pendientes}</span>
              <span>{r.noCount} hay peligro</span>
              {!r.anyCCI && <span>ICS real: {r.ics.toFixed(1)}</span>}
            </div>
          </button>
        ))}

        <button onClick={onReport} style={{ ...btnPrimary, width: '100%', margin: '8px 0 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}><Icon name="report" size={22} />Ver informe para PDF</button>
        <div style={{ marginTop: 8, padding: 14, background: '#EFEAE0', borderRadius: 12, fontFamily: FONT_UI, fontSize: 12.5, color: MUTE, lineHeight: 1.5 }}>
          Umbrales de semáforo (provisionales, a calibrar con el piloto): ICS {DEFAULT_THRESHOLDS.controlMax} = Controlado · ICS ≤ {DEFAULT_THRESHOLDS.moderateMax} = Moderado · ICS &gt; {DEFAULT_THRESHOLDS.moderateMax} = Crítico ·
          cualquier CCI = Crítico automático, sin importar la suma.
        </div>
      </div>
    </div>
  );
}
/* ================= Informe para PDF ================= */
const DATA_BY_ID = new Map(DATA.map((item) => [item.id, item]));
const AUTHOR = 'Fabiana Mosqueda';
const fmtDate = (value) => value ? new Date(value).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
const fmtNum = (value) => Number(value).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const reportH2 = { fontFamily: FONT_UI, fontSize: 16, fontWeight: 700, color: INK, margin: '22px 0 8px', paddingBottom: 4, borderBottom: `2px solid ${LINE}` };
const reportText = { fontFamily: FONT_UI, fontSize: 13.5, color: INK, lineHeight: 1.5 };
const th = { textAlign: 'left', padding: '6px 6px', borderBottom: `1px solid ${LINE}`, fontSize: 12, color: MUTE, fontWeight: 700 };
const td = { padding: '6px 6px', borderBottom: `1px solid ${LINE}`, verticalAlign: 'top' };

function BrandMark({ size = 40 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 512 512" style={{ borderRadius: size * 0.22, flexShrink: 0 }}>
      <rect width="512" height="512" fill="#16324F" />
      <path d="M256 118 L392 236 L366 236 L366 384 L146 384 L146 236 L120 236 Z" fill="#F5F3EE" />
      <path d="M196 300 L240 342 L318 258" fill="none" stroke="#246A39" strokeWidth="30" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Arma los hallazgos «Hay peligro» en orden de prioridad: primero CCI, después por aporte al ICS. */
function reportFindings(inspection, ambientes) {
  const findings = [];
  for (const a of ambientes) {
    const result = inspection.porAmbiente[a];
    for (const id of result.itemsCCI) findings.push({ id, ambiente: a, cci: true, item: DATA_BY_ID.get(id) });
    for (const aporte of result.aportes) findings.push({ id: aporte.itemId, ambiente: a, cci: false, ...aporte, item: DATA_BY_ID.get(aporte.itemId) });
  }
  return findings.sort((x, y) => (y.cci - x.cci) || ((y.aporte || 0) - (x.aporte || 0)));
}

function Informe({ respuestas, ocupantes, visita, catalogVersion, onBack, onFixOccupants }) {
  const { inspection, error } = useMemo(() => safeAppInspection(respuestas, ocupantes), [respuestas, ocupantes]);
  const [records, setRecords] = useState({});
  const [photos, setPhotos] = useState({});
  const [withHealth, setWithHealth] = useState(false);
  const [withPhotos, setWithPhotos] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [accessibilityData, setAccessibilityData] = useState(null);
  const [accessibilityLoadError, setAccessibilityLoadError] = useState('');
  useEffect(() => {
    let cancelled = false;
    const urls = [];
    getInspectionStore().exportAll().then((stored) => {
      if (cancelled) return;
      setRecords(Object.fromEntries(stored.items.filter((r) => r.idAmbienteInstancia === DEFAULT_INSTANCE_ID).map((r) => [r.idItem, r])));
      const byItem = {};
      for (const photo of stored.photos) {
        if (!photo.blob) continue;
        const url = URL.createObjectURL(photo.blob); urls.push(url);
        (byItem[photo.idItem] ||= []).push({ id: photo.id, url });
      }
      setPhotos(byItem);
    }).catch((err) => { if (!cancelled) setLoadError(friendlyError(err)); });
    getAccessibilityStore().exportAll(DEFAULT_INSTANCE_ID).then((stored) => {
      if (cancelled) return;
      const photoViews = stored.photos.map((photo) => {
        if (!photo.blob) return { ...photo, url: '' };
        const url = URL.createObjectURL(photo.blob);
        urls.push(url);
        return { ...photo, url };
      });
      setAccessibilityData({ ...stored, photos: photoViews });
    }).catch((err) => { if (!cancelled) setAccessibilityLoadError(friendlyError(err)); });
    return () => { cancelled = true; urls.forEach((url) => URL.revokeObjectURL(url)); };
  }, []);

  if (error) return (<div><TopBar title="Informe" onBack={onBack} /><div style={{ padding: 16 }}><CalcError message={error} onFix={onFixOccupants} /></div></div>);

  // El informe cubre lo inspeccionado en la visita: puede ser un solo ambiente.
  const present = AMBIENTES.filter((a) => !environmentProgress(respuestas, a).missing);
  const missing = AMBIENTES.filter((a) => environmentProgress(respuestas, a).missing);
  const inspected = present.filter((a) => environmentProgress(respuestas, a).answered > 0);
  const notInspected = present.filter((a) => !inspected.includes(a));
  const rows = inspected.map((a) => ({ a, ...statusFor(a, inspection) }));
  const totals = rows.reduce((sum, row) => ({ total: sum.total + row.total, si: sum.si + row.evaluadas - row.noCount, no: sum.no + row.noCount, nc: sum.nc + row.noAplicables, noObservables: sum.noObservables + row.noObservadas, otros: sum.otros + row.otros, pendientes: sum.pendientes + row.pendientes }), { total: 0, si: 0, no: 0, nc: 0, noObservables: 0, otros: 0, pendientes: 0 });
  const global = summarizeCompletion({ ...totals, estado: inspection.vivienda.estado, cciVeto: inspection.vivienda.cciVeto });
  const globalTone = STATUS_TONES[global.riskStatus] || 'mute';
  const globalBg = { red: SOLID_RED, amber: SOLID_AMBER, green: SOLID_GREEN, mute: SOLID_MUTE }[globalTone];
  const accessibilityReportState = accessibilityReportReadiness(accessibilityData, accessibilityLoadError);
  const accessibilityByPerson = new Map((accessibilityData?.assessments || []).map((entry) => [entry.personId, entry]));
  const wheelchairPeople = ocupantes.filter((person) => person.cond?.sillaRuedas);
  const accessibilityPeople = [...new Map([...ocupantes.filter((person) => accessibilityByPerson.has(person.id)), ...wheelchairPeople].map((person) => [person.id, person])).values()];
  const findings = reportFindings(inspection, inspected);
  const notSeen = inspected.flatMap((a) => Object.entries(respuestas[a] || {}).filter(([, v]) => v === 'N/O').map(([c]) => ({ a, item: DATA_BY_ID.get(RESPONSE_IDS.get(a + '::' + Number(c))) })));
  const warnings = [...new Map(inspection.advertencias.map((w) => [w.ocupanteId + '|' + w.factor, w])).values()];
  const today = new Date();

  const printReport = () => {
    if (accessibilityReportState !== 'ready') return;
    const previous = document.title;
    const ref = (visita?.referencia || '').replace(/[\\/:*?"<>|]/g, '').trim();
    document.title = `Casa Segura - Informe${ref ? ' - ' + ref : ''} - ${today.toISOString().slice(0, 10)}`;
    const restore = () => { document.title = previous; window.removeEventListener('afterprint', restore); };
    window.addEventListener('afterprint', restore);
    window.print();
    setTimeout(restore, 1500);
  };

  return (
    <div>
      <div className="cs-noprint"><TopBar title="Informe" subtitle="Vista previa" onBack={onBack} /></div>
      <div className="cs-noprint" style={{ padding: '16px 16px 0' }}>
        <button disabled={accessibilityReportState !== 'ready'} onClick={printReport} style={{ ...btnPrimary, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, opacity: accessibilityReportState === 'ready' ? 1 : 0.55, cursor: accessibilityReportState === 'ready' ? 'pointer' : 'not-allowed' }}><Icon name="print" size={22} />{accessibilityReportState === 'loading' ? 'Esperando evaluación de accesibilidad…' : accessibilityReportState === 'error' ? 'Informe no disponible: error de lectura' : 'Guardar PDF o imprimir'}</button>
        <div style={{ fontFamily: FONT_UI, fontSize: 13, color: MUTE, lineHeight: 1.45, marginTop: 8 }}>En el cuadro que se abre, elegí <strong>«Guardar como PDF»</strong> como impresora (en iPhone: tocá Compartir → Guardar en Archivos).</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, fontFamily: FONT_UI, fontSize: 14, color: INK }}><input type="checkbox" checked={withPhotos} onChange={(e) => setWithPhotos(e.target.checked)} style={{ width: 20, height: 20 }} />Incluir fotos</label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, fontFamily: FONT_UI, fontSize: 14, color: INK }}><input type="checkbox" checked={withHealth} onChange={(e) => setWithHealth(e.target.checked)} style={{ width: 20, height: 20 }} />Incluir condiciones de salud</label>
        </div>
        {loadError && <div role="alert" style={{ ...reportText, color: RED_DARK, background: RED_BG, padding: 10, borderRadius: 10, marginTop: 8 }}>No se pudieron leer notas y fotos: {loadError}</div>}
      </div>

      <article className="cs-report" style={{ background: CARD, margin: 16, padding: '20px 18px', borderRadius: 12, border: `1px solid ${LINE}` }}>
        <header style={{ display: 'flex', alignItems: 'center', gap: 12, paddingBottom: 12, borderBottom: `3px solid ${NAVY}` }}>
          <BrandMark size={48} />
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: FONT_UI, fontSize: 20, fontWeight: 800, color: INK, letterSpacing: 0.2 }}>Casa Segura®</div>
            <div style={{ fontFamily: FONT_UI, fontSize: 13, color: MUTE }}>Inspección técnica domiciliaria de riesgos · Método ICS de {AUTHOR}</div>
          </div>
        </header>
        <h1 style={{ fontFamily: FONT_UI, fontSize: 22, fontWeight: 800, color: INK, margin: '16px 0 4px' }}>Informe de inspección</h1>
        <div style={{ ...reportText, color: MUTE }}>
          {visita?.referencia ? <>Caso: <strong style={{ color: INK }}>{visita.referencia}</strong> · </> : null}
          Visita: {fmtDate(visita?.startedAt)} · Informe: {fmtDate(today)}
          {visita?.clima ? ` · Clima: ${visita.clima}` : ''}{visita?.luz ? ` · Luz: ${visita.luz}` : ''}
        </div>

        <section className="cs-avoid-break" style={{ background: globalBg, color: '#fff', borderRadius: 12, padding: '14px 16px', marginTop: 16, WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 11, letterSpacing: 1.4, textTransform: 'uppercase', opacity: 0.9 }}>Resultado general</div>
          <div style={{ fontFamily: FONT_UI, fontSize: 24, fontWeight: 800, marginTop: 2 }}>{STATUS_LABELS[global.riskStatus] || global.riskStatus}</div>
          <div style={{ fontFamily: FONT_UI, fontSize: 13, marginTop: 6, lineHeight: 1.5 }}>
            {inspected.length} ambiente{inspected.length === 1 ? '' : 's'} inspeccionado{inspected.length === 1 ? '' : 's'} · {totals.no} peligro(s) detectado(s) · {global.evaluadas} de {global.aplicables} ítems evaluados
            {global.pendientes > 0 ? ` · ${global.pendientes} sin responder` : ''}{global.noObservadas > 0 ? ` · ${global.noObservadas} no se pudieron ver` : ''}
          </div>
          {inspection.vivienda.cciVeto && <div style={{ fontFamily: FONT_UI, fontSize: 13.5, fontWeight: 700, marginTop: 8 }}>Hay condiciones críticas inmediatas: requieren acción urgente, sin importar el resto del puntaje.</div>}
          {inspected.length > 0 && global.completionStatus !== 'COMPLETO' && <div style={{ fontFamily: FONT_UI, fontSize: 12.5, marginTop: 6, opacity: 0.95 }}>Hay ítems sin responder o que no se pudieron ver en los ambientes inspeccionados: el resultado puede cambiar al completarlos.</div>}
          {notInspected.length > 0 && <div style={{ fontFamily: FONT_UI, fontSize: 12.5, marginTop: 6, opacity: 0.95 }}>El resultado corresponde solo a los ambientes inspeccionados, no a toda la vivienda.</div>}
        </section>

        <section className="cs-avoid-break" style={{ border: `1px solid ${LINE}`, borderRadius: 9, padding: 12, margin: '12px 0' }}>
          <h2 style={{ ...reportH2, marginTop: 0 }}>Evaluación de accesibilidad y asistencia</h2>
          <p style={{ ...reportText, fontWeight: 700 }}>Esta evaluación cualitativa de accesibilidad es independiente del ICS y no modifica su índice ni sus resultados.</p>
          {accessibilityLoadError && <div role="alert" style={{ ...reportText, color: RED_DARK }}>No se pudieron recuperar los registros de accesibilidad; no se generará un informe incompleto: {accessibilityLoadError}</div>}
          {!accessibilityData && !accessibilityLoadError && <div style={reportText}>Cargando evaluación de accesibilidad…</div>}
          {accessibilityData && accessibilityPeople.length === 0 && <div style={reportText}>No se realizó una evaluación de accesibilidad para esta visita.</div>}
          {accessibilityData && accessibilityPeople.map((person) => {
            const assessment = accessibilityByPerson.get(person.id);
            const completion = assessment ? accessibilityCompletion(assessment) : { label: 'No se realizó' };
            const personPhotos = assessment ? accessibilityData.photos.filter((photo) => photo.assessmentId === assessment.id) : [];
            const displayName = person.nombre || 'Persona sin nombre consignado';
            const profile = assessment?.profile || {};
            return <div key={person.id} style={{ borderTop: `1px solid ${LINE}`, paddingTop: 9, marginTop: 9 }}>
              <h3 style={{ ...reportText, fontSize: 14, margin: '5px 0' }}>{displayName} · {completion.label}</h3>
              {!assessment ? <div style={reportText}>No se registró una evaluación de accesibilidad para esta persona.</div> : <>
                <div style={reportText}>Uso de silla: {profile.wheelchairUse === 'temporal' ? 'Temporal' : profile.wheelchairUse === 'permanente' ? 'Permanente' : 'No consignado'} · Autonomía declarada: {({ autonoma: 'Autónoma', ayuda_parcial: 'Requiere ayuda parcial', asistencia_permanente: 'Requiere asistencia permanente' })[profile.autonomy] || 'No consignada'} · Apoyo: {({ si: 'Sí', no: 'No', variable: 'Variable' })[profile.support] || 'No consignado'}</div>
                {profile.environmentsUsed?.length > 0 && <div style={reportText}>Ambientes de uso habitual: {profile.environmentsUsed.join(', ')}</div>}
                <div style={{ ...reportText, marginTop: 5 }}><strong>Estado general cualitativo manual:</strong> {assessment.overall?.estado ? QUESTION_STATUS_LABELS[assessment.overall.estado] : 'No consignado'}{assessment.overall?.justificacion ? ` · Justificación: ${assessment.overall.justificacion}` : ' · Sin justificación consignada'}</div>
                {ACCESSIBILITY_QUESTIONS.map((question) => {
                  const answer = assessment.questions?.[question.id];
                  if (!answer) return null;
                  const relatedPhotos = withPhotos ? personPhotos.filter((photo) => photo.questionId === question.id) : [];
                  return <div key={question.id} className="cs-avoid-break" style={{ marginTop: 8, paddingLeft: 8, borderLeft: `2px solid ${LINE}` }}>
                    <div style={{ ...reportText, fontWeight: 700 }}>{question.id} · {question.domain} · {QUESTION_STATUS_LABELS[answer.estado] || 'Sin responder'}</div>
                    <div style={reportText}>{question.text}</div>
                    {answer.ambientes?.length > 0 && <div style={reportText}>Ambientes relacionados: {answer.ambientes.join(', ')}</div>}
                    {answer.anchoLibreCm != null && <div style={reportText}>Ancho libre registrado: {answer.anchoLibreCm} cm ({answer.fuenteAncho === 'observado' ? 'observado' : answer.fuenteAncho === 'declarado' ? 'declarado' : 'origen no consignado'})</div>}
                    {answer.observacion && <div style={reportText}>Observación: {answer.observacion}</div>}
                    {answer.recomendacion && <div style={reportText}>Recomendación: {answer.recomendacion}</div>}
                    {answer.recomendarEvaluacionProfesional && <div style={reportText}>Se recomienda evaluación profesional por terapia ocupacional o kinesiología, a criterio de quien evalúa.</div>}
                    {answer.estado === 'NO_APLICA' && <div style={reportText}>Justificación de No aplica: {answer.justificacionNoAplica}</div>}
                    {answer.estado === 'PENDIENTE_VERIFICAR' && <div style={reportText}>Requiere verificación; no se interpreta como adecuada.</div>}
                    {answer.estado === 'SIN_RESPONDER' && <div style={reportText}>Pregunta pendiente de respuesta.</div>}
                    {relatedPhotos.length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 5 }}>{relatedPhotos.map((photo) => photo.url && <figure key={photo.id} style={{ margin: 0 }}><img src={photo.url} alt={`Evidencia de ${question.id} para ${displayName}`} style={{ width: 150, height: 112, objectFit: 'cover', borderRadius: 6, border: `1px solid ${LINE}` }} /><figcaption style={{ fontSize: 10, color: MUTE }}>{new Date(photo.fechaHora).toLocaleString()}</figcaption></figure>)}</div>}
                  </div>;
                })}
              </>}
            </div>;
          })}
        </section>

        <h2 style={reportH2}>Ocupantes</h2>
        {ocupantes.length === 0 ? <div style={reportText}>No se cargaron ocupantes.</div> : (
          <table style={{ width: '100%', borderCollapse: 'collapse', ...reportText }}>
            <thead><tr><th style={th}>Persona</th><th style={th}>Edad</th>{withHealth && <th style={th}>Condiciones consideradas</th>}</tr></thead>
            <tbody>{ocupantes.map((p, i) => {
              const conds = CONDICIONES.filter((c) => p.cond && p.cond[c.key]).map((c) => c.label);
              return <tr key={p.id}><td style={td}>{p.nombre || `Persona ${i + 1}`}</td><td style={td}>{hasAge(p.edad) ? `${p.edad} años` : '—'}{ageGroupLabel(p.edad) ? ` (${ageGroupLabel(p.edad)})` : ''}</td>{withHealth && <td style={td}>{conds.length ? conds.join(', ') : '—'}</td>}</tr>;
            })}</tbody>
          </table>
        )}
        {!withHealth && ocupantes.length > 0 && <div style={{ ...reportText, fontSize: 12, color: MUTE, marginTop: 6 }}>Las condiciones de salud se usan en el cálculo pero no se muestran en este informe.</div>}

        <h2 style={reportH2}>Resultado por ambiente</h2>
        {rows.length === 0 && <div style={reportText}>Todavía no se inspeccionó ningún ambiente.</div>}
        {rows.length > 0 && <table style={{ width: '100%', borderCollapse: 'collapse', ...reportText }}>
          <thead><tr><th style={th}>Ambiente</th><th style={th}>Estado</th><th style={{ ...th, textAlign: 'right' }}>Peligros</th><th style={{ ...th, textAlign: 'right' }}>ICS</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.a} className="cs-avoid-break">
              <td style={td}>{r.a}</td>
              <td style={{ ...td, color: { red: RED, amber: AMBER, green: GREEN, mute: MUTE }[r.tone], fontWeight: 700 }}>{r.anyCCI ? 'Crítico (CCI)' : (STATUS_LABELS[r.riskStatus] || r.label)}</td>
              <td style={{ ...td, textAlign: 'right' }}>{r.noCount}</td>
              <td style={{ ...td, textAlign: 'right', fontFamily: FONT_MONO }}>{r.anyCCI ? 'CCI' : r.completionStatus === 'SIN_EMPEZAR' ? '—' : fmtNum(r.ics)}</td>
            </tr>
          ))}</tbody>
        </table>}
        {notInspected.length > 0 && <div style={{ ...reportText, fontSize: 12.5, color: MUTE, marginTop: 6 }}>No inspeccionados en esta visita: {notInspected.join(', ')}.</div>}
        {missing.length > 0 && <div style={{ ...reportText, fontSize: 12.5, color: MUTE, marginTop: 4 }}>No existen en la vivienda: {missing.join(', ')}.</div>}

        <h2 style={reportH2}>Peligros detectados, en orden de prioridad</h2>
        {findings.length === 0 ? <div style={reportText}>No se registraron peligros.</div> : findings.map((f, index) => {
          const record = records[f.id] || {};
          const actions = record.accionesCorrectivas || [];
          const itemPhotos = withPhotos ? (photos[f.id] || []) : [];
          return (
            <div key={f.id} className="cs-avoid-break" style={{ borderLeft: `4px solid ${f.cci ? RED : AMBER}`, padding: '8px 0 8px 12px', marginBottom: 10 }}>
              <div style={{ ...reportText, fontSize: 12, color: MUTE }}>{index + 1}. {f.ambiente}{f.cci ? '' : ` · PB ${f.pb} × MV ${fmtNum(f.mv)} = ${fmtNum(f.aporte)}`}</div>
              {f.cci && <div style={{ ...reportText, fontWeight: 800, color: RED_DARK, fontSize: 12.5 }}>CONDICIÓN CRÍTICA INMEDIATA</div>}
              <div style={{ ...reportText, fontWeight: 700 }}>{f.item?.t || f.id}</div>
              {record.nota && <div style={{ ...reportText, marginTop: 4 }}>Observación: {record.nota}</div>}
              {actions.map((action) => <div key={action.id} style={{ ...reportText, marginTop: 4, color: GREEN }}>Acción realizada ({fmtDate(action.fechaHora)}): {action.descripcion}</div>)}
              {itemPhotos.length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>{itemPhotos.map((photo) => <img key={photo.id} src={photo.url} alt={`Foto: ${f.item?.t || f.id}`} style={{ width: 150, height: 112, objectFit: 'cover', borderRadius: 6, border: `1px solid ${LINE}` }} />)}</div>}
            </div>
          );
        })}

        {warnings.length > 0 && (<>
          <h2 style={reportH2}>Para evaluar en persona</h2>
          {warnings.map((w) => <div key={w.ocupanteId + w.factor} style={{ ...reportText, marginBottom: 4 }}>• <strong>{w.ocupante}</strong>: «{w.factor}» no tiene un multiplicador con evidencia suficiente; el índice no mide ese riesgo con precisión{w.riesgo === 'CAÍDA' ? ' (en silla de ruedas, revisar sobre todo los traslados: cama, inodoro, ducha)' : ''}.</div>)}
        </>)}

        {notSeen.length > 0 && (<>
          <h2 style={reportH2}>No se pudieron verificar</h2>
          {notSeen.map((n, i) => <div key={i} style={{ ...reportText, marginBottom: 3 }}>• {n.a}: {n.item?.t}</div>)}
        </>)}

        {visita?.nota && (<><h2 style={reportH2}>Observaciones de la visita</h2><div style={{ ...reportText, whiteSpace: 'pre-wrap' }}>{visita.nota}</div></>)}

        <h2 style={reportH2}>Cómo leer este informe</h2>
        <div style={{ ...reportText, fontSize: 12.5, color: MUTE }}>
          Cada peligro suma <strong>PB × MV</strong>: PB es la gravedad de la consecuencia (1 a 5) y MV el multiplicador de vulnerabilidad del ocupante más expuesto. El <strong>ICS</strong> de un ambiente es la suma de sus peligros. Umbrales provisionales: ICS {DEFAULT_THRESHOLDS.controlMax} = Controlado · hasta {DEFAULT_THRESHOLDS.moderateMax} = Moderado · más de {DEFAULT_THRESHOLDS.moderateMax} = Crítico. Una <strong>condición crítica inmediata (CCI)</strong> vuelve crítico el ambiente y la vivienda, sin importar la suma.
          Este informe describe lo observado el día de la visita y no reemplaza la evaluación de un profesional de la salud ni de un matriculado en instalaciones de gas o electricidad.
        </div>
        <div style={{ ...reportText, fontSize: 11.5, color: MUTE, marginTop: 8 }}>Catálogo {catalogVersion} · BC-ICS {CATALOG.metadata.bcics} · MV {CATALOG.metadata.mv}</div>

        <div className="cs-avoid-break" style={{ display: 'flex', gap: 24, marginTop: 36 }}>
          <div style={{ flex: 1, borderTop: `1px solid ${INK}`, paddingTop: 6, ...reportText, fontSize: 12, color: MUTE }}>Inspector/a — firma y aclaración</div>
          <div style={{ flex: 1, borderTop: `1px solid ${INK}`, paddingTop: 6, ...reportText, fontSize: 12, color: MUTE }}>Ocupante — recibí copia</div>
        </div>
        <footer style={{ marginTop: 24, paddingTop: 8, borderTop: `1px solid ${LINE}`, ...reportText, fontSize: 11, color: MUTE, textAlign: 'center' }}>Casa Segura® · {COPYRIGHT}</footer>
      </article>
    </div>
  );
}

/* ================= Aviso de uso (primer ingreso) ================= */
// BORRADOR: el texto debe revisarlo la autora (y asesoría legal) antes de publicar en tiendas.
function AvisoInicial({ onAccept }) {
  const [checked, setChecked] = useState(false);
  return (
    <div>
      <TopBar title="Antes de empezar" />
      <div style={{ padding: 16, fontFamily: FONT_UI, fontSize: 15, color: INK, lineHeight: 1.5 }}>
        <p style={{ marginTop: 0 }}><strong>Casa Segura es una herramienta de apoyo para la inspección domiciliaria.</strong> No sustituye la evaluación de profesionales matriculados (gas, electricidad, estructura), no certifica que una vivienda sea segura y no determina obligaciones legales.</p>
        <p>Si encontrás una <strong>Condición Crítica Inmediata</strong>, advertí a los ocupantes en el momento: no esperes al informe.</p>
        <p>La app guarda datos de salud de los ocupantes y fotos del hogar <strong>solo en este dispositivo</strong>. Registralos únicamente con el consentimiento del hogar, usá alias en lugar de nombres reales y evitá fotografiar caras, documentos o el número de la casa.</p>
        <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: 12, background: CARD, border: `1px solid ${LINE}`, borderRadius: 10, cursor: 'pointer' }}>
          <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} style={{ width: 22, height: 22, marginTop: 1, flexShrink: 0 }} />
          <span>Leí y entiendo estas condiciones de uso.</span>
        </label>
        <button disabled={!checked} onClick={onAccept} style={{ ...btnPrimary, width: '100%', marginTop: 16, opacity: checked ? 1 : 0.5 }}>Continuar</button>
      </div>
    </div>
  );
}

/* ================= Red de seguridad ante errores ================= */
class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  goTo(stack) {
    try { window.localStorage.setItem('cs-navigation', JSON.stringify({ stack })); } catch { /* noop */ }
    window.location.hash = '';
    window.location.reload();
  }
  render() {
    if (!this.state.error) return this.props.children;
    const home = { screen: 'home', ambiente: null };
    return (
      <div role="alert" style={{ fontFamily: FONT_UI, maxWidth: 480, margin: '0 auto', padding: 20, color: INK }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 24, fontWeight: 700 }}>Algo salió mal</div>
        <p style={{ fontSize: 15, lineHeight: 1.5 }}>Tus datos siguen guardados en este dispositivo. Volvé al inicio; si el problema se repite, revisá los datos de los ocupantes.</p>
        <button onClick={() => this.goTo([home])} style={{ ...btnPrimary, width: '100%' }}>Volver al inicio</button>
        <button onClick={() => this.goTo([home, { screen: 'ficha', ambiente: null }])} style={{ ...btnGhost, width: '100%', marginTop: 10 }}>Revisar ocupantes</button>
        <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: MUTE, marginTop: 16, wordBreak: 'break-word' }}>Detalle técnico: {String(this.state.error?.message || this.state.error)}</div>
      </div>
    );
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('No se pudo leer una foto.'));
    reader.readAsDataURL(blob);
  });
}

/* ================= App ================= */
export default function CasaSeguraApp() {
  return <ErrorBoundary><CasaSeguraAppInner /></ErrorBoundary>;
}

function CasaSeguraAppInner() {
  const pwa = usePwaUpdate();
  const [theme, setTheme] = useState(readTheme);
  const toggleTheme = () => setTheme((current) => {
    const next = current === 'dark' ? 'light' : 'dark';
    try { window.localStorage.setItem(THEME_KEY, next); } catch { /* sin almacenamiento: dura hasta cerrar */ }
    applyTheme(next);
    return next;
  });
  const [screen, setScreen] = useState('home'); // home | ficha | lista | checklist | resumen | informe
  // Modo de trabajo: null (todavía no eligió), 'asistida' o 'manual'. Queda guardado en el dispositivo.
  const [modo, setModo] = useState(() => { try { const value = window.localStorage.getItem(MODE_KEY); return value === 'asistida' || value === 'manual' ? value : null; } catch { return null; } });
  const [guia, setGuia] = useState(() => { try { return JSON.parse(window.localStorage.getItem(GUIDE_KEY)) || {}; } catch { return {}; } });
  const updateGuia = (patch) => setGuia((current) => { const next = { ...current, ...patch }; saveJSON(GUIDE_KEY, next); return next; });
  const [ambienteActivo, setAmbienteActivo] = useState(null);
  const [accessibilityPersonId, setAccessibilityPersonId] = useState(null);
  const [navigationStack, setNavigationStack] = useState([{ screen: 'home', ambiente: null }]);
  const [ocupantes, setOcupantes] = useState([]);
  const [respuestas, setRespuestas] = useState({});
  const [catalogVersion, setCatalogVersion] = useState(CATALOG.metadata.catalogVersion);
  const [visita, setVisita] = useState(null);
  const [errorDatos, setErrorDatos] = useState('');
  const [resetArmed, setResetArmed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [noticeAccepted, setNoticeAccepted] = useState(() => { try { return JSON.parse(window.localStorage.getItem(NOTICE_KEY))?.version === NOTICE_VERSION; } catch { return false; } });
  const [storagePersisted, setStoragePersisted] = useState(null);
  const saveTimer = useRef(null);
  const guided = useMemo(() => guidedState({
    occupantCount: ocupantes.length,
    occupantsValid: invalidOccupants(ocupantes).length === 0,
    guide: guia,
    environments: AMBIENTES.map((a) => ({ a, ...environmentProgress(respuestas, a) })),
  }), [ocupantes, respuestas, guia]);
  const visitTimer = useRef(null);
  const resetTimer = useRef(null);

  useEffect(() => {
    (async () => {
      let startupError = '';
      const recoveryKeys = ['cs-ocupantes', 'cs-respuestas', 'cs-inspection-metadata', 'cs-navigation', 'cs-contexto-inspeccion', GUIDE_KEY, MODE_KEY, OCCUPANT_DELETE_JOURNAL_KEY];
      try {
        await recoverPendingCaseReset({ storage: window.localStorage, accessibilityStore: getAccessibilityStore(), inspectionStore: getInspectionStore(), removeKeys: recoveryKeys, freshVisit: { startedAt: new Date().toISOString(), clima: '', luz: '', nota: '' } });
        await recoverPendingOccupantDeletion({ storage: window.localStorage, store: getAccessibilityStore() });
      } catch (error) {
        startupError = error.message || 'Hay una operación de borrado pendiente de recuperación.';
        setRecoveryBlocked(true);
      }
      const o = await loadJSON('cs-ocupantes', []);
      const r = await loadJSON('cs-respuestas', {});
      const metadata = await loadJSON('cs-inspection-metadata', {});
      const navigation = await loadJSON('cs-navigation', null);
      const legacyContext = await loadJSON('cs-contexto-inspeccion', null);
      let visitData = initialVisit(legacyContext);
      try { if (navigator.storage?.persist) setStoragePersisted(await navigator.storage.persist()); } catch { /* el navegador no lo permite */ }
      try {
        const store = getInspectionStore();
        const savedVisit = await store.getVisit();
        if (savedVisit) visitData = { ...visitData, ...savedVisit, startedAt: savedVisit.startedAt || visitData.startedAt };
        else await store.saveVisit(visitData);
        if (savedVisit && !savedVisit.id) await store.saveVisit(visitData);
      } catch (error) { startupError = [startupError, friendlyError(error)].filter(Boolean).join(' · '); }
      const restoredStack = normalizeNavigationStack(navigation, AMBIENTES);
      const restoredRoute = restoredStack[restoredStack.length - 1];
      restoreAppHistory(window.history, restoredStack);
      setOcupantes(o); setRespuestas(r);
      setNavigationStack(restoredStack);
      setScreen(restoredRoute.screen); setAmbienteActivo(restoredRoute.ambiente); setAccessibilityPersonId(restoredRoute.personId || null);
      setCatalogVersion(metadata && metadata.catalogVersion ? metadata.catalogVersion : CATALOG.metadata.catalogVersion);
      setVisita(visitData);
      if (startupError) setErrorDatos(startupError);
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    const onPopState = (event) => {
      const restoredStack = appStackFromHistoryState(event.state, AMBIENTES);
      if (!restoredStack) return;
      const route = restoredStack[restoredStack.length - 1];
      setNavigationStack(restoredStack); setScreen(route.screen); setAmbienteActivo(route.ambiente); setAccessibilityPersonId(route.personId || null);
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
    visitTimer.current = setTimeout(() => getInspectionStore().saveVisit(visita).catch((error) => setErrorDatos(friendlyError(error))), 300);
    return () => clearTimeout(visitTimer.current);
  }, [visita, loaded]);
  const navigate = (nextScreen, ambiente = null, personId = null) => {
    const route = nextScreen === 'accesibilidad' ? { screen: nextScreen, personId: personId || ambiente } : { screen: nextScreen, ambiente };
    const nextStack = pushAppRoute(window.history, navigationStack, route);
    setNavigationStack(nextStack); setScreen(nextScreen); setAmbienteActivo(ambiente); setAccessibilityPersonId(route.personId || null);
    saveJSON('cs-navigation', { stack: nextStack });
  };
  // Pestañas de la barra inferior: cada una arranca desde Inicio, como en una app nativa.
  const goTab = (tabScreen) => {
    const nextStack = tabScreen === 'home' ? [{ screen: 'home', ambiente: null }] : [{ screen: 'home', ambiente: null }, { screen: tabScreen, ambiente: null }];
    restoreAppHistory(window.history, nextStack);
    setNavigationStack(nextStack); setScreen(tabScreen); setAmbienteActivo(null); setAccessibilityPersonId(null);
    saveJSON('cs-navigation', { stack: nextStack });
  };
  // «Siguiente ambiente» reemplaza el ambiente actual: Atrás vuelve a la lista, no al ambiente anterior.
  const goNextEnvironment = (ambiente) => {
    const nextStack = replaceAppRoute(window.history, navigationStack, { screen: 'checklist', ambiente });
    setNavigationStack(nextStack); setAmbienteActivo(ambiente); setAccessibilityPersonId(null);
    saveJSON('cs-navigation', { stack: nextStack });
  };
  const chooseMode = (value) => {
    setModo(value);
    try { window.localStorage.setItem(MODE_KEY, value); } catch { /* sin almacenamiento */ }
    if (value === 'asistida') goGuidedStep();
  };
  // Lleva a la pantalla del paso actual de la inspección asistida.
  const goGuidedStep = (state = guided) => {
    const step = state.current?.key;
    if (step === 'ocupantes') navigate('ficha');
    else if (step === 'recorrido') { if (state.resumeEnvironment) navigate('checklist', state.resumeEnvironment); else navigate('lista'); }
    else navigate('informe');
  };
  const onGuidedAction = (key) => {
    if (key === 'home') { goTab('home'); return; }
    if (key === 'pick') { navigate('lista'); return; }
    if (key === 'finish') { updateGuia({ recorridoTerminado: true, informeVisto: false }); navigate('informe'); return; }
    if (key === 'reopen') { updateGuia({ recorridoTerminado: false, informeVisto: false }); navigate('lista'); return; }
    if (key === 'informeListo') { updateGuia({ informeVisto: true }); goTab('home'); return; }
    goGuidedStep();
  };
  useEffect(() => { window.scrollTo(0, 0); }, [screen, ambienteActivo]);
  const backTo = (fallbackScreen) => {
    if (hasAppHistoryBack(window.history)) window.history.back();
    else navigate(fallbackScreen);
  };

  const exportCase = async () => {
    try {
      const stored = await getInspectionStore().exportAll();
      const fotos = await Promise.all(stored.photos.map(async ({ blob, ...photo }) => ({ ...photo, dataUrl: await blobToDataUrl(blob) })));
      const accessibility = await getAccessibilityStore().exportAll(DEFAULT_INSTANCE_ID);
      const accessibilityPhotos = await Promise.all(accessibility.photos.map(async ({ blob, ...photo }) => ({ ...photo, dataUrl: await blobToDataUrl(blob) })));
      const payload = {
        formato: 'casa-segura-caso', version: 1, exportadoEn: new Date().toISOString(), catalogVersion,
        visita: stored.visit, ocupantes, respuestas, registros: stored.items, fotos,
        moduloAccesibilidad: { id: ACCESSIBILITY_MODULE_ID, version: accessibility.moduleVersion, evaluaciones: accessibility.assessments, fotografias: accessibilityPhotos },
      };
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `casa-segura-caso-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setErrorDatos('');
    } catch (error) { setErrorDatos('No se pudo descargar la copia: ' + friendlyError(error)); }
  };
  const acceptNotice = () => {
    saveJSON(NOTICE_KEY, { version: NOTICE_VERSION, aceptadoEn: new Date().toISOString() });
    setNoticeAccepted(true);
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
    try {
      await beginCaseReset({ storage: window.localStorage, accessibilityStore: getAccessibilityStore(), inspectionStore: getInspectionStore(), removeKeys: ['cs-ocupantes', 'cs-respuestas', 'cs-inspection-metadata', 'cs-navigation', 'cs-contexto-inspeccion', GUIDE_KEY, MODE_KEY, OCCUPANT_DELETE_JOURNAL_KEY], freshVisit });
      setErrorDatos('');
    } catch (error) {
      setErrorDatos(`${friendlyError(error)} Si el error persiste, reabrí la app para que intente completar la recuperación.`);
      setRecoveryBlocked(true);
      setLoaded(true);
      return;
    }
    restoreAppHistory(window.history, homeStack);
    setNavigationStack(homeStack); setScreen('home'); setAmbienteActivo(null); setAccessibilityPersonId(null);
    setOcupantes([]); setRespuestas({}); setGuia({}); setModo(null); setCatalogVersion(CATALOG.metadata.catalogVersion); setVisita(freshVisit); setLoaded(true);
  };

  const shell = { fontFamily: FONT_UI, background: PAPER, color: INK };
  const showGuide = modo === 'asistida' && screen !== 'home';
  if (!noticeAccepted) return <div className="cs-shell" style={shell}><AvisoInicial onAccept={acceptNotice} /></div>;
  if (!loaded) return <div className="cs-shell" style={{ ...shell, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><div role="status" style={{ fontFamily: FONT_UI, color: MUTE, fontSize: 16 }}>Cargando la inspección…</div></div>;
  if (recoveryBlocked) return <div className="cs-shell" style={{ ...shell, maxWidth: 520, margin: '0 auto', padding: 18 }}><div role="alert" style={{ padding: 14, background: RED_BG, color: RED_DARK, borderRadius: 10, fontFamily: FONT_UI, lineHeight: 1.5 }}>{errorDatos || 'Hay un borrado pendiente de recuperación. Los datos no se consideran eliminados por completo.'}</div><button onClick={() => window.location.reload()} style={{ ...btnPrimary, width: '100%', marginTop: 12 }}>Reintentar recuperación</button></div>;
  return (
    <div className={`cs-shell cs-with-nav${showGuide ? ' cs-with-guide' : ''}`} style={shell}>
      {errorDatos && screen !== 'home' && <div role="alert" style={{ margin: 12, padding: 10, background: RED_BG, color: RED_DARK, borderRadius: 9, fontFamily: FONT_UI, fontSize: 13 }}>{errorDatos}</div>}
      {screen === 'home' && <Home ocupantes={ocupantes} respuestas={respuestas} visita={visita} onVisitChange={setVisita} errorDatos={errorDatos} onGo={(value) => navigate(value)} onContinue={(a) => navigate('checklist', a)} onExport={exportCase} storagePersisted={storagePersisted} theme={theme} onToggleTheme={toggleTheme} modo={modo} onChooseMode={chooseMode} guided={guided} onGuidedContinue={() => goGuidedStep()} />}
      {screen === 'ficha' && <Ficha ocupantes={ocupantes} setOcupantes={setOcupantes} onBack={() => backTo('home')} onOpenAccessibility={(personId) => navigate('accesibilidad', null, personId)} onDeletionStart={() => clearTimeout(saveTimer.current)} onOccupantsDeleted={(next) => { clearTimeout(saveTimer.current); saveJSON('cs-ocupantes', next); setOcupantes(next); }} />}
      {screen === 'accesibilidad' && (ocupantes.some((person) => person.id === accessibilityPersonId)
        ? <AccessibilityEvaluation person={ocupantes.find((person) => person.id === accessibilityPersonId)} environments={AMBIENTES} onBack={() => backTo('ficha')} />
        : <div role="alert" style={{ padding: 16, fontFamily: FONT_UI, color: INK }}>No se encontró a la persona asociada a esta evaluación. <button onClick={() => backTo('ficha')} style={btnGhost}>Volver a ocupantes</button></div>)}
      {screen === 'lista' && (
        <ListaAmbientes guidedHint={modo === 'asistida' && guided.current?.key === 'recorrido' ? (guided.completedEnvironments.length ? `Ya completaste: ${guided.completedEnvironments.join(', ')}. Elegí otro o terminá con el botón de abajo.` : 'Tocá uno para empezar. Podés hacer uno solo o varios.') : null} respuestas={respuestas} setRespuestas={setRespuestas} catalogVersion={catalogVersion} ocupantes={ocupantes} onBack={() => backTo('home')} onFixOccupants={() => navigate('ficha')}
          onOpen={(a) => navigate('checklist', a)} />
      )}
      {screen === 'checklist' && (
        <ChecklistAmbiente key={ambienteActivo} ambiente={ambienteActivo} respuestas={respuestas} setRespuestas={setRespuestas} catalogVersion={catalogVersion} visita={visita}
          onBack={() => backTo('lista')} onNext={modo === 'asistida' ? null : goNextEnvironment} />
      )}
      {screen === 'resumen' && (
        <Resumen respuestas={respuestas} ocupantes={ocupantes} onReport={() => navigate('informe')} onBack={() => backTo('home')} onFixOccupants={() => navigate('ficha')}
          onOpenAmbiente={(a) => navigate('checklist', a)} />
      )}
      {screen === 'informe' && (
        <Informe respuestas={respuestas} ocupantes={ocupantes} visita={visita} catalogVersion={catalogVersion} onBack={() => backTo('home')} onFixOccupants={() => navigate('ficha')} />
      )}
      {screen === 'home' && (
        <details style={{ margin: '0 16px 16px', background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: '4px 14px' }}>
          <summary style={{ fontFamily: FONT_UI, fontWeight: 700, color: INK, padding: '12px 0', cursor: 'pointer', minHeight: 24 }}>Ajustes y datos</summary>
          <button onClick={toggleTheme} style={{ ...btnGhost, width: '100%', marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}><Icon name={theme === 'dark' ? 'sun' : 'moon'} size={20} />{theme === 'dark' ? 'Usar modo claro' : 'Usar modo oscuro'}</button>
          <div style={{ fontFamily: FONT_UI, fontSize: 13, color: MUTE, lineHeight: 1.5 }}>Catálogo {catalogVersion} · BC-ICS {CATALOG.metadata.bcics} · MV {CATALOG.metadata.mv}</div>
          <div style={{ fontFamily: FONT_UI, fontSize: 13, color: MUTE, lineHeight: 1.5, marginTop: 10 }}>Reiniciar borra ocupantes, respuestas, notas y fotos de este dispositivo. Descargá una copia antes.</div>
          <button onClick={reset} style={{ ...btnGhost, width: '100%', margin: '10px 0 12px', color: RED_DARK, borderColor: RED }}>{resetArmed ? 'Tocá de nuevo para confirmar el borrado' : 'Reiniciar caso'}</button>
        </details>
      )}
      <footer className="cs-noprint" style={{ padding: '10px 12px', textAlign: 'center', fontFamily: FONT_UI, fontSize: 12, color: MUTE }}>
        {COPYRIGHT}
      </footer>
      {showGuide && <GuidedBar guided={guided} screen={screen} ambienteActivo={ambienteActivo} activeProgress={screen === 'checklist' && ambienteActivo ? environmentProgress(respuestas, ambienteActivo) : null} onAction={onGuidedAction} onExit={() => chooseMode('manual')} />}
      <BottomNav current={screen === 'checklist' ? 'lista' : screen} onSelect={goTab} />
      {pwa.updateReady && <UpdateBanner onUpdate={() => { clearTimeout(saveTimer.current); saveJSON('cs-ocupantes', ocupantes); saveJSON('cs-respuestas', respuestas); saveJSON('cs-navigation', { stack: navigationStack }); pwa.applyUpdate(); }} onDismiss={pwa.dismiss} />}
    </div>
  );
}
