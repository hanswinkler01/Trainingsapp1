export type Goal = 'muscle' | 'fat_loss' | 'general';
export type Experience = 'beginner' | 'intermediate' | 'advanced';
export type Location = 'home' | 'gym' | 'both';
export type Equipment =
  | 'bodyweight'
  | 'dumbbells'
  | 'barbell'
  | 'cable'
  | 'machine'
  | 'bench'
  | 'pullup_bar';

export interface Profile {
  goal: Goal;
  experience: Experience;
  daysPerWeek: number;
  minutesPerSession: number;
  location: Location;
  equipment: Equipment[];
  /** Muskelgruppen mit Beschwerden/Verletzungen — Übungen dafür werden gemieden. */
  painPoints: MuscleGroup[];
  createdAt: string;
}

export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'legs'
  | 'arms'
  | 'core'
  | 'cardio';

export interface Exercise {
  id: string;
  name: string;
  muscleGroups: MuscleGroup[];
  equipment: Equipment[];
  difficulty: Experience;
  note: string;
  /** Mehrgelenkige Grundübung (bleibt bei kurzen Einheiten erhalten). */
  compound?: boolean;
}

export interface PlanExercise {
  exerciseId: string;
  sets: number;
  targetReps: [number, number];
}

export type SplitDay = 'full_body' | 'upper' | 'lower' | 'push' | 'pull' | 'legs';

export interface PlanDay {
  /** 0 = Montag … 6 = Sonntag */
  weekday: number;
  label: string;
  split: SplitDay;
  exercises: PlanExercise[];
}

export interface Plan {
  createdAt: string;
  days: PlanDay[];
}

export interface SetLog {
  reps: number;
  weightKg: number;
  /** Reps in Reserve (0 = Muskelversagen). */
  rir?: number;
}

export interface CompletedWorkout {
  date: string; // ISO yyyy-mm-dd
  planDayIndex: number;
  sets: Record<string, SetLog[]>; // exerciseId -> Sätze
  durationMin: number;
  /** Readiness-Score 1–5, vor dem Workout angegeben (optional). */
  readiness?: number;
}

export interface Measurement {
  date: string;
  weightKg: number;
}

export interface AppState {
  version: 1;
  /** Manuelle Verschiebung: Datum -> Plan-Tag-Index, der stattdessen trainiert wird. */
  overrides: Record<string, number>;
  meals: Meal[];
  nutritionGoals: NutritionGoals;
  profile: Profile | null;
  plan: Plan | null;
  completed: CompletedWorkout[];
  measurements: Measurement[];
}

export interface Meal {
  id: string;
  date: string; // ISO yyyy-mm-dd
  name: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface NutritionGoals {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}
