import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from '../db.ts';
import { dailyCalorieTarget, macrosFor } from '../../shared/algorithm.js';

/**
 * server/routes/profile.ts — GET/PUT/DELETE /api/profile (pro User).
 *
 * Singleton-Profil je User (user_profile.user_id UNIQUE). Beim Speichern werden
 * Kalorienziel und Makros automatisch mit der Engine (shared/algorithm.js) neu
 * berechnet: Zielkalorien je nach Ziel + Mesozyklus-Index (N2), Makro-Split (N8).
 *
 * DELETE /api/profile löscht das Profil des Users — damit startet das Onboarding
 * (ProfileSetup) beim nächsten App-Start von neu.
 */

export interface ProfileRow {
  id: number;
  user_id: number;
  meso_cycle_index: number;
  goal: string;
  sex: string | null;
  age: number | null;
  height_cm: number | null;
  weight_kg: number;
  body_fat_pct: number | null;
  pal: number;
  calorie_target_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  updated_at: string;
}

/** Kalorienziel + Makros aus einem Profil-Datensatz neu berechnen und speichern. */
export function recalcTargets(db: DatabaseSync, p: ProfileRow): void {
  const engineProfile = {
    goal: p.goal,
    sex: p.sex,
    age: p.age,
    heightCm: p.height_cm,
    weightKg: p.weight_kg,
    bodyFatPct: p.body_fat_pct,
    pal: p.pal,
  };
  const mesoCycleIndex = Number(p.meso_cycle_index ?? 1);
  const kcal = dailyCalorieTarget(engineProfile as never, mesoCycleIndex);
  const macros = macrosFor(kcal, p.weight_kg, p.goal as never);
  db.prepare(
    `UPDATE user_profile SET calorie_target_kcal = ?, protein_g = ?, carbs_g = ?, fat_g = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(macros.kcal, macros.proteinG, macros.carbsG, macros.fatG, p.id);
}

/** Gewicht ändern (z. B. durch Gewichts-Logging für heute) + Ziele neu rechnen. */
export function applyWeightChange(db: DatabaseSync, userId: number, weightKg: number): void {
  const row = db.prepare('SELECT * FROM user_profile WHERE user_id = ?').get(userId) as unknown as ProfileRow | undefined;
  if (!row) return; // noch kein Profil (Onboarding offen) — Gewicht steht nur im weight_logs
  db.prepare('UPDATE user_profile SET weight_kg = ?, updated_at = datetime(\'now\') WHERE id = ?').run(weightKg, row.id);
  const updated = db.prepare('SELECT * FROM user_profile WHERE id = ?').get(row.id) as unknown as ProfileRow;
  recalcTargets(db, updated);
}

export const profileRouter = Router();

profileRouter.get('/', (req, res) => {
  const row = getDb().prepare('SELECT * FROM user_profile WHERE user_id = ?').get(req.userId as number) as unknown as ProfileRow | undefined;
  res.json({ profile: row ?? null });
});

profileRouter.put('/', (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const weightKg = Number(b.weight_kg);
  if (!Number.isFinite(weightKg) || weightKg <= 0) {
    res.status(400).json({ error: 'weight_kg fehlt oder ist ungültig' });
    return;
  }
  const goal = String(b.goal ?? 'general');
  const profile = {
    goal,
    sex: b.sex === 'm' || b.sex === 'w' ? b.sex : null,
    age: Number(b.age) || null,
    height_cm: Number(b.height_cm) || null,
    weight_kg: weightKg,
    body_fat_pct: b.body_fat_pct != null ? Number(b.body_fat_pct) : null,
    pal: Number(b.pal) || 1.55,
  };
  // N2/N8: Kalorienziel + Makros über die Engine berechnen
  // (algorithm.js erwartet camelCase: heightCm, weightKg, bodyFatPct)
  const db0 = getDb();
  const existing = db0.prepare('SELECT meso_cycle_index FROM user_profile WHERE user_id = ?').get(req.userId as number) as
    | { meso_cycle_index: number }
    | undefined;
  const mesoCycleIndex = Number(b.mesoCycleIndex ?? existing?.meso_cycle_index ?? 1);
  const engineProfile = {
    goal,
    sex: profile.sex,
    age: profile.age,
    heightCm: profile.height_cm,
    weightKg,
    bodyFatPct: profile.body_fat_pct,
    pal: profile.pal,
  };
  const kcal = dailyCalorieTarget(engineProfile as never, mesoCycleIndex);
  const macros = macrosFor(kcal, weightKg, goal as never);

  getDb()
    .prepare(
      `INSERT INTO user_profile (user_id, meso_cycle_index, goal, sex, age, height_cm, weight_kg, body_fat_pct, pal,
                                  calorie_target_kcal, protein_g, carbs_g, fat_g, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         meso_cycle_index=excluded.meso_cycle_index,
         goal=excluded.goal, sex=excluded.sex, age=excluded.age, height_cm=excluded.height_cm,
         weight_kg=excluded.weight_kg, body_fat_pct=excluded.body_fat_pct, pal=excluded.pal,
         calorie_target_kcal=excluded.calorie_target_kcal, protein_g=excluded.protein_g,
         carbs_g=excluded.carbs_g, fat_g=excluded.fat_g, updated_at=datetime('now')`,
    )
    .run(
      req.userId as number,
      mesoCycleIndex,
      goal,
      profile.sex,
      profile.age,
      profile.height_cm,
      weightKg,
      profile.body_fat_pct,
      profile.pal,
      macros.kcal,
      macros.proteinG,
      macros.carbsG,
      macros.fatG,
    );
  const row = getDb().prepare('SELECT * FROM user_profile WHERE user_id = ?').get(req.userId as number) as unknown as ProfileRow;
  res.json({ profile: row });
});

// Zyklus-Ziel ändern (Muskelaufbau/Fettabbau/Halten …) — Kalorienziel + Makros werden
// sofort neu gerechnet (N2: Defizit/Überschuss je Ziel ab meso_cycle_index >= 1)
const GOALS = ['muscle', 'fat_loss', 'general', 'recomp', 'maintenance', 'ausdauer']; // V2: Ausdauerziel (3x Cardio/Woche)
profileRouter.put('/goal', (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const goal = String(b.goal ?? '');
  if (!GOALS.includes(goal)) {
    res.status(400).json({ error: `goal muss einer von ${GOALS.join('|')} sein` });
    return;
  }
  const db = getDb();
  const userId = req.userId as number;
  const row = db.prepare('SELECT * FROM user_profile WHERE user_id = ?').get(userId) as unknown as ProfileRow | undefined;
  if (!row) {
    res.status(404).json({ error: 'Profil nicht gefunden — Onboarding zuerst abschließen' });
    return;
  }
  if (b.mesoCycleIndex != null) {
    const idx = Number(b.mesoCycleIndex);
    if (!Number.isInteger(idx) || idx < 0) {
      res.status(400).json({ error: 'mesoCycleIndex muss eine ganze Zahl >= 0 sein' });
      return;
    }
    db.prepare('UPDATE user_profile SET meso_cycle_index = ? WHERE id = ?').run(idx, row.id);
  }
  db.prepare("UPDATE user_profile SET goal = ?, updated_at = datetime('now') WHERE id = ?").run(goal, row.id);
  const updated = db.prepare('SELECT * FROM user_profile WHERE id = ?').get(row.id) as unknown as ProfileRow;
  recalcTargets(db, updated);
  const fresh = db.prepare('SELECT * FROM user_profile WHERE user_id = ?').get(userId) as unknown as ProfileRow;
  res.json({ profile: fresh });
});

// Profil löschen -> Onboarding startet beim nächsten Laden neu
profileRouter.delete('/', (req, res) => {
  const info = getDb().prepare('DELETE FROM user_profile WHERE user_id = ?').run(req.userId as number);
  if (Number(info.changes) === 0) {
    res.status(404).json({ error: 'Profil nicht gefunden' });
    return;
  }
  res.json({ ok: true });
});
