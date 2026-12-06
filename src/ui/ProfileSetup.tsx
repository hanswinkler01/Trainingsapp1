import { useState } from 'react';
import { api, type ProfileRow } from '../api';
import { CFG } from '../../shared/config';

/**
 * Profil-Setup — wird angezeigt, solange noch kein user_profile in der DB existiert.
 * Beim Speichern berechnet der Server Kalorienziel + Makros automatisch (algorithm.js, N2/N8).
 */
const GOALS = [
  ['muscle', 'Muskelaufbau'],
  ['fat_loss', 'Körperfett verlieren'],
  ['maintenance', 'Halten'],
  ['recomp', 'Recomposition'],
  ['general', 'Allgemein fit'],
] as const;

const PAL_LABELS: Record<string, string> = {
  '1.2': '1,2 — sitzend',
  '1.375': '1,375 — leicht aktiv',
  '1.55': '1,55 — moderat aktiv',
  '1.725': '1,725 — sehr aktiv',
  '1.9': '1,9 — extrem aktiv',
};

export function ProfileSetup({ onSaved }: { onSaved: (p: ProfileRow) => void }) {
  const [form, setForm] = useState({
    goal: 'muscle',
    sex: 'm',
    age: 30,
    height_cm: 180,
    weight_kg: 80,
    body_fat_pct: '',
    pal: '1.55',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (key: string, value: string | number) => setForm((f) => ({ ...f, [key]: value }));

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const { profile } = await api.saveProfile({
        goal: form.goal,
        sex: form.sex,
        age: Number(form.age),
        height_cm: Number(form.height_cm),
        weight_kg: Number(form.weight_kg),
        body_fat_pct: form.body_fat_pct === '' ? null : Number(form.body_fat_pct),
        pal: Number(form.pal),
        mesoCycleIndex: 1, // ab erstem Mesozyklus greift Ziel-Defizit/Überschuss (N2)
      });
      onSaved(profile);
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-8">
      <header>
        <p className="eyebrow">Profil</p>
        <h1 className="text-2xl font-bold">Willkommen</h1>
        <p className="text-sm text-base-content/60">Ziele und Kalorien werden automatisch berechnet.</p>
      </header>
      <section className="card bg-base-100 border border-base-300 shadow-card p-4 space-y-3">
        <label className="block text-sm">
          Ziel im kommenden Zyklus
          <select className="select field-3d mt-1 w-full" value={form.goal} onChange={(e) => set('goal', e.target.value)}>
            {GOALS.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-base-content/50">
            Wird automatisch auf Kalorienziel &amp; Makros übertragen (Überschuss/Defizit je Ziel, N2).
          </span>
        </label>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <label className="block">
            Geschlecht
            <select className="select field-3d mt-1 w-full" value={form.sex} onChange={(e) => set('sex', e.target.value)}>
              <option value="m">männlich</option>
              <option value="w">weiblich</option>
            </select>
          </label>
          <label className="block">
            Alter
            <input type="number" className="input field-3d mt-1 w-full" value={form.age} onChange={(e) => set('age', Number(e.target.value))} />
          </label>
          <label className="block">
            Größe (cm)
            <input type="number" className="input field-3d mt-1 w-full" value={form.height_cm} onChange={(e) => set('height_cm', Number(e.target.value))} />
          </label>
          <label className="block">
            Gewicht (kg)
            <input type="number" step="0.1" className="input field-3d mt-1 w-full" value={form.weight_kg} onChange={(e) => set('weight_kg', Number(e.target.value))} />
          </label>
          <label className="block">
            Körperfett (%) — optional
            <input type="number" step="0.5" className="input field-3d mt-1 w-full" value={form.body_fat_pct} onChange={(e) => set('body_fat_pct', e.target.value)} />
          </label>
          <label className="block">
            Aktivität (PAL)
            <select className="select field-3d mt-1 w-full" value={form.pal} onChange={(e) => set('pal', e.target.value)}>
              {CFG.NUTRITION.PAL_LEVELS.map((p) => (
                <option key={p} value={p}>
                  {PAL_LABELS[String(p)] ?? String(p)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && <p className="text-sm text-error">{error}</p>}
        <button className="btn btn-3d btn-primary w-full" onClick={() => void save()} disabled={saving}>
          {saving ? 'Berechne Ziele…' : 'Profil speichern'}
        </button>
      </section>
    </div>
  );
}
