import { useEffect, useRef, useState } from 'react';
import { isLegacyFormat, parseLegacySessions } from '../domain/legacyImport';
import { parseState, serializeState } from '../domain/storage';
import { useStore } from '../state/store';

type Theme = 'mci' | 'h2-light' | 'h2-dark' | 'h2-contrast';
const THEMES: { id: Theme; label: string }[] = [
  { id: 'mci', label: 'MCI Dark' },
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
  const { state, reset, importState, importLegacy } = useStore();
  const profile = state.profile;
  const fileRef = useRef<HTMLInputElement>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  function exportBackup() {
    const blob = new Blob([serializeState(state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `traningsapp-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg('Backup als JSON heruntergeladen.');
  }

  function onImportFile(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      if (isLegacyFormat(text)) {
        const workouts = parseLegacySessions(text);
        importLegacy(workouts);
        setBackupMsg(`Importiert: ${workouts.length} alte Trainingseinträge.`);
        return;
      }
      const parsed = parseState(text);
      if (parsed) {
        importState(parsed);
        setBackupMsg('Backup erfolgreich importiert.');
      } else {
        setBackupMsg('Import fehlgeschlagen — Datei ist weder Backup noch alter Verlauf.');
      }
    };
    reader.onerror = () => setBackupMsg('Import fehlgeschlagen — Datei nicht lesbar.');
    reader.readAsText(file);
    ev.target.value = '';
  }
  const [theme, setTheme] = useState<Theme>(
    () => (document.documentElement.dataset.theme as Theme) || 'mci',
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

      <div className="card mb-5">
        <h2 className="text-lg font-semibold mb-2">Backup</h2>
        <p className="text-sm text-base-content/70 mb-4">
          Sichere Profil, Plan und kompletten Trainingsverlauf als JSON-Datei — jederzeit wieder importierbar.
        </p>
        <div className="flex gap-2 flex-wrap">
          <button type="button" className="btn-3d" onClick={exportBackup}>
            Backup exportieren
          </button>
          <button type="button" className="btn-3d btn-3d--outline" onClick={() => fileRef.current?.click()}>
            Backup / alten Verlauf importieren
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onImportFile} aria-label="Backup-Datei wählen" />
        </div>
        {backupMsg && <p className="mt-3 text-sm" role="status">{backupMsg}</p>}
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
