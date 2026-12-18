import { Router } from 'express';
import { getDb } from '../db.ts';
import {
  todayRecommendation,
  recommendForToday,
  lastSetsForExercise,
  applyStoredOrder,
  applyPainGuard,
  bundleDuplicateExercises,
  brzycki1RM,
  rirToRpe,
  acwrFromDailyLoads,
  bodyAverages,
  dailyLoads,
  doubleProgression,
  effectiveDauerMin,
  ensureUserParams,
  hfZonesForUser,
  mondayOfISO,
  parseRepsRange,
  progressionGuards,
  rateForMuscleGroup,
  shiftDateISO,
  weekIndexOf,
} from '../../shared/algorithm.js';
import { CFG } from '../../shared/config.ts';
import { equipmentFilter, selectedEquipment } from './equipment.ts';
import { todayISO } from './weight.ts';
import { ensurePlan } from '../plan.ts';

const wdOf = (date: string): number => (new Date(date + 'T12:00:00').getDay() + 6) % 7;

/**
 * server/routes/workouts.ts — Workout-API (alle Daten pro User, req.userId)
 *
 * GET    /api/workouts/today                  — Plan für heute (s. /day/:date)
 * GET    /api/workouts/day/:date              — Plan für ein Datum: Übungen (compound zuerst), gefiltert auf das
 *                                               Equipment des Users, mit Gewichts-Empfehlung (T6)
 *                                               und angewendeten Übungs-Tauschs (swaps) — Vorschau kommender Trainings
 * GET    /api/workouts/recommendation/:exId   — Empfehlung für eine einzelne Übung
 * POST   /api/workouts/logs                   — einen absolvierten Satz speichern (T2, Upsert pro Satz);
 *                                               Antwort enthält zusätzlich `progression` (Double
 *                                               Progression nach jedem Log, Spec §5.1 + Guardrails §5.4)
 * DELETE /api/workouts/logs/:id               — Satz-Log löschen (nur eigener)
 * GET    /api/workouts/logs?date=yyyy-mm-dd   — Sätze eines Tages (mit Übungsname);
 *                                               ohne date: letzte 200 + totalDates (COUNT DISTINCT date)
 * GET    /api/workouts/swaps?date=            — Übungs-Tauschs eines Tages
 * POST   /api/workouts/swaps                  — { date, from, to } — Übung an einem Tag tauschen
 * DELETE /api/workouts/swaps/:date/:from      — Tausch aufheben
 * POST   /api/workouts/drops                  — { date?, exercise } — Übung aus dem Tag entfernen
 * DELETE /api/workouts/drops/:date/:exercise  — Entfernung aufheben (wieder rein)
 * POST   /api/workouts/reorder                — { date, order: exercise_id[] } — Drag&Drop-Reihenfolge
 *                                               eines Tages speichern (workout_order, sessionübergreifend)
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

interface DropRow {
  date: string;
  exercise_id: string;
  name: string;
}

function dropsFor(db: ReturnType<typeof getDb>, userId: number, date: string): DropRow[] {
  return db
    .prepare(
      `SELECT d.date, d.exercise_id, e.name FROM workout_drops d
       JOIN exercises e ON e.id = d.exercise_id
       WHERE d.user_id = ? AND d.date = ? ORDER BY d.created_at`,
    )
    .all(userId, date) as unknown as DropRow[];
}

/** V2a: ad-hoc zum Tag hinzugefügte Übungen (workout_adds). */
function addsFor(db: ReturnType<typeof getDb>, userId: number, date: string): DropRow[] {
  return db
    .prepare(
      `SELECT a.date, a.exercise_id, e.name FROM workout_adds a
       JOIN exercises e ON e.id = a.exercise_id
       WHERE a.user_id = ? AND a.date = ? ORDER BY a.created_at`,
    )
    .all(userId, date) as unknown as DropRow[];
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

/** Tagesplan: Übungen des Splits für den effektiven Wochentag des Datums + Swaps/Drops. */
function dayPlan(db: ReturnType<typeof getDb>, userId: number, date: string) {
  // effektiver Wochentag des Datums (Override > Datum), ist Trainingstag?
  const wd = wdOf(date);
  const ov = db.prepare('SELECT weekday FROM training_overrides WHERE user_id = ? AND date = ?').get(userId, date) as
    | { weekday: number }
    | undefined;
  const effWd = ov ? ov.weekday : wd;
  const isTrainingDay = ov ? ov.weekday >= 0 : !!db.prepare('SELECT 1 AS x FROM training_days WHERE user_id = ? AND weekday = ?').get(userId, wd);

  ensurePlan(db, userId); // lazy: Plan generieren, falls noch keiner existiert

  let exercises: Record<string, unknown>[] = [];
  let label = '';
  if (isTrainingDay && effWd >= 0) {
    // Plan des Wochentags (Split), live gegen das Equipment des Users gefiltert.
    // "Nicht geschafft" hängt weitere Splits als training_extra_days an das Datum
    // (Zusammenlegung) — die kommen hinten dran, Position fortlaufend.
    const sel = selectedEquipment(db, userId);
    const effWds = [effWd];
    const extras = db
      .prepare('SELECT weekday FROM training_extra_days WHERE user_id = ? AND date = ? ORDER BY weekday')
      .all(userId, date) as { weekday: number }[];
    for (const e of extras) if (!effWds.includes(e.weekday)) effWds.push(e.weekday);
    const labels: string[] = [];
    let posOffset = 0;
    for (const w of effWds) {
      const planRows = db
        .prepare(
          `SELECT e.*, p.position, p.label, p.dauer_min, p.hf_ziel FROM plan_exercises p
           JOIN exercises e ON e.id = p.exercise_id
           WHERE p.user_id = ? AND p.weekday = ? ORDER BY p.position`,
        )
        .all(userId, w) as (Record<string, unknown> & { label: string; position: number; dauer_min: number | null; hf_ziel: number | null })[];
      if (planRows.length === 0) continue;
      if (planRows[0]?.label) labels.push(String(planRows[0].label));
      for (const r of planRows) {
        if (sel.length > 0 && !sel.includes(String(r.equipment))) continue;
        exercises.push({ ...r, position: posOffset + Number(r.position) });
      }
      posOffset += planRows.length;
    }
    // V2a: ad-hoc hinzugefügte Übungen des Datums (workout_adds) ans Ende des Tages anhängen
    const addRows = db
      .prepare(
        `SELECT e.*, a.created_at AS added_at FROM workout_adds a
         JOIN exercises e ON e.id = a.exercise_id
         WHERE a.user_id = ? AND a.date = ? ORDER BY a.created_at`,
      )
      .all(userId, date) as Record<string, unknown>[];
    for (const r of addRows) {
      if (sel.length > 0 && !sel.includes(String(r.equipment))) continue;
      exercises.push({ ...r, position: posOffset++ });
    }
    label = labels.join(' + ');
  }
  if (!isTrainingDay) {
    label = 'Ruhetag';
  } else if (exercises.length === 0 && label === '') {
    // Fallback: noch kein Plan für diesen Wochentag -> komplette (Equipment-gefilterte) Bibliothek
    const { sql, params } = equipmentFilter(db, userId);
    exercises = db
      .prepare(
        `SELECT * FROM exercises
         WHERE 1=1${sql}
         ORDER BY CASE category WHEN 'compound' THEN 0 ELSE 1 END, muscle_group, name`,
      )
      .all(...params) as Record<string, unknown>[];
  }

  // Übungs-Tauschs für das Datum anwenden: from wird ausgeblendet, to bekommt swappedFrom=from
  // und steht an der Position von from (Reihenfolge bleibt stabil); ist to ohnehin in der
  // Liste, bekommt nur der vorhandene Eintrag das Badge — nie ein Duplikat
  const swaps = swapsFor(db, userId, date);
  const drops = dropsFor(db, userId, date);
  const adds = addsFor(db, userId, date);
  const droppedIds = new Set(drops.map((d) => d.exercise_id));
  // weggetauscht (Swap) ODER entfernt (Drop) — Drops gewinnen auch über Swap-Ziele
  const presentIds = new Set(exercises.map((e) => String(e.id)));

  const buildEntry = (ex: Record<string, unknown>, swappedFrom: string | null) => {
    const id = String(ex.id);
    // T6: Empfehlung aus dem letzten workout_logs-Eintrag des Users — lastSets einmal
    // laden und direkt auswerten (todayRecommendation würde dieselbe Abfrage doppelt machen)
    const lastSets = lastSetsForExercise(db, id, userId);
    const rec = recommendForToday(ex, lastSets);
    const last =
      lastSets.length > 0
        ? lastSets.reduce((a: { weight_kg: number }, b: { weight_kg: number }) => (b.weight_kg > a.weight_kg ? b : a))
        : null;
    return { ...ex, swappedFrom, rec, last };
  };

  const result: unknown[] = [];
  const appended = new Set<string>(); // angehängte Swap-Ziele (nie doppelt)
  const exById = (id: string) =>
    exercises.find((e) => String(e.id) === id) ??
    (db.prepare('SELECT * FROM exercises WHERE id = ?').get(id) as Record<string, unknown> | undefined);
  for (const ex of exercises) {
    const id = String(ex.id);
    if (droppedIds.has(id)) continue; // entfernt
    const swapFrom = swaps.find((s) => s.from_exercise === id);
    if (swapFrom) {
      const toId = swapFrom.to_exercise;
      // Swap-Ziel an der Position der Original-Übung einfügen (Reihenfolge bleibt stabil);
      // ist das Ziel ohnehin in der Liste, fällt der from-Eintrag einfach weg (Badge am Ziel)
      if (presentIds.has(toId) || droppedIds.has(toId) || appended.has(toId)) continue;
      const alt = exById(toId);
      if (alt) {
        result.push(buildEntry(alt, id));
        appended.add(toId);
      }
      continue;
    }
    const swapToMe = swaps.find((s) => s.to_exercise === id);
    result.push(buildEntry(ex, swapToMe ? swapToMe.from_exercise : null));
  }
  // Übrige Swap-Ziele (deren from z. B. gedroppt wurde) einmalig anhängen
  for (const s of swaps) {
    if (!presentIds.has(s.to_exercise) && !appended.has(s.to_exercise) && !droppedIds.has(s.to_exercise)) {
      const alt = exById(s.to_exercise);
      if (alt) {
        result.push(buildEntry(alt, s.from_exercise));
        appended.add(s.to_exercise);
      }
    }
  }
  // Drag&Drop-Reihenfolge für dieses Datum (workout_order) — ohne Einträge bleibt
  // die Reihenfolge aus plan_exercises.position (bzw. Swap-Position) bestehen.
  // Tausch-Ziel (to) erbt dabei die gespeicherte Position der Original-Uebung (from),
  // damit eine Alternativuebung am gleichen Platz bleibt und nicht ans Ende rutscht.
  const orderRows = db
    .prepare('SELECT exercise_id, position FROM workout_order WHERE user_id = ? AND date = ? ORDER BY position')
    .all(userId, date) as { exercise_id: string; position: number }[];
  const swapPos = orderRows.map((r) => {
    const s = swaps.find((sw) => sw.from_exercise === r.exercise_id);
    return s && !orderRows.some((o) => o.exercise_id === s.to_exercise)
      ? { exercise_id: s.to_exercise, position: r.position }
      : r;
  });
  // Gleiche Übung mehrfach am Tag (z. B. per „+ hinzufügen“ oder extra Split-Tag via
  // „Nicht geschafft“) bündeln: ein Eintrag, Sätze summiert. Nur exakt gleiche
  // exercise_id — verschiedene Varianten (andere id) bleiben getrennte Karten.
  const bundled = bundleDuplicateExercises(result as Record<string, unknown>[]);
  const ordered = applyStoredOrder(bundled as { id: string }[], swapPos) as Record<string, unknown>[];
  // Wochen-Phase (plan_weeks, Spec §5.2): Deload-Woche -> Volumen × volume_factor auf
  // die Sätze der Übungen rechnen. Guardrail Schmerzen (exercise_locks, Spec §5.4):
  // gesperrte Übungen fallen raus, solange eine Sperre aktiv ist, Volumen halbieren.
  const weekStart = mondayOfISO(date);
  const pw = db
    .prepare('SELECT phase, volume_factor, decision FROM plan_weeks WHERE user_id = ? AND week_start = ?')
    .get(userId, weekStart) as { phase: string; volume_factor: number; decision: string } | undefined;
  const weekVolumeFactor = Number(pw?.volume_factor ?? 1);
  let weekDecision: Record<string, unknown> | null = null;
  try {
    weekDecision = pw?.decision ? (JSON.parse(pw.decision) as Record<string, unknown>) : null;
  } catch {
    weekDecision = null;
  }
  const lockRows = db.prepare('SELECT exercise_id FROM exercise_locks WHERE user_id = ?').all(userId) as { exercise_id: string }[];
  const guarded = applyPainGuard(
    ordered.map((e) => ({ ...e, sets: Math.max(1, Math.round(Number(e.default_sets ?? 3) * weekVolumeFactor)) })),
    lockRows.map((l) => l.exercise_id),
  );
  // V2: effektive Dauer der Cardio-/Mobility-Einheiten aus der Wochen-Entscheidung —
  // Deload skaliert Cardio-Dauer × 0,8 (Kraft siehe sets oben), Mobility bleibt konstant
  // (außer Kater-Ø > 2 -> 10 min); +5 min alle 2 Wochen bei ACWR < 1,0 (dauerBonusMin)
  for (const item of guarded.items as (Record<string, unknown> & { dauer_min?: number | null; kategorie?: string })[]) {
    const kat = String(item.kategorie ?? 'kraft');
    const dauer = Number(item.dauer_min ?? 0);
    if (dauer > 0 && (kat === 'cardio' || kat === 'mobility')) {
      item.dauer_min = effectiveDauerMin(dauer, kat, weekDecision);
    }
  }
  return {
    date,
    label,
    isTrainingDay,
    exercises: guarded.items,
    swaps,
    drops,
    adds, // V2a: ad-hoc hinzugefügte Übungen des Tages
    phase: pw?.phase ?? 'aufbau',
    volumeFactor: weekVolumeFactor * guarded.volumeFactor,
    lockedIds: guarded.lockedIds,
  };
}

workoutsRouter.get('/today', (req, res) => {
  res.json(dayPlan(getDb(), req.userId as number, todayISO()));
});

// Fortschritts-Visualisierung (Fortschritt-Tab): Wochen-KPIs (Volumen/Sätze/Ø RPE/ACWR),
// e1RM-Verlauf (Brzycki) pro Übung + Meilensteine (neue Top-Gewichte)
workoutsRouter.get('/progress', (req, res) => {
  const db = getDb();
  const userId = req.userId as number;
  const today = todayISO();
  const hf = hfZonesForUser(db, userId);

  // Letzte 12 Wochen: Volumen = Σ setLoad, Sätze, Ø RPE aus RIR, ACWR (28-Tage-Fenster bis Wochenende)
  const weeks: { weekStart: string; volume: number; sets: number; avgRpe: number | null; acwr: number | null }[] = [];
  let ws = mondayOfISO(today);
  for (let i = 0; i < 12; i++) {
    const we = shiftDateISO(ws, 6);
    const volume = (dailyLoads(db, userId, 7, we, hf) as number[]).reduce((a, b) => a + b, 0);
    const row = db
      .prepare('SELECT COUNT(*) AS n, AVG(rir) AS rirAvg FROM workout_logs WHERE user_id = ? AND date >= ? AND date <= ?')
      .get(userId, ws, we) as { n: number; rirAvg: number | null };
    const acwr = acwrFromDailyLoads(dailyLoads(db, userId, 28, we, hf) as number[]).acwr;
    weeks.unshift({
      weekStart: ws,
      volume: Math.round(volume),
      sets: Number(row.n ?? 0),
      avgRpe: row.rirAvg != null ? rirToRpe(Number(row.rirAvg)) : null,
      acwr,
    });
    ws = shiftDateISO(ws, -7);
  }

  // e1RM-Verlauf pro Übung: bestes Brzycki-e1RM je (Übung, Tag), Top 5 nach Datenpunkten
  const liftRows = db
    .prepare(
      `SELECT w.date, w.exercise_id, e.name, w.weight_kg, w.reps FROM workout_logs w
       JOIN exercises e ON e.id = w.exercise_id
       WHERE w.user_id = ? AND w.weight_kg > 0 AND w.reps >= 1 AND w.reps <= 10 ORDER BY w.date`,
    )
    .all(userId) as { date: string; exercise_id: string; name: string; weight_kg: number; reps: number }[];
  const byEx = new Map<string, { name: string; byDate: Map<string, number> }>();
  for (const r of liftRows) {
    const e1rm = brzycki1RM(Number(r.weight_kg), Number(r.reps));
    const ex = byEx.get(r.exercise_id) ?? { name: r.name, byDate: new Map<string, number>() };
    ex.byDate.set(r.date, Math.max(ex.byDate.get(r.date) ?? 0, e1rm));
    byEx.set(r.exercise_id, ex);
  }
  const e1rm = [...byEx.entries()]
    .map(([exercise_id, v]) => ({
      exercise_id,
      name: String(v.name ?? '').trim() || exercise_id,
      points: [...v.byDate.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, e]) => ({ date, e1rm: Math.round(e * 10) / 10 })),
    }))
    .filter((x) => x.points.length >= 1)
    .sort((a, b) => b.points.length - a.points.length)
    .slice(0, 30); // alle geloggten Übungen (auch 1 Punkt) — Client zeigt Top-5-Mehrfachpunkte + „+ hinzufügen“

  // Meilensteine: jedes Datum mit neuem Top-Gewicht je Übung
  const topRows = db
    .prepare(
      `SELECT w.date, w.exercise_id, e.name, w.weight_kg, w.reps FROM workout_logs w
       JOIN exercises e ON e.id = w.exercise_id
       WHERE w.user_id = ? AND w.weight_kg > 0 ORDER BY w.date`,
    )
    .all(userId) as { date: string; exercise_id: string; name: string; weight_kg: number; reps: number }[];
  const bestW = new Map<string, number>();
  const byExDate = new Map<string, Map<string, { w: number; reps: number }>>();
  for (const r of topRows) {
    const m = byExDate.get(r.exercise_id) ?? new Map<string, { w: number; reps: number }>();
    const cur = m.get(r.date);
    if (!cur || Number(r.weight_kg) > cur.w) m.set(r.date, { w: Number(r.weight_kg), reps: Number(r.reps) });
    byExDate.set(r.exercise_id, m);
  }
  const nameOf = (id: string) =>
    ((db.prepare('SELECT name FROM exercises WHERE id = ?').get(id) as { name: string } | undefined)?.name ?? '').trim() || id;
  const milestones: { date: string; exercise_id: string; name: string; weight_kg: number; reps: number }[] = [];
  for (const [exId, m] of byExDate) {
    const name = nameOf(exId);
    for (const [date, v] of [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      if (v.w > (bestW.get(exId) ?? 0)) {
        milestones.push({ date, exercise_id: exId, name, weight_kg: v.w, reps: v.reps });
        bestW.set(exId, v.w);
      }
    }
  }
  milestones.sort((a, b) => (a.date < b.date ? 1 : -1));

  res.json({ weeks, e1rm, milestones: milestones.slice(0, 12) });
});

// Plan für ein konkretes Datum (Vorschau kommender Trainings inkl. gespeicherter Swaps)
workoutsRouter.get('/day/:date', (req, res) => {
  const date = req.params.date ?? '';
  if (!DATE_RE.test(date)) {
    res.status(400).json({ error: 'ungültiges Datum (yyyy-mm-dd)' });
    return;
  }
  res.json(dayPlan(getDb(), req.userId as number, date));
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
  if (!Number.isFinite(weightKg) || weightKg < 0 || !Number.isInteger(setIndex) || setIndex < 1) {
    res.status(400).json({ error: 'weight_kg muss >= 0 und set_index eine ganze Zahl >= 1 sein' });
    return;
  }
  if (rir != null && (!Number.isInteger(rir) || rir < 0 || rir > CFG.RIR.maxInput)) {
    res.status(400).json({ error: `rir muss NULL oder eine ganze Zahl 0–${CFG.RIR.maxInput} sein` });
    return;
  }
  const db = getDb();
  const exists = db.prepare('SELECT id FROM exercises WHERE id = ?').get(exerciseId);
  if (!exists) {
    res.status(400).json({ error: 'Unbekannte exercise_id' });
    return;
  }
  // Upsert: (user_id, date, exercise_id, set_index) ist UNIQUE — erneutes Loggen
  // desselben Satzes korrigiert den bestehenden Eintrag statt ein Duplikat anzulegen.
  db.prepare(
    `INSERT INTO workout_logs (user_id, date, exercise_id, set_index, weight_kg, reps, rir)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, date, exercise_id, set_index) DO UPDATE SET
       weight_kg = excluded.weight_kg, reps = excluded.reps, rir = excluded.rir,
       created_at = datetime('now')`,
  ).run(req.userId as number, date, exerciseId, setIndex, weightKg, reps, rir);
  const row = db
    .prepare('SELECT * FROM workout_logs WHERE user_id = ? AND date = ? AND exercise_id = ? AND set_index = ?')
    .get(req.userId as number, date, exerciseId, setIndex);
  // Spec §5.1: Double Progression nach jedem Log — alle Sätze dieser Übung an diesem Tag
  // im Wdh-Bereich UND rir <= rirZiel -> gewichtNeu = gewicht * (1 + progressionsrate),
  // Wdh zurück auf wdh_min. Guardrails zuerst (Spec §5.4): ACWR > acwr_hoch / Neueinsteiger
  // mit Muskelkater -> nie steigern.
  const exRow = db.prepare('SELECT target_reps, target_rir, muscle_group FROM exercises WHERE id = ?').get(exerciseId) as {
    target_reps: string;
    target_rir: number;
    muscle_group: string;
  };
  const [wdhMin, wdhMax] = parseRepsRange(exRow.target_reps);
  const setRows = db
    .prepare('SELECT weight_kg, reps, rir FROM workout_logs WHERE user_id = ? AND date = ? AND exercise_id = ? ORDER BY set_index')
    .all(req.userId as number, date, exerciseId) as { weight_kg: number; reps: number; rir: number | null }[];
  const params = ensureUserParams(db, req.userId as number) as { progressionsrate: number; acwr_hoch: number; rpe_limit: number };
  // V3: per-Muskelgruppen-Rate (gelernt), fallback user_params
  const progressionsrate = rateForMuscleGroup(db, req.userId as number, exRow.muscle_group, params.progressionsrate);
  const userRow = db.prepare('SELECT created_at FROM users WHERE id = ?').get(req.userId as number) as { created_at: string };
  const wochenAlt = weekIndexOf(userRow.created_at, date);
  const acwrVal = acwrFromDailyLoads(dailyLoads(db, req.userId as number, 28, date, hfZonesForUser(db, req.userId as number))).acwr;
  const katerAvg = bodyAverages(db, req.userId as number, shiftDateISO(date, -6), date).katerAvg;
  const guard = progressionGuards({ acwr: acwrVal, params, wochenAlt, katerAvg });
  const baseWeight = setRows.reduce((m, s) => Math.max(m, Number(s.weight_kg) || 0), 0);
  const progression = doubleProgression({
    sets: setRows.map((s) => ({ reps: s.reps, rir: s.rir })),
    wdhMin,
    wdhMax,
    rirZiel: exRow.target_rir ?? 2,
    gewicht: baseWeight,
    progressionsrate,
    guard,
  });
  res.status(201).json({ log: row, progression });
});

// Satz-Log löschen (z. B. Häkchen in der App zurückgenommen) — nur eigene Logs
workoutsRouter.delete('/logs/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: 'ungültige id' });
    return;
  }
  const info = getDb()
    .prepare('DELETE FROM workout_logs WHERE id = ? AND user_id = ?')
    .run(id, req.userId as number);
  if (Number(info.changes) === 0) {
    res.status(404).json({ error: 'Log nicht gefunden' });
    return;
  }
  res.json({ ok: true });
});

// Alle Trainingstage als reine Datumsliste (kompakt) — für Streak und
// "abgeschlossen"-Marks, unabhängig vom 200er-Limit der Log-Liste
workoutsRouter.get('/logs/dates', (req, res) => {
  const rows = getDb()
    .prepare('SELECT DISTINCT date FROM workout_logs WHERE user_id = ? ORDER BY date')
    .all(req.userId as number) as { date: string }[];
  res.json({ dates: rows.map((r) => r.date) });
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
  // Gesamtzahl der Trainingstage (unabhängig vom LIMIT) — für "Trainings gesamt"
  const { n: totalDates } = db
    .prepare('SELECT COUNT(DISTINCT date) AS n FROM workout_logs WHERE user_id = ?')
    .get(userId) as { n: number };
  res.json({ logs: rows, totalDates });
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
  // Drag&Drop-Position mitnehmen: Tausch-Ziel (to) erbt den Platz der Original-Uebung (from)
  db.prepare('DELETE FROM workout_order WHERE user_id = ? AND date = ? AND exercise_id = ?').run(req.userId as number, date, to);
  db.prepare('UPDATE workout_order SET exercise_id = ? WHERE user_id = ? AND date = ? AND exercise_id = ?').run(
    to,
    req.userId as number,
    date,
    from,
  );
  res.status(201).json({ swaps: swapsFor(db, req.userId as number, date) });
});

// --- Übung komplett aus einem Trainingstag entfernen (nicht aus der DB) ---

workoutsRouter.post('/drops', (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const date = typeof b.date === 'string' && DATE_RE.test(b.date) ? b.date : todayISO();
  const exercise = String(b.exercise ?? '');
  if (!exercise) {
    res.status(400).json({ error: 'exercise fehlt' });
    return;
  }
  const db = getDb();
  if (!db.prepare('SELECT id FROM exercises WHERE id = ?').get(exercise)) {
    res.status(400).json({ error: 'Unbekannte exercise_id' });
    return;
  }
  db.prepare(
    `INSERT OR IGNORE INTO workout_drops (user_id, date, exercise_id, created_at) VALUES (?, ?, ?, datetime('now'))`,
  ).run(req.userId as number, date, exercise);
  res.status(201).json({ drops: dropsFor(db, req.userId as number, date) });
});

// --- V2a: Übung ad hoc zu einem Trainingstag hinzufügen / wieder entfernen ---

workoutsRouter.post('/adds', (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const date = typeof b.date === 'string' && DATE_RE.test(b.date) ? b.date : todayISO();
  const exercise = String(b.exercise ?? '');
  if (!exercise) {
    res.status(400).json({ error: 'exercise fehlt' });
    return;
  }
  const db = getDb();
  if (!db.prepare('SELECT id FROM exercises WHERE id = ?').get(exercise)) {
    res.status(400).json({ error: 'Unbekannte exercise_id' });
    return;
  }
  db.prepare(
    `INSERT OR IGNORE INTO workout_adds (user_id, date, exercise_id, created_at) VALUES (?, ?, ?, datetime('now'))`,
  ).run(req.userId as number, date, exercise);
  res.status(201).json(dayPlan(db, req.userId as number, date));
});

workoutsRouter.delete('/adds/:date/:exercise', (req, res) => {
  const { date, exercise } = req.params;
  if (!DATE_RE.test(date ?? '')) {
    res.status(400).json({ error: 'ungültiges Datum' });
    return;
  }
  getDb()
    .prepare('DELETE FROM workout_adds WHERE user_id = ? AND date = ? AND exercise_id = ?')
    .run(req.userId as number, date, exercise);
  res.json(dayPlan(getDb(), req.userId as number, date as string));
});

workoutsRouter.delete('/drops/:date/:exercise', (req, res) => {
  const { date, exercise } = req.params;
  if (!DATE_RE.test(date ?? '')) {
    res.status(400).json({ error: 'ungültiges Datum' });
    return;
  }
  const db = getDb();
  db.prepare('DELETE FROM workout_drops WHERE user_id = ? AND date = ? AND exercise_id = ?').run(
    req.userId as number,
    date,
    exercise,
  );
  res.json({ drops: dropsFor(db, req.userId as number, date as string) });
});

// --- Übungs-Reihenfolge pro Datum ändern (Drag & Drop) — sessionübergreifend in workout_order ---

workoutsRouter.post('/reorder', (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const date = typeof b.date === 'string' && DATE_RE.test(b.date) ? b.date : todayISO();
  const raw = Array.isArray(b.order) ? b.order.map((x) => String(x)) : [];
  const order = [...new Set(raw)]; // Duplikate verwerfen
  if (order.length === 0) {
    res.status(400).json({ error: 'order fehlt (Liste von exercise_ids)' });
    return;
  }
  const db = getDb();
  const exists = db.prepare('SELECT id FROM exercises WHERE id = ?');
  for (const id of order) {
    if (!exists.get(id)) {
      res.status(400).json({ error: `Unbekannte exercise_id: ${id}` });
      return;
    }
  }
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM workout_order WHERE user_id = ? AND date = ?').run(req.userId as number, date);
    const ins = db.prepare('INSERT INTO workout_order (user_id, date, exercise_id, position) VALUES (?, ?, ?, ?)');
    order.forEach((id, i) => ins.run(req.userId as number, date, id, i));
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  res.json(dayPlan(db, req.userId as number, date));
});

workoutsRouter.delete('/swaps/:date/:from', (req, res) => {
  const { date, from } = req.params;
  if (!DATE_RE.test(date ?? '')) {
    res.status(400).json({ error: 'ungültiges Datum' });
    return;
  }
  const db = getDb();
  const userId = req.userId as number;
  const sw = db.prepare('SELECT to_exercise FROM workout_swaps WHERE user_id = ? AND date = ? AND from_exercise = ?').get(userId, date, from) as
    | { to_exercise: string }
    | undefined;
  db.prepare('DELETE FROM workout_swaps WHERE user_id = ? AND date = ? AND from_exercise = ?').run(userId, date, from);
  // Unswap: Original-Uebung (from) erbt den Platz zurueck, den das Tausch-Ziel (to) hatte
  if (sw) {
    db.prepare('DELETE FROM workout_order WHERE user_id = ? AND date = ? AND exercise_id = ?').run(userId, date, from);
    db.prepare('UPDATE workout_order SET exercise_id = ? WHERE user_id = ? AND date = ? AND exercise_id = ?').run(
      from,
      userId,
      date,
      sw.to_exercise,
    );
  }
  res.json({ swaps: swapsFor(db, userId, date as string) });
});
