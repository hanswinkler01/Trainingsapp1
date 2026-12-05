import { useState } from 'react';
import { isOverGoal, mealsOfDay, remainingGoals, sumMeals } from '../domain/nutrition';
import { toISODate } from '../domain/planGenerator';
import { useStore } from '../state/store';
import type { Meal } from '../domain/types';

const R = 54;
const CIRC = 2 * Math.PI * R;

/** Fortschrittsring: primary bis 100 %, rot bei Überschreitung. */
function GoalRing({ consumed, goal }: { consumed: number; goal: number }) {
  const over = consumed > goal;
  const pct = goal > 0 ? Math.min(1, consumed / goal) : 0;
  return (
    <svg width={140} height={140} viewBox="0 0 140 140" role="img" aria-label={`${consumed} von ${goal} kcal`}>
      <circle cx={70} cy={70} r={R} fill="none" stroke="var(--b3)" strokeWidth={10} />
      <circle
        cx={70}
        cy={70}
        r={R}
        fill="none"
        stroke={over ? 'var(--er)' : 'var(--p)'}
        strokeWidth={10}
        strokeDasharray={CIRC}
        strokeDashoffset={CIRC * (1 - pct)}
        strokeLinecap="round"
        transform="rotate(-90 70 70)"
      />
      <text x={70} y={66} textAnchor="middle" className="fill-base-content" fontSize={22} fontWeight={700}>
        {consumed}
      </text>
      <text x={70} y={88} textAnchor="middle" fill={over ? 'var(--er)' : 'var(--bc)'} fontSize={12} opacity={0.7}>
        von {goal} kcal
      </text>
    </svg>
  );
}

export function Nutrition() {
  const { state, addMeal, setNutritionGoals } = useStore();
  const todayISO = toISODate(new Date());
  const todays = mealsOfDay(state.meals, todayISO);
  const sum = sumMeals(todays);
  const rem = remainingGoals(state.nutritionGoals, todays);
  const over = isOverGoal(state.nutritionGoals, todays);

  const [name, setName] = useState('');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');

  function add() {
    const meal: Meal = {
      id: `${Date.now()}`,
      date: todayISO,
      name: name.trim() || 'Mahlzeit',
      kcal: Number(kcal) || 0,
      proteinG: Number(protein) || 0,
      carbsG: Number(carbs) || 0,
      fatG: Number(fat) || 0,
    };
    addMeal(meal);
    setName('');
    setKcal('');
    setProtein('');
    setCarbs('');
    setFat('');
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-6">
      <p className="eyebrow mb-1">Ernährung</p>
      <h1 className="text-3xl font-bold mb-5">Heute</h1>

      <div className="card flex items-center gap-4 mb-5">
        <GoalRing consumed={sum.kcal} goal={state.nutritionGoals.kcal} />
        <div className="flex-1">
          <p className={`font-mono text-lg font-semibold ${over ? 'text-error' : ''}`}>
            {over ? 'Ziel überschritten' : `${rem.kcal} kcal übrig`}
          </p>
          <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
            <div>
              <dt className="text-base-content/60">Protein</dt>
              <dd className={`font-mono ${rem.proteinG < 0 ? 'text-error' : ''}`}>{rem.proteinG} g</dd>
            </div>
            <div>
              <dt className="text-base-content/60">Carbs</dt>
              <dd className={`font-mono ${rem.carbsG < 0 ? 'text-error' : ''}`}>{rem.carbsG} g</dd>
            </div>
            <div>
              <dt className="text-base-content/60">Fett</dt>
              <dd className={`font-mono ${rem.fatG < 0 ? 'text-error' : ''}`}>{rem.fatG} g</dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="card mb-5">
        <h2 className="text-lg font-semibold mb-3">Mahlzeit eintragen</h2>
        <div className="flex flex-col gap-2">
          <input
            type="text"
            value={name}
            placeholder="Name (z. B. Hähnchen mit Reis)"
            aria-label="Mahlzeit Name"
            className="field-3d px-3 py-2"
            onChange={(ev) => setName(ev.target.value)}
          />
          <div className="grid grid-cols-4 gap-2">
            {[
              { label: 'kcal', v: kcal, s: setKcal },
              { label: 'Protein g', v: protein, s: setProtein },
              { label: 'Carbs g', v: carbs, s: setCarbs },
              { label: 'Fett g', v: fat, s: setFat },
            ].map((f) => (
              <input
                key={f.label}
                type="number"
                min={0}
                value={f.v}
                placeholder={f.label}
                aria-label={f.label}
                className="field-3d px-2 py-2 text-sm"
                onChange={(ev) => f.s(ev.target.value)}
              />
            ))}
          </div>
          <button type="button" className="btn-3d w-full" onClick={add}>
            Hinzufügen — Ziele aktualisieren sich sofort
          </button>
        </div>
      </div>

      <div className="card mb-5">
        <h2 className="text-lg font-semibold mb-3">Heute gegessen</h2>
        {todays.length === 0 && <p className="text-sm text-base-content/70">Noch nichts eingetragen.</p>}
        <ul className="flex flex-col gap-2">
          {todays.map((m) => (
            <li key={m.id} className="flex justify-between gap-2 text-sm">
              <span className="font-medium">{m.name}</span>
              <span className="font-mono text-base-content/60">
                {m.kcal} kcal · P{m.proteinG} C{m.carbsG} F{m.fatG}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="card">
        <h2 className="text-lg font-semibold mb-3">Tagesziele</h2>
        <div className="grid grid-cols-4 gap-2">
          {([
            ['kcal', 'kcal'],
            ['proteinG', 'Protein g'],
            ['carbsG', 'Carbs g'],
            ['fatG', 'Fett g'],
          ] as const).map(([key, label]) => (
            <label key={key} className="text-xs text-base-content/60">
              {label}
              <input
                type="number"
                min={0}
                value={state.nutritionGoals[key]}
                aria-label={`Tagesziel ${label}`}
                className="field-3d w-full px-2 py-1 text-sm mt-1"
                onChange={(ev) =>
                  setNutritionGoals({ ...state.nutritionGoals, [key]: Number(ev.target.value) || 0 })
                }
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
