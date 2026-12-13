import { useEffect, useState } from 'react';
import { api, todayISO, type AdaptationStatus } from '../api';
import { isNativeApp, readWatchLastDays } from '../healthConnect';
import { CFG } from '../../shared/config';
import { Card, Btn3d, Chip3d, Input3d } from './components';

/**
 * Check-in + Belastungssteuerung (Spec §5.2 + body_metrics) — als zwei Komponenten:
 *
 * - CheckinPanel: tägliche body_metrics manuell eintragen (Schlaf, Gewicht, Muskelkater 0–3;
 *   optional HRV/Schritte) — Upsert pro Tag, Watch-Daten (V2) bleiben unberührt. Liegt auf der
 *   „Heute“-Seite (Dashboard).
 * - AdaptationPanel: Belastungssteuerung in Klartext — ACWR = Belastung letzte 7 Tage im Verhältnis
 *   zum Ø der letzten 4 Wochen (0,8–1,3 = Sweet Spot, darüber Deload) + Schlaf/Kater/Progression +
 *   „Wochen-Update ausführen“ (POST /api/recovery/week-update — legt die plan_weeks-Zeile an und
 *   lernt user_params). Liegt im Workout-Tab unter „Fortschritt“ (von der Heute-Seite dorthin
 *   verschoben).
 * - Die Lernkurve (user_params-Historie) liegt ebenfalls unter „Fortschritt“ (LearningPanel).
 */

const KATER_LABELS = ['keiner', 'leicht', 'mittel', 'stark'];

function acwrBadge(acwr: number | null, acwrHoch: number): { text: string; cls: string } {
  if (acwr == null) return { text: '—', cls: 'badge badge-soft' };
  if (acwr > acwrHoch) return { text: `ACWR ${acwr.toFixed(2)} — Überlastung`, cls: 'badge badge-soft badge-warning' };
  if (acwr < CFG.ADAPTATION.sweetSpot[0]) return { text: `ACWR ${acwr.toFixed(2)} — zu niedrig`, cls: 'badge badge-soft badge-info' };
  return { text: `ACWR ${acwr.toFixed(2)} — Sweet Spot`, cls: 'badge badge-soft badge-success' };
}

const fmt = (v: number | null, digits = 1) => (v == null ? '—' : v.toFixed(digits));

/** Täglicher Check-in (body_metrics heute) — „Heute“-Seite. */
export function CheckinPanel() {
  const [status, setStatus] = useState<AdaptationStatus | null>(null);
  const [schlaf, setSchlaf] = useState('');
  const [gewicht, setGewicht] = useState('');
  const [kater, setKater] = useState<number | null>(null);
  const [hrv, setHrv] = useState('');
  const [schritte, setSchritte] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getAdaptationStatus().then(setStatus).catch(console.error);
  }, []);

  // Formular mit dem heutigen Eintrag vorbefüllen
  useEffect(() => {
    if (status?.bodyToday) {
      setSchlaf(status.bodyToday.schlaf_h != null ? String(status.bodyToday.schlaf_h) : '');
      setGewicht(status.bodyToday.gewicht_kg != null ? String(status.bodyToday.gewicht_kg) : '');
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
        gewicht_kg: gewicht === '' ? null : Number(gewicht),
        muskelkater: kater,
        hrv_ms: hrv === '' ? null : Number(hrv),
        schritte: schritte === '' ? null : Number(schritte),
      });
      api.getAdaptationStatus().then(setStatus).catch(console.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Speichern fehlgeschlagen');
    } finally {
      setSaving(false);
    }
  };

  if (!status) return null;

  return (
    <Card compact className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Täglicher Check-in</h2>
        <span className="text-xs uppercase tracking-[0.14em] text-base-content/50">Regeneration</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="text-xs text-base-content/60">Schlaf (h)</span>
          <Input3d
            type="number"
            step="0.5"
            min="0"
            max="24"
            className="mt-1 w-full no-spinner"
            placeholder="z. B. 7,5"
            value={schlaf}
            onChange={(e) => setSchlaf(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="text-xs text-base-content/60">Gewicht (kg)</span>
          <Input3d
            type="number"
            step="0.1"
            min="20"
            max="500"
            className="mt-1 w-full no-spinner"
            placeholder="z. B. 82,5"
            value={gewicht}
            onChange={(e) => setGewicht(e.target.value)}
          />
          <span className="mt-1 block text-[11px] text-base-content/50">
            Wird automatisch ins Profil übernommen und im Gewichtsverlauf (Profil → Wiegen) getrackt.
          </span>
        </label>
      </div>
      <div>
        <span className="text-xs text-base-content/60">Muskelkater</span>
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
      <details className="text-sm">
        <summary className="cursor-pointer text-base-content/60">Optional: HRV &amp; Schritte</summary>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-base-content/60">HRV (ms)</span>
            <Input3d
              type="number"
              min="0"
              className="mt-1 w-full no-spinner"
              placeholder="z. B. 45"
              value={hrv}
              onChange={(e) => setHrv(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="text-xs text-base-content/60">Schritte</span>
            <Input3d
              type="number"
              min="0"
              className="mt-1 w-full no-spinner"
              placeholder="z. B. 8000"
              value={schritte}
              onChange={(e) => setSchritte(e.target.value)}
            />
          </label>
        </div>
      </details>
      <Btn3d className="w-full" onClick={() => void save()} disabled={saving}>
        {saving ? 'Speichern…' : 'Check-in speichern'}
      </Btn3d>
    </Card>
  );
}

/** Belastungssteuerung in Klartext (ACWR, Phase, Wochen-Update) — Workout-Tab „Fortschritt“. */
export function AdaptationPanel() {
  const [status, setStatus] = useState<AdaptationStatus | null>(null);
  const [running, setRunning] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [decision, setDecision] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const native = isNativeApp();

  const load = () => {
    api.getAdaptationStatus().then(setStatus).catch(console.error);
  };

  useEffect(() => {
    load();
  }, []);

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
    <Card compact className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Belastungssteuerung</h2>
        <span className={badge.cls}>{badge.text}</span>
      </div>
      {/* Klartext statt Rohwerten: ACWR = 7-Tage-Belastung im Verhältnis zum 4-Wochen-Schnitt */}
      <p className="text-xs text-base-content/60">
        Belastung letzte 7 Tage: <strong className="font-mono">{Math.round(status.acute)}</strong> · Ø letzte 4 Wochen:{' '}
        <strong className="font-mono">{Math.round(status.chronic)}</strong> → Verhältnis (ACWR){' '}
        <strong className="font-mono">{status.acwr == null ? '—' : status.acwr.toFixed(2)}</strong>
        <br />
        <span className="text-base-content/50">
          0,8–1,3 = Sweet Spot (gut) · darüber zu viel auf einmal → Deload · darunter zu wenig Reiz
        </span>
      </p>
      <div className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-btn bg-base-200/60 p-2">
          <p className="text-xs uppercase tracking-[0.14em] text-base-content/50">Schlaf-Ø 7d</p>
          <p className="font-mono text-sm font-bold">{status.schlafAvg == null ? '—' : `${fmt(status.schlafAvg)} h`}</p>
        </div>
        <div className="rounded-btn bg-base-200/60 p-2">
          <p className="text-xs uppercase tracking-[0.14em] text-base-content/50">Kater-Ø 7d</p>
          <p className="font-mono text-sm font-bold">{fmt(status.katerAvg)}</p>
        </div>
        <div className="rounded-btn bg-base-200/60 p-2">
          <p className="text-xs uppercase tracking-[0.14em] text-base-content/50">Ø Anstrengung (RPE)</p>
          <p className="font-mono text-sm font-bold" title="10 = bis zum Muskelversagen">{fmt(status.rpeAvg)}</p>
        </div>
        <div className="rounded-btn bg-base-200/60 p-2">
          <p className="text-xs uppercase tracking-[0.14em] text-base-content/50">Progression</p>
          <p className="font-mono text-sm font-bold">{(status.params.progressionsrate * 100).toFixed(1)} %</p>
        </div>
      </div>
      <p className="text-xs text-base-content/60">
        Woche {status.woche} · Phase{' '}
        <span className={`badge badge-soft badge-xs ${phase === 'deload' ? 'badge-warning' : 'badge-success'}`}>
          {phase === 'deload' ? `Deload (Volumen × ${status.currentWeek?.volume_factor ?? CFG.ADAPTATION.deloadVolumeFactor})` : 'Aufbau'}
        </span>{' '}
        · alle 4. Woche Deload (3+1)
      </p>
      {status.cardio7d.sessions > 0 && (
        <p className="text-xs text-base-content/60">
          Cardio 7 Tage: {status.cardio7d.sessions} Sessions · TRIMP {Math.round(status.cardio7d.trimp)} (HF {status.hf.rest}–
          {status.hf.max} bpm)
        </p>
      )}
      {native ? (
        <Btn3d variant="accent" className="w-full" onClick={() => void doWatchSync()} disabled={syncing}>
          {syncing ? 'Watch wird synchronisiert…' : 'Watch synchronisieren (7 Tage)'}
        </Btn3d>
      ) : (
        <p className="text-xs text-base-content/50">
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
      <Btn3d className="w-full" onClick={() => void runWeekUpdate()} disabled={running}>
        {running ? 'Woche wird aktualisiert…' : 'Wochen-Update ausführen'}
      </Btn3d>
    </Card>
  );
}
