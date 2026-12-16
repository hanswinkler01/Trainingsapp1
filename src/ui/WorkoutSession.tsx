import { useEffect, useMemo, useState } from 'react';
import { api, type DropRow, type ExerciseRow, type SwapRow, type WorkoutEntry, type WorkoutLogRow } from '../api';
import { adjustWorkout, isTimedReps, parseRepsRange, progressionStepKg, recommendNextSet, restInfoFor } from '../../shared/algorithm.js';
import { IconCheck, IconDumbbell } from './icons';
import { ExerciseDetailsPanel } from './ExerciseDetails';
import { ExercisePicker, ExerciseTile } from './ExercisePicker';
import { Card, Btn, Chip3d, Input3d } from './components';

/**
 * WorkoutSession — eigene Seite für ein konkretes Training (Datum als Prop).
 *
 * Wird aus der Workout-Übersicht geöffnet ("Training starten") und arbeitet das
 * Training Übung für Übung ab (geführt): pro Satz kg / Wdh (bzw. Sek bei
 * Zeit-Übungen) / RIR eingeben und abhaken → landet als workout_logs in der DB und
 * fließt in den lernenden Algorithmus ein (nächster Satz wird sofort vorgeschlagen).
 * Zeit-Übungen (target_reps z. B. '30-60s') loggen RIR = null und bekommen
 * Sekunden statt Wiederholungen. Tausch (⇄) / Entfernen (✕) wirken auf dieses Datum.
 */

// Eingaben als Strings — erst beim Loggen geparst. Sonst wird ein geleertes Feld
// sofort wieder zu "0" (Number('') === 0) und man kann die 0 nicht weglöschen.
interface SetInput {
  weight: string;
  reps: string;
  rir: string;
}

/** Zeit-Übung? target_reps endet auf 's' (z. B. '30-60s') → Sekunden statt Wdh, RIR = null. */
export const isTimedExercise = (ex: { target_reps: string }) => isTimedReps(ex.target_reps);

function Slider({
  label,
  value,
  min,
  max,
  onChange,
  format,
  disabled = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
  disabled?: boolean;
}) {
  return (
    <label className={`block ${disabled ? 'opacity-50' : ''}`}>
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
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="range range-primary mt-1 w-full disabled:cursor-not-allowed"
        aria-label={label}
      />
    </label>
  );
}

export function WorkoutSession({ date, onExit }: { date: string; onExit: () => void }) {
  const [exercises, setExercises] = useState<WorkoutEntry[]>([]);
  const [swaps, setSwaps] = useState<SwapRow[]>([]);
  const [drops, setDrops] = useState<DropRow[]>([]);
  const [label, setLabel] = useState('');
  const [isTrainingDay, setIsTrainingDay] = useState(true);
  const [logs, setLogs] = useState<WorkoutLogRow[]>([]);
  // Alternativübungen-Picker
  const [swapFor, setSwapFor] = useState<string | null>(null);
  const [alts, setAlts] = useState<ExerciseRow[]>([]);
  const [altsLoading, setAltsLoading] = useState(false);
  // V2a: Ad-hoc-Übung zum Tag hinzufügen (Picker über alle Übungen + eigene anlegen)
  const [addPickerOpen, setAddPickerOpen] = useState(false);
  const [allExercises, setAllExercises] = useState<ExerciseRow[]>([]);
  const [addLoading, setAddLoading] = useState(false);
  // T3–T5: Live-Vorschlag für den nächsten Satz nach jedem geloggten Satz (pro Übung)
  const [nextHint, setNextHint] = useState<Record<string, { weight: number; reps: number; note: string }>>({});
  // Geführter Modus: eine Übung nach der anderen (Standard an)
  const [guided, setGuided] = useState(true);
  const [guidedSkip, setGuidedSkip] = useState<Set<string>>(new Set());
  // Check-in-State — jede Änderung triggert sofort die Neuberechnung (Live-Reaktivität).
  // Sperre: einmal angegeben (Slider bewegt) -> Werte + Sperre pro Tag persistiert, damit
  // man den Check-in nicht versehentlich (z. B. beim Wischen) verstellt. Per „✎ Ändern“ wird
  // die Sperre wieder aufgehoben — erst das nächste Bewegen sperrt erneut (unlockCheckin).
  const checkinKey = `traningsapp_checkin_${date}`;
  const [checkin, setCheckin] = useState<{ minutes: number; energy: number; soreness: number; locked: boolean } | null>(() => {
    try {
      const raw = localStorage.getItem(checkinKey);
      if (!raw) return null;
      const c = JSON.parse(raw) as { minutes: number; energy: number; soreness: number; locked: boolean };
      return c && Number.isFinite(c.minutes) && Number.isFinite(c.energy) && Number.isFinite(c.soreness) ? c : null;
    } catch {
      return null;
    }
  });
  const [minutes, setMinutes] = useState(checkin?.minutes ?? 60);
  const [energy, setEnergy] = useState(checkin?.energy ?? 4);
  const [soreness, setSoreness] = useState(checkin?.soreness ?? 1);
  const checkinLocked = checkin?.locked === true;
  const setCheckinValue = (key: 'minutes' | 'energy' | 'soreness', v: number) => {
    if (key === 'minutes') setMinutes(v);
    else if (key === 'energy') setEnergy(v);
    else setSoreness(v);
    const next = {
      minutes: key === 'minutes' ? v : minutes,
      energy: key === 'energy' ? v : energy,
      soreness: key === 'soreness' ? v : soreness,
      locked: true,
    };
    try {
      localStorage.setItem(checkinKey, JSON.stringify(next));
    } catch {
      // localStorage nicht verfügbar — Sperre gilt dann nur für diese Session
    }
    setCheckin(next);
  };
  // Sperre aufheben: Slider werden wieder beweglich (Werte bleiben erhalten)
  const unlockCheckin = () => {
    const next = { minutes, energy, soreness, locked: false };
    try {
      localStorage.setItem(checkinKey, JSON.stringify(next));
    } catch {
      // localStorage nicht verfügbar — Entsperrung gilt dann nur für diese Session
    }
    setCheckin(next);
  };
  // Satz-Eingaben + abgehakte Sätze
  const [inputs, setInputs] = useState<Record<string, SetInput>>({});
  const [done, setDone] = useState<Record<string, boolean>>({});
  // Pausen-Timer + Grund der Pausenlänge (Grundübung 3–5 min, Isolation 90 s …)
  const [rest, setRest] = useState(0);
  const [restWhy, setRestWhy] = useState('');
  // V2: Cardio-Einheiten (kategorie 'cardio') — dauer/hf/gefuehl loggen -> cardio_logs (TRIMP/ACWR)
  const [cardioInputs, setCardioInputs] = useState<Record<string, { dauer: string; hf: string; gefuehl: number | null }>>({});
  const [cardioDone, setCardioDone] = useState<Set<string>>(new Set());
  // V2a: Mobility-Sessions (kategorie 'mobility' mit dauer_min) — dauer + kater 0–3 loggen -> mobility_logs
  const [mobilityInputs, setMobilityInputs] = useState<Record<string, { dauer: string; kater: number | null }>>({});
  const [mobilityDone, setMobilityDone] = useState<Set<string>>(new Set());

  const reload = () =>
    api.getDayPlan(date).then((r) => {
      setExercises(r.exercises);
      setSwaps(r.swaps);
      setDrops(r.drops);
      setLabel(r.label);
      setIsTrainingDay(r.isTrainingDay);
    });

  useEffect(() => {
    reload().catch(console.error);
    api.getLogs(date).then((r) => {
      setLogs(r.logs);
      const d: Record<string, boolean> = {};
      for (const l of r.logs) d[`${l.exercise_id}#${l.set_index}`] = true;
      setDone(d);
    }).catch(console.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  // Pausen-Timer herunterzählen (ein Intervall, tickt nur solange rest > 0)
  useEffect(() => {
    const t = setInterval(() => setRest((r) => (r > 0 ? r - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, []);

  // T13–T18: Live-Anpassung an den Check-in (jede Slider-Bewegung neu)
  const adjusted = useMemo(
    () => adjustWorkout(exercises, minutes, energy, soreness) as { exercises: (WorkoutEntry & { sets: number; dropped: boolean; note: string })[]; totalMinutes: number; droppedIds: string[] },
    [exercises, minutes, energy, soreness],
  );

  const findEx = (id: string) => adjusted.exercises.find((e) => e.id === id) ?? exercises.find((e) => e.id === id);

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

  const doSwap = async (from: string, to: string) => {
    try {
      const r = await api.swapExercise(from, to, date);
      setSwaps(r.swaps);
      await reload();
      setSwapFor(null);
    } catch (err) {
      console.error(err);
    }
  };

  const doUnswap = async (from: string) => {
    try {
      const r = await api.unswap(from, date);
      setSwaps(r.swaps);
      await reload();
    } catch (err) {
      console.error(err);
    }
  };

  // V2a: beliebige Übung ad hoc zu diesem Tag hinzufügen (workout_adds)
  const openAddPicker = async () => {
    setAddPickerOpen(true);
    setAddLoading(true);
    try {
      const r = await api.getExercises();
      setAllExercises(r.exercises);
    } catch (err) {
      console.error(err);
    } finally {
      setAddLoading(false);
    }
  };

  const doAdd = async (exId: string) => {
    try {
      await api.addWorkoutAdd(exId, date);
      setAddPickerOpen(false);
      await reload();
    } catch (err) {
      console.error(err);
    }
  };

  const doDrop = async (exId: string) => {
    try {
      await api.addDrop(exId, date);
      await reload();
      setSwapFor(null);
    } catch (err) {
      console.error(err);
    }
  };

  const doUndrop = async (exId: string) => {
    try {
      await api.removeDrop(exId, date);
      await reload();
    } catch (err) {
      console.error(err);
    }
  };

  const firstUndoneSet = (ex: WorkoutEntry & { sets: number }): number | null => {
    for (let i = 1; i <= ex.sets; i++) if (!done[`${ex.id}#${i}`]) return i;
    return null;
  };

  /** Mobility als Session (plan_item mit dauer_min, satz=0) statt als Satzfolge. */
  const isMobilitySession = (ex: WorkoutEntry) => ex.kategorie === 'mobility' && ex.dauer_min != null;

  const allSetsDone = (ex: WorkoutEntry & { sets: number }): boolean => {
    if (ex.kategorie === 'cardio') return cardioDone.has(ex.id); // Cardio = 1 Session statt Sätze
    if (isMobilitySession(ex)) return mobilityDone.has(ex.id); // V2a: Mobility-Session statt Sätze
    return firstUndoneSet(ex) === null;
  };

  // V2: Cardio-Session loggen (dauer_min + Ø HF + Gefühl 1–5) — landet in cardio_logs, fließt als TRIMP in den ACWR
  const logCardio = async (ex: WorkoutEntry) => {
    const inp = cardioInputs[ex.id] ?? { dauer: String(ex.dauer_min ?? 25), hf: ex.hf_ziel ? String(ex.hf_ziel) : '', gefuehl: null };
    const dauer = Math.max(1, Math.round(Number(inp.dauer) || ex.dauer_min || 25));
    const hf = inp.hf === '' ? null : Math.min(220, Math.max(30, Math.round(Number(inp.hf) || 0)));
    try {
      await api.addCardio({ date, dauer_min: dauer, hf_avg: hf, gefuehl: inp.gefuehl ?? null });
      setCardioDone((prev) => new Set(prev).add(ex.id));
      const ri = restInfoFor(ex);
      setRest(ri.seconds);
      setRestWhy(ri.reason);
    } catch (err) {
      console.error(err);
    }
  };

  // V2a: Mobility-Session loggen (dauer_min + Kater 0–3) — landet in mobility_logs (Load dauer×2)
  // und spiegelt den Kater als body_metrics.muskelkater des Tages (Wochen-Update)
  const logMobility = async (ex: WorkoutEntry) => {
    const inp = mobilityInputs[ex.id] ?? { dauer: String(ex.dauer_min ?? 10), kater: null };
    const dauer = Math.max(1, Math.round(Number(inp.dauer) || ex.dauer_min || 10));
    try {
      await api.addMobility({ date, exercise_id: ex.id, dauer_min: dauer, kater: inp.kater ?? null });
      setMobilityDone((prev) => new Set(prev).add(ex.id));
    } catch (err) {
      console.error(err);
    }
  };

  // Geloggter Satz für diese Übung/diesen Satz (aus workout_logs für dieses Datum)
  const logFor = (exId: string, setIndex: number) => logs.find((l) => l.exercise_id === exId && l.set_index === setIndex);

  const inputFor = (ex: WorkoutEntry & { sets?: number }, setIndex: number): SetInput => {
    const key = `${ex.id}#${setIndex}`;
    const existing = inputs[key];
    if (existing) return existing;
    // Bereits geloggter Satz: echte Trainingsdaten anzeigen (für "Training ansehen")
    const log = logFor(ex.id, setIndex);
    if (log) {
      return {
        weight: log.weight_kg > 0 ? String(log.weight_kg) : '',
        reps: String(log.reps),
        rir: log.rir != null ? String(log.rir) : '',
      };
    }
    const timed = isTimedExercise(ex);
    const hi = parseRepsRange(ex.target_reps)[1] as number;
    // T3–T5: nächster Satz bekommt den Live-Vorschlag (Gewicht/Wdh nach RIR des letzten Satzes)
    const hint = nextHint[ex.id];
    const sets = ex.sets ?? ex.default_sets;
    if (hint && firstUndoneSet({ ...ex, sets } as WorkoutEntry & { sets: number }) === setIndex) {
      return { weight: hint.weight > 0 ? String(hint.weight) : '', reps: String(hint.reps), rir: timed ? '' : String(ex.target_rir) };
    }
    // Gewicht 0 -> leeres Feld (statt "0"), damit man direkt reintippen kann
    const w = ex.rec?.weightKg ?? ex.last?.weight_kg ?? 0;
    return {
      weight: w > 0 ? String(w) : '',
      reps: String(hi),
      rir: timed ? '' : String(ex.target_rir),
    };
  };

  const setInput = (exId: string, setIndex: number, patch: Partial<SetInput>) => {
    setInputs((prev) => {
      const key = `${exId}#${setIndex}`;
      const ex = findEx(exId);
      const cur = prev[key] ?? (ex ? inputFor(ex, setIndex) : { weight: '', reps: '', rir: '' });
      return { ...prev, [key]: { ...cur, ...patch } };
    });
  };

  // T2: Satz abhaken → in workout_logs speichern, Zeile wird grün, Pausen-Timer startet.
  // Häkchen zurücknehmen löscht den Satz serverseitig (DELETE /logs/:id) — sonst bliebe
  // der Log in der DB und würde Stats/Tonnage doppelt zählen.
  const toggleSet = async (ex: WorkoutEntry, setIndex: number, checked: boolean) => {
    const key = `${ex.id}#${setIndex}`;
    if (!checked) {
      const existing = logs.find((l) => l.exercise_id === ex.id && l.set_index === setIndex);
      setDone((prev) => ({ ...prev, [key]: false }));
      if (existing) {
        try {
          await api.deleteLog(existing.id);
          setLogs((prev) => prev.filter((l) => l.id !== existing.id));
        } catch (err) {
          console.error(err);
          setDone((prev) => ({ ...prev, [key]: true })); // Rollback
        }
      }
      return;
    }
    setDone((prev) => ({ ...prev, [key]: true }));
    const input = inputFor(ex, setIndex);
    const timed = isTimedExercise(ex);
    // Strings parsen + clampen: Gewicht/Wdh nie negativ, RIR 0–5 — sonst schlägt das Server-Logging fehl
    const weight = Math.max(0, Number(input.weight) || 0);
    const reps = Math.max(0, Math.round(Number(input.reps) || 0));
    const rir = timed || input.rir === '' ? null : Math.min(5, Math.max(0, Math.round(Number(input.rir) || 0)));
    try {
      const { log } = await api.logSet({
        date,
        exercise_id: ex.id,
        set_index: setIndex,
        weight_kg: weight,
        reps,
        rir,
      });
      setLogs((prev) => [...prev, log]);
      // Pausen-Timer automatisch starten — typabhängig und RIR-adaptiv (schwere Grundübung
      // am Limit 5 min, RIR 2 -> 4 min, locker -> 3 min; Isolation 90 s)
      const ri = restInfoFor(ex, { rir });
      setRest(ri.seconds);
      setRestWhy(ri.reason);
      const [lo, hi] = parseRepsRange(ex.target_reps) as [number, number];
      if (timed) {
        // Zeit-Übung: Dauer statt Gewicht anpassen (±5 s)
        const delta = reps >= hi ? 5 : reps <= lo ? -5 : 0;
        const secs = Math.max(10, hi + delta);
        setNextHint((prev) => ({
          ...prev,
          [ex.id]: {
            weight,
            reps: secs,
            note: `Nächster Satz: ${secs} s halten${delta > 0 ? ' (+5 s — Ziel erreicht)' : delta < 0 ? ' (−5 s — knapp gehalten)' : ''}`,
          },
        }));
      } else {
        // T3–T5: nächsten Satz sofort neu vorschlagen — Gewicht/Wdh an RIR-Leistung anpassen
        const step = progressionStepKg(ex.equipment, ex.muscle_group);
        const planned = { weightKg: ex.rec?.weightKg ?? weight, repsPlanned: hi, rirPlanned: ex.target_rir };
        const r = recommendNextSet(planned, { weightKg: weight, repsActual: reps, rirActual: rir ?? planned.rirPlanned }, step);
        let note = `Nächster Satz: ${r.weightKg} kg × ${r.repsPlanned} @ RIR ${r.rirPlanned}`;
        if (r.deltaKg > 0) note += ` (+${r.deltaKg} kg — Ziel übertroffen)`;
        else if (r.deltaKg < 0) note += ` (−${-r.deltaKg} kg — heute hart)`;
        else if (r.repsPlanned !== hi) note += ` (Wdh ${r.repsPlanned > hi ? '+' : ''}${r.repsPlanned - hi})`;
        setNextHint((prev) => ({ ...prev, [ex.id]: { weight: r.weightKg, reps: r.repsPlanned, note } }));
      }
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
        <Btn variant="ghost" size="sm" className="-ml-2" onClick={onExit}>
          ← Zur Übersicht
        </Btn>
        <p className="eyebrow mt-1">{date}</p>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <IconDumbbell size={22} /> {label || 'Training'}
        </h1>
      </header>

      {!isTrainingDay && (
        <Card compact>
          <p className="text-sm text-base-content/60">An diesem Tag ist kein Training geplant.</p>
        </Card>
      )}

      {isTrainingDay && activeExercises.length > 0 && (
        <>
          {/* Fortschritt + geführter Modus */}
          <Card compact className="border-primary/40">
            {!guided ? (
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm">
                  Fortschritt: <strong>{guidedDoneCount}</strong> von {activeExercises.length} Übungen abgeschlossen
                </p>
                <Btn variant="outline" size="sm" onClick={() => setGuided(true)}>
                  Geführt starten ▶
                </Btn>
              </div>
            ) : currentGuided ? (
              <div>
                <p className="text-sm">
                  Übung <strong>{guidedDoneCount + 1}</strong> von {activeExercises.length} — <strong>{currentGuided.name}</strong>
                </p>
                <progress className="progress progress-primary mt-2 w-full" value={guidedDoneCount} max={activeExercises.length} aria-label="Fortschritt" />
                <div className="mt-2 flex gap-2">
                  <Btn
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => setGuidedSkip((prev) => new Set(prev).add(currentGuided.id))}
                  >
                    Überspringen →
                  </Btn>
                  <Btn variant="ghost" size="sm" onClick={() => setGuided(false)}>
                    Alle anzeigen
                  </Btn>
                </div>
              </div>
            ) : (
              <div>
                <p className="font-semibold">Training abgeschlossen — alle Sätze geloggt.</p>
                <Btn variant="outline" size="sm" className="mt-2" onClick={onExit}>
                  Zurück zur Übersicht
                </Btn>
              </div>
            )}
          </Card>

          {/* Pre-Workout-Check-in — Slider aktualisieren die Vorschau sofort live */}
          <Card compact className="space-y-3">
            <h2 className="font-semibold">Check-in</h2>
            <Slider
              label="Verfügbare Zeit"
              value={minutes}
              min={15}
              max={90}
              disabled={checkinLocked}
              onChange={(v) => setCheckinValue('minutes', v)}
              format={(v) => `${v} min`}
            />
            <Slider
              label="Energie"
              value={energy}
              min={1}
              max={5}
              disabled={checkinLocked}
              onChange={(v) => setCheckinValue('energy', v)}
              format={(v) => `${v} / 5`}
            />
            <Slider
              label="Muskelkater"
              value={soreness}
              min={1}
              max={5}
              disabled={checkinLocked}
              onChange={(v) => setCheckinValue('soreness', v)}
              format={(v) => `${v} / 5`}
            />
            {checkinLocked ? (
              <p className="flex items-center justify-between gap-2 text-xs font-medium text-primary">
                <span>Für heute festgelegt.</span>
                <Btn
                  variant="ghost"
                  size="xs"
                  className="-mr-1 shrink-0 text-primary"
                  aria-label="Check-in ändern"
                  title="Check-in nachträglich anpassen (erst das nächste Bewegen legt ihn wieder fest)"
                  onClick={unlockCheckin}
                >
                  ✎ Ändern
                </Btn>
              </p>
            ) : (
              checkin !== null && (
                <p className="text-xs text-base-content/50">Erst nach dem Bewegen eines Sliders wird der Check-in erneut festgelegt.</p>
              )
            )}
            <p className="text-xs text-base-content/60">
              {activeExercises.length} aktiv · geschätzt {Math.round(adjusted.totalMinutes)} min ·{' '}
              {adjusted.droppedIds.length} gestrichen
            </p>
          </Card>
        </>
      )}

      {/* Übungsliste mit Live-Vorschau (im geführten Modus nur die aktuelle Übung) */}
      {isTrainingDay && listToRender.map((ex) => {
        const timed = isTimedExercise(ex);
        const isCardio = ex.kategorie === 'cardio';
        const isMobility = ex.kategorie === 'mobility';
        const isMobSession = isMobilitySession(ex);
        return (
          <Card
            key={ex.id}
            compact
            variant={ex.dropped ? 'flat' : 'default'}
            className={ex.dropped ? 'opacity-50' : ''}
          >
            <div className="flex items-start gap-3">
              <ExerciseTile muscleGroup={ex.muscle_group} />
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-[0.14em] text-base-content/50">{ex.muscle_group}</p>
                <h2 className={`hyphens-auto break-words font-semibold leading-snug ${ex.dropped ? 'line-through' : ''}`}>{ex.name}</h2>
                {/* Badges in eigener Zeile — klauen dem Titel auf schmalen Screens nicht die Breite */}
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {ex.swappedFrom && (
                    <span
                      className="max-w-full hyphens-auto break-words rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary"
                      title={`Statt ${swaps.find((s2) => s2.to_exercise === ex.id)?.from_name ?? ex.swappedFrom}`}
                    >
                      ⇄ statt {swaps.find((s2) => s2.to_exercise === ex.id)?.from_name ?? '…'}
                    </span>
                  )}
                  <span className="badge badge-soft font-mono">
                    {isCardio ? `Cardio ${ex.dauer_min ?? '?'} min` : isMobSession ? `Mobility ${ex.dauer_min ?? '?'} min` : `${ex.sets}×${ex.target_reps}`}
                  </span>
                  {isCardio && ex.hf_ziel != null && <span className="badge badge-soft badge-secondary">HF ≤ {ex.hf_ziel}</span>}
                  {isMobility && <span className="badge badge-soft badge-accent">Mobility</span>}
                  {(ex as unknown as { added_at?: string }).added_at && <span className="badge badge-soft badge-secondary badge-xs">+ heute hinzugefügt</span>}
                </div>
                <p className={`mt-1 break-words text-xs text-base-content/60 ${ex.dropped ? 'line-through' : ''}`}>
                  {ex.last
                    ? `Letztes Mal: ${ex.last.weight_kg} kg × ${ex.last.reps}${ex.last.rir != null ? ` @ RIR ${ex.last.rir}` : ''} → Heute: ${ex.rec?.weightKg ?? '—'} kg`
                    : 'Noch kein Log'}
                  {ex.rec?.deltaKg ? ` (${ex.rec.deltaKg > 0 ? '+' : ''}${ex.rec.deltaKg} kg)` : ''}
                </p>
                <p className={`mt-0.5 break-words text-xs text-base-content/50 ${ex.dropped ? 'line-through' : ''}`}>{ex.cue}</p>
                {nextHint[ex.id] && !allSetsDone(ex) && (
                  <p className="mt-0.5 text-xs font-medium text-primary">{nextHint[ex.id]?.note}</p>
                )}
                <ExerciseDetailsPanel exerciseId={ex.id} />
              </div>
              <div className="flex shrink-0 flex-col items-center gap-1">
                {ex.swappedFrom ? (
                  <Btn
                    variant="ghost"
                    size="xs"
                    className="text-primary"
                    aria-label="Tausch aufheben"
                    title="Tausch aufheben (Originalübung wiederherstellen)"
                    onClick={() => void doUnswap(ex.swappedFrom as string)}
                  >
                    ↺
                  </Btn>
                ) : (
                  <Btn
                    variant="ghost"
                    size="xs"
                    className={swapFor === ex.id ? 'text-primary' : ''}
                    aria-label="Übung tauschen"
                    title="Alternativübung wählen"
                    onClick={() => void openSwap(ex.id)}
                  >
                    ⇄
                  </Btn>
                )}
                <Btn
                  variant="ghost"
                  size="xs"
                  aria-label={`${ex.name} aus dem Training entfernen`}
                  title="Aus diesem Trainingstag entfernen (bleibt in der Datenbank)"
                  onClick={() => void doDrop(ex.id)}
                >
                  ✕
                </Btn>
              </div>
            </div>
            {ex.note && <p className="mt-1 text-xs text-warning">{ex.note}</p>}

            {/* V2: Cardio-Einheit — Dauer + Ø HF + Gefühl statt Satz-Tabelle */}
            {!ex.dropped && isCardio && (
              <div
                className={`mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-btn border px-2 py-2 ${
                  cardioDone.has(ex.id) ? 'border-success bg-success/15' : 'border-base-300 bg-base-200'
                }`}
              >
                <Btn
                  circle
                  size="sm"
                  variant={cardioDone.has(ex.id) ? 'success' : 'outline'}
                  aria-pressed={cardioDone.has(ex.id)}
                  aria-label="Cardio-Session loggen"
                  onClick={() => void logCardio(ex)}
                >
                  {cardioDone.has(ex.id) ? <IconCheck size={16} /> : <span className="text-xs">▶</span>}
                </Btn>
                <label className="flex items-center gap-1 text-xs">
                  Dauer (min)
                  <Input3d
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={600}
                    className="input-sm w-16 min-w-0 no-spinner"
                    value={cardioInputs[ex.id]?.dauer ?? String(ex.dauer_min ?? 25)}
                    disabled={cardioDone.has(ex.id)}
                    onChange={(e) =>
                      setCardioInputs((p) => ({ ...p, [ex.id]: { dauer: e.target.value, hf: p[ex.id]?.hf ?? '', gefuehl: p[ex.id]?.gefuehl ?? null } }))
                    }
                  />
                </label>
                <label className="flex items-center gap-1 text-xs">
                  Ø HF
                  <Input3d
                    type="number"
                    inputMode="numeric"
                    min={30}
                    max={220}
                    className="input-sm w-14 min-w-0 no-spinner"
                    placeholder={ex.hf_ziel != null ? `≤ ${ex.hf_ziel}` : ''}
                    value={cardioInputs[ex.id]?.hf ?? ''}
                    disabled={cardioDone.has(ex.id)}
                    onChange={(e) =>
                      setCardioInputs((p) => ({ ...p, [ex.id]: { dauer: p[ex.id]?.dauer ?? '', hf: e.target.value, gefuehl: p[ex.id]?.gefuehl ?? null } }))
                    }
                  />
                </label>
                <span className="flex items-center gap-1 text-xs">
                  Gefühl
                  {[1, 2, 3, 4, 5].map((g) => (
                    <Chip3d
                      key={g}
                      pressed={cardioInputs[ex.id]?.gefuehl === g}
                      className="px-1.5 py-0.5 text-xs"
                      disabled={cardioDone.has(ex.id)}
                      aria-label={`Gefühl ${g} von 5`}
                      onClick={() => setCardioInputs((p) => ({ ...p, [ex.id]: { dauer: p[ex.id]?.dauer ?? String(ex.dauer_min ?? 25), hf: p[ex.id]?.hf ?? '', gefuehl: g } }))}
                    >
                      {g}
                    </Chip3d>
                  ))}
                </span>
                {cardioDone.has(ex.id) && <span className="text-xs font-medium text-success">als Session geloggt (TRIMP)</span>}
              </div>
            )}

            {/* V2a: Mobility-Session (plan_item mit dauer_min) — Dauer + Kater 0–3 statt Satz-Tabelle */}
            {!ex.dropped && isMobSession && (
              <div
                className={`mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-btn border px-2 py-2 ${
                  mobilityDone.has(ex.id) ? 'border-success bg-success/15' : 'border-base-300 bg-base-200'
                }`}
              >
                <Btn
                  circle
                  size="sm"
                  variant={mobilityDone.has(ex.id) ? 'success' : 'outline'}
                  aria-pressed={mobilityDone.has(ex.id)}
                  aria-label="Mobility-Session loggen"
                  onClick={() => void logMobility(ex)}
                >
                  {mobilityDone.has(ex.id) ? <IconCheck size={16} /> : <span className="text-xs">▶</span>}
                </Btn>
                <label className="flex items-center gap-1 text-xs">
                  Dauer (min)
                  <Input3d
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={600}
                    className="input-sm w-16 min-w-0 no-spinner"
                    value={mobilityInputs[ex.id]?.dauer ?? String(ex.dauer_min ?? 10)}
                    disabled={mobilityDone.has(ex.id)}
                    onChange={(e) => setMobilityInputs((p) => ({ ...p, [ex.id]: { dauer: e.target.value, kater: p[ex.id]?.kater ?? null } }))}
                  />
                </label>
                <span className="flex items-center gap-1 text-xs">
                  Kater
                  {[0, 1, 2, 3].map((k) => (
                    <Chip3d
                      key={k}
                      pressed={mobilityInputs[ex.id]?.kater === k}
                      className="px-1.5 py-0.5 text-xs"
                      disabled={mobilityDone.has(ex.id)}
                      aria-label={`Muskelkater ${k} von 3`}
                      onClick={() => setMobilityInputs((p) => ({ ...p, [ex.id]: { dauer: p[ex.id]?.dauer ?? String(ex.dauer_min ?? 10), kater: k } }))}
                    >
                      {k}
                    </Chip3d>
                  ))}
                </span>
                {mobilityDone.has(ex.id) && <span className="text-xs font-medium text-success">geloggt (Load = Dauer × 2)</span>}
              </div>
            )}

            {!ex.dropped && !isCardio && !isMobSession && (
              <ul className="mt-3 space-y-2">
                {Array.from({ length: ex.sets }, (_, i) => i + 1).map((setIndex) => {
                  const key = `${ex.id}#${setIndex}`;
                  const isDone = done[key] === true;
                  const input = inputFor(ex, setIndex);
                  return (
                    <li
                      key={key}
                      className={`flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-btn border px-2 py-2 transition-colors ${
                        isDone ? 'border-success bg-success/15' : 'border-base-300 bg-base-200'
                      }`}
                    >
                      <Btn
                        circle
                        size="sm"
                        variant={isDone ? 'success' : 'outline'}
                        aria-pressed={isDone}
                        aria-label={`Satz ${setIndex} abhaken`}
                        onClick={() => void toggleSet(ex, setIndex, !isDone)}
                      >
                        {isDone ? <IconCheck size={16} /> : <span className="text-xs">{setIndex}</span>}
                      </Btn>
                      <label className="flex items-center gap-1 text-xs">
                        kg
                        <Input3d
                          type="number"
                          inputMode="decimal"
                          step="0.5"
                          min={0}
                          className="input-sm w-16 min-w-0 no-spinner"
                          value={input.weight}
                          disabled={isDone}
                          onChange={(e) => setInput(ex.id, setIndex, { weight: e.target.value })}
                        />
                      </label>
                      <label className="flex items-center gap-1 text-xs">
                        {timed ? 'Sek' : 'Wdh'}
                        <Input3d
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={timed ? 5 : 1}
                          className="input-sm w-14 min-w-0 no-spinner"
                          value={input.reps}
                          disabled={isDone}
                          onChange={(e) => setInput(ex.id, setIndex, { reps: e.target.value })}
                        />
                      </label>
                      {!timed && (
                        <label className="flex items-center gap-1 text-xs">
                          RIR
                          <Input3d
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={5}
                            step={1}
                            className="input-sm w-12 min-w-0 no-spinner"
                            value={input.rir}
                            disabled={isDone}
                            onChange={(e) => setInput(ex.id, setIndex, { rir: e.target.value })}
                          />
                        </label>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        );
      })}

      {/* V2a: beliebige Übung ad hoc zu diesem Trainingstag hinzufügen */}
      {isTrainingDay && (
        <Card compact className="border-dashed border-primary/40">
          <Btn variant="outline" size="sm" className="w-full" onClick={() => void openAddPicker()}>
            ＋ Übung zu diesem Training hinzufügen…
          </Btn>
        </Card>
      )}

      {/* Aus dem Training entfernte Übungen — ↺ holt sie zurück */}
      {isTrainingDay && drops.length > 0 && (
        <Card compact className="border-dashed border-base-300">
          <p className="text-xs text-base-content/50">Entfernt ({drops.length}):</p>
          <ul className="mt-1 space-y-1">
            {drops.map((d) => (
              <li key={d.exercise_id} className="flex items-center justify-between gap-2 text-sm opacity-70">
                <span className="min-w-0 flex-1 hyphens-auto break-words line-through">{d.name}</span>
                <Btn variant="ghost" size="xs" className="shrink-0" aria-label={`${d.name} wieder reinnehmen`} onClick={() => void doUndrop(d.exercise_id)}>
                  ↺
                </Btn>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Übungswechsel als Bottom-Sheet (Suche + Filter, Auswahl sofort übernommen; V2a: eigene Übung anlegen) */}
      {swapFor && (
        <ExercisePicker
          title="Alternativübung wählen"
          items={alts}
          loading={altsLoading}
          onSelect={(a) => void doSwap(swapFor, a.id)}
          onClose={() => setSwapFor(null)}
          allowCreate
          onCreated={(ex) => void doSwap(swapFor, ex.id)}
        />
      )}

      {/* V2a: Ad-hoc-Übung hinzufügen als Bottom-Sheet (alle Übungen + eigene anlegen) */}
      {addPickerOpen && (
        <ExercisePicker
          title="Übung zu diesem Training hinzufügen"
          items={allExercises}
          loading={addLoading}
          onSelect={(a) => void doAdd(a.id)}
          onClose={() => setAddPickerOpen(false)}
          allowCreate
          onCreated={(ex) => void doAdd(ex.id)}
        />
      )}

      {/* Pausen-Timer — startet automatisch nach jedem abgehakten Satz */}
      {rest > 0 && (
        <div className="fixed inset-x-3 bottom-32 z-10 flex items-center justify-between gap-3 rounded-box border border-primary/60 bg-base-100 px-4 py-3 shadow-card">
          <span className="font-mono text-sm">
            Pause {restLabel}
            {restWhy && <span className="ml-2 font-sans text-xs text-base-content/50">{restWhy}</span>}
          </span>
          <Btn variant="primary" size="sm" onClick={() => setRest(0)}>
            Überspringen
          </Btn>
        </div>
      )}
    </div>
  );
}
