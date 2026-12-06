import type { DatabaseSync } from 'node:sqlite';
import { splitFor, pickExercisesForDay, SPLIT_LABELS } from '../shared/algorithm.js';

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
    .all(...params) as { id: string; muscle_group: string; category: string; name: string }[];

  db.prepare('DELETE FROM plan_exercises WHERE user_id = ?').run(userId);
  const ins = db.prepare(
    'INSERT INTO plan_exercises (user_id, weekday, exercise_id, position, label) VALUES (?, ?, ?, ?, ?)',
  );
  days.forEach((d, i) => {
    const split = (splits[i] ?? 'full_body') as SplitKey;
    const label = SPLIT_LABELS[split] ?? split;
    const chosen = pickExercisesForDay(all, split, i);
    chosen.forEach((ex, pos) => ins.run(userId, d.weekday, ex.id, pos, label));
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
