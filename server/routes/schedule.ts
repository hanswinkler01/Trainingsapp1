import { Router } from 'express';
import { getDb } from '../db.ts';
import { generatePlan, planLabels } from '../plan.ts';

/**
 * server/routes/schedule.ts — Trainingstage & Verschiebungen (pro User, req.userId as number)
 *
 * Konvention: weekday 0 = Montag .. 6 = Sonntag.
 *
 * GET    /api/schedule                  — { days, overrides, today }
 * PUT    /api/schedule/days             — { weekdays: number[] } ersetzt die Trainingstage des Users
 * POST   /api/schedule/move             — { from, to } verschiebt das Training von `from` nach `to`
 * DELETE /api/schedule/overrides/:date  — Verschiebung/Ruhetag an einem Datum aufheben
 */

export const scheduleRouter = Router();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const wdOf = (date: string): number => (new Date(date + 'T12:00:00').getDay() + 6) % 7;
const todayISO = (): string => {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

interface DayRow {
  weekday: number;
  label: string;
}
interface OverrideRow {
  date: string;
  weekday: number;
}

/** Aktueller Stand: Tage, Verschiebungen, Info für heute — nur Daten des Users. */
function scheduleInfo(userId: number) {
  const db = getDb();
  const days = db
    .prepare('SELECT weekday, label FROM training_days WHERE user_id = ? ORDER BY weekday')
    .all(userId) as unknown as DayRow[];
  const overrides = db
    .prepare('SELECT date, weekday FROM training_overrides WHERE user_id = ? ORDER BY date')
    .all(userId) as unknown as OverrideRow[];
  const t = todayISO();
  const wd = wdOf(t);
  const ov = overrides.find((o) => o.date === t);
  const effWd = ov ? ov.weekday : wd;
  const effDay = days.find((d) => d.weekday === effWd);
  // Trainingstag = Override >= 0, oder regulärer Trainingstag an diesem Wochentag
  const isTrainingDay = ov ? ov.weekday >= 0 : !!days.find((d) => d.weekday === wd);
  return {
    days,
    overrides,
    planLabels: planLabels(db, userId),
    today: {
      date: t,
      weekday: wd,
      isTrainingDay,
      label: ov ? (ov.weekday < 0 ? 'Ruhetag' : (effDay?.label ?? 'Training')) : (days.find((d) => d.weekday === wd)?.label ?? 'Ruhetag'),
    },
  };
}

scheduleRouter.get('/', (req, res) => {
  res.json(scheduleInfo(req.userId as number));
});

scheduleRouter.put('/days', (req, res) => {
  const wds = (req.body as Record<string, unknown> | undefined)?.weekdays;
  if (
    !Array.isArray(wds) ||
    wds.length === 0 ||
    !wds.every((w) => Number.isInteger(w) && w >= 0 && w <= 6) ||
    new Set(wds).size !== wds.length
  ) {
    res.status(400).json({ error: 'weekdays: nicht-leeres Array aus eindeutigen Werten 0..6' });
    return;
  }
  const db = getDb();
  const userId = req.userId as number;
  db.prepare('DELETE FROM training_days WHERE user_id = ?').run(userId);
  const stmt = db.prepare('INSERT INTO training_days (user_id, weekday, label) VALUES (?, ?, ?)');
  [...wds.map(Number)].sort((a, b) => a - b).forEach((w, i) => stmt.run(userId, w, `Training ${'ABCDEFG'[i]}`));
  generatePlan(db, userId); // Split an die neue Anzahl Tage anpassen
  res.json(scheduleInfo(userId));
});

scheduleRouter.post('/move', (req, res) => {
  const { from, to } = (req.body ?? {}) as Record<string, unknown>;
  if (typeof from !== 'string' || typeof to !== 'string' || !DATE_RE.test(from) || !DATE_RE.test(to) || from === to) {
    res.status(400).json({ error: 'from/to als yyyy-mm-dd, verschieden' });
    return;
  }
  const db = getDb();
  const userId = req.userId as number;
  const ovFrom = db.prepare('SELECT weekday FROM training_overrides WHERE user_id = ? AND date = ?').get(userId, from) as
    | { weekday: number }
    | undefined;
  const wd = ovFrom ? ovFrom.weekday : wdOf(from);
  // Ziel-Datum bekommt das Training
  db.prepare('INSERT OR REPLACE INTO training_overrides (user_id, date, weekday) VALUES (?, ?, ?)').run(userId, to, wd);
  // Ursprung: Ruhetag (wenn dort regulär trainiert würde), sonst Verschiebung zurücknehmen
  if (!ovFrom) {
    const isTrainingWd = db.prepare('SELECT 1 AS x FROM training_days WHERE user_id = ? AND weekday = ?').get(userId, wdOf(from));
    if (isTrainingWd) db.prepare('INSERT OR REPLACE INTO training_overrides (user_id, date, weekday) VALUES (?, ?, -1)').run(userId, from);
  } else {
    db.prepare('DELETE FROM training_overrides WHERE user_id = ? AND date = ?').run(userId, from);
  }
  res.json(scheduleInfo(userId));
});

scheduleRouter.delete('/overrides/:date', (req, res) => {
  if (!DATE_RE.test(req.params.date ?? '')) {
    res.status(400).json({ error: 'ungültiges Datum' });
    return;
  }
  const userId = req.userId as number;
  getDb().prepare('DELETE FROM training_overrides WHERE user_id = ? AND date = ?').run(userId, req.params.date);
  res.json(scheduleInfo(userId));
});
