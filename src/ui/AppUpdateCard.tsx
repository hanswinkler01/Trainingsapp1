import { useEffect, useState } from 'react';
import {
  checkApkUpdate,
  downloadAndInstallApk,
  isNativeApp,
  openInstallPermissionSettings,
  type ApkDownloadProgress,
  type ApkUpdateInfo,
} from '../appUpdate';
import { Card, Btn } from './components';

/**
 * AppUpdateCard — Self-Update der APK (nur im Capacitor-Wrapper sichtbar).
 *
 * Die APK buendelt die Web-App lokal — deshalb meldet diese Karte, wenn auf dem Server
 * eine neuere APK liegt (/app-version.json), laedt sie und startet den Android-Installer.
 * Update statt Neuinstallation: gleiche Signatur, App-Daten bleiben erhalten.
 */
export function AppUpdateCard() {
  const native = isNativeApp();
  const [info, setInfo] = useState<ApkUpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const [needsPerm, setNeedsPerm] = useState(false);

  const check = async () => {
    setChecking(true);
    setMsg('');
    try {
      const r = await checkApkUpdate();
      setInfo(r);
      // Feedback auch ohne Update — sonst wirkt der Tap wie "passiert nichts"
      if (r && !r.updateAvailable) {
        setMsg(`Du hast die aktuelle Version v${r.currentVersionName} (Code ${r.currentVersionCode}) — kein Update verfügbar.`);
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Update-Check fehlgeschlagen');
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (native) void check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [native]);

  const install = async () => {
    if (!info) return;
    setInstalling(true);
    setProgress(0);
    setMsg('');
    setNeedsPerm(false);
    try {
      await downloadAndInstallApk(info, (p: ApkDownloadProgress) => setProgress(p.percent));
      setMsg('Installer geöffnet — bitte „Aktualisieren" bestätigen. Deine Daten bleiben erhalten.');
    } catch (e) {
      if (e instanceof Error && e.message === 'INSTALL_PERMISSION_REQUIRED') {
        setNeedsPerm(true);
        setMsg('„Unbekannte Apps installieren" ist noch nicht erlaubt — bitte in den Einstellungen erlauben und danach erneut versuchen.');
      } else {
        setMsg(e instanceof Error ? e.message : 'Update fehlgeschlagen');
      }
    } finally {
      setInstalling(false);
    }
  };

  if (!native) return null;

  return (
    <Card compact>
      <h2 className="font-semibold">App-Update</h2>
      <p className="mt-1 text-xs text-base-content/60">
        Installierte Version: {info ? `v${info.currentVersionName} (Code ${info.currentVersionCode})` : '…'}
        {info?.updateAvailable && (
          <span className="ml-1 font-medium text-warning">
            — Update verfügbar: v{info.latestVersionName} (Code {info.latestVersionCode})
          </span>
        )}
      </p>
      {installing && progress !== null && (
        <progress className="progress progress-primary mt-2 w-full" value={progress} max={100} />
      )}
      {msg && <p className="mt-2 text-xs text-base-content/70">{msg}</p>}
      <div className="mt-3 flex gap-2">
        {info?.updateAvailable ? (
          <Btn variant="primary" className="flex-1" onClick={() => void install()} disabled={installing}>
            {installing ? `Lädt… ${progress ?? 0} %` : `Update installieren (v${info.latestVersionName})`}
          </Btn>
        ) : (
          <Btn variant="outline" className="flex-1" onClick={() => void check()} disabled={checking}>
            {checking ? 'Prüfe…' : 'Auf Update prüfen'}
          </Btn>
        )}
        {needsPerm && (
          <Btn variant="outline" onClick={() => void openInstallPermissionSettings()}>
            Zu den Einstellungen
          </Btn>
        )}
      </div>
    </Card>
  );
}
