import { useEffect, useMemo, useState } from 'react';
import { api, type ProgressResponse, type ProgressWeek } from '../api';
import { CFG } from '../../shared/config';
import { Card } from './components';

/**
 * ProgressCharts — motivierende Verlaufs-Visualisierung im Workout-Tab „Fortschritt“:
 * - Kraftverlauf: geschätztes 1RM (Brzycki) pro Übung als Linien-Chart mit Delta seit Start
 * - Volumen pro Woche als Balken-Chart (Σ Satz-Load + TRIMP + Mobility)
 * - ACWR pro Woche als Linie mit Sweet-Spot-Band (0,8–1,3)
 * - Meilensteine: neue Top-Gewichte je Übung
 * Daten: GET /api/workouts/progress. Reines SVG (kein Chart-Lib), skaliert auf 360 px.
 */

const SERIES_COLORS = ['#FF6B00', '#22C55E', '#60A5FA', '#FACC15', '#F472B6'];
const W = 320;
const H = 140;
const PAD = { l: 26, r: 8, t: 10, b: 18 };

interface Pt {
  label: string;
  v: number;
}

function scaleY(min: number, max: number) {
  const span = max - min || 1;
  const lo = min - span * 0.08;
  const hi = max + span * 0.08;
  return (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
}

function xPos(i: number, n: number) {
  if (n <= 1) return PAD.l + (W - PAD.l - PAD.r) / 2;
  return PAD.l + (i / (n - 1)) * (W - PAD.l - PAD.r);
}

/** Linien-Chart mit gemeinsamer x-Achse (Labels) — Lücken werden als Segmentlücken gezeichnet. */
function LineChart({ series, unit }: { series: { name: string; color: string; pts: Pt[] }[]; unit: string }) {
  const labels = useMemo(() => {
    const set = new Set<string>();
    for (const s of series) for (const p of s.pts) set.add(p.label);
    return [...set].sort().slice(-14);
  }, [series]);
  const all = series.flatMap((s) => s.pts.map((p) => p.v));
  if (labels.length < 2 || all.length === 0) return <p className="text-xs text-base-content/50">Noch zu wenig Daten — ab 2 Trainingstagen siehst du hier deinen Verlauf.</p>;
  const y = scaleY(Math.min(...all), Math.max(...all));
  const loVal = Math.min(...all);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-36 w-full" role="img" aria-label="Verlauf">
      {[0.25, 0.5, 0.75].map((f) => {
        const gy = PAD.t + f * (H - PAD.t - PAD.b);
        const gv = loVal + (1 - f) * ((Math.max(...all) - loVal) || 1) * 1.16 - (Math.max(...all) - loVal) * 0.08;
        return (
          <g key={f}>
            <line x1={PAD.l} x2={W - PAD.r} y1={gy} y2={gy} stroke="#ffffff" strokeOpacity="0.07" />
            <text x={2} y={gy + 2.5} fontSize="7" fill="#ffffff" fillOpacity="0.4" className="font-mono">
              {Math.round(gv)}
            </text>
          </g>
        );
      })}
      {series.map((s) => {
        const idxOf = new Map(labels.map((l, i) => [l, i] as const));
        // Punkte in Segmente aufteilen (bei Lücken Lücke lassen)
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
          <g key={s.name}>
            {segs.map((seg, k) => (
              <polyline key={k} points={seg.pts.join(' ')} fill="none" stroke={s.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            ))}
            {s.pts.map((p) => {
              const i = idxOf.get(p.label);
              if (i == null) return null;
              return <circle key={p.label} cx={xPos(i, labels.length)} cy={y(p.v)} r="2.4" fill={s.color} />;
            })}
          </g>
        );
      })}
      {labels.map((l, i) => (
        <text key={l} x={xPos(i, labels.length)} y={H - 5} fontSize="7" textAnchor="middle" fill="#ffffff" fillOpacity="0.45" className="font-mono">
          {l.slice(5)}
        </text>
      ))}
      <text x={W - PAD.r} y={PAD.t - 3} fontSize="7" textAnchor="end" fill="#ffffff" fillOpacity="0.4" className="font-mono">
        {unit}
      </text>
    </svg>
  );
}

/** Balken-Chart (Volumen pro Woche in Tonnen). */
function BarChart({ weeks }: { weeks: ProgressWeek[] }) {
  const data = weeks.filter((w) => w.sets > 0).slice(-8);
  if (data.length === 0) return <p className="text-xs text-base-content/50">Noch keine Trainings geloggt.</p>;
  const max = Math.max(...data.map((w) => w.volume), 1);
  const bw = (W - PAD.l - PAD.r) / data.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-32 w-full" role="img" aria-label="Volumen pro Woche">
      <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="#ffffff" strokeOpacity="0.15" />
      <text x={2} y={PAD.t + 2} fontSize="7" fill="#ffffff" fillOpacity="0.4" className="font-mono">
        {Math.round((max / 1000) * 10) / 10} t
      </text>
      {data.map((w, i) => {
        const h = ((H - PAD.t - PAD.b) * w.volume) / max;
        return (
          <g key={w.weekStart}>
            <rect x={PAD.l + i * bw + 2} y={H - PAD.b - h} width={Math.max(2, bw - 4)} height={h} rx="2" fill="#FF6B00" fillOpacity={0.85}>
              <title>{`${w.weekStart}: ${Math.round(w.volume / 100) / 10} t · ${w.sets} Sätze`}</title>
            </rect>
            <text x={PAD.l + i * bw + bw / 2} y={H - 5} fontSize="7" textAnchor="middle" fill="#ffffff" fillOpacity="0.45" className="font-mono">
              {w.weekStart.slice(5)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** ACWR pro Woche als Linie mit Sweet-Spot-Band (CFG.ADAPTATION.sweetSpot). */
function AcwrChart({ weeks }: { weeks: ProgressWeek[] }) {
  const data = weeks.filter((w) => w.acwr != null).slice(-8) as (ProgressWeek & { acwr: number })[];
  if (data.length < 2) return <p className="text-xs text-base-content/50">ACWR-Verlauf erscheint ab 2 Wochen mit Belastung.</p>;
  const max = 2;
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const [ssLo, ssHi] = CFG.ADAPTATION.sweetSpot;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-32 w-full" role="img" aria-label="ACWR pro Woche">
      {/* Sweet-Spot-Band */}
      <rect x={PAD.l} y={y(ssHi)} width={W - PAD.l - PAD.r} height={y(ssLo) - y(ssHi)} fill="#22C55E" fillOpacity="0.12" />
      <text x={W - PAD.r} y={y(ssHi) + 8} fontSize="7" textAnchor="end" fill="#22C55E" className="font-mono">
        Sweet Spot {ssLo}–{ssHi}
      </text>
      {/* Überlastungsschwelle */}
      <line x1={PAD.l} x2={W - PAD.r} y1={y(1.3)} y2={y(1.3)} stroke="#F59E0B" strokeOpacity="0.6" strokeDasharray="3 3" />
      <polyline
        points={data.map((w, i) => `${xPos(i, data.length)},${y(w.acwr)}`).join(' ')}
        fill="none"
        stroke="#60A5FA"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {data.map((w, i) => (
        <g key={w.weekStart}>
          <circle cx={xPos(i, data.length)} cy={y(w.acwr)} r="2.6" fill={w.acwr > 1.3 ? '#F59E0B' : '#60A5FA'}>
            <title>{`${w.weekStart}: ACWR ${w.acwr.toFixed(2)}`}</title>
          </circle>
          <text x={xPos(i, data.length)} y={H - 5} fontSize="7" textAnchor="middle" fill="#ffffff" fillOpacity="0.45" className="font-mono">
            {w.weekStart.slice(5)}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function ProgressCharts() {
  const [data, setData] = useState<ProgressResponse | null>(null);
  useEffect(() => {
    api.getProgress().then(setData).catch(console.error);
  }, []);
  if (!data) return null;

  const e1rmSeries = data.e1rm.map((s, i) => ({
    name: s.name,
    color: SERIES_COLORS[i % SERIES_COLORS.length] ?? '#FF6B00',
    pts: s.points.map((p) => ({ label: p.date, v: p.e1rm })),
  }));

  return (
    <>
      {e1rmSeries.length > 0 && (
        <Card compact className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Kraftverlauf (geschätztes 1RM)</h2>
            <span className="text-xs uppercase tracking-[0.14em] text-base-content/50">Brzycki</span>
          </div>
          <LineChart series={e1rmSeries} unit="kg" />
          <ul className="flex flex-wrap gap-x-3 gap-y-1">
            {e1rmSeries.map((s) => {
              const d = s.pts.length >= 2 ? s.pts[s.pts.length - 1]!.v - s.pts[0]!.v : 0;
              return (
                <li key={s.name} className="flex items-center gap-1.5 text-xs">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
                  <span className="text-base-content/80">{s.name}</span>
                  <span className={`font-mono font-semibold ${d > 0 ? 'text-success' : 'text-base-content/50'}`}>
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
      </Card>

      {data.milestones.length > 0 && (
        <Card compact className="space-y-2">
          <h2 className="font-semibold">Meilensteine — neue Top-Gewichte</h2>
          <ul className="space-y-1.5">
            {data.milestones.map((m) => (
              <li key={`${m.exercise_id}@${m.date}`} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{m.name}</span>
                  <span className="text-base-content/60">
                    {' '}
                    — {m.weight_kg} kg × {m.reps}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-xs text-base-content/50">{m.date}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
