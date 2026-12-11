import { useEffect, useState } from 'react';
import { api, getToken, type ProfileRow, type User } from './api';
import { Dashboard } from './ui/Dashboard';
import { Workout } from './ui/Workout';
import { NutritionTracker } from './ui/NutritionTracker';
import { ProfileSetup } from './ui/ProfileSetup';
import { Settings } from './ui/Settings';
import { Login } from './ui/Login';
import { Datenschutz } from './ui/Datenschutz';
import { IconHome, IconDumbbell, IconMeal, IconUser } from './ui/icons';

/**
 * App-Shell — Mobile-First (max-w-md, Bottom-Nav), Theme „mci-glow" (Corporate Design MCI Dark + Glow, design-mci/).
 * Tabs: Heute · Workout · Essen · Profil (Einstellungen).
 *
 * Auth (Multi-User wie in der Meal-Prep-App): JWT-Token in localStorage, beim Start
 * wird /api/auth/me geprüft. Ohne gültigen Token erscheint der Login-/Registrier-Screen.
 * Alle API-Daten sind serverseitig pro User getrennt und per Bearer-Token geschützt.
 * Ohne Profil (neu registriert oder Onboarding-Neustart) erscheint der Profil-Setup.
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
  const [user, setUser] = useState<User | null | undefined>(undefined); // undefined = lädt
  const [profile, setProfile] = useState<ProfileRow | null | undefined>(undefined);
  const [showDatenschutz, setShowDatenschutz] = useState(false);

  // Session prüfen: Token vorhanden -> /api/auth/me, sonst Login-Screen.
  // Timeout: in der APK kann ein hängender Request (z. B. API nicht erreichbar)
  // sonst ewig „Lade…" anzeigen — nach 8 s -> Login-Screen.
  useEffect(() => {
    if (!getToken()) {
      setUser(null);
      return;
    }
    let cancelled = false;
    const timeout = setTimeout(() => {
      if (!cancelled) setUser(null);
    }, 8000);
    api
      .me()
      .then((d) => {
        if (!cancelled) setUser(d.user);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, []);

  useEffect(() => {
    if (user) {
      api.getProfile().then((r) => setProfile(r.profile)).catch(() => setProfile(null));
    }
  }, [user]);

  if (user === undefined) {
    return <div className="p-8 text-center text-base-content/60">Lade…</div>;
  }
  if (!user) {
    return (
      <>
        <Login onSuccess={setUser} onShowDatenschutz={() => setShowDatenschutz(true)} />
        {showDatenschutz && <Datenschutz user={null} onClose={() => setShowDatenschutz(false)} onAccountDeleted={() => setUser(null)} />}
      </>
    );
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
        {tab === 'settings' && (
          <Settings
            profile={profile}
            user={user}
            onLoggedOut={() => setUser(null)}
            onProfileReset={() => setProfile(null)}
            onProfileChanged={setProfile}
            onShowDatenschutz={() => setShowDatenschutz(true)}
          />
        )}
        <footer className="mt-8 pb-2 text-center">
          <button type="button" className="link link-hover text-xs text-base-content/50" onClick={() => setShowDatenschutz(true)}>
            Datenschutzerklärung
          </button>
        </footer>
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
      {showDatenschutz && (
        <Datenschutz user={user} onClose={() => setShowDatenschutz(false)} onAccountDeleted={() => setUser(null)} />
      )}
    </>
  );
}
