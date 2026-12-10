import type { CapacitorConfig } from '@capacitor/cli';

/**
 * capacitor.config.ts — App-Wrapper (Spec §1/§2: V2 braucht Capacitor, damit
 * Health Connect aus der App erreichbar ist; reine Browser-PWA kann das nicht).
 *
 * - webDir 'dist' (Vite-Build), androidScheme https
 * - Eigenes Health-Connect-Plugin (kein Community-Plugin nötig):
 *   android/app/src/main/java/de/einfachvorgekocht/fitness/HealthConnectPlugin.kt
 *   liest Schlaf / HRV / Schritte / HF / Exercise-Sessions der letzten N Tage
 *   und liefert sie als Sync-Payload fürs Backend (POST /api/recovery/sync).
 */
const config: CapacitorConfig = {
  appId: 'de.einfachvorgekocht.fitness',
  appName: 'Trainingsapp',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
