import { Router } from 'express';
import { getDb } from '../db.ts';
import { todayRecommendation, lastSetsForExercise } from '../../shared/algorithm.js';

/**
 * server/routes/workouts.ts — Workout-API (alle Daten pro User, req.userId as number)
 *
 * GET  /api/workouts/today                  — alle Übungen (compound zuerst) mit heutiger
 *                                             Gewichts-Empfehlung aus dem letzten Log (T6)
 * GET  /api/workouts/recommendation/:exId   — Empfehlung für eine einzelne Übung
 * POST /api/workouts/logs                   — einen absolvierten Satz speichern (T2)
 * GET  /api/workouts/logs?date=yyyy-mm-dd   — Sätze eines Tages (mit Übungsname)
 */

export const workoutsRouter = Router();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

workoutsRouter.get('/today', (req, res) => {
  const db = getDb();
  const userId = req.userId as number;
  const exercises = db
    .prepare(
      `SELECT * FROM exercises
       ORDER BY CASE category WHEN 'compound' THEN 0 ELSE 1 END, muscle_group, name`,
    )
    .all() as Record<string, unknown>[];
  const result = exercises.map((ex) => {
    const id = String(ex.id);
    const rec = todayRecommendation(db, id, userId); // T6: Empfehlung aus letztem workout_logs-Eintrag des Users
    const lastSets = lastSetsForExercise(db, id, userId);
    const last =
      lastSets.length > 0
        ? lastSets.reduce((a: { weight_kg: number }, b: { weight_kg: number }) => (b.weight_kg > a.weight_kg ? b : a))
        : null;
    return { ...ex, rec, last };
  });
  res.json({ exercises: result });
});

workoutsRouter.get('/recommendation/:exerciseId', (req, res) => {
  const rec = todayRecommendation(getDb(), req.params.exerciseId ?? '', req.userId as number);
  if (!rec) {
    res.status(404).json({ error: 'Übung nicht gefunden' });
    return;
  }
  res.json(rec);
});

workoutsRouter.post('/logs', (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const date = String(b.date ?? '');
  const exerciseId = String(b.exercise_id ?? '');
  const weightKg = Number(b.weight_kg ?? 0);
  const reps = Number(b.reps);
  const rir = b.rir != null ? Number(b.rir) : null;
  const setIndex = Number(b.set_index ?? 1);
  if (!DATE_RE.test(date) || !exerciseId || !Number.isFinite(reps) || reps < 0) {
    res.status(400).json({ error: 'Ungültige Daten (date/exercise_id/reps fehlen)' });
    return;
  }
  const db = getDb();
  const exists = db.prepare('SELECT id FROM exercises WHERE id = ?').get(exerciseId);
  if (!exists) {
    res.status(400).json({ error: 'Unbekannte exercise_id' });
    return;
  }
  const info = db
    .prepare(
      `INSERT INTO workout_logs (user_id, date, exercise_id, set_index, weight_kg, reps, rir)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(req.userId as number, date, exerciseId, setIndex, weightKg, reps, rir);
  const row = db.prepare('SELECT * FROM workout_logs WHERE id = ?').get(Number(info.lastInsertRowid));
  res.status(201).json({ log: row });
});

workoutsRouter.get('/logs', (req, res) => {
  const date = typeof req.query.date === 'string' && DATE_RE.test(req.query.date) ? req.query.date : null;
  const db = getDb();
  const userId = req.userId as number;
  const rows = date
    ? db
        .prepare(
          `SELECT w.*, e.name AS exercise_name FROM workout_logs w
           JOIN exercises e ON e.id = w.exercise_id
           WHERE w.user_id = ? AND w.date = ? ORDER BY w.created_at, w.id`,
        )
        .all(userId, date)
    : db
        .prepare(
          `SELECT w.*, e.name AS exercise_name FROM workout_logs w
           JOIN exercises e ON e.id = w.exercise_id
           WHERE w.user_id = ?
           ORDER BY w.date DESC, w.created_at DESC, w.id DESC LIMIT 200`,
        )
        .all(userId);
  res.json({ logs: rows });
});
