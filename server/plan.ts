import type { DatabaseSync } from 'node:sqlite';
import { splitFor, pickExercisesForDay, pickCardioMobility, hfZonesForUser, SPLIT_LABELS } from '../shared/algorithm.js';

type SplitKey = keyof typeof SPLIT_LABELS;
import { equipmentFilter } from './routes/equipment.ts';

/**
 * server/plan.ts — Wochenplan pro User: welcher Trainingstag (Wochentag) trainiert
 * welche Übungen (Split: Ganzkörper / Oberkörper / Push/Pull/Beine …).
 *
 * - generatePlan(db, userId): liest die Trainingstage des Users, wählt pro Tag per
 *   splitFor()/pickExercisesForDay() die Übungen (Equipment-gefiltert, max. 5–6 pro Tag,
 *   Ganzkörper-Tage rotieren -> nicht jeden Tag dieselben Übungen) und speichert sie
 *   in plan_exercises.
 * - ensurePlan(db, userId): generiert nur, wenn noch kein Plan existiert (lazy).
 * - Wird aufgerufen bei: Registrierung, PUT /api/schedule/days, PUT /api/equipment
 *   und lazy in dayPlan (/api/workouts/today + /day/:date).
 */

export function generatePlan(db: DatabaseSync, userId: number): void {
  const days = db
    .prepare('SELECT weekday FROM training_days WHERE user_id = ? ORDER BY weekday')
    .all(userId) as { weekday: number }[];
  if (days.length === 0) return;
  const splits = splitFor(days.length);
  const { sql, params } = equipmentFilter(db, userId);
  const all = db
    .prepare(`SELECT * FROM exercises WHERE 1=1${sql} ORDER BY name`)
    .all(...params) as { id: string; muscle_group: string; category: string; name: string; kategorie?: string }[];
  // V3: Split-Picks nur aus Kraftübungen — Cardio/Mobility kommen gezielt über pickCardioMobility dazu
  const kraftPool = all.filter((e) => !e.kategorie || e.kategorie === 'kraft');

  db.prepare('DELETE FROM plan_exercises WHERE user_id = ?').run(userId);
  const ins = db.prepare(
    'INSERT INTO plan_exercises (user_id, weekday, exercise_id, position, label, dauer_min, hf_ziel) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  const hfMax = hfZonesForUser(db, userId).max;
  days.forEach((d, i) => {
    const split = (splits[i] ?? 'full_body') as SplitKey;
    const label = SPLIT_LABELS[split] ?? split;
    const chosen = pickExercisesForDay(kraftPool, split, i);
    // V3: jede Einheit + 1 Mobility, jeder 2. Tag zusätzlich 1 Cardio (dauer_min/hf_ziel)
    const { mobility, cardio } = pickCardioMobility(all, i, hfMax);
    const items: { ex: (typeof all)[number]; dauer_min: number | null; hf_ziel: number | null }[] = [
      ...chosen.map((ex) => ({ ex, dauer_min: null, hf_ziel: null })),
    ];
    if (mobility) items.push({ ex: mobility, dauer_min: null, hf_ziel: null });
    if (cardio) items.push({ ex: cardio.exercise, dauer_min: cardio.dauerMin, hf_ziel: cardio.hfZiel });
    items.forEach((it, pos) => ins.run(userId, d.weekday, it.ex.id, pos, label, it.dauer_min, it.hf_ziel));
  });
}

/** Generiert den Plan nur, wenn keiner existiert. */
export function ensurePlan(db: DatabaseSync, userId: number): void {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM plan_exercises WHERE user_id = ?').get(userId) as { n: number };
  if (n === 0) generatePlan(db, userId);
}

/** Split-Label je Wochentag (z. B. für die Vorschau). */
export function planLabels(db: DatabaseSync, userId: number): Record<number, string> {
  const rows = db
    .prepare('SELECT DISTINCT weekday, label FROM plan_exercises WHERE user_id = ? AND label != \'\'')
    .all(userId) as { weekday: number; label: string }[];
  const out: Record<number, string> = {};
  for (const r of rows) out[r.weekday] = r.label;
  return out;
}
