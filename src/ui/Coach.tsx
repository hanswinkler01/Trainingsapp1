import { EXERCISES } from '../domain/exercises';
import { learningSummary, type ExerciseLearning, type Trend } from '../domain/learning';
import { useStore } from '../state/store';

const TREND_LABEL: Record<Trend, string> = {
  improving: 'steigend',
  plateau: 'Plateau',
  regressing: 'fallend',
  insufficient_data: 'Sammeln…',
};

/** Mini-Sparkline aus den Score-Punkten (SVG, 100×28). */
function Sparkline({ points }: { points: { score: number }[] }) {
  if (points.length < 2) return <span className="text-xs text-base-content/50">—</span>;
  const w = 100;
  const h = 28;
  const min = Math.min(...points.map((p) => p.score));
  const max = Math.max(...points.map((p) => p.score));
  const range = max - min || 1;
  const step = w / (points.length - 1);
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)},${(h - ((p.score - min) / range) * (h - 4) - 2).toFixed(1)}`).join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path d={d} fill="none" stroke="var(--p)" strokeWidth={2} strokeLinecap="round" />
    </svg>
  );
}

function CoachCard({ item }: { item: ExerciseLearning }) {
  const exercise = EXERCISES.find((e) => e.id === item.exerciseId);
  return (
    <div className="card">
      <div className="flex items-center justify-between gap-3 mb-2">
        <h3 className="text-base font-semibold">{exercise?.name ?? item.exerciseId}</h3>
        <span className="badge badge-soft font-mono">{TREND_LABEL[item.trend]}</span>
      </div>
      <div className="flex items-center gap-3 mb-2">
        <Sparkline points={item.points} />
        <span className="font-mono text-xs text-base-content/60">
          {item.points.length > 0 ? `${item.points[0]?.score} → ${item.points[item.points.length - 1]?.score}` : 'keine Daten'}
        </span>
      </div>
      <p className="text-sm text-base-content/70">{item.recommendation}</p>
    </div>
  );
}

export function Coach() {
  const { state } = useStore();
  if (!state.plan) return null;
  const summary = learningSummary(state.plan, state.completed);
  const improving = summary.filter((s) => s.trend === 'improving').length;
  const plateaus = summary.filter((s) => s.trend === 'plateau').length;

  return (
    <div className="mx-auto max-w-lg px-4 py-6">
      <p className="eyebrow mb-1">Coach</p>
      <h1 className="text-3xl font-bold mb-1">Dein Algorithmus lernt mit</h1>
      <p className="text-base-content/70 mb-5">
        {state.completed.length} Workouts analysiert · {improving} steigend · {plateaus} im Plateau
      </p>
      <div className="flex flex-col gap-4">
        {summary.map((item) => (
          <CoachCard key={item.exerciseId} item={item} />
        ))}
      </div>
    </div>
  );
}
