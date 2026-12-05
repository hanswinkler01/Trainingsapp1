import { describe, expect, it } from 'vitest';
import { nextWeightSuggestion } from '../src/domain/adaptation';
import { adjustDayForCheckin } from '../src/domain/readiness';
import { isOverGoal, mealsOfDay, remainingGoals, sumMeals, DEFAULT_NUTRITION_GOALS } from '../src/domain/nutrition';
import { generatePlan } from '../src/domain/planGenerator';
import { EXERCISES } from '../src/domain/exercises';
import type { Meal, Profile } from '../src/domain/types';

const profile: Profile = {
  goal: 'muscle', experience: 'intermediate', daysPerWeek: 3, minutesPerSession: 45,
  location: 'gym', equipment: ['bodyweight', 'dumbbells', 'barbell', 'bench', 'cable', 'machine', 'pullup_bar'],
  painPoints: [], createdAt: '2026-01-01T00:00:00.000Z',
};

describe('nextWeightSuggestion (Satz-Reaktion)', () => {
  const target: [number, number] = [8, 12];
  it('+2,5 kg wenn alle Sätze Ziel-Wdh mit RIR >= 2', () => {
    const r = nextWeightSuggestion(
      [{ reps: 12, weightKg: 60, rir: 2 }, { reps: 12, weightKg: 60, rir: 3 }],
      target,
    );
    expect(r?.kind).toBe('increase');
    expect(r?.deltaKg).toBe(2.5);
  });
  it('behält Gewicht, wenn RIR < 2', () => {
    const r = nextWeightSuggestion([{ reps: 12, weightKg: 60, rir: 0 }], target);
    expect(r?.kind).toBe('keep');
  });
  it('behält Gewicht bei weniger Wdh', () => {
    const r = nextWeightSuggestion([{ reps: 6, weightKg: 60, rir: 2 }], target);
    expect(r?.kind).toBe('keep');
  });
  it('null bei keinen Sätzen', () => {
    expect(nextWeightSuggestion([], target)).toBeNull();
  });
});

describe('adjustDayForCheckin (Live-Anpassung)', () => {
  const plan = generatePlan(profile);
  const day = plan.days.find((d) => d.exercises.some((e) => EXERCISES.find((x) => x.id === e.exerciseId)?.compound))!;
  it('Zeit <= 30: nur Grundübungen, max 3', () => {
    const adj = adjustDayForCheckin(day, { zeitMin: 30, energie: 4 });
    expect(adj.length).toBeLessThanOrEqual(3);
    for (const a of adj) {
      expect(EXERCISES.find((e) => e.id === a.pe.exerciseId)?.compound).toBe(true);
    }
  });
  it('Energie <= 2: ein Satz weniger, mind. 1', () => {
    const adj = adjustDayForCheckin(day, { zeitMin: 60, energie: 2 });
    for (let i = 0; i < adj.length; i++) {
      expect(adj[i]!.sets).toBe(Math.max(1, day.exercises[i]!.sets - 1));
    }
  });
  it('bei 90 Min + Energie 5: unverändert', () => {
    const adj = adjustDayForCheckin(day, { zeitMin: 90, energie: 5 });
    expect(adj.length).toBe(day.exercises.length);
  });
});

describe('nutrition (sofortige Ziel-Abzüge)', () => {
  const meals: Meal[] = [
    { id: '1', date: '2026-12-04', name: 'Haferflocken', kcal: 400, proteinG: 13, carbsG: 66, fatG: 7 },
    { id: '2', date: '2026-12-04', name: 'Hähnchen', kcal: 300, proteinG: 60, carbsG: 0, fatG: 5 },
    { id: '3', date: '2026-12-03', name: 'Alt', kcal: 999, proteinG: 0, carbsG: 0, fatG: 0 },
  ];
  it('filtert nur heutige Mahlzeiten', () => {
    expect(mealsOfDay(meals, '2026-12-04')).toHaveLength(2);
  });
  it('zieht Makros vom Tagesziel ab', () => {
    const rem = remainingGoals(DEFAULT_NUTRITION_GOALS, mealsOfDay(meals, '2026-12-04'));
    expect(rem.kcal).toBe(2500 - 700);
    expect(rem.proteinG).toBe(150 - 73);
    expect(sumMeals(mealsOfDay(meals, '2026-12-04')).carbsG).toBe(66);
  });
  it('isOverGoal bei Überschreitung', () => {
    const big: Meal[] = [{ id: 'x', date: '2026-12-04', name: 'Feast', kcal: 3000, proteinG: 0, carbsG: 0, fatG: 0 }];
    expect(isOverGoal(DEFAULT_NUTRITION_GOALS, big)).toBe(true);
    expect(isOverGoal(DEFAULT_NUTRITION_GOALS, mealsOfDay(meals, '2026-12-04'))).toBe(false);
  });
});
