import { useState } from 'react';
import { api } from '../api';
import { IconDumbbell } from './icons';

/** Login-Screen — wird angezeigt, wenn der Server APP_PASSWORD verlangt und keine Session besteht. */
export function Login({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await api.login(password);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error && err.message.includes('429') ? 'Zu viele Fehlversuche — 15 Minuten gesperrt.' : 'Falsches Passwort.');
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
        <p className="mb-4 text-sm text-base-content/60">Bitte Passwort eingeben.</p>
        <input
          type="password"
          autoFocus
          className="input field-3d w-full"
          placeholder="Passwort / PIN"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void submit()}
        />
        {error && <p className="mt-2 text-sm text-error">{error}</p>}
        <button className="btn btn-3d btn-primary mt-4 w-full" onClick={() => void submit()} disabled={busy || !password}>
          {busy ? '…' : 'Anmelden'}
        </button>
      </div>
    </div>
  );
}
