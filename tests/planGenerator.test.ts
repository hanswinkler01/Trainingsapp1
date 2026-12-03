import { describe, expect, it } from 'vitest';
import {
  allowedEquipment,
  distributeWeekdays,
  estimateExerciseCount,
  generatePlan,
  planDayForDate,
  setsPerExercise,
  splitFor,
  targetRepsFor,
  toISODate,
  weekKeyOf,
  weeklyVolumeFor,
} from '../src/domain/planGenerator';
import { EXERCISES } from '../src/domain/exercises';
import type { Profile } from '../src/domain/types';

const baseProfile: Profile = {
  goal: 'muscle',
  experience: 'intermediate',
  daysPerWeek: 4,
  minutesPerSession: 60,
  location: 'gym',
  equipment: ['bodyweight', 'dumbbells', 'barbell', 'cable', 'machine', 'bench', 'pullup_bar'],
  painPoints: [],
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('targetRepsFor', () => {
  it('liefert 8–12 für Muskelaufbau und Allgemein', () => {
    expect(targetRepsFor('muscle')).toEqual([8, 12]);
    expect(targetRepsFor('general')).toEqual([8, 12]);
  });
  it('liefert höhere Wdh für Fettabbau', () => {
    expect(targetRepsFor('fat_loss')).toEqual([12, 15]);
  });
});

describe('weeklyVolumeFor / setsPerExercise', () => {
  it('steigt mit dem Erfahrungslevel', () => {
    expect(weeklyVolumeFor('beginner')).toBeLessThan(weeklyVolumeFor('intermediate'));
    expect(weeklyVolumeFor('intermediate')).toBeLessThan(weeklyVolumeFor('advanced'));
    expect(setsPerExercise('advanced')).toBeGreaterThan(setsPerExercise('beginner'));
  });
});

describe('allowedEquipment', () => {
  it('entfernt Gym-Geräte beim Heimtraining', () => {
    const allowed = allowedEquipment('home', ['bodyweight', 'dumbbells', 'barbell', 'machine']);
    expect(allowed.has('barbell')).toBe(false);
    expect(allowed.has('machine')).toBe(false);
    expect(allowed.has('dumbbells')).toBe(true);
    expect(allowed.has('bodyweight')).toBe(true);
  });
  it('ergänzt bodyweight automatisch', () => {
    const allowed = allowedEquipment('gym', []);
    expect(allowed.has('bodyweight')).toBe(true);
  });
});

describe('splitFor', () => {
  it('wählt Ganzkörper bei ≤3 Tagen', () => {
    expect(splitFor(2)).toEqual(['full_body', 'full_body']);
    expect(splitFor(3)).toHaveLength(3);
  });
  it('wählt Ober/Unter bei 4 Tagen', () => {
    expect(splitFor(4)).toEqual(['upper', 'lower', 'upper', 'lower']);
  });
  it('wählt Push/Pull/Legs bei ≥5 Tagen', () => {
    expect(splitFor(5)[0]).toBe('push');
    expect(splitFor(6)).toHaveLength(6);
  });
});

describe('distributeWeekdays', () => {
  it('verteilt 3 Tage auf Mo/Mi/Fr-artig', () => {
    const days = distributeWeekdays(3);
    expect(days).toHaveLength(3);
    expect(days[0]).toBe(0);
    expect(new Set(days).size).toBe(3);
  });
  it('begrenzt auf maximal 6 Tage', () => {
    expect(distributeWeekdays(10)).toHaveLength(6);
  });
});

describe('estimateExerciseCount', () => {
  it('skaliert mit der Zeit und ist begrenzt', () => {
    expect(estimateExerciseCount(20, 'upper')).toBe(4);
    expect(estimateExerciseCount(120, 'upper')).toBe(8);
    expect(estimateExerciseCount(10, 'full_body')).toBe(3);
  });
});

describe('generatePlan', () => {
  it('erzeugt einen Tag pro geplantem Wochentag', () => {
    const plan = generatePlan(baseProfile);
    expect(plan.days).toHaveLength(4);
    for (const day of plan.days) {
      expect(day.exercises.length).toBeGreaterThanOrEqual(3);
      for (const pe of day.exercises) {
        expect(pe.sets).toBeGreaterThan(0);
        expect(pe.targetReps).toEqual([8, 12]);
      }
    }
  });
  it('filtert Übungen nach Equipment (nur Heimtraining mit Kurzhanteln)', () => {
    const homeProfile: Profile = { ...baseProfile, location: 'home', equipment: ['bodyweight', 'dumbbells'] };
    const plan = generatePlan(homeProfile);
    const ids = new Set(plan.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)));
    for (const id of ids) {
      const ex = EXERCISES.find((e) => e.id === id);
      expect(ex).toBeDefined();
      for (const eq of ex?.equipment ?? []) {
        expect(['bodyweight', 'dumbbells']).toContain(eq);
      }
    }
  });
  it('verwendet für Anfänger keine Advanced-Übungen', () => {
    const beginnerProfile: Profile = { ...baseProfile, experience: 'beginner', daysPerWeek: 3 };
    const plan = generatePlan(beginnerProfile);
    const ids = new Set(plan.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)));
    for (const id of ids) {
      const ex = EXERCISES.find((e) => e.id === id);
      expect(ex?.difficulty).not.toBe('advanced');
    }
  });
});

describe('planDayForDate / weekKeyOf / toISODate', () => {
  it('findet den passenden Plan-Tag (Mittwoch = weekday 2)', () => {
    const plan = generatePlan({ ...baseProfile, daysPerWeek: 3 });
    const wednesday = new Date('2026-01-07T12:00:00'); // Mittwoch
    const day = planDayForDate(plan, wednesday);
    expect(day).not.toBeNull();
    expect(day?.weekday).toBe(2);
  });
  it('liefert null an Ruhetagen', () => {
    const plan = generatePlan({ ...baseProfile, daysPerWeek: 2 });
    const sunday = new Date('2026-01-11T12:00:00'); // Sonntag
    expect(planDayForDate(plan, sunday)).toBeNull();
  });
  it('weekKeyOf liefert den Montag der Woche', () => {
    expect(weekKeyOf(new Date('2026-01-07T12:00:00'))).toBe('2026-01-05');
    expect(toISODate(new Date('2026-01-07T12:00:00'))).toBe('2026-01-07');
  });
});

describe('painPoints-Filter', () => {
  it('entfernt Übungen betroffener Muskelgruppen aus dem Plan', () => {
    const profile: Profile = { ...baseProfile, painPoints: ['legs'] };
    const plan = generatePlan(profile);
    const ids = new Set(plan.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)));
    for (const id of ids) {
      const ex = EXERCISES.find((e) => e.id === id);
      expect(ex?.muscleGroups).not.toContain('legs');
    }
  });
});

describe('overrides (Verschiebung)', () => {
  it('planDayForDate nutzt die manuelle Verschiebung', () => {
    const plan = generatePlan({ ...baseProfile, daysPerWeek: 2 });
    const monday = new Date('2026-01-05T12:00:00');
    const without = planDayForDate(plan, monday);
    const withOverride = planDayForDate(plan, monday, { '2026-01-05': 1 });
    expect(without).not.toBeNull();
    expect(withOverride).toEqual(plan.days[1]);
  });
});
