import { Router } from 'express';
import { getDb } from '../db.ts';
import { dailyCalorieTarget, macrosFor } from '../../shared/algorithm.js';

/**
 * server/routes/profile.ts — GET/PUT /api/profile
 *
 * Singleton-Profil (user_profile.id = 1). Beim Speichern werden Kalorienziel
 * und Makros automatisch mit der Engine (shared/algorithm.js) neu berechnet:
 * Zielkalorien je nach Ziel + Mesozyklus-Index (N2), Makro-Split (N8).
 */

export interface ProfileRow {
  id: number;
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

export const profileRouter = Router();

profileRouter.get('/', (_req, res) => {
  const row = getDb().prepare('SELECT * FROM user_profile WHERE id = 1').get() as ProfileRow | undefined;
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
  const mesoCycleIndex = Number(b.mesoCycleIndex ?? 0);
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
      `INSERT INTO user_profile (id, goal, sex, age, height_cm, weight_kg, body_fat_pct, pal,
                                  calorie_target_kcal, protein_g, carbs_g, fat_g, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         goal=excluded.goal, sex=excluded.sex, age=excluded.age, height_cm=excluded.height_cm,
         weight_kg=excluded.weight_kg, body_fat_pct=excluded.body_fat_pct, pal=excluded.pal,
         calorie_target_kcal=excluded.calorie_target_kcal, protein_g=excluded.protein_g,
         carbs_g=excluded.carbs_g, fat_g=excluded.fat_g, updated_at=datetime('now')`,
    )
    .run(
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
  const row = getDb().prepare('SELECT * FROM user_profile WHERE id = 1').get() as unknown as ProfileRow;
  res.json({ profile: row });
});
