import type { CompletedWorkout } from './types';
import { toISODate, weekKeyOf } from './planGenerator';

export interface StatsSummary {
  totalWorkouts: number;
  currentStreak: number;
  bestStreak: number;
  workoutsThisWeek: number;
  totalMinutes: number;
  totalTonnageKg: number;
}

/** Tonnage einer Session: Summe aus Gewicht × Wdh über alle Sätze (kg). */
export function tonnageOf(workout: CompletedWorkout): number {
  return Object.values(workout.sets).reduce(
    (sum, sets) => sum + sets.reduce((s, set) => s + set.weightKg * set.reps, 0),
    0,
  );
}

/** Eindeutige, sortierte Liste der Trainingstage (ISO). */
export function workoutDates(completed: CompletedWorkout[]): string[] {
  return [...new Set(completed.map((w) => w.date))].sort();
}

/** Aktueller Streak: aufeinanderfolgende Trainingstage bis heute/gestern. */
export function currentStreak(dates: string[], today: Date = new Date()): number {
  const set = new Set(dates);
  let streak = 0;
  const cursor = new Date(today);
  // Heute oder gestern zählt als möglicher Start.
  if (!set.has(toISODate(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!set.has(toISODate(cursor))) return 0;
  }
  while (set.has(toISODate(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Längster Streak in der Historie. */
export function bestStreak(dates: string[]): number {
  if (dates.length === 0) return 0;
  let best = 1;
  let run = 1;
  for (let i = 1; i < dates.length; i++) {
    const prev = new Date(dates[i - 1] ?? '');
    const curr = new Date(dates[i] ?? '');
    const diffDays = Math.round((curr.getTime() - prev.getTime()) / 86_400_000);
    if (diffDays === 1) {
      run += 1;
      best = Math.max(best, run);
    } else {
      run = 1;
    }
  }
  return best;
}

export function summarize(completed: CompletedWorkout[], today: Date = new Date()): StatsSummary {
  const dates = workoutDates(completed);
  const thisWeek = weekKeyOf(today);
  return {
    totalWorkouts: dates.length,
    currentStreak: currentStreak(dates, today),
    bestStreak: bestStreak(dates),
    workoutsThisWeek: dates.filter((d) => weekKeyOf(new Date(d)) === thisWeek).length,
    totalMinutes: completed.reduce((sum, w) => sum + w.durationMin, 0),
    totalTonnageKg: Math.round(completed.reduce((sum, w) => sum + tonnageOf(w), 0)),
  };
}

/** Liefert die Tage eines Monats mit Markierung, an denen trainiert wurde. */
export function monthCalendar(year: number, month: number, dates: string[]): { date: string; trained: boolean; today: boolean }[] {
  const result: { date: string; trained: boolean; today: boolean }[] = [];
  const todayISO = toISODate(new Date());
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const set = new Set(dates);
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    result.push({ date: iso, trained: set.has(iso), today: iso === todayISO });
  }
  return result;
}
