import { useEffect, useMemo, useState } from 'react';
import { api, todayISO, type DropRow, type ExerciseRow, type SwapRow, type WorkoutEntry, type WorkoutLogRow, type ScheduleInfo } from '../api';
import { CFG } from '../../shared/config';
import { adjustWorkout, parseRepsRange, progressionStepKg, recommendNextSet } from '../../shared/algorithm.js';
import { IconCheck, IconDumbbell } from './icons';
import { UpcomingPlan } from './UpcomingPlan';
import { ExerciseDetailsPanel } from './ExerciseDetails';

/**
 * Workout — Pre-Workout-Check-in + aktiver Satz-Tracker.
 *
 * - Check-in (T13–T18): Slider für verfügbare Zeit (15–90 min), Energie (1–5) und
 *   Muskelkater (1–5). Jeder Slider-Eingabe berechnet adjustWorkout() aus
 *   shared/algorithm.js sofort neu → die Vorschau der heutigen Übungen aktualisiert
 *   sich live (Isolationsübungen werden zuerst gestrichen, Sätze bei Kater reduziert).
 * - Pro Übung: Gewichts-Empfehlung aus dem letzten Training (T6, "Letztes Mal … → Heute …").
 * - Satz abhaken (T2): wird als workout_logs gespeichert, Zeile wird grün und unten
 *   startet automatisch der Pausen-Timer (CFG.DAY_FORM.defaultRestS).
 */

interface SetInput {
  weight: number;
  reps: number;
  rir: number;
}

function Slider({
  label,
  value,
  min,
  max,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
}) {
  return (
    <label className="block">
      <div className="flex items-center justify-between text-sm">
        <span className="text-base-content/70">{label}</span>
        <span className="badge badge-soft font-mono">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="range range-primary mt-1 w-full"
        aria-label={label}
      />
    </label>
  );
}

const EQUIPMENT_LABELS: Record<string, string> = {
  barbell: 'Langhantel',
  dumbbell: 'Kurzhanteln',
  machine: 'Maschine',
  cable: 'Kabelzug',
  bodyweight: 'Körpergewicht',
};

export function Workout() {
  const [exercises, setExercises] = useState<WorkoutEntry[]>([]);
  const [swaps, setSwaps] = useState<SwapRow[]>([]);
  const [drops, setDrops] = useState<DropRow[]>([]);
  const [todayLabel, setTodayLabel] = useState('');
  const [logs, setLogs] = useState<WorkoutLogRow[]>([]);
  const [schedule, setSchedule] = useState<ScheduleInfo | null>(null);
  // Alternativübungen-Picker
  const [swapFor, setSwapFor] = useState<string | null>(null);
  const [alts, setAlts] = useState<ExerciseRow[]>([]);
  const [altsLoading, setAltsLoading] = useState(false);
  // T3–T5: Live-Vorschlag für den nächsten Satz nach jedem geloggten Satz (pro Übung)
  const [nextHint, setNextHint] = useState<Record<string, { weight: number; reps: number; note: string }>>({});
  // Geführter Modus: eine Übung nach der anderen ("Training starten")
  const [guided, setGuided] = useState(false);
  const [guidedSkip, setGuidedSkip] = useState<Set<string>>(new Set());
  const [moveTo, setMoveTo] = useState('');
  const [pullFrom, setPullFrom] = useState('');
  // Check-in-State — jede Änderung triggert sofort die Neuberechnung (Live-Reaktivität)
  const [minutes, setMinutes] = useState(60);
  const [energy, setEnergy] = useState(4);
  const [soreness, setSoreness] = useState(1);
  // Satz-Eingaben + abgehakte Sätze
  const [inputs, setInputs] = useState<Record<string, SetInput>>({});
  const [done, setDone] = useState<Record<string, boolean>>({});
  // Pausen-Timer
  const [rest, setRest] = useState(0);

  const reloadToday = () =>
    api.getTodayWorkout().then((r) => {
      setExercises(r.exercises);
      setSwaps(r.swaps);
      setDrops(r.drops);
      setTodayLabel(r.label);
    });

  useEffect(() => {
    reloadToday().catch(console.error);
    api.getLogs(todayISO()).then((r) => {
      setLogs(r.logs);
      const d: Record<string, boolean> = {};
      for (const l of r.logs) d[`${l.exercise_id}#${l.set_index}`] = true;
      setDone(d);
    }).catch(console.error);
    api.getSchedule().then(setSchedule).catch(console.error);
  }, []);

  // Pausen-Timer herunterzählen
  useEffect(() => {
    if (rest <= 0) return;
    const t = setInterval(() => setRest((r) => (r > 0 ? r - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [rest > 0]);

  // T13–T18: Live-Anpassung der heutigen Übungen an den Check-in (jede Slider-Bewegung neu)
  const adjusted = useMemo(
    () => adjustWorkout(exercises, minutes, energy, soreness) as { exercises: (WorkoutEntry & { sets: number; dropped: boolean; note: string })[]; totalMinutes: number; droppedIds: string[] },
    [exercises, minutes, energy, soreness],
  );

  // Deload-Woche erkennen (erster Log = Planstart, 6-Wochen-Zyklus aus CFG.MESO)
  const isDeload = useMemo(() => {
    if (logs.length === 0) return false;
    const start = logs.map((l) => l.date).sort()[0]!;
    const days = Math.floor((new Date(todayISO()).getTime() - new Date(start).getTime()) / 86_400_000);
    const weekInCycle = (Math.floor(days / 7) % CFG.MESO.weeks) + 1;
    return weekInCycle === CFG.MESO.deloadWeek;
  }, [logs]);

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

  const isTrainingToday = schedule?.today.isTrainingDay ?? true;

  const doMove = async (from: string, to: string) => {
    const s = await api.moveTraining(from, to);
    setSchedule(s);
  };

  // Alternativübungen laden (gleiche Muskelgruppe, eigenes Equipment) und Picker öffnen
  const openSwap = async (exId: string) => {
    if (swapFor === exId) {
      setSwapFor(null);
      return;
    }
    setSwapFor(exId);
    setAlts([]);
    setAltsLoading(true);
    try {
      const r = await api.getAlternatives(exId);
      setAlts(r.alternatives);
    } catch (err) {
      console.error(err);
    } finally {
      setAltsLoading(false);
    }
  };

  // Übung tauschen (wirkt auf heute, serverseitig gespeichert) und Liste neu laden
  const doSwap = async (from: string, to: string) => {
    try {
      const r = await api.swapExercise(from, to);
      setSwaps(r.swaps);
      await reloadToday();
      setSwapFor(null);
    } catch (err) {
      console.error(err);
    }
  };

  const doUnswap = async (from: string) => {
    try {
      const r = await api.unswap(from);
      setSwaps(r.swaps);
      await reloadToday();
    } catch (err) {
      console.error(err);
    }
  };

  // Übung aus heutigem Training entfernen (nicht aus der DB) / wieder reinnehmen
  const doDrop = async (exId: string) => {
    try {
      await api.addDrop(exId);
      await reloadToday();
      setSwapFor(null);
    } catch (err) {
      console.error(err);
    }
  };

  const doUndrop = async (exId: string) => {
    try {
      await api.removeDrop(exId);
      await reloadToday();
    } catch (err) {
      console.error(err);
    }
  };

  const firstUndoneSet = (ex: WorkoutEntry & { sets: number }): number | null => {
    for (let i = 1; i <= ex.sets; i++) if (!done[`${ex.id}#${i}`]) return i;
    return null;
  };

  const allSetsDone = (ex: WorkoutEntry & { sets: number }): boolean => firstUndoneSet(ex) === null;

  const inputFor = (ex: WorkoutEntry & { sets?: number }, setIndex: number): SetInput => {
    const key = `${ex.id}#${setIndex}`;
    const existing = inputs[key];
    if (existing) return existing;
    const hi = parseRepsRange(ex.target_reps)[1] as number;
    // T3–T5: nächster Satz bekommt den Live-Vorschlag (Gewicht/Wdh nach RIR des letzten Satzes)
    const hint = nextHint[ex.id];
    const sets = ex.sets ?? ex.default_sets;
    if (hint && firstUndoneSet({ ...ex, sets } as WorkoutEntry & { sets: number }) === setIndex) {
      return { weight: hint.weight, reps: hint.reps, rir: ex.target_rir };
    }
    return {
      weight: ex.rec?.weightKg ?? ex.last?.weight_kg ?? 0,
      reps: hi,
      rir: ex.target_rir,
    };
  };

  const setInput = (exId: string, setIndex: number, patch: Partial<SetInput>) => {
    setInputs((prev) => {
      const key = `${exId}#${setIndex}`;
      const cur = prev[key] ?? inputFor(exercises.find((e) => e.id === exId)!, setIndex);
      return { ...prev, [key]: { ...cur, ...patch } };
    });
  };

  // T2: Satz abhaken → in workout_logs speichern, Zeile wird grün, Pausen-Timer startet
  const toggleSet = async (ex: WorkoutEntry, setIndex: number, checked: boolean) => {
    const key = `${ex.id}#${setIndex}`;
    setDone((prev) => ({ ...prev, [key]: checked }));
    if (!checked) return;
    const input = inputFor(ex, setIndex);
    try {
      const { log } = await api.logSet({
        date: todayISO(),
        exercise_id: ex.id,
        set_index: setIndex,
        weight_kg: input.weight,
        reps: input.reps,
        rir: input.rir,
      });
      setLogs((prev) => [...prev, log]);
      setRest(CFG.DAY_FORM.defaultRestS); // Pausen-Timer automatisch starten
      // T3–T5: nächsten Satz sofort neu vorschlagen — Gewicht/Wdh an RIR-Leistung anpassen
      const step = progressionStepKg(ex.equipment, ex.muscle_group);
      const hi = parseRepsRange(ex.target_reps)[1] as number;
      const planned = { weightKg: ex.rec?.weightKg ?? input.weight, repsPlanned: hi, rirPlanned: ex.target_rir };
      const r = recommendNextSet(planned, { weightKg: input.weight, repsActual: input.reps, rirActual: input.rir }, step);
      let note = `Nächster Satz: ${r.weightKg} kg × ${r.repsPlanned} @ RIR ${r.rirPlanned}`;
      if (r.deltaKg > 0) note += ` (+${r.deltaKg} kg — Ziel übertroffen)`;
      else if (r.deltaKg < 0) note += ` (−${-r.deltaKg} kg — heute hart)`;
      else if (r.repsPlanned !== hi) note += ` (Wdh ${r.repsPlanned > hi ? '+' : ''}${r.repsPlanned - hi})`;
      setNextHint((prev) => ({ ...prev, [ex.id]: { weight: r.weightKg, reps: r.repsPlanned, note } }));
    } catch (err) {
      console.error(err);
      setDone((prev) => ({ ...prev, [key]: false }));
    }
  };

  const restLabel = `${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, '0')}`;

  // Geführter Modus: aktive (nicht gestrichene) Übungen, davon die erste offene
  const activeExercises = adjusted.exercises.filter((e) => !e.dropped);
  const guidedCandidates = activeExercises.filter((e) => !allSetsDone(e) && !guidedSkip.has(e.id));
  const currentGuided = guidedCandidates[0];
  const guidedDoneCount = activeExercises.filter((e) => allSetsDone(e)).length;
  const listToRender = guided ? (currentGuided ? [currentGuided] : []) : adjusted.exercises;

  return (
    <div className="space-y-4">
      <header>
        <p className="eyebrow">Training</p>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <IconDumbbell size={22} /> Workout
        </h1>
      </header>

      {/* Chips wie in MCI: Deload / verfügbare Zeit / Ort */}
      <div className="flex flex-wrap gap-2">
        {isDeload && (
          <span className="badge bg-transparent border border-success text-success font-semibold">Deload</span>
        )}
        <span className="badge badge-soft font-mono">{minutes} Minuten</span>
        {todayLabel && <span className="badge badge-soft badge-primary font-semibold">{todayLabel}</span>}
        <span className="badge badge-soft font-mono">Gym</span>
      </div>

      {/* Ruhetag / Verschieben */}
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
      {schedule && isTrainingToday && (
        <section className="card border border-base-300 bg-base-100 p-4 shadow-card space-y-2">
          <h2 className="font-semibold">Training verschieben</h2>
          <div className="flex gap-2">
            <input type="date" className="input field-3d flex-1 text-sm" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} aria-label="Neues Datum" />
            <button className="btn btn-outline btn-sm" disabled={!moveTo} onClick={() => void doMove(todayISO(), moveTo).then(() => setMoveTo(''))}>
              Verschieben
            </button>
          </div>
        </section>
      )}

      {/* Vorschau der kommenden Trainings — Übungen schon im Voraus planen/tauschen */}
      {isTrainingToday || upcoming.length > 0 ? (
        <UpcomingPlan
          upcoming={upcoming.slice(0, 7)}
          onMoved={() => api.getSchedule().then(setSchedule).catch(console.error)}
        />
      ) : null}

      {/* Pre-Workout-Check-in — Slider aktualisieren die Vorschau sofort live */}
      <section className="card bg-base-100 border border-base-300 shadow-card p-4 space-y-3">
        <h2 className="font-semibold">Check-in</h2>
        <Slider label="Verfügbare Zeit" value={minutes} min={15} max={90} onChange={setMinutes} format={(v) => `${v} min`} />
        <Slider label="Energie" value={energy} min={1} max={5} onChange={setEnergy} format={(v) => `${v} / 5`} />
        <Slider label="Muskelkater" value={soreness} min={1} max={5} onChange={setSoreness} format={(v) => `${v} / 5`} />
        <p className="text-xs text-base-content/60">
          {adjusted.exercises.filter((e) => !e.dropped).length} aktiv · geschätzt {Math.round(adjusted.totalMinutes)} min ·{' '}
          {adjusted.droppedIds.length} gestrichen
        </p>
      </section>

      {/* Geführter Modus: Training starten — eine Übung nach der anderen */}
      {isTrainingToday && activeExercises.length > 0 && (
        <section className="card border border-primary/40 bg-base-100 p-4 shadow-card">
          {!guided ? (
            <button className="btn btn-3d btn-primary w-full" onClick={() => { setGuided(true); setGuidedSkip(new Set()); }}>
              ▶ Training starten (geführt)
            </button>
          ) : currentGuided ? (
            <div>
              <p className="text-sm">
                Übung <strong>{guidedDoneCount + 1}</strong> von {activeExercises.length} — <strong>{currentGuided.name}</strong>
              </p>
              <progress className="progress progress-primary mt-2 w-full" value={guidedDoneCount} max={activeExercises.length} aria-label="Fortschritt" />
              <div className="mt-2 flex gap-2">
                <button
                  className="btn btn-outline btn-sm flex-1"
                  onClick={() => setGuidedSkip((prev) => new Set(prev).add(currentGuided.id))}
                >
                  Überspringen →
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => setGuided(false)}>
                  Alle anzeigen
                </button>
              </div>
            </div>
          ) : (
            <div>
              <p className="font-semibold">Training abgeschlossen — alle Sätze geloggt.</p>
              <button className="btn btn-outline btn-sm mt-2" onClick={() => setGuided(false)}>
                Zur Übersicht
              </button>
            </div>
          )}
        </section>
      )}

      {/* Übungsliste mit Live-Vorschau (nur an Trainingstagen; im geführten Modus nur die aktuelle Übung) */}
      {isTrainingToday && listToRender.map((ex) => (
        <section
          key={ex.id}
          className={`card border p-4 ${ex.dropped ? 'border-base-300 bg-base-100 opacity-50' : 'border-base-300 bg-base-100 shadow-card'}`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className={`min-w-0 flex-1 ${ex.dropped ? 'line-through' : ''}`}>
              <p className="text-[10px] uppercase tracking-wider text-base-content/50">{ex.muscle_group}</p>
              <h2 className="font-semibold">{ex.name}</h2>
              <p className="text-xs text-base-content/60">
                {ex.last
                  ? `Letztes Mal: ${ex.last.weight_kg} kg × ${ex.last.reps}${ex.last.rir != null ? ` @ RIR ${ex.last.rir}` : ''} → Heute: ${ex.rec?.weightKg ?? '—'} kg`
                  : 'Noch kein Log'}
                {ex.rec?.deltaKg ? ` (${ex.rec.deltaKg > 0 ? '+' : ''}${ex.rec.deltaKg} kg)` : ''}
              </p>
              <p className="mt-0.5 text-xs text-base-content/50">{ex.cue}</p>
              {nextHint[ex.id] && !allSetsDone(ex) && (
                <p className="mt-0.5 text-xs font-medium text-primary">{nextHint[ex.id]?.note}</p>
              )}
              <ExerciseDetailsPanel exerciseId={ex.id} />
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
              {ex.swappedFrom && (
                <span
                  className="badge badge-soft badge-primary max-w-[150px] truncate"
                  title={`Statt ${swaps.find((s2) => s2.to_exercise === ex.id)?.from_name ?? ex.swappedFrom}`}
                >
                  ⇄ statt {swaps.find((s2) => s2.to_exercise === ex.id)?.from_name ?? '…'}
                </span>
              )}
              <span className="badge badge-soft font-mono">
                {ex.sets}×{ex.target_reps}
              </span>
              {ex.swappedFrom ? (
                <button
                  className="btn btn-ghost btn-xs text-primary"
                  aria-label="Tausch aufheben"
                  title="Tausch aufheben (Originalübung wiederherstellen)"
                  onClick={() => void doUnswap(ex.swappedFrom as string)}
                >
                  ↺
                </button>
              ) : (
                <button
                  className={`btn btn-ghost btn-xs ${swapFor === ex.id ? 'text-primary' : ''}`}
                  aria-label="Übung tauschen"
                  title="Alternativübung wählen"
                  onClick={() => void openSwap(ex.id)}
                >
                  ⇄
                </button>
              )}
              <button
                className="btn btn-ghost btn-xs text-error"
                aria-label={`${ex.name} aus heutigem Training entfernen`}
                title="Aus heutigem Training entfernen (bleibt in der Datenbank)"
                onClick={() => void doDrop(ex.id)}
              >
                ✕
              </button>
            </div>
          </div>
          {swapFor === ex.id && (
            <div className="mt-3 rounded-lg border border-base-300 bg-base-200 p-3">
              <p className="mb-2 text-xs text-base-content/60">Alternativübung wählen (gleiche Muskelgruppe, dein Equipment):</p>
              {altsLoading && <p className="text-xs text-base-content/50">lade…</p>}
              {!altsLoading && alts.length === 0 && <p className="text-xs text-base-content/50">Keine Alternativen verfügbar.</p>}
              <ul className="space-y-1">
                {alts.map((a) => (
                  <li key={a.id}>
                    <button className="btn btn-outline btn-sm w-full justify-start gap-2 font-normal" onClick={() => void doSwap(ex.id, a.id)}>
                      <span>{a.name}</span>
                      <span className="badge badge-soft badge-xs font-mono">{EQUIPMENT_LABELS[a.equipment] ?? a.equipment}</span>
                      {a.category === 'compound' && <span className="badge badge-soft badge-xs">Grundübung</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {ex.note && <p className="mt-1 text-xs text-warning">{ex.note}</p>}

          {!ex.dropped && (
            <ul className="mt-3 space-y-2">
              {Array.from({ length: ex.sets }, (_, i) => i + 1).map((setIndex) => {
                const key = `${ex.id}#${setIndex}`;
                const isDone = done[key] === true;
                const input = inputFor(ex, setIndex);
                return (
                  <li
                    key={key}
                    className={`flex items-center gap-2 rounded-lg border px-2 py-2 transition-colors ${
                      isDone ? 'border-success bg-success/15' : 'border-base-300 bg-base-200'
                    }`}
                  >
                    <button
                      className={`btn btn-circle btn-sm ${isDone ? 'btn-success' : 'btn-outline'}`}
                      aria-pressed={isDone}
                      aria-label={`Satz ${setIndex} abhaken`}
                      onClick={() => void toggleSet(ex, setIndex, !isDone)}
                    >
                      {isDone ? <IconCheck size={16} /> : <span className="text-xs">{setIndex}</span>}
                    </button>
                    <label className="flex items-center gap-1 text-xs">
                      kg
                      <input
                        type="number"
                        step="0.5"
                        className="input input-sm field-3d w-20"
                        value={input.weight}
                        disabled={isDone}
                        onChange={(e) => setInput(ex.id, setIndex, { weight: Number(e.target.value) })}
                      />
                    </label>
                    <label className="flex items-center gap-1 text-xs">
                      Wdh
                      <input
                        type="number"
                        className="input input-sm field-3d w-16"
                        value={input.reps}
                        disabled={isDone}
                        onChange={(e) => setInput(ex.id, setIndex, { reps: Number(e.target.value) })}
                      />
                    </label>
                    <label className="flex items-center gap-1 text-xs">
                      RIR
                      <input
                        type="number"
                        className="input input-sm field-3d w-14"
                        value={input.rir}
                        disabled={isDone}
                        onChange={(e) => setInput(ex.id, setIndex, { rir: Number(e.target.value) })}
                      />
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}

      {/* Aus heutigem Training entfernte Übungen — ↺ holt sie zurück */}
      {isTrainingToday && drops.length > 0 && (
        <section className="card border border-dashed border-base-300 bg-base-100 p-3">
          <p className="text-xs text-base-content/50">Entfernt ({drops.length}):</p>
          <ul className="mt-1 space-y-1">
            {drops.map((d) => (
              <li key={d.exercise_id} className="flex items-center justify-between text-sm opacity-70">
                <span className="line-through">{d.name}</span>
                <button className="btn btn-ghost btn-xs" aria-label={`${d.name} wieder reinnehmen`} onClick={() => void doUndrop(d.exercise_id)}>
                  ↺
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Pausen-Timer — startet automatisch nach jedem abgehakten Satz */}
      {rest > 0 && (
        <div className="fixed bottom-20 left-1/2 z-10 flex -translate-x-1/2 items-center gap-3 rounded-full border border-primary bg-base-100 px-4 py-2 shadow-card">
          <span className="font-mono text-sm">Pause {restLabel}</span>
          <button className="btn btn-primary btn-sm" onClick={() => setRest(0)}>
            Überspringen
          </button>
        </div>
      )}
    </div>
  );
}
