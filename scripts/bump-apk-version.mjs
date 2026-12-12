// scripts/bump-apk-version.mjs — erhoeht versionCode in apk-version.json um 1 (versionName 1.0.x suivante).
// Aufruf: npm run apk:bump  (vor npm run apk:version + build + APK-Build, siehe MEMORY.md)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'apk-version.json');
const v = JSON.parse(readFileSync(file, 'utf8'));
v.versionCode = Number(v.versionCode) + 1;
const parts = String(v.versionName).split('.');
parts[parts.length - 1] = String(Number(parts[parts.length - 1]) + 1);
v.versionName = parts.join('.');
writeFileSync(file, JSON.stringify(v, null, 2) + '\n');
console.log(`apk-version gebumpt: versionCode=${v.versionCode} versionName=${v.versionName}`);
