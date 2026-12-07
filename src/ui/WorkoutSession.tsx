import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type DropRow, type ExerciseRow, type SwapRow, type WorkoutEntry, type WorkoutLogRow } from '../api';
import { CFG } from '../../shared/config';
import { adjustWorkout, parseRepsRange, progressionStepKg, recommendNextSet } from '../../shared/algorithm.js';
import {
  IconBodyweight,
  IconCable,
  IconCheck,
  IconChevronDown,
  IconClock,
  IconDumbbell,
  IconGear,
  IconInfo,
  IconMachine,
  IconMinus,
  IconPause,
  IconPlay,
  IconPlus,
  IconSwap,
  IconUndo,
  IconWeight,
  IconX,
  type IconProps,
} from './icons';
import { ExerciseDetailsPanel } from './ExerciseDetails';

/**
 * WorkoutSession — eigene Seite für ein konkretes Training (Datum als Prop).
 *
 * UI nach MCI-Vorbild: kompakte Übungskarten (Geräte-Kachel, Muskelgruppe in Koralle,
 * Name, „N Sätze“- + kg-Badges, Status rechts — grüner Haken bei abgeschlossen, Gear bei
 * der aktiven Übung). Die aktive Karte klappt auf: Satz-Tabelle (Satz/Wdh/Kg/RIR) mit
 * abgehakten Sätzen, Stepper (− Wert +) für den gewählten Satz, Pausen-/Session-Timer
 * und „Ausführung“ (klappt die Übungs-Anleitung auf).
 *
 * Funktion bleibt geführt: pro Satz kg/Wdh (bzw. Sek bei Zeit-Übungen)/RIRdial RIR wird
 * über die Stepper eingestellt und per Satz-Haken geloggt → workout_logs → lernender
 * Algorithmus (nächster Satz wird sofort vorgeschlagen). Tausch (⇄) / Entfernen (✕)
 * sitzen im Gear-Panel der jeweiligen Karte und wirken auf dieses Datum.
 */

// Eingaben als Strings — erst beim Loggen geparst. Sonst wird ein geleertes Feld
// sofort wieder zu "0" (Number('') === 0) und man kann die 0 nicht weglöschen.
interface SetInput {
  weight: string;
  reps: string;
  rir: string;
}

const EQUIPMENT_LABELS: Record<string, string> = {
  barbell: 'Langhantel',
  dumbbell: 'Kurzhanteln',
  machine: 'Maschine',
  cable: 'Kabelzug',
  bodyweight: 'Körpergewicht',
};

const MUSCLE_LABELS: Record<string, string> = {
  chest: 'Brust',
  back: 'Rücken',
  legs: 'Beine',
  shoulders: 'Schultern',
  arms: 'Arme',
  core: 'Core',
};

const EQUIPMENT_ICONS: Record<string, (p: IconProps) => JSX.Element> = {
  barbell: IconDumbbell,
  dumbbell: IconDumbbell,
  machine: IconMachine,
  cable: IconCable,
  bodyweight: IconBodyweight,
};

/** Zeit-Übung? target_reps endet auf 's' (z. B. '30-60s') → Sekunden statt Wdh, RIR = null. */
export const isTimedExercise = (ex: { target_reps: string }) => /s\s*$/.test(String(ex.target_reps ?? ''));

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

/** Stepper im MCI-Stil: Label oben, − [Wert] + in einer Pill — Wert direkt editierbar. */
function Stepper({
  label,
  value,
  step,
  min = 0,
  max,
  disabled,
  onValueChange,
}: {
  label: string;
  value: string;
  step: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  onValueChange: (v: string) => void;
}) {
  const num = Number(value) || 0;
  const clamp = (v: number) => {
    let n = Math.round(v * 100) / 100;
    if (n < min) n = min;
    if (max !== undefined && n > max) n = max;
    return String(n);
  };
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-base-content/50">{label}</span>
      <div className="flex items-center gap-0.5 rounded-full border border-base-300 bg-base-200 py-1 pl-1 pr-1">
        <button
          type="button"
          className="btn btn-circle btn-ghost btn-xs"
          aria-label={`${label} verringern`}
          disabled={disabled || num <= min}
          onClick={() => onValueChange(clamp(num - step))}
        >
          <IconMinus size={14} />
        </button>
        <input
          type="number"
          inputMode="decimal"
          className="no-spinner w-12 border-0 bg-transparent text-center font-mono text-sm tabular-nums focus:outline-none"
          value={value}
          disabled={disabled}
          aria-label={label}
          onChange={(e) => onValueChange(e.target.value)}
        />
        <button
          type="button"
          className="btn btn-circle btn-ghost btn-xs"
          aria-label={`${label} erhöhen`}
          disabled={disabled || (max !== undefined && num >= max)}
          onClick={() => onValueChange(clamp(num + step))}
        >
          <IconPlus size={14} />
        </button>
      </div>
    </div>
  );
}

const fmtClock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function WorkoutSession({ date, onExit }: { date: string; onExit: () => void }) {
  const [exercises, setExercises] = useState<WorkoutEntry[]>([]);
  const [swaps, setSwaps] = useState<SwapRow[]>([]);
  const [drops, setDrops] = useState<DropRow[]>([]);
  const [label, setLabel] = useState('');
  const [isTrainingDay, setIsTrainingDay] = useState(true);
  const [logs, setLogs] = useState<WorkoutLogRow[]>([]);
  // Options-Panel (Tausch/Entfernen) pro Karte
  const [swapFor, setSwapFor] = useState<string | null>(null);
  const [alts, setAlts] = useState<ExerciseRow[]>([]);
  const [altsLoading, setAltsLoading] = useState(false);
  // T3–T5: Live-Vorschlag für den nächsten Satz nach jedem geloggten Satz (pro Übung)
  const [nextHint, setNextHint] = useState<Record<string, { weight: number; reps: number; note: string }>>({});
  // Geführter Modus: aktive Karte ist aufgeklappt, Fortschritt oben (Standard an)
  const [guided, setGuided] = useState(true);
  const [guidedSkip, setGuidedSkip] = useState<Set<string>>(new Set());
  // Auf-/ zugeklappte Karten + gewählter Satz je Übung (für die Stepper)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<Record<string, number>>({});
  // Check-in (ⓘ im Header) — jede Änderung triggert sofort die Neuberechnung (Live-Reaktivität)
  const [showCheckin, setShowCheckin] = useState(false);
  const [minutes, setMinutes] = useState(60);
  const [energy, setEnergy] = useState(4);
  const [soreness, setSoreness] = useState(1);
  // Satz-Eingaben + abgehakte Sätze
  const [inputs, setInputs] = useState<Record<string, SetInput>>({});
  const [done, setDone] = useState<Record<string, boolean>>({});
  // Pausen-Timer + Session-Dauer (mm:ss seit Öffnen der Seite)
  const [rest, setRest] = useState(0);
  const startRef = useRef(Date.now());
  const [elapsed, setElapsed] = useState(0);
  // „Ausführung“-Panel (Anleitung) pro Übung
  const [howto, setHowto] = useState<Record<string, boolean>>({});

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

  // 1-s-Tick: Pausen-Timer herunterzählen + Session-Dauer aktualisieren
  useEffect(() => {
    const t = setInterval(() => {
      setRest((r) => (r > 0 ? r - 1 : 0));
      setElapsed(Math.floor((Date.now() - startRef.current) / 1000));
    }, 1000);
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

  const allSetsDone = (ex: WorkoutEntry & { sets: number }): boolean => firstUndoneSet(ex) === null;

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

  // T2: Satz abhaken → in workout_logs speichern, Zeile wird grün, Pausen-Timer startet
  const toggleSet = async (ex: WorkoutEntry, setIndex: number, checked: boolean) => {
    const key = `${ex.id}#${setIndex}`;
    setDone((prev) => ({ ...prev, [key]: checked }));
    if (!checked) return;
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
      setRest(CFG.DAY_FORM.defaultRestS); // Pausen-Timer automatisch starten
      // Nächsten offenen Satz vorwählen (Stepper springen direkt weiter)
      const ex2 = findEx(ex.id) as (WorkoutEntry & { sets: number }) | undefined;
      const sets = ex2?.sets ?? ex.default_sets;
      const next = Array.from({ length: sets }, (_, i) => i + 1).find((i) => i !== setIndex && !done[`${ex.id}#${i}`]);
      if (next) setSelected((prev) => ({ ...prev, [ex.id]: next }));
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

  const restLabel = fmtClock(rest);

  // Geführter Modus: aktive (nicht gestrichene) Übungen, davon die erste offene
  const activeExercises = adjusted.exercises.filter((e) => !e.dropped);
  const guidedCandidates = activeExercises.filter((e) => !allSetsDone(e) && !guidedSkip.has(e.id));
  const currentGuided = guidedCandidates[0];
  const guidedDoneCount = activeExercises.filter((e) => allSetsDone(e)).length;
  const listToRender = adjusted.exercises;
  // Im geführten Modus ist die aktuelle Übung vorausgeklappt, im Listenmodus alle
  const isOpen = (ex: WorkoutEntry & { sets: number }) => expanded[ex.id] ?? (guided ? ex.id === currentGuided?.id : true);
  const anyOpen = listToRender.some((ex) => isOpen(ex as WorkoutEntry & { sets: number }));
  const activeId = currentGuided?.id ?? activeExercises.find((e) => !allSetsDone(e))?.id;
  const selSet = (ex: WorkoutEntry & { sets: number }) => selected[ex.id] ?? firstUndoneSet(ex) ?? 1;

  return (
    <div className="space-y-3">
      <header>
        <button className="btn btn-ghost btn-sm -ml-2" onClick={onExit}>
          ← Zur Übersicht
        </button>
        <p className="eyebrow mt-1">{date}</p>
        <div className="flex items-center gap-2">
          <h1 className="text-3xl font-extrabold italic text-primary">{label || 'Training'}</h1>
          <button
            className={`btn btn-circle btn-ghost btn-sm ${showCheckin ? 'text-primary' : ''}`}
            aria-pressed={showCheckin}
            aria-label="Check-in ein-/ausblenden (Training an Zeit, Energie und Muskelkater anpassen)"
            title="Check-in"
            onClick={() => setShowCheckin((v) => !v)}
          >
            <IconInfo size={18} />
          </button>
        </div>
        {!showCheckin && adjusted.droppedIds.length > 0 && (
          <p className="mt-1 text-xs text-warning">Check-in aktiv: {adjusted.droppedIds.length} Übung(en) gestrichen</p>
        )}
      </header>

      {!isTrainingDay && (
        <section className="card border border-base-300 bg-base-100 p-4 shadow-card">
          <p className="text-sm text-base-content/60">An diesem Tag ist kein Training geplant.</p>
        </section>
      )}

      {/* Check-in — ⓘ im Header klappt ihn auf; Slider wirken sofort live auf die Liste */}
      {isTrainingDay && showCheckin && activeExercises.length > 0 && (
        <section className="card border border-base-300 bg-base-100 p-4 shadow-card space-y-3">
          <h2 className="font-semibold">Check-in</h2>
          <Slider label="Verfügbare Zeit" value={minutes} min={15} max={90} onChange={setMinutes} format={(v) => `${v} min`} />
          <Slider label="Energie" value={energy} min={1} max={5} onChange={setEnergy} format={(v) => `${v} / 5`} />
          <Slider label="Muskelkater" value={soreness} min={1} max={5} onChange={setSoreness} format={(v) => `${v} / 5`} />
          <p className="text-xs text-base-content/60">
            {activeExercises.length} aktiv · geschätzt {Math.round(adjusted.totalMinutes)} min · {adjusted.droppedIds.length} gestrichen
          </p>
        </section>
      )}

      {isTrainingDay && activeExercises.length > 0 && (
        <>
          {/* Fortschritt + geführter Modus */}
          <section className="card border border-primary/40 bg-base-100 p-3 shadow-card">
            {!guided ? (
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm">
                  Fortschritt: <strong>{guidedDoneCount}</strong> von {activeExercises.length} Übungen abgeschlossen
                </p>
                <button className="btn btn-outline btn-sm" onClick={() => setGuided(true)}>
                  Geführt ▶
                </button>
              </div>
            ) : currentGuided ? (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm">
                    Übung <strong>{guidedDoneCount + 1}</strong> von {activeExercises.length} — <strong>{currentGuided.name}</strong>
                  </p>
                  <div className="flex gap-1">
                    <button
                      className="btn btn-outline btn-xs"
                      onClick={() => setGuidedSkip((prev) => new Set(prev).add(currentGuided.id))}
                    >
                      Überspringen →
                    </button>
                    <button className="btn btn-ghost btn-xs" onClick={() => setGuided(false)}>
                      Alle
                    </button>
                  </div>
                </div>
                <progress className="progress progress-primary mt-2 w-full" value={guidedDoneCount} max={activeExercises.length} aria-label="Fortschritt" />
              </div>
            ) : (
              <div>
                <p className="font-semibold">Training abgeschlossen — alle Sätze geloggt.</p>
                <button className="btn btn-outline btn-sm mt-2" onClick={onExit}>
                  Zurück zur Übersicht
                </button>
              </div>
            )}
          </section>

          {/* Übungskarten — kompakt wie im MCI-Vorbild, aktive klappt auf */}
          {listToRender.map((ex) => {
            const timed = isTimedExercise(ex);
            const open = isOpen(ex);
            const doneAll = allSetsDone(ex);
            const isActive = ex.id === activeId && !doneAll;
            const sel = selSet(ex);
            const selKey = `${ex.id}#${sel}`;
            const selDone = done[selKey] === true;
            const selInput = inputFor(ex, sel);
            const kgStep = progressionStepKg(ex.equipment, ex.muscle_group);
            const weightBadge = ex.rec?.weightKg ?? ex.last?.weight_kg ?? 0;
            const EquipIcon = EQUIPMENT_ICONS[ex.equipment] ?? IconDumbbell;
            return (
              <section
                key={ex.id}
                className={`card overflow-hidden border p-0 ${
                  ex.dropped ? 'border-base-300 bg-base-100 opacity-50' : open ? 'border-primary/50 bg-base-100 shadow-card' : 'border-base-300 bg-base-100 shadow-card'
                }`}
              >
                {/* Karten-Kopf: Kachel + Muskelgruppe + Name + Badges + Status */}
                <div className="flex items-center gap-3 p-3">
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    aria-expanded={open}
                    aria-label={`${ex.name} ${open ? 'zuklappen' : 'aufklappen'}`}
                    onClick={() => setExpanded((prev) => ({ ...prev, [ex.id]: !open }))}
                  >
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${isActive ? 'bg-primary/15 text-primary' : 'bg-base-200 text-primary'}`}>
                      <EquipIcon size={22} />
                    </span>
                    <span className={`min-w-0 flex-1 ${ex.dropped ? 'line-through' : ''}`}>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-primary">
                        {MUSCLE_LABELS[ex.muscle_group] ?? ex.muscle_group}
                      </span>
                      <span className="block truncate font-semibold leading-tight">{ex.name}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        <span className="badge badge-soft badge-xs font-mono">{ex.sets} Sätze</span>
                        {weightBadge > 0 && (
                          <span className="badge badge-soft badge-xs gap-1 font-mono">
                            <IconWeight size={11} /> {weightBadge} kg
                          </span>
                        )}
                        {ex.swappedFrom && (
                          <span
                            className="badge badge-soft badge-primary badge-xs max-w-[120px] truncate"
                            title={`Statt ${swaps.find((s2) => s2.to_exercise === ex.id)?.from_name ?? ex.swappedFrom}`}
                          >
                            statt {swaps.find((s2) => s2.to_exercise === ex.id)?.from_name ?? '…'}
                          </span>
                        )}
                      </span>
                    </span>
                    <IconChevronDown size={16} className={`shrink-0 text-base-content/50 transition-transform ${open ? 'rotate-180' : ''}`} />
                  </button>
                  {doneAll ? (
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-success text-success-content"
                      role="img"
                      aria-label={`${ex.name} abgeschlossen`}
                    >
                      <IconCheck size={15} />
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={`btn btn-circle btn-ghost btn-sm shrink-0 ${swapFor === ex.id || isActive ? 'text-primary' : ''}`}
                      aria-label={`${ex.name} anpassen (tauschen oder entfernen)`}
                      aria-expanded={swapFor === ex.id}
                      title="Tauschen / entfernen"
                      onClick={() => void openSwap(ex.id)}
                    >
                      <IconGear size={18} />
                    </button>
                  )}
                </div>

                {/* Gear-Panel: Tausch-Alternativen + Entfernen */}
                {swapFor === ex.id && (
                  <div className="border-t border-base-300 bg-base-200/60 px-3 py-3">
                    <div className="mb-2 flex flex-wrap gap-2">
                      {ex.swappedFrom ? (
                        <button className="btn btn-outline btn-xs gap-1" onClick={() => void doUnswap(ex.swappedFrom as string)}>
                          <IconUndo size={13} /> Tausch aufheben
                        </button>
                      ) : (
                        <span className="badge badge-soft badge-primary badge-sm gap-1">
                          <IconSwap size={12} /> Alternativen unten wählen
                        </span>
                      )}
                      <button className="btn btn-outline btn-xs gap-1 text-error" onClick={() => void doDrop(ex.id)}>
                        <IconX size={13} /> Entfernen
                      </button>
                    </div>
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

                {/* Karten-Körper: Satz-Tabelle + Stepper + Timer/Ausführung */}
                {open && !ex.dropped && (
                  <div className="border-t border-base-300 px-3 pb-3 pt-3">
                    {ex.note && <p className="mb-2 text-xs text-warning">{ex.note}</p>}
                    {ex.cue && <p className="mb-2 text-xs text-base-content/50">{ex.cue}</p>}

                    {/* Satz-Tabelle: Satz | Wdh | Kg | RIR — Zeile tippen = wählen, Haken = loggen */}
                    <div className="overflow-hidden rounded-xl border border-base-300">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-base-200 text-[10px] font-semibold uppercase tracking-wider text-base-content/50">
                            <th className="px-3 py-2 text-left">Satz</th>
                            <th className="px-2 py-2 text-center">{timed ? 'Sek' : 'Wdh'}</th>
                            <th className="px-2 py-2 text-center">Kg</th>
                            <th className="px-3 py-2 text-right">{timed ? '' : 'RIR'}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Array.from({ length: ex.sets }, (_, i) => i + 1).map((setIndex) => {
                            const key = `${ex.id}#${setIndex}`;
                            const isDone = done[key] === true;
                            const isSel = setIndex === sel;
                            const input = inputFor(ex, setIndex);
                            const logged = logs.find((l) => l.exercise_id === ex.id && l.set_index === setIndex);
                            const w = logged ? String(logged.weight_kg) : input.weight;
                            const r = logged ? String(logged.reps) : input.reps;
                            const rir = logged ? (logged.rir != null ? String(logged.rir) : '—') : timed ? '—' : input.rir;
                            return (
                              <tr
                                key={key}
                                onClick={() => setSelected((prev) => ({ ...prev, [ex.id]: setIndex }))}
                                className={`cursor-pointer border-t border-base-300 transition-colors ${
                                  isDone ? 'bg-success/10 text-base-content/70' : isSel ? 'bg-primary/10' : 'bg-base-100 hover:bg-base-200'
                                }`}
                              >
                                <td className="px-3 py-1.5">
                                  <button
                                    type="button"
                                    className={`btn btn-circle btn-xs ${isDone ? 'btn-success' : isSel ? 'btn-primary' : 'btn-outline'}`}
                                    aria-pressed={isDone}
                                    aria-label={`Satz ${setIndex} ${isDone ? 'abhaken aufheben' : 'abhaken'}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void toggleSet(ex, setIndex, !isDone);
                                    }}
                                  >
                                    {isDone ? <IconCheck size={13} /> : <span className="text-[11px] font-semibold">{setIndex}</span>}
                                  </button>
                                </td>
                                <td className="px-2 py-1.5 text-center font-mono tabular-nums">{r || '—'}</td>
                                <td className="px-2 py-1.5 text-center font-mono tabular-nums">{w || '—'}</td>
                                <td className="px-3 py-1.5 text-right font-mono tabular-nums">{timed ? '' : rir || '—'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Stepper für den gewählten Satz */}
                    <div className="mt-3 flex items-start justify-center gap-3">
                      <Stepper
                        label={timed ? 'Sek' : 'Wdh'}
                        value={selInput.reps}
                        step={timed ? 5 : 1}
                        min={0}
                        disabled={selDone}
                        onValueChange={(v) => setInput(ex.id, sel, { reps: v })}
                      />
                      {kgStep > 0 && (
                        <Stepper
                          label="Kg"
                          value={selInput.weight}
                          step={kgStep}
                          min={0}
                          disabled={selDone}
                          onValueChange={(v) => setInput(ex.id, sel, { weight: v })}
                        />
                      )}
                      {!timed && (
                        <Stepper
                          label="RIR"
                          value={selInput.rir}
                          step={1}
                          min={0}
                          max={5}
                          disabled={selDone}
                          onValueChange={(v) => setInput(ex.id, sel, { rir: v })}
                        />
                      )}
                    </div>

                    {nextHint[ex.id] && !doneAll && (
                      <p className="mt-2 text-xs font-medium text-primary">{nextHint[ex.id]?.note}</p>
                    )}

                    {/* Footer: Timer + Ausführung */}
                    <div className="mt-3 flex items-center gap-2">
                      {rest > 0 ? (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm gap-1.5 font-mono tabular-nums"
                          onClick={() => setRest(0)}
                          title="Pause überspringen"
                          aria-label={`Pause ${restLabel}, überspringen`}
                        >
                          <IconPause size={13} /> {restLabel}
                        </button>
                      ) : (
                        <span className="badge badge-soft badge-lg gap-1.5 font-mono tabular-nums" title="Session-Dauer">
                          <IconClock size={13} /> {fmtClock(elapsed)}
                        </span>
                      )}
                      <span className="flex-1" />
                      <button
                        type="button"
                        className={`btn btn-sm gap-1.5 ${howto[ex.id] ? 'btn-primary' : 'btn-outline'}`}
                        aria-expanded={howto[ex.id] === true}
                        onClick={() => setHowto((prev) => ({ ...prev, [ex.id]: !prev[ex.id] }))}
                      >
                        <IconPlay size={13} /> Ausführung
                      </button>
                    </div>
                    <ExerciseDetailsPanel
                      exerciseId={ex.id}
                      open={howto[ex.id] === true}
                      onToggle={(n) => setHowto((prev) => ({ ...prev, [ex.id]: n }))}
                    />
                  </div>
                )}
              </section>
            );
          })}
        </>
      )}

      {/* Aus dem Training entfernte Übungen — ↺ holt sie zurück */}
      {isTrainingDay && drops.length > 0 && (
        <section className="card border border-dashed border-base-300 bg-base-100 p-3">
          <p className="text-xs text-base-content/50">Entfernt ({drops.length}):</p>
          <ul className="mt-1 space-y-1">
            {drops.map((d) => (
              <li key={d.exercise_id} className="flex items-center justify-between text-sm opacity-70">
                <span className="line-through">{d.name}</span>
                <button className="btn btn-ghost btn-xs" aria-label={`${d.name} wieder reinnehmen`} onClick={() => void doUndrop(d.exercise_id)}>
                  <IconUndo size={14} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Pausen-Timer als schwebende Pill — nur wenn keine Karte aufgeklappt ist */}
      {rest > 0 && !anyOpen && (
        <div className="fixed bottom-20 left-1/2 z-10 flex -translate-x-1/2 items-center gap-3 rounded-full border border-primary bg-base-100 px-4 py-2 shadow-card">
          <span className="flex items-center gap-1.5 font-mono text-sm tabular-nums">
            <IconPause size={13} /> {restLabel}
          </span>
          <button className="btn btn-primary btn-sm" onClick={() => setRest(0)}>
            Überspringen
          </button>
        </div>
      )}
    </div>
  );
}
