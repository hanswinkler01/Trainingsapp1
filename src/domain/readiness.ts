import { EXERCISES } from './exercises';
import type { PlanDay, PlanExercise } from './types';

/**
 * Readiness-basierte Autoregulation (Pre-Workout-Körpergefühl).
 * Evidenz: Helms et al., J Hum Kinet (PubMed 33312273) — Autoregulation per
 * Readiness/Recovery: „push hard on good days and pull back when readiness is low"
 * (RIR/RPE-basiert). HRV/Wellness-Studien (Sports Med 2024) stützen den Zusammenhang
 * von subjektivem Befinden und Leistungsfähigkeit.
 */

export interface ReadinessInput {
  /** Schlafqualität 1–5 */
  schlaf: number;
  /** Energie 1–5 */
  energie: number;
  /** Stimmung/Motivation 1–5 */
  stimmung: number;
}

/** Readiness-Score 1–5 (Mittelwert der drei Dimensionen). */
export function readinessScore(input: ReadinessInput): number {
  const clamp = (v: number) => Math.min(5, Math.max(1, v));
  return Math.round(((clamp(input.schlaf) + clamp(input.energie) + clamp(input.stimmung)) / 3) * 10) / 10;
}

/** Intensitätsfaktor aus dem Readiness-Score. Gute Tage dürfen härter, schlechte werden gedrosselt. */
export function intensityFactor(score: number): number {
  if (score >= 4.5) return 1.05;
  if (score >= 3.5) return 1.0;
  if (score >= 2.5) return 0.95;
  if (score >= 1.5) return 0.85;
  return 0.75;
}

export function readinessLabel(score: number): string {
  if (score >= 4.5) return 'Topform';
  if (score >= 3.5) return 'Gut';
  if (score >= 2.5) return 'Geht so';
  if (score >= 1.5) return 'Mau — leicht trainieren';
  return 'Eher Ruhetag';
}

export interface AdjustedExercise {
  pe: PlanExercise;
  sets: number;
  targetReps: [number, number];
}

/**
 * Passt einen Plan-Tag an die Tagesform an:
 * Sätze werden skaliert (mind. 2), bei niedriger Readiness sinkt das Wdh-Ziel (≈ +1–2 RIR).
 */
export function adjustDayForReadiness(day: PlanDay, score: number): AdjustedExercise[] {
  const factor = intensityFactor(score);
  return day.exercises.map((pe) => {
    const sets = Math.max(2, Math.round(pe.sets * factor));
    const shift = factor < 1 ? -1 : factor > 1 ? 0 : 0;
    return {
      pe,
      sets,
      targetReps: [Math.max(5, pe.targetReps[0] + shift), pe.targetReps[1] + shift] as [number, number],
    };
  });
}

export interface CheckinInput {
  /** Verfügbare Zeit in Minuten (15–90). */
  zeitMin: number;
  /** Energie-Level 1–5. */
  energie: number;
}

/**
 * Live-Anpassung der Übungsliste an den Pre-Workout-Check-in:
 * - Zeit <= 30 Min: nur Grundübungen (compound), max. 3
 * - Energie <= 2: bei jeder Übung 1 Satz weniger (mind. 1)
 */
export function adjustDayForCheckin(day: PlanDay, checkin: CheckinInput): AdjustedExercise[] {
  let list = day.exercises;
  if (checkin.zeitMin <= 30) {
    const compound = list.filter((pe) => EXERCISES.find((e) => e.id === pe.exerciseId)?.compound === true);
    list = (compound.length > 0 ? compound : list).slice(0, 3);
  }
  const energieLow = checkin.energie <= 2;
  return list.map((pe) => ({
    pe,
    sets: energieLow ? Math.max(1, pe.sets - 1) : pe.sets,
    targetReps: pe.targetReps,
  }));
}
