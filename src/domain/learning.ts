import { EXERCISES } from './exercises';
import { epleyOneRepMax } from './strength';
import type { CompletedWorkout, Plan, PlanDay, PlanExercise } from './types';

/**
 * Lernmodul: leitet aus dem gesamten Trainingsverlauf individuelle Muster ab.
 * Erklärbar regelbasiert — jede Empfehlung lässt sich auf Datenpunkte zurückführen.
 */

export interface DataPoint {
  date: string;
  /** Leistungs-Score: e1RM bei Gewicht > 0, sonst beste Wdh-Zahl (Körpergewicht). */
  score: number;
  maxWeightKg: number;
  avgReps: number;
}

export type Trend = 'improving' | 'plateau' | 'regressing' | 'insufficient_data';

export interface ExerciseLearning {
  exerciseId: string;
  points: DataPoint[];
  trend: Trend;
  /** Gelernte wöchentliche Steigerung des Scores (Least Squares über Sessions). */
  slopePerSession: number;
  /** Ø Wdh der letzten Sessions — Basis für personalisierte Ziel-Wdh. */
  recentAvgReps: number;
  recommendation: string;
}

/** Verlauf einer Übung über alle Workouts (chronologisch). */
export function historyFor(exerciseId: string, completed: CompletedWorkout[]): DataPoint[] {
  const points: DataPoint[] = [];
  for (const w of [...completed].sort((a, b) => a.date.localeCompare(b.date))) {
    const sets = w.sets[exerciseId];
    if (!sets || sets.length === 0) continue;
    const maxWeight = Math.max(...sets.map((s) => s.weightKg));
    const avgReps = sets.reduce((sum, s) => sum + s.reps, 0) / sets.length;
    const best = sets.reduce(
      (b, s) => Math.max(b, s.weightKg > 0 ? epleyOneRepMax(s.weightKg, s.reps) : s.reps),
      0,
    );
    points.push({ date: w.date, score: Math.round(best * 10) / 10, maxWeightKg: maxWeight, avgReps: Math.round(avgReps * 10) / 10 });
  }
  return points;
}

/** Steigung per Least Squares über die Session-Indizes (einfach, robust). */
export function slopePerSession(points: DataPoint[]): number {
  const n = points.length;
  if (n < 2) return 0;
  const xs = points.map((_, i) => i);
  const ys = points.map((p) => p.score);
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    const x = xs[i] ?? mx;
    const y = ys[i] ?? my;
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  }
  return den === 0 ? 0 : num / den;
}

/** Klassifiziert den Trend: improving / plateau / regressing. */
export function classifyTrend(points: DataPoint[], minSessions = 3): Trend {
  if (points.length < minSessions) return 'insufficient_data';
  const slope = slopePerSession(points);
  const last = points[points.length - 1]?.score ?? 0;
  const first = points[0]?.score ?? 0;
  const rel = first > 0 ? (last - first) / first : 0;
  if (slope > 0.5 && rel > 0.02) return 'improving';
  if (slope < -0.5 && rel < -0.02) return 'regressing';
  return 'plateau';
}

/** Personalisierte Ziel-Wdh: mittelt die tatsächlich erreichten Wdh der letzten 3 Sessions. */
export function personalTargetReps(pe: PlanExercise, completed: CompletedWorkout[]): [number, number] {
  const points = historyFor(pe.exerciseId, completed).slice(-3);
  if (points.length === 0) return pe.targetReps;
  const avg = points.reduce((sum, p) => sum + p.avgReps, 0) / points.length;
  const center = Math.round(avg);
  return [Math.max(pe.targetReps[0] - 2, center - 1), Math.max(center + 1, pe.targetReps[1])];
}

/** Findet eine Variations-Übung für dieselbe Muskelgruppe (bei Plateau). */
export function findVariation(exerciseId: string, excludeIds: string[]): string | null {
  const current = EXERCISES.find((e) => e.id === exerciseId);
  if (!current) return null;
  const candidate = EXERCISES.find(
    (e) => e.id !== exerciseId && !excludeIds.includes(e.id) && e.muscleGroups.some((m) => current.muscleGroups.includes(m)),
  );
  return candidate?.id ?? null;
}

export type Adjustment = 'increase' | 'deload' | 'vary' | 'keep';

export interface LearnedAdjustment {
  exerciseId: string;
  kind: Adjustment;
  note: string;
}

/** Lernt pro Plan-Übung und leitet eine Empfehlung ab. */
export function learnForExercise(pe: PlanExercise, completed: CompletedWorkout[], plan: Plan): LearnedAdjustment {
  const points = historyFor(pe.exerciseId, completed);
  const trend = classifyTrend(points);
  const exercise = EXERCISES.find((e) => e.id === pe.exerciseId);

  if (trend === 'insufficient_data') {
    return { exerciseId: pe.exerciseId, kind: 'keep', note: 'Sammle 3+ Sessions, dann lern ich dein Muster.' };
  }
  if (trend === 'regressing') {
    return {
      exerciseId: pe.exerciseId,
      kind: 'deload',
      note: `Score fällt seit ${points.length} Sessions — Deload: 10 % weniger Gewicht, 1 Satz weniger.`,
    };
  }
  if (trend === 'plateau') {
    const variation = findVariation(pe.exerciseId, plan.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)));
    return {
      exerciseId: pe.exerciseId,
      kind: variation ? 'vary' : 'deload',
      note: variation
        ? `Plateau seit ${points.length} Sessions — Variation: ${EXERCISES.find((e) => e.id === variation)?.name ?? variation}.`
        : `Plateau seit ${points.length} Sessions — kurz Deload, dann weiter.`,
    };
  }
  // improving: gelernte Schrittweite aus dem Trend, gedeckelt
  const slope = slopePerSession(points);
  const step = Math.min(5, Math.max(0.5, Math.round(slope * 2) / 2 || 2.5));
  return {
    exerciseId: pe.exerciseId,
    kind: 'increase',
    note: `Trend steigend (+${slope.toFixed(1)} Score/Session) — +${step} kg oder +1 Wdh empfohlen.`,
  };
}

/** Lernt über den ganzen Plan. */
export function learnForPlan(plan: Plan, completed: CompletedWorkout[]): LearnedAdjustment[] {
  const all = plan.days.flatMap((d) => d.exercises);
  return all.map((pe) => learnForExercise(pe, completed, plan));
}

/** Aggregierte Lern-Übersicht für die Coach-Ansicht. */
export function learningSummary(plan: Plan, completed: CompletedWorkout[]): ExerciseLearning[] {
  const all = plan.days.flatMap((d) => d.exercises);
  return all.map((pe) => {
    const points = historyFor(pe.exerciseId, completed);
    const rec = learnForExercise(pe, completed, plan);
    return {
      exerciseId: pe.exerciseId,
      points,
      trend: classifyTrend(points),
      slopePerSession: slopePerSession(points),
      recentAvgReps: points.length > 0 ? points[points.length - 1]?.avgReps ?? 0 : 0,
      recommendation: rec.note,
    };
  });
}
