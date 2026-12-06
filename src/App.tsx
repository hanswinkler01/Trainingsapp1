import { useEffect, useState } from 'react';
import { api, type ProfileRow } from './api';
import { Dashboard } from './ui/Dashboard';
import { Workout } from './ui/Workout';
import { NutritionTracker } from './ui/NutritionTracker';
import { ProfileSetup } from './ui/ProfileSetup';
import { Settings } from './ui/Settings';
import { Login } from './ui/Login';
import { IconHome, IconDumbbell, IconMeal, IconUser } from './ui/icons';

/**
 * App-Shell — Mobile-First (max-w-md, Bottom-Nav), dunkles Theme (data-theme="mci").
 * Tabs: Heute · Workout · Essen · Einstellungen.
 * Auth: wenn der Server APP_PASSWORD verlangt und keine Session besteht, wird
 * zuerst der Login-Screen angezeigt (alle API-Daten sind serverseitig geschützt).
 * Daten kommen live von der API (SQLite), Empfehlungen direkt aus shared/algorithm.js.
 */

type Tab = 'dashboard' | 'workout' | 'nutrition' | 'settings';

const TABS: { id: Tab; label: string; icon: (p: { size?: number }) => JSX.Element }[] = [
  { id: 'dashboard', label: 'Heute', icon: IconHome },
  { id: 'workout', label: 'Workout', icon: IconDumbbell },
  { id: 'nutrition', label: 'Essen', icon: IconMeal },
  { id: 'settings', label: 'Profil', icon: IconUser },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [auth, setAuth] = useState<{ required: boolean; authenticated: boolean } | undefined>(undefined);
  const [profile, setProfile] = useState<ProfileRow | null | undefined>(undefined);

  const loadAuth = () => api.getAuth().then(setAuth).catch(() => setAuth({ required: false, authenticated: true }));
  useEffect(() => {
    loadAuth();
  }, []);
  useEffect(() => {
    if (auth?.authenticated) {
      api.getProfile().then((r) => setProfile(r.profile)).catch(() => setProfile(null));
    }
  }, [auth?.authenticated]);

  if (auth === undefined) {
    return <div className="p-8 text-center text-base-content/60">Lade…</div>;
  }
  if (auth.required && !auth.authenticated) {
    return <Login onSuccess={loadAuth} />;
  }
  if (profile === undefined) {
    return <div className="p-8 text-center text-base-content/60">Lade…</div>;
  }
  if (profile === null) {
    return <ProfileSetup onSaved={setProfile} />;
  }

  return (
    <>
      <main className="mx-auto min-h-screen max-w-md px-4 pt-4 pb-28">
        {tab === 'dashboard' && <Dashboard profile={profile} onNavigate={setTab} />}
        {tab === 'workout' && <Workout />}
        {tab === 'nutrition' && <NutritionTracker profile={profile} />}
        {tab === 'settings' && <Settings profile={profile} onLoggedOut={loadAuth} />}
      </main>
      <nav
        className="nav-3d fixed bottom-3 left-3 right-3 z-10 flex items-center justify-around rounded-full border border-base-300 bg-base-100 px-2 py-2 shadow-card"
        aria-label="Hauptnavigation"
      >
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
                setTab(t.id);
              }}
            >
              <Icon size={17} />
              <span className="text-xs">{t.label}</span>
            </a>
          );
        })}
      </nav>
    </>
  );
}
