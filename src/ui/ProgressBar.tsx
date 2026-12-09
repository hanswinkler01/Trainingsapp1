/** Fortschrittsbalken für Kalorien/Makros (mobil-optimiert). */
export function ProgressBar({
  label,
  consumed,
  goal,
  unit,
}: {
  label: string;
  consumed: number;
  goal: number;
  unit: string;
}) {
  const pct = goal > 0 ? Math.min(100, Math.round((consumed / goal) * 100)) : 0;
  const over = goal > 0 && consumed > goal;
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-base-content/70">{label}</span>
        <span className={`font-mono text-xs ${over ? 'text-error' : 'text-base-content'}`}>
          {Math.round(consumed)} / {Math.round(goal)} {unit}
        </span>
      </div>
      <progress
        className={`progress mt-1 w-full ${over ? 'progress-error' : 'progress-primary'}`}
        value={pct}
        max={100}
        aria-label={label}
      />
    </div>
  );
}
