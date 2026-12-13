import { useEffect, useMemo, useState } from 'react';
import { api, todayISO, type AdaptationStatus, type Gamification, type WorkoutEntry, type WorkoutLogRow, type ScheduleInfo } from '../api';
import { CFG } from '../../shared/config';
import { adjustWorkout } from '../../shared/algorithm.js';
import { UpcomingPlan } from './UpcomingPlan';
import { WeekStrip } from './WeekStrip';
import { WorkoutSession } from './WorkoutSession';
import { CardioPanel } from './CardioPanel';
import { MobilityPanel } from './MobilityPanel';
import { LearningPanel } from './LearningPanel';
import { Card, Btn, Btn3d, Input3d, Select3d } from './components';

/**
 * Workout — Übersichtsseite mit Tabs Kraft | Cardio | Mobility | Fortschritt (Spec V2 §5).
 *
 * - Kraft: WeekStrip (Mo–So) mit einem Punkt pro Trainingstag; heute klickbar → startet
 *   die Session (WorkoutSession, Satz-Logging kg/Wdh/RIR + Cardio/Mobility inline).
 *   "Heute"-Karte, UpcomingPlan (Vorschau kommende Woche), Verpasst/Ruhetag.
 * - Cardio / Mobility (V2a): geplante Einheit heute + manuelles Logging
 *   (Cardio: Dauer + Ø HF + Gefühl; Mobility: Dauer + Kater 0–3) + Verlauf.
 * - Fortschritt: Wochen-Statistik, Belastungssteuerung (ACWR/Phase) + Gamification.
 * - Check-in (Zeit/Energie/Muskelkater) sitzt in der Session, dort wirkt er sich live aus.
 */

type SubTab = 'kraft' | 'cardio' | 'mobility' | 'fortschritt';
const SUB_TABS: { id: SubTab; label: string }[] = [
  { id: 'kraft', label: 'Kraft' },
  { id: 'cardio', label: 'Cardio' },
  { id: 'mobility', label: 'Mobility' },
  { id: 'fortschritt', label: 'Fortschritt' },
];

export function Workout() {
  const [schedule, setSchedule] = useState<ScheduleInfo | null>(null);
  const [todayPlan, setTodayPlan] = useState<{ label: string; isTrainingDay: boolean; exercises: WorkoutEntry[] } | null>(null);
  const [logs, setLogs] = useState<WorkoutLogRow[]>([]);
  const [allLogs, setAllLogs] = useState<WorkoutLogRow[]>([]);
  const [doneDates, setDoneDates] = useState<ReadonlySet<string>>(new Set());
  const [totalTrained, setTotalTrained] = useState(0);
  const [sessionDate, setSessionDate] = useState<string | null>(null);
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState('');
  const [pullFrom, setPullFrom] = useState('');
  // V2 §5: Tabs Kraft | Cardio | Mobility | Fortschritt
  const [sub, setSub] = useState<SubTab>('kraft');
  const [status, setStatus] = useState<AdaptationStatus | null>(null);
  const [gam, setGam] = useState<Gamification | null>(null);

  const loadOverview = () => {
    api.getSchedule().then(setSchedule).catch(console.error);
    api.getTodayWorkout()
      .then((r) => setTodayPlan({ label: r.label, isTrainingDay: r.isTrainingDay, exercises: r.exercises }))
      .catch(console.error);
    api.getLogs(todayISO())
      .then((r) => setLogs(r.logs))
      .catch(console.error);
    // Alle geloggten Sätze (LIMIT 200) für Wochen-Statistik + totalDates für "Trainings gesamt";
    // die reine Datumsliste (alle Trainingstage, kompakt) für "abgeschlossen"-Marks
    api.getAllLogs()
      .then((r) => {
        setAllLogs(r.logs);
        setTotalTrained(r.totalDates ?? new Set(r.logs.map((l) => l.date)).size);
      })
      .catch(console.error);
    api.getLogDates()
      .then((r) => setDoneDates(new Set(r.dates)))
      .catch(console.error);
  };

  useEffect(() => {
    loadOverview();
  }, []);

  // Fortschritt-Tab: Adaptations-Status + Gamification nachladen (V2 §5)
  useEffect(() => {
    if (sub !== 'fortschritt') return;
    api.getAdaptationStatus().then(setStatus).catch(console.error);
    api.getGamification().then(setGam).catch(console.error);
  }, [sub]);

  // Deload-Woche erkennen (erster Log = Planstart, Zyklus aus CFG.MESO)
  const isDeload = useMemo(() => {
    if (logs.length === 0) return false;
    const start = logs.map((l) => l.date).sort()[0]!;
    const days = Math.floor((new Date(todayISO()).getTime() - new Date(start).getTime()) / 86_400_000);
    const weekInCycle = (Math.floor(days / 7) % CFG.MESO.weeks) + 1;
    return weekInCycle === CFG.MESO.deloadWeek;
  }, [logs]);

  // Fortschritt diese Woche (Mo–So): geplante vs. erledigte Trainingstage, Sätze, bewegtes Gewicht
  const weekStats = useMemo(() => {
    if (!schedule) return null;
    const now = new Date();
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const weekStart = iso(monday);
    const weekEnd = iso(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6));
    const trainingWds = new Set(schedule.days.map((d) => d.weekday));
    const plannedDays: string[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const dateIso = iso(d);
      const wd = (d.getDay() + 6) % 7;
      const ov = schedule.overrides.find((o) => o.date === dateIso);
      const eff = ov ? ov.weekday : wd;
      if (eff >= 0 && trainingWds.has(eff)) plannedDays.push(dateIso);
    }
    const weekLogs = allLogs.filter((l) => l.date >= weekStart && l.date <= weekEnd);
    return {
      planned: plannedDays.length,
      done: plannedDays.filter((d) => doneDates.has(d)).length,
      sets: weekLogs.length,
      volumeKg: weekLogs.reduce((s, l) => s + l.weight_kg * l.reps, 0),
      total: totalTrained,
    };
  }, [schedule, allLogs, doneDates, totalTrained]);

  // Heutiges Training abgeschlossen? = alle Sätze der nicht gestrichenen Übungen geloggt.
  // Satzzahl/Empfehlung spiegelt dabei den Session-Default-Check-in (60 min, Energie 4,
  // Muskelkater 1) — sonst würde ein per Check-in reduzierter Tag nie "abgeschlossen".
  const todayDone = useMemo(() => {
    if (!todayPlan?.isTrainingDay || logs.length === 0 || todayPlan.exercises.length === 0) return false;
    const logged = new Set(logs.map((l) => `${l.exercise_id}#${l.set_index}`));
    const adjusted = adjustWorkout(todayPlan.exercises, 60, 4, 1).exercises as (WorkoutEntry & { sets: number; dropped: boolean })[];
    return adjusted.every((e) => {
      if (e.dropped) return true;
      // Cardio/Mobility-Sessions werden nicht als Sätze in workout_logs geloggt
      // (cardio_logs/mobility_logs) — sie dürfen „abgeschlossen“ nicht blockieren
      if (e.kategorie === 'cardio' || (e.kategorie === 'mobility' && e.dauer_min != null)) return true;
      for (let i = 1; i <= e.sets; i++) if (!logged.has(`${e.id}#${i}`)) return false;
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
        // „Nicht geschafft"-Zusammenlegung: Extra-Splits am Datum ins Label hängen
        const extras = (schedule.extraDays ?? []).filter((e) => e.date === dayIso);
        const label = [
          schedule.planLabels?.[eff] ?? schedule.days.find((x) => x.weekday === eff)?.label ?? 'Training',
          ...extras.map((e) => schedule.planLabels?.[e.weekday] ?? ''),
        ]
          .filter(Boolean)
          .join(' + ');
        out.push({ date: dayIso, label });
      }
    }
    return out;
  }, [schedule]);

  const isTrainingToday = schedule?.today.isTrainingDay ?? todayPlan?.isTrainingDay ?? true;

  const doMove = async (from: string, to: string) => {
    const s = await api.moveTraining(from, to);
    setSchedule(s);
  };

  // „Nicht geschafft": Tag wird Ruhetag, sein Split landet zusätzlich am Folgetag
  const doMissed = async (date: string) => {
    try {
      const s = await api.missedDay(date);
      setSchedule(s);
      loadOverview();
    } catch (err) {
      console.error(err);
    }
  };

  // Verpasste Trainingstage der letzten 7 Tage (kein Log, nicht schon Ruhetag) — heute exkl.
  const missedCandidates = useMemo(() => {
    if (!schedule) return [];
    const trainingWds = new Set(schedule.days.map((d) => d.weekday));
    const out: { date: string; label: string }[] = [];
    for (let i = 1; i <= 7; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const dateIso = `${d.getFullYear()}-${mm}-${dd}`;
      const wd = (d.getDay() + 6) % 7;
      const ov = schedule.overrides.find((o) => o.date === dateIso);
      const eff = ov ? ov.weekday : wd;
      if (eff < 0 || !trainingWds.has(eff)) continue;
      if (doneDates.has(dateIso)) continue;
      out.push({
        date: dateIso,
        label: schedule.planLabels?.[eff] ?? schedule.days.find((x) => x.weekday === eff)?.label ?? 'Training',
      });
    }
    return out;
  }, [schedule, doneDates]);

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
      {sub === 'kraft' && (
        <header>
          <p className="eyebrow">Trainingsplan</p>
          <h1 className="text-2xl font-bold">Individuell auf dich abgestimmt</h1>
        </header>
      )}

      {/* V2 §5: Tabs Kraft | Cardio | Mobility | Fortschritt (Segmented Control) */}
      <div className="grid grid-cols-4 gap-1 rounded-full border border-base-300 bg-base-100 p-1 shadow-card" role="tablist" aria-label="Trainings-Tabs">
        {SUB_TABS.map((t) => (
          <Btn
            key={t.id}
            size="sm"
            className="rounded-full"
            variant={sub === t.id ? 'primary' : 'ghost'}
            role="tab"
            aria-selected={sub === t.id}
            onClick={() => setSub(t.id)}
          >
            {t.label}
          </Btn>
        ))}
      </div>

      {sub === 'cardio' && <CardioPanel />}
      {sub === 'mobility' && <MobilityPanel />}

      {sub === 'fortschritt' && (
        <>
          {/* Wochen-Fortschritt (Mo–So): geplant vs. erledigt, Sätze, Volumen */}
          {weekStats && (
            <Card compact>
              <h2 className="font-semibold">Dein Fortschritt</h2>
              <div className="mt-2 flex items-center justify-between text-sm">
                <span className="text-base-content/70">Diese Woche</span>
                <strong className="font-mono">
                  {weekStats.done} / {weekStats.planned} Trainings
                </strong>
              </div>
              <progress
                className="progress progress-primary mt-1 w-full"
                value={weekStats.done}
                max={Math.max(1, weekStats.planned)}
                aria-label="Fortschritt diese Woche"
              />
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="font-mono text-lg font-bold">{weekStats.sets}</p>
                  <p className="text-xs text-base-content/50">Sätze diese Woche</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-bold">
                    {weekStats.volumeKg >= 1000 ? `${(weekStats.volumeKg / 1000).toFixed(1)} t` : `${Math.round(weekStats.volumeKg)} kg`}
                  </p>
                  <p className="text-xs text-base-content/50">bewegt (Σ kg × Wdh)</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-bold">{weekStats.total}</p>
                  <p className="text-xs text-base-content/50">Trainings gesamt</p>
                </div>
              </div>
            </Card>
          )}

          {/* Belastungssteuerung: ACWR, Woche/Phase, Cardio/Mobility 7d */}
          {status && (
            <Card compact className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">Belastung</h2>
                <span
                  className={`badge badge-soft ${
                    status.acwr == null
                      ? ''
                      : status.acwr > status.params.acwr_hoch
                        ? 'badge-warning'
                        : status.acwr < CFG.ADAPTATION.sweetSpot[0]
                          ? 'badge-info'
                          : 'badge-success'
                  }`}
                >
                  {status.acwr == null ? 'ACWR —' : `ACWR ${status.acwr.toFixed(2)}`}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-btn bg-base-200/60 p-2">
                  <p className="text-xs uppercase tracking-[0.14em] text-base-content/50">Woche</p>
                  <p className="font-mono text-sm font-bold">
                    {status.woche} · <span className={status.preview.phase === 'deload' ? 'text-warning' : 'text-success'}>{status.preview.phase}</span>
                  </p>
                </div>
                <div className="rounded-btn bg-base-200/60 p-2">
                  <p className="text-xs uppercase tracking-[0.14em] text-base-content/50">Akut (7d)</p>
                  <p className="font-mono text-sm font-bold">{Math.round(status.acute)}</p>
                </div>
                <div className="rounded-btn bg-base-200/60 p-2">
                  <p className="text-xs uppercase tracking-[0.14em] text-base-content/50">Chronisch</p>
                  <p className="font-mono text-sm font-bold">{Math.round(status.chronic)}</p>
                </div>
              </div>
              {(status.cardio7d.sessions > 0 || status.mobility7d.sessions > 0) && (
                <p className="text-xs text-base-content/60">
                  7 Tage — Cardio: {status.cardio7d.sessions} Sessions · {Math.round(status.cardio7d.trimp)} TRIMP · Mobility:{' '}
                  {status.mobility7d.sessions} Sessions · {status.mobility7d.min} min
                </p>
              )}
              {status.preview.reasons.length > 0 && !status.currentWeek && (
                <p className="text-xs text-base-content/60">Vorschau Wochen-Update: {status.preview.reasons.join(' · ')}</p>
              )}
            </Card>
          )}

          {/* Gamification: Level + Badges */}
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

          {/* Lernkurve (user_params-Historie) — von der Heute-Seite hierher verschoben */}
          <LearningPanel />
        </>
      )}

      {sub === 'kraft' && (
        <>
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
        <Card compact className="border-primary/40">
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
            <Btn3d className="shrink-0" onClick={() => setSessionDate(todayISO())}>
              {todayDone ? 'Training ansehen →' : 'Training starten →'}
            </Btn3d>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Input3d type="date" className="flex-1 text-sm" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} aria-label="Training auf anderes Datum verschieben" />
            <Btn variant="outline" size="sm" disabled={!moveTo} onClick={() => void doMove(todayISO(), moveTo).then(() => setMoveTo(''))}>
              Verschieben
            </Btn>
            {!todayDone && (
              <Btn
                variant="ghost"
                size="sm"
                className="text-warning"
                title="Heute nicht geschafft — Training wird zusätzlich auf morgen gelegt (falls dort schon Training: zusammengelegt)"
                onClick={() => void doMissed(todayISO())}
              >
                Nicht geschafft → morgen
              </Btn>
            )}
          </div>
        </Card>
      )}

      {/* Verpasste Trainingstage — nicht verlieren, sondern auf den Folgetag legen */}
      {missedCandidates.length > 0 && (
        <Card compact className="border-warning/40">
          <h2 className="font-semibold">Verpasst?</h2>
          <p className="text-xs text-base-content/60">
            Tag als „nicht geschafft" markieren — das Training landet zusätzlich am nächsten Tag (bei dort schon geplantem
            Training zusammengelegt, nichts geht verloren).
          </p>
          <ul className="mt-2 space-y-1">
            {missedCandidates.map((m) => (
              <li key={m.date} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {m.date} · {m.label}
                </span>
                <Btn variant="outline" size="xs" onClick={() => void doMissed(m.date)}>
                  Nicht geschafft →
                </Btn>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Ruhetag — Training hierher holen */}
      {schedule && !isTrainingToday && (
        <Card compact className="space-y-2">
          <h2 className="font-semibold">Heute ist Ruhetag</h2>
          <p className="text-sm text-base-content/60">Du hast heute keinen Trainingstag geplant.</p>
          <div className="flex gap-2">
            <Select3d className="flex-1 text-sm" value={pullFrom} onChange={(e) => setPullFrom(e.target.value)} aria-label="Training von anderem Tag wählen">
              <option value="">Training hierher holen…</option>
              {upcoming.filter((u) => u.date !== todayISO()).map((u) => (
                <option key={u.date} value={u.date}>{u.date} ({u.label})</option>
              ))}
            </Select3d>
            <Btn variant="primary" size="sm" disabled={!pullFrom} onClick={() => void doMove(pullFrom, todayISO()).then(() => setPullFrom(''))}>
              Holen
            </Btn>
          </div>
        </Card>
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
        </>
      )}
    </div>
  );
}
