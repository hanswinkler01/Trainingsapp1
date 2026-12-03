import { describe, expect, it } from 'vitest';
import {
  PROGRESSION_STEP_KG,
  adaptationMaturity,
  lastPerformanceByExercise,
  performanceByExercise,
  recommendForDay,
  recommendForExercise,
} from '../src/domain/adaptation';
import { generatePlan } from '../src/domain/planGenerator';
import type { CompletedWorkout, PlanExercise, Profile } from '../src/domain/types';

const pe: PlanExercise = { exerciseId: 'db_press', sets: 3, targetReps: [8, 12] };

function workoutWith(exerciseId: string, sets: { reps: number; weightKg: number }[], date = '2026-01-05'): CompletedWorkout {
  return { date, planDayIndex: 0, sets: { [exerciseId]: sets }, durationMin: 45 };
}

describe('performanceByExercise', () => {
  it('mittelt Wdh über alle Sätze und Sessions', () => {
    const perf = performanceByExercise([
      workoutWith('db_press', [
        { reps: 12, weightKg: 20 },
        { reps: 10, weightKg: 20 },
      ]),
      workoutWith('db_press', [{ reps: 8, weightKg: 22.5 }], '2026-01-08'),
    ]);
    const p = perf.get('db_press');
    expect(p?.setsLogged).toBe(3);
    expect(p?.avgReps).toBeCloseTo(10);
    expect(p?.maxWeightKg).toBe(22.5);
    expect(p?.sessions).toBe(2);
  });
});

describe('recommendForExercise', () => {
  it('empfiehlt Steigerung, wenn alle Wdh am oberen Ziel', () => {
    const rec = recommendForExercise(pe, { setsLogged: 3, avgReps: 12, maxWeightKg: 20, sessions: 1 });
    expect(rec.kind).toBe('increase');
    expect(rec.suggestedWeightKg).toBe(PROGRESSION_STEP_KG);
  });
  it('empfiehlt Reduktion, wenn deutlich unter Ziel', () => {
    const rec = recommendForExercise(pe, { setsLogged: 3, avgReps: 6, maxWeightKg: 30, sessions: 1 });
    expect(rec.kind).toBe('decrease');
  });
  it('hält das Pensum in der Mitte', () => {
    const rec = recommendForExercise(pe, { setsLogged: 3, avgReps: 10, maxWeightKg: 20, sessions: 1 });
    expect(rec.kind).toBe('maintain');
  });
  it('meldet fehlende Daten', () => {
    expect(recommendForExercise(pe, undefined).kind).toBe('maintain');
  });
});

describe('recommendForDay', () => {
  it('bewertet nur die letzte Session', () => {
    const profile: Profile = {
      goal: 'muscle',
      experience: 'intermediate',
      daysPerWeek: 3,
      minutesPerSession: 45,
      location: 'gym',
      equipment: ['bodyweight', 'dumbbells', 'barbell', 'cable', 'machine', 'bench', 'pullup_bar'],
      painPoints: [],
  createdAt: '2026-01-01T00:00:00.000Z',
    };
    const plan = generatePlan(profile);
    const day = plan.days[0];
    if (!day) throw new Error('Plan-Tag fehlt');
    const first = day.exercises[0];
    if (!first) throw new Error('Übung fehlt');
    const completed = [
      workoutWith(first.exerciseId, Array.from({ length: first.sets }, () => ({ reps: 5, weightKg: 40 })), '2026-01-01'),
      workoutWith(first.exerciseId, Array.from({ length: first.sets }, () => ({ reps: first.targetReps[1], weightKg: 20 })), '2026-01-05'),
    ];
    const recs = recommendForDay(day, completed);
    const rec = recs.find((r) => r.exerciseId === first.exerciseId);
    // letzte Session war am Ziel → increase, obwohl die ältere schlecht war
    expect(rec?.kind).toBe('increase');
    expect(lastPerformanceByExercise(completed).get(first.exerciseId)?.avgReps).toBe(first.targetReps[1]);
  });
});

describe('adaptationMaturity', () => {
  it('zählt eindeutige Trainingstage', () => {
    expect(adaptationMaturity([workoutWith('a', []), workoutWith('b', [], '2026-01-05')])).toBe(1);
    expect(adaptationMaturity([workoutWith('a', [], '2026-01-05'), workoutWith('b', [], '2026-01-06')])).toBe(2);
  });
});
