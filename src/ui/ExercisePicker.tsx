import { useMemo, useState } from 'react';
import type { ExerciseRow } from '../api';
import { IconDumbbell } from './icons';

/**
 * ExercisePicker — Bottom-Sheet zum Übungswechsel (⇄), orientiert an gängigen
 * Fitness-Apps: Suche + Kategorie-Chips (filtern client-seitig, keine Requests),
 * Liste mit Icon-Tile, Muskelgruppen-Label, Name und Equipment-Badge.
 * Auswahl wird sofort übernommen (onSelect).
 */

export const EQUIPMENT_LABELS: Record<string, string> = {
  barbell: 'Langhantel',
  dumbbell: 'Kurzhanteln',
  machine: 'Maschine',
  cable: 'Kabelzug',
  bodyweight: 'Körpergewicht',
};

export const MUSCLE_LABELS: Record<string, string> = {
  chest: 'Brust',
  back: 'Rücken',
  legs: 'Beine',
  shoulders: 'Schultern',
  arms: 'Arme',
  core: 'Rumpf',
};

const MUSCLE_TILE: Record<string, string> = {
  chest: 'bg-rose-500/20 text-rose-300',
  back: 'bg-sky-500/20 text-sky-300',
  legs: 'bg-amber-500/20 text-amber-300',
  shoulders: 'bg-violet-500/20 text-violet-300',
  arms: 'bg-orange-500/20 text-orange-300',
  core: 'bg-emerald-500/20 text-emerald-300',
};

/** Icon-Tile pro Übung — Farbe nach Muskelgruppe (Platzhalter für Übungs-Illustration). */
export function ExerciseTile({ muscleGroup }: { muscleGroup: string }) {
  return (
    <span
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${MUSCLE_TILE[muscleGroup] ?? 'bg-base-300 text-base-content/60'}`}
      aria-hidden
    >
      <IconDumbbell size={18} />
    </span>
  );
}

type Cat = 'all' | 'compound' | 'isolation';

export function ExercisePicker({
  title,
  items,
  loading,
  onSelect,
  onClose,
}: {
  title: string;
  items: ExerciseRow[];
  loading: boolean;
  onSelect: (ex: ExerciseRow) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Cat>('all');

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((a) => {
      if (cat !== 'all' && a.category !== cat) return false;
      if (!needle) return true;
      return (
        a.name.toLowerCase().includes(needle) ||
        (MUSCLE_LABELS[a.muscle_group] ?? a.muscle_group).toLowerCase().includes(needle) ||
        (EQUIPMENT_LABELS[a.equipment] ?? a.equipment).toLowerCase().includes(needle)
      );
    });
  }, [items, q, cat]);

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button className="absolute inset-0 bg-black/60" aria-label="Schließen" onClick={onClose} />
      <div className="relative flex max-h-[78vh] flex-col rounded-t-2xl border border-base-300 bg-base-100 p-4 shadow-card">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-semibold">{title}</h2>
          <button className="btn btn-ghost btn-sm btn-circle" aria-label="Picker schließen" onClick={onClose}>
            ✕
          </button>
        </div>
        <input
          type="search"
          className="input input-sm field-3d w-full"
          placeholder="Übung suchen…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Übungen durchsuchen"
        />
        <div className="mt-2 flex gap-2">
          {(
            [
              ['all', 'Alle'],
              ['compound', 'Grundübungen'],
              ['isolation', 'Isolation'],
            ] as [Cat, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              className={`btn btn-sm ${cat === value ? 'btn-primary' : 'btn-outline'}`}
              aria-pressed={cat === value}
              onClick={() => setCat(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <ul className="mt-3 flex-1 space-y-1.5 overflow-y-auto pr-1">
          {loading && <li className="px-1 py-2 text-sm text-base-content/50">lade Alternativen…</li>}
          {!loading && filtered.length === 0 && <li className="px-1 py-2 text-sm text-base-content/50">Keine passenden Übungen gefunden.</li>}
          {filtered.map((a) => (
            <li key={a.id}>
              <button
                className="flex w-full items-center gap-3 rounded-lg border border-base-300 bg-base-200 px-3 py-2 text-left hover:border-primary/50"
                onClick={() => onSelect(a)}
              >
                <ExerciseTile muscleGroup={a.muscle_group} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] uppercase tracking-wider text-base-content/50">
                    {MUSCLE_LABELS[a.muscle_group] ?? a.muscle_group}
                  </span>
                  <span className="block truncate text-sm font-medium">{a.name}</span>
                </span>
                <span className="badge badge-soft badge-xs font-mono">{EQUIPMENT_LABELS[a.equipment] ?? a.equipment}</span>
                {a.category === 'compound' && <span className="badge badge-soft badge-xs">Grundübung</span>}
                <span className="text-base-content/40">⇄</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
