import { useEffect, useState } from 'react';
import { api, type LearningResponse, type MuscleLearningResponse } from '../api';
import { Card } from './components';

/**
 * LearningPanel — „Lernkurve“ (Spec §5.3): user_params aus den letzten 4–8 Wochen.
 * Wird im Workout-Tab unter „Fortschritt“ angezeigt (von der Heute-Seite dorthin verschoben).
 */

const MUSCLE_LABELS: Record<string, string> = {
  chest: 'Brust',
  back: 'Rücken',
  legs: 'Beine',
  shoulders: 'Schultern',
  arms: 'Arme',
  core: 'Core',
  cardio: 'Cardio',
};

export function LearningPanel() {
  const [learning, setLearning] = useState<LearningResponse | null>(null);
  const [muscleLearning, setMuscleLearning] = useState<MuscleLearningResponse | null>(null);

  useEffect(() => {
    api.getLearning().then(setLearning).catch(console.error);
    api.getMuscleLearning().then(setMuscleLearning).catch(console.error);
  }, []);

  if (!learning) return null;

  return (
    <Card compact className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Lernkurve</h2>
        <span className="text-xs uppercase tracking-[0.14em] text-base-content/50">user_params</span>
      </div>
      <p className="text-xs text-base-content/60">
        Progression {(learning.params.progressionsrate * 100).toFixed(1)} % · ACWR-Schwelle {learning.params.acwr_hoch} · RPE-Limit{' '}
        {learning.params.rpe_limit}
        {learning.learnedPreview.progressionsrate !== learning.params.progressionsrate && (
          <span className="text-primary">
            {' '}
            → gelernt: {(learning.learnedPreview.progressionsrate * 100).toFixed(1)} %
          </span>
        )}
      </p>
      {learning.history.length > 0 ? (
        <ul className="divide-y divide-base-300 text-xs">
          {learning.history.map((h) => (
            <li key={h.weekStart} className="flex items-center gap-2 py-1.5">
              <span className="w-16 font-mono text-base-content/50">Woche {h.woche}</span>
              <span className={`badge badge-soft badge-xs ${h.phase === 'deload' ? 'badge-warning' : 'badge-success'}`}>{h.phase}</span>
              <span className="font-mono text-base-content/70">ACWR {h.acwr == null ? '—' : h.acwr.toFixed(2)}</span>
              <span className="font-mono text-base-content/70">RPE {h.rpeAvg == null ? '—' : h.rpeAvg.toFixed(1)}</span>
              <span className={h.zieleErreicht ? 'text-success' : 'text-base-content/40'}>{h.zieleErreicht ? 'Ziel ✓' : 'Ziel ✗'}</span>
              {h.progressed && <span className="badge badge-soft badge-primary badge-xs">+Rate</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-base-content/50">Noch keine Wochen-Entscheidungen — nach dem ersten Wochen-Update lernt die App mit.</p>
      )}
      {muscleLearning && muscleLearning.groups.length > 0 && (
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-base-content/50">Pro Muskelgruppe (28 Tage)</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {muscleLearning.groups.map((g) => (
              <span
                key={g.muscle_group}
                className={`badge badge-soft badge-xs font-mono ${g.changed ? 'badge-primary' : ''}`}
                title={`${g.sets} Sätze · Ziel erreicht ${(g.successRatio == null ? 0 : g.successRatio * 100).toFixed(0)} %`}
              >
                {MUSCLE_LABELS[g.muscle_group] ?? g.muscle_group} {(g.learnedRate * 100).toFixed(1)} %
              </span>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
