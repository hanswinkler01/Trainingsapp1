import { Capacitor, registerPlugin } from '@capacitor/core';
import { API_BASE } from './api';

/**
 * src/appUpdate.ts — Self-Update der APK (In-App-Update ohne Deinstallation).
 *
 * Die APK buendelt die Web-App lokal (cap sync), deshalb kommt ein Web-Update in der
 * installierten App nicht von allein an. Das native AppUpdatePlugin vergleicht dazu
 * /app-version.json auf dem Server mit dem versionCode der installierten App und kann
 * die neue APK laden + den Android-PackageInstaller starten (gleiche Signatur =>
 * Update, App-Daten bleiben erhalten).
 *
 * Nur im Capacitor-Wrapper verfuegbar; im Browser (PWA) meldet der Service Worker Updates.
 */

export interface ApkUpdateInfo {
  updateAvailable: boolean;
  currentVersionCode: number;
  currentVersionName: string;
  latestVersionCode: number;
  latestVersionName: string;
  url: string;
}

export interface ApkDownloadProgress {
  received: number;
  total: number;
  percent: number;
}

interface AppUpdatePlugin {
  checkForUpdate(options: { baseUrl: string }): Promise<ApkUpdateInfo>;
  canInstallPackages(): Promise<{ allowed: boolean }>;
  openInstallPermissionSettings(): Promise<{ opened: boolean }>;
  downloadAndInstall(options: { baseUrl: string; file: string }): Promise<{ installing: boolean; needsPermission: boolean }>;
  addListener(eventName: 'apkDownloadProgress', listener: (p: ApkDownloadProgress) => void): Promise<{ remove: () => void }>;
}

const AppUpdate = registerPlugin<AppUpdatePlugin>('AppUpdate');

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

/** Reine Vergleichsfunktion (getestet): Update noetig, wenn Server-versionCode hoeher. */
export function isUpdateAvailable(latestVersionCode: number, currentVersionCode: number): boolean {
  return latestVersionCode > currentVersionCode;
}

/** Prueft auf dem Server (/app-version.json), ob eine neuere APK vorliegt. Nur nativ. */
export async function checkApkUpdate(): Promise<ApkUpdateInfo | null> {
  if (!Capacitor.isNativePlatform()) return null;
  return AppUpdate.checkForUpdate({ baseUrl: API_BASE });
}

/** Laedt die neue APK und startet den Installer. Wirft, wenn Install-Permission fehlt. */
export async function downloadAndInstallApk(
  info: ApkUpdateInfo,
  onProgress?: (p: ApkDownloadProgress) => void,
): Promise<void> {
  if (!Capacitor.isNativePlatform()) throw new Error('APK-Update nur in der installierten App verfügbar');
  const perm = await AppUpdate.canInstallPackages();
  if (!perm.allowed) {
    throw new Error('INSTALL_PERMISSION_REQUIRED');
  }
  let removeListener: (() => void) | undefined;
  if (onProgress) {
    const sub = await AppUpdate.addListener('apkDownloadProgress', onProgress);
    removeListener = () => sub.remove();
  }
  try {
    const r = await AppUpdate.downloadAndInstall({ baseUrl: API_BASE, file: info.url });
    if (r.needsPermission) throw new Error('INSTALL_PERMISSION_REQUIRED');
    // installing=true: Android-PackageInstaller ist gestartet, ab hier uebernimmt das System
  } finally {
    removeListener?.();
  }
}

/** Oeffnet die Systemeinstellungen, in denen "Unbekannte Apps installieren" erlaubt wird. */
export async function openInstallPermissionSettings(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await AppUpdate.openInstallPermissionSettings();
}
