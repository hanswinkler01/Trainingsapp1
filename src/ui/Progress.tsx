import { useEffect, useState } from 'react';
import { summarize, workoutDates } from '../domain/stats';
import { epleyOneRepMax, percentileOf, strengthLevelFor, type Lift, type OplPercentiles } from '../domain/strength';
import { EXERCISES } from '../domain/exercises';
import { toISODate } from '../domain/planGenerator';
import { useStore } from '../state/store';
import { IconFlame, IconStats } from './icons';

const LIFT_EXERCISES: { lift: Lift; label: string; ids: string[] }[] = [
  { lift: 'bench', label: 'Bankdrücken', ids: ['barbell_bench', 'db_press', 'machine_chest_press'] },
  { lift: 'squat', label: 'Kniebeuge', ids: ['barbell_squat', 'goblet_squat', 'leg_press', 'squat'] },
  { lift: 'deadlift', label: 'Kreuzheben', ids: ['romanian_deadlift', 'barbell_row'] },
];

/** Bestes e1RM je Lift aus dem Verlauf. */
function bestE1rm(state: ReturnType<typeof useStore>['state'], ids: string[]): number {
  let best = 0;
  for (const w of state.completed) {
    for (const id of ids) {
      for (const set of w.sets[id] ?? []) {
        best = Math.max(best, epleyOneRepMax(set.weightKg, set.reps));
      }
    }
  }
  return Math.round(best * 10) / 10;
}

export function Progress() {
  const { state, addMeasurement } = useStore();
  const stats = summarize(state.completed);
  const [weight, setWeight] = useState('');
  const [opl, setOpl] = useState<OplPercentiles | null>(null);

  useEffect(() => {
    fetch('/opl-percentiles.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setOpl(j))
      .catch(() => setOpl(null));
  }, []);
  const dates = workoutDates(state.completed);
  const lastWorkouts = [...state.completed].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const lastMeasurements = [...state.measurements].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);

  function saveWeight() {
    const w = Number(weight);
    if (!Number.isFinite(w) || w <= 0) return;
    addMeasurement({ date: toISODate(new Date()), weightKg: w });
    setWeight('');
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-6">
      <p className="eyebrow mb-1">Fortschritt</p>
      <h1 className="text-3xl font-bold mb-5">Deine Stats</h1>

      <div className="grid grid-cols-2 gap-3 mb-5">
        <div className="card text-center">
          <span className="mx-auto mb-1 text-primary"><IconFlame size={26} /></span>
          <p className="font-mono text-3xl font-semibold">{stats.currentStreak}</p>
          <p className="text-sm text-base-content/70">Aktuelle Streak (Tage)</p>
        </div>
        <div className="card text-center">
          <span className="mx-auto mb-1 text-primary"><IconStats size={26} /></span>
          <p className="font-mono text-3xl font-semibold">{stats.totalWorkouts}</p>
          <p className="text-sm text-base-content/70">Workouts gesamt</p>
        </div>
        <div className="card text-center">
          <p className="font-mono text-3xl font-semibold">{stats.workoutsThisWeek}</p>
          <p className="text-sm text-base-content/70">Diese Woche</p>
        </div>
        <div className="card text-center">
          <p className="font-mono text-3xl font-semibold">{Math.round(stats.totalMinutes / 60)}h</p>
          <p className="text-sm text-base-content/70">Trainingszeit gesamt</p>
        </div>
        <div className="card text-center">
          <p className="font-mono text-3xl font-semibold">{(stats.totalTonnageKg / 1000).toFixed(1)}t</p>
          <p className="text-sm text-base-content/70">Tonnage bewegt gesamt</p>
        </div>
      </div>

      <div className="card mb-5">
        <h2 className="text-lg font-semibold mb-3">Kraftlevel (e1RM vs. Körpergewicht)</h2>
        {(() => {
          const lastWeight = [...state.measurements].sort((a, b) => b.date.localeCompare(a.date))[0]?.weightKg ?? 0;
          return (
            <ul className="flex flex-col gap-2">
              {LIFT_EXERCISES.map(({ lift, label, ids }) => {
                const e1rm = bestE1rm(state, ids);
                if (e1rm <= 0) return null;
                const level = strengthLevelFor(lift, e1rm, lastWeight);
                const pct = percentileOf(lift, e1rm, lastWeight, opl);
                return (
                  <li key={lift} className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-medium">{label}</span>
                    <span className="font-mono text-base-content/70">{e1rm} kg e1RM</span>
                    <span className="badge badge-soft font-mono">{level}{pct ? ` · P${pct}` : ''}{lastWeight > 0 ? ` (${(e1rm / lastWeight).toFixed(2)}×KG)` : ''}</span>
                  </li>
                );
              })}
              {state.completed.length === 0 && <li className="text-base-content/70">Noch keine Daten — trainiere zuerst.</li>}
            </ul>
          );
        })()}
        {state.measurements.length === 0 && (
          <p className="mt-2 text-xs text-base-content/60">Tipp: Körpergewicht unten eintragen für aussagekräftige Level.</p>
        )}
      </div>

      <div className="card mb-5">
        <h2 className="text-lg font-semibold mb-3">Körpergewicht tracken</h2>
        <div className="flex gap-2">
          <input
            type="number"
            min={0}
            step={0.1}
            value={weight}
            placeholder="kg"
            aria-label="Aktuelles Körpergewicht in kg"
            className="field-3d flex-1 px-3 py-2"
            onChange={(ev) => setWeight(ev.target.value)}
          />
          <button type="button" className="btn-3d" onClick={saveWeight} disabled={!weight}>
            Speichern
          </button>
        </div>
        {lastMeasurements.length > 0 && (
          <ul className="mt-3 text-sm text-base-content/70 flex flex-col gap-1">
            {lastMeasurements.map((m) => (
              <li key={m.date} className="flex justify-between font-mono">
                <span>{m.date}</span>
                <span>{m.weightKg} kg</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card">
        <h2 className="text-lg font-semibold mb-3">Letzte Workouts</h2>
        {lastWorkouts.length === 0 && <p className="text-base-content/70 text-sm">Noch keine Workouts abgeschlossen.</p>}
        <ul className="flex flex-col gap-2">
          {lastWorkouts.map((w) => (
            <li key={w.date} className="flex justify-between text-sm font-mono">
              <span>{w.date}</span>
              <span className="text-base-content/70">{w.durationMin} Min · {Object.keys(w.sets).length} Übungen</span>
            </li>
          ))}
        </ul>
        {dates.length > 0 && <p className="mt-3 text-sm text-base-content/70">Bester Streak: {stats.bestStreak} Tage</p>}
      </div>
    </div>
  );
}
