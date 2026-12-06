import { Router } from 'express';
import { getDb } from '../db.ts';

/**
 * server/routes/nutrition.ts — Ernährungs-API
 *
 * GET    /api/nutrition/logs?date=yyyy-mm-dd  — Einträge eines Tages
 * POST   /api/nutrition/logs                  — Mahlzeit buchen {date, meal, kcal, protein_g, carbs_g, fat_g}
 * DELETE /api/nutrition/logs/:id              — Eintrag löschen
 * GET    /api/nutrition/summary?date=         — Tages-Summary: Ziele (aus user_profile),
 *                                               konsumiert (SUMME), verbleibend, Einträge
 */

export const nutritionRouter = Router();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

nutritionRouter.get('/logs', (req, res) => {
  const date = typeof req.query.date === 'string' && DATE_RE.test(req.query.date) ? req.query.date : null;
  const db = getDb();
  const rows = date
    ? db.prepare('SELECT * FROM nutrition_logs WHERE date = ? ORDER BY id').all(date)
    : db.prepare('SELECT * FROM nutrition_logs ORDER BY date DESC, id DESC LIMIT 200').all();
  res.json({ logs: rows });
});

nutritionRouter.post('/logs', (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const date = String(b.date ?? '');
  const meal = String(b.meal ?? '');
  const name = String(b.name ?? '');
  const kcal = Number(b.kcal);
  if (!DATE_RE.test(date) || !meal || !Number.isFinite(kcal) || kcal < 0) {
    res.status(400).json({ error: 'Ungültige Daten (date/meal/kcal fehlen)' });
    return;
  }
  const info = getDb()
    .prepare(
      `INSERT INTO nutrition_logs (date, meal, name, kcal, protein_g, carbs_g, fat_g)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      date,
      meal,
      name,
      kcal,
      Number(b.protein_g ?? 0),
      Number(b.carbs_g ?? 0),
      Number(b.fat_g ?? 0),
    );
  const row = getDb().prepare('SELECT * FROM nutrition_logs WHERE id = ?').get(Number(info.lastInsertRowid));
  res.status(201).json({ log: row });
});

nutritionRouter.delete('/logs/:id', (req, res) => {
  const info = getDb().prepare('DELETE FROM nutrition_logs WHERE id = ?').run(Number(req.params.id));
  if (Number(info.changes) === 0) {
    res.status(404).json({ error: 'Eintrag nicht gefunden' });
    return;
  }
  res.json({ ok: true });
});

nutritionRouter.get('/summary', (req, res) => {
  const date =
    typeof req.query.date === 'string' && DATE_RE.test(req.query.date)
      ? req.query.date
      : new Date().toISOString().slice(0, 10);
  const db = getDb();
  const profile = db.prepare('SELECT * FROM user_profile WHERE id = 1').get() as
    | { calorie_target_kcal: number; protein_g: number; carbs_g: number; fat_g: number }
    | undefined;
  const sum = db
    .prepare(
      `SELECT COALESCE(SUM(kcal),0) AS kcal, COALESCE(SUM(protein_g),0) AS proteinG,
              COALESCE(SUM(carbs_g),0) AS carbsG, COALESCE(SUM(fat_g),0) AS fatG
       FROM nutrition_logs WHERE date = ?`,
    )
    .get(date) as { kcal: number; proteinG: number; carbsG: number; fatG: number };
  const entries = db.prepare('SELECT * FROM nutrition_logs WHERE date = ? ORDER BY id').all(date);
  const goals = profile
    ? { kcal: profile.calorie_target_kcal, proteinG: profile.protein_g, carbsG: profile.carbs_g, fatG: profile.fat_g }
    : null;
  res.json({
    date,
    goals,
    consumed: sum,
    remaining: goals
      ? {
          kcal: goals.kcal - sum.kcal,
          proteinG: goals.proteinG - sum.proteinG,
          carbsG: goals.carbsG - sum.carbsG,
          fatG: goals.fatG - sum.fatG,
        }
      : null,
    entries,
  });
});
