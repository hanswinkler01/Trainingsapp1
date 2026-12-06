/**
 * src/api.ts — Typed API-Client für die Fitness-API (Express auf :3001,
 * im Dev per Vite-Proxy über /api erreichbar).
 */

export interface ProfileRow {
  id: number;
  goal: string;
  sex: string | null;
  age: number | null;
  height_cm: number | null;
  weight_kg: number;
  body_fat_pct: number | null;
  pal: number;
  calorie_target_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  updated_at: string;
}

export interface ExerciseRow {
  id: string;
  name: string;
  muscle_group: string;
  category: 'compound' | 'isolation';
  equipment: string;
  default_sets: number;
  target_reps: string;
  target_rir: number;
  cue: string;
}

/** Übung + heutige Empfehlung (T6) + letzter Log-Satz. */
export interface WorkoutEntry extends ExerciseRow {
  rec: {
    weightKg: number | null;
    baseWeightKg: number | null;
    deltaKg: number;
    action: 'increase' | 'decrease' | 'hold';
    note: string;
  } | null;
  last: { weight_kg: number; reps: number; rir: number | null; date: string; set_index: number } | null;
}

export interface WorkoutLogRow {
  id: number;
  date: string;
  exercise_id: string;
  exercise_name?: string;
  set_index: number;
  weight_kg: number;
  reps: number;
  rir: number | null;
  created_at: string;
}

export interface NutritionLogRow {
  id: number;
  date: string;
  meal: string;
  name: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  created_at: string;
}

export interface MacroSum {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface NutritionSummary {
  date: string;
  goals: MacroSum | null;
  consumed: MacroSum;
  remaining: MacroSum | null;
  entries: NutritionLogRow[];
}

export interface ScheduleDay {
  weekday: number; // 0 = Montag .. 6 = Sonntag
  label: string;
}
export interface ScheduleOverride {
  date: string;
  weekday: number; // -1 = Ruhetag an diesem Datum
}
export interface ScheduleInfo {
  days: ScheduleDay[];
  overrides: ScheduleOverride[];
  today: { date: string; weekday: number; isTrainingDay: boolean; label: string };
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) throw new Error(`API-Fehler ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}

/** Heutiges Datum als ISO yyyy-mm-dd (lokale Zeit). */
export function todayISO(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export const api = {
  getAuth: () => req<{ required: boolean; authenticated: boolean }>('/api/auth'),
  login: (password: string) => req<{ ok: boolean }>('/api/login', { method: 'POST', body: JSON.stringify({ password }) }),
  logout: () => req<{ ok: boolean }>('/api/logout', { method: 'POST' }),
  getProfile: () => req<{ profile: ProfileRow | null }>('/api/profile'),
  saveProfile: (body: Record<string, unknown>) =>
    req<{ profile: ProfileRow }>('/api/profile', { method: 'PUT', body: JSON.stringify(body) }),
  getExercises: (muscleGroup?: string) =>
    req<{ exercises: ExerciseRow[] }>(`/api/exercises${muscleGroup ? `?muscle_group=${muscleGroup}` : ''}`),
  getTodayWorkout: () => req<{ exercises: WorkoutEntry[] }>('/api/workouts/today'),
  logSet: (body: { date: string; exercise_id: string; set_index: number; weight_kg: number; reps: number; rir: number | null }) =>
    req<{ log: WorkoutLogRow }>('/api/workouts/logs', { method: 'POST', body: JSON.stringify(body) }),
  getLogs: (date: string) => req<{ logs: WorkoutLogRow[] }>(`/api/workouts/logs?date=${date}`),
  getAllLogs: () => req<{ logs: WorkoutLogRow[] }>('/api/workouts/logs'),
  getNutritionSummary: (date: string) => req<NutritionSummary>(`/api/nutrition/summary?date=${date}`),
  addNutritionLog: (body: { date: string; meal: string; name: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number }) =>
    req<{ log: NutritionLogRow }>('/api/nutrition/logs', { method: 'POST', body: JSON.stringify(body) }),
  deleteNutritionLog: (id: number) => req<{ ok: boolean }>(`/api/nutrition/logs/${id}`, { method: 'DELETE' }),
  getSchedule: () => req<ScheduleInfo>('/api/schedule'),
  saveScheduleDays: (weekdays: number[]) =>
    req<ScheduleInfo>('/api/schedule/days', { method: 'PUT', body: JSON.stringify({ weekdays }) }),
  moveTraining: (from: string, to: string) =>
    req<ScheduleInfo>('/api/schedule/move', { method: 'POST', body: JSON.stringify({ from, to }) }),
  deleteOverride: (date: string) => req<ScheduleInfo>(`/api/schedule/overrides/${date}`, { method: 'DELETE' }),
};
