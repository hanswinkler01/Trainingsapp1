import { useEffect, useMemo, useState } from 'react';
import { ApiError, api, todayISO, type WeightEntry } from '../api';

/**
 * Gewichts-Tracker — tägliches Wiegen mit Verlauf.
 * - Eingabe: Datum (Default heute) + Gewicht; Speichern ist ein Upsert pro Tag
 *   (erneutes Speichern am selben Tag passt den Wert an).
 * - Verlauf: SVG-Linie (letzte 30 Einträge) + Liste der letzten Einträge mit Löschen.
 * - Wird für heute gespeichert, übernimmt der Server das Gewicht ins Profil
 *   (Kalorienziel/Makros werden neu gerechnet) — onChanged() lädt das Profil neu.
 */
export function WeightTracker({ initialWeight, onChanged }: { initialWeight: number; onChanged?: () => void }) {
  const [entries, setEntries] = useState<WeightEntry[]>([]);
  const [date, setDate] = useState(todayISO());
  const [weight, setWeight] = useState(String(initialWeight));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => api.getWeight().then((r) => setEntries(r.entries)).catch(console.error);
  useEffect(() => {
    load();
  }, []);

  const todayEntry = entries.find((e) => e.date === todayISO());
  const last = entries.length > 0 ? entries[entries.length - 1] : undefined;
  const delta = last && entries.length > 1 ? last.weight_kg - (entries[entries.length - 2]?.weight_kg ?? last.weight_kg) : null;

  // Chart über die letzten 30 Einträge
  const chart = useMemo(() => {
    const data = entries.slice(-30);
    if (data.length < 2) return null;
    const max = Math.max(...data.map((e) => e.weight_kg));
    const min = Math.min(...data.map((e) => e.weight_kg));
    const span = max - min || 1;
    const pts = data
      .map((e, i) => `${((i / (data.length - 1)) * 100).toFixed(1)},${(34 - ((e.weight_kg - min) / span) * 28).toFixed(1)}`)
      .join(' ');
    return { pts, min, max, first: data[0]?.date ?? '', last: data[data.length - 1]?.date ?? '' };
  }, [entries]);

  const save = async () => {
    const w = Number(weight);
    if (!Number.isFinite(w) || w <= 0) {
      setMsg('Bitte ein gültiges Gewicht eingeben.');
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      await api.saveWeight(w, date);
      await load();
      onChanged?.();
      setMsg(date === todayISO() ? 'Gewicht gespeichert — Profil aktualisiert.' : 'Eintrag gespeichert.');
    } catch (err) {
      setMsg(err instanceof ApiError ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (d: string) => {
    try {
      await api.deleteWeight(d);
      await load();
      onChanged?.();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Löschen fehlgeschlagen.');
    }
  };

  return (
    <div>
      <div className="flex items-end gap-2">
        <label className="block flex-1 text-sm">
          Datum
          <input type="date" className="input field-3d mt-1 w-full" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="block w-28 text-sm">
          Gewicht (kg)
          <input
            type="number"
            step="0.1"
            min="20"
            max="500"
            className="input field-3d mt-1 w-full"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
          />
        </label>
      </div>
      <button className="btn btn-3d btn-primary mt-3 w-full" onClick={() => void save()} disabled={saving || !weight}>
        {saving ? 'Speichere…' : todayEntry ? 'Gewicht für heute anpassen' : 'Gewicht eintragen'}
      </button>
      {msg && <p className="mt-2 text-sm text-base-content/60">{msg}</p>}

      {todayEntry && (
        <p className="mt-2 text-sm">
          Heute: <strong>{todayEntry.weight_kg} kg</strong>
          {delta != null && entries.length > 1 && (
            <span className={delta < 0 ? 'text-success' : delta > 0 ? 'text-warning' : 'text-base-content/60'}>
              {' '}
              ({delta > 0 ? '+' : ''}
              {delta.toFixed(1)} kg zum Vortag)
            </span>
          )}
        </p>
      )}

      {chart && (
        <div className="mt-3">
          <svg viewBox="0 0 100 38" className="h-24 w-full" preserveAspectRatio="none" aria-hidden="true">
            <polyline points={chart.pts} fill="none" stroke="var(--p)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div className="mt-1 flex justify-between text-[11px] text-base-content/50">
            <span>
              {chart.first} · {chart.min.toFixed(1)} kg
            </span>
            <span>
              {chart.last} · {chart.max.toFixed(1)} kg
            </span>
          </div>
        </div>
      )}

      {entries.length > 0 && (
        <ul className="mt-3 max-h-44 space-y-1 overflow-y-auto">
          {[...entries].reverse().slice(0, 10).map((e) => (
            <li key={e.date} className="flex items-center justify-between rounded-lg bg-base-200 px-3 py-1.5 text-sm">
              <span className="text-base-content/70">{e.date}</span>
              <span className="flex items-center gap-2">
                <strong>{e.weight_kg} kg</strong>
                <button className="btn btn-ghost btn-xs text-error" aria-label={`Eintrag ${e.date} löschen`} onClick={() => void remove(e.date)}>
                  ✕
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
