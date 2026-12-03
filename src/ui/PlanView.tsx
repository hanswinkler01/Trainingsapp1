import { EXERCISES } from '../domain/exercises';
import { WEEKDAY_LABELS } from '../domain/planGenerator';
import { useStore } from '../state/store';

export function PlanView() {
  const { state } = useStore();
  const plan = state.plan;
  const profile = state.profile;
  if (!plan || !profile) return null;

  return (
    <div className="mx-auto max-w-lg px-4 py-6">
      <p className="eyebrow mb-1">Dein Plan</p>
      <h1 className="text-3xl font-bold mb-1">Woche im Überblick</h1>
      <p className="text-base-content/70 mb-5">
        {profile.daysPerWeek}× pro Woche · {profile.minutesPerSession} Min ·{' '}
        {profile.location === 'gym' ? 'Studio' : profile.location === 'home' ? 'Zuhause' : 'Studio & Zuhause'}
      </p>

      <div className="flex flex-col gap-4">
        {plan.days.map((day) => (
          <div className="card" key={day.weekday}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold">{WEEKDAY_LABELS[day.weekday]}</h2>
              <span className="badge badge-soft font-mono">{day.label}</span>
            </div>
            <ul className="flex flex-col gap-2">
              {day.exercises.map((pe) => {
                const ex = EXERCISES.find((e) => e.id === pe.exerciseId);
                return (
                  <li key={pe.exerciseId} className="flex items-center justify-between gap-2 text-sm">
                    <span>{ex?.name ?? pe.exerciseId}</span>
                    <span className="font-mono text-base-content/60">
                      {pe.sets}×{pe.targetReps[0]}–{pe.targetReps[1]}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
