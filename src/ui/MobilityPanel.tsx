import { useEffect, useMemo, useState } from 'react';
import { api, todayISO, type AdaptationStatus, type ExerciseRow, type MobilityLogRow, type WorkoutEntry } from '../api';
import { ExercisePicker } from './ExercisePicker';
import { IconX } from './icons';
import { Card, Btn, Btn3d, Chip3d, Input3d } from './components';

/**
 * MobilityPanel — V2a-Tab „Mobility“ (im Workout-Tab):
 * - Vorschlag: die geplante Mobility-Einheit heute (aus dem Plan, split-gesteuert
 *   gewählt, dauer_min inkl. Wochen-Anpassung)
 * - Auswahl: über den ExercisePicker jede Mobility-Übung aus der Datenbank wählbar
 *   (⇄ in der Session geht dank kategorie-Filter ebenfalls nur auf Mobility-Übungen)
 * - Logging: Dauer + Muskelkater 0–3 → mobility_logs (Load = dauer_min × 2 in dailyLoads);
 *   Kater wird als body_metrics.muskelkater des Tages gespiegelt (Deload-Regel Kater-Ø > 2)
 */

const KATER_LABELS = ['keiner', 'leicht', 'mittel', 'stark'];

const MUSCLE_LABELS: Record<string, string> = {
  chest: 'Brust',
  back: 'Rücken',
  legs: 'Beine',
  shoulders: 'Schultern',
  arms: 'Arme',
  core: 'Core',
  cardio: 'Cardio',
};

export function MobilityPanel() {
  const [plan, setPlan] = useState<WorkoutEntry[]>([]);
  const [pool, setPool] = useState<ExerciseRow[]>([]);
  const [entries, setEntries] = useState<MobilityLogRow[]>([]);
  const [status, setStatus] = useState<AdaptationStatus | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [dauer, setDauer] = useState('10');
  const [kater, setKater] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    api.getTodayWorkout().then((r) => setPlan(r.exercises.filter((e) => e.kategorie === 'mobility'))).catch(console.error);
    api.getExercises().then((r) => setPool(r.exercises.filter((e) => e.kategorie === 'mobility'))).catch(console.error);
    api.getMobility().then((r) => setEntries(r.entries)).catch(console.error);
    api.getAdaptationStatus().then(setStatus).catch(console.error);
  };

  useEffect(() => {
    load();
  }, []);

  // Geplante Einheit heute = Vorschlag
  const todayMobility = plan.find((e) => e.dauer_min != null) ?? plan[0] ?? null;

  // Auswahl: Default = Vorschlag, sonst erste Übung aus dem Pool
  const selected = useMemo(() => {
    if (selectedId) return pool.find((e) => e.id === selectedId) ?? null;
    if (todayMobility) return pool.find((e) => e.id === todayMobility.id) ?? null;
    return pool[0] ?? null;
  }, [selectedId, pool, todayMobility]);

  // Formular mit der geplanten Dauer vorbefüllen
  useEffect(() => {
    if (todayMobility?.dauer_min != null) setDauer(String(todayMobility.dauer_min));
  }, [todayMobility?.id, todayMobility?.dauer_min]);

  const save = async () => {
    setSaving(true);
    setMsg('');
    try {
      const d = Math.max(1, Math.round(Number(dauer) || 0));
      await api.addMobility({ date: todayISO(), exercise_id: selected?.id ?? null, dauer_min: d, kater });
      setMsg(
        `Mobility geloggt: ${selected?.name ?? 'Freie Session'} · ${d} min (Load ${(d * 2).toFixed(0)})${kater != null ? ` · Kater ${kater}/3 (${KATER_LABELS[kater]})` : ''}`,
      );
      setKater(null);
      load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Speichern fehlgeschlagen');
    } finally {
      setSaving(false);
    }
  };

  const del = async (id: number) => {
    try {
      await api.deleteMobility(id);
      load();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-4">
      {/* Vorschlag: geplante Mobility-Einheit heute */}
      <Card compact className="border-accent/40">
        <div className="flex items-center justify-between">
          <p className="eyebrow">Mobility heute</p>
          {todayMobility && <span className="badge badge-soft badge-accent badge-xs">Vorschlag</span>}
        </div>
        {todayMobility ? (
          <>
            <h2 className="font-semibold">{todayMobility.name}</h2>
            <p className="mt-0.5 text-xs text-base-content/60">
              Geplant: {todayMobility.dauer_min ?? '?'} min · 3×/Woche à 10–15 min · {MUSCLE_LABELS[todayMobility.muscle_group] ?? todayMobility.muscle_group}
            </p>
            <p className="mt-0.5 text-xs text-base-content/50">{todayMobility.cue}</p>
          </>
        ) : (
          <p className="text-sm text-base-content/60">Heute ist keine Mobility-Einheit geplant (3×/Woche) — unten kannst du trotzdem eine wählen und loggen.</p>
        )}
      </Card>

      {/* Auswahl: jede Mobility-Übung aus der Datenbank */}
      <Card compact className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Übung wählen</h2>
          <span className="badge badge-soft font-mono badge-xs">{pool.length} Übungen</span>
        </div>
        {selected ? (
          <div className="rounded-btn border border-base-300 bg-base-200 p-3">
            <p className="text-xs uppercase tracking-[0.14em] text-base-content/50">{MUSCLE_LABELS[selected.muscle_group] ?? selected.muscle_group}</p>
            <p className="font-semibold">{selected.name}</p>
            <p className="mt-0.5 text-xs text-base-content/50">{selected.cue}</p>
            {selected.target_reps && <p className="mt-0.5 text-xs font-mono text-base-content/50">Ziel: {selected.target_reps}</p>}
          </div>
        ) : (
          <p className="text-sm text-base-content/50">Lade Übungen…</p>
        )}
        <Btn variant="outline" size="sm" className="w-full" onClick={() => setPickerOpen(true)} disabled={pool.length === 0}>
          Andere Mobility-Übung wählen…
        </Btn>
      </Card>

      {/* Logging: Dauer + Kater 0–3 */}
      <Card compact className="space-y-3">
        <h2 className="font-semibold">Mobility loggen</h2>
        <label className="block">
          <span className="text-xs text-base-content/60">Dauer (min)</span>
          <Input3d
            type="number"
            inputMode="numeric"
            min={1}
            max={600}
            className="mt-1 w-full no-spinner"
            value={dauer}
            onChange={(e) => setDauer(e.target.value)}
          />
        </label>
        <div>
          <span className="text-xs text-base-content/60">Muskelkater danach</span>
          <div className="mt-1 flex gap-1">
            {[0, 1, 2, 3].map((k) => (
              <Chip3d
                key={k}
                pressed={kater === k}
                className="flex-1 px-1 py-1.5 text-xs"
                onClick={() => setKater(k)}
                title={KATER_LABELS[k]}
              >
                {k}
              </Chip3d>
            ))}
          </div>
        </div>
        <Btn3d variant="accent" className="w-full" onClick={() => void save()} disabled={saving || dauer === '' || !selected}>
          {saving ? 'Speichern…' : 'Session speichern'}
        </Btn3d>
        {msg && <p className="text-xs text-base-content/70">{msg}</p>}
      </Card>

      {/* 7-Tage-Übersicht */}
      {status && status.mobility7d.sessions > 0 && (
        <Card compact>
          <p className="text-xs text-base-content/50">Letzte 7 Tage</p>
          <p className="font-mono text-sm font-bold">
            {status.mobility7d.sessions} Sessions · {status.mobility7d.min} min · Load {status.mobility7d.load}
          </p>
        </Card>
      )}

      {/* Verlauf */}
      <Card compact>
        <h2 className="font-semibold">Verlauf</h2>
        {entries.length === 0 ? (
          <p className="mt-1 text-sm text-base-content/50">Noch keine Mobility-Sessions geloggt.</p>
        ) : (
          <ul className="mt-2 divide-y divide-base-300">
            {entries.slice(0, 10).map((m) => (
              <li key={m.id} className="flex items-center gap-2 py-1.5 text-sm">
                <span className="w-20 font-mono text-xs text-base-content/50">{m.date}</span>
                <span className="truncate">{m.exercise_name ?? 'Mobility'}</span>
                <span className="font-mono">{Math.round(m.dauer_min)} min</span>
                {m.kater != null && <span className="badge badge-soft badge-accent badge-xs">Kater {m.kater}/3</span>}
                <span className="flex-1" />
                <Btn variant="ghost" size="xs" aria-label="Session löschen" onClick={() => void del(m.id)}>
                  <IconX size={13} />
                </Btn>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Übungs-Auswahl als Bottom-Sheet */}
      {pickerOpen && (
        <ExercisePicker
          title="Mobility-Übung wählen"
          items={pool}
          loading={false}
          onSelect={(ex) => {
            setSelectedId(ex.id);
            setPickerOpen(false);
          }}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}
