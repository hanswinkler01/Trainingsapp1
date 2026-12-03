import { describe, expect, it } from 'vitest';
import { defaultState, parseState, serializeState } from '../src/domain/storage';
import type { AppState } from '../src/domain/types';

const sample: AppState = {
  ...defaultState(),
  overrides: { '2026-01-05': 1 },
  profile: {
    goal: 'muscle',
    experience: 'beginner',
    daysPerWeek: 3,
    minutesPerSession: 45,
    location: 'home',
    equipment: ['bodyweight', 'dumbbells'],
    painPoints: ['shoulders'],
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  completed: [
    { date: '2026-01-05', planDayIndex: 0, sets: { pushup: [{ reps: 12, weightKg: 0 }] }, durationMin: 30 },
  ],
};

describe('serializeState / parseState', () => {
  it('Roundtrip erhält alle Daten', () => {
    const restored = parseState(serializeState(sample));
    expect(restored).toEqual(sample);
  });
  it('lehnt ungültiges JSON ab', () => {
    expect(parseState('kein json')).toBeNull();
  });
  it('lehnt falsche Version ab', () => {
    expect(parseState(JSON.stringify({ version: 99 }))).toBeNull();
  });
  it('füllt fehlende Felder mit Defaults', () => {
    const restored = parseState(JSON.stringify({ version: 1 }));
    expect(restored).toEqual(defaultState());
  });
});
