import { useEffect, useMemo, useState } from 'react';
import { api, todayISO, type WorkoutEntry, type WorkoutLogRow, type ScheduleInfo } from '../api';
import { CFG } from '../../shared/config';
import { IconDumbbell } from './icons';
import { UpcomingPlan } from './UpcomingPlan';
import { WeekStrip } from './WeekStrip';
import { WorkoutSession } from './WorkoutSession';

/**
 * Workout — Übersichtsseite.
 *
 * - WeekStrip: Wochenplan (Mo–So) mit einem Punkt pro Trainingstag; heute klickbar
 *   → startet die Session.
 * - "Heute"-Karte: das tagesaktuelle Training — Klick darauf öffnet die eigene
 *   Session-Seite (WorkoutSession), auf der das Training Übung für Übung abgearbeitet
 *   wird und jeder geloggte Satz (kg/Wdh/RIR) in die DB fürs Lernen wandert.
 * - UpcomingPlan: Vorschau der kommenden Woche — Trainingstage verschieben, Übungen
 *   schon im Voraus tauschen/entfernen.
 * - Check-in (Zeit/Energie/Muskelkater) sitzt in der Session, dort wirkt er sich live
 *   auf die Übungen aus.
 */

export function Workout() {
  const [schedule, setSchedule] = useState<ScheduleInfo | null>(null);
  const [todayPlan, setTodayPlan] = useState<{ label: string; isTrainingDay: boolean; exercises: WorkoutEntry[] } | null>(null);
  const [logs, setLogs] = useState<WorkoutLogRow[]>([]);
  const [doneDates, setDoneDates] = useState<ReadonlySet<string>>(new Set());
  const [sessionDate, setSessionDate] = useState<string | null>(null);
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState('');
  const [pullFrom, setPullFrom] = useState('');

  const loadOverview = () => {
    api.getSchedule().then(setSchedule).catch(console.error);
    api.getTodayWorkout()
      .then((r) => setTodayPlan({ label: r.label, isTrainingDay: r.isTrainingDay, exercises: r.exercises }))
      .catch(console.error);
    api.getLogs(todayISO())
      .then((r) => setLogs(r.logs))
      .catch(console.error);
    // Alle geloggten Tage — für "abgeschlossen"-Markierung im Wochenplan
    api.getAllLogs()
      .then((r) => setDoneDates(new Set(r.logs.map((l) => l.date))))
      .catch(console.error);
  };

  useEffect(() => {
    loadOverview();
  }, []);

  // Deload-Woche erkennen (erster Log = Planstart, Zyklus aus CFG.MESO)
  const isDeload = useMemo(() => {
    if (logs.length === 0) return false;
    const start = logs.map((l) => l.date).sort()[0]!;
    const days = Math.floor((new Date(todayISO()).getTime() - new Date(start).getTime()) / 86_400_000);
    const weekInCycle = (Math.floor(days / 7) % CFG.MESO.weeks) + 1;
    return weekInCycle === CFG.MESO.deloadWeek;
  }, [logs]);

  // Heutiges Training abgeschlossen? = alle geplanten Sätze (nicht gestrichener Übungen) geloggt
  const todayDone = useMemo(() => {
    if (!todayPlan?.isTrainingDay || logs.length === 0 || todayPlan.exercises.length === 0) return false;
    const logged = new Set(logs.map((l) => `${l.exercise_id}#${l.set_index}`));
    return todayPlan.exercises.every((e) => {
      for (let i = 1; i <= e.default_sets; i++) if (!logged.has(`${e.id}#${i}`)) return false;
      return true;
    });
  }, [todayPlan, logs]);

  // Kommende Trainingstage (nächste 14 Tage, inkl. Verschiebungen)
  const upcoming = useMemo(() => {
    if (!schedule) return [];
    const trainingWds = new Set(schedule.days.map((d) => d.weekday));
    const out: { date: string; label: string }[] = [];
    for (let i = 0; i < 14; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const dayIso = `${d.getFullYear()}-${mm}-${dd}`;
      const wd = (d.getDay() + 6) % 7;
      const ov = schedule.overrides.find((o) => o.date === dayIso);
      const eff = ov ? ov.weekday : wd;
      if (eff >= 0 && trainingWds.has(eff)) {
        out.push({ date: dayIso, label: schedule.planLabels?.[eff] ?? schedule.days.find((x) => x.weekday === eff)?.label ?? 'Training' });
      }
    }
    return out;
  }, [schedule]);

  const isTrainingToday = schedule?.today.isTrainingDay ?? todayPlan?.isTrainingDay ?? true;

  const doMove = async (from: string, to: string) => {
    const s = await api.moveTraining(from, to);
    setSchedule(s);
  };

  // Session-Seite für ein Datum (heute) — volle Ansicht statt Tab-Inhalt
  if (sessionDate) {
    return (
      <WorkoutSession
        date={sessionDate}
        onExit={() => {
          setSessionDate(null);
          loadOverview(); // frisch geloggte Sätze -> "abgeschlossen"-Markierung aktualisieren
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <header>
        <p className="eyebrow">Training</p>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <IconDumbbell size={22} /> Workout
        </h1>
      </header>

      {/* Chips wie in MCI: Deload / Ort */}
      <div className="flex flex-wrap gap-2">
        {isDeload && <span className="badge bg-transparent border border-success text-success font-semibold">Deload</span>}
        {todayPlan?.label && <span className="badge badge-soft badge-primary font-semibold">{todayPlan.label}</span>}
        <span className="badge badge-soft font-mono">Gym</span>
      </div>

      {/* Wochenplan mit Punkten pro Trainingstag */}
      {schedule && (
        <WeekStrip
          schedule={schedule}
          doneDates={doneDates}
          onStartToday={() => setSessionDate(todayISO())}
          onSelectDay={(d) => setOpenDate(d)}
        />
      )}

      {/* Heutiges Training starten → eigene Session-Seite */}
      {schedule && isTrainingToday && todayPlan && (
        <section className="card border border-primary/40 bg-base-100 p-4 shadow-card">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow">Heute</p>
              <h2 className="flex flex-wrap items-center gap-2 font-semibold">
                {todayPlan.label || 'Training'}
                {todayDone && <span className="badge badge-success badge-sm">✓ Abgeschlossen</span>}
              </h2>
              <p className="text-xs text-base-content/60">
                {todayPlan.exercises.length} Übungen · Zeit, Energie und Muskelkater gibst du in der Session an
              </p>
            </div>
            <button className="btn btn-3d btn-primary shrink-0" onClick={() => setSessionDate(todayISO())}>
              {todayDone ? 'Training ansehen →' : 'Training starten →'}
            </button>
          </div>
          <div className="mt-3 flex gap-2">
            <input type="date" className="input field-3d flex-1 text-sm" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} aria-label="Training auf anderes Datum verschieben" />
            <button className="btn btn-outline btn-sm" disabled={!moveTo} onClick={() => void doMove(todayISO(), moveTo).then(() => setMoveTo(''))}>
              Verschieben
            </button>
          </div>
        </section>
      )}

      {/* Ruhetag — Training hierher holen */}
      {schedule && !isTrainingToday && (
        <section className="card border border-base-300 bg-base-100 p-4 shadow-card space-y-2">
          <h2 className="font-semibold">Heute ist Ruhetag</h2>
          <p className="text-sm text-base-content/60">Du hast heute keinen Trainingstag geplant.</p>
          <div className="flex gap-2">
            <select className="select field-3d flex-1 text-sm" value={pullFrom} onChange={(e) => setPullFrom(e.target.value)} aria-label="Training von anderem Tag wählen">
              <option value="">Training hierher holen…</option>
              {upcoming.filter((u) => u.date !== todayISO()).map((u) => (
                <option key={u.date} value={u.date}>{u.date} ({u.label})</option>
              ))}
            </select>
            <button className="btn btn-primary btn-sm" disabled={!pullFrom} onClick={() => void doMove(pullFrom, todayISO()).then(() => setPullFrom(''))}>
              Holen
            </button>
          </div>
        </section>
      )}

      {/* Vorschau der kommenden Trainings — Woche vorplanen */}
      {upcoming.length > 0 && (
        <UpcomingPlan
          upcoming={upcoming.slice(0, 7)}
          doneDates={doneDates}
          openDate={openDate}
          onOpenDate={setOpenDate}
          onMoved={() => api.getSchedule().then(setSchedule).catch(console.error)}
        />
      )}
    </div>
  );
}
