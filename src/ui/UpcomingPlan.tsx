import { useEffect, useState } from 'react';
import { api, todayISO, type DropRow, type ExerciseRow, type SwapRow, type WorkoutEntry } from '../api';
import { ExerciseDetailsPanel } from './ExerciseDetails';
import { EQUIPMENT_LABELS, ExercisePicker, ExerciseTile, MUSCLE_LABELS } from './ExercisePicker';
import { SortableList } from './SortableList';
import { Card, Btn, Input3d } from './components';

/**
 * UpcomingPlan — Vorschau der bevorstehenden Trainingstage im Workout-Bereich.
 *
 * Pro Tag aufklappbar: zeigt die geplanten Übungen (Equipment-gefiltert, inkl.
 * gespeicherter Tauschs/Entfernungen). Übungen können schon im Voraus getauscht
 * (⇄ → Alternativen), per Drag & Drop umsortiert (⠿ Griff, Maus + Touch —
 * wird pro Datum in workout_order gespeichert) oder ganz aus dem Tag entfernt
 * werden (✕, serverseitig pro Datum gespeichert, ↺ holt sie zurück), ad-hoc ergänzt
 * (＋ → workout_adds, auch eigene Übungen anlegen) — und der Trainingstag kann direkt
 * hier auf ein anderes Datum verschoben werden.
 * Am Trainingstag selbst greifen dann nur noch die Check-in-Slider.
 */

interface DayPlanData {
  date: string;
  exercises: WorkoutEntry[];
  swaps: SwapRow[];
  drops: DropRow[];
  /** V2a: ad-hoc hinzugefügte Übungen des Tages */
  adds?: DropRow[];
}

function DayPlan({ date }: { date: string }) {
  const [plan, setPlan] = useState<DayPlanData | null>(null);
  const [swapFor, setSwapFor] = useState<string | null>(null);
  const [alts, setAlts] = useState<ExerciseRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [showDrops, setShowDrops] = useState(false);
  // V2a: Ad-hoc-Übung zum Tag hinzufügen (Picker über alle Übungen + eigene anlegen)
  const [addOpen, setAddOpen] = useState(false);
  const [allEx, setAllEx] = useState<ExerciseRow[]>([]);
  const [addLoading, setAddLoading] = useState(false);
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

  // V2a: beliebige Übung ad hoc zu diesem Tag hinzufügen (workout_adds)
  const openAdd = async () => {
    setAddOpen(true);
    setAddLoading(true);
    try {
      const r = await api.getExercises();
      setAllEx(r.exercises);
    } catch (err) {
      console.error(err);
    } finally {
      setAddLoading(false);
    }
  };

  const doAdd = async (exId: string) => {
    try {
      await api.addWorkoutAdd(exId, date);
      setAddOpen(false);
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
        <ul className="space-y-1 rounded-btn border border-dashed border-base-300 p-2">
          {plan.drops.map((d) => (
            <li key={d.exercise_id} className="flex items-center justify-between gap-2 text-sm opacity-70">
              <span className="min-w-0 flex-1 hyphens-auto break-words line-through">{d.name}</span>
              <Btn variant="ghost" size="xs" className="shrink-0" aria-label={`${d.name} wieder reinnehmen`} onClick={() => void doUndrop(d.exercise_id)}>
                ↺
              </Btn>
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
            <div className={`flex items-start gap-2 rounded-btn bg-base-200 px-2 py-2 text-sm ${dragging ? 'ring-1 ring-primary' : ''}`}>
              <ExerciseTile muscleGroup={ex.muscle_group} />
              <span className="min-w-0 flex-1">
                <span className="block text-xs uppercase tracking-[0.14em] text-base-content/50">
                  {MUSCLE_LABELS[ex.muscle_group] ?? ex.muscle_group}
                </span>
                <span className="block hyphens-auto break-words font-medium leading-snug">{ex.name}</span>
                {(swapToMe || (ex as unknown as { added_at?: string }).added_at) && (
                  <span className="mt-1 flex flex-wrap items-center gap-1">
                    {swapToMe && (
                      <span
                        className="max-w-full hyphens-auto break-words rounded-full bg-primary/15 px-2 py-0.5 text-left text-xs font-semibold text-primary"
                        title={`Statt ${swapToMe.from_name}`}
                      >
                        ⇄ statt {swapToMe.from_name}
                      </span>
                    )}
                    {(ex as unknown as { added_at?: string }).added_at && <span className="badge badge-soft badge-secondary badge-xs">+ hinzugefügt</span>}
                  </span>
                )}
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-base-content/50">
                  {ex.kategorie === 'cardio' ? (
                    <>
                      <span>Cardio</span>
                      <span className="badge badge-soft font-mono">{ex.dauer_min ?? '?'} min{ex.hf_ziel != null ? ` · HF ≤ ${ex.hf_ziel}` : ''}</span>
                    </>
                  ) : ex.kategorie === 'mobility' ? (
                    <>
                      <span>Mobility</span>
                      <span className="badge badge-soft font-mono">{ex.dauer_min != null ? `${ex.dauer_min} min` : ex.target_reps}</span>
                    </>
                  ) : (
                    <>
                      <span>{EQUIPMENT_LABELS[ex.equipment] ?? ex.equipment}</span>
                      <span className="badge badge-soft font-mono">{ex.sets ?? ex.default_sets}×{ex.target_reps}</span>
                    </>
                  )}
                </span>
                <ExerciseDetailsPanel exerciseId={ex.id} />
              </span>
              {/* ⇄/↺ über ✕ gestapelt — spart Breite für den Übungsnamen */}
              <span className="flex shrink-0 flex-col items-center gap-1">
                {swapToMe ? (
                  <Btn variant="ghost" size="xs" className="text-primary" aria-label="Tausch aufheben" title="Tausch aufheben (Originalübung wiederherstellen)" onClick={() => void doUnswap(swapToMe.from_exercise)}>
                    ↺
                  </Btn>
                ) : (
                  <Btn
                    variant="ghost"
                    size="xs"
                    aria-label={`${ex.name} tauschen`}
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
          allowCreate
          onCreated={(ex) => void doSwap(swapFor, ex.id)}
        />
      )}
      {/* V2a: beliebige Übung ad hoc zu diesem Tag hinzufügen (auch im Voraus planbar) */}
      <Btn variant="outline" size="xs" className="mt-1 w-full" onClick={() => void openAdd()}>
        ＋ Übung zu diesem Tag hinzufügen…
      </Btn>
      {addOpen && (
        <ExercisePicker
          title="Übung zu diesem Tag hinzufügen"
          items={allEx}
          loading={addLoading}
          onSelect={(a) => void doAdd(a.id)}
          onClose={() => setAddOpen(false)}
          allowCreate
          onCreated={(ex) => void doAdd(ex.id)}
        />
      )}
      {plan.exercises.length > 10 && (
        <Btn variant="ghost" size="xs" className="px-0" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'weniger anzeigen' : `alle ${plan.exercises.length} Übungen anzeigen`}
        </Btn>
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
    <Card compact>
      <h2 className="font-semibold">Bevorstehende Trainings</h2>
      <p className="mt-0.5 text-xs text-base-content/60">
        Woche vorplanen: Trainingstage verschieben, Übungen tauschen/entfernen/hinzufügen (＋) oder per Drag &amp; Drop (⠿)
        umsortieren — am Trainingstag selbst nur noch Zeit, Energie und Muskelkater einstellen.
      </p>
      <ul className="mt-2 divide-y divide-base-300 rounded-btn border border-base-300">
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
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-success text-xs font-bold text-success-content" aria-label="Training abgeschlossen">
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
                <Btn
                  variant="ghost"
                  size="xs"
                  aria-label={`Training am ${u.date} verschieben`}
                  title="Auf anderes Datum verschieben"
                  onClick={() => {
                    setMoveFor(movingThis ? null : u.date);
                    setMoveTo('');
                  }}
                >
                  ⇅
                </Btn>
              </div>
              {movingThis && (
                <div className="flex gap-2 px-3 pb-2">
                  <Input3d
                    type="date"
                    className="input-sm flex-1 text-xs"
                    value={moveTo}
                    min={todayISO()}
                    aria-label="Neues Datum"
                    onChange={(e) => setMoveTo(e.target.value)}
                  />
                  <Btn variant="primary" size="sm" disabled={!moveTo || moveTo === u.date || moving} onClick={() => void doMove(u.date)}>
                    {moving ? '…' : 'Verschieben'}
                  </Btn>
                </div>
              )}
              {open && <DayPlan date={u.date} />}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
