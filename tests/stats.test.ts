import { describe, expect, it } from 'vitest';
import { bestStreak, currentStreak, monthCalendar, summarize, tonnageOf, workoutDates } from '../src/domain/stats';
import type { CompletedWorkout } from '../src/domain/types';

function w(date: string): CompletedWorkout {
  return { date, planDayIndex: 0, sets: {}, durationMin: 45 };
}

describe('workoutDates', () => {
  it('dedupliziert und sortiert', () => {
    expect(workoutDates([w('2026-01-05'), w('2026-01-03'), w('2026-01-05')])).toEqual(['2026-01-03', '2026-01-05']);
  });
});

describe('currentStreak', () => {
  const today = new Date('2026-01-10T12:00:00'); // Samstag
  it('zählt aufeinanderfolgende Tage bis heute', () => {
    expect(currentStreak(['2026-01-08', '2026-01-09', '2026-01-10'], today)).toBe(3);
  });
  it('akzeptiert gestern als jüngsten Trainingstag', () => {
    expect(currentStreak(['2026-01-08', '2026-01-09'], today)).toBe(2);
  });
  it('ist 0, wenn weder heute noch gestern trainiert wurde', () => {
    expect(currentStreak(['2026-01-05'], today)).toBe(0);
  });
  it('bricht bei Lücken', () => {
    expect(currentStreak(['2026-01-05', '2026-01-09', '2026-01-10'], today)).toBe(2);
  });
});

describe('bestStreak', () => {
  it('findet die längste Kette', () => {
    expect(bestStreak(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-10', '2026-01-11'])).toBe(3);
  });
  it('ist 0 ohne Einträge', () => {
    expect(bestStreak([])).toBe(0);
  });
});

describe('summarize', () => {
  it('aggregiert Kennzahlen inkl. aktueller Woche', () => {
    const today = new Date('2026-01-07T12:00:00'); // Mittwoch, Woche startet 2026-01-05
    const completed = [w('2026-01-05'), w('2026-01-06'), w('2025-12-30')];
    const s = summarize(completed, today);
    expect(s.totalWorkouts).toBe(3);
    expect(s.workoutsThisWeek).toBe(2);
    expect(s.currentStreak).toBe(2);
    expect(s.totalMinutes).toBe(135);
  });
});

describe('monthCalendar', () => {
  it('markiert trainierte Tage und heute', () => {
    const cal = monthCalendar(2026, 0, ['2026-01-05']);
    expect(cal).toHaveLength(31);
    const fifth = cal.find((d) => d.date === '2026-01-05');
    expect(fifth?.trained).toBe(true);
    const sixth = cal.find((d) => d.date === '2026-01-06');
    expect(sixth?.trained).toBe(false);
  });
});

describe('tonnageOf', () => {
  it('summiert Gewicht × Wdh über alle Sätze', () => {
    const w: CompletedWorkout = {
      date: '2026-01-05',
      planDayIndex: 0,
      sets: { a: [{ reps: 10, weightKg: 20 }, { reps: 8, weightKg: 20 }], b: [{ reps: 12, weightKg: 0 }] },
      durationMin: 40,
    };
    expect(tonnageOf(w)).toBe(360);
  });
});
