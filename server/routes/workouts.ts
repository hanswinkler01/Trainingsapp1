import { Router } from 'express';
import { getDb } from '../db.ts';
import { todayRecommendation, lastSetsForExercise } from '../../shared/algorithm.js';
import { equipmentFilter } from './equipment.ts';
import { todayISO } from './weight.ts';

/**
 * server/routes/workouts.ts — Workout-API (alle Daten pro User, req.userId)
 *
 * GET    /api/workouts/today                  — Übungen des Tages (compound zuerst), gefiltert auf das
 *                                               Equipment des Users, mit heutiger Gewichts-Empfehlung (T6)
 *                                               und angewendeten Übungs-Tauschs (swaps)
 * GET    /api/workouts/recommendation/:exId   — Empfehlung für eine einzelne Übung
 * POST   /api/workouts/logs                   — einen absolvierten Satz speichern (T2)
 * GET    /api/workouts/logs?date=yyyy-mm-dd   — Sätze eines Tages (mit Übungsname)
 * GET    /api/workouts/swaps?date=            — Übungs-Tauschs eines Tages
 * POST   /api/workouts/swaps                  — { date, from, to } — Übung an einem Tag tauschen
 * DELETE /api/workouts/swaps/:date/:from      — Tausch aufheben
 */

export const workoutsRouter = Router();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface SwapRow {
  date: string;
  from_exercise: string;
  to_exercise: string;
  from_name: string;
  to_name: string;
}

function swapsFor(db: ReturnType<typeof getDb>, userId: number, date: string): SwapRow[] {
  return db
    .prepare(
      `SELECT s.date, s.from_exercise, s.to_exercise, ef.name AS from_name, et.name AS to_name
       FROM workout_swaps s
       JOIN exercises ef ON ef.id = s.from_exercise
       JOIN exercises et ON et.id = s.to_exercise
       WHERE s.user_id = ? AND s.date = ? ORDER BY s.created_at`,
    )
    .all(userId, date) as unknown as SwapRow[];
}

workoutsRouter.get('/today', (req, res) => {
  const db = getDb();
  const userId = req.userId as number;
  // nur Übungen mit dem Equipment des Users (leere Auswahl = alle)
  const { sql, params } = equipmentFilter(db, userId);
  const exercises = db
    .prepare(
      `SELECT * FROM exercises
       WHERE 1=1${sql}
       ORDER BY CASE category WHEN 'compound' THEN 0 ELSE 1 END, muscle_group, name`,
    )
    .all(...params) as Record<string, unknown>[];

  // Übungs-Tauschs für heute anwenden: from wird ausgeblendet, to bekommt swappedFrom=from
  // (to ist meist ohnehin in der Liste, da /today die gefilterte Bibliothek liefert;
  //  ist to nicht in der Liste — z. B. wegen Equipment-Filter — wird es angehängt)
  const t = todayISO();
  const swaps = swapsFor(db, userId, t);
  const removed = new Set(swaps.map((s) => s.from_exercise));
  const presentIds = new Set(exercises.map((e) => String(e.id)));

  const buildEntry = (ex: Record<string, unknown>, swappedFrom: string | null) => {
    const id = String(ex.id);
    const rec = todayRecommendation(db, id, userId); // T6: Empfehlung aus letztem workout_logs-Eintrag des Users
    const lastSets = lastSetsForExercise(db, id, userId);
    const last =
      lastSets.length > 0
        ? lastSets.reduce((a: { weight_kg: number }, b: { weight_kg: number }) => (b.weight_kg > a.weight_kg ? b : a))
        : null;
    return { ...ex, swappedFrom, rec, last };
  };

  const result: unknown[] = [];
  for (const ex of exercises) {
    const id = String(ex.id);
    if (removed.has(id)) continue; // weggetauscht
    const swapToMe = swaps.find((s) => s.to_exercise === id);
    result.push(buildEntry(ex, swapToMe ? swapToMe.from_exercise : null));
  }
  for (const s of swaps) {
    if (!presentIds.has(s.to_exercise)) {
      const alt = db.prepare('SELECT * FROM exercises WHERE id = ?').get(s.to_exercise) as Record<string, unknown> | undefined;
      if (alt) result.push(buildEntry(alt, s.from_exercise));
    }
  }
  res.json({ exercises: result, swaps });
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

// --- Übungs-Tausch (Alternativübung) an einem Tag ---

workoutsRouter.get('/swaps', (req, res) => {
  const date = typeof req.query.date === 'string' && DATE_RE.test(req.query.date) ? req.query.date : todayISO();
  res.json({ swaps: swapsFor(getDb(), req.userId as number, date) });
});

workoutsRouter.post('/swaps', (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const date = typeof b.date === 'string' && DATE_RE.test(b.date) ? b.date : todayISO();
  const from = String(b.from ?? '');
  const to = String(b.to ?? '');
  if (!from || !to || from === to) {
    res.status(400).json({ error: 'from/to: zwei verschiedene exercise_ids' });
    return;
  }
  const db = getDb();
  const fromRow = db.prepare('SELECT id FROM exercises WHERE id = ?').get(from);
  const toRow = db.prepare('SELECT id FROM exercises WHERE id = ?').get(to);
  if (!fromRow || !toRow) {
    res.status(400).json({ error: 'Unbekannte exercise_id (from oder to)' });
    return;
  }
  db.prepare(
    `INSERT OR REPLACE INTO workout_swaps (user_id, date, from_exercise, to_exercise, created_at)
     VALUES (?, ?, ?, ?, datetime('now'))`,
  ).run(req.userId as number, date, from, to);
  res.status(201).json({ swaps: swapsFor(db, req.userId as number, date) });
});

workoutsRouter.delete('/swaps/:date/:from', (req, res) => {
  const { date, from } = req.params;
  if (!DATE_RE.test(date ?? '')) {
    res.status(400).json({ error: 'ungültiges Datum' });
    return;
  }
  const db = getDb();
  db.prepare('DELETE FROM workout_swaps WHERE user_id = ? AND date = ? AND from_exercise = ?').run(
    req.userId as number,
    date,
    from,
  );
  res.json({ swaps: swapsFor(db, req.userId as number, date as string) });
});
