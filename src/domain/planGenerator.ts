import { EXERCISES } from './exercises';
import type {
  Equipment,
  Experience,
  Goal,
  Location,
  MuscleGroup,
  Plan,
  PlanDay,
  PlanExercise,
  Profile,
  SplitDay,
} from './types';

const WEEKDAY_LABELS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

/** Ziel-Wdh-Spanne je Trainingsziel. */
export function targetRepsFor(goal: Goal): [number, number] {
  switch (goal) {
    case 'muscle':
      return [8, 12];
    case 'fat_loss':
      return [12, 15];
    case 'general':
      return [8, 12];
  }
}

/** Sätze pro Muskelgruppe und Woche je Erfahrungslevel. */
export function weeklyVolumeFor(experience: Experience): number {
  switch (experience) {
    case 'beginner':
      return 10;
    case 'intermediate':
      return 16;
    case 'advanced':
      return 20;
  }
}

/** Anzahl Sätze pro Übung je Erfahrungslevel. */
export function setsPerExercise(experience: Experience): number {
  switch (experience) {
    case 'beginner':
      return 3;
    case 'intermediate':
      return 3;
    case 'advanced':
      return 4;
  }
}

/** Erlaubte Equipment-Ausstattung je Location. */
export function allowedEquipment(location: Location, equipment: Equipment[]): Set<Equipment> {
  const gymOnly: Equipment[] = ['barbell', 'cable', 'machine', 'pullup_bar'];
  const allowed = new Set<Equipment>(equipment);
  if (location === 'home') {
    for (const g of gymOnly) allowed.delete(g);
  }
  if (!allowed.has('bodyweight')) allowed.add('bodyweight');
  return allowed;
}

/** Split-Struktur je Anzahl Trainingstage (genau n Einträge). */
export function splitFor(daysPerWeek: number): SplitDay[] {
  const n = Math.max(1, Math.min(6, daysPerWeek));
  if (n <= 3) return Array<SplitDay>(n).fill('full_body');
  if (n === 4) return ['upper', 'lower', 'upper', 'lower'];
  return (['push', 'pull', 'legs', 'upper', 'lower', 'full_body'] as SplitDay[]).slice(0, n);
}

/** Muskelgruppen, die ein Split-Tag trainiert. */
const SPLIT_MUSCLES: Record<SplitDay, MuscleGroup[]> = {
  full_body: ['legs', 'chest', 'back', 'shoulders', 'arms', 'core'],
  upper: ['chest', 'back', 'shoulders', 'arms'],
  lower: ['legs', 'core'],
  push: ['chest', 'shoulders', 'arms'],
  pull: ['back', 'arms'],
  legs: ['legs', 'core'],
};

const SPLIT_LABELS: Record<SplitDay, string> = {
  full_body: 'Ganzkörper',
  upper: 'Oberkörper',
  lower: 'Unterkörper',
  push: 'Push (Brust/Schultern/Trizeps)',
  pull: 'Pull (Rücken/Bizeps)',
  legs: 'Beine & Core',
};

function isUsable(exerciseEquipment: Equipment[], allowed: Set<Equipment>): boolean {
  return exerciseEquipment.every((e) => allowed.has(e));
}

function pickExercises(
  muscles: MuscleGroup[],
  count: number,
  allowed: Set<Equipment>,
  experience: Experience,
  reps: [number, number],
  painPoints: MuscleGroup[],
): PlanExercise[] {
  const pool = EXERCISES.filter(
    (ex) =>
      ex.muscleGroups.some((m) => muscles.includes(m)) &&
      isUsable(ex.equipment, allowed) &&
      !ex.muscleGroups.some((m) => painPoints.includes(m)),
  );
  // Erst wenn gar keine Übung übrig bleibt, fällt der Schmerzschutz weg (statt Plan leer zu lassen).
  const fallback =
    pool.length > 0
      ? pool
      : EXERCISES.filter(
          (ex) => ex.muscleGroups.some((m) => muscles.includes(m)) && isUsable(ex.equipment, allowed),
        );
  const beginnerFriendly = fallback.filter((ex) => ex.difficulty !== 'advanced');
  const usable = experience === 'beginner' && beginnerFriendly.length >= count ? beginnerFriendly : fallback;
  // Bevorzugt eine Übung pro Muskelgruppe, dann auffüllen.
  const chosen: typeof EXERCISES = [];
  for (const m of muscles) {
    const ex = usable.find((e) => e.muscleGroups.includes(m) && !chosen.includes(e));
    if (ex && chosen.length < count) chosen.push(ex);
  }
  for (const ex of usable) {
    if (chosen.length >= count) break;
    if (!chosen.includes(ex)) chosen.push(ex);
  }
  const sets = setsPerExercise(experience);
  return chosen.map((ex) => ({ exerciseId: ex.id, sets, targetReps: reps }));
}

/** Erzeugt einen personalisierten Wochenplan aus dem Profil. */
export function generatePlan(profile: Profile): Plan {
  const allowed = allowedEquipment(profile.location, profile.equipment);
  const splits = splitFor(profile.daysPerWeek);
  const weekdays = distributeWeekdays(profile.daysPerWeek);
  const reps = targetRepsFor(profile.goal);

  const days: PlanDay[] = splits.map((split, i) => {
    const muscles = SPLIT_MUSCLES[split];
    const exerciseCount = estimateExerciseCount(profile.minutesPerSession, split);
    return {
      weekday: weekdays[i] ?? i,
      label: SPLIT_LABELS[split],
      split,
      exercises: pickExercises(muscles, exerciseCount, allowed, profile.experience, reps, profile.painPoints),
    };
  });

  return { createdAt: new Date().toISOString(), days };
}

/** Verteilt N Trainingstage möglichst gleichmäßig auf die Woche (ab Montag). */
export function distributeWeekdays(daysPerWeek: number): number[] {
  const n = Math.max(1, Math.min(6, daysPerWeek));
  const result: number[] = [];
  for (let i = 0; i < n; i++) {
    result.push(Math.round((i * 7) / n) % 7);
  }
  return result;
}

/** Schätzt die Übungsanzahl anhand der verfügbaren Zeit (ca. 5–6 Min pro Übung inkl. Satzpausen). */
export function estimateExerciseCount(minutesPerSession: number, split: SplitDay): number {
  const perExercise = split === 'full_body' ? 6 : 5;
  const count = Math.floor(minutesPerSession / perExercise);
  return Math.max(3, Math.min(8, count));
}

/** Liefert den Plan-Tag für ein gegebenes Datum, sonst null (Ruhetag).
 *  Manuelle Verschiebungen (overrides: ISO-Datum -> Plan-Tag-Index) greifen zuerst. */
export function planDayForDate(plan: Plan, date: Date, overrides: Record<string, number> = {}): PlanDay | null {
  const iso = toISODate(date);
  const overrideIndex = overrides[iso];
  if (overrideIndex !== undefined) return plan.days[overrideIndex] ?? null;
  const jsDay = date.getDay(); // 0 = Sonntag
  const weekday = (jsDay + 6) % 7; // 0 = Montag
  return plan.days.find((d) => d.weekday === weekday) ?? null;
}

/** Wochenstart (Montag) als ISO-String. */
export function weekKeyOf(date: Date): string {
  const d = new Date(date);
  const weekday = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - weekday);
  return toISODate(d);
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export { WEEKDAY_LABELS };
