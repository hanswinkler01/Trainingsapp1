import { describe, expect, it } from 'vitest';
import { estimateExerciseMinutes, restInfoFor, restSecondsFor } from '../shared/algorithm.js';

// Satzpausen nach Übungstyp — evidenzbasiert (Grgic 2018 Sports Med, Schoenfeld 2016 JSCR,
// NSCA/ACSM: Kraft 2–5 min, Hypertrophie Mehrgelenker 1,5–3 min, Isolation 30–90 s)
describe('restInfoFor / restSecondsFor', () => {
  it('Grundübung im Kraftbereich (<=6 Wdh) ohne RIR -> 4 min (Fallback)', () => {
    expect(restInfoFor({ category: 'compound', kategorie: 'kraft', target_reps: '3-5' })).toEqual({ seconds: 240, reason: 'Grundübung (schwer)' });
    expect(restSecondsFor({ category: 'compound', target_reps: '1-6' })).toBe(240);
  });

  it('Grundübung ≤6 Wdh: Pause adaptiv nach RIR des geloggten Satzes (3/4/5 min)', () => {
    const ex = { category: 'compound', kategorie: 'kraft', target_reps: '3-5' };
    expect(restInfoFor(ex, { rir: 0 })).toEqual({ seconds: 300, reason: 'Grundübung (schwer, RIR 0)' });
    expect(restInfoFor(ex, { rir: 1 })).toEqual({ seconds: 300, reason: 'Grundübung (schwer, RIR 1)' });
    expect(restInfoFor(ex, { rir: 2 })).toEqual({ seconds: 240, reason: 'Grundübung (schwer, RIR 2)' });
    expect(restInfoFor(ex, { rir: 3 })).toEqual({ seconds: 180, reason: 'Grundübung (schwer, RIR 3)' });
    expect(restInfoFor(ex, { rir: 5 })).toEqual({ seconds: 180, reason: 'Grundübung (schwer, RIR 5)' });
    expect(restInfoFor(ex, { rir: null })).toEqual({ seconds: 240, reason: 'Grundübung (schwer)' });
  });

  it('Grundübung im Hypertrophie-Bereich -> 3 min (Kreuzheben 3x8-12)', () => {
    expect(restInfoFor({ category: 'compound', kategorie: 'kraft', target_reps: '8-12' })).toEqual({ seconds: 180, reason: 'Grundübung' });
  });

  it('Isolationsübung -> 90 s', () => {
    expect(restSecondsFor({ category: 'isolation', kategorie: 'kraft', target_reps: '10-15' })).toBe(90);
  });

  it('Zeit-Übung (target_reps endet auf s) -> 60 s', () => {
    expect(restInfoFor({ category: 'isolation', kategorie: 'kraft', target_reps: '30-60s' })).toEqual({ seconds: 60, reason: 'Zeitübung' });
  });

  it('Cardio/Mobility -> 60 s', () => {
    expect(restSecondsFor({ kategorie: 'cardio', target_reps: '30-45s' })).toBe(60);
    expect(restSecondsFor({ kategorie: 'mobility', target_reps: '10-15s' })).toBe(60);
  });

  it('ohne category (Fallback) -> Isolation 90 s', () => {
    expect(restSecondsFor({ kategorie: 'kraft', target_reps: '8-12' })).toBe(90);
  });
});

describe('estimateExerciseMinutes — typabhängige Pausen in der Zeitschätzung', () => {
  it('Grundübung 3 Sätze 8-12 Wdh: Arbeit 90 s + 2×180 s Pause = 7,5 min', () => {
    const ex = { category: 'compound', kategorie: 'kraft', target_reps: '8-12' };
    // work = 3 * 10 * 3 s = 90 s; rest = 2 * 180 s = 360 s -> 450 s = 7,5 min
    expect(estimateExerciseMinutes(ex, 3)).toBeCloseTo(7.5, 5);
  });

  it('schwere Grundübung 3 Sätze 3-5 Wdh: Arbeit 36 s + 2×240 s Pause (Fallback 4 min) = 8,6 min', () => {
    const ex = { category: 'compound', kategorie: 'kraft', target_reps: '3-5' };
    // work = 3 * 4 * 3 s = 36 s; rest = 2 * 240 s = 480 s -> 516 s = 8,6 min
    expect(estimateExerciseMinutes(ex, 3)).toBeCloseTo(8.6, 5);
  });

  it('Isolationsübung 3 Sätze 10-12 Wdh: Arbeit 99 s + 2×90 s Pause = 4,65 min', () => {
    const ex = { category: 'isolation', kategorie: 'kraft', target_reps: '10-12' };
    // work = 3 * 11 * 3 s = 99 s; rest = 2 * 90 s = 180 s -> 279 s = 4,65 min
    expect(estimateExerciseMinutes(ex, 3)).toBeCloseTo(4.65, 5);
  });
});
