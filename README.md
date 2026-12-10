<img src="assets/icon.svg" width="64" height="64" alt="">

# Traningsapp

Re-Engineering des App-Kerns von [mcisolutions.de](https://mcisolutions.de/) (MCI – Personal Training AI):
personalisierte Trainingspläne, Workout-Tracking, Streaks und adaptiver Algorithmus — als lokale Web-App.

## Tech-Stack

Vite + React 18 + TypeScript (strict), Tailwind 3 + DaisyUI 4 mit Corporate Design H. v2 „Koralle“ (`design-v2/`), Vitest. Persistenz via `localStorage`.

## Setup & Run

```bash
npm install
npm run dev        # Dev-Server (http://localhost:5173)
npm run server     # API-Server (http://localhost:3001, Vite proxied /api dorthin)
npm test           # Vitest
npm run typecheck  # tsc
npm run build      # Produktion-Build
```

## Server, Multi-User-Login & Datenschutz

Der Express-Server (`server/`, SQLite via `node:sqlite`) liefert die API und in Produktion (`npm start`) auch das gebaute Frontend aus `dist/`.

- **Login wie in der Meal-Prep-App:** Registrierung/Anmeldung mit E-Mail + Passwort (bcrypt-Hash), Session als JWT-Bearer-Token (localStorage, 30 Tage). Rate-Limit auf Login/Register, Security-Header via helmet, CORS-Allowlist.
- **Multi-User:** alle Daten (Profil, Workout-Logs, Ernährung, Trainingstage, Gewicht) sind per `user_id` strikt getrennt; `ON DELETE CASCADE` löscht bei Account-Löschung (`DELETE /api/auth/me`) alle Daten des Users. Legacy-Daten einer alten Single-User-DB werden automatisch dem ersten registrierten User zugeordnet.
- **Env:** `JWT_SECRET` (Produktion Pflicht, siehe `.env.example`), `DEVELOPER_EMAIL` (nur diese Accounts dürfen `/api/backup` — die komplette DB — herunterladen), `FITNESS_DB`, `PORT`.
- **Datenschutz:** Datenschutzerklärung als Overlay (Registrierung mit Consent-Checkbox, Footer-Link, Einstellungen). DSGVO-Rechte inkl. Account-Löschung direkt in der Erklärung.
- **Gewichtsverlauf:** tägliches Wiegen im Profil-Tab (`/api/weight`, Upsert pro Tag); heutiges Gewicht fließt automatisch ins Profil und die Kalorien-/Makro-Berechnung ein.
- **Onboarding neu starten:** in den Einstellungen — löscht das Profil (`DELETE /api/profile`), der Profil-Setup erscheint wieder.

## Struktur

- `shared/` — Typen (`types.ts`), zentrale Konfiguration (`config.ts`, alle Schwellenwerte) und die komplette Algorithmus-Logik (`algorithm.js`: Progression, Kalorien/Makros, Split-Generator, Tagesanpassung) — eine Quelle für Frontend und Server
- `src/` — React-App: `api.ts` (typed API-Client), `ui/` (Screens: Dashboard, Workout/Session, Ernährung, Profil-Setup, Einstellungen, Login)
- `server/` — Express + SQLite (`node:sqlite`), Multi-User-JWT-Auth, Routen unter `server/routes/`
- `tests/` — Unit-Tests der Kernlogik (Algorithmus, Migration, Drag&Drop-Reihenfolge)

## App-Flow

Onboarding (Ziel → Erfahrung → Rhythmus → Zeit → Equipment) → regelbasierter Plan-Generator
(Split je Trainingstagen, Equipment-Filter, Ziel-Wdh) → tägliches Workout mit Satz-Logging
→ Algorithmus empfiehlt progressive Überlastung (+2,5 kg) anhand der letzten Session.

Created in [T3 Code](https://t3.codes).

## Mobile App (PWA)

Die App ist eine Progressive Web App (`public/manifest.webmanifest` + `public/sw.js`):
- **Android:** Im Chrome-Menü „Zum Startbildschirm hinzufügen"
- **iOS:** Safari → Teilen → „Zum Home-Bildschirm"
- Icons im MCI-Stil (dunkel + lila) liegen in `public/` (192/512/maskable/apple-touch)
- Offline nutzbar nach dem ersten Laden (Service Worker, nur Production-Build)

## Deployment (vorbereitet, noch nicht aktiv)

- `Dockerfile` + `nginx.conf`: statischer Build hinter nginx mit SPA-Fallback
- `docker compose up` → lokaler Preview auf http://localhost:8080
- `.github/workflows/ci.yml`: typecheck + tests + build bei jedem Push/PR
- `.github/workflows/deploy.yml`: nur manueller Trigger (`workflow_dispatch`), rsync-Platzhalter — Secrets (`DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH`, `DEPLOY_SSH_KEY`) müssen im GitHub-Repo hinterlegt werden, bevor deployt wird

## OpenPowerlifting-Perzentile (Kraftlevel)

`scripts/fetch-openpowerlifting.sh` lädt den public-domain OPL-Datensatz (Spiegel auf
Hugging Face, ~168 MB gezippt) und leitet Perzentil-Kurven ab → `public/opl-percentiles.json`
(~6 KB: pro Lift × Geschlecht × 10-kg-Gewichtsbucket p50/p75/p90, nur Equipment „Raw").
Das Dashboard zeigt in der Karte „Maximalkraft" pro Lift (Bankdrücken/Kniebeuge/Kreuzheben)
dein bestes e1RM aus den Logs und das zugehörige Perzentil (P25–P90) im OPL-Vergleich.
