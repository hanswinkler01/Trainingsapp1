import { useEffect, useState } from 'react';
import { api, type ProfileRow, type ScheduleInfo, type User } from '../api';
import { IconUser } from './icons';
import { WeightTracker } from './WeightTracker';

/**
 * Einstellungen — Account (Multi-User-Login), Profil-Übersicht, Gewichts-Tracker
 * (tägliches Wiegen + Verlauf), Trainingstage, Onboarding-Neustart, Backup
 * (nur Developer) und Datenschutzerklärung.
 */

const WD_LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

export function Settings({
  profile,
  user,
  onLoggedOut,
  onProfileReset,
  onProfileChanged,
  onShowDatenschutz,
}: {
  profile: ProfileRow;
  user: User;
  onLoggedOut: () => void;
  onProfileReset: () => void;
  onProfileChanged: (p: ProfileRow) => void;
  onShowDatenschutz: () => void;
}) {
  const [schedule, setSchedule] = useState<ScheduleInfo | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    api.getSchedule().then((s) => {
      setSchedule(s);
      setSelected(new Set(s.days.map((d) => d.weekday)));
    }).catch(console.error);
  }, []);

  const toggle = (wd: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(wd)) next.delete(wd);
      else next.add(wd);
      return next;
    });
  };

  const saveDays = async () => {
    setSaving(true);
    try {
      const s = await api.saveScheduleDays([...selected]);
      setSchedule(s);
    } finally {
      setSaving(false);
    }
  };

  const logout = async () => {
    api.logout();
    onLoggedOut();
  };

  const restartOnboarding = async () => {
    if (!window.confirm('Onboarding neu starten? Dein Profil wird gelöscht (Workouts, Gewicht und Ernährung bleiben erhalten) und der Profil-Setup erscheint beim nächsten Laden.')) return;
    setResetting(true);
    try {
      await api.deleteProfile();
      onProfileReset();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Neustart fehlgeschlagen');
      setResetting(false);
    }
  };

  const reloadProfile = () => {
    api.getProfile().then((r) => r.profile && onProfileChanged(r.profile)).catch(console.error);
  };

  return (
    <div className="space-y-4">
      <header>
        <p className="eyebrow">Einstellungen</p>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <IconUser size={22} /> Profil
        </h1>
      </header>

      {/* Account */}
      <section className="card border border-base-300 bg-base-100 p-4 shadow-card">
        <h2 className="font-semibold">Account</h2>
        <dl className="mt-2 grid grid-cols-1 gap-2 text-sm">
          <div className="rounded-lg bg-base-200 px-3 py-2">
            <dt className="text-xs text-base-content/50">Name</dt>
            <dd className="font-medium">
              {user.name} {user.isDeveloper && <span className="badge badge-primary badge-sm ml-1">Entwickler</span>}
            </dd>
          </div>
          <div className="rounded-lg bg-base-200 px-3 py-2">
            <dt className="text-xs text-base-content/50">E-Mail</dt>
            <dd className="font-medium">{user.email}</dd>
          </div>
        </dl>
        <button className="btn btn-outline mt-3 w-full" onClick={() => void logout()}>
          Abmelden
        </button>
      </section>

      {/* Dein Profil */}
      <section className="card border border-base-300 bg-base-100 p-4 shadow-card">
        <h2 className="font-semibold">Dein Profil</h2>
        <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-lg bg-base-200 px-3 py-2">
            <dt className="text-xs text-base-content/50">Ziel</dt>
            <dd className="font-medium">{profile.goal}</dd>
          </div>
          <div className="rounded-lg bg-base-200 px-3 py-2">
            <dt className="text-xs text-base-content/50">Gewicht</dt>
            <dd className="font-medium">{profile.weight_kg} kg</dd>
          </div>
          <div className="rounded-lg bg-base-200 px-3 py-2">
            <dt className="text-xs text-base-content/50">Kalorienziel</dt>
            <dd className="font-medium">{profile.calorie_target_kcal} kcal</dd>
          </div>
          <div className="rounded-lg bg-base-200 px-3 py-2">
            <dt className="text-xs text-base-content/50">Makros P/C/F</dt>
            <dd className="font-medium">
              {profile.protein_g}/{profile.carbs_g}/{profile.fat_g} g
            </dd>
          </div>
        </dl>
      </section>

      {/* Körpergewicht */}
      <section className="card border border-base-300 bg-base-100 p-4 shadow-card">
        <h2 className="font-semibold">Körpergewicht</h2>
        <p className="mt-0.5 text-xs text-base-content/60">
          Täglich wiegen — der Verlauf zeigt die Entwicklung. Heutiges Gewicht übernimmt das Profil automatisch.
        </p>
        <div className="mt-3">
          <WeightTracker initialWeight={profile.weight_kg} onChanged={reloadProfile} />
        </div>
      </section>

      {/* Trainingstage wählen */}
      <section className="card border border-base-300 bg-base-100 p-4 shadow-card">
        <h2 className="font-semibold">Trainingstage</h2>
        <p className="mt-0.5 text-xs text-base-content/60">An welchen Wochentagen willst du trainieren?</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {WD_LABELS.map((label, wd) => {
            const active = selected.has(wd);
            return (
              <button
                key={label}
                className={`btn btn-sm rounded-full ${active ? 'btn-primary' : 'btn-outline'}`}
                aria-pressed={active}
                onClick={() => toggle(wd)}
              >
                {label}
              </button>
            );
          })}
        </div>
        <button
          className="btn btn-3d btn-primary mt-3 w-full"
          disabled={saving || selected.size === 0}
          onClick={() => void saveDays()}
        >
          {saving ? 'Speichere…' : 'Trainingstage speichern'}
        </button>

        {/* Verschiebungen */}
        {schedule && schedule.overrides.length > 0 && (
          <div className="mt-4">
            <h3 className="text-sm font-semibold">Verschobene Trainings</h3>
            <ul className="mt-1 space-y-1">
              {schedule.overrides.map((o) => (
                <li key={o.date} className="flex items-center justify-between rounded-lg bg-base-200 px-3 py-2 text-sm">
                  <span>
                    {o.date}: {o.weekday < 0 ? 'Ruhetag' : (schedule.days.find((d) => d.weekday === o.weekday)?.label ?? 'Training')}
                  </span>
                  <button
                    className="btn btn-ghost btn-xs text-error"
                    aria-label="Verschiebung aufheben"
                    onClick={async () => setSchedule(await api.deleteOverride(o.date))}
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Onboarding neu starten */}
      <section className="card border border-base-300 bg-base-100 p-4 shadow-card">
        <h2 className="font-semibold">Onboarding</h2>
        <p className="mt-1 text-sm text-base-content/60">
          Profil-Setup (Ziel, Alter, Größe, Gewicht, PAL) von vorne durchlaufen — deine bisherigen Logs bleiben erhalten.
        </p>
        <button className="btn btn-3d btn-outline btn-primary mt-3 w-full" onClick={() => void restartOnboarding()} disabled={resetting}>
          {resetting ? '…' : 'Onboarding neu starten'}
        </button>
      </section>

      {/* Backup nur für Entwickler (DB enthält alle Nutzerdaten) */}
      {user.isDeveloper && (
        <section className="card border border-base-300 bg-base-100 p-4 shadow-card">
          <h2 className="font-semibold">Backup</h2>
          <p className="mt-1 text-sm text-base-content/60">
            Sichert die komplette Datenbank (fitness.db) als Datei auf dein Gerät. Nur für Entwicklerzugänge freigeschaltet.
          </p>
          <a className="btn btn-3d btn-primary mt-3 w-full" href="/api/backup" download>
            Datenbank-Backup herunterladen
          </a>
        </section>
      )}

      {/* Rechtliches */}
      <section className="card border border-base-300 bg-base-100 p-4 shadow-card">
        <h2 className="font-semibold">Rechtliches</h2>
        <button className="btn btn-ghost btn-sm mt-1 justify-start px-0" onClick={onShowDatenschutz}>
          Datenschutzerklärung
        </button>
      </section>
    </div>
  );
}
