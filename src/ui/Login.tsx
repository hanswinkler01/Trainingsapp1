import { useState } from 'react';
import { ApiError, api, type User } from '../api';
import { IconDumbbell } from './icons';

/**
 * Login-Screen — Multi-User wie in der Meal-Prep-App: E-Mail + Passwort,
 * Tab-Wechsel zu Registrierung. Bei der Registrierung muss die
 * Datenschutzerklärung bestätigt werden (DSGVO-Einwilligung), Link öffnet
 * die Datenschutz-Ansicht als Overlay.
 */
export function Login({ onSuccess, onShowDatenschutz }: { onSuccess: (u: User) => void; onShowDatenschutz: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      if (mode === 'register' && !consent) {
        setError('Bitte bestätige, dass du die Datenschutzerklärung gelesen hast.');
        return;
      }
      const d = mode === 'login' ? await api.login(email, password) : await api.register(name, email, password, consent);
      onSuccess(d.user);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) setError('Zu viele Versuche — bitte in 15 Minuten erneut versuchen.');
      else setError(err instanceof ApiError ? err.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4">
      <div className="card border border-base-300 bg-base-100 p-6 shadow-card">
        <div className="mb-4 flex items-center gap-2">
          <IconDumbbell size={24} />
          <h1 className="text-2xl font-bold">Traningsapp</h1>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-full bg-base-200 p-1 text-sm">
          <button
            className={`btn btn-sm rounded-full ${mode === 'login' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => { setMode('login'); setError(''); }}
          >
            Anmelden
          </button>
          <button
            className={`btn btn-sm rounded-full ${mode === 'register' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => { setMode('register'); setError(''); }}
          >
            Registrieren
          </button>
        </div>

        {error && <p className="mb-2 text-sm text-error">{error}</p>}

        {mode === 'register' && (
          <input
            className="input field-3d mb-2 w-full"
            placeholder="Name"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
        <input
          type="email"
          className="input field-3d mb-2 w-full"
          placeholder="E-Mail"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input
          type="password"
          autoFocus
          className="input field-3d w-full"
          placeholder={mode === 'register' ? 'Passwort (min. 8 Zeichen)' : 'Passwort'}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          minLength={mode === 'register' ? 8 : undefined}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void submit()}
        />

        {mode === 'register' && (
          <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="checkbox checkbox-sm mt-0.5 checkbox-primary"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            <span>
              Ich habe die{' '}
              <button type="button" className="link link-primary" onClick={onShowDatenschutz}>
                Datenschutzerklärung
              </button>{' '}
              gelesen und bin einverstanden, dass meine Daten (inkl. Trainings-, Ernährungs- und Gewichtsdaten) zur
              Bereitstellung der App auf dem Server gespeichert werden.
            </span>
          </label>
        )}

        <button className="btn btn-3d btn-primary mt-4 w-full" onClick={() => void submit()} disabled={busy || !email || !password || (mode === 'register' && !name)}>
          {busy ? '…' : mode === 'login' ? 'Anmelden' : 'Konto erstellen'}
        </button>
      </div>
      <p className="mt-4 text-center text-xs text-base-content/50">
        <button type="button" className="link link-hover" onClick={onShowDatenschutz}>
          Datenschutzerklärung
        </button>
      </p>
    </div>
  );
}
