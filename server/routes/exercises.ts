import { Router } from 'express';
import { getDb } from '../db.ts';

/**
 * server/routes/exercises.ts — GET /api/exercises
 *
 * Liefert die Übungsdatenbank (Tabelle `exercises`, geseedet aus seedExercises.js).
 * Optionaler Filter: ?muscle_group=chest|back|legs|shoulders|arms|core
 * Sortierung: Grundübungen (compound) zuerst, dann Muskelgruppe, Name.
 */

export const exercisesRouter = Router();

exercisesRouter.get('/', (req, res) => {
  const muscleGroup = typeof req.query.muscle_group === 'string' ? req.query.muscle_group : null;
  const db = getDb();
  const rows = muscleGroup
    ? db
        .prepare(
          `SELECT * FROM exercises WHERE muscle_group = ?
           ORDER BY CASE category WHEN 'compound' THEN 0 ELSE 1 END, name`,
        )
        .all(muscleGroup)
    : db
        .prepare(
          `SELECT * FROM exercises
           ORDER BY CASE category WHEN 'compound' THEN 0 ELSE 1 END, muscle_group, name`,
        )
        .all();
  res.json({ exercises: rows });
});

exercisesRouter.get('/:id', (req, res) => {
  const row = getDb().prepare('SELECT * FROM exercises WHERE id = ?').get(req.params.id);
  if (!row) {
    res.status(404).json({ error: 'Übung nicht gefunden' });
    return;
  }
  res.json({ exercise: row });
});
