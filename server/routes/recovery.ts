import { Router } from 'express';
import { getDb } from '../db.ts';
import {
  acwrFromDailyLoads,
  bodyAverages,
  dailyLoads,
  ensureUserParams,
  gamification,
  goalAttainment,
  hfZonesForUser,
  learnMuscleRates,
  learnUserParams,
  mergeWatchMetric,
  mobilityLoad,
  muscleGroupAttainment,
  mondayOfISO,
  progressionGuards,
  rpeAvgFromLogs,
  shiftDateISO,
  trimpLoad,
  updateWeek,
  weekIndexOf,
} from '../../shared/algorithm.js';
import { CFG } from '../../shared/config.ts';
import { applyWeightChange } from './profile.ts';
import { todayISO } from './weight.ts';

/**
 * server/routes/recovery.ts — V1 des mitlernenden Algorithmus (Spec §5.2 + body_metrics).
 *
 * GET    /api/recovery/body-metrics           — alle Einträge des Users, aufsteigend
 * POST   /api/recovery/body-metrics           — Upsert pro Tag { date?, schlaf_h?, hrv_ms?,
 *                                               schritte?, gewicht_kg?, muskelkater?, quelle? }
 *                                               gewicht_kg landet zusätzlich in weight_logs;
 *                                               für heute auch in user_profile.weight_kg + Ziel-Neuberechnung
 * DELETE /api/recovery/body-metrics/:date     — Eintrag eines Tages löschen
 * GET    /api/recovery/status                 — Adaptations-Status: ACWR (7d/28d), RPE-Ø,
 *                                               Schlaf-/Kater-Ø, user_params, Guardrails,
 *                                               aktuelle Woche/Phase + Deload-Vorschau
 * POST   /api/recovery/week-update            — Wochen-Update ausführen (Spec §5.2):
 *                                               plant plan_weeks-Zeile + lernt user_params
 *                                               (idempotent pro Woche, UNIQUE week_start)
 * GET    /api/recovery/locks                  — gesperrte Übungen (Guardrail Spec §5.4)
 * POST   /api/recovery/locks                  — { exercise_id, reason? } — Übung sperren
 * DELETE /api/recovery/locks/:exerciseId      — Sperre aufheben
 *
 * V2 (Watch-Daten via Health Connect, Spec §2):
 * POST   /api/recovery/sync                   — Batch-Sync aus der App (Capacitor-Plugin):
 *                                               { metrics: [{date, schlaf_h?, hrv_ms?, schritte?}],
 *                                                 cardio:  [{date, dauer_min, hf_avg?}] }
 *                                               quelle='watch'; manuelle App-Einträge gewinnen
 *                                               pro Feld (mergeWatchMetric). Cardio -> cardio_logs
 *                                               (TRIMP fließt in dailyLoads/ACWR ein).
 * GET    /api/recovery/cardio                 — Cardio-Sessions des Users
 * POST   /api/recovery/cardio                 — manuelle Session { dauer_min, hf_avg?, gefuehl? 1–5 } (V2a: +Gefühl)
 * DELETE /api/recovery/cardio/:id             — Cardio-Session löschen
 *
 * V2a (Cardio + Mobility, Spec V2 §1–4):
 * GET    /api/recovery/mobility               — Mobility-Sessions des Users
 * POST   /api/recovery/mobility               — { dauer_min, exercise_id?, kater? 0–3 } — Kater wird als
 *                                               body_metrics.muskelkater des Tages gespiegelt
 * DELETE /api/recovery/mobility/:id           — Mobility-Session löschen
 * Wochen-Update: decision enthält kraftFactor / cardioDauerFactor / mobilityDauerMin /
 * dauerProgressionMin + akkumulierten dauerBonusMin (wird in dayPlan auf dauer_min gerechnet);
 * dailyLoads zählt Mobility (dauer_min × 2) zum Tages-Load (ACWR).
 */

export const recoveryRouter = Router();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface BodyMetricRow {
  id: number;
  user_id: number;
  date: string;
  schlaf_h: number | null;
  hrv_ms: number | null;
  schritte: number | null;
  gewicht_kg: number | null;
  muskelkater: number | null;
  quelle: string;
  created_at: string;
}

interface PlanWeekRow {
  id: number;
  user_id: number;
  week_start: string;
  woche: number;
  phase: 'aufbau' | 'deload';
  volume_factor: number;
  acwr: number | null;
  reasons: string;
  decision: string;
  status: string;
  created_at: string;
}

/** Alle Adaptations-Eingangsdaten für die laufende Woche (Status + Wochen-Update). */
function adaptationInput(db: ReturnType<typeof getDb>, userId: number, today: string) {
  const user = db.prepare('SELECT created_at FROM users WHERE id = ?').get(userId) as { created_at: string } | undefined;
  const createdAt = user?.created_at ?? `${today} 00:00:00`;
  const woche = weekIndexOf(createdAt, today);
  const weekStart = mondayOfISO(today);
  const from7 = shiftDateISO(today, -6);

  const hf = hfZonesForUser(db, userId); // hf_max = 220 − Alter aus dem Profil
  const daily = dailyLoads(db, userId, 28, today, hf); // chronologisch, Resttage 0, inkl. Cardio-TRIMP + Mobility (V2)
  const cardio7d = cardioSummary(db, userId, shiftDateISO(today, -6), today, hf);
  const mobility7d = mobilitySummary(db, userId, shiftDateISO(today, -6), today);
  const { acute, chronic, acwr } = acwrFromDailyLoads(daily);
  const rpeAvg = rpeAvgFromLogs(db, userId, from7, today);
  const avgs = bodyAverages(db, userId, from7, today);
  const params = ensureUserParams(db, userId) as {
    user_id: number;
    progressionsrate: number;
    acwr_hoch: number;
    rpe_limit: number;
    updated_at: string;
  };

  // "Ziele 2 Wochen in Folge erreicht": letzte und vorletzte abgeschlossene Woche
  const prevStart = shiftDateISO(weekStart, -7);
  const prevPrevStart = shiftDateISO(weekStart, -14);
  const gPrev = goalAttainment(db, userId, prevStart, shiftDateISO(prevStart, 6));
  const gPrevPrev = goalAttainment(db, userId, prevPrevStart, shiftDateISO(prevPrevStart, 6));
  const zieleZweiWochenErreicht = gPrev.erreicht && gPrevPrev.erreicht;
  const lastWeekZielErreicht = gPrev.erreicht;

  // letzte Woche gesteigert? (Guardrail: nie 2 Wochen in Folge bei ACWR > 1,3)
  const prevWeek = db
    .prepare('SELECT decision FROM plan_weeks WHERE user_id = ? AND week_start = ?')
    .get(userId, prevStart) as { decision: string } | undefined;
  let lastWeekProgressed = false;
  try {
    lastWeekProgressed = JSON.parse(prevWeek?.decision ?? '{}').progressed === true;
  } catch {
    lastWeekProgressed = false;
  }

  const guard = progressionGuards({ acwr, params, wochenAlt: woche, katerAvg: avgs.katerAvg, lastWeekProgressed });

  return {
    woche,
    wochenAlt: woche,
    weekStart,
    dailyLoads: daily,
    acute,
    chronic,
    acwr,
    rpeAvg,
    schlafAvg: avgs.schlafAvg,
    hrvAvg: avgs.hrvAvg,
    schritteAvg: avgs.schritteAvg,
    katerAvg: avgs.katerAvg,
    params,
    zieleZweiWochenErreicht,
    lastWeekZielErreicht,
    lastWeekProgressed,
    guard,
    hf,
    cardio7d,
    mobility7d,
  };
}

/** Cardio-TRIMP-Summe + Sessionzahl eines Zeitraums (V2). */
function cardioSummary(db: ReturnType<typeof getDb>, userId: number, fromISO: string, toISO: string, hf: { rest: number; max: number }) {
  const rows = db
    .prepare('SELECT dauer_min, hf_avg FROM cardio_logs WHERE user_id = ? AND date >= ? AND date <= ?')
    .all(userId, fromISO, toISO) as { dauer_min: number; hf_avg: number | null }[];
  const trimp = rows.reduce((s, c) => s + trimpLoad(Number(c.dauer_min), c.hf_avg != null ? Number(c.hf_avg) : null, hf.rest, hf.max), 0);
  return { sessions: rows.length, trimp };
}

/** Mobility-Summary eines Zeitraums (V2a): Sessions, Minuten, Load (dauer_min × 2). */
function mobilitySummary(db: ReturnType<typeof getDb>, userId: number, fromISO: string, toISO: string) {
  const rows = db
    .prepare('SELECT dauer_min FROM mobility_logs WHERE user_id = ? AND date >= ? AND date <= ?')
    .all(userId, fromISO, toISO) as { dauer_min: number }[];
  const min = rows.reduce((s, m) => s + Number(m.dauer_min), 0);
  return { sessions: rows.length, min: Math.round(min), load: Math.round(mobilityLoad(min) * 10) / 10 };
}

// --- body_metrics ---

recoveryRouter.get('/body-metrics', (req, res) => {
  const rows = getDb()
    .prepare('SELECT * FROM body_metrics WHERE user_id = ? ORDER BY date ASC')
    .all(req.userId as number) as unknown as BodyMetricRow[];
  res.json({ entries: rows });
});

recoveryRouter.post('/body-metrics', (req, res, next) => {
  try {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const date = typeof b.date === 'string' && DATE_RE.test(b.date) ? b.date : todayISO();
    const num = (v: unknown) => (v == null || v === '' ? null : Number(v));
    const schlafH = num(b.schlaf_h);
    const hrvMs = num(b.hrv_ms);
    const schritte = num(b.schritte);
    const gewichtKg = num(b.gewicht_kg);
    const kater = b.muskelkater == null || b.muskelkater === '' ? null : Number(b.muskelkater);
    const quelle = b.quelle === 'watch' ? 'watch' : 'app';
    if (schlafH != null && (!Number.isFinite(schlafH) || schlafH < 0 || schlafH > 24)) {
      res.status(400).json({ error: 'schlaf_h muss 0–24 sein' });
      return;
    }
    if (hrvMs != null && (!Number.isFinite(hrvMs) || hrvMs < 0 || hrvMs > 1000)) {
      res.status(400).json({ error: 'hrv_ms muss 0–1000 sein' });
      return;
    }
    if (schritte != null && (!Number.isInteger(schritte) || schritte < 0 || schritte > 200000)) {
      res.status(400).json({ error: 'schritte muss eine ganze Zahl 0–200000 sein' });
      return;
    }
    if (gewichtKg != null && (!Number.isFinite(gewichtKg) || gewichtKg < 20 || gewichtKg > 500)) {
      res.status(400).json({ error: 'gewicht_kg muss 20–500 sein' });
      return;
    }
    if (kater != null && (!Number.isInteger(kater) || kater < 0 || kater > 3)) {
      res.status(400).json({ error: 'muskelkater muss eine ganze Zahl 0–3 sein' });
      return;
    }
    const db = getDb();
    const userId = req.userId as number;
    // Upsert pro Tag: vorhandene Werte mergen (nur übergebene Felder ändern sich)
    const existing = db.prepare('SELECT * FROM body_metrics WHERE user_id = ? AND date = ?').get(userId, date) as
      | BodyMetricRow
      | undefined;
    const merged = {
      schlaf_h: schlafH ?? existing?.schlaf_h ?? null,
      hrv_ms: hrvMs ?? existing?.hrv_ms ?? null,
      schritte: schritte ?? existing?.schritte ?? null,
      gewicht_kg: gewichtKg ?? existing?.gewicht_kg ?? null,
      muskelkater: kater ?? existing?.muskelkater ?? null,
      quelle: existing?.quelle === 'watch' && quelle === 'app' ? 'watch' : quelle, // Watch-Daten nicht überschreiben
    };
    db.prepare(
      `INSERT INTO body_metrics (user_id, date, schlaf_h, hrv_ms, schritte, gewicht_kg, muskelkater, quelle)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, date) DO UPDATE SET
         schlaf_h = excluded.schlaf_h, hrv_ms = excluded.hrv_ms, schritte = excluded.schritte,
         gewicht_kg = excluded.gewicht_kg, muskelkater = excluded.muskelkater, quelle = excluded.quelle,
         created_at = datetime('now')`,
    ).run(userId, date, merged.schlaf_h, merged.hrv_ms, merged.schritte, merged.gewicht_kg, merged.muskelkater, merged.quelle);
    // Gewicht aus dem Check-in ans Tracking koppeln: weight_logs-Upsert + (für heute) Profil-Gewicht & Ziele
    if (gewichtKg != null) {
      db.prepare(
        `INSERT INTO weight_logs (user_id, date, weight_kg) VALUES (?, ?, ?)
         ON CONFLICT(user_id, date) DO UPDATE SET weight_kg = excluded.weight_kg, created_at = datetime('now')`,
      ).run(userId, date, gewichtKg);
      if (date === todayISO()) applyWeightChange(db, userId, gewichtKg);
    }
    const row = db.prepare('SELECT * FROM body_metrics WHERE user_id = ? AND date = ?').get(userId, date);
    res.status(201).json({ entry: row });
  } catch (err) {
    next(err);
  }
});

recoveryRouter.delete('/body-metrics/:date', (req, res) => {
  if (!DATE_RE.test(req.params.date ?? '')) {
    res.status(400).json({ error: 'ungültiges Datum' });
    return;
  }
  const info = getDb()
    .prepare('DELETE FROM body_metrics WHERE user_id = ? AND date = ?')
    .run(req.userId as number, req.params.date);
  if (Number(info.changes) === 0) {
    res.status(404).json({ error: 'Eintrag nicht gefunden' });
    return;
  }
  res.json({ ok: true });
});

// --- Adaptations-Status (Dashboard: ACWR, Ø-Werte, Guardrails, Deload-Vorschau) ---

recoveryRouter.get('/status', (req, res, next) => {
  try {
    const db = getDb();
    const userId = req.userId as number;
    const today = todayISO();
    const input = adaptationInput(db, userId, today);
    const currentWeek = db
      .prepare('SELECT * FROM plan_weeks WHERE user_id = ? AND week_start = ?')
      .get(userId, input.weekStart) as PlanWeekRow | undefined;
    // Vorschau: komplettes updateWeek-Ergebnis für die laufende Woche
    const preview = updateWeek({
      woche: input.woche,
      dailyLoads: input.dailyLoads,
      rpeAvg: input.rpeAvg,
      schlafAvg: input.schlafAvg,
      katerAvg: input.katerAvg,
      zieleZweiWochenErreicht: input.zieleZweiWochenErreicht,
      lastWeekProgressed: input.lastWeekProgressed,
      params: input.params,
      wochenAlt: input.wochenAlt,
    });
    const locks = db
      .prepare(
        `SELECT l.exercise_id, l.reason, l.created_at, e.name FROM exercise_locks l
         JOIN exercises e ON e.id = l.exercise_id WHERE l.user_id = ? ORDER BY l.created_at`,
      )
      .all(userId);
    const bodyToday = db.prepare('SELECT * FROM body_metrics WHERE user_id = ? AND date = ?').get(userId, today) as
      | BodyMetricRow
      | undefined;
    res.json({
      cardio7d: input.cardio7d, // V2: Cardio-TRIMP 7d (kommt über dailyLoads in den ACWR)
      mobility7d: input.mobility7d, // V2a: Mobility 7d (Minuten + Load dauer_min × 2)
      hf: input.hf,
      today,
      weekStart: input.weekStart,
      woche: input.woche,
      acute: input.acute,
      chronic: input.chronic,
      acwr: input.acwr,
      rpeAvg: input.rpeAvg,
      schlafAvg: input.schlafAvg,
      hrvAvg: input.hrvAvg,
      schritteAvg: input.schritteAvg,
      katerAvg: input.katerAvg,
      zieleZweiWochenErreicht: input.zieleZweiWochenErreicht,
      params: input.params,
      guard: input.guard,
      currentWeek: currentWeek ?? null,
      preview,
      locks,
      bodyToday: bodyToday ?? null,
    });
  } catch (err) {
    next(err);
  }
});

// --- Wochen-Update ausführen (einmal pro Woche, idempotent pro week_start) ---

recoveryRouter.post('/week-update', (req, res, next) => {
  try {
    const db = getDb();
    const userId = req.userId as number;
    const today = todayISO();
    const input = adaptationInput(db, userId, today);

    const existing = db
      .prepare('SELECT * FROM plan_weeks WHERE user_id = ? AND week_start = ?')
      .get(userId, input.weekStart) as PlanWeekRow | undefined;
    if (existing) {
      const params = db.prepare('SELECT * FROM user_params WHERE user_id = ?').get(userId);
      res.json({ week: existing, params, decision: JSON.parse(existing.decision || '{}'), alreadyApplied: true });
      return;
    }

    const decision = {
      ...updateWeek({
        woche: input.woche,
        dailyLoads: input.dailyLoads,
        rpeAvg: input.rpeAvg,
        schlafAvg: input.schlafAvg,
        katerAvg: input.katerAvg,
        zieleZweiWochenErreicht: input.zieleZweiWochenErreicht,
        lastWeekProgressed: input.lastWeekProgressed,
        params: input.params,
        wochenAlt: input.wochenAlt,
      }),
      zieleErreicht: input.lastWeekZielErreicht, // V3: Lern-Historie (learnUserParams) zählt Erfolge
      dauerBonusMin: 0, // V2: akkumulierter Dauer-Bonus (Cardio/Mobility +5 min alle 2 Wochen bei ACWR < 1,0)
    };
    // V2: dauerBonusMin über die Wochen akkumulieren (Basis: dauerProgressionMin dieser Woche)
    const prevWeekRow = db
      .prepare('SELECT decision FROM plan_weeks WHERE user_id = ? AND week_start = ?')
      .get(userId, shiftDateISO(input.weekStart, -7)) as { decision: string } | undefined;
    let prevBonus = 0;
    try {
      prevBonus = Math.max(0, Number(JSON.parse(prevWeekRow?.decision ?? '{}').dauerBonusMin ?? 0));
    } catch {
      prevBonus = 0;
    }
    decision.dauerBonusMin = Math.min(prevBonus + decision.dauerProgressionMin, CFG.ADAPTATION.dauerBonusMax);

    db.prepare(
      `INSERT INTO plan_weeks (user_id, week_start, woche, phase, volume_factor, acwr, reasons, decision, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'aktiv')`,
    ).run(
      userId,
      input.weekStart,
      decision.woche,
      decision.phase,
      decision.volumeFactor,
      decision.acwr,
      JSON.stringify(decision.reasons),
      JSON.stringify(decision),
    );
    const week = db
      .prepare('SELECT * FROM plan_weeks WHERE user_id = ? AND week_start = ?')
      .get(userId, input.weekStart) as unknown as PlanWeekRow;

    // Mitlernende Schicht (Spec §5.3): user_params aus den letzten 4–8 Wochen-Entscheidungen
    const historyRows = db
      .prepare('SELECT decision, phase FROM plan_weeks WHERE user_id = ? ORDER BY woche DESC LIMIT 8')
      .all(userId) as { decision: string; phase: string }[];
    const history = historyRows
      .map((r) => {
        try {
          const d = JSON.parse(r.decision || '{}');
          return {
            zieleErreicht: d.zieleErreicht ?? d.progressed === true,
            acwr: d.acwr ?? null,
            rpeAvg: d.rpeAvg ?? null,
            deload: r.phase === 'deload',
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .reverse() as { zieleErreicht: boolean; acwr: number | null; rpeAvg: number | null; deload: boolean }[];
    const learned = learnUserParams(history, decision.paramsNeu);
    db.prepare(
      `INSERT INTO user_params (user_id, progressionsrate, acwr_hoch, rpe_limit, updated_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         progressionsrate = excluded.progressionsrate, acwr_hoch = excluded.acwr_hoch,
         rpe_limit = excluded.rpe_limit, updated_at = datetime('now')`,
    ).run(userId, learned.progressionsrate, learned.acwr_hoch, learned.rpe_limit);
    const params = db.prepare('SELECT * FROM user_params WHERE user_id = ?').get(userId);

    // V3: per-Muskelgruppen-Lernen — Zielerreichung der letzten 28 Tage pro Gruppe -> eigene Rate
    const att = muscleGroupAttainment(db, userId, shiftDateISO(today, -27), today);
    const muscleRates = learnMuscleRates(att, learned.progressionsrate);
    const upsertMuscle = db.prepare(
      `INSERT INTO muscle_params (user_id, muscle_group, progressionsrate, success_ratio, sets, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id, muscle_group) DO UPDATE SET
         progressionsrate = excluded.progressionsrate, success_ratio = excluded.success_ratio,
         sets = excluded.sets, updated_at = datetime('now')`,
    );
    for (const [mg, r] of Object.entries(muscleRates)) {
      upsertMuscle.run(userId, mg, r.rate, r.successRatio, r.sets);
    }

    res.status(201).json({ week, params, decision, alreadyApplied: false, muscleRates });
  } catch (err) {
    next(err);
  }
});

// --- exercise_locks (Guardrail Spec §5.4: Schmerzen -> Übung sperren) ---

recoveryRouter.get('/locks', (req, res) => {
  const rows = getDb()
    .prepare(
      `SELECT l.exercise_id, l.reason, l.created_at, e.name FROM exercise_locks l
       JOIN exercises e ON e.id = l.exercise_id WHERE l.user_id = ? ORDER BY l.created_at`,
    )
    .all(req.userId as number);
  res.json({ locks: rows });
});

recoveryRouter.post('/locks', (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const exerciseId = String(b.exercise_id ?? '');
  const reason = typeof b.reason === 'string' && b.reason.trim() ? b.reason.trim().slice(0, 200) : 'Schmerzen/Verletzung';
  const db = getDb();
  if (!exerciseId || !db.prepare('SELECT id FROM exercises WHERE id = ?').get(exerciseId)) {
    res.status(400).json({ error: 'Unbekannte exercise_id' });
    return;
  }
  db.prepare('INSERT OR REPLACE INTO exercise_locks (user_id, exercise_id, reason, created_at) VALUES (?, ?, ?, datetime(\'now\'))').run(
    req.userId as number,
    exerciseId,
    reason,
  );
  const locks = db
    .prepare(
      `SELECT l.exercise_id, l.reason, l.created_at, e.name FROM exercise_locks l
       JOIN exercises e ON e.id = l.exercise_id WHERE l.user_id = ? ORDER BY l.created_at`,
    )
    .all(req.userId as number);
  res.status(201).json({ locks });
});

recoveryRouter.delete('/locks/:exerciseId', (req, res) => {
  const info = getDb()
    .prepare('DELETE FROM exercise_locks WHERE user_id = ? AND exercise_id = ?')
    .run(req.userId as number, req.params.exerciseId ?? '');
  if (Number(info.changes) === 0) {
    res.status(404).json({ error: 'Sperre nicht gefunden' });
    return;
  }
  res.json({ ok: true });
});

// --- V2: Watch-Sync (Health Connect -> Capacitor-Plugin -> dieser Endpunkt) ---

interface SyncMetric {
  date: string;
  schlaf_h?: number | null;
  hrv_ms?: number | null;
  schritte?: number | null;
}
interface SyncCardio {
  date: string;
  dauer_min: number;
  hf_avg?: number | null;
}

const numOrNull = (v: unknown): number | null => (v == null || v === '' ? null : Number(v));

function validMetric(m: SyncMetric): string | null {
  if (!DATE_RE.test(String(m?.date ?? ''))) return 'ungültiges Datum in metrics';
  const s = numOrNull(m.schlaf_h);
  if (s != null && (!Number.isFinite(s) || s < 0 || s > 24)) return 'schlaf_h muss 0–24 sein';
  const h = numOrNull(m.hrv_ms);
  if (h != null && (!Number.isFinite(h) || h < 0 || h > 1000)) return 'hrv_ms muss 0–1000 sein';
  const st = numOrNull(m.schritte);
  if (st != null && (!Number.isInteger(st) || st < 0 || st > 200000)) return 'schritte muss 0–200000 sein';
  return null;
}

function validCardio(c: SyncCardio): string | null {
  if (!DATE_RE.test(String(c?.date ?? ''))) return 'ungültiges Datum in cardio';
  const d = Number(c?.dauer_min);
  if (!Number.isFinite(d) || d <= 0 || d > 600) return 'dauer_min muss > 0 und <= 600 sein';
  const hf = numOrNull(c.hf_avg);
  if (hf != null && (!Number.isFinite(hf) || hf < 30 || hf > 220)) return 'hf_avg muss 30–220 sein';
  return null;
}

recoveryRouter.post('/sync', (req, res, next) => {
  try {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const metrics = Array.isArray(b.metrics) ? (b.metrics as SyncMetric[]) : [];
    const cardio = Array.isArray(b.cardio) ? (b.cardio as SyncCardio[]) : [];
    if (metrics.length === 0 && cardio.length === 0) {
      res.status(400).json({ error: 'metrics und cardio fehlen/leer' });
      return;
    }
    if (metrics.length > 62 || cardio.length > 500) {
      res.status(400).json({ error: 'zu viele Einträge (metrics max 62, cardio max 500)' });
      return;
    }
    for (const m of metrics) {
      const err = validMetric(m);
      if (err) {
        res.status(400).json({ error: err });
        return;
      }
    }
    for (const c of cardio) {
      const err = validCardio(c);
      if (err) {
        res.status(400).json({ error: err });
        return;
      }
    }
    const db = getDb();
    const userId = req.userId as number;
    const hf = hfZonesForUser(db, userId);
    let metricsWritten = 0;
    for (const m of metrics) {
      const existing = db.prepare('SELECT * FROM body_metrics WHERE user_id = ? AND date = ?').get(userId, m.date) as
        | BodyMetricRow
        | undefined;
      const merged = mergeWatchMetric(existing, {
        schlaf_h: numOrNull(m.schlaf_h),
        hrv_ms: numOrNull(m.hrv_ms),
        schritte: numOrNull(m.schritte),
      });
      db.prepare(
        `INSERT INTO body_metrics (user_id, date, schlaf_h, hrv_ms, schritte, gewicht_kg, muskelkater, quelle)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, date) DO UPDATE SET
           schlaf_h = excluded.schlaf_h, hrv_ms = excluded.hrv_ms, schritte = excluded.schritte,
           gewicht_kg = excluded.gewicht_kg, muskelkater = excluded.muskelkater, quelle = excluded.quelle,
           created_at = datetime('now')`,
      ).run(userId, m.date, merged.schlaf_h, merged.hrv_ms, merged.schritte, merged.gewicht_kg, merged.muskelkater, merged.quelle);
      metricsWritten++;
    }
    let cardioWritten = 0;
    let trimpTotal = 0;
    const insCardio = db.prepare('INSERT INTO cardio_logs (user_id, date, dauer_min, hf_avg, quelle) VALUES (?, ?, ?, ?, \'watch\')');
    for (const c of cardio) {
      const hfAvg = numOrNull(c.hf_avg);
      insCardio.run(userId, c.date, Number(c.dauer_min), hfAvg);
      trimpTotal += trimpLoad(Number(c.dauer_min), hfAvg, hf.rest, hf.max);
      cardioWritten++;
    }
    res.status(201).json({ ok: true, metrics: metricsWritten, cardio: cardioWritten, trimpTotal: Math.round(trimpTotal * 10) / 10 });
  } catch (err) {
    next(err);
  }
});

recoveryRouter.get('/cardio', (req, res) => {
  const rows = getDb()
    .prepare('SELECT * FROM cardio_logs WHERE user_id = ? ORDER BY date DESC, id DESC LIMIT 200')
    .all(req.userId as number);
  res.json({ entries: rows });
});

recoveryRouter.delete('/cardio/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: 'ungültige id' });
    return;
  }
  const info = getDb()
    .prepare('DELETE FROM cardio_logs WHERE id = ? AND user_id = ?')
    .run(id, req.userId as number);
  if (Number(info.changes) === 0) {
    res.status(404).json({ error: 'Eintrag nicht gefunden' });
    return;
  }
  res.json({ ok: true });
});

// Manuelle Cardio-Session (Fallback, quelle 'app') — z. B. geplante Cardio-Einheit aus dem Plan.
// V2a-Logging: dauer_min + hf_avg + gefuehl (Gefühl 1–5, optional)
recoveryRouter.post('/cardio', (req, res, next) => {
  try {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const date = typeof b.date === 'string' && DATE_RE.test(b.date) ? b.date : todayISO();
    const dauer = Number(b.dauer_min);
    const hfAvg = numOrNull(b.hf_avg);
    const gefuehl = numOrNull(b.gefuehl);
    if (!Number.isFinite(dauer) || dauer <= 0 || dauer > 600) {
      res.status(400).json({ error: 'dauer_min muss > 0 und <= 600 sein' });
      return;
    }
    if (hfAvg != null && (!Number.isFinite(hfAvg) || hfAvg < 30 || hfAvg > 220)) {
      res.status(400).json({ error: 'hf_avg muss 30–220 sein' });
      return;
    }
    if (gefuehl != null && (!Number.isInteger(gefuehl) || gefuehl < 1 || gefuehl > 5)) {
      res.status(400).json({ error: 'gefuehl muss eine ganze Zahl 1–5 sein' });
      return;
    }
    const db = getDb();
    const info = db
      .prepare("INSERT INTO cardio_logs (user_id, date, dauer_min, hf_avg, gefuehl, quelle) VALUES (?, ?, ?, ?, ?, 'app')")
      .run(req.userId as number, date, dauer, hfAvg, gefuehl);
    const row = db.prepare('SELECT * FROM cardio_logs WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json({ entry: row });
  } catch (err) {
    next(err);
  }
});

// --- V2a: Mobility-Sessions (manuelles Logging: Dauer + Kater 0–3, Spec V2 §4) ---

recoveryRouter.get('/mobility', (req, res) => {
  const rows = getDb()
    .prepare(
      `SELECT m.*, e.name AS exercise_name FROM mobility_logs m
       LEFT JOIN exercises e ON e.id = m.exercise_id
       WHERE m.user_id = ? ORDER BY m.date DESC, m.id DESC LIMIT 200`,
    )
    .all(req.userId as number);
  res.json({ entries: rows });
});

recoveryRouter.post('/mobility', (req, res, next) => {
  try {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const date = typeof b.date === 'string' && DATE_RE.test(b.date) ? b.date : todayISO();
    const dauer = Number(b.dauer_min);
    const kater = numOrNull(b.kater);
    const exerciseId = b.exercise_id != null && String(b.exercise_id) !== '' ? String(b.exercise_id) : null;
    if (!Number.isFinite(dauer) || dauer <= 0 || dauer > 600) {
      res.status(400).json({ error: 'dauer_min muss > 0 und <= 600 sein' });
      return;
    }
    if (kater != null && (!Number.isInteger(kater) || kater < 0 || kater > 3)) {
      res.status(400).json({ error: 'kater muss eine ganze Zahl 0–3 sein' });
      return;
    }
    const db = getDb();
    const userId = req.userId as number;
    if (exerciseId && !db.prepare('SELECT id FROM exercises WHERE id = ?').get(exerciseId)) {
      res.status(400).json({ error: 'Unbekannte exercise_id' });
      return;
    }
    const info = db
      .prepare("INSERT INTO mobility_logs (user_id, date, exercise_id, dauer_min, kater, quelle) VALUES (?, ?, ?, ?, ?, 'app')")
      .run(userId, date, exerciseId, dauer, kater);
    // Kater spiegeln: body_metrics.muskelkater des Tages (fließt in das Wochen-Update ein);
    // ein reiner Watch-Eintrag (quelle 'watch') bleibt dabei unberührt
    if (kater != null) {
      db.prepare(
        `INSERT INTO body_metrics (user_id, date, muskelkater, quelle) VALUES (?, ?, ?, 'app')
         ON CONFLICT(user_id, date) DO UPDATE SET muskelkater = excluded.muskelkater,
           quelle = CASE WHEN body_metrics.quelle = 'watch' THEN body_metrics.quelle ELSE excluded.quelle END,
           created_at = datetime('now')`,
      ).run(userId, date, kater);
    }
    const row = db.prepare('SELECT * FROM mobility_logs WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json({ entry: row });
  } catch (err) {
    next(err);
  }
});

recoveryRouter.delete('/mobility/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    res.status(400).json({ error: 'ungültige id' });
    return;
  }
  const info = getDb()
    .prepare('DELETE FROM mobility_logs WHERE id = ? AND user_id = ?')
    .run(id, req.userId as number);
  if (Number(info.changes) === 0) {
    res.status(404).json({ error: 'Eintrag nicht gefunden' });
    return;
  }
  res.json({ ok: true });
});

// --- V3: Lern-Historie (user_params aus den letzten 4–8 Wochen, Spec §5.3) ---

recoveryRouter.get('/learning', (req, res, next) => {
  try {
    const db = getDb();
    const userId = req.userId as number;
    const rows = db
      .prepare('SELECT week_start, woche, phase, volume_factor, acwr, reasons, decision FROM plan_weeks WHERE user_id = ? ORDER BY woche DESC LIMIT 8')
      .all(userId) as { week_start: string; woche: number; phase: string; volume_factor: number; acwr: number | null; reasons: string; decision: string }[];
    interface HistoryEntry {
      weekStart: string;
      woche: number;
      phase: string;
      volumeFactor: number;
      acwr: number | null;
      rpeAvg: number | null;
      schlafAvg: number | null;
      katerAvg: number | null;
      zieleErreicht: boolean;
      progressed: boolean;
      reasons: string[];
    }
    const history = rows
      .map((r): HistoryEntry | null => {
        try {
          const d = JSON.parse(r.decision || '{}');
          return {
            weekStart: r.week_start,
            woche: r.woche,
            phase: r.phase,
            volumeFactor: r.volume_factor,
            acwr: r.acwr,
            rpeAvg: d.rpeAvg ?? null,
            schlafAvg: d.schlafAvg ?? null,
            katerAvg: d.katerAvg ?? null,
            zieleErreicht: d.zieleErreicht ?? d.progressed === true,
            progressed: d.progressed === true,
            reasons: JSON.parse(r.reasons || '[]') as string[],
          };
        } catch {
          return null;
        }
      })
      .filter((h): h is HistoryEntry => h != null)
      .reverse();
    const params = ensureUserParams(db, userId) as { progressionsrate: number; acwr_hoch: number; rpe_limit: number; updated_at: string };
    const learnedPreview = learnUserParams(
      history.map((h) => ({ zieleErreicht: h.zieleErreicht, acwr: h.acwr, rpeAvg: h.rpeAvg, deload: h.phase === 'deload' })),
      params,
    );
    res.json({ history, params, learnedPreview });
  } catch (err) {
    next(err);
  }
});

// --- V3: Gamification (Level, XP, Badges) ---

recoveryRouter.get('/gamification', (req, res, next) => {
  try {
    res.json(gamification(getDb(), req.userId as number));
  } catch (err) {
    next(err);
  }
});

// --- V3: per-Muskelgruppen-Lernen — Stand + gelernte Raten (Spec §5.3 erweitert) ---

recoveryRouter.get('/muscle-learning', (req, res, next) => {
  try {
    const db = getDb();
    const userId = req.userId as number;
    const today = todayISO();
    const from = shiftDateISO(today, -27);
    const attainment = muscleGroupAttainment(db, userId, from, today);
    const stored = db
      .prepare('SELECT muscle_group, progressionsrate, success_ratio, sets, updated_at FROM muscle_params WHERE user_id = ?')
      .all(userId) as { muscle_group: string; progressionsrate: number; success_ratio: number | null; sets: number; updated_at: string }[];
    const params = ensureUserParams(db, userId) as { progressionsrate: number };
    const learned = learnMuscleRates(attainment, params.progressionsrate);
    res.json({
      window: { from, to: today },
      baseRate: params.progressionsrate,
      groups: Object.entries(attainment).map(([muscle_group, a]) => ({
        muscle_group,
        sets: a.sets,
        successRatio: a.successRatio,
        avgRir: a.avgRir,
        storedRate: stored.find((s) => s.muscle_group === muscle_group)?.progressionsrate ?? null,
        learnedRate: learned[muscle_group]?.rate ?? params.progressionsrate,
        changed: learned[muscle_group]?.changed ?? false,
      })),
    });
  } catch (err) {
    next(err);
  }
});