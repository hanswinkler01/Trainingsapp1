import type { DatabaseSync } from 'node:sqlite';
import { splitFor, pickExercisesForDay, pickCardioMobility, hfZonesForUser, SPLIT_LABELS, SPLIT_MUSCLES } from '../shared/algorithm.js';
import { CFG } from '../shared/config.ts';

type SplitKey = keyof typeof SPLIT_LABELS;
import { equipmentFilter } from './routes/equipment.ts';

/**
 * server/plan.ts — Wochenplan pro User: welcher Trainingstag (Wochentag) trainiert
 * welche Übungen (Split: Ganzkörper / Oberkörper / Push/Pull/Beine …).
 *
 * - generatePlan(db, userId): liest die Trainingstage des Users, wählt pro Tag per
 *   splitFor()/pickExercisesForDay() die Übungen (Equipment-gefiltert, max. 5–6 pro Tag,
 *   Ganzkörper-Tage rotieren -> nicht jeden Tag dieselben Übungen) und speichert sie
 *   in plan_exercises. V2: zusätzlich Cardio (2x/Woche, 3x bei Ausdauerziel) und
 *   Mobility (3x/Woche à 10–15 min) als plan_items mit dauer_min/hf_ziel (satz=0).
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
  // V2/V3: Split-Picks nur aus Kraftübungen — Cardio/Mobility kommen gezielt über pickCardioMobility dazu.
  // Cardio/Mobility-Pool bewusst OHNE Equipment-Filter (globale Übungen, z. B. Laufen = bodyweight).
  const kraftPool = all.filter((e) => !e.kategorie || e.kategorie === 'kraft');
  const cmPool = db
    .prepare("SELECT * FROM exercises WHERE kategorie IN ('cardio','mobility') ORDER BY name")
    .all() as { id: string; muscle_group: string; category: string; name: string; kategorie?: string }[];

  // V2: Cardio 2x/Woche, 3x bei Ausdauerziel (goal 'ausdauer') — Spec V2 §1
  const profile = db.prepare('SELECT goal FROM user_profile WHERE user_id = ?').get(userId) as { goal: string } | undefined;
  const cardioSessions =
    profile?.goal === 'ausdauer' ? CFG.ADAPTATION.cardioSessionsPerWeekAusdauer : CFG.ADAPTATION.cardioSessionsPerWeek;

  db.prepare('DELETE FROM plan_exercises WHERE user_id = ?').run(userId);
  const ins = db.prepare(
    'INSERT INTO plan_exercises (user_id, weekday, exercise_id, position, label, dauer_min, hf_ziel) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  const hfMax = hfZonesForUser(db, userId).max;
  days.forEach((d, i) => {
    const split = (splits[i] ?? 'full_body') as SplitKey;
    const label = SPLIT_LABELS[split] ?? split;
    const chosen = pickExercisesForDay(kraftPool, split, i);
    // V2: Cardio/Mobility wochenweise verteilt — 2x (bzw. 3x) Cardio, 3x Mobility à 10–15 min,
    // als plan_items mit dauer_min (satz=0) + hf_ziel (Zone 2: 60–70 % HFmax).
    // V2a: Mobility-Vorschlag passend zum Split des Tages (preferredMuscles = SPLIT_MUSCLES[split])
    const { mobility, cardio } = pickCardioMobility(cmPool, i, days.length, hfMax, {
      cardioSessions,
      preferredMuscles: SPLIT_MUSCLES[split] ?? [],
    });
    const items: { ex: (typeof all)[number]; dauer_min: number | null; hf_ziel: number | null }[] = [
      ...chosen.map((ex) => ({ ex, dauer_min: null, hf_ziel: null })),
    ];
    if (mobility) items.push({ ex: mobility.exercise, dauer_min: mobility.dauerMin, hf_ziel: null });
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
