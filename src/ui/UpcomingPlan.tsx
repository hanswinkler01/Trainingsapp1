import { useEffect, useState } from 'react';
import { api, type ExerciseRow, type SwapRow, type WorkoutEntry } from '../api';

/**
 * UpcomingPlan — Vorschau der bevorstehenden Trainingstage im Workout-Bereich.
 *
 * Pro Tag aufklappbar: zeigt die geplanten Übungen (Equipment-gefiltert, inkl.
 * gespeicherter Tauschs). Übungen können schon im Voraus getauscht werden
 * (⇄ → Alternativen, serverseitig pro Datum gespeichert) oder ein Tausch
 * aufgehoben werden (✕). Am Trainingstag selbst greifen dann nur noch die
 * Check-in-Slider (Zeit/Energie/Muskelkater).
 */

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
  core: 'Rumpf',
};

interface DayPlanData {
  date: string;
  exercises: WorkoutEntry[];
  swaps: SwapRow[];
}

function DayPlan({ date }: { date: string }) {
  const [plan, setPlan] = useState<DayPlanData | null>(null);
  const [swapFor, setSwapFor] = useState<string | null>(null);
  const [alts, setAlts] = useState<ExerciseRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const load = () => api.getDayPlan(date).then(setPlan).catch(console.error);
  useEffect(() => {
    load();
  }, [date]);

  const openSwap = async (exId: string) => {
    if (swapFor === exId) {
      setSwapFor(null);
      return;
    }
    setSwapFor(exId);
    setAlts([]);
    setLoading(true);
    try {
      const r = await api.getAlternatives(exId);
      setAlts(r.alternatives);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const doSwap = async (from: string, to: string) => {
    try {
      await api.swapExercise(from, to, date);
      await load();
      setSwapFor(null);
    } catch (err) {
      console.error(err);
    }
  };

  const doUnswap = async (from: string) => {
    try {
      await api.unswap(from, date);
      await load();
    } catch (err) {
      console.error(err);
    }
  };

  if (!plan) return <p className="px-3 py-2 text-xs text-base-content/50">lade…</p>;

  const shown = showAll ? plan.exercises : plan.exercises.slice(0, 10);

  return (
    <div className="space-y-1 px-3 pb-3">
      {plan.swaps.length > 0 && (
        <p className="text-xs text-primary">
          {plan.swaps.length} Tausch gespeichert: {plan.swaps.map((s) => `${s.from_name} → ${s.to_name}`).join(', ')}
        </p>
      )}
      <ul className="space-y-1">
        {shown.map((ex) => {
          const swapToMe = plan.swaps.find((s) => s.to_exercise === ex.id);
          return (
            <li key={ex.id}>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-base-200 px-2.5 py-1.5 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {ex.name}
                    {swapToMe && <span className="ml-1 badge badge-soft badge-primary badge-xs">⇄ statt {swapToMe.from_name}</span>}
                  </span>
                  <span className="text-[11px] text-base-content/50">
                    {MUSCLE_LABELS[ex.muscle_group] ?? ex.muscle_group} · {EQUIPMENT_LABELS[ex.equipment] ?? ex.equipment} · {ex.default_sets}×
                    {ex.target_reps}
                  </span>
                </span>
                {swapToMe ? (
                  <button className="btn btn-ghost btn-xs text-error" aria-label="Tausch aufheben" onClick={() => void doUnswap(swapToMe.from_exercise)}>
                    ✕
                  </button>
                ) : (
                  <button className="btn btn-ghost btn-xs" aria-label={`${ex.name} tauschen`} onClick={() => void openSwap(ex.id)}>
                    ⇄
                  </button>
                )}
              </div>
              {swapFor === ex.id && (
                <div className="mt-1 rounded-lg border border-base-300 bg-base-100 p-2">
                  {loading && <p className="text-xs text-base-content/50">lade Alternativen…</p>}
                  {!loading && alts.length === 0 && <p className="text-xs text-base-content/50">Keine Alternativen verfügbar.</p>}
                  <ul className="space-y-1">
                    {alts.map((a) => (
                      <li key={a.id}>
                        <button className="btn btn-outline btn-xs w-full justify-start gap-2 font-normal" onClick={() => void doSwap(ex.id, a.id)}>
                          <span>{a.name}</span>
                          <span className="badge badge-soft badge-xs font-mono">{EQUIPMENT_LABELS[a.equipment] ?? a.equipment}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {plan.exercises.length > 10 && (
        <button className="btn btn-ghost btn-xs px-0" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'weniger anzeigen' : `alle ${plan.exercises.length} Übungen anzeigen`}
        </button>
      )}
    </div>
  );
}

export function UpcomingPlan({ upcoming }: { upcoming: { date: string; label: string }[] }) {
  const [openDate, setOpenDate] = useState<string | null>(null);
  if (upcoming.length === 0) return null;

  return (
    <section className="card border border-base-300 bg-base-100 p-4 shadow-card">
      <h2 className="font-semibold">Bevorstehende Trainings</h2>
      <p className="mt-0.5 text-xs text-base-content/60">
        Übungen schon im Voraus zusammenstellen/tauschen — am Trainingstag selbst nur noch Zeit, Energie und Muskelkater
        einstellen.
      </p>
      <ul className="mt-2 divide-y divide-base-300 rounded-lg border border-base-300">
        {upcoming.map((u) => {
          const open = openDate === u.date;
          return (
            <li key={u.date}>
              <button
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-base-200"
                aria-expanded={open}
                onClick={() => setOpenDate(open ? null : u.date)}
              >
                <span>
                  <strong>{u.date}</strong> · {u.label}
                </span>
                <span className="text-xs text-base-content/50">{open ? '▲' : '▼'}</span>
              </button>
              {open && <DayPlan date={u.date} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
