import { EXERCISE_DETAILS_SEED } from './exerciseDetails.data.js';

/**
 * server/seedExerciseDetails.js — Seed für Übungs-Anleitungen (exercise_details).
 *
 * Daten kommen aus server/exerciseDetails.data.js (generiert von
 * scripts/fetch-exercise-details.mjs aus de.wikipedia.org, CC BY-SA 4.0 —
 * Quelle + Lizenz stehen pro Eintrag in der DB). Idempotent: nur wenn die
 * Tabelle leer ist.
 */
export function seedExerciseDetailsIfEmpty(db) {
  const { n: existing } = db.prepare('SELECT COUNT(*) AS n FROM exercise_details').get();
  if (existing > 0) return { skipped: true, existing };
  const stmt = db.prepare(
    'INSERT OR IGNORE INTO exercise_details (exercise_id, muscle_primary, howto, tips, source, license) VALUES (?, ?, ?, ?, ?, ?)',
  );
  let inserted = 0;
  for (const d of EXERCISE_DETAILS_SEED) {
    stmt.run(d.exercise_id, d.muscle_primary, d.howto, d.tips, d.source, d.license);
    inserted += 1;
  }
  return { inserted, skipped: false };
}
