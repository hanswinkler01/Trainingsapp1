import { Router } from 'express';
import { getDb } from '../db.ts';
import { applyWeightChange } from './profile.ts';

/**
 * server/routes/weight.ts — Gewichts-Verlauf (pro User).
 *
 * GET    /api/weight            — kompletter Verlauf, aufsteigend: { entries: [{ date, weight_kg, created_at }] }
 * POST   /api/weight            — { date?, weight_kg } — Upsert pro Tag (Default: heute).
 *                                 Speichert für heute zusätzlich das Profil-Gewicht
 *                                 (user_profile.weight_kg) und rechnet Kalorienziel/Makros neu.
 * DELETE /api/weight/:date      — Eintrag eines Tages löschen
 */

export const weightRouter = Router();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function todayISO(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

interface WeightRow {
  id: number;
  user_id: number;
  date: string;
  weight_kg: number;
  created_at: string;
}

weightRouter.get('/', (req, res) => {
  const rows = getDb()
    .prepare('SELECT date, weight_kg, created_at FROM weight_logs WHERE user_id = ? ORDER BY date ASC')
    .all(req.userId as number) as Omit<WeightRow, 'id' | 'user_id'>[];
  res.json({ entries: rows });
});

weightRouter.post('/', (req, res, next) => {
  try {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const date = typeof b.date === 'string' && DATE_RE.test(b.date) ? b.date : todayISO();
    const weightKg = Number(b.weight_kg);
    if (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 500) {
      res.status(400).json({ error: 'weight_kg fehlt oder ist ungültig (20–500 kg)' });
      return;
    }
    const db = getDb();
    db.prepare(
      `INSERT INTO weight_logs (user_id, date, weight_kg) VALUES (?, ?, ?)
       ON CONFLICT(user_id, date) DO UPDATE SET weight_kg = excluded.weight_kg, created_at = datetime('now')`,
    ).run(req.userId as number, date, weightKg);
    // Heutiges Gewicht ans Profil koppeln (Kalorienziel/Makros neu rechnen)
    if (date === todayISO()) applyWeightChange(db, req.userId as number, weightKg);
    const row = db
      .prepare('SELECT date, weight_kg, created_at FROM weight_logs WHERE user_id = ? AND date = ?')
      .get(req.userId as number, date);
    res.status(201).json({ entry: row });
  } catch (err) {
    next(err);
  }
});

weightRouter.delete('/:date', (req, res) => {
  if (!DATE_RE.test(req.params.date ?? '')) {
    res.status(400).json({ error: 'ungültiges Datum' });
    return;
  }
  const info = getDb()
    .prepare('DELETE FROM weight_logs WHERE user_id = ? AND date = ?')
    .run(req.userId as number, req.params.date);
  if (Number(info.changes) === 0) {
    res.status(404).json({ error: 'Eintrag nicht gefunden' });
    return;
  }
  res.json({ ok: true });
});
