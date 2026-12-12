import { useEffect, useMemo, useState } from 'react';
import { api, todayISO, type AdaptationStatus, type CardioLogRow, type WorkoutEntry } from '../api';
import { CFG } from '../../shared/config';
import { trimpLoad } from '../../shared/algorithm.js';
import { IconCheck, IconX } from './icons';
import { Card, Btn, Btn3d, Chip3d, Input3d } from './components';

/**
 * CardioPanel — V2a-Tab „Cardio": geplante Cardio-Einheit heute (aus dem Plan, dauer_min/hf_ziel
 * inkl. Wochen-Anpassung) + manuelles Logging (Dauer + Ø HF + Gefühl 1–5) → cardio_logs,
 * fließt als TRIMP in den ACWR. Plus Verlauf der letzten Sessions (löschen möglich).
 * HF-Ziel = Zone 2 (60–70 % HFmax aus dem Profil).
 */

const GEFUEHL_LABELS: Record<number, string> = { 1: 'schlecht', 2: 'mau', 3: 'ok', 4: 'gut', 5: 'top' };

export function CardioPanel() {
  const [plan, setPlan] = useState<WorkoutEntry[]>([]);
  const [entries, setEntries] = useState<CardioLogRow[]>([]);
  const [status, setStatus] = useState<AdaptationStatus | null>(null);
  const [dauer, setDauer] = useState('30');
  const [hf, setHf] = useState('');
  const [gefuehl, setGefuehl] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    api.getTodayWorkout().then((r) => setPlan(r.exercises.filter((e) => e.kategorie === 'cardio'))).catch(console.error);
    api.getCardio().then((r) => setEntries(r.entries)).catch(console.error);
    api.getAdaptationStatus().then(setStatus).catch(console.error);
  };

  useEffect(() => {
    load();
  }, []);

  const todayCardio = plan[0] ?? null;

  // Formular mit der geplanten Einheit vorbefüllen
  useEffect(() => {
    if (todayCardio) {
      setDauer(String(todayCardio.dauer_min ?? 30));
      setHf(todayCardio.hf_ziel != null ? String(todayCardio.hf_ziel) : '');
    }
  }, [todayCardio?.id, todayCardio?.dauer_min, todayCardio?.hf_ziel]);

  const hfMax = status?.hf.max ?? 190;
  const zone2 = useMemo(() => {
    const [lo, hi] = CFG.ADAPTATION.hfZone2Pct;
    return `${Math.round(hfMax * lo)}–${Math.round(hfMax * hi)} bpm`;
  }, [hfMax]);

  const save = async () => {
    setSaving(true);
    setMsg('');
    try {
      const d = Math.max(1, Math.round(Number(dauer) || 0));
      const hfVal = hf === '' ? null : Math.min(220, Math.max(30, Math.round(Number(hf) || 0)));
      await api.addCardio({ date: todayISO(), dauer_min: d, hf_avg: hfVal, gefuehl });
      setMsg(`Session geloggt: ${d} min${hfVal ? ` @ Ø ${hfVal} bpm` : ''} — TRIMP ${trimpLoad(d, hfVal, status?.hf.rest ?? 60, hfMax).toFixed(1)} fließt in den ACWR ein`);
      setGefuehl(null);
      load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Speichern fehlgeschlagen');
    } finally {
      setSaving(false);
    }
  };

  const del = async (id: number) => {
    try {
      await api.deleteCardio(id);
      load();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-4">
      {/* Geplante Cardio-Einheit heute */}
      <Card compact className="border-secondary/40">
        <p className="eyebrow">Cardio heute</p>
        {todayCardio ? (
          <>
            <h2 className="font-semibold">{todayCardio.name}</h2>
            <p className="mt-0.5 text-xs text-base-content/60">
              Geplant: {todayCardio.dauer_min ?? '?'} min · HF-Ziel ≤ {todayCardio.hf_ziel ?? '—'} bpm (Zone 2: {zone2})
            </p>
            <p className="mt-0.5 text-xs text-base-content/50">{todayCardio.cue}</p>
          </>
        ) : (
          <p className="text-sm text-base-content/60">Heute ist keine Cardio-Einheit geplant — du kannst trotzdem eine loggen (2×/Woche, bei Ausdauerziel 3×).</p>
        )}
      </Card>

      {/* Logging: Dauer + Ø HF + Gefühl */}
      <Card compact className="space-y-3">
        <h2 className="font-semibold">Cardio loggen</h2>
        <div className="grid grid-cols-2 gap-3">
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
          <label className="block">
            <span className="text-xs text-base-content/60">Ø HF (bpm) — Zone 2: {zone2}</span>
            <Input3d
              type="number"
              inputMode="numeric"
              min={30}
              max={220}
              className="mt-1 w-full no-spinner"
              placeholder={todayCardio?.hf_ziel != null ? `≤ ${todayCardio.hf_ziel}` : 'optional'}
              value={hf}
              onChange={(e) => setHf(e.target.value)}
            />
          </label>
        </div>
        <div>
          <span className="text-xs text-base-content/60">Gefühl</span>
          <div className="mt-1 flex gap-1">
            {[1, 2, 3, 4, 5].map((g) => (
              <Chip3d
                key={g}
                pressed={gefuehl === g}
                className="flex-1 px-1 py-1.5 text-xs"
                onClick={() => setGefuehl(g)}
                title={GEFUEHL_LABELS[g] ?? String(g)}
              >
                {g}
              </Chip3d>
            ))}
          </div>
        </div>
        <Btn3d variant="accent" className="w-full" onClick={() => void save()} disabled={saving || dauer === ''}>
          {saving ? 'Speichern…' : 'Session speichern'}
        </Btn3d>
        {msg && <p className="text-xs text-base-content/70">{msg}</p>}
      </Card>

      {/* 7-Tage-Übersicht */}
      {status && status.cardio7d.sessions > 0 && (
        <Card compact>
          <p className="text-xs text-base-content/50">Letzte 7 Tage</p>
          <p className="font-mono text-sm font-bold">
            {status.cardio7d.sessions} Sessions · {Math.round(status.cardio7d.trimp)} TRIMP
          </p>
        </Card>
      )}

      {/* Verlauf */}
      <Card compact>
        <h2 className="font-semibold">Verlauf</h2>
        {entries.length === 0 ? (
          <p className="mt-1 text-sm text-base-content/50">Noch keine Cardio-Sessions geloggt.</p>
        ) : (
          <ul className="mt-2 divide-y divide-base-300">
            {entries.slice(0, 10).map((c) => (
              <li key={c.id} className="flex items-center gap-2 py-1.5 text-sm">
                <span className="w-20 font-mono text-xs text-base-content/50">{c.date}</span>
                <span className="font-mono">{Math.round(c.dauer_min)} min</span>
                {c.hf_avg != null && <span className="font-mono text-base-content/70">Ø {Math.round(c.hf_avg)} bpm</span>}
                {c.gefuehl != null && <span className="badge badge-soft badge-secondary badge-xs">Gefühl {c.gefuehl}/5</span>}
                <span className={`badge badge-soft badge-xs ${c.quelle === 'watch' ? 'badge-primary' : ''}`}>{c.quelle === 'watch' ? 'Watch' : 'App'}</span>
                <span className="flex-1" />
                {c.quelle === 'app' && (
                  <Btn variant="ghost" size="xs" aria-label="Session löschen" onClick={() => void del(c.id)}>
                    <IconX size={13} />
                  </Btn>
                )}
              </li>
            ))}
          </ul>
        )}
        {entries.length > 0 && <p className="mt-2 text-xs text-base-content/40"><IconCheck size={11} /> Watch-Sessions (Health Connect) werden nur in der Watch-App gelöscht.</p>}
      </Card>
    </div>
  );
}
