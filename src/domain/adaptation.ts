import { EXERCISES } from './exercises';
import { progressionStepKg } from './strength';
import type { CompletedWorkout, Plan, PlanDay, PlanExercise, SetLog } from './types';

export type AdjustmentKind = 'increase' | 'decrease' | 'maintain';

export interface ExerciseAdjustment {
  exerciseId: string;
  kind: AdjustmentKind;
  /** Empfohlene Gewichtssteigerung in kg (nur bei increase). */
  suggestedWeightKg: number;
  note: string;
}

/** Gewichtsschritt für progressive Überlastung (Fallback, datenbasiert siehe strength.ts). */
export const PROGRESSION_STEP_KG = 2.5;
/** Anteil erreichter Wdh, ab dem gesteigert wird (alle Sätze am oberen Ziel). */
const INCREASE_THRESHOLD = 1.0;
/** Anteil erreichter Wdh, unter dem reduziert wird. */
const DECREASE_THRESHOLD = 0.8;

interface ExercisePerformance {
  setsLogged: number;
  avgReps: number;
  maxWeightKg: number;
  sessions: number;
}

/** Aggregiert die Leistung pro Übung über alle abgeschlossenen Workouts. */
export function performanceByExercise(completed: CompletedWorkout[]): Map<string, ExercisePerformance> {
  const map = new Map<string, ExercisePerformance>();
  for (const workout of completed) {
    for (const [exerciseId, sets] of Object.entries(workout.sets)) {
      if (sets.length === 0) continue;
      const current = map.get(exerciseId) ?? { setsLogged: 0, avgReps: 0, maxWeightKg: 0, sessions: 0 };
      const repsSum = sets.reduce((sum, s) => sum + s.reps, 0);
      const totalSets = current.setsLogged + sets.length;
      current.avgReps = (current.avgReps * current.setsLogged + repsSum) / totalSets;
      current.setsLogged = totalSets;
      current.maxWeightKg = Math.max(current.maxWeightKg, ...sets.map((s) => s.weightKg));
      current.sessions += 1;
      map.set(exerciseId, current);
    }
  }
  return map;
}

/** Bewusst nur die letzte Session pro Übung betrachten — der Plan reagiert auf den jüngsten Stand. */
export function lastPerformanceByExercise(completed: CompletedWorkout[]): Map<string, ExercisePerformance> {
  const sorted = [...completed].sort((a, b) => a.date.localeCompare(b.date));
  const last = sorted[sorted.length - 1];
  return last ? performanceByExercise([last]) : new Map();
}

/** Leitet aus der letzten Session eine Empfehlung pro Plan-Übung ab. */
export function recommendForExercise(
  pe: PlanExercise,
  perf: ExercisePerformance | undefined,
  stepKg: number = PROGRESSION_STEP_KG,
): ExerciseAdjustment {
  if (!perf || perf.setsLogged === 0) {
    return {
      exerciseId: pe.exerciseId,
      kind: 'maintain',
      suggestedWeightKg: 0,
      note: 'Noch keine Daten — beim nächsten Training loggen.',
    };
  }
  const ratio = perf.avgReps / pe.targetReps[1];
  if (ratio >= INCREASE_THRESHOLD) {
    return {
      exerciseId: pe.exerciseId,
      kind: 'increase',
      suggestedWeightKg: stepKg,
      note: `Alle Sätze im Ziel erreicht — ${stepKg} kg mehr empfohlen.`,
    };
  }
  if (ratio < DECREASE_THRESHOLD * (pe.targetReps[0] / pe.targetReps[1])) {
    return {
      exerciseId: pe.exerciseId,
      kind: 'decrease',
      suggestedWeightKg: stepKg,
      note: `Ziel-Wdh nicht erreicht — ${stepKg} kg weniger oder Satzpause verlängern.`,
    };
  }
  return {
    exerciseId: pe.exerciseId,
    kind: 'maintain',
    suggestedWeightKg: 0,
    note: 'Solides Niveau — Pensum beibehalten.',
  };
}

/** Empfehlungen für einen ganzen Plan-Tag. */
export function recommendForDay(day: PlanDay, completed: CompletedWorkout[]): ExerciseAdjustment[] {
  const perf = lastPerformanceByExercise(completed);
  return day.exercises.map((pe) => {
    const ex = EXERCISES.find((e) => e.id === pe.exerciseId);
    const step = ex ? progressionStepKg(ex.muscleGroups, ex.equipment) : PROGRESSION_STEP_KG;
    return recommendForExercise(pe, perf.get(pe.exerciseId), step);
  });
}

/** Zählt, wie viele Workouts bereits geloggt sind (Reifegrad des Algorithmus). */
export function adaptationMaturity(completed: CompletedWorkout[]): number {
  return new Set(completed.map((w) => w.date)).size;
}

/** Wendet Empfehlungen auf einen Plan an: Gewicht wird im Plan nicht gespeichert,
 *  aber die Ziel-Wdh bleibt; hier liefern wir die modifizierte Sicht für die Anzeige. */
export function adaptPlan(plan: Plan, completed: CompletedWorkout[]): Plan {
  // aktuell: Plan bleibt strukturell stabil, Empfehlungen werden nur angezeigt
  return plan;
}

export type WeightSuggestion = 'increase' | 'keep';

export interface NextWeight {
  kind: WeightSuggestion;
  deltaKg: number;
  note: string;
}

/**
 * Sofortige Satz-Reaktion (Live):
 * - alle Sätze mit Ziel-Wdh UND RIR >= 2 geschafft -> +2,5 kg fürs nächste Mal
 * - sonst (weniger Wdh geschafft) -> Gewicht beibehalten
 */
export function nextWeightSuggestion(sets: SetLog[], targetReps: [number, number]): NextWeight | null {
  if (sets.length === 0) return null;
  const allTargetWithRir = sets.every((s) => s.reps >= targetReps[1] && (s.rir ?? 0) >= 2);
  if (allTargetWithRir) {
    return { kind: 'increase', deltaKg: PROGRESSION_STEP_KG, note: `Alle Sätze im Ziel mit RIR ≥ 2 — nächstes Mal +${PROGRESSION_STEP_KG} kg.` };
  }
  return { kind: 'keep', deltaKg: 0, note: 'Weniger Wdh geschafft — Gewicht beibehalten.' };
}
