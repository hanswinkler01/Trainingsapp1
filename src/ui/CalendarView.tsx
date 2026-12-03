import { useState } from 'react';
import { monthCalendar, workoutDates } from '../domain/stats';
import { useStore } from '../state/store';
import { WEEKDAY_LABELS } from '../domain/planGenerator';

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

export function CalendarView() {
  const { state } = useStore();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());

  const days = monthCalendar(year, month, workoutDates(state.completed));
  // Kalenderblatt: führende Leerzellen bis Montag-start (weekday 0 = Montag)
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;

  return (
    <div className="mx-auto max-w-lg px-4 py-6">
      <p className="eyebrow mb-1">Kalender</p>
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-3xl font-bold">{MONTHS[month]} {year}</h1>
        <div className="flex gap-2">
          <button
            type="button"
            className="btn-3d btn-3d--sm btn-3d--outline"
            onClick={() => (month === 0 ? (setMonth(11), setYear((y) => y - 1)) : setMonth((m) => m - 1))}
            aria-label="Vorheriger Monat"
          >
            ←
          </button>
          <button
            type="button"
            className="btn-3d btn-3d--sm btn-3d--outline"
            onClick={() => (month === 11 ? (setMonth(0), setYear((y) => y + 1)) : setMonth((m) => m + 1))}
            aria-label="Nächster Monat"
          >
            →
          </button>
        </div>
      </div>

      <div className="card">
        <div className="grid grid-cols-7 gap-1 mb-2">
          {WEEKDAY_LABELS.map((d) => (
            <span key={d} className="text-center font-mono text-xs uppercase text-base-content/60">{d.slice(0, 2)}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: firstWeekday }, (_, i) => (
            <span key={`empty-${i}`} />
          ))}
          {days.map((d) => (
            <span
              key={d.date}
              className={`aspect-square flex items-center justify-center rounded-lg text-sm font-mono ${
                d.trained
                  ? 'bg-primary text-primary-content font-semibold shadow-[0_3px_0_color-mix(in_srgb,var(--p)_62%,black)]'
                  : d.today
                    ? 'border-2 border-primary text-primary font-semibold'
                    : 'text-base-content/70'
              }`}
            >
              {Number(d.date.slice(8, 10))}
            </span>
          ))}
        </div>
        <p className="mt-4 text-sm text-base-content/70 flex items-center gap-2">
          <span className="inline-block w-3 h-3 rounded bg-primary" aria-hidden="true" /> Trainingstag
        </p>
      </div>
    </div>
  );
}
