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
  requestHealthPermissions(): Promise<{ granted: boolean; missing?: string[]; missingOptional?: string[] }>;
  grantedPermissions(): Promise<{ granted: string[]; missing: string[]; missingOptional?: string[] }>;
  readLastNDays(options: { days: number }): Promise<WatchSyncPayload>;
}

const PERM_LABELS: Record<string, string> = {
  'android.permission.health.READ_SLEEP': 'Schlaf',
  'android.permission.health.READ_HRV': 'HRV',
  'android.permission.health.READ_STEPS': 'Schritte',
  'android.permission.health.READ_HEART_RATE': 'Herzfrequenz',
  'android.permission.health.READ_EXERCISE': 'Aktivität/Workouts',
};

// Pflicht: ohne diese Daten kein sinnvoller Sync (Schlaf, HF, Workouts/TRIMP).
const REQUIRED_PERMS = [
  'android.permission.health.READ_SLEEP',
  'android.permission.health.READ_HEART_RATE',
  'android.permission.health.READ_EXERCISE',
];
// Optional: z. B. HRV bei Uhren ohne HRV-Sensor — Sync läuft auch ohne diese Daten.
const OPTIONAL_PERMS = [
  'android.permission.health.READ_HRV',
  'android.permission.health.READ_STEPS',
];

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
  // Nur Pflicht-Permissions blockieren. Optionale (HRV, Schritte) fehlen z. B. bei
  // Uhren ohne HRV-Sensor — der Sync läuft dann eben ohne diese Daten.
  const missingRequired = (perm.missing ?? []).filter((m) => REQUIRED_PERMS.includes(m));
  if (!perm.granted || missingRequired.length > 0) {
    const missing = missingRequired.map((m) => PERM_LABELS[m] ?? m).join(', ');
    throw new Error(`Health-Connect-Berechtigungen fehlen: ${missing || 'unbekannt'} — in den Health-Connect-Einstellungen „Alle erlauben"`);
  }
  const missingOptional = (perm.missingOptional ?? []).filter((m) => OPTIONAL_PERMS.includes(m));
  if (missingOptional.length > 0) {
    console.info('Watch-Sync ohne optionale Daten:', missingOptional.map((m) => PERM_LABELS[m] ?? m).join(', '));
  }
  return HealthConnect.readLastNDays({ days });
}
