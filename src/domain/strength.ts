import type { Equipment, MuscleGroup } from './types';

/**
 * Kraft- und Progressionsheuristiken, kalibriert an öffentlichen Daten:
 * - SisuLift-Analyse von 111.572 geloggten Sätzen (566 Lifters, anonymisiert):
 *   Bankdrücken median +4 % e1RM in 8 Wochen, Beine (Squat/Leg Press) +7–10 %.
 *   Kleinster sinnvoller Schritt: 2,5 kg (Langhantel), 1–2 kg (Kurzhantel).
 * - OpenPowerlifting (public domain) / Strength-Standards nach Körpergewicht:
 *   Bankdrücken Beginner 0,5×KG, Kniebeuge 0,75×KG, Kreuzheben 1,0×KG.
 * - Schoenfeld (2017) Meta-Analyse: 10–20 Sätze/Muskel/Woche als Wachstumsbereich.
 */

/** Epley-Formel: geschätztes 1RM aus einem Satz (nur valide bis ca. 12 Wdh). */
export function epleyOneRepMax(weightKg: number, reps: number): number {
  if (reps <= 0 || reps > 12) return weightKg;
  return weightKg * (1 + reps / 30);
}

export type Lift = 'bench' | 'squat' | 'deadlift';

export type StrengthLevel = 'beginner' | 'novice' | 'intermediate' | 'advanced' | 'elite';

/** Kraftstandards als Vielfaches des Körpergewichts (Männer; OpenPowerlifting-basiert). */
export const STRENGTH_STANDARDS: Record<Lift, Record<StrengthLevel, number>> = {
  bench: { beginner: 0.5, novice: 0.75, intermediate: 1.25, advanced: 1.75, elite: 2.0 },
  squat: { beginner: 0.75, novice: 1.0, intermediate: 1.75, advanced: 2.25, elite: 2.5 },
  deadlift: { beginner: 1.0, novice: 1.25, intermediate: 2.0, advanced: 2.5, elite: 3.0 },
};

const LEVEL_ORDER: StrengthLevel[] = ['beginner', 'novice', 'intermediate', 'advanced', 'elite'];

/** Schätzt das Kraftlevel anhand von e1RM und Körpergewicht. */
export function strengthLevelFor(lift: Lift, oneRepMaxKg: number, bodyweightKg: number): StrengthLevel {
  if (bodyweightKg <= 0) return 'beginner';
  const ratio = oneRepMaxKg / bodyweightKg;
  const standards = STRENGTH_STANDARDS[lift];
  let level: StrengthLevel = 'beginner';
  for (const l of LEVEL_ORDER) {
    if (ratio >= standards[l]) level = l;
  }
  return level;
}

/**
 * Progressions-Schrittweite in kg, datenbasiert:
 * Langhantel 2,5 kg, Kurzhantel/Körpergewicht 1 kg; Beinübungen etwa doppelt so schnell.
 */
export function progressionStepKg(muscleGroups: MuscleGroup[], equipment: Equipment[]): number {
  const isLegs = muscleGroups.includes('legs');
  const isBarbell = equipment.includes('barbell');
  const base = isBarbell ? 2.5 : 1;
  return isLegs ? base * 2 : base;
}

export interface OplPercentiles {
  [lift: string]: { [bodyweightBucket: string]: { n: number; p50: number; p75: number; p90: number } };
}

/** Perzentil des e1RM innerhalb der Körpergewichts-Klasse (OpenPowerlifting-Daten). */
export function percentileOf(lift: Lift, oneRepMaxKg: number, bodyweightKg: number, table: OplPercentiles | null): number | null {
  if (!table) return null;
  const liftKey = lift === 'bench' ? 'Bench' : lift === 'squat' ? 'Squat' : 'Deadlift';
  const buckets = table[liftKey];
  if (!buckets || bodyweightKg <= 0) return null;
  const bucket = String(Math.floor(bodyweightKg / 10) * 10);
  const entry = buckets[bucket] ?? buckets[String(Math.floor(bodyweightKg / 10) * 10 - 10)];
  if (!entry) return null;
  if (oneRepMaxKg >= entry.p90) return 90;
  if (oneRepMaxKg >= entry.p75) return 75;
  if (oneRepMaxKg >= entry.p50) return 50;
  return 25;
}
