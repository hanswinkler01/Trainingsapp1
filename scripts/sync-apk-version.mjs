// scripts/sync-apk-version.mjs — schreibt die APK-Version aus apk-version.json (Repo-Root)
// an die beiden Stellen, die sie brauchen:
//   1. public/app-version.json        -> wird ins Web-Bundle kopiert und auf dem Server
//                                          unter /app-version.json ausgeliefert (Update-Check der App)
//   2. android/app/apk-version.properties -> liest android/app/build.gradle als versionCode/versionName
// Aufruf: npm run apk:version  (vor npm run build + cap sync + gradle assembleDebug)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const v = JSON.parse(readFileSync(join(root, 'apk-version.json'), 'utf8'));
const versionCode = Number(v.versionCode);
const versionName = String(v.versionName);
if (!Number.isInteger(versionCode) || versionCode < 1) throw new Error('apk-version.json: versionCode fehlt/ungueltig');

const appVersion = {
  versionCode,
  versionName,
  url: 'app-debug.apk',
  updatedAt: new Date().toISOString(),
};
mkdirSync(join(root, 'public'), { recursive: true });
writeFileSync(join(root, 'public', 'app-version.json'), JSON.stringify(appVersion, null, 2) + '\n');

writeFileSync(
  join(root, 'android', 'app', 'apk-version.properties'),
  `versionCode=${versionCode}\nversionName=${versionName}\n`,
);

console.log(`apk-version: versionCode=${versionCode} versionName=${versionName} -> public/app-version.json + android/app/apk-version.properties`);
