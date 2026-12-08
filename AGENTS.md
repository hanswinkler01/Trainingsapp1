# AGENTS.md — Traningsapp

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
- DaisyUI speichert Theme-Farben als oklch-Tripel (`--p: 70% .2 45`); `design-v2/components.css` braucht volle Farben. Fix: Override-Block am Ende von `src/index.css` (`.btn-3d { background: oklch(var(--p)); … }`, Fokus-Ring `oklch(var(--p))`). Bei Theme-Wechsel daran denken.
- Theme `mci` (in `index.html`): Primary #FF6B00, dunkler Grund; Montserrat.

## Dev-Workflow
- API: `node server/index.ts` (:3001). Vite: `npx vite --port 5199` (5173 belegt) mit Proxy `/api`→3001.
- `npx vitest run` (112 Tests), `npm run typecheck`. ESLint ist nicht konfiguriert (v9 ohne eslint.config).
- Mobile Verifikation: Preview-Tools (mcp_t3_code.preview_*) mit 360px — `scrollWidth <= innerWidth` prüfen.
