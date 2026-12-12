import { Router } from 'express';
import { getDb } from '../db.ts';
import { equipmentFilter } from './equipment.ts';

/**
 * server/routes/exercises.ts — Übungsdatenbank (global) + Alternativen + eigene Übungen
 *
 * GET  /api/exercises                          — alle Übungen (optional ?muscle_group=…)
 * GET  /api/exercises/search?q=…               — V2a Online-Suche: de.wikipedia.org (opensearch)
 * GET  /api/exercises/:id                      — eine Übung
 * GET  /api/exercises/:id/alternatives         — Alternativübungen: gleiche ODER sekundäre
 *                                               Muskelgruppe, gleiche kategorie, ohne die Übung
 *                                               selbst (compound zuerst)
 * POST /api/exercises                          — V2a eigene Übung anlegen (id 'custom_…', kategorie kraft);
 *                                               landet automatisch im Plan-Pool + bei den Alternativen
 *
 * Sortierung: Grundübungen (compound) zuerst, dann Muskelgruppe, Name.
 */

export const exercisesRouter = Router();

const MUSCLE_GROUPS = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'cardio'];
const EQUIPMENT_ALL = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight'];
const REPS_RE = /^\d{1,3}(-\d{1,3})?s?$/;

/** V2a: Online-Suche nach Übungsnamen — de.wikipedia.org Volltextsuche (liefert Seitentitel). */
exercisesRouter.get('/search', async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  if (q.length < 2) {
    res.json({ results: [] });
    return;
  }
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const r = await fetch(
      `https://de.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srnamespace=0&srlimit=8&format=json`,
      {
        signal: ctrl.signal,
        // Wikimedia verlangt einen aussagekräftigen User-Agent (sonst 403/HTML-Fehlerseite)
        headers: { 'User-Agent': 'Trainingsapp/1.0 (Fitness-App; admin@einfach-vorgekocht.de)' },
      },
    );
    clearTimeout(t);
    if (!r.ok) {
      res.status(502).json({ error: `Wikipedia-Suche fehlgeschlagen (HTTP ${r.status})` });
      return;
    }
    const data = (await r.json()) as { query?: { search?: { title: string }[] } };
    res.json({ results: (data.query?.search ?? []).map((s) => s.title) });
  } catch {
    res.status(502).json({ error: 'Wikipedia-Suche nicht erreichbar' });
  }
});

/** V2a: eigene Übung anlegen — landet global in `exercises` (id 'custom_…') und damit
 *  automatisch im Plan-Pool (pickExercisesForDay) und bei den Alternativen (gleiche/sekundäre Muskelgruppe). */
exercisesRouter.post('/', (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const name = String(b.name ?? '').trim();
  const muscleGroup = String(b.muscle_group ?? '');
  const muscleSecondary = b.muscle_secondary != null && String(b.muscle_secondary) !== '' ? String(b.muscle_secondary) : null;
  const equipment = String(b.equipment ?? '');
  const category = String(b.category ?? 'isolation');
  const defaultSets = Number(b.default_sets ?? 3);
  const targetReps = String(b.target_reps ?? '10-12').trim();
  const targetRir = Number(b.target_rir ?? 2);
  const cue = String(b.cue ?? '').trim().slice(0, 200);
  if (name.length < 3 || name.length > 80) {
    res.status(400).json({ error: 'name muss 3–80 Zeichen sein' });
    return;
  }
  if (!MUSCLE_GROUPS.includes(muscleGroup)) {
    res.status(400).json({ error: `muscle_group muss einer von ${MUSCLE_GROUPS.join('|')} sein` });
    return;
  }
  if (muscleSecondary != null && !MUSCLE_GROUPS.includes(muscleSecondary)) {
    res.status(400).json({ error: 'muscle_secondary ungültig' });
    return;
  }
  if (!EQUIPMENT_ALL.includes(equipment)) {
    res.status(400).json({ error: `equipment muss einer von ${EQUIPMENT_ALL.join('|')} sein` });
    return;
  }
  if (category !== 'compound' && category !== 'isolation') {
    res.status(400).json({ error: 'category muss compound|isolation sein' });
    return;
  }
  if (!Number.isInteger(defaultSets) || defaultSets < 1 || defaultSets > 10) {
    res.status(400).json({ error: 'default_sets muss eine ganze Zahl 1–10 sein' });
    return;
  }
  if (!REPS_RE.test(targetReps)) {
    res.status(400).json({ error: "target_reps muss z. B. '8-12' oder '30-60s' sein" });
    return;
  }
  if (!Number.isInteger(targetRir) || targetRir < 0 || targetRir > 5) {
    res.status(400).json({ error: 'target_rir muss eine ganze Zahl 0–5 sein' });
    return;
  }
  const db = getDb();
  const slug = name
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  let id = `custom_${slug || 'uebung'}`;
  let i = 2;
  while (db.prepare('SELECT id FROM exercises WHERE id = ?').get(id)) {
    id = `custom_${slug || 'uebung'}_${i}`;
    i += 1;
  }
  db.prepare(
    `INSERT INTO exercises (id, name, muscle_group, muscle_secondary, category, kategorie, equipment, default_sets, target_reps, target_rir, cue)
     VALUES (?, ?, ?, ?, ?, 'kraft', ?, ?, ?, ?, ?)`,
  ).run(id, name, muscleGroup, muscleSecondary, category, equipment, defaultSets, targetReps, targetRir, cue);
  const row = db.prepare('SELECT * FROM exercises WHERE id = ?').get(id);
  res.status(201).json({ exercise: row });
});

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
    | { id: string; muscle_group: string; kategorie?: string }
    | undefined;
  if (!base) {
    res.status(404).json({ error: 'Übung nicht gefunden' });
    return;
  }
  // V2a: Alternativen bleiben in derselben kategorie (kraft|cardio|mobility) —
  // beim Mobility-Tausch z. B. keine Kraftübung, und umgekehrt. Equipment-Filter
  // gilt nur für Kraft: Cardio/Mobility sind globale Übungen (bodyweight/machine),
  // die sonst bei enger Equipment-Auswahl komplett rausfielen.
  const kat = base.kategorie ?? 'kraft';
  const { sql, params } = kat === 'kraft' ? equipmentFilter(db, req.userId as number) : { sql: '', params: [] as string[] };
  // V2a: Alternativen = gleiche ODER sekundär angesprochene Muskelgruppe (muscle_secondary)
  const rows = db
    .prepare(
      `SELECT * FROM exercises
       WHERE (muscle_group = ? OR muscle_secondary = ?) AND id != ? AND kategorie = ?${sql}
       ORDER BY CASE WHEN muscle_group = ? THEN 0 ELSE 1 END, CASE category WHEN 'compound' THEN 0 ELSE 1 END, name`,
    )
    .all(base.muscle_group, base.muscle_group, base.id, kat, base.muscle_group, ...params);
  res.json({ alternatives: rows });
});
