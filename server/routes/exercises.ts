import { Router } from 'express';
import { getDb } from '../db.ts';
import { equipmentFilter } from './equipment.ts';

/**
 * server/routes/exercises.ts — Übungsdatenbank (global) + Alternativen
 *
 * GET /api/exercises                          — alle Übungen (optional ?muscle_group=…)
 * GET /api/exercises/:id                      — eine Übung
 * GET /api/exercises/:id/alternatives         — Alternativübungen: gleiche Muskelgruppe,
 *                                               nur mit dem Equipment des Users verfügbar,
 *                                               ohne die Übung selbst (compound zuerst)
 *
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

// Eine Übung inkl. Anleitung (exercise_details: Muskelgruppe, Ausführung, Tipps, Quelle)
exercisesRouter.get('/:id', (req, res) => {
  const row = getDb()
    .prepare(
      `SELECT e.*, d.muscle_primary, d.howto, d.tips, d.source, d.license
       FROM exercises e LEFT JOIN exercise_details d ON d.exercise_id = e.id
       WHERE e.id = ?`,
    )
    .get(req.params.id) as (Record<string, unknown> & { muscle_primary?: string | null }) | undefined;
  if (!row) {
    res.status(404).json({ error: 'Übung nicht gefunden' });
    return;
  }
  const { muscle_primary, howto, tips, source, license, ...exercise } = row;
  res.json({
    exercise,
    details:
      muscle_primary != null
        ? { exercise_id: req.params.id, muscle_primary, howto, tips, source, license }
        : null,
  });
});

// Alternativübungen für den Tausch im Workout: gleiche Muskelgruppe, verfügbares Equipment
exercisesRouter.get('/:id/alternatives', (req, res) => {
  const db = getDb();
  const base = db.prepare('SELECT * FROM exercises WHERE id = ?').get(req.params.id) as
    | { id: string; muscle_group: string }
    | undefined;
  if (!base) {
    res.status(404).json({ error: 'Übung nicht gefunden' });
    return;
  }
  const { sql, params } = equipmentFilter(db, req.userId as number);
  const rows = db
    .prepare(
      `SELECT * FROM exercises
       WHERE muscle_group = ? AND id != ?${sql}
       ORDER BY CASE category WHEN 'compound' THEN 0 ELSE 1 END, name`,
    )
    .all(base.muscle_group, base.id, ...params);
  res.json({ alternatives: rows });
});
