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
npm test           # Vitest
npm run typecheck  # tsc
npm run build      # Produktion-Build
```

## Struktur

- `src/domain/` — Typen, Übungsdatenbank, Plan-Generator, Streak/Stats, adaptiver Algorithmus
- `src/state/` — Store (Context + Reducer, localStorage-Sync)
- `src/ui/` — Screens: Onboarding, Heute (Workout), Plan, Kalender, Fortschritt, Profil
- `tests/` — Unit-Tests der Kernlogik (33 Tests)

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

## OpenPowerlifting-Perzentile

`scripts/fetch-openpowerlifting.sh` lädt den public-domain OPL-Datensatz und leitet
Perzentil-Kurven (e1RM nach Körpergewicht) ab → `public/opl-percentiles.json`.
Die App zeigt dann im Fortschritt „P50/P75/P90" je Kraftlevel an (Fallback: Standards).
