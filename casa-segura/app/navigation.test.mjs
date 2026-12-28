import { describe, expect, it } from 'vitest';
import { appStackFromHistoryState, hasAppHistoryBack, normalizeNavigationStack, pushAppRoute, replaceAppRoute, restoreAppHistory } from './navigation.mjs';

function fakeHistory() {
  return {
    entries: [],
    index: -1,
    state: null,
    replaceState(state, _title, url) {
      this.entries[this.index < 0 ? 0 : this.index] = { state, url };
      if (this.index < 0) this.index = 0;
      this.state = state;
    },
    pushState(state, _title, url) {
      this.entries = this.entries.slice(0, this.index + 1);
      this.entries.push({ state, url });
      this.index = this.entries.length - 1;
      this.state = state;
    },
    back() {
      if (this.index > 0) {
        this.index -= 1;
        this.state = this.entries[this.index].state;
      }
    }
  };
}

describe('navegación de la app', () => {
  it('reconstruye el historial interno al reabrir en la pantalla guardada', () => {
    const history = fakeHistory();
    const restored = normalizeNavigationStack({ screen: 'checklist', ambienteActivo: 'Baños' }, ['Ingreso', 'Baños']);
    restoreAppHistory(history, restored);
    expect(history.entries.map(({ url }) => url)).toEqual(['#home', '#lista', '#checklist/Ba%C3%B1os']);
    expect(appStackFromHistoryState(history.state, ['Ingreso', 'Baños']).at(-1)).toEqual({ screen: 'checklist', ambiente: 'Baños' });
  });

  it('Atrás vuelve a la pantalla anterior de la app en vez de salir de ella', () => {
    const history = fakeHistory();
    const initial = normalizeNavigationStack({ screen: 'home' }, ['Ingreso']);
    restoreAppHistory(history, initial);
    const list = pushAppRoute(history, initial, { screen: 'lista' });
    const checklist = pushAppRoute(history, list, { screen: 'checklist', ambiente: 'Ingreso' });
    expect(hasAppHistoryBack(history)).toBe(true);
    history.back();
    expect(appStackFromHistoryState(history.state, ['Ingreso'])).toEqual(list);
    expect(checklist.at(-1)).toEqual({ screen: 'checklist', ambiente: 'Ingreso' });
  });

  it('descarta una pantalla guardada inválida y vuelve a Inicio', () => {
    expect(normalizeNavigationStack({ screen: 'no-existe' }, ['Ingreso'])).toEqual([{ screen: 'home', ambiente: null }]);
  });

  it('restaura la evaluación de accesibilidad de la persona elegida y Atrás vuelve a ocupantes', () => {
    const history = fakeHistory();
    const initial = normalizeNavigationStack({ screen: 'ficha' }, ['Ingreso']);
    restoreAppHistory(history, initial);
    const accessibility = pushAppRoute(history, initial, { screen: 'accesibilidad', personId: 'person-7' });
    expect(history.entries.at(-1).url).toBe('#accesibilidad/person-7');
    expect(normalizeNavigationStack({ stack: accessibility }, ['Ingreso']).at(-1)).toEqual({ screen: 'accesibilidad', ambiente: null, personId: 'person-7' });
    history.back();
    expect(appStackFromHistoryState(history.state, ['Ingreso']).at(-1).screen).toBe('ficha');
  });

  it('«Siguiente ambiente» reemplaza el ambiente actual y Atrás vuelve a la lista', () => {
    const history = fakeHistory();
    const stack = restoreAppHistory(history, [{ screen: 'home', ambiente: null }, { screen: 'lista', ambiente: null }, { screen: 'checklist', ambiente: 'Cocina' }]);
    const next = replaceAppRoute(history, stack, { screen: 'checklist', ambiente: 'Baños' });
    expect(next.map((route) => route.ambiente ?? route.screen)).toEqual(['home', 'lista', 'Baños']);
    expect(history.entries).toHaveLength(3);
    history.back();
    expect(appStackFromHistoryState(history.state, ['Cocina', 'Baños']).at(-1).screen).toBe('lista');
  });
});
