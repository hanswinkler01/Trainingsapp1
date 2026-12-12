import { useState } from 'react';
import { api, type ExerciseDetails as ExerciseDetailsData } from '../api';
import { Btn } from './components';

/**
 * ExerciseDetailsPanel — aufklappbare Anleitung zu einer Übung (lazy geladen, gecacht):
 * Zielmuskelgruppe, Ausführung (howto), Worauf achten (tips) + Quelle/Lizenz.
 * Wird im Workout-Card und in der Trainingsvorschau (UpcomingPlan) verwendet.
 */

const cache = new Map<string, ExerciseDetailsData | null>();

export function ExerciseDetailsPanel({
  exerciseId,
  open: openProp,
  onToggle,
}: {
  exerciseId: string;
  /** Kontrollierter Modus: Zustand von außen (z. B. „Ausführung“-Button in der Session). */
  open?: boolean;
  onToggle?: (next: boolean) => void;
}) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const [data, setData] = useState<ExerciseDetailsData | null | undefined>(cache.get(exerciseId));

  const toggle = async () => {
    const next = !open;
    if (onToggle) onToggle(next);
    else setOpenState(next);
    if (next && data === undefined) {
      try {
        const r = await api.getExercise(exerciseId);
        cache.set(exerciseId, r.details);
        setData(r.details);
      } catch (err) {
        console.error(err);
        setData(null);
      }
    }
  };

  return (
    <div className="mt-1">
      {onToggle === undefined && (
        <Btn variant="ghost" size="xs" className="px-1 text-primary" aria-expanded={open} onClick={() => void toggle()}>
          Anleitung {open ? '▴' : '▾'}
        </Btn>
      )}
      {open && (
        <div className="mt-1 rounded-btn border border-base-300 bg-base-200 p-3 text-sm">
          {data === undefined && <p className="text-xs text-base-content/50">lade…</p>}
          {data === null && <p className="text-xs text-base-content/50">Keine Anleitung hinterlegt.</p>}
          {data && (
            <>
              <p className="mb-1">
                <span className="badge badge-soft badge-primary badge-sm">Ziel: {data.muscle_primary}</span>
              </p>
              {data.howto.split(/\n+/).filter(Boolean).map((p, i) => (
                <p key={i} className="mb-1.5 leading-relaxed text-base-content/80">
                  {p}
                </p>
              ))}
              {data.tips && (
                <p className="mt-2 border-t border-base-300 pt-2 text-xs text-base-content/60">
                  <strong>Worauf achten:</strong> {data.tips}
                </p>
              )}
              {data.source && (
                <p className="mt-1 text-xs text-base-content/40">
                  Quelle:{' '}
                  {data.source.startsWith('http') ? (
                    <a className="link" href={data.source} target="_blank" rel="noreferrer">
                      Wikipedia
                    </a>
                  ) : (
                    data.source
                  )}
                  {data.license ? ` · ${data.license}` : ''}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
