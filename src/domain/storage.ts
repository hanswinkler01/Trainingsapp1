import type { AppState } from './types';

const STORAGE_KEY = 'traningsapp:v1';

export function defaultState(): AppState {
  return { version: 1, overrides: {}, profile: null, plan: null, completed: [], measurements: [] };
}

export function loadState(storage: Pick<Storage, 'getItem'> = window.localStorage): AppState {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return { ...defaultState(), ...parsed };
  } catch {
    return defaultState();
  }
}

export function saveState(state: AppState, storage: Pick<Storage, 'setItem'> = window.localStorage): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function resetState(storage: Pick<Storage, 'removeItem'> = window.localStorage): AppState {
  storage.removeItem(STORAGE_KEY);
  return defaultState();
}
