import { useEffect, useState } from 'react';
import { api, todayISO, type AdaptationStatus, type LearningResponse, type MuscleLearningResponse } from '../api';
import { isNativeApp, readWatchLastDays } from '../healthConnect';
import { CFG } from '../../shared/config';

const MUSCLE_LABELS: Record<string, string> = {
  chest: 'Brust',
  back: 'Rücken',
  legs: 'Beine',
  shoulders: 'Schultern',
  arms: 'Arme',
  core: 'Core',
  cardio: 'Cardio',
};

/**
 * RecoveryPanel — V1 des mitlernenden Algorithmus (Spec §5.2 + body_metrics).
 *
 * - Check-in: tägliche body_metrics manuell eintragen (Schlaf, Muskelkater 0–3;
 *   optional HRV/Schritte) — Upsert pro Tag, Watch-Daten (V2) bleiben unberührt.
 * - Adaptations-Status: ACWR (7-Tage-Summe / 28-Tage-Ø), RPE-Ø, Schlaf-/Kater-Ø,
 *   Guardrails, laufende Woche (Phase aufbau/deload) und Deload-Vorschau.
 * - "Wochen-Update ausführen": POST /api/recovery/week-update — legt die
 *   plan_weeks-Zeile an und lernt user_params (progressionsrate, Schwellen).
 */

const KATER_LABELS = ['keiner', 'leicht', 'mittel', 'stark'];

function acwrBadge(acwr: number | null, acwrHoch: number): { text: string; cls: string } {
  if (acwr == null) return { text: '—', cls: 'badge badge-soft' };
  if (acwr > acwrHoch) return { text: `ACWR ${acwr.toFixed(2)} — Überlastung`, cls: 'badge badge-soft badge-error' };
  if (acwr < CFG.ADAPTATION.sweetSpot[0]) return { text: `ACWR ${acwr.toFixed(2)} — zu niedrig`, cls: 'badge badge-soft badge-info' };
  return { text: `ACWR ${acwr.toFixed(2)} — Sweet Spot`, cls: 'badge badge-soft badge-success' };
}

const fmt = (v: number | null, digits = 1) => (v == null ? '—' : v.toFixed(digits));

export function RecoveryPanel() {
  const [status, setStatus] = useState<AdaptationStatus | null>(null);
  const [learning, setLearning] = useState<LearningResponse | null>(null);
  const [muscleLearning, setMuscleLearning] = useState<MuscleLearningResponse | null>(null);
  const [schlaf, setSchlaf] = useState('');
  const [kater, setKater] = useState<number | null>(null);
  const [hrv, setHrv] = useState('');
  const [schritte, setSchritte] = useState('');
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [decision, setDecision] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const native = isNativeApp();

  const load = () => {
    api.getAdaptationStatus().then(setStatus).catch(console.error);
    api.getLearning().then(setLearning).catch(console.error); // V3: Lern-Historie (Spec §5.3)
    api.getMuscleLearning().then(setMuscleLearning).catch(console.error); // V3: per-Muskelgruppen-Raten
  };

  useEffect(() => {
    load();
  }, []);

  // Formular mit dem heutigen Eintrag vorbefüllen
  useEffect(() => {
    if (status?.bodyToday) {
      setSchlaf(status.bodyToday.schlaf_h != null ? String(status.bodyToday.schlaf_h) : '');
      setKater(status.bodyToday.muskelkater);
      setHrv(status.bodyToday.hrv_ms != null ? String(status.bodyToday.hrv_ms) : '');
      setSchritte(status.bodyToday.schritte != null ? String(status.bodyToday.schritte) : '');
    }
  }, [status?.bodyToday?.id, status?.bodyToday?.created_at]); // bewusst nur bei neuem/anderem Eintrag

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await api.saveBodyMetric({
        date: todayISO(),
        schlaf_h: schlaf === '' ? null : Number(schlaf),
        muskelkater: kater,
        hrv_ms: hrv === '' ? null : Number(hrv),
        schritte: schritte === '' ? null : Number(schritte),
      });
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Speichern fehlgeschlagen');
    } finally {
      setSaving(false);
    }
  };

  // V2: Watch-Daten (Health Connect) der letzten 7 Tage syncen — nur im Capacitor-Wrapper
  const doWatchSync = async () => {
    setSyncing(true);
    setSyncMsg('');
    setError('');
    try {
      const payload = await readWatchLastDays(7);
      const r = await api.syncWatch(payload);
      setSyncMsg(
        `Sync ok: ${r.metrics} Tage Metriken, ${r.cardio} Cardio-Sessions (TRIMP +${r.trimpTotal}) — fließt in den ACWR ein`,
      );
      load();
    } catch (e) {
      setSyncMsg(e instanceof Error ? e.message : 'Watch-Sync fehlgeschlagen');
    } finally {
      setSyncing(false);
    }
  };

  const runWeekUpdate = async () => {
    setRunning(true);
    setError('');
    setDecision(null);
    try {
      const r = await api.runWeekUpdate();
      setDecision(r.decision.reasons.length > 0 ? r.decision.reasons : [`Woche ${r.decision.woche}: ${r.decision.phase} — keine Anpassung nötig`]);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Wochen-Update fehlgeschlagen');
    } finally {
      setRunning(false);
    }
  };

  if (!status) return null;
  const badge = acwrBadge(status.acwr, status.params.acwr_hoch);
  const phase = status.currentWeek?.phase ?? status.preview.phase;

  return (
    <>
      {/* Check-in: body_metrics heute */}
      <section className="card bg-base-100 border border-base-300 shadow-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Täglicher Check-in</h2>
          <span className="text-[10px] uppercase tracking-wider text-base-content/50">Regeneration</span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-base-content/60">Schlaf (h)</span>
            <input
              type="number"
              step="0.5"
              min="0"
              max="24"
              className="input field-3d mt-1 w-full no-spinner"
              placeholder="z. B. 7,5"
              value={schlaf}
              onChange={(e) => setSchlaf(e.target.value)}
            />
          </label>
          <div>
            <span className="text-xs text-base-content/60">Muskelkater</span>
            <div className="mt-1 flex gap-1">
              {[0, 1, 2, 3].map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`chip-3d flex-1 px-1 py-1.5 text-xs ${kater === k ? 'active' : ''}`}
                  onClick={() => setKater(k)}
                  title={KATER_LABELS[k]}
                >
                  {k}
                </button>
              ))}
            </div>
          </div>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-base-content/60">Optional: HRV &amp; Schritte</summary>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs text-base-content/60">HRV (ms)</span>
              <input
                type="number"
                min="0"
                className="input field-3d mt-1 w-full no-spinner"
                placeholder="z. B. 45"
                value={hrv}
                onChange={(e) => setHrv(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="text-xs text-base-content/60">Schritte</span>
              <input
                type="number"
                min="0"
                className="input field-3d mt-1 w-full no-spinner"
                placeholder="z. B. 8000"
                value={schritte}
                onChange={(e) => setSchritte(e.target.value)}
              />
            </label>
          </div>
        </details>
        <button className="btn btn-3d btn-primary w-full" onClick={() => void save()} disabled={saving}>
          {saving ? 'Speichern…' : 'Check-in speichern'}
        </button>
      </section>

      {/* Adaptations-Status: ACWR + Wochen-Update */}
      <section className="card bg-base-100 border border-base-300 shadow-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Belastungssteuerung</h2>
          <span className={badge.cls}>{badge.text}</span>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-base-200/60 p-2">
            <p className="text-[10px] uppercase tracking-wider text-base-content/50">Akut (7 Tage)</p>
            <p className="font-mono text-sm font-bold">{Math.round(status.acute)}</p>
          </div>
          <div className="rounded-lg bg-base-200/60 p-2">
            <p className="text-[10px] uppercase tracking-wider text-base-content/50">Chronisch (28d-Ø×7)</p>
            <p className="font-mono text-sm font-bold">{Math.round(status.chronic)}</p>
          </div>
          <div className="rounded-lg bg-base-200/60 p-2">
            <p className="text-[10px] uppercase tracking-wider text-base-content/50">RPE-Ø 7d</p>
            <p className="font-mono text-sm font-bold">{fmt(status.rpeAvg)}</p>
          </div>
          <div className="rounded-lg bg-base-200/60 p-2">
            <p className="text-[10px] uppercase tracking-wider text-base-content/50">Schlaf-Ø</p>
            <p className="font-mono text-sm font-bold">{status.schlafAvg == null ? '—' : `${fmt(status.schlafAvg)} h`}</p>
          </div>
          <div className="rounded-lg bg-base-200/60 p-2">
            <p className="text-[10px] uppercase tracking-wider text-base-content/50">Kater-Ø</p>
            <p className="font-mono text-sm font-bold">{fmt(status.katerAvg)}</p>
          </div>
          <div className="rounded-lg bg-base-200/60 p-2">
            <p className="text-[10px] uppercase tracking-wider text-base-content/50">Progression</p>
            <p className="font-mono text-sm font-bold">{(status.params.progressionsrate * 100).toFixed(1)} %</p>
          </div>
        </div>
        <p className="text-xs text-base-content/60">
          Woche {status.woche} · Phase{' '}
          <span className={`badge badge-soft badge-xs ${phase === 'deload' ? 'badge-warning' : 'badge-success'}`}>
            {phase === 'deload' ? `Deload (Volumen × ${status.currentWeek?.volume_factor ?? CFG.ADAPTATION.deloadVolumeFactor})` : 'Aufbau'}
          </span>{' '}
          · Sweet Spot ACWR {CFG.ADAPTATION.sweetSpot[0]}–{CFG.ADAPTATION.sweetSpot[1]} · alle 4. Woche Deload (3+1)
        </p>
        {status.cardio7d.sessions > 0 && (
          <p className="text-xs text-base-content/60">
            Cardio 7 Tage: {status.cardio7d.sessions} Sessions · TRIMP {Math.round(status.cardio7d.trimp)} (HF {status.hf.rest}–
            {status.hf.max} bpm)
          </p>
        )}
        {native ? (
          <button className="btn btn-3d btn-secondary w-full" onClick={() => void doWatchSync()} disabled={syncing}>
            {syncing ? 'Watch wird synchronisiert…' : 'Watch synchronisieren (7 Tage)'}
          </button>
        ) : (
          <p className="text-[11px] text-base-content/50">
            Watch-Sync (Health Connect) nur in der installierten App — im Browser oben manuell eintragen.
          </p>
        )}
        {syncMsg && <p className="text-xs text-base-content/70">{syncMsg}</p>}
        {status.guard.reasons.length > 0 && (
          <ul className="space-y-1 border-l-2 border-warning pl-2 text-xs text-warning">
            {status.guard.reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        )}
        {status.preview.reasons.length > 0 && !status.currentWeek && (
          <p className="text-xs text-base-content/60">Vorschau Wochen-Update: {status.preview.reasons.join(' · ')}</p>
        )}
        {decision && (
          <ul className="space-y-1 border-l-2 border-primary pl-2 text-xs text-base-content/80">
            {decision.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        )}
        {error && <p className="text-xs text-error">{error}</p>}
        <button className="btn btn-3d w-full" onClick={() => void runWeekUpdate()} disabled={running}>
          {running ? 'Woche wird aktualisiert…' : 'Wochen-Update ausführen'}
        </button>
      </section>

      {/* V3: Lernkurve — user_params aus den letzten 4–8 Wochen (Spec §5.3) */}
      {learning && (
        <section className="card bg-base-100 border border-base-300 shadow-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Lernkurve</h2>
            <span className="text-[10px] uppercase tracking-wider text-base-content/50">user_params</span>
          </div>
          <p className="text-xs text-base-content/60">
            Progression {(learning.params.progressionsrate * 100).toFixed(1)} % · ACWR-Schwelle {learning.params.acwr_hoch} · RPE-Limit{' '}
            {learning.params.rpe_limit}
            {learning.learnedPreview.progressionsrate !== learning.params.progressionsrate && (
              <span className="text-primary">
                {' '}
                → gelernt: {(learning.learnedPreview.progressionsrate * 100).toFixed(1)} %
              </span>
            )}
          </p>
          {learning.history.length > 0 ? (
            <ul className="divide-y divide-base-300 text-xs">
              {learning.history.map((h) => (
                <li key={h.weekStart} className="flex items-center gap-2 py-1.5">
                  <span className="w-16 font-mono text-base-content/50">Woche {h.woche}</span>
                  <span className={`badge badge-soft badge-xs ${h.phase === 'deload' ? 'badge-warning' : 'badge-success'}`}>{h.phase}</span>
                  <span className="font-mono text-base-content/70">ACWR {h.acwr == null ? '—' : h.acwr.toFixed(2)}</span>
                  <span className="font-mono text-base-content/70">RPE {h.rpeAvg == null ? '—' : h.rpeAvg.toFixed(1)}</span>
                  <span className={h.zieleErreicht ? 'text-success' : 'text-base-content/40'}>{h.zieleErreicht ? 'Ziel ✓' : 'Ziel ✗'}</span>
                  {h.progressed && <span className="badge badge-soft badge-primary badge-xs">+Rate</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-base-content/50">Noch keine Wochen-Entscheidungen — nach dem ersten Wochen-Update lernt die App mit.</p>
          )}
          {muscleLearning && muscleLearning.groups.length > 0 && (
            <div>
              <p className="text-[10px] uppercase tracking-wider text-base-content/50">Pro Muskelgruppe (28 Tage)</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {muscleLearning.groups.map((g) => (
                  <span
                    key={g.muscle_group}
                    className={`chip-3d px-2 py-1 text-[11px] ${g.changed ? 'active' : ''}`}
                    title={`${g.sets} Sätze · Ziel erreicht ${(g.successRatio == null ? 0 : g.successRatio * 100).toFixed(0)} %`}
                  >
                    {MUSCLE_LABELS[g.muscle_group] ?? g.muscle_group} {(g.learnedRate * 100).toFixed(1)} %
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
