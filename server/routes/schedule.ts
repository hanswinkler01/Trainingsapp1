import { Router } from 'express';
import { getDb } from '../db.ts';

/**
 * server/routes/schedule.ts — Trainingstage & Verschiebungen
 *
 * Konvention: weekday 0 = Montag .. 6 = Sonntag.
 *
 * GET    /api/schedule                  — { days, overrides, today }
 * PUT    /api/schedule/days             — { weekdays: number[] } ersetzt die Trainingstage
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

/** Aktueller Stand: Tage, Verschiebungen, Info für heute. */
function scheduleInfo() {
  const db = getDb();
  const days = db.prepare('SELECT weekday, label FROM training_days ORDER BY weekday').all() as unknown as DayRow[];
  const overrides = db.prepare('SELECT date, weekday FROM training_overrides ORDER BY date').all() as unknown as OverrideRow[];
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
    today: {
      date: t,
      weekday: wd,
      isTrainingDay,
      label: ov ? (ov.weekday < 0 ? 'Ruhetag' : (effDay?.label ?? 'Training')) : (days.find((d) => d.weekday === wd)?.label ?? 'Ruhetag'),
    },
  };
}

scheduleRouter.get('/', (_req, res) => {
  res.json(scheduleInfo());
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
  db.prepare('DELETE FROM training_days').run();
  const stmt = db.prepare('INSERT INTO training_days (weekday, label) VALUES (?, ?)');
  [...wds.map(Number)].sort((a, b) => a - b).forEach((w, i) => stmt.run(w, `Training ${'ABCDEFG'[i]}`));
  res.json(scheduleInfo());
});

scheduleRouter.post('/move', (req, res) => {
  const { from, to } = (req.body ?? {}) as Record<string, unknown>;
  if (typeof from !== 'string' || typeof to !== 'string' || !DATE_RE.test(from) || !DATE_RE.test(to) || from === to) {
    res.status(400).json({ error: 'from/to als yyyy-mm-dd, verschieden' });
    return;
  }
  const db = getDb();
  const ovFrom = db.prepare('SELECT weekday FROM training_overrides WHERE date = ?').get(from) as { weekday: number } | undefined;
  const wd = ovFrom ? ovFrom.weekday : wdOf(from);
  // Ziel-Datum bekommt das Training
  db.prepare('INSERT OR REPLACE INTO training_overrides (date, weekday) VALUES (?, ?)').run(to, wd);
  // Ursprung: Ruhetag (wenn dort regulär trainiert würde), sonst Verschiebung zurücknehmen
  if (!ovFrom) {
    const isTrainingWd = db.prepare('SELECT 1 AS x FROM training_days WHERE weekday = ?').get(wdOf(from));
    if (isTrainingWd) db.prepare('INSERT OR REPLACE INTO training_overrides (date, weekday) VALUES (?, -1)').run(from);
  } else {
    db.prepare('DELETE FROM training_overrides WHERE date = ?').run(from);
  }
  res.json(scheduleInfo());
});

scheduleRouter.delete('/overrides/:date', (req, res) => {
  if (!DATE_RE.test(req.params.date ?? '')) {
    res.status(400).json({ error: 'ungültiges Datum' });
    return;
  }
  getDb().prepare('DELETE FROM training_overrides WHERE date = ?').run(req.params.date);
  res.json(scheduleInfo());
});
