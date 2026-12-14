# AGENTS.md — Traningsapp

## Design-System (verbindlich für jeden Prompt)
- **[DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) ist verbindlich** — jeder Prompt in diesem Projekt hält sich strikt an die dort definierten Design-Tokens (exakte Hex-Farben, Typografie, Abstands-Skala, Border-Radius, Schatten, Button-/Karten-Komponenten) auf Basis des aktiven Corporate Designs `design-mci/` („MCI Dark + Glow", Theme `mci-glow`). Abweichungen nur nach expliziter Rücksprache mit dem User.
- `design-v2/` (H. v2 „Koralle“) gehört zu einem anderen Projekt und bleibt unberührt.

Wichtige Betriebsfakten für Agents an diesem Projekt (Stand 2026-12-06).

## Git / GitHub
- Remote: `git@github.com:hanswinkler01/Trainingsapp1.git` (SSH). Branch `feat/app-core`.
- Account-Login nur per Google-OAuth → **kein Passwort für git**; Push nur per SSH-Key (`~/.ssh/id_ed25519.pub`, bei GitHub registriert) oder PAT. Der GitHub-App-Connector ist schreibgeschützt (403).

## Deploy (VPS)
- Server `deploy@138.199.228.145` (Hetzner, key-only SSH; fail2ban bannt bei Fehlversuchen 10 Min).
- Live: **https://fitness.einfach-vorgekocht.de** (Caddy `fitness.{$DOMAIN}` → Container `fitness-app:3000`, Netz `deploy_default`). DNS: A-Record `fitness.einfach-vorgekocht.de` → 138.199.228.145 (netcup).
- Server-Code liegt in `~/fitness-app/` (per rsync, kein git). Deploy:
  1. `rsync -av --delete --exclude .git --exclude node_modules --exclude dist --exclude .env --exclude 'fitness.db*' ./ deploy@138.199.228.145:~/fitness-app/`
  2. `scp .env deploy@138.199.228.145:~/fitness-app/.env`
  3. `ssh deploy@138.199.228.145 'cd ~/fitness-app && docker compose up -d --build'`
- DB liegt im Volume `fitness-data` (`/data/fitness.db`) — überlebt Updates.

## Login / Auth
- Einzel-Passwort via `APP_PASSWORD` in `.env` (gitignored, chmod 600). Ist **identisch mit dem Mealprep-Passwort** (`h.winkler01@outlook.de`, verifiziert gegen bcrypt-Hash in `~/Documents/Meal-Prep-Web-App/backend/prisma/dev.db`).
- `POST /api/login {"password": …}` → Cookie `fitness_session`; 5 Fehlversuche/15 Min Sperre.
- Lokal liest der Server nur `process.env` (kein dotenv): `env $(cat .env) npm run server`. Compose liest `.env` automatisch.

## Design-System-Quirk
- DaisyUI speichert Theme-Farben als oklch-Kanäle (`--p: …`); Komponenten-Klassen brauchen volle Farben → in `design-mci/components.css` immer `oklch(var(--p))` verwenden (Override-Block liegt dort, nicht mehr in `src/index.css`). Bei Theme-Wechsel daran denken.
- Theme `mci-glow` (in `index.html`): Primary #FF6B00, Grund #0E0E10, Karten #17171B; Montserrat + IBM Plex Mono. Verbindliche Tokens: [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md).

## Dev-Workflow
- API: `node server/index.ts` (:3001). Vite: `npx vite --port 5199` (5173 belegt) mit Proxy `/api`→3001.
- `npx vitest run` (112 Tests), `npm run typecheck`. ESLint ist nicht konfiguriert (v9 ohne eslint.config).
- Mobile Verifikation: Preview-Tools (mcp_t3_code.preview_*) mit 360px — `scrollWidth <= innerWidth` prüfen.

## APK-Release-Pflicht bei UI-Änderungen (verbindlich — User-Wunsch)
- Nach **jeder** Änderung, die Optik/UI betrifft (`src/`, `design-mci/`, `index.html`, `tailwind.config.cjs` etc.): **sofort neues APK bauen + deployen**, damit die installierte App nie stale ist. Reiner Web-Deploy reicht bei UI-Änderungen NICHT.
- Ablauf (Details/Erfahrungswerte in MEMORY.md „Neuer APK-Release-Ablauf"):
  1. `npm run apk:bump && npm run apk:version` (erhöht versionCode, schreibt `public/app-version.json` + `android/app/apk-version.properties`)
  2. `npx vitest run` + `npm run typecheck` + `npm run build` müssen grün sein
  3. `npx cap sync android` (sonst baut die APK ein STALES Web-Bundle)
  4. `cd android && JAVA_HOME=~/Library/Java/JavaVirtualMachines/temurin-21.jdk ANDROID_HOME=~/Library/Android/sdk ./gradlew assembleDebug`
  5. Deploy wie oben (rsync mit `--exclude data` + `--exclude android/.gradle`/`android/app/build`, `scp .env`, `docker compose up -d --build`), **danach** APK deployen: `scp` nach `~/fitness-app/app-debug.apk` UND `docker cp` in den laufenden Container nach `/app/dist/app-debug.apk` (rsync `--delete` wischt dist/)
  6. Live verifizieren: `curl -s https://fitness.einfach-vorgekocht.de/app-version.json` (neuer Code) und `curl -sI https://fitness.einfach-vorgekocht.de/app-debug.apk` (HTTP 200)
- Commits: feat/fix zuerst, dann `release: APK vX.Y.Z (versionCode N) — <Stichwort>` (nur Versionsdateien + MEMORY.md). Branch `feat/app-core` pushen (SSH).
