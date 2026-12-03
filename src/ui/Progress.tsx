import { useState } from 'react';
import { summarize, workoutDates } from '../domain/stats';
import { toISODate } from '../domain/planGenerator';
import { useStore } from '../state/store';
import { IconFlame, IconStats } from './icons';

export function Progress() {
  const { state, addMeasurement } = useStore();
  const stats = summarize(state.completed);
  const [weight, setWeight] = useState('');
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
