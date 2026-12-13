import { useEffect, useMemo, useState } from 'react';
import {
  api,
  todayISO,
  type CardioLogRow,
  type Gamification,
  type NutritionSummary,
  type OplPercentiles,
  type ProfileRow,
  type WorkoutEntry,
  type WorkoutLogRow,
  type ScheduleInfo,
} from '../api';
import { estimateExerciseMinutes, epley1RM, LIFT_EXERCISE_IDS, percentileOf, trimpLoad } from '../../shared/algorithm.js';
import { ProgressBar } from './ProgressBar';
import { RecoveryPanel } from './RecoveryPanel';
import { Card, Btn } from './components';
import { IconFlame, IconUser, IconDumbbell } from './icons';

const LIFT_LABELS: Record<string, string> = { Bench: 'Bankdrücken', Squat: 'Kniebeuge', Deadlift: 'Kreuzheben' };

/**
 * Dashboard im MCI-Look („Daily Challenges"): Avatar + Titel + Streak, Wochenkalender
 * (Trainingstage markiert, heute geringt), Task-Liste mit farbigen Balken
 * (Training/Kalorien/Protein), aufklappbare Workout-Karte, Mini-Charts, Makros.
 */

const WOCHENTAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

function iso(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Kleine SVG-Linie für die Mini-Charts. */
function Sparkline({ data, className = 'h-9' }: { data: number[]; className?: string }) {
  if (data.length === 0)
    return <div className={`flex ${className} w-full items-center text-xs text-base-content/40`}>noch keine Daten</div>;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const x = (i: number) => (data.length === 1 ? 50 : (i / (data.length - 1)) * 100).toFixed(1);
  const y = (v: number) => (32 - ((v - min) / (max - min || 1)) * 26).toFixed(1);
  const pts = data.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  const area = `0,34 ${pts} 100,34`;
  const last = data.length - 1;
  return (
    <svg viewBox="0 0 100 34" className={`${className} w-full`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={area} fill="var(--p)" opacity="0.18" />
      <polyline points={pts} fill="none" stroke="var(--p)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(last)} cy={y(data[last]!)} r="2.5" fill="var(--p)" />
    </svg>
  );
}

export function Dashboard({ profile, onNavigate }: { profile: ProfileRow; onNavigate: (t: 'workout') => void }) {
  const [summary, setSummary] = useState<NutritionSummary | null>(null);
  const [workout, setWorkout] = useState<WorkoutEntry[]>([]);
  const [logs, setLogs] = useState<WorkoutLogRow[]>([]);
  const [logDates, setLogDates] = useState<ReadonlySet<string>>(new Set());
  const [schedule, setSchedule] = useState<ScheduleInfo | null>(null);
  const [oplTable, setOplTable] = useState<OplPercentiles | null>(null);
  const [gam, setGam] = useState<Gamification | null>(null);
  const [cardio, setCardio] = useState<CardioLogRow[]>([]);

  useEffect(() => {
    api.getNutritionSummary(todayISO()).then(setSummary).catch(console.error);
    api.getTodayWorkout().then((r) => setWorkout(r.exercises)).catch(console.error);
    api.getAllLogs().then((r) => setLogs(r.logs)).catch(console.error); // letzte 200 Logs für Charts
    api.getLogDates().then((r) => setLogDates(new Set(r.dates))).catch(console.error); // alle Trainingstage für Streak/Marks
    api.getSchedule().then(setSchedule).catch(console.error);
    api.getGamification().then(setGam).catch(console.error); // V3: Level + Badges
    api.getCardio().then((r) => setCardio(r.entries)).catch(console.error); // V3: Cardio-Chart (TRIMP)
    // OpenPowerlifting-Perzentile (statisch aus public/, ~6 KB) für die Kraftlevel-Anzeige
    fetch('/opl-percentiles.json')
      .then((r) => (r.ok ? (r.json() as Promise<OplPercentiles>) : null))
      .then((t) => setOplTable(t))
      .catch(() => setOplTable(null));
  }, []);

  // Streak: aufeinanderfolgende GEPLANTE Trainingstage, die geloggt wurden.
  // (Kalendertage würden bei 3–5 Trainingstagen/Woche immer bei 0–1 stehen.)
  // Heute geplant aber noch nicht trainiert zählt nicht als Bruch — die Serie läuft.
  const streak = useMemo(() => {
    if (!schedule) return 0;
    const done = logDates;
    const trainingWds = new Set(schedule.days.map((d) => d.weekday));
    const planned = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dayIso = iso(d);
      const wd = (d.getDay() + 6) % 7;
      const ov = schedule.overrides.find((o) => o.date === dayIso);
      const eff = ov ? ov.weekday : wd;
      if (eff >= 0 && trainingWds.has(eff)) planned.add(dayIso);
    }
    let s = 0;
    for (const p of [...planned].sort().reverse()) {
      if (p === todayISO() && !done.has(p)) continue; // heute offen -> Serie nicht gebrochen
      if (done.has(p)) s += 1;
      else break;
    }
    return s;
  }, [logDates, schedule]);

  // Wochenstreifen Mo–So: Trainingstage markiert, heute geringt
  const week = useMemo(() => {
    const today = new Date();
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const trainingWds = new Set(schedule?.days.map((d) => d.weekday) ?? [0, 2, 4]);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const dayIso = iso(d);
      const wd = (d.getDay() + 6) % 7;
      const ov = schedule?.overrides.find((o) => o.date === dayIso);
      const effWd = ov ? ov.weekday : wd;
      return {
        label: WOCHENTAGE[i],
        num: d.getDate(),
        isToday: dayIso === todayISO(),
        trained: logDates.has(dayIso),
        isTraining: effWd >= 0 && trainingWds.has(effWd),
      };
    });
  }, [logDates, schedule]);

  // Mini-Charts: e1RM (Epley) und Tonnage je Trainingstag
  const charts = useMemo(() => {
    const byDate = new Map<string, { e1rm: number; tonnage: number }>();
    for (const l of logs) {
      const e = byDate.get(l.date) ?? { e1rm: 0, tonnage: 0 };
      const est = l.weight_kg > 0 && l.reps > 0 && l.reps <= 12 ? l.weight_kg * (1 + l.reps / 30) : 0;
      e.e1rm = Math.max(e.e1rm, est);
      e.tonnage += l.weight_kg * l.reps;
      byDate.set(l.date, e);
    }
    const dates = [...byDate.keys()].sort().slice(-14);
    return {
      e1rm: dates.map((d) => Math.round(byDate.get(d)?.e1rm ?? 0)),
      tonnage: dates.map((d) => Math.round((byDate.get(d)?.tonnage ?? 0) / 1000)),
    };
  }, [logs]);

  // V3: Cardio-Chart — TRIMP pro Tag (hf_max = 220 − Alter, hf_ruhe 60)
  const cardioChart = useMemo(() => {
    const hfMax = profile.age ? 220 - profile.age : 190;
    const byDate = new Map<string, number>();
    for (const c of cardio) {
      byDate.set(c.date, (byDate.get(c.date) ?? 0) + trimpLoad(c.dauer_min, c.hf_avg, 60, hfMax));
    }
    const dates = [...byDate.keys()].sort().slice(-14);
    const in7d = cardio.filter((c) => new Date(c.date + 'T12:00:00') >= new Date(Date.now() - 6.5 * 86400000));
    return {
      spark: dates.map((d) => Math.round((byDate.get(d) ?? 0) * 10) / 10),
      sessions7d: in7d.length,
      trimp7d: Math.round(in7d.reduce((s, c) => s + trimpLoad(c.dauer_min, c.hf_avg, 60, hfMax), 0) * 10) / 10,
      min7d: Math.round(in7d.reduce((s, c) => s + c.dauer_min, 0)),
    };
  }, [cardio, profile.age]);

  // Kraftlevel pro Wettkampf-Lift: bestes e1RM (Epley) aus den Logs + OPL-Perzentil
  const liftLevels = useMemo(() => {
    const best: Record<string, number> = {};
    for (const l of logs) {
      for (const [lift, ids] of Object.entries(LIFT_EXERCISE_IDS)) {
        if (!ids.includes(l.exercise_id)) continue;
        const est = epley1RM(l.weight_kg, l.reps); // reps > 12 -> Gewicht als 1RM
        best[lift] = Math.max(best[lift] ?? 0, est);
      }
    }
    const sex = profile.sex === 'w' ? 'F' : 'M';
    return Object.entries(best)
      .map(([lift, e1rm]) => ({
        lift,
        e1rm: Math.round(e1rm * 10) / 10,
        pct: percentileOf(lift, sex, e1rm, profile.weight_kg, oplTable),
      }))
      .filter((x) => x.e1rm > 0)
      .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));
  }, [logs, oplTable, profile]);

  // Heutiges Workout: Label, Dauer, Sätze
  const todayWorkout = useMemo(() => {
    const groups = [...new Set(workout.slice(0, 6).map((e) => e.muscle_group))];
    const label = schedule?.today.isTrainingDay === false ? 'Ruhetag' : groups.length > 1 ? 'Ganzkörper' : (groups[0] ?? 'Training');
    const minutes = workout.reduce((sum, ex) => sum + estimateExerciseMinutes(ex, ex.sets ?? ex.default_sets), 0);
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    return {
      label,
      dauer: h > 0 ? `${h}:${String(m).padStart(2, '0')} Stunden` : `${m} Minuten`,
      sets: workout.reduce((s, e) => s + (e.sets ?? e.default_sets), 0),
    };
  }, [workout, schedule]);

  const goals = summary?.goals;
  const consumed = summary?.consumed ?? { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  const remaining = summary?.remaining;
  const doneSetsToday = logs.filter((l) => l.date === todayISO()).length;
  const isTrainingToday = schedule?.today.isTrainingDay ?? true;

  return (
    <div className="space-y-3">
      {/* Header: Avatar, Titel, Streak */}
      <header className="flex items-center gap-3 pt-1">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-content">
          <IconUser size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-extrabold tracking-tight">Krafttraining</h1>
          <p className="text-sm text-base-content/60">Hi, willkommen zurück.</p>
        </div>
        <span className="badge badge-soft font-mono flex items-center gap-1">
          <IconFlame size={13} /> {streak}
        </span>
      </header>

      {/* Wochenkalender */}
      <Card compact>
        <div className="grid grid-cols-7 gap-1 text-center">
          {week.map((d) => (
            <div key={d.label} className="flex flex-col items-center gap-1">
              <span className="text-xs uppercase tracking-[0.14em] text-base-content/50">{d.label}</span>
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold ${
                  d.isToday ? 'ring-2 ring-primary text-primary' : 'text-base-content'
                }`}
              >
                {d.num}
              </span>
              <span className={`h-1 w-1 rounded-full ${d.trained ? 'bg-primary' : d.isTraining ? 'bg-base-content/40' : 'bg-transparent'}`} />
            </div>
          ))}
        </div>
      </Card>

      {/* Task-Liste (Daily Challenges) */}
      <Card compact>
        <ul className="divide-y divide-base-300">
          <li className="flex items-center gap-3 px-2 py-3">
            <span className="h-8 w-1 rounded-full bg-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-xs uppercase tracking-[0.14em] text-base-content/50">Training</p>
              <p className="truncate font-semibold">{todayWorkout.label}</p>
            </div>
            <span className="font-mono text-sm text-base-content/80">
              {isTrainingToday ? `${doneSetsToday} / ${todayWorkout.sets}` : '—'}
            </span>
            <IconFlame size={16} />
          </li>
          <li className="flex items-center gap-3 px-2 py-3">
            <span className="h-8 w-1 rounded-full bg-success" />
            <div className="min-w-0 flex-1">
              <p className="text-xs uppercase tracking-[0.14em] text-base-content/50">Ernährung</p>
              <p className="font-semibold">Kalorien</p>
            </div>
            <span className="font-mono text-sm text-base-content/80">
              {goals ? `${Math.round(consumed.kcal)} / ${goals.kcal}` : '—'}
            </span>
          </li>
          <li className="flex items-center gap-3 px-2 py-3">
            <span className="h-8 w-1 rounded-full bg-secondary" />
            <div className="min-w-0 flex-1">
              <p className="text-xs uppercase tracking-[0.14em] text-base-content/50">Ernährung</p>
              <p className="font-semibold">Protein</p>
            </div>
            <span className="font-mono text-sm text-base-content/80">
              {goals ? `${Math.round(consumed.proteinG)} / ${goals.proteinG} g` : '—'}
            </span>
          </li>
        </ul>
      </Card>

      {/* Workout-Karte */}
      <Card compact>
        <button className="flex w-full items-center justify-between" onClick={() => onNavigate('workout')}>
          <div className="text-left">
            <p className="text-xs uppercase tracking-[0.14em] text-base-content/50">Krafttraining vom {todayISO()}</p>
            <h2 className="mt-0.5 text-lg font-bold">{todayWorkout.label}</h2>
            <p className="text-sm text-base-content/60">
              {isTrainingToday
                ? `${workout.length} Übungen · ${todayWorkout.dauer}`
                : 'Heute ist Ruhetag — Training hierher verschiebbar'}
            </p>
          </div>
          <IconDumbbell size={20} />
        </button>
        <Btn variant="primary" className="mt-3 w-full" onClick={() => onNavigate('workout')}>
          {isTrainingToday ? 'Training anzeigen' : 'Training verschieben'}
        </Btn>
      </Card>

      {/* Check-in (Schlaf/Muskelkater) + Belastungssteuerung (ACWR, Wochen-Update) — Spec §5.2 */}
      <RecoveryPanel />

      {/* KPI-Karten: Maximalkraft & bewegtes Volumen — gehighlightet (tinted + Glow-Kennzahl + großer Chart) */}
      <section className="grid grid-cols-2 gap-3">
        <Card compact variant="tinted">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <p className="eyebrow">Maximalkraft</p>
            <p className="ml-auto font-mono text-xs text-base-content/40">
              {charts.e1rm.length > 0 ? `${charts.e1rm[0]} → ${charts.e1rm[charts.e1rm.length - 1]} kg` : ''}
            </p>
          </div>
          <p className="glow-text mt-1 text-lg font-mono font-bold">
            {charts.e1rm.length > 0 ? `${charts.e1rm[charts.e1rm.length - 1]} kg` : '—'}
          </p>
          <Sparkline data={charts.e1rm} className="mt-2 h-12" />
          {liftLevels.length > 0 && (
            <ul className="mt-2 space-y-1 border-t border-base-300 pt-2">
              {liftLevels.map((l) => (
                <li key={l.lift} className="flex items-center justify-between text-xs">
                  <span className="text-base-content/60">{LIFT_LABELS[l.lift] ?? l.lift}</span>
                  <span className="font-mono">
                    {l.e1rm} kg
                    {l.pct != null && <span className="badge badge-soft badge-primary badge-xs ml-1.5">P{l.pct}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {liftLevels.some((l) => l.pct != null) && (
            <p className="mt-1 text-xs leading-tight text-base-content/40">
              P = Perzentil im OpenPowerlifting-Vergleich (raw, gleiche Gewichtsklasse)
            </p>
          )}
        </Card>
        <Card compact variant="tinted">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <p className="eyebrow">Volumen</p>
            <p className="ml-auto font-mono text-xs text-base-content/40">
              {charts.tonnage.length > 0 ? `${charts.tonnage[0]} → ${charts.tonnage[charts.tonnage.length - 1]} t` : ''}
            </p>
          </div>
          <p className="glow-text mt-1 text-lg font-mono font-bold">
            {charts.tonnage.length > 0 ? `${charts.tonnage[charts.tonnage.length - 1]} t` : '—'}
          </p>
          <Sparkline data={charts.tonnage} className="mt-2 h-12" />
        </Card>
      </section>

      {/* V3: Cardio — TRIMP-Verlauf + 7-Tage-Summe */}
      {cardio.length > 0 && (
        <Card compact>
          <div className="flex items-center justify-between">
            <p className="text-xs text-base-content/50">Cardio (TRIMP)</p>
            <span className="badge badge-soft badge-secondary badge-xs font-mono">
              7d: {cardioChart.sessions7d} Sessions · {cardioChart.min7d} min · {cardioChart.trimp7d} TRIMP
            </span>
          </div>
          <Sparkline data={cardioChart.spark} />
        </Card>
      )}

      {/* V3 Gamification: Level + Badges */}
      {gam && (
        <Card compact className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Level &amp; Erfolge</h2>
            <span className="badge badge-soft badge-primary font-mono">Level {gam.level}</span>
          </div>
          <div>
            <div className="flex justify-between text-xs text-base-content/60">
              <span>
                {gam.xp} XP · {gam.stats.totalDates} Trainings · {gam.stats.totalSets} Sätze · Serie {gam.stats.streak}
              </span>
              <span className="font-mono">nächstes Level bei {gam.nextLevelXp} XP</span>
            </div>
            <progress
              className="progress progress-primary mt-1 w-full"
              value={gam.xp - gam.levelBaseXp}
              max={gam.nextLevelXp - gam.levelBaseXp}
              aria-label="XP-Fortschritt"
            />
          </div>
          <ul className="grid grid-cols-2 gap-2">
            {gam.badges.map((b) => (
              <li
                key={b.id}
                className={`rounded-btn border p-2 ${b.earned ? 'border-primary/50 bg-primary/10' : 'border-base-300 opacity-60'}`}
                title={b.desc}
              >
                <p className="text-xs font-semibold">{b.label}</p>
                <p className="text-xs text-base-content/50">
                  {b.progress[0]}/{b.progress[1]} {b.earned ? '· verdient' : ''}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Makros */}
      {goals && (
        <Card compact className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Makros</h2>
            <span className="badge badge-soft font-mono">{remaining ? `${Math.round(remaining.kcal)} kcal übrig` : ''}</span>
          </div>
          <ProgressBar label="Kalorien" consumed={consumed.kcal} goal={goals.kcal} unit="kcal" />
          <ProgressBar label="Protein" consumed={consumed.proteinG} goal={goals.proteinG} unit="g" />
          <ProgressBar label="Carbs" consumed={consumed.carbsG} goal={goals.carbsG} unit="g" />
          <ProgressBar label="Fett" consumed={consumed.fatG} goal={goals.fatG} unit="g" />
        </Card>
      )}
    </div>
  );
}
