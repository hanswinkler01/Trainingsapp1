import { useEffect, useState } from 'react';
import { useStore } from '../state/store';

type Theme = 'h2-light' | 'h2-dark' | 'h2-contrast';
const THEMES: { id: Theme; label: string }[] = [
  { id: 'h2-light', label: 'Hell' },
  { id: 'h2-dark', label: 'Dunkel' },
  { id: 'h2-contrast', label: 'Kontrast' },
];

const GOAL_LABELS: Record<string, string> = {
  muscle: 'Muskeln aufbauen',
  fat_loss: 'Fett verlieren',
  general: 'Allgemeine Fitness',
};
const EXPERIENCE_LABELS: Record<string, string> = {
  beginner: 'Einsteiger',
  intermediate: 'Fortgeschritten',
  advanced: 'Erfahren',
};

export function Profile() {
  const { state, reset } = useStore();
  const profile = state.profile;
  const [theme, setTheme] = useState<Theme>(
    () => (document.documentElement.dataset.theme as Theme) || 'h2-light',
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  if (!profile) return null;

  return (
    <div className="mx-auto max-w-lg px-4 py-6">
      <p className="eyebrow mb-1">Profil</p>
      <h1 className="text-3xl font-bold mb-5">Dein Setup</h1>

      <div className="card mb-5">
        <h2 className="text-lg font-semibold mb-3">Trainingsprofil</h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <dt className="text-base-content/60">Ziel</dt>
          <dd className="font-medium">{GOAL_LABELS[profile.goal]}</dd>
          <dt className="text-base-content/60">Erfahrung</dt>
          <dd className="font-medium">{EXPERIENCE_LABELS[profile.experience]}</dd>
          <dt className="text-base-content/60">Rhythmus</dt>
          <dd className="font-medium">{profile.daysPerWeek}× pro Woche</dd>
          <dt className="text-base-content/60">Dauer</dt>
          <dd className="font-medium">{profile.minutesPerSession} Min</dd>
          <dt className="text-base-content/60">Ort</dt>
          <dd className="font-medium">
            {profile.location === 'gym' ? 'Fitnessstudio' : profile.location === 'home' ? 'Zuhause' : 'Beides'}
          </dd>
          <dt className="text-base-content/60">Equipment</dt>
          <dd className="font-medium">{profile.equipment.length} ausgewählt</dd>
        </dl>
      </div>

      <div className="card mb-5">
        <h2 className="text-lg font-semibold mb-3">Darstellung</h2>
        <div className="flex gap-2 flex-wrap">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={theme === t.id}
              className={`chip-3d ${theme === t.id ? '[aria-pressed="true"]' : ''}`}
              onClick={() => setTheme(t.id)}
            >
              <span className="chip-dot" aria-hidden="true" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="card card--tinted">
        <h2 className="text-lg font-semibold mb-2">Neu starten</h2>
        <p className="text-sm text-base-content/70 mb-4">
          Löscht Profil, Plan und alle Fortschritte lokal in diesem Browser.
        </p>
        <button type="button" className="btn-3d btn-3d--accent" onClick={reset}>
          App zurücksetzen
        </button>
      </div>
    </div>
  );
}
