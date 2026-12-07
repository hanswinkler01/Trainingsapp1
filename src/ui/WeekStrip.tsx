import { todayISO, type ScheduleInfo } from '../api';

/**
 * WeekStrip — Wochenplan (Mo–So) mit einem Punkt pro Trainingstag.
 *
 * Heute ist hervorgehoben; Klick auf einen Trainingstag: heute → Session starten,
 * andere Tage → Tag in der Vorschau unten aufklappen.
 */

const WD_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

function isoOf(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function WeekStrip({
  schedule,
  doneDates,
  onSelectDay,
  onStartToday,
}: {
  schedule: ScheduleInfo;
  doneDates?: ReadonlySet<string>;
  onSelectDay: (date: string) => void;
  onStartToday: () => void;
}) {
  const today = todayISO();
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const trainingWds = new Set(schedule.days.map((d) => d.weekday));

  const cells = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const iso = isoOf(d);
    const wd = (d.getDay() + 6) % 7;
    const ov = schedule.overrides.find((o) => o.date === iso);
    const eff = ov ? ov.weekday : wd;
    const isTraining = eff >= 0 && trainingWds.has(eff);
    return { iso, wd, dayNum: d.getDate(), isTraining, isDone: doneDates?.has(iso) ?? false, label: isTraining ? schedule.planLabels?.[eff] ?? '' : '', isToday: iso === today };
  });

  return (
    <section className="card border border-base-300 bg-base-100 p-4 shadow-card">
      <h2 className="font-semibold">Diese Woche</h2>
      <div className="mt-2 grid grid-cols-7 gap-1">
        {cells.map((c) => (
          <button
            key={c.iso}
            className={`flex flex-col items-center rounded-lg border px-1 py-2 text-center ${
              c.isToday ? 'border-primary bg-primary/10' : 'border-base-300 bg-base-200 hover:bg-base-300'
            }`}
            title={c.isDone ? `${c.iso} · abgeschlossen` : c.isTraining ? `${c.iso} · ${c.label}` : `${c.iso} · Ruhetag`}
            onClick={() => (c.isToday && c.isTraining ? onStartToday() : c.isTraining ? onSelectDay(c.iso) : undefined)}
          >
            <span className="text-[10px] uppercase tracking-wider text-base-content/50">{WD_SHORT[c.wd]}</span>
            <span className={`text-sm font-semibold ${c.isToday ? 'text-primary' : ''}`}>{c.dayNum}</span>
            {c.isDone ? (
              <span className="mt-1 flex h-4 w-4 items-center justify-center rounded-full bg-success text-[10px] font-bold text-success-content" aria-label="Training abgeschlossen">
                ✓
              </span>
            ) : (
              <span className={`mt-1 h-1.5 w-1.5 rounded-full ${c.isTraining ? 'bg-primary' : 'bg-base-content/20'}`} aria-label={c.isTraining ? 'Trainingstag' : 'Ruhetag'} />
            )}
            <span className="mt-0.5 w-full truncate text-[9px] text-base-content/50">{c.isTraining ? c.label : ''}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
