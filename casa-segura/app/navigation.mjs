const APP_STATE_KEY = 'casa-segura';
const VALID_SCREENS = new Set(['home', 'ficha', 'accesibilidad', 'lista', 'checklist', 'resumen', 'informe']);

function cleanRoute(route, environments) {
  if (!route || !VALID_SCREENS.has(route.screen)) return null;
  const ambiente = route.screen === 'checklist' && environments.includes(route.ambiente)
    ? route.ambiente
    : null;
  const personId = route.screen === 'accesibilidad' && typeof route.personId === 'string' && route.personId ? route.personId : null;
  if (route.screen === 'accesibilidad' && !personId) return null;
  return { screen: route.screen, ambiente, ...(route.screen === 'accesibilidad' ? { personId } : {}) };
}

function routeChainFor(screen, ambiente, environments) {
  if (screen === 'ficha' || screen === 'lista' || screen === 'resumen') {
    return [{ screen: 'home', ambiente: null }, { screen, ambiente: null }];
  }
  if (screen === 'accesibilidad' && typeof ambiente === 'string' && ambiente) {
    return [{ screen: 'home', ambiente: null }, { screen: 'ficha', ambiente: null }, { screen: 'accesibilidad', ambiente: null, personId: ambiente }];
  }
  if (screen === 'checklist' && environments.includes(ambiente)) {
    return [
      { screen: 'home', ambiente: null },
      { screen: 'lista', ambiente: null },
      { screen: 'checklist', ambiente },
    ];
  }
  return [{ screen: 'home', ambiente: null }];
}

export function normalizeNavigationStack(saved, environments = []) {
  const source = Array.isArray(saved?.stack) ? saved.stack : null;
  if (source?.length) {
    const stack = source.map((route) => cleanRoute(route, environments)).filter(Boolean);
    if (stack[0]?.screen === 'home' && stack.length) return stack;
  }
  return routeChainFor(saved?.screen, saved?.screen === 'accesibilidad' ? saved?.personId : (saved?.ambiente ?? saved?.ambienteActivo), environments);
}

function stateFor(stack) {
  const routeStack = stack.map((route) => ({ screen: route.screen, ambiente: route.ambiente ?? null, ...(route.screen === 'accesibilidad' ? { personId: route.personId } : {}) }));
  return { app: APP_STATE_KEY, index: routeStack.length - 1, stack: routeStack };
}

function routeUrl(route) {
  const routeParameter = route.screen === 'accesibilidad' ? route.personId : route.ambiente;
  return `#${route.screen}${routeParameter ? `/${encodeURIComponent(routeParameter)}` : ''}`;
}

export function restoreAppHistory(history, stack) {
  const safeStack = stack?.length ? stack : [{ screen: 'home', ambiente: null }];
  history.replaceState({ app: APP_STATE_KEY, index: 0, stack: [safeStack[0]] }, '', routeUrl(safeStack[0]));
  for (let index = 1; index < safeStack.length; index += 1) {
    const partial = safeStack.slice(0, index + 1);
    history.pushState(stateFor(partial), '', routeUrl(partial.at(-1)));
  }
  return safeStack;
}

export function pushAppRoute(history, stack, route) {
  const safeRoute = cleanRoute(route, route.screen === 'checklist' ? [route.ambiente] : []);
  if (!safeRoute) throw new Error('Ruta de navegación inválida.');
  const next = [...(stack?.length ? stack : [{ screen: 'home', ambiente: null }]), safeRoute];
  history.pushState(stateFor(next), '', routeUrl(safeRoute));
  return next;
}

export function replaceAppRoute(history, stack, route) {
  const safeRoute = cleanRoute(route, route.screen === 'checklist' ? [route.ambiente] : []);
  if (!safeRoute) throw new Error('Ruta de navegación inválida.');
  const base = stack?.length ? stack : [{ screen: 'home', ambiente: null }];
  const next = base.length > 1 ? [...base.slice(0, -1), safeRoute] : [...base, safeRoute];
  history.replaceState(stateFor(next), '', routeUrl(safeRoute));
  return next;
}

export function appStackFromHistoryState(state, environments = []) {
  if (state?.app !== APP_STATE_KEY || !Array.isArray(state.stack)) return null;
  const stack = state.stack.map((route) => cleanRoute(route, environments)).filter(Boolean);
  return stack[0]?.screen === 'home' && stack.length ? stack : null;
}

export function hasAppHistoryBack(history) {
  return history?.state?.app === APP_STATE_KEY && history.state.index > 0;
}
