import { describe, expect, it } from 'vitest';
import {
  lastSetsForExercise,
  parseRepsRange,
  progressionStepKg,
  recommendForToday,
  recommendNextSet,
  roundToStep,
} from '../shared/algorithm.js';

// T3–T5: Satz-für-Satz-Reaktion — nächster Satz nach tatsächlicher Leistung (RIR/Wdh)
describe('recommendNextSet', () => {
  const planned = { weightKg: 60, repsPlanned: 10, rirPlanned: 2 };

  it('erhöht das Gewicht, wenn RIR höher als Ziel UND Wdh erreicht (step 2,5 kg barbell)', () => {
    const r = recommendNextSet(planned, { weightKg: 60, repsActual: 10, rirActual: 3 }, 2.5);
    expect(r.action).toBe('increase');
    expect(r.deltaKg).toBe(2.5);
    expect(r.weightKg).toBe(62.5);
  });

  it('senkt das Gewicht, wenn RIR niedriger als Ziel (zu hart)', () => {
    const r = recommendNextSet(planned, { weightKg: 60, repsActual: 10, rirActual: 1 }, 2.5);
    expect(r.action).toBe('decrease');
    expect(r.deltaKg).toBe(-2.5);
    expect(r.weightKg).toBe(57.5);
  });

  it('senkt das Gewicht, wenn Wdh unter Plan', () => {
    const r = recommendNextSet(planned, { weightKg: 60, repsActual: 7, rirActual: 2 }, 2.5);
    expect(r.action).toBe('decrease');
  });

  it('hält, wenn genau Ziel getroffen (RIR == Ziel, Wdh >= Plan)', () => {
    const r = recommendNextSet(planned, { weightKg: 60, repsActual: 10, rirActual: 2 }, 2.5);
    expect(r.action).toBe('hold');
    expect(r.deltaKg).toBe(0);
  });

  it('Körpergewichtsübung (step 0): passt Wdh statt Gewicht an (repsStepBodyweight = 2)', () => {
    const up = recommendNextSet(planned, { weightKg: 0, repsActual: 12, rirActual: 4 }, 0);
    expect(up.deltaKg).toBe(0);
    expect(up.repsPlanned).toBe(12); // 10 + 2
    const down = recommendNextSet(planned, { weightKg: 0, repsActual: 6, rirActual: 1 }, 0);
    expect(down.deltaKg).toBe(0);
    expect(down.repsPlanned).toBe(8); // 10 - 2
  });

  it('markiert ungenaue RIR-Eingabe (> 5)', () => {
    const r = recommendNextSet(planned, { weightKg: 60, repsActual: 10, rirActual: 6 }, 2.5);
    expect(r.ungenau).toBe(true);
  });

  it('nie unter MIN_WEIGHT_KG (0)', () => {
    const r = recommendNextSet({ weightKg: 2.5, repsPlanned: 8, rirPlanned: 2 }, { weightKg: 2.5, repsActual: 5, rirActual: 0 }, 2.5);
    expect(r.weightKg).toBeGreaterThanOrEqual(0);
  });
});

describe('progressionStepKg', () => {
  it('Beine doppelt so schnell (LEGS_STEP_MULTIPLIER = 2)', () => {
    expect(progressionStepKg('barbell', 'legs')).toBe(5);
    expect(progressionStepKg('barbell', 'chest')).toBe(2.5);
    expect(progressionStepKg('dumbbell', 'back')).toBe(2); // Alias dumbbell -> dumbbells
    expect(progressionStepKg('machine', 'legs')).toBe(2);
    expect(progressionStepKg('bodyweight', 'back')).toBe(0);
  });
});

// T6: Empfehlung fürs heutige Training aus den letzten Sätzen
describe('recommendForToday', () => {
  const ex = { target_reps: '8-12', target_rir: 2, equipment: 'barbell', muscle_group: 'chest' };

  it('erhöht, wenn alle Sätze über Ziel-Wdh bei Ziel-RIR', () => {
    const r = recommendForToday(ex, [
      { weight_kg: 60, reps: 13, rir: 2 },
      { weight_kg: 60, reps: 14, rir: 2 },
    ]);
    expect(r.action).toBe('increase');
    expect(r.weightKg).toBe(62.5);
  });

  it('senkt, wenn deutlich unter Ziel (decreaseIfRepsBelow = 2)', () => {
    const r = recommendForToday(ex, [{ weight_kg: 60, reps: 6, rir: 2 }]);
    expect(r.action).toBe('decrease');
  });

  it('hält bei solider Leistung', () => {
    const r = recommendForToday(ex, [{ weight_kg: 60, reps: 10, rir: 2 }]);
    expect(r.action).toBe('hold');
    expect(r.weightKg).toBe(60);
  });

  it('keine Logs -> konservativer Start ohne Gewicht', () => {
    const r = recommendForToday(ex, []);
    expect(r.weightKg).toBeNull();
    expect(r.note).toMatch(/konservativ/);
  });
});

describe('parseRepsRange / roundToStep', () => {
  it('parst Bereiche und Sekunden', () => {
    expect(parseRepsRange('8-12')).toEqual([8, 12]);
    expect(parseRepsRange('30-60s')).toEqual([30, 60]);
    expect(parseRepsRange(10)).toEqual([10, 10]);
    expect(parseRepsRange('kaputt')).toEqual([8, 12]);
  });
  it('rundet auf Gewichtsstufen', () => {
    expect(roundToStep(61.2, 2.5)).toBe(60); // rundet auf nächste Stufe (24 * 2,5)
    expect(roundToStep(61.4, 2.5)).toBe(62.5); // 25 * 2,5
    expect(roundToStep(61.2, 0)).toBe(61); // ohne Stufe: 0,5 kg
  });
});

// Regression: userId-Bindung in lastSetsForExercise — Reihenfolge Subquery (exercise_id, user_id),
// dann outer WHERE (exercise_id, user_id). Falsch gebunden -> immer leere Logs -> keine T6-Empfehlung.
describe('lastSetsForExercise (SQL-Bindung)', () => {
  it('bindet Parameter in richtiger Reihenfolge', () => {
    const calls: unknown[][] = [];
    const fakeDb = {
      prepare: () => ({ all: (...p: unknown[]) => (calls.push(p), []), get: () => undefined }),
    };
    lastSetsForExercise(fakeDb as never, 'ex1', 7);
    expect(calls[0]).toEqual(['ex1', 7, 'ex1', 7]);
    lastSetsForExercise(fakeDb as never, 'ex1');
    expect(calls[1]).toEqual(['ex1', 'ex1']);
  });
});
