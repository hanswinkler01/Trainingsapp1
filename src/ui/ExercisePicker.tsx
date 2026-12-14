import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type ExerciseRow } from '../api';
import { IconDumbbell } from './icons';
import { Btn, Input3d, Select3d } from './components';

/**
 * ExercisePicker — Bottom-Sheet zum Übungswechsel (⇄), orientiert an gängigen
 * Fitness-Apps: Suche + Kategorie-Chips (filtern client-seitig, keine Requests),
 * Liste mit Icon-Tile, Muskelgruppen-Label, Name und Equipment-Badge.
 * Auswahl wird sofort übernommen (onSelect).
 * V2a: mit `allowCreate` zusätzlich Online-Suche (de.wikipedia.org, füllt Namens-Vorschläge)
 * und ein Formular zum Anlegen eigener Übungen (POST /api/exercises) — die landen
 * automatisch im Plan-Pool und bei den Austauschübungen.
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

/** Icon-Tile pro Übung — einheitlich Primary-Tint (Design-System: keine Fremdfarben pro Muskelgruppe). */
export function ExerciseTile({ muscleGroup }: { muscleGroup: string }) {
  void muscleGroup; // Kachel ist bewusst einheitlich — Muskelgruppe steht als Text daneben
  return (
    <span
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-btn bg-primary/10 text-primary"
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
  allowCreate = false,
  onCreated,
}: {
  title: string;
  items: ExerciseRow[];
  loading: boolean;
  onSelect: (ex: ExerciseRow) => void;
  onClose: () => void;
  /** V2a: eigene Übung anlegen (mit Online-Suche) erlauben */
  allowCreate?: boolean;
  onCreated?: (ex: ExerciseRow) => void;
}) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Cat>('all');
  // V2a Create-Formular
  const [newName, setNewName] = useState('');
  const [newMuscle, setNewMuscle] = useState('chest');
  const [newMuscle2, setNewMuscle2] = useState('');
  const [newEquip, setNewEquip] = useState('dumbbell');
  const [newCat, setNewCat] = useState<'compound' | 'isolation'>('isolation');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [createMsg, setCreateMsg] = useState('');
  const [createOpen, setCreateOpen] = useState(false); // Anlege-Formular eingeklappt, bis es gebraucht wird
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // V2a: Online-Suche (de.wikipedia.org) liefert Namens-Vorschläge fürs datalist
  useEffect(() => {
    if (!allowCreate) return;
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const needle = newName.trim();
    if (needle.length < 3) {
      setSuggestions([]);
      return;
    }
    searchTimer.current = setTimeout(() => {
      api.searchExercises(needle).then((r) => setSuggestions(r.results)).catch(() => setSuggestions([]));
    }, 350);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [newName, allowCreate]);

  const createExercise = async () => {
    setCreating(true);
    setCreateMsg('');
    try {
      const r = await api.createExercise({
        name: newName.trim(),
        muscle_group: newMuscle,
        muscle_secondary: newMuscle2 === '' ? null : newMuscle2,
        equipment: newEquip,
        category: newCat,
        cue: '',
      });
      onCreated?.(r.exercise);
      setNewName('');
      setCreateMsg(`„${r.exercise.name}“ angelegt — ist jetzt in Plan & Tausch verfügbar.`);
    } catch (e) {
      setCreateMsg(e instanceof Error ? e.message : 'Anlegen fehlgeschlagen');
    } finally {
      setCreating(false);
    }
  };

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
      <div className="relative flex max-h-[94dvh] flex-col rounded-t-2xl border border-base-300 bg-base-100 p-4 shadow-card">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-semibold">{title}</h2>
          <Btn variant="ghost" size="sm" circle aria-label="Picker schließen" onClick={onClose}>
            ✕
          </Btn>
        </div>
        <Input3d
          type="search"
          className="input-sm w-full"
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
            <Btn
              key={value}
              size="sm"
              variant={cat === value ? 'primary' : 'outline'}
              aria-pressed={cat === value}
              onClick={() => setCat(value)}
            >
              {label}
            </Btn>
          ))}
        </div>
        <ul className="mt-3 flex-1 space-y-1.5 overflow-y-auto pr-1">
          {loading && <li className="px-1 py-2 text-sm text-base-content/50">lade Alternativen…</li>}
          {!loading && filtered.length === 0 && <li className="px-1 py-2 text-sm text-base-content/50">Keine passenden Übungen gefunden.</li>}
          {filtered.map((a) => (
            <li key={a.id}>
              <button
                className="flex w-full items-start gap-3 rounded-btn border border-base-300 bg-base-200 px-3 py-2 text-left hover:border-primary/50"
                onClick={() => onSelect(a)}
              >
                <ExerciseTile muscleGroup={a.muscle_group} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs uppercase tracking-[0.14em] text-base-content/50">
                    <span>
                      {MUSCLE_LABELS[a.muscle_group] ?? a.muscle_group}
                      {a.muscle_secondary ? ` · ${MUSCLE_LABELS[a.muscle_secondary] ?? a.muscle_secondary}` : ''}
                    </span>
                    <span className="badge badge-soft badge-xs font-mono">{EQUIPMENT_LABELS[a.equipment] ?? a.equipment}</span>
                    {a.category === 'compound' && <span className="badge badge-soft badge-xs">Grundübung</span>}
                  </span>
                  {/* Name vollständig lesbar — bricht bei langen Namen um statt abzuschneiden */}
                  <span className="mt-0.5 block hyphens-auto break-words text-sm font-medium leading-snug">{a.name}</span>
                </span>
                <span className="shrink-0 pt-1 text-base-content/40">⇄</span>
              </button>
            </li>
          ))}
        </ul>

        {/* V2a: eigene Übung anlegen (Online-Vorschläge via de.wikipedia.org) — eingeklappt, bis es gebraucht wird */}
        {allowCreate && (
          <div className="mt-3 shrink-0 border-t border-base-300 pt-2">
            <Btn variant="ghost" size="xs" className="px-0 text-base-content/70" aria-expanded={createOpen} onClick={() => setCreateOpen((v) => !v)}>
              {createOpen ? '▼' : '▶'} Übung nicht dabei? Eigene anlegen…
            </Btn>
            {createOpen && (
              <div className="pt-2">
                <Input3d
                  type="text"
                  list="exercise-suggestions"
                  className="input-sm w-full"
                  placeholder="Name der Übung… (Vorschläge erscheinen beim Tippen)"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  aria-label="Name der neuen Übung"
                />
                <datalist id="exercise-suggestions">
                  {suggestions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Select3d className="select-sm" value={newMuscle} onChange={(e) => setNewMuscle(e.target.value)} aria-label="Muskelgruppe">
                    {Object.entries(MUSCLE_LABELS).map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </Select3d>
                  <Select3d className="select-sm" value={newMuscle2} onChange={(e) => setNewMuscle2(e.target.value)} aria-label="Sekundäre Muskelgruppe (optional)">
                    <option value="">Sekundär: keine</option>
                    {Object.entries(MUSCLE_LABELS).map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </Select3d>
                  <Select3d className="select-sm" value={newEquip} onChange={(e) => setNewEquip(e.target.value)} aria-label="Equipment">
                    {Object.entries(EQUIPMENT_LABELS).map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </Select3d>
                  <Select3d className="select-sm" value={newCat} onChange={(e) => setNewCat(e.target.value as 'compound' | 'isolation')} aria-label="Kategorie">
                    <option value="isolation">Isolation</option>
                    <option value="compound">Grundübung</option>
                  </Select3d>
                </div>
                <Btn variant="outline" size="sm" className="mt-2 w-full" disabled={creating || newName.trim().length < 3} onClick={() => void createExercise()}>
                  {creating ? 'Anlegen…' : 'Übung anlegen (kommt in Plan & Tausch)'}
                </Btn>
                {createMsg && <p className="mt-1 text-xs text-base-content/60">{createMsg}</p>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
