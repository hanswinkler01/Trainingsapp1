import { EXERCISES } from './exercises';
import type { CompletedWorkout } from './types';

/**
 * Import aus der alten "Training Tracker"-PWA (GitHub/Trainingsapp).
 * Deren Daten liegen im localStorage-Schlüssel `training_data` als Array:
 * [{ id, name, type, duration, date: 'yyyy-mm-dd',
 *    exercises: [{ name, muscle, notes, sets: [{ weight, reps, rir }] }] }]
 */

interface LegacySet {
  weight: number;
  reps: number;
  rir: number;
}
interface LegacyExercise {
  name: string;
  muscle: string;
  notes: string;
  sets: LegacySet[];
}
interface LegacySession {
  id: number;
  name: string;
  type: string;
  duration: number;
  date: string;
  exercises: LegacyExercise[];
}

/** Erkennt, ob ein JSON-String das alte training_data-Format ist. */
export function isLegacyFormat(json: string): boolean {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) && parsed.length > 0 && 'exercises' in (parsed[0] ?? {});
  } catch {
    return false;
  }
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

/** Normalisiert Umlaute für robusteres Matching. */
function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Mappt einen deutschen Übungsnamen aus der alten App auf die Datenbank (best effort). */
export function matchExerciseId(legacyName: string): string {
  const needle = normalizeName(legacyName);
  const exact = EXERCISES.find((e) => normalizeName(e.name) === needle);
  if (exact) return exact.id;
  const partial = EXERCISES.find((e) => {
    const n = normalizeName(e.name);
    if (n.includes(needle) || needle.includes(n)) return true;
    // Prefix-Match ab 5 Zeichen (fängt „Klimmzug“/„Klimmzüge“ ab)
    return Math.min(n.length, needle.length) >= 5 && (needle.startsWith(n) || n.startsWith(needle));
  });
  return partial?.id ?? `legacy:${slugify(legacyName)}`;
}

/** Wandelt alte Sessions in CompletedWorkout-Einträge um. */
export function parseLegacySessions(json: string): CompletedWorkout[] {
  const parsed = JSON.parse(json) as LegacySession[];
  if (!Array.isArray(parsed)) throw new Error('Kein Array');
  return parsed
    .filter((s) => s && typeof s.date === 'string' && Array.isArray(s.exercises))
    .map((s) => {
      const sets: CompletedWorkout['sets'] = {};
      for (const ex of s.exercises) {
        const id = matchExerciseId(ex.name);
        sets[id] = ex.sets
          .filter((set) => set.reps > 0 || set.weight > 0)
          .map((set) => ({ reps: set.reps, weightKg: set.weight }));
      }
      return {
        date: s.date.slice(0, 10),
        planDayIndex: -1,
        sets,
        durationMin: s.duration || 0,
      };
    });
}
