import { useEffect, useState } from 'react';
import { api, todayISO, type NutritionSummary, type ProfileRow } from '../api';
import { ProgressBar } from './ProgressBar';
import { IconMeal } from './icons';

/**
 * Ernährungs-Tracker — Schnelleingabe für Mahlzeiten (Name, kcal, Protein, Carbs, Fett)
 * plus Produktsuche über die kostenlose Open Food Facts API (pro 100 g, live auf
 * die gewählte Portion umgerechnet). Tages-Summary mit Fortschrittsbalken oben.
 */

interface OffProduct {
  code: string;
  product_name?: string;
  brands?: string;
  nutriments?: Record<string, number | undefined>;
}

const MEALS = ['Frühstück', 'Mittagessen', 'Abendessen', 'Snack'];

export function NutritionTracker({ profile }: { profile: ProfileRow }) {
  const [summary, setSummary] = useState<NutritionSummary | null>(null);
  // Schnelleingabe
  const [meal, setMeal] = useState<string>(MEALS[0] ?? 'Frühstück');
  const [name, setName] = useState('');
  const [portion, setPortion] = useState(100); // Gramm — skaliert OFF-Werte (pro 100 g)
  const [per100, setPer100] = useState({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
  // Open Food Facts
  const [query, setQuery] = useState('');
  const [offResults, setOffResults] = useState<OffProduct[]>([]);
  const [offLoading, setOffLoading] = useState(false);

  const refresh = () => api.getNutritionSummary(todayISO()).then(setSummary).catch(console.error);
  useEffect(() => {
    refresh();
  }, []);

  // Live-Werte: Portion × (Wert pro 100 g) / 100
  const values = {
    kcal: Math.round((per100.kcal * portion) / 100),
    protein: Math.round(((per100.protein * portion) / 100) * 10) / 10,
    carbs: Math.round(((per100.carbs * portion) / 100) * 10) / 10,
    fat: Math.round(((per100.fat * portion) / 100) * 10) / 10,
  };

  const save = async () => {
    if (!name.trim() || values.kcal <= 0) return;
    await api.addNutritionLog({
      date: todayISO(),
      meal,
      name: name.trim(),
      kcal: values.kcal,
      protein_g: values.protein,
      carbs_g: values.carbs,
      fat_g: values.fat,
    });
    setName('');
    setPer100({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
    refresh();
  };

  // Open Food Facts: kostenlose API, Suche per Produktname
  const searchOff = async () => {
    if (!query.trim()) return;
    setOffLoading(true);
    try {
      const url = `https://world.openfoodfacts.org/api/v2/search?search_terms=${encodeURIComponent(query)}&fields=code,product_name,brands,nutriments&page_size=8`;
      const res = await fetch(url);
      const data = (await res.json()) as { products?: OffProduct[] };
      setOffResults(data.products ?? []);
    } catch (err) {
      console.error('Open Food Facts nicht erreichbar', err);
      setOffResults([]);
    } finally {
      setOffLoading(false);
    }
  };

  // Produkt übernehmen: Name + Nährwerte pro 100 g in das Formular laden
  const pickProduct = (p: OffProduct) => {
    const n = p.nutriments ?? {};
    const kcal100 = n['energy-kcal_100g'] ?? (n['energy-kj_100g'] ? n['energy-kj_100g'] / 4.184 : 0);
    setName(p.product_name ?? p.brands ?? p.code);
    setPer100({
      kcal: Math.round(kcal100 || 0),
      protein: Math.round((n['proteins_100g'] ?? 0) * 10) / 10,
      carbs: Math.round((n['carbohydrates_100g'] ?? 0) * 10) / 10,
      fat: Math.round((n['fat_100g'] ?? 0) * 10) / 10,
    });
    setPortion(100);
    setOffResults([]);
    setQuery('');
  };

  const goals = summary?.goals;
  const consumed = summary?.consumed ?? { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };

  return (
    <div className="space-y-4">
      <header>
        <p className="eyebrow">Ernährung</p>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <IconMeal size={22} /> Tracker
        </h1>
      </header>

      {/* Tages-Summary */}
      {goals && (
        <section className="card bg-base-100 border border-base-300 shadow-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Heute</h2>
            <span className="badge badge-soft font-mono">
              {summary?.remaining ? `${Math.round(summary.remaining.kcal)} kcal übrig` : ''}
            </span>
          </div>
          <ProgressBar label="Kalorien" consumed={consumed.kcal} goal={goals.kcal} unit="kcal" />
          <ProgressBar label="Protein" consumed={consumed.proteinG} goal={goals.proteinG} unit="g" />
          <ProgressBar label="Carbs" consumed={consumed.carbsG} goal={goals.carbsG} unit="g" />
          <ProgressBar label="Fett" consumed={consumed.fatG} goal={goals.fatG} unit="g" />
        </section>
      )}

      {/* Open Food Facts Suche */}
      <section className="card bg-base-100 border border-base-300 shadow-card p-4 space-y-2">
        <h2 className="font-semibold">Produkt suchen (Open Food Facts)</h2>
        <div className="flex gap-2">
          <input
            className="input field-3d min-w-0 flex-1"
            placeholder="z. B. Haferflocken, Skyr …"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void searchOff()}
          />
          <button className="btn btn-3d btn-primary shrink-0" onClick={() => void searchOff()} disabled={offLoading}>
            {offLoading ? '…' : 'Suchen'}
          </button>
        </div>
        {offResults.length > 0 && (
          <ul className="divide-y divide-base-300 rounded-lg border border-base-300">
            {offResults.map((p) => (
              <li key={p.code}>
                <button className="w-full px-3 py-2 text-left hover:bg-base-200" onClick={() => pickProduct(p)}>
                  <span className="block truncate text-sm font-medium">{p.product_name ?? p.code}</span>
                  <span className="text-xs text-base-content/60">
                    {p.brands ?? ''} · {Math.round(p.nutriments?.['energy-kcal_100g'] ?? 0)} kcal/100g
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Schnelleingabe */}
      <section className="card bg-base-100 border border-base-300 shadow-card p-4 space-y-2">
        <h2 className="font-semibold">Schnelleingabe</h2>
        <div className="flex gap-2">
          <select className="select field-3d shrink-0" value={meal} onChange={(e) => setMeal(e.target.value)} aria-label="Mahlzeit">
            {MEALS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <input
            className="input field-3d min-w-0 flex-1"
            placeholder="Name (z. B. Hähnchen mit Reis)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-5 gap-2 text-xs">
          <label className="block">
            Portion g
            <input
              type="number"
              className="input input-sm field-3d mt-0.5 w-full"
              value={portion}
              onChange={(e) => setPortion(Number(e.target.value) || 0)}
            />
          </label>
          {(
            [
              ['kcal', values.kcal],
              ['Protein', values.protein],
              ['Carbs', values.carbs],
              ['Fett', values.fat],
            ] as const
          ).map(([label, v]) => (
            <div key={label} className="rounded-lg bg-base-200 px-2 py-1.5">
              <p className="text-base-content/50">{label}</p>
              <p className="font-mono text-sm">{v}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-base-content/50">Werte = Portion × Nährwert pro 100 g (live).</p>
        <button className="btn btn-3d btn-primary w-full" onClick={() => void save()} disabled={!name.trim() || values.kcal <= 0}>
          Mahlzeit buchen
        </button>
      </section>

      {/* Heutige Einträge */}
      <section className="card bg-base-100 border border-base-300 shadow-card p-4">
        <h2 className="font-semibold">Heute gebucht</h2>
        <ul className="mt-2 space-y-1.5">
          {summary?.entries.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2 rounded-lg bg-base-200 px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{e.meal} — {e.name ?? ''}</p>
                <p className="font-mono text-xs text-base-content/60">
                  {Math.round(e.kcal)} kcal · P {Math.round(e.protein_g)} · C {Math.round(e.carbs_g)} · F {Math.round(e.fat_g)}
                </p>
              </div>
              <button
                className="btn btn-ghost btn-sm text-error"
                aria-label="Eintrag löschen"
                onClick={async () => {
                  await api.deleteNutritionLog(e.id);
                  refresh();
                }}
              >
                ✕
              </button>
            </li>
          ))}
          {summary?.entries.length === 0 && <li className="text-sm text-base-content/60">Noch nichts gebucht.</li>}
        </ul>
      </section>
    </div>
  );
}
