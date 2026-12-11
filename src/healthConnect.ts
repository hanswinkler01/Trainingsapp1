import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * src/healthConnect.ts — Bridge zum eigenen Capacitor-Plugin (V2, Spec §2).
 *
 * Datenfluss: Xiaomi-Uhr → Mi Fitness → Health Connect → HealthConnectPlugin
 * (android/.../HealthConnectPlugin.java) → dieses Modul → POST /api/recovery/sync.
 * Google Fit REST API wird nicht verwendet (wird Ende 2026 abgeschaltet).
 *
 * Im Browser (PWA ohne Wrapper) ist Health Connect nicht erreichbar —
 * dort greift der manuelle Check-in (Fallback, Spec §1).
 */

export interface WatchMetric {
  date: string; // yyyy-mm-dd
  schlaf_h?: number;
  hrv_ms?: number;
  schritte?: number;
}

export interface WatchCardio {
  date: string;
  dauer_min: number;
  hf_avg?: number | null;
}

export interface WatchSyncPayload {
  metrics: WatchMetric[];
  cardio: WatchCardio[];
}

interface HealthConnectPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  requestHealthPermissions(): Promise<{ granted: boolean }>;
  readLastNDays(options: { days: number }): Promise<WatchSyncPayload>;
}

const HealthConnect = registerPlugin<HealthConnectPlugin>('HealthConnect');

/** Nur im Capacitor-Wrapper (installierte App) steht Health Connect zur Verfügung. */
export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

/** Liest die letzten `days` Tage aus Health Connect (Schlaf/HRV/Schritte + Cardio-Sessions). */
export async function readWatchLastDays(days = 7): Promise<WatchSyncPayload> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('Watch-Sync nur in der installierten App verfügbar — im Browser bitte manuell eintragen');
  }
  const avail = await HealthConnect.isAvailable();
  if (!avail.available) {
    throw new Error('Health Connect nicht verfügbar — Android 14+ (integriert) oder Health-Connect-App installieren');
  }
  const perm = await HealthConnect.requestHealthPermissions();
  if (!perm.granted) {
    throw new Error('Health-Connect-Berechtigungen nicht vollständig erteilt');
  }
  return HealthConnect.readLastNDays({ days });
}
