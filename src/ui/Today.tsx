import { useMemo, useState } from 'react';
import { EXERCISES } from '../domain/exercises';
import { planDayForDate, toISODate, WEEKDAY_LABELS } from '../domain/planGenerator';
import { summarize } from '../domain/stats';
import { recommendForDay, type ExerciseAdjustment } from '../domain/adaptation';
import { useStore } from '../state/store';
import type { PlanExercise, SetLog } from '../domain/types';
import { IconCheck, IconDumbbell, IconFlame } from './icons';

interface DraftSet extends SetLog {
  done: boolean;
}

export function Today() {
  const { state, completeWorkout, setOverride } = useStore();
  const today = new Date();
  const todayISO = toISODate(today);
  const plan = state.plan;
  const day = plan ? planDayForDate(plan, today, state.overrides) : null;
  const alreadyDone = state.completed.some((w) => w.date === todayISO);
  const stats = summarize(state.completed, today);

  const [draft, setDraft] = useState<Record<string, DraftSet[]>>({});

  const exercises = useMemo(() => {
    if (!day) return [];
    return day.exercises.map((pe) => ({
      pe,
      exercise: EXERCISES.find((e) => e.id === pe.exerciseId),
    }));
  }, [day]);

  function setsFor(pe: PlanExercise): DraftSet[] {
    const existing = draft[pe.exerciseId];
    if (existing) return existing;
    return Array.from({ length: pe.sets }, () => ({ reps: pe.targetReps[0], weightKg: 0, done: false }));
  }

  function updateSet(exerciseId: string, index: number, patch: Partial<DraftSet>) {
    setDraft((prev) => {
      const pe = day?.exercises.find((e) => e.exerciseId === exerciseId);
      if (!pe) return prev;
      const sets = setsFor(pe).map((s, i) => (i === index ? { ...s, ...patch } : s));
      return { ...prev, [exerciseId]: sets };
    });
  }

  const allDone = exercises.length > 0 && exercises.every(({ pe }) => setsFor(pe).every((s) => s.done));

  const recommendations: ExerciseAdjustment[] = useMemo(
    () => (day ? recommendForDay(day, state.completed) : []),
    [day, state.completed],
  );
  const recFor = (exerciseId: string) => recommendations.find((r) => r.exerciseId === exerciseId);

  function finish() {
    if (!day || !plan) return;
    const sets: Record<string, SetLog[]> = {};
    for (const { pe } of exercises) {
      sets[pe.exerciseId] = setsFor(pe).map(({ reps, weightKg }) => ({ reps, weightKg }));
    }
    completeWorkout({
      date: todayISO,
      planDayIndex: plan.days.indexOf(day),
      sets,
      durationMin: state.profile?.minutesPerSession ?? 45,
    });
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-6">
      <p className="eyebrow mb-1">
        {WEEKDAY_LABELS[(today.getDay() + 6) % 7]}, {todayISO}
      </p>
      <h1 className="text-3xl font-bold mb-4">Heute</h1>

      {day && !alreadyDone && (
        <button
          type="button"
          className="btn-3d btn-3d--outline btn-3d--sm mb-5"
          onClick={() => {
            if (!plan || !day) return;
            const idx = plan.days.indexOf(day);
            const tomorrow = new Date(today);
            tomorrow.setDate(tomorrow.getDate() + 1);
            setOverride(toISODate(tomorrow), idx);
            setOverride(todayISO, null);
          }}
        >
          Training auf morgen verschieben (Streak retten)
        </button>
      )}

      <div className="card card--tinted mb-5 flex items-center gap-3">
        <span className="text-primary">
          <IconFlame size={28} />
        </span>
        <div>
          <p className="font-mono text-sm uppercase tracking-wider text-base-content/60">Streak</p>
          <p className="text-xl font-bold">{stats.currentStreak} Tage in Folge</p>
        </div>
      </div>

      {!day && (
        <div className="card">
          <h2 className="text-xl font-semibold mb-1">Ruhetag</h2>
          <p className="text-base-content/70">
            Heute steht kein Training an. Erhol dich gut — Regeneration ist Teil des Plans.
          </p>
        </div>
      )}

      {day && alreadyDone && (
        <div className="card card--accent-bar mb-5">
          <h2 className="text-xl font-semibold mb-1">Stark! Workout erledigt</h2>
          <p className="text-base-content/70">
            Du hast heute bereits trainiert. Nächster Termin laut Plan — siehe Kalender.
          </p>
        </div>
      )}

      {day && !alreadyDone && (
        <div className="flex flex-col gap-4">
          <div className="card card--accent-bar">
            <p className="eyebrow mb-1">{day.label}</p>
            <h2 className="text-xl font-semibold">
              {exercises.length} Übungen · {day.exercises.reduce((s, e) => s + e.sets, 0)} Sätze
            </h2>
          </div>

          {exercises.map(({ pe, exercise }) => (
            <div className="card" key={pe.exerciseId}>
              <div className="flex items-start justify-between gap-3 mb-1">
                <h3 className="text-lg font-semibold">{exercise?.name ?? pe.exerciseId}</h3>
                <span className="badge badge-soft font-mono">
                  {pe.targetReps[0]}–{pe.targetReps[1]} Wdh
                </span>
              </div>
              {exercise && <p className="text-sm text-base-content/70 mb-3">{exercise.note}</p>}
              {(() => {
                const rec = recFor(pe.exerciseId);
                if (!rec || rec.kind === 'maintain' || !state.completed.length) return null;
                return (
                  <p
                    className={`text-sm mb-3 rounded-lg px-3 py-2 ${
                      rec.kind === 'increase' ? 'bg-pfirsich/60 text-pfirsich-ink' : 'bg-base-200 text-base-content'
                    }`}
                  >
                    <span className="font-mono uppercase text-xs tracking-wider block">Algorithmus</span>
                    {rec.note}
                  </p>
                );
              })()}

              <div className="flex flex-col gap-2">
                {setsFor(pe).map((set, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="font-mono text-sm w-8 text-base-content/60">S{i + 1}</span>
                    <input
                      type="number"
                      min={0}
                      value={set.weightKg}
                      aria-label={`Gewicht Satz ${i + 1}`}
                      className="field-3d w-20 px-2 py-1 text-sm"
                      onChange={(ev) => updateSet(pe.exerciseId, i, { weightKg: Number(ev.target.value) })}
                    />
                    <span className="text-sm text-base-content/60">kg ×</span>
                    <input
                      type="number"
                      min={0}
                      value={set.reps}
                      aria-label={`Wdh Satz ${i + 1}`}
                      className="field-3d w-16 px-2 py-1 text-sm"
                      onChange={(ev) => updateSet(pe.exerciseId, i, { reps: Number(ev.target.value) })}
                    />
                    <button
                      type="button"
                      aria-pressed={set.done}
                      aria-label={`Satz ${i + 1} abhaken`}
                      className={`btn-3d btn-3d--icon ml-auto ${set.done ? '' : 'btn-3d--outline'}`}
                      onClick={() => updateSet(pe.exerciseId, i, { done: !set.done })}
                    >
                      <IconCheck size={18} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}

          <button type="button" className="btn-3d btn-3d--lg w-full" onClick={finish} disabled={!allDone}>
            <IconDumbbell size={20} /> Workout abschließen
          </button>
          {!allDone && (
            <p className="text-center text-sm text-base-content/60">
              Hake alle Sätze ab, um das Workout abzuschließen.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
