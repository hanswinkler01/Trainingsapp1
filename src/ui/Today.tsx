import { useEffect, useMemo, useState } from 'react';
import { EXERCISES } from '../domain/exercises';
import { planDayForDate, toISODate, WEEKDAY_LABELS } from '../domain/planGenerator';
import { summarize } from '../domain/stats';
import { adjustDayForCheckin, type CheckinInput } from '../domain/readiness';
import { nextWeightSuggestion } from '../domain/adaptation';
import { useStore } from '../state/store';
import type { SetLog } from '../domain/types';
import { IconCheck, IconDumbbell, IconFlame } from './icons';

interface DraftSet extends SetLog {
  done: boolean;
}

const PAUSE_SECONDS = 90;

export function Today() {
  const { state, completeWorkout, setOverride } = useStore();
  const today = new Date();
  const todayISO = toISODate(today);
  const plan = state.plan;
  const day = plan ? planDayForDate(plan, today, state.overrides) : null;
  const alreadyDone = state.completed.some((w) => w.date === todayISO);
  const stats = summarize(state.completed, today);

  const [draftCheckin, setDraftCheckin] = useState<CheckinInput>({ zeitMin: 45, energie: 3 });
  const [checkin, setCheckin] = useState<CheckinInput | null>(null);
  const [draft, setDraft] = useState<Record<string, DraftSet[]>>({});
  const [timerLeft, setTimerLeft] = useState<number | null>(null);

  // Pausen-Timer: läuft nach jedem abgehakten Satz 90 s
  useEffect(() => {
    if (timerLeft === null || timerLeft <= 0) return;
    const id = setInterval(() => setTimerLeft((t) => (t === null ? null : t - 1)), 1000);
    return () => clearInterval(id);
  }, [timerLeft === null]);

  // Live: Übungsliste reagiert sofort auf Check-in (Zeit/Energie)
  const active = useMemo(() => {
    if (!day) return [];
    if (!checkin) return day.exercises.map((pe) => ({ pe, sets: pe.sets, targetReps: pe.targetReps }));
    return adjustDayForCheckin(day, checkin);
  }, [day, checkin]);

  const exercises = useMemo(
    () => active.map((a) => ({ ...a, exercise: EXERCISES.find((e) => e.id === a.pe.exerciseId) })),
    [active],
  );

  function setsFor(exerciseId: string): DraftSet[] {
    const existing = draft[exerciseId];
    if (existing) return existing;
    const a = active.find((x) => x.pe.exerciseId === exerciseId);
    if (!a) return [];
    return Array.from({ length: a.sets }, () => ({ reps: a.targetReps[0], weightKg: 0, rir: 2, done: false }));
  }

  function updateSet(exerciseId: string, index: number, patch: Partial<DraftSet>) {
    setDraft((prev) => {
      const sets = setsFor(exerciseId).map((s, i) => (i === index ? { ...s, ...patch } : s));
      return { ...prev, [exerciseId]: sets };
    });
    if (patch.done === true) setTimerLeft(PAUSE_SECONDS);
  }

  // Live-Empfehlung pro Übung aus dem aktuellen Draft
  function suggestionFor(exerciseId: string, targetReps: [number, number]) {
    const sets = setsFor(exerciseId).filter((s) => s.done);
    if (sets.length === 0) return null;
    return nextWeightSuggestion(sets, targetReps);
  }

  const allDone = exercises.length > 0 && exercises.every((e) => setsFor(e.pe.exerciseId).every((s) => s.done));

  function finish() {
    if (!day || !plan) return;
    const sets: Record<string, SetLog[]> = {};
    for (const e of exercises) {
      sets[e.pe.exerciseId] = setsFor(e.pe.exerciseId).map(({ reps, weightKg, rir }) => ({
        reps,
        weightKg,
        ...(rir !== undefined ? { rir } : {}),
      }));
    }
    completeWorkout({
      date: todayISO,
      planDayIndex: plan.days.indexOf(day),
      sets,
      durationMin: checkin?.zeitMin ?? state.profile?.minutesPerSession ?? 45,
      ...(checkin ? { readiness: checkin.energie } : {}),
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
          <p className="text-base-content/70">Heute steht kein Training an. Erhol dich gut.</p>
        </div>
      )}

      {day && alreadyDone && (
        <div className="card card--accent-bar mb-5">
          <h2 className="text-xl font-semibold mb-1">Stark! Workout erledigt</h2>
          <p className="text-base-content/70">Du hast heute bereits trainiert.</p>
        </div>
      )}

      {/* Pre-Workout Check-in: Zeit + Energie, Liste reagiert live */}
      {day && !alreadyDone && !checkin && (
        <div className="card card--accent-bar">
          <h2 className="text-xl font-semibold mb-1">Pre-Workout Check-in</h2>
          <p className="text-sm text-base-content/70 mb-4">
            Zeit &lt;= 30 Min → nur 3 Grundübungen · Energie &lt;= 2 → überall 1 Satz weniger. Live.
          </p>
          <div className="mb-4">
            <div className="flex justify-between text-sm mb-1">
              <span>Verfügbare Zeit</span>
              <span className="font-mono">{draftCheckin.zeitMin} Min</span>
            </div>
            <input
              type="range"
              min={15}
              max={90}
              step={5}
              value={draftCheckin.zeitMin}
              aria-label="Verfügbare Zeit in Minuten"
              className="field-3d w-full accent-primary"
              onChange={(ev) => setDraftCheckin((p) => ({ ...p, zeitMin: Number(ev.target.value) }))}
            />
          </div>
          <div className="mb-4">
            <div className="flex justify-between text-sm mb-1">
              <span>Energie-Level</span>
              <span className="font-mono">{draftCheckin.energie}/5</span>
            </div>
            <input
              type="range"
              min={1}
              max={5}
              value={draftCheckin.energie}
              aria-label="Energie-Level"
              className="field-3d w-full accent-primary"
              onChange={(ev) => setDraftCheckin((p) => ({ ...p, energie: Number(ev.target.value) }))}
            />
          </div>
          {/* Live-Vorschau der angepassten Liste */}
          <div className="rounded-lg bg-base-200 p-3 mb-4 text-sm">
            <p className="font-mono text-xs uppercase tracking-wider text-base-content/60 mb-1">Live-Vorschau</p>
            <ul className="flex flex-col gap-1">
              {adjustDayForCheckin(day, draftCheckin).map((a) => (
                <li key={a.pe.exerciseId} className="flex justify-between">
                  <span>{EXERCISES.find((e) => e.id === a.pe.exerciseId)?.name ?? a.pe.exerciseId}</span>
                  <span className="font-mono text-base-content/60">{a.sets} Sätze</span>
                </li>
              ))}
            </ul>
          </div>
          <button type="button" className="btn-3d btn-3d--lg w-full" onClick={() => setCheckin(draftCheckin)}>
            Workout starten
          </button>
        </div>
      )}

      {day && !alreadyDone && checkin && (
        <div className="flex flex-col gap-4">
          <div className="card card--accent-bar">
            <p className="eyebrow mb-1">{day.label}</p>
            <h2 className="text-xl font-semibold">
              {exercises.length} Übungen · {exercises.reduce((s, e) => s + e.sets, 0)} Sätze
            </h2>
            <p className="mt-2 text-sm font-mono">
              {checkin.zeitMin} Min · Energie {checkin.energie}/5
            </p>
          </div>

          {exercises.map(({ pe, sets, targetReps, exercise }) => {
            const suggestion = suggestionFor(pe.exerciseId, targetReps);
            return (
              <div className="card" key={pe.exerciseId}>
                <div className="flex items-start justify-between gap-3 mb-1">
                  <h3 className="text-lg font-semibold">{exercise?.name ?? pe.exerciseId}</h3>
                  <span className="badge badge-soft font-mono">
                    {sets}×{targetReps[0]}–{targetReps[1]}
                  </span>
                </div>
                {exercise && <p className="text-sm text-base-content/70 mb-3">{exercise.note}</p>}

                {suggestion && (
                  <p
                    className={`text-sm mb-3 rounded-lg px-3 py-2 ${
                      suggestion.kind === 'increase' ? 'bg-success/15 text-success border border-success/40' : 'bg-base-200'
                    }`}
                    role="status"
                  >
                    <span className="font-mono uppercase text-xs tracking-wider block">Nächstes Mal</span>
                    {suggestion.note}
                  </p>
                )}

                <div className="flex flex-col gap-2">
                  {setsFor(pe.exerciseId).map((set, i) => (
                    <div
                      key={i}
                      className={`flex items-center gap-2 rounded-lg px-2 py-1 -mx-2 transition-colors ${
                        set.done ? 'bg-success/20 border border-success/40' : ''
                      }`}
                    >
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
                      <span className="text-sm text-base-content/60">RIR</span>
                      <input
                        type="number"
                        min={0}
                        max={5}
                        value={set.rir ?? 2}
                        aria-label={`RIR Satz ${i + 1}`}
                        className="field-3d w-14 px-2 py-1 text-sm"
                        onChange={(ev) => updateSet(pe.exerciseId, i, { rir: Number(ev.target.value) })}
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
            );
          })}

          <button type="button" className="btn-3d btn-3d--lg w-full" onClick={finish} disabled={!allDone}>
            <IconDumbbell size={20} /> Workout abschließen
          </button>
          {!allDone && (
            <p className="text-center text-sm text-base-content/60">Hake alle Sätze ab, um das Workout abzuschließen.</p>
          )}
        </div>
      )}

      {/* Pausen-Timer fixiert unten */}
      {timerLeft !== null && timerLeft > 0 && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-20 card !bg-base-100 shadow-card flex items-center gap-3 px-4 py-2">
          <span className="font-mono text-lg font-semibold text-primary">
            {Math.floor(timerLeft / 60)}:{(timerLeft % 60).toString().padStart(2, '0')}
          </span>
          <span className="text-sm text-base-content/70">Pause</span>
          <button type="button" className="btn-3d btn-3d--sm btn-3d--outline" onClick={() => setTimerLeft(null)}>
            Überspringen
          </button>
        </div>
      )}
    </div>
  );
}
