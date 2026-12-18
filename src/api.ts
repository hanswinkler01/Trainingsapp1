/**
 * src/api.ts — Typed API-Client für die Fitness-API.
 *
 * Basis-URL:
 * - Browser/PWA + Dev: relativ `/api` (Vite-Proxy bzw. Express serviert beides auf einer Origin)
 * - Capacitor-APK (native): absolute PROD-URL — das WebView serviert nur die gebündelten
 *   statischen Dateien (https://localhost), dort gibt es KEIN /api. Ohne diese Umleitung
 *   hängt der erste Request (/api/auth/me) und die App bleibt auf „Lade…" stehen.
 *
 * Auth (Multi-User): JWT-Bearer-Token liegt in localStorage (traningsapp_token) und wird
 * bei jedem Request als `Authorization: Bearer <token>` mitgeschickt.
 */

import { Capacitor } from '@capacitor/core';

const TOKEN_KEY = 'traningsapp_token';

/** API-Basis: native App -> Prod-Backend, sonst relativ (gleiche Origin). */
export const API_BASE: string =
  (import.meta.env.VITE_API_BASE as string | undefined) ??
  (Capacitor.isNativePlatform() ? 'https://fitness.einfach-vorgekocht.de' : '');

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface User {
  id: number;
  email: string;
  name: string;
  isDeveloper: boolean;
  createdAt: string;
}

export interface ProfileRow {
  id: number;
  user_id: number;
  meso_cycle_index: number;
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
  /** V2a: sekundär angesprochene Muskelgruppe (für Austauschübungen) */
  muscle_secondary?: string | null;
  category: 'compound' | 'isolation';
  /** V3: kraft | cardio | mobility (Spec §3) */
  kategorie?: string;
  equipment: string;
  default_sets: number;
  target_reps: string;
  target_rir: number;
  cue: string;
}

/** Anleitung zu einer Übung (Quelle: Wikipedia, CC BY-SA — siehe source/license). */
export interface ExerciseDetails {
  exercise_id: string;
  muscle_primary: string;
  howto: string;
  tips: string;
  source: string;
  license: string;
}

/** Aus einem Trainingstag entfernte Übung (nicht aus der DB). */
export interface DropRow {
  date: string;
  exercise_id: string;
  name: string;
}

/** Übungs-Tausch an einem Tag (from -> to). */
export interface SwapRow {
  date: string;
  from_exercise: string;
  to_exercise: string;
  from_name: string;
  to_name: string;
}

/** Übung + heutige Empfehlung (T6) + letzter Log-Satz. swappedFrom = weggetauschte Übung. */
export interface WorkoutEntry extends ExerciseRow {
  swappedFrom?: string | null;
  /** Effektive Satzzahl (Deload-Woche × volume_factor, Pain-Guardrail × 0,5) — UI nutzt sets ?? default_sets. */
  sets?: number;
  /** V3: geplante Cardio-Einheit (Minuten / Ziel-HF) — nur bei kategorie 'cardio'. */
  dauer_min?: number | null;
  hf_ziel?: number | null;
  rec: {
    weightKg: number | null;
    baseWeightKg: number | null;
    deltaKg: number;
    action: 'increase' | 'decrease' | 'hold';
    note: string;
  } | null;
  last: { weight_kg: number; reps: number; rir: number | null; date: string; set_index: number } | null;
}

/** Tagesplan-Antwort: enthält zusätzlich Wochen-Phase (aufbau|deload) + Volumenfaktor + Pain-Locks. */
export interface DayPlanResponse {
  date: string;
  label: string;
  isTrainingDay: boolean;
  exercises: WorkoutEntry[];
  swaps: SwapRow[];
  drops: DropRow[];
  /** V2a: ad-hoc zum Tag hinzugefügte Übungen (workout_adds). */
  adds?: DropRow[];
  phase?: 'aufbau' | 'deload';
  volumeFactor?: number;
  lockedIds?: string[];
}

/** Double Progression nach einem Satz-Log (Spec §5.1 + Guardrails §5.4). */
export interface ProgressionResult {
  action: 'progress' | 'hold' | 'blocked';
  gewichtNeu: number;
  wdhNeu: number;
  reasons: string[];
}

/** body_metrics-Zeile (Spec §3; V1 manuell, V2 via Health Connect). */
export interface BodyMetricRow {
  id: number;
  user_id: number;
  date: string;
  schlaf_h: number | null;
  hrv_ms: number | null;
  schritte: number | null;
  gewicht_kg: number | null;
  muskelkater: number | null;
  quelle: 'app' | 'watch';
  created_at: string;
}

export interface UserParamsRow {
  user_id: number;
  progressionsrate: number;
  acwr_hoch: number;
  rpe_limit: number;
  updated_at: string;
}

export interface PlanWeekRow {
  id: number;
  user_id: number;
  week_start: string;
  woche: number;
  phase: 'aufbau' | 'deload';
  volume_factor: number;
  acwr: number | null;
  reasons: string;
  decision: string;
  status: string;
  created_at: string;
}

export interface WeekDecision {
  woche: number;
  phase: 'aufbau' | 'deload';
  volumeFactor: number;
  /** V2: typ-getrennte Deload-Faktoren — Kraft × kraftFactor, Cardio-Dauer × cardioDauerFactor. */
  kraftFactor: number;
  cardioDauerFactor: number;
  /** V2: Mobility-Dauer in der Deload-Woche bei Kater-Ø > 2 (sonst null = konstant). */
  mobilityDauerMin: number | null;
  /** V2: +5 min alle 2 Wochen bei ACWR < 1,0 (nur Aufbau) — wird als dauerBonusMin akkumuliert. */
  dauerProgressionMin: number;
  dauerBonusMin?: number;
  acwr: number | null;
  acute: number;
  chronic: number;
  rpeAvg: number | null;
  schlafAvg: number | null;
  katerAvg: number | null;
  reasons: string[];
  progressed: boolean;
  paramsNeu: { progressionsrate: number; acwr_hoch: number; rpe_limit: number };
}

export interface AdaptationStatus {
  today: string;
  weekStart: string;
  woche: number;
  acute: number;
  chronic: number;
  acwr: number | null;
  rpeAvg: number | null;
  schlafAvg: number | null;
  hrvAvg: number | null;
  schritteAvg: number | null;
  katerAvg: number | null;
  zieleZweiWochenErreicht: boolean;
  params: UserParamsRow;
  guard: { allow: boolean; reasons: string[] };
  currentWeek: PlanWeekRow | null;
  preview: WeekDecision;
  locks: ExerciseLockRow[];
  bodyToday: BodyMetricRow | null;
  /** V2: Cardio-TRIMP der letzten 7 Tage + HF-Zonen (aus dem Profil). */
  cardio7d: { sessions: number; trimp: number };
  /** V2a: Mobility der letzten 7 Tage (Sessions, Minuten, Load = dauer_min × 2). */
  mobility7d: { sessions: number; min: number; load: number };
  hf: { rest: number; max: number };
}

/** Cardio-Session (V2: Quelle Watch via Health Connect oder manuell; V2a: + Gefühl 1–5). */
export interface CardioLogRow {
  id: number;
  user_id: number;
  date: string;
  dauer_min: number;
  hf_avg: number | null;
  gefuehl: number | null;
  quelle: 'app' | 'watch';
  created_at: string;
}

/** Mobility-Session (V2a: manuelles Logging Dauer + Kater 0–3; Load = dauer_min × 2). */
export interface MobilityLogRow {
  id: number;
  user_id: number;
  date: string;
  exercise_id: string | null;
  exercise_name?: string | null;
  dauer_min: number;
  kater: number | null;
  quelle: 'app' | 'watch';
  created_at: string;
}

/** V3 Lern-Historie: eine Zeile pro entschiedenener Woche (Spec §5.3). */
export interface LearningHistoryEntry {
  weekStart: string;
  woche: number;
  phase: string;
  volumeFactor: number;
  acwr: number | null;
  rpeAvg: number | null;
  schlafAvg: number | null;
  katerAvg: number | null;
  zieleErreicht: boolean;
  progressed: boolean;
  reasons: string[];
}

export interface LearningResponse {
  history: LearningHistoryEntry[];
  params: UserParamsRow;
  learnedPreview: { progressionsrate: number; acwr_hoch: number; rpe_limit: number };
}

/** V3: per-Muskelgruppen-Lernen (eine Zeile pro Muskelgruppe mit Sätzen im 28d-Fenster). */
export interface MuscleLearningGroup {
  muscle_group: string;
  sets: number;
  successRatio: number | null;
  avgRir: number | null;
  storedRate: number | null;
  learnedRate: number;
  changed: boolean;
}

export interface MuscleLearningResponse {
  window: { from: string; to: string };
  baseRate: number;
  groups: MuscleLearningGroup[];
}

/** V3 Gamification: Level/XP + Badges. */
export interface GamificationBadge {
  id: string;
  label: string;
  desc: string;
  target: number;
  cur: number;
  earned: boolean;
  progress: [number, number];
}

export interface Gamification {
  xp: number;
  level: number;
  levelBaseXp: number;
  nextLevelXp: number;
  badges: GamificationBadge[];
  stats: { totalDates: number; totalSets: number; streak: number; bestE1rmKg: number };
}

export interface ExerciseLockRow {
  exercise_id: string;
  reason: string;
  created_at: string;
  name: string;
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

/** Fortschritts-Visualisierung (GET /api/workouts/progress). */
export interface ProgressWeek {
  weekStart: string;
  volume: number; // Σ Satz-Load (kg·Wdh·RPE/10 + TRIMP + Mobility)
  sets: number;
  avgRpe: number | null;
  acwr: number | null;
}
export interface E1rmSeries {
  exercise_id: string;
  name: string;
  points: { date: string; e1rm: number }[];
}
export interface Milestone {
  date: string;
  exercise_id: string;
  name: string;
  weight_kg: number;
  reps: number;
}
export interface ProgressResponse {
  weeks: ProgressWeek[];
  e1rm: E1rmSeries[];
  milestones: Milestone[];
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
export interface ScheduleExtraDay {
  date: string;
  weekday: number; // zusätzlicher Split an diesem Datum („nicht geschafft" → Folgetag)
}
export interface ScheduleInfo {
  days: ScheduleDay[];
  overrides: ScheduleOverride[];
  extraDays: ScheduleExtraDay[];
  planLabels: Record<number, string>; // Split-Label je Wochentag, z. B. {0: 'Push'}
  today: { date: string; weekday: number; isTrainingDay: boolean; label: string };
}

export interface EquipmentInfo {
  all: string[];
  selected: string[];
}

export interface WeightEntry {
  date: string; // yyyy-mm-dd
  weight_kg: number;
  created_at: string;
}

/** OpenPowerlifting-Perzentile (public/opl-percentiles.json): lift -> sex -> 10kg-Bucket -> {n, p50, p75, p90}. */
export interface OplPercentiles {
  [lift: string]: {
    [sex: string]: {
      [bucket: string]: { n: number; p50: number; p75: number; p90: number };
    };
  };
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, (body as { error?: string }).error ?? `API-Fehler ${res.status}`);
  }
  return body as T;
}

/** Heutiges Datum als ISO yyyy-mm-dd (lokale Zeit). */
export function todayISO(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export const api = {
  // --- Auth (Multi-User, JWT) ---
  register: (name: string, email: string, password: string, consent: boolean) =>
    req<{ token: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, consent }),
    }).then((d) => {
      setToken(d.token);
      return d;
    }),
  login: (email: string, password: string) =>
    req<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }).then((d) => {
      setToken(d.token);
      return d;
    }),
  me: () => req<{ user: User }>('/api/auth/me'),
  logout: () => {
    setToken(null);
  },
  deleteAccount: () => req<void>('/api/auth/me', { method: 'DELETE' }).then(() => setToken(null)),

  // --- Profil ---
  getProfile: () => req<{ profile: ProfileRow | null }>('/api/profile'),
  saveProfile: (body: Record<string, unknown>) =>
    req<{ profile: ProfileRow }>('/api/profile', { method: 'PUT', body: JSON.stringify(body) }),
  deleteProfile: () => req<{ ok: boolean }>('/api/profile', { method: 'DELETE' }), // Onboarding neu starten

  // --- Gewichts-Verlauf ---
  getWeight: () => req<{ entries: WeightEntry[] }>('/api/weight'),
  saveWeight: (weightKg: number, date?: string) =>
    req<{ entry: WeightEntry }>('/api/weight', {
      method: 'POST',
      body: JSON.stringify({ weight_kg: weightKg, ...(date ? { date } : {}) }),
    }),
  deleteWeight: (date: string) => req<{ ok: boolean }>(`/api/weight/${date}`, { method: 'DELETE' }),

  // --- Workouts / Ernährung / Schedule ---
  getExercises: (muscleGroup?: string) =>
    req<{ exercises: ExerciseRow[] }>(`/api/exercises${muscleGroup ? `?muscle_group=${muscleGroup}` : ''}`),
  getExercise: (id: string) => req<{ exercise: ExerciseRow; details: ExerciseDetails | null }>(`/api/exercises/${id}`),
  /** V2a: Online-Suche nach Übungsnamen (de.wikipedia.org OpenSearch) — liefert Seitentitel. */
  searchExercises: (q: string) => req<{ results: string[] }>(`/api/exercises/search?q=${encodeURIComponent(q)}`),
  /** V2a: eigene Übung anlegen (id 'custom_…') — landet automatisch im Plan-Pool + Alternativen. */
  createExercise: (body: {
    name: string;
    muscle_group: string;
    muscle_secondary?: string | null;
    equipment: string;
    category?: 'compound' | 'isolation';
    default_sets?: number;
    target_reps?: string;
    target_rir?: number;
    cue?: string;
  }) => req<{ exercise: ExerciseRow }>('/api/exercises', { method: 'POST', body: JSON.stringify(body) }),
  /** V2a: Übung ad hoc zum Trainingstag hinzufügen (workout_adds) — Antwort ist der neue Tagesplan. */
  addWorkoutAdd: (exercise: string, date?: string) =>
    req<DayPlanResponse>('/api/workouts/adds', { method: 'POST', body: JSON.stringify({ exercise, ...(date ? { date } : {}) }) }),
  removeWorkoutAdd: (exercise: string, date?: string) =>
    req<DayPlanResponse>(`/api/workouts/adds/${date ?? todayISO()}/${exercise}`, { method: 'DELETE' }),
  getTodayWorkout: () => req<DayPlanResponse>('/api/workouts/today'),
  getDayPlan: (date: string) => req<DayPlanResponse>(`/api/workouts/day/${date}`),
  /** Drag&Drop-Reihenfolge eines Tages speichern — Antwort ist der neu sortierte Tagesplan. */
  reorderDay: (date: string, order: string[]) =>
    req<DayPlanResponse>('/api/workouts/reorder', { method: 'POST', body: JSON.stringify({ date, order }) }),
  getSwaps: (date?: string) => req<{ swaps: SwapRow[] }>(`/api/workouts/swaps${date ? `?date=${date}` : ''}`),
  swapExercise: (from: string, to: string, date?: string) =>
    req<{ swaps: SwapRow[] }>('/api/workouts/swaps', {
      method: 'POST',
      body: JSON.stringify({ from, to, ...(date ? { date } : {}) }),
    }),
  unswap: (from: string, date?: string) =>
    req<{ swaps: SwapRow[] }>(`/api/workouts/swaps/${date ?? todayISO()}/${from}`, { method: 'DELETE' }),
  addDrop: (exercise: string, date?: string) =>
    req<{ drops: DropRow[] }>('/api/workouts/drops', {
      method: 'POST',
      body: JSON.stringify({ exercise, ...(date ? { date } : {}) }),
    }),
  removeDrop: (exercise: string, date?: string) =>
    req<{ drops: DropRow[] }>(`/api/workouts/drops/${date ?? todayISO()}/${exercise}`, { method: 'DELETE' }),
  getAlternatives: (exerciseId: string) => req<{ alternatives: ExerciseRow[] }>(`/api/exercises/${exerciseId}/alternatives`),
  getEquipment: () => req<EquipmentInfo>('/api/equipment'),
  saveEquipment: (equipment: string[]) =>
    req<EquipmentInfo>('/api/equipment', { method: 'PUT', body: JSON.stringify({ equipment }) }),
  saveGoal: (goal: string, mesoCycleIndex?: number) =>
    req<{ profile: ProfileRow }>('/api/profile/goal', {
      method: 'PUT',
      body: JSON.stringify({ goal, ...(mesoCycleIndex != null ? { mesoCycleIndex } : {}) }),
    }),
  logSet: (body: { date: string; exercise_id: string; set_index: number; weight_kg: number; reps: number; rir: number | null }) =>
    req<{ log: WorkoutLogRow; progression: ProgressionResult }>('/api/workouts/logs', { method: 'POST', body: JSON.stringify(body) }),
  /** Satz-Log löschen (Häkchen zurücknehmen) — Upsert macht POST idempotent, DELETE entfernt den Satz. */
  deleteLog: (id: number) => req<{ ok: boolean }>(`/api/workouts/logs/${id}`, { method: 'DELETE' }),
  getLogs: (date: string) => req<{ logs: WorkoutLogRow[] }>(`/api/workouts/logs?date=${date}`),
  /** Alle Trainingstage als reine Datumsliste (kompakt, ohne 200er-Limit) — für Streak/"abgeschlossen". */
  getLogDates: () => req<{ dates: string[] }>('/api/workouts/logs/dates'),
  /** Alle Logs (LIMIT 200, neueste zuerst) + totalDates = Gesamtzahl der Trainingstage. */
  getAllLogs: () => req<{ logs: WorkoutLogRow[]; totalDates: number }>('/api/workouts/logs'),
  /** Fortschritts-Charts: Wochen-KPIs + ACWR, e1RM-Verlauf pro Übung, Meilensteine. */
  getProgress: () => req<ProgressResponse>('/api/workouts/progress'),
  getNutritionSummary: (date: string) => req<NutritionSummary>(`/api/nutrition/summary?date=${date}`),
  addNutritionLog: (body: { date: string; meal: string; name: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number }) =>
    req<{ log: NutritionLogRow }>('/api/nutrition/logs', { method: 'POST', body: JSON.stringify(body) }),
  deleteNutritionLog: (id: number) => req<{ ok: boolean }>(`/api/nutrition/logs/${id}`, { method: 'DELETE' }),
  getSchedule: () => req<ScheduleInfo>('/api/schedule'),
  saveScheduleDays: (weekdays: number[]) =>
    req<ScheduleInfo>('/api/schedule/days', { method: 'PUT', body: JSON.stringify({ weekdays }) }),
  moveTraining: (from: string, to: string) =>
    req<ScheduleInfo>('/api/schedule/move', { method: 'POST', body: JSON.stringify({ from, to }) }),
  /** Tag „nicht geschafft": wird Ruhetag, sein Training landet zusätzlich am Folgetag. */
  missedDay: (date: string) =>
    req<ScheduleInfo>('/api/schedule/missed', { method: 'POST', body: JSON.stringify({ date }) }),
  deleteOverride: (date: string) => req<ScheduleInfo>(`/api/schedule/overrides/${date}`, { method: 'DELETE' }),

  // --- Recovery / Adaptation (Spec §5.2: body_metrics, ACWR, Wochen-Update) ---
  getBodyMetrics: () => req<{ entries: BodyMetricRow[] }>('/api/recovery/body-metrics'),
  saveBodyMetric: (body: {
    date?: string;
    schlaf_h?: number | null;
    hrv_ms?: number | null;
    schritte?: number | null;
    gewicht_kg?: number | null;
    muskelkater?: number | null;
    quelle?: 'app' | 'watch';
  }) => req<{ entry: BodyMetricRow }>('/api/recovery/body-metrics', { method: 'POST', body: JSON.stringify(body) }),
  deleteBodyMetric: (date: string) => req<{ ok: boolean }>(`/api/recovery/body-metrics/${date}`, { method: 'DELETE' }),
  getAdaptationStatus: () => req<AdaptationStatus>('/api/recovery/status'),
  runWeekUpdate: () =>
    req<{ week: PlanWeekRow; params: UserParamsRow; decision: WeekDecision; alreadyApplied: boolean }>('/api/recovery/week-update', {
      method: 'POST',
      body: '{}',
    }),
  getLocks: () => req<{ locks: ExerciseLockRow[] }>('/api/recovery/locks'),
  addLock: (exerciseId: string, reason?: string) =>
    req<{ locks: ExerciseLockRow[] }>('/api/recovery/locks', {
      method: 'POST',
      body: JSON.stringify({ exercise_id: exerciseId, ...(reason ? { reason } : {}) }),
    }),
  removeLock: (exerciseId: string) => req<{ ok: boolean }>(`/api/recovery/locks/${exerciseId}`, { method: 'DELETE' }),

  // --- V2: Watch-Sync (Health Connect) + Cardio-Logs ---
  syncWatch: (payload: { metrics: unknown[]; cardio: unknown[] }) =>
    req<{ ok: boolean; metrics: number; cardio: number; trimpTotal: number }>('/api/recovery/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getCardio: () => req<{ entries: CardioLogRow[] }>('/api/recovery/cardio'),
  /** Manuelle Cardio-Session (Fallback / geplante Cardio-Einheit aus dem Plan, quelle 'app') — V2a: + gefuehl 1–5. */
  addCardio: (body: { date?: string; dauer_min: number; hf_avg?: number | null; gefuehl?: number | null }) =>
    req<{ entry: CardioLogRow }>('/api/recovery/cardio', { method: 'POST', body: JSON.stringify(body) }),
  deleteCardio: (id: number) => req<{ ok: boolean }>(`/api/recovery/cardio/${id}`, { method: 'DELETE' }),
  /** V2a: Mobility-Sessions (manuelles Logging Dauer + Kater 0–3; Load = dauer_min × 2 in dailyLoads). */
  getMobility: () => req<{ entries: MobilityLogRow[] }>('/api/recovery/mobility'),
  addMobility: (body: { date?: string; exercise_id?: string | null; dauer_min: number; kater?: number | null }) =>
    req<{ entry: MobilityLogRow }>('/api/recovery/mobility', { method: 'POST', body: JSON.stringify(body) }),
  deleteMobility: (id: number) => req<{ ok: boolean }>(`/api/recovery/mobility/${id}`, { method: 'DELETE' }),
  /** V3: Lern-Historie der letzten 8 Wochen + gelernte user_params (Spec §5.3). */
  getLearning: () => req<LearningResponse>('/api/recovery/learning'),
  /** V3: per-Muskelgruppen-Lernen — Zielerreichung 28d + gelernte Rate pro Muskelgruppe. */
  getMuscleLearning: () => req<MuscleLearningResponse>('/api/recovery/muscle-learning'),
  /** V3: Gamification — Level, XP, Badges. */
  getGamification: () => req<Gamification>('/api/recovery/gamification'),
};
