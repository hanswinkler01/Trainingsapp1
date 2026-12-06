import { useState } from 'react';
import { api, type User } from '../api';

/**
 * Datenschutzerklärung — als Overlay (die App hat keine Router-Seiten, sondern Tabs).
 * Inhaltlich wie in der Meal-Prep-App, angepasst auf die Trainingsdaten der Fitness-App.
 * Eingeloggte User können hier direkt ihren Account löschen (DSGVO: Recht auf Löschung).
 */
export function Datenschutz({
  user,
  onClose,
  onAccountDeleted,
}: {
  user: User | null;
  onClose: () => void;
  onAccountDeleted: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function onDeleteAccount() {
    if (!window.confirm('Account wirklich löschen? Alle deine Trainings-, Ernährungs- und Gewichtsdaten werden unwiderruflich entfernt.')) return;
    setDeleting(true);
    setMsg(null);
    try {
      await api.deleteAccount();
      onAccountDeleted();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Löschen fehlgeschlagen');
      setDeleting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-base-100" role="dialog" aria-modal="true" aria-label="Datenschutzerklärung">
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-6 sm:px-6">
        <div className="flex items-start justify-between">
          <h1 className="text-2xl font-bold">Datenschutzerklärung</h1>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Schließen">
            ✕
          </button>
        </div>

        <section className="card border border-base-300 bg-base-100 p-5 shadow-card">
          <h2 className="font-semibold">1. Verantwortlicher</h2>
          <p className="mt-1 text-sm leading-relaxed">
            Hans Winkler, E-Mail: <a className="link" href="mailto:h.winkler01@outlook.de">h.winkler01@outlook.de</a> —
            verantwortlich für die Verarbeitung deiner personenbezogenen Daten in dieser App (Traningsapp).
          </p>
        </section>

        <section className="card border border-base-300 bg-base-100 p-5 shadow-card">
          <h2 className="font-semibold">2. Welche Daten verarbeitet werden</h2>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-relaxed">
            <li>
              <strong>Account-Daten:</strong> Name, E-Mail-Adresse, Passwort (nur als bcrypt-Hash gespeichert)
            </li>
            <li>
              <strong>Trainingsdaten:</strong> deine Workout-Logs (Übung, Gewicht, Wdh., RIR), Trainingstage und
              Verschiebungen — nur für dich sichtbar
            </li>
            <li>
              <strong>Ernährungsdaten:</strong> deine Mahlzeiten mit Kalorien und Makros
            </li>
            <li>
              <strong>Gewichtsverlauf:</strong> dein tägliches Körpergewicht mit Datum — nur für dich sichtbar
            </li>
            <li>
              <strong>Profil:</strong> Ziel, Geschlecht, Alter, Größe, Körperfett (optional), Aktivitätslevel sowie die daraus
              berechneten Kalorien-/Makroziele
            </li>
            <li>
              <strong>Übungs-Anleitungen:</strong> statische Texte (Ausführung, Zielmuskel, Tipps) je Übung — einmalig beim Build aus der
              deutschen Wikipedia (de.wikipedia.org, Lizenz CC BY-SA 4.0) bezogen und lokal in der DB gespeichert; Quelle und Lizenz
              sind pro Übung in der App einsehbar. Zur Laufzeit werden dazu keine Daten übertragen.
            </li>
            <li>
              <strong>Server-Logs:</strong> IP-Adresse, Zeitstempel, abgerufene Seite (kurzzeitig, zur Sicherheit)
            </li>
          </ul>
          <p className="mt-2 text-sm leading-relaxed">
            Alle Nutzerdaten sind <strong>strikt pro Account getrennt</strong> (Zugriff nur mit deinem Login) und werden{' '}
            <strong>an keine dritte Stelle weitergegeben</strong>. Es gibt <strong>keine Cookies, kein Tracking und keine
            Analyse-Tools</strong> — das Login-Token liegt nur in deinem Browser (localStorage).
          </p>
        </section>

        <section className="card border border-base-300 bg-base-100 p-5 shadow-card">
          <h2 className="font-semibold">3. Zweck und Rechtsgrundlage</h2>
          <p className="mt-1 text-sm leading-relaxed">
            Verarbeitung zur Bereitstellung der App (Account, Speichern deiner Daten): Art. 6 Abs. 1 lit. b DSGVO
            (Vertragserfüllung). Die Einwilligung zur Speicherung holst du bei der Registrierung aktiv ein.
          </p>
        </section>

        <section className="card border border-base-300 bg-base-100 p-5 shadow-card">
          <h2 className="font-semibold">4. Hosting</h2>
          <p className="mt-1 text-sm leading-relaxed">
            Hetzner Online GmbH, Falkenstein, Deutschland (AVV vorhanden). Die SQLite-Datenbank liegt ausschließlich auf diesem
            Server in Deutschland. Tägliches Backup, Aufbewahrung 14 Tage.
          </p>
        </section>

        <section className="card border border-base-300 bg-base-100 p-5 shadow-card">
          <h2 className="font-semibold">5. Speicherdauer</h2>
          <p className="mt-1 text-sm leading-relaxed">
            Bis zur Löschung deines Accounts bzw. solange du die App nutzt. Beim Löschen des Accounts werden alle deine Daten —
            inklusive Workout-Logs, Ernährungs- und Gewichtsdaten — unwiderruflich entfernt. Backups werden nach 14 Tagen
            automatisch gelöscht.
          </p>
        </section>

        <section className="card border border-base-300 bg-base-100 p-5 shadow-card">
          <h2 className="font-semibold">6. Deine Rechte</h2>
          <p className="mt-1 text-sm leading-relaxed">
            Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit, Widerruf einer Einwilligung
            sowie Beschwerde bei der zuständigen Aufsichtsbehörde (Art. 15–21, 77 DSGVO).
          </p>
          {user && (
            <div className="pt-3">
              <button className="btn btn-error btn-sm" onClick={() => void onDeleteAccount()} disabled={deleting}>
                {deleting ? 'Lösche…' : 'Account löschen (alle Daten entfernen)'}
              </button>
              {msg && <p className="mt-2 text-sm text-error">{msg}</p>}
            </div>
          )}
          {!user && (
            <p className="pt-3 text-sm leading-relaxed">
              Zum Löschen deines Accounts: anmelden und dann hier den Button nutzen — oder per E-Mail an den Verantwortlichen.
            </p>
          )}
        </section>

        <p className="pb-8 text-sm text-base-content/60">Stand: Dezember 2026. Änderungen dieser Erklärung werden an dieser Stelle veröffentlicht.</p>
      </div>
    </div>
  );
}
