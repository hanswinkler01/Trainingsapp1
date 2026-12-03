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
