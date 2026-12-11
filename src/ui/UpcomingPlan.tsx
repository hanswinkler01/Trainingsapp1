import { useEffect, useState } from 'react';
import { api, todayISO, type DropRow, type ExerciseRow, type SwapRow, type WorkoutEntry } from '../api';
import { ExerciseDetailsPanel } from './ExerciseDetails';
import { EQUIPMENT_LABELS, ExercisePicker, ExerciseTile, MUSCLE_LABELS } from './ExercisePicker';
import { SortableList } from './SortableList';

/**
 * UpcomingPlan — Vorschau der bevorstehenden Trainingstage im Workout-Bereich.
 *
 * Pro Tag aufklappbar: zeigt die geplanten Übungen (Equipment-gefiltert, inkl.
 * gespeicherter Tauschs/Entfernungen). Übungen können schon im Voraus getauscht
 * (⇄ → Alternativen), per Drag & Drop umsortiert (⠿ Griff, Maus + Touch —
 * wird pro Datum in workout_order gespeichert) oder ganz aus dem Tag entfernt
 * werden (✕, serverseitig pro Datum gespeichert, ↺ holt sie zurück). Außerdem
 * kann der Trainingstag direkt hier auf ein anderes Datum verschoben werden.
 * Am Trainingstag selbst greifen dann nur noch die Check-in-Slider.
 */

interface DayPlanData {
  date: string;
  exercises: WorkoutEntry[];
  swaps: SwapRow[];
  drops: DropRow[];
}

function DayPlan({ date }: { date: string }) {
  const [plan, setPlan] = useState<DayPlanData | null>(null);
  const [swapFor, setSwapFor] = useState<string | null>(null);
  const [alts, setAlts] = useState<ExerciseRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [showDrops, setShowDrops] = useState(false);
  // lokale Reihenfolge (Drag&Drop) — wird aus dem Server-Plan synchronisiert
  const [items, setItems] = useState<WorkoutEntry[] | null>(null);

  const load = () => api.getDayPlan(date).then(setPlan).catch(console.error);
  useEffect(() => {
    load();
  }, [date]);
  useEffect(() => {
    if (plan) setItems(plan.exercises);
  }, [plan]);

  // Drag&Drop: live umsortieren (sichtbare Liste + Rest bleibt hinten dran)
  const base = items ?? plan?.exercises ?? [];
  const handleReorder = (nextShown: WorkoutEntry[]) => {
    const rest = base.filter((e) => !nextShown.some((n) => n.id === e.id));
    setItems([...nextShown, ...rest]);
  };
  // Drag&Drop: beim Loslassen sessionübergreifend speichern (workout_order in der DB)
  const handleReorderEnd = async (nextShown: WorkoutEntry[]) => {
    const rest = base.filter((e) => !nextShown.some((n) => n.id === e.id));
    const order = [...nextShown, ...rest].map((e) => e.id);
    try {
      const r = await api.reorderDay(date, order);
      setPlan(r); // serverseitig neu sortierten Plan übernehmen
    } catch (err) {
      console.error(err);
      if (plan) setItems(plan.exercises); // Rollback auf Server-Stand
    }
  };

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

  const doDrop = async (exId: string) => {
    try {
      await api.addDrop(exId, date);
      await load();
      setSwapFor(null);
    } catch (err) {
      console.error(err);
    }
  };

  const doUndrop = async (exId: string) => {
    try {
      await api.removeDrop(exId, date);
      await load();
    } catch (err) {
      console.error(err);
    }
  };

  if (!plan) return <p className="px-3 py-2 text-xs text-base-content/50">lade…</p>;

  const shown = showAll ? base : base.slice(0, 10);

  return (
    <div className="space-y-1 px-3 pb-3">
      {plan.swaps.length > 0 && (
        <p className="text-xs text-primary">
          {plan.swaps.length} Tausch gespeichert: {plan.swaps.map((s) => `${s.from_name} → ${s.to_name}`).join(', ')}
        </p>
      )}
      {plan.drops.length > 0 && (
        <p className="text-xs text-base-content/50">
          <button className="link" onClick={() => setShowDrops((v) => !v)}>
            {plan.drops.length} entfernt{showDrops ? ' ▲' : ' ▼'}
          </button>
        </p>
      )}
      {showDrops && plan.drops.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-dashed border-base-300 p-2">
          {plan.drops.map((d) => (
            <li key={d.exercise_id} className="flex items-center justify-between gap-2 text-sm opacity-70">
              <span className="line-through">{d.name}</span>
              <button className="btn btn-ghost btn-xs" aria-label={`${d.name} wieder reinnehmen`} onClick={() => void doUndrop(d.exercise_id)}>
                ↺
              </button>
            </li>
          ))}
        </ul>
      )}
      <SortableList
        items={shown}
        getKey={(ex) => ex.id}
        onReorder={handleReorder}
        onReorderEnd={(next) => void handleReorderEnd(next)}
        className="space-y-1"
        renderItem={(ex, dragging) => {
          const swapToMe = plan.swaps.find((s) => s.to_exercise === ex.id);
          return (
            <div className={`flex items-center gap-2.5 rounded-lg bg-base-200 px-2.5 py-1.5 text-sm ${dragging ? 'ring-1 ring-primary' : ''}`}>
              <ExerciseTile muscleGroup={ex.muscle_group} />
              <span className="min-w-0 flex-1">
                <span className="block text-[10px] uppercase tracking-wider text-base-content/50">
                  {MUSCLE_LABELS[ex.muscle_group] ?? ex.muscle_group}
                </span>
                <span className="block truncate font-medium">{ex.name}</span>
                {swapToMe && (
                  <span className="badge badge-soft badge-primary badge-xs mt-0.5 max-w-full truncate" title={`Statt ${swapToMe.from_name}`}>
                    ⇄ statt {swapToMe.from_name}
                  </span>
                )}
                <span className="block text-[11px] text-base-content/50">
                  {ex.kategorie === 'cardio'
                    ? `Cardio · ${ex.dauer_min ?? '?'} min${ex.hf_ziel != null ? ` · HF ≤ ${ex.hf_ziel}` : ''}`
                    : ex.kategorie === 'mobility'
                      ? `Mobility · ${ex.target_reps}`
                      : `${EQUIPMENT_LABELS[ex.equipment] ?? ex.equipment} · ${ex.sets ?? ex.default_sets}×${ex.target_reps}`}
                </span>
                <ExerciseDetailsPanel exerciseId={ex.id} />
              </span>
              <span className="flex shrink-0 items-center gap-1">
                {swapToMe ? (
                  <button className="btn btn-ghost btn-xs text-primary" aria-label="Tausch aufheben" title="Tausch aufheben (Originalübung wiederherstellen)" onClick={() => void doUnswap(swapToMe.from_exercise)}>
                    ↺
                  </button>
                ) : (
                  <button
                    className="btn btn-ghost btn-xs"
                    aria-label={`${ex.name} tauschen`}
                    title="Alternativübung wählen"
                    onClick={() => void openSwap(ex.id)}
                  >
                    ⇄
                  </button>
                )}
                <button
                  className="btn btn-ghost btn-xs text-error"
                  aria-label={`${ex.name} aus dem Training entfernen`}
                  title="Aus diesem Trainingstag entfernen (bleibt in der Datenbank)"
                  onClick={() => void doDrop(ex.id)}
                >
                  ✕
                </button>
              </span>
            </div>
          );
        }}
      />
      {swapFor && (
        <ExercisePicker
          title="Alternativübung wählen"
          items={alts}
          loading={loading}
          onSelect={(a) => void doSwap(swapFor, a.id)}
          onClose={() => setSwapFor(null)}
        />
      )}
      {plan.exercises.length > 10 && (
        <button className="btn btn-ghost btn-xs px-0" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'weniger anzeigen' : `alle ${plan.exercises.length} Übungen anzeigen`}
        </button>
      )}
    </div>
  );
}

const WD_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

function dayTitle(date: string): string {
  const t = todayISO();
  const diffDays = Math.round((new Date(date).getTime() - new Date(t).getTime()) / 86_400_000);
  const wd = WD_SHORT[(new Date(date).getDay() + 6) % 7];
  if (diffDays === 0) return `Heute · ${wd}`;
  if (diffDays === 1) return `Morgen · ${wd}`;
  if (diffDays === 2) return `Übermorgen · ${wd}`;
  return `${wd} · ${date.slice(8)}.${date.slice(5, 7)}.`;
}

export function UpcomingPlan({
  upcoming,
  onMoved,
  openDate: openDateProp,
  onOpenDate,
  doneDates,
}: {
  upcoming: { date: string; label: string }[];
  onMoved: () => void;
  openDate?: string | null;
  onOpenDate?: (d: string | null) => void;
  doneDates?: ReadonlySet<string>;
}) {
  const [openDateState, setOpenDateState] = useState<string | null>(null);
  const openDate = openDateProp !== undefined ? openDateProp : openDateState;
  const setOpenDate = (d: string | null) => {
    setOpenDateState(d);
    onOpenDate?.(d);
  };
  const [moveFor, setMoveFor] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState('');
  const [moving, setMoving] = useState(false);
  if (upcoming.length === 0) return null;

  const doMove = async (from: string) => {
    if (!moveTo || moveTo === from) return;
    setMoving(true);
    try {
      await api.moveTraining(from, moveTo);
      setMoveFor(null);
      setMoveTo('');
      onMoved();
    } catch (err) {
      console.error(err);
    } finally {
      setMoving(false);
    }
  };

  return (
    <section className="card border border-base-300 bg-base-100 p-4 shadow-card">
      <h2 className="font-semibold">Bevorstehende Trainings</h2>
      <p className="mt-0.5 text-xs text-base-content/60">
        Woche vorplanen: Trainingstage verschieben, Übungen tauschen/entfernen oder per Drag &amp; Drop (⠿) umsortieren —
        am Trainingstag selbst nur noch Zeit, Energie und Muskelkater einstellen.
      </p>
      <ul className="mt-2 divide-y divide-base-300 rounded-lg border border-base-300">
        {upcoming.map((u) => {
          const open = openDate === u.date;
          const movingThis = moveFor === u.date;
          return (
            <li key={u.date}>
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <button
                  className="flex flex-1 items-center gap-2 text-left text-sm hover:bg-base-200"
                  aria-expanded={open}
                  onClick={() => setOpenDate(open ? null : u.date)}
                >
                  {doneDates?.has(u.date) ? (
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-success text-[10px] font-bold text-success-content" aria-label="Training abgeschlossen">
                      ✓
                    </span>
                  ) : (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-label="Trainingstag" />
                  )}
                  <span className="min-w-0">
                    <strong>{dayTitle(u.date)}</strong>
                    <span className="ml-1.5 text-xs text-base-content/60">{u.label}</span>
                    {doneDates?.has(u.date) && <span className="ml-1.5 badge badge-success badge-xs">erledigt</span>}
                  </span>
                  <span className="ml-auto text-xs text-base-content/50">{open ? '▲' : '▼'}</span>
                </button>
                <button
                  className="btn btn-ghost btn-xs"
                  aria-label={`Training am ${u.date} verschieben`}
                  title="Auf anderes Datum verschieben"
                  onClick={() => {
                    setMoveFor(movingThis ? null : u.date);
                    setMoveTo('');
                  }}
                >
                  ⇅
                </button>
              </div>
              {movingThis && (
                <div className="flex gap-2 px-3 pb-2">
                  <input
                    type="date"
                    className="input input-sm field-3d flex-1 text-xs"
                    value={moveTo}
                    min={todayISO()}
                    aria-label="Neues Datum"
                    onChange={(e) => setMoveTo(e.target.value)}
                  />
                  <button className="btn btn-primary btn-xs" disabled={!moveTo || moveTo === u.date || moving} onClick={() => void doMove(u.date)}>
                    {moving ? '…' : 'Verschieben'}
                  </button>
                </div>
              )}
              {open && <DayPlan date={u.date} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
