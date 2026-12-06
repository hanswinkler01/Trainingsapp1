import { useEffect, useState } from 'react';
import { api, type ProfileRow, type ScheduleInfo } from '../api';
import { IconUser } from './icons';

/**
 * Einstellungen — Profil-Übersicht, Trainingstage (Mo–So wählbar), Verschiebungen
 * (mit Zurücksetzen), Datenbank-Backup und Logout.
 */

const WD_LABELS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

export function Settings({ profile, onLoggedOut }: { profile: ProfileRow; onLoggedOut: () => void }) {
  const [schedule, setSchedule] = useState<ScheduleInfo | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);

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
    await api.logout();
    onLoggedOut();
  };

  return (
    <div className="space-y-4">
      <header>
        <p className="eyebrow">Einstellungen</p>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <IconUser size={22} /> Profil
        </h1>
      </header>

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

      <section className="card border border-base-300 bg-base-100 p-4 shadow-card">
        <h2 className="font-semibold">Backup</h2>
        <p className="mt-1 text-sm text-base-content/60">
          Sichert die komplette Datenbank (fitness.db) als Datei auf dein Gerät.
        </p>
        <a className="btn btn-3d btn-primary mt-3 w-full" href="/api/backup" download>
          Datenbank-Backup herunterladen
        </a>
      </section>

      <section className="card border border-base-300 bg-base-100 p-4 shadow-card">
        <button className="btn btn-outline w-full" onClick={() => void logout()}>
          Abmelden
        </button>
      </section>
    </div>
  );
}
