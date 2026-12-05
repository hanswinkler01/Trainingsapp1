import { describe, expect, it } from 'vitest';
import { adjustDayForReadiness, intensityFactor, readinessLabel, readinessScore } from '../src/domain/readiness';
import { generatePlan } from '../src/domain/planGenerator';
import type { Profile } from '../src/domain/types';

const profile: Profile = {
  goal: 'muscle', experience: 'intermediate', daysPerWeek: 3, minutesPerSession: 45,
  location: 'gym', equipment: ['bodyweight', 'dumbbells', 'barbell', 'bench', 'cable', 'machine', 'pullup_bar'],
  painPoints: [], createdAt: '2026-01-01T00:00:00.000Z',
};

describe('readinessScore', () => {
  it('mittelt die drei Dimensionen', () => {
    expect(readinessScore({ schlaf: 5, energie: 4, stimmung: 3 })).toBeCloseTo(4);
  });
  it('clampt auf 1–5', () => {
    expect(readinessScore({ schlaf: 99, energie: 0, stimmung: -5 })).toBeCloseTo(2.3, 1);
  });
});

describe('intensityFactor', () => {
  it('gibt an guten Tagen mehr, an schlechten weniger', () => {
    expect(intensityFactor(5)).toBeGreaterThan(intensityFactor(3));
    expect(intensityFactor(3)).toBeGreaterThan(intensityFactor(1));
    expect(intensityFactor(1)).toBe(0.75);
  });
});

describe('readinessLabel', () => {
  it('ordnet Labels zu', () => {
    expect(readinessLabel(4.8)).toBe('Topform');
    expect(readinessLabel(1)).toBe('Eher Ruhetag');
  });
});

describe('adjustDayForReadiness', () => {
  it('skaliert Sätze und hält mindestens 2', () => {
    const plan = generatePlan(profile);
    const day = plan.days[0]!;
    const top = adjustDayForReadiness(day, 5);
    const low = adjustDayForReadiness(day, 1);
    for (let i = 0; i < day.exercises.length; i++) {
      const base = day.exercises[i]!.sets;
      expect(top[i]!.sets).toBeGreaterThanOrEqual(base);
      expect(low[i]!.sets).toBeLessThanOrEqual(base);
      expect(low[i]!.sets).toBeGreaterThanOrEqual(2);
    }
  });
  it('senkt bei niedriger Readiness das untere Wdh-Ziel', () => {
    const plan = generatePlan(profile);
    const day = plan.days[0]!;
    const low = adjustDayForReadiness(day, 1);
    expect(low[0]!.targetReps[0]).toBeLessThanOrEqual(day.exercises[0]!.targetReps[0]);
  });
});
