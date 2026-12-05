import { describe, expect, it } from 'vitest';
import {
  classifyTrend,
  findVariation,
  historyFor,
  learnForPlan,
  learningSummary,
  personalTargetReps,
  slopePerSession,
  type DataPoint,
} from '../src/domain/learning';
import { generatePlan } from '../src/domain/planGenerator';
import type { CompletedWorkout, Profile } from '../src/domain/types';

const profile: Profile = {
  goal: 'muscle',
  experience: 'intermediate',
  daysPerWeek: 3,
  minutesPerSession: 45,
  location: 'gym',
  equipment: ['bodyweight', 'dumbbells', 'barbell', 'bench', 'cable', 'machine', 'pullup_bar'],
  painPoints: [],
  createdAt: '2026-01-01T00:00:00.000Z',
};

function w(date: string, exerciseId: string, sets: { reps: number; weightKg: number }[]): CompletedWorkout {
  return { date, planDayIndex: 0, sets: { [exerciseId]: sets }, durationMin: 45 };
}

function pts(scores: number[]): DataPoint[] {
  return scores.map((s, i) => ({ date: `2026-01-0${i + 1}`, score: s, maxWeightKg: s, avgReps: 10 }));
}

describe('slopePerSession / classifyTrend', () => {
  it('erkennt steigenden Trend', () => {
    expect(slopePerSession(pts([10, 12, 14, 16]))).toBeGreaterThan(1);
    expect(classifyTrend(pts([10, 12, 14, 16]))).toBe('improving');
  });
  it('erkennt Plateau', () => {
    expect(classifyTrend(pts([10, 10, 10, 10]))).toBe('plateau');
  });
  it('erkennt Regression', () => {
    expect(classifyTrend(pts([16, 14, 12, 10]))).toBe('regressing');
  });
  it('braucht mindestens 3 Sessions', () => {
    expect(classifyTrend(pts([10, 20]))).toBe('insufficient_data');
  });
});

describe('historyFor', () => {
  it('baut chronologischen Verlauf mit e1RM-Score', () => {
    const h = historyFor('barbell_bench', [w('2026-01-05', 'barbell_bench', [{ reps: 10, weightKg: 60 }]), w('2026-01-01', 'barbell_bench', [{ reps: 8, weightKg: 50 }])]);
    expect(h.map((p) => p.date)).toEqual(['2026-01-01', '2026-01-05']);
    expect(h[1]?.score).toBeCloseTo(80);
  });
  it('nutzt Wdh als Score bei Körpergewicht', () => {
    const h = historyFor('pullup', [w('2026-01-01', 'pullup', [{ reps: 5, weightKg: 0 }])]);
    expect(h[0]?.score).toBe(5);
  });
});

describe('personalTargetReps', () => {
  it('lernt Ziel-Wdh aus den letzten 3 Sessions', () => {
    const pe = { exerciseId: 'db_press', sets: 3, targetReps: [8, 12] as [number, number] };
    const completed = [
      w('2026-01-01', 'db_press', [{ reps: 10, weightKg: 20 }, { reps: 10, weightKg: 20 }]),
      w('2026-01-08', 'db_press', [{ reps: 11, weightKg: 20 }]),
      w('2026-01-15', 'db_press', [{ reps: 9, weightKg: 20 }]),
    ];
    const t = personalTargetReps(pe, completed);
    expect(t[0]).toBeLessThanOrEqual(10);
    expect(t[1]).toBeGreaterThanOrEqual(11);
  });
});

describe('findVariation', () => {
  it('findet Übung derselben Muskelgruppe', () => {
    const v = findVariation('barbell_bench', ['barbell_bench']);
    expect(v).toBeTruthy();
    expect(v).not.toBe('barbell_bench');
  });
});

describe('learnForPlan', () => {
  it('empfiehlt increase bei steigendem Trend, vary bei Plateau', () => {
    const plan = generatePlan(profile);
    const day = plan.days[0];
    const first = day?.exercises[0];
    if (!first) throw new Error('keine Übung');
    const id = first.exerciseId;
    const completed = [
      w('2026-01-01', id, [{ reps: 8, weightKg: 50 }]),
      w('2026-01-08', id, [{ reps: 8, weightKg: 60 }]),
      w('2026-01-15', id, [{ reps: 8, weightKg: 70 }]),
      w('2026-01-22', id, [{ reps: 9, weightKg: 80 }]),
    ];
    const recs = learnForPlan(plan, completed);
    const rec = recs.find((r) => r.exerciseId === id);
    expect(rec?.kind).toBe('increase');

    const plateau = [w('2026-01-01', id, [{ reps: 8, weightKg: 60 }]), w('2026-01-08', id, [{ reps: 8, weightKg: 60 }]), w('2026-01-15', id, [{ reps: 8, weightKg: 60 }])];
    const rec2 = learnForPlan(plan, plateau).find((r) => r.exerciseId === id);
    expect(['vary', 'deload']).toContain(rec2?.kind);
  });
});

describe('learningSummary', () => {
  it('liefert Trend + Punkte pro Plan-Übung', () => {
    const plan = generatePlan(profile);
    const summary = learningSummary(plan, []);
    expect(summary.length).toBeGreaterThan(0);
    expect(summary[0]?.trend).toBe('insufficient_data');
  });
});
