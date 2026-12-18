import { useEffect, useMemo, useState } from 'react';
import { api, type ExerciseRow, type ProgressResponse, type ProgressWeek } from '../api';
import { CFG } from '../../shared/config';
import { Card, Chip3d } from './components';
import { ExercisePicker } from './ExercisePicker';

/**
 * ProgressCharts — motivierende Verlaufs-Visualisierung im Workout-Tab „Fortschritt“:
 * - Kraftverlauf: geschätztes 1RM (Brzycki) pro Übung, per Chip wählbar (alle an = bunt, Rest blass)
 * - Volumen pro Woche als Balken mit Wert + Satzzahl über dem Balken
 * - ACWR pro Woche als Linie mit Sweet-Spot-Band, sichtbaren x/y-Achsen und Punkt-Labels
 * - Meilensteine: neue Top-Gewichte je Übung (lesbarer Name, Datum + kg × Wdh)
 * Daten: GET /api/workouts/progress. Reines SVG (kein Chart-Lib), skaliert auf 360 px.
 */

const SERIES_COLORS = ['#FF6B00', '#22C55E', '#60A5FA', '#FACC15', '#F472B6'];
const W = 320;
const H = 150;
const PAD = { l: 28, r: 8, t: 12, b: 20 };
const FS_X = 9; // x-Achsen-Labels
const FS_Y = 8; // y-Achsen-Labels

interface Pt {
  label: string;
  v: number;
}

function xPos(i: number, n: number) {
  if (n <= 1) return PAD.l + (W - PAD.l - PAD.r) / 2;
  return PAD.l + (i / (n - 1)) * (W - PAD.l - PAD.r);
}

/** y-Skala für [min,max] mit 8 % Padding; liefert y(v) und die Achsenwerte. */
function yScale(min: number, max: number) {
  const span = max - min || 1;
  const lo = min - span * 0.08;
  const hi = max + span * 0.08;
  return {
    y: (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b),
    lo,
    hi,
  };
}

/** Achsen: y-Gitter+Labels bei 3 Stufen, x-Achsenlinie + Labels, Achsenlinien sichtbar. */
function axes({ labels, lo, hi, y, unit }: { labels: string[]; lo: number; hi: number; y: (v: number) => number; unit?: string }) {
  return (
    <>
      <line x1={PAD.l} x2={PAD.l} y1={PAD.t} y2={H - PAD.b} stroke="#ffffff" strokeOpacity="0.25" />
      <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="#ffffff" strokeOpacity="0.25" />
      {[0.25, 0.5, 0.75].map((f) => {
        const gy = PAD.t + f * (H - PAD.t - PAD.b);
        const gv = hi - f * (hi - lo);
        return (
          <g key={f}>
            <line x1={PAD.l} x2={W - PAD.r} y1={gy} y2={gy} stroke="#ffffff" strokeOpacity="0.07" />
            <text x={PAD.l - 3} y={gy + 3} fontSize={FS_Y} textAnchor="end" fill="#ffffff" fillOpacity="0.55" className="font-mono">
              {Math.round(gv * 10) / 10}
            </text>
          </g>
        );
      })}
      {labels.map((l, i) => (
        <text key={l} x={xPos(i, labels.length)} y={H - 6} fontSize={FS_X} textAnchor="middle" fill="#ffffff" fillOpacity="0.6" className="font-mono">
          {l}
        </text>
      ))}
      {unit && (
        <text x={2} y={PAD.t - 3} fontSize={FS_Y} fill="#ffffff" fillOpacity="0.5" className="font-mono">
          {unit}
        </text>
      )}
    </>
  );
}

/** Linien-Chart mit gemeinsamer x-Achse (Labels) — Lücken als Segmentlücken. */
function LineChart({ series, labels, unit, hidden }: { series: { name: string; color: string; pts: Pt[] }[]; labels: string[]; unit: string; hidden: Set<string> }) {
  const all = series.flatMap((s) => s.pts.map((p) => p.v));
  if (labels.length < 2 || all.length === 0)
    return <p className="text-xs text-base-content/50">Noch zu wenig Daten — ab 2 Trainingstagen siehst du hier deinen Verlauf.</p>;
  const { y, lo, hi } = yScale(Math.min(...all), Math.max(...all));
  const idxOf = new Map(labels.map((l, i) => [l, i] as const));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-40 w-full" role="img" aria-label="Verlauf">
      {axes({ labels: labels.map((l) => l.slice(5)), lo, hi, y, unit })}
      {series.map((s) => {
        const dim = hidden.has(s.name);
        const segs: { pts: string[]; lastIdx: number }[] = [];
        let cur: { pts: string[]; lastIdx: number } | null = null;
        for (const p of s.pts) {
          const i = idxOf.get(p.label);
          if (i == null) continue;
          if (cur && i !== cur.lastIdx + 1) {
            segs.push(cur);
            cur = null;
          }
          if (!cur) cur = { pts: [], lastIdx: i };
          cur.pts.push(`${xPos(i, labels.length)},${y(p.v)}`);
          cur.lastIdx = i;
        }
        if (cur) segs.push(cur);
        return (
          <g key={s.name} opacity={dim ? 0.12 : 1}>
            {segs.map((seg, k) => (
              <polyline key={k} points={seg.pts.join(' ')} fill="none" stroke={s.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            ))}
            {s.pts.map((p) => {
              const i = idxOf.get(p.label);
              if (i == null) return null;
              return <circle key={p.label} cx={xPos(i, labels.length)} cy={y(p.v)} r="2.6" fill={s.color} />;
            })}
          </g>
        );
      })}
    </svg>
  );
}

/** Balken-Chart Volumen pro Woche (t) mit Wert + Satzzahl über dem Balken. */
function BarChart({ weeks }: { weeks: ProgressWeek[] }) {
  const data = weeks.filter((w) => w.sets > 0).slice(-8);
  if (data.length === 0) return <p className="text-xs text-base-content/50">Noch keine Trainings geloggt.</p>;
  const max = Math.max(...data.map((w) => w.volume), 1);
  const bw = (W - PAD.l - PAD.r) / data.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-36 w-full" role="img" aria-label="Volumen pro Woche">
      <line x1={PAD.l} x2={PAD.l} y1={PAD.t} y2={H - PAD.b} stroke="#ffffff" strokeOpacity="0.25" />
      <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="#ffffff" strokeOpacity="0.25" />
      <text x={PAD.l - 3} y={PAD.t + 3} fontSize={FS_Y} textAnchor="end" fill="#ffffff" fillOpacity="0.55" className="font-mono">
        {(Math.round((max / 1000) * 10) / 10).toFixed(1)} t
      </text>
      <line x1={PAD.l} x2={W - PAD.r} y1={PAD.t} y2={PAD.t} stroke="#ffffff" strokeOpacity="0.07" />
      {data.map((w, i) => {
        const h = ((H - PAD.t - PAD.b - 14) * w.volume) / max;
        const cx = PAD.l + i * bw + bw / 2;
        return (
          <g key={w.weekStart}>
            <rect x={PAD.l + i * bw + 2} y={H - PAD.b - h} width={Math.max(2, bw - 4)} height={h} rx="2" fill="#FF6B00" fillOpacity={0.85}>
              <title>{`${w.weekStart}: ${Math.round(w.volume / 100) / 10} t · ${w.sets} Sätze`}</title>
            </rect>
            <text x={cx} y={H - PAD.b - h - 9} fontSize={FS_X} fontWeight="700" textAnchor="middle" fill="#FF6B00" className="font-mono">
              {(Math.round(w.volume / 100) / 10).toFixed(1)} t
            </text>
            <text x={cx} y={H - PAD.b - h - 1} fontSize={FS_Y} textAnchor="middle" fill="#ffffff" fillOpacity="0.55" className="font-mono">
              {w.sets} Sätze
            </text>
            <text x={cx} y={H - 6} fontSize={FS_X} textAnchor="middle" fill="#ffffff" fillOpacity="0.6" className="font-mono">
              {w.weekStart.slice(5)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** ACWR pro Woche (alle 12 Wochen auf der x-Achse) mit Sweet-Spot-Band und Punkt-Labels. */
function AcwrChart({ weeks }: { weeks: ProgressWeek[] }) {
  const data = weeks.slice(-12); // alle Wochen — auch ohne ACWR (Lücke in der Linie)
  if (data.length < 2) return <p className="text-xs text-base-content/50">ACWR-Verlauf erscheint ab 2 Wochen.</p>;
  const max = 2;
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const [ssLo, ssHi] = CFG.ADAPTATION.sweetSpot;
  const plotted = data.map((w, i) => ({ w, i })).filter((d) => d.w.acwr != null) as { w: ProgressWeek & { acwr: number }; i: number }[];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-36 w-full" role="img" aria-label="ACWR pro Woche">
      {/* Achsen + y-Gitter 0..2 */}
      <line x1={PAD.l} x2={PAD.l} y1={PAD.t} y2={H - PAD.b} stroke="#ffffff" strokeOpacity="0.25" />
      <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="#ffffff" strokeOpacity="0.25" />
      {[0.5, 1, 1.5, 2].map((gv) => (
        <g key={gv}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(gv)} y2={y(gv)} stroke="#ffffff" strokeOpacity="0.07" />
          <text x={PAD.l - 3} y={y(gv) + 3} fontSize={FS_Y} textAnchor="end" fill="#ffffff" fillOpacity="0.55" className="font-mono">
            {gv.toFixed(1)}
          </text>
        </g>
      ))}
      {data.map((w, i) => (
        <text key={w.weekStart} x={xPos(i, data.length)} y={H - 6} fontSize={FS_X} textAnchor="middle" fill="#ffffff" fillOpacity="0.6" className="font-mono">
          {i % 2 === 0 || i === data.length - 1 ? w.weekStart.slice(5) : ''}
        </text>
      ))}
      {/* Sweet-Spot-Band + Überlastungsschwelle */}
      <rect x={PAD.l} y={y(ssHi)} width={W - PAD.l - PAD.r} height={y(ssLo) - y(ssHi)} fill="#22C55E" fillOpacity="0.12" />
      <text x={W - PAD.r} y={y(ssHi) + 9} fontSize={FS_Y} textAnchor="end" fill="#22C55E" className="font-mono">
        Sweet Spot {ssLo}–{ssHi}
      </text>
      <line x1={PAD.l} x2={W - PAD.r} y1={y(1.3)} y2={y(1.3)} stroke="#F59E0B" strokeOpacity="0.7" strokeDasharray="3 3" />
      <text x={PAD.l + 2} y={y(1.3) - 3} fontSize={FS_Y} fill="#F59E0B" className="font-mono">
        1,3 Deload
      </text>
      {/* Linie über vorhandene Punkte (Segmente bei Lücken) */}
      {(() => {
        const segs: string[][] = [];
        let cur: string[] = [];
        let lastI = -2;
        for (const p of plotted) {
          if (p.i !== lastI + 1 && cur.length > 0) {
            segs.push(cur);
            cur = [];
          }
          cur.push(`${xPos(p.i, data.length)},${y(p.w.acwr)}`);
          lastI = p.i;
        }
        if (cur.length > 0) segs.push(cur);
        return segs.map((seg, k) => (
          <polyline key={k} points={seg.join(' ')} fill="none" stroke="#60A5FA" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        ));
      })()}
      {plotted.map((p) => (
        <g key={p.w.weekStart}>
          <circle cx={xPos(p.i, data.length)} cy={y(p.w.acwr)} r="2.8" fill={p.w.acwr > 1.3 ? '#F59E0B' : '#60A5FA'}>
            <title>{`${p.w.weekStart}: ACWR ${p.w.acwr.toFixed(2)}`}</title>
          </circle>
          <text x={xPos(p.i, data.length)} y={y(p.w.acwr) - 5} fontSize={FS_Y} fontWeight="700" textAnchor="middle" fill={p.w.acwr > 1.3 ? '#F59E0B' : '#60A5FA'} className="font-mono">
            {p.w.acwr.toFixed(2)}
          </text>
        </g>
      ))}
    </svg>
  );
}

const fmtDe = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

export function ProgressCharts() {
  const [data, setData] = useState<ProgressResponse | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  // Angezeigte e1RM-Serien: initial Top 5, dann per „+ hinzufügen“ erweiterbar
  const [selected, setSelected] = useState<string[] | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  useEffect(() => {
    api.getProgress().then(setData).catch(console.error);
  }, []);
  useEffect(() => {
    // initial: nur Übungen mit >=2 Punkten (echter Verlauf), Top 5 — 1-Punkt-Übungen bleiben für „+ hinzufügen“
    if (data && selected === null) setSelected(data.e1rm.filter((s) => s.points.length >= 2).slice(0, 5).map((s) => s.exercise_id));
  }, [data, selected]);
  const allSeries = useMemo(
    () =>
      (data?.e1rm ?? []).map((s, i) => ({
        exercise_id: s.exercise_id,
        name: s.name,
        color: SERIES_COLORS[i % SERIES_COLORS.length] ?? '#FF6B00',
        pts: s.points.map((p) => ({ label: p.date, v: p.e1rm })),
      })),
    [data],
  );
  const e1rmSeries = useMemo(() => allSeries.filter((s) => selected?.includes(s.exercise_id) ?? false), [allSeries, selected]);
  const e1rmLabels = useMemo(() => {
    const set = new Set<string>();
    for (const s of e1rmSeries) for (const p of s.pts) set.add(p.label);
    return [...set].sort().slice(-14);
  }, [e1rmSeries]);
  // Picker-Items: alle Übungen mit Verlauf, die noch nicht angezeigt werden
  const pickerItems = useMemo(
    () =>
      allSeries
        .filter((s) => !selected?.includes(s.exercise_id))
        .map((s) => ({ id: s.exercise_id, name: s.name, muscle_group: '', category: 'isolation', equipment: 'bodyweight' }) as unknown as ExerciseRow),
    [allSeries, selected],
  );
  if (!data) return null;

  const toggle = (name: string) =>
    setHidden((prev) => {
      const n = new Set(prev);
      if (n.has(name)) n.delete(name);
      else n.add(name);
      return n;
    });

  return (
    <>
      {e1rmSeries.length > 0 && (
        <Card compact className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Kraftverlauf (geschätztes 1RM)</h2>
            <details className="relative shrink-0">
              <summary className="flex h-6 w-6 cursor-pointer list-none items-center justify-center rounded-full border border-base-300 text-xs font-bold text-base-content/60 [&::-webkit-details-marker]:hidden" aria-label="Was ist Brzycki / e1RM?">
                i
              </summary>
              <div className="absolute right-0 z-20 mt-1 w-64 rounded-btn border border-base-300 bg-base-100 p-3 text-xs leading-relaxed text-base-content/80 shadow-card">
                <p className="font-semibold text-base-content">Brzycki-Formel (e1RM)</p>
                <p className="mt-1 font-mono">e1RM = Gewicht × 36 ÷ (37 − Wdh)</p>
                <p className="mt-1">Beispiel: 70 kg × 5 Wdh → 78,8 kg. Sie schätzt dein theoretisches Einwiederholungs-Maximum aus dem besten Satz jedes Trainingstags — gültig bis ca. 10 Wdh.</p>
                <p className="mt-1 text-base-content/50">Quelle: Brzycki, NSCA Journal 1993; 15(2):64–66.</p>
              </div>
            </details>
          </div>
          {/* Serien-Auswahl: Klick blendet eine Übung aus/ein (blass); „+“ fügt weitere geloggte Übungen hinzu */}
          <div className="flex flex-wrap gap-1">
            {e1rmSeries.map((s) => (
              <Chip3d key={s.exercise_id} pressed={!hidden.has(s.name)} className="gap-1 px-2 py-0.5 text-xs" onClick={() => toggle(s.name)} aria-pressed={!hidden.has(s.name)}>
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
                <span className="max-w-36 truncate">{s.name}</span>
              </Chip3d>
            ))}
            {pickerItems.length > 0 && (
              <Chip3d pressed={false} className="px-2 py-0.5 text-xs" onClick={() => setPickerOpen(true)} aria-label="Weitere Übung zum Kraftverlauf hinzufügen">
                ＋ hinzufügen
              </Chip3d>
            )}
          </div>
          <LineChart series={e1rmSeries} labels={e1rmLabels} unit="kg" hidden={hidden} />
          <ul className="flex flex-wrap gap-x-3 gap-y-1">
            {e1rmSeries.map((s) => {
              const d = s.pts.length >= 2 ? s.pts[s.pts.length - 1]!.v - s.pts[0]!.v : 0;
              return (
                <li key={s.name} className={`flex items-center gap-1.5 text-xs ${hidden.has(s.name) ? 'opacity-40' : ''}`}>
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
                  <span className="max-w-40 truncate text-base-content/80">{s.name}</span>
                  <span className={`font-mono font-semibold ${d > 0 ? 'text-success' : d < 0 ? 'text-warning' : 'text-base-content/50'}`}>
                    {d > 0 ? '+' : ''}
                    {Math.round(d * 10) / 10} kg
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card compact className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Volumen pro Woche</h2>
          <span className="text-xs uppercase tracking-[0.14em] text-base-content/50">Σ Satz-Load</span>
        </div>
        <BarChart weeks={data.weeks} />
      </Card>

      <Card compact className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Belastungssteuerung (ACWR)</h2>
          <span className="text-xs uppercase tracking-[0.14em] text-base-content/50">7d / Ø 28d</span>
        </div>
        <AcwrChart weeks={data.weeks} />
        <p className="text-xs text-base-content/50">ACWR = Belastung der letzten 7 Tage ÷ Ø der letzten 28 Tage. 0,8–1,3 = Sweet Spot, über 1,3 → Deload.</p>
      </Card>

      {/* Picker: weitere geloggte Übungen zum Kraftverlauf hinzufügen */}
      {pickerOpen && (
        <ExercisePicker
          title="Übung zum Kraftverlauf hinzufügen"
          items={pickerItems}
          loading={false}
          onSelect={(ex) => {
            setSelected((prev) => [...(prev ?? []), ex.id]);
            setPickerOpen(false);
          }}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {data.milestones.length > 0 && (
        <Card compact className="space-y-2">
          <h2 className="font-semibold">Meilensteine — neue Top-Gewichte</h2>
          <ul className="divide-y divide-base-300/60">
            {data.milestones.map((m) => (
              <li key={`${m.exercise_id}@${m.date}`} className="flex items-center justify-between gap-3 py-1.5">
                <span className="min-w-0 flex-1 font-medium leading-snug">{m.name}</span>
                <span className="flex shrink-0 items-baseline gap-2">
                  <span className="badge badge-soft font-mono text-xs">
                    {m.weight_kg} kg × {m.reps}
                  </span>
                  <span className="font-mono text-xs text-base-content/50">{fmtDe(m.date)}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
