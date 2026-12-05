import { DEFAULT_NUTRITION_GOALS } from './nutrition';
import type { AppState } from './types';

const STORAGE_KEY = 'traningsapp:v1';

export function defaultState(): AppState {
  return { version: 1, overrides: {}, meals: [], nutritionGoals: DEFAULT_NUTRITION_GOALS, profile: null, plan: null, completed: [], measurements: [] };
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

/** Serialisiert den State als JSON-String (Backup). */
export function serializeState(state: AppState): string {
  return JSON.stringify(state, null, 2);
}

/** Parst und validiert ein Backup. Liefert null bei ungültigen Daten. */
export function parseState(json: string): AppState | null {
  try {
    const parsed = JSON.parse(json) as Partial<AppState>;
    if (parsed.version !== 1) return null;
    if (typeof parsed !== 'object' || parsed === null) return null;
    return {
      version: 1,
      overrides: parsed.overrides ?? {},
      profile: parsed.profile ?? null,
      plan: parsed.plan ?? null,
      completed: Array.isArray(parsed.completed) ? parsed.completed : [],
      measurements: Array.isArray(parsed.measurements) ? parsed.measurements : [],
      meals: Array.isArray(parsed.meals) ? parsed.meals : [],
      nutritionGoals: parsed.nutritionGoals ?? DEFAULT_NUTRITION_GOALS,
    };
  } catch {
    return null;
  }
}
