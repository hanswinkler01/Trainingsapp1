import { IconCalendar, IconCoach, IconHome, IconMeal, IconPlan, IconStats, IconUser } from './icons';

export type Tab = 'today' | 'plan' | 'coach' | 'nutrition' | 'calendar' | 'progress' | 'profile';

const TABS: { id: Tab; label: string; icon: (p: { size?: number }) => JSX.Element }[] = [
  { id: 'today', label: 'Heute', icon: IconHome },
  { id: 'plan', label: 'Plan', icon: IconPlan },
  { id: 'coach', label: 'Coach', icon: IconCoach },
  { id: 'nutrition', label: 'Essen', icon: IconMeal },
  { id: 'calendar', label: 'Kalender', icon: IconCalendar },
  { id: 'progress', label: 'Fortschritt', icon: IconStats },
  { id: 'profile', label: 'Profil', icon: IconUser },
];

export function Nav({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <nav className="nav-3d fixed bottom-3 left-1/2 -translate-x-1/2 bg-base-100 border border-base-300 rounded-full px-3 py-2 shadow-card z-10" aria-label="Hauptnavigation">
      {TABS.map((t) => {
        const Icon = t.icon;
        const active = tab === t.id;
        return (
          <a
            key={t.id}
            href={`#${t.id}`}
            className={active ? 'active flex items-center gap-1.5' : 'flex items-center gap-1.5'}
            aria-current={active ? 'page' : undefined}
            onClick={(ev) => {
              ev.preventDefault();
              onChange(t.id);
            }}
          >
            <Icon size={18} />
            <span className="text-sm">{t.label}</span>
          </a>
        );
      })}
    </nav>
  );
}
