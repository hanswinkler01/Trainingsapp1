# MEMORY — Traningsapp (Re-Engineering von mcisolutions.de / MCI)

Stand: 2026-12-08 23:46 CET · Branch `feat/app-core` · 137 Tests grün (12 Dateien) · Typecheck + Build grün · SW-Cache `traningsapp-v18`

## Projekt
- Repo: `/Users/hanswinkler/.t3/projects/traningsapp` (Vite + React 18 + TS strict, Tailwind 3 + DaisyUI 4, Vitest, PWA mit `public/sw.js`)
- Dev-Server: `npx vite --port 5199` (5173 belegt) mit Proxy `/api` → 3001; API: `node server/index.ts` — Details siehe **AGENTS.md**
- Altes Repo: `/Users/hanswinkler/Documents/GitHub/Trainingsapp` → GitHub `hanswinkler01/Trainings-app` (Pages live: https://hanswinkler01.github.io/Trainings-app/), dort JSON-Export-Button gepatcht

## Betrieb, Auth & Deploy
- **AGENTS.md im Repo-Root ist maßgeblich für Betrieb** (GitHub nur per SSH-Key, Remote `git@github.com:hanswinkler01/Trainingsapp1.git`, VPS `deploy@138.199.228.145`, Live **https://fitness.einfach-vorgekocht.de** via Caddy → Container `fitness-app:3000`).
- **Achtung, AGENTS.md (Stand 2026-12-06) ist bei Auth veraltet**: Es ist inzwischen **Multi-User-Auth** aktiv — bcrypt + JWT-Bearer (30 Tage), `POST /api/auth/register|login`, `GET /api/auth/me`, `DELETE /api/auth/me` (Cascade-Löschung aller user_id-Daten), helmet, CORS same-origin via Host-Header + `ALLOWED_ORIGINS`, express-rate-limit auf `/api/auth/*`, `DEVELOPER_EMAIL`-gated `GET /api/backup`. Alle Tabellen `user_id`-scoped, Migrationen in `server/db.ts`. Datenschutz-Overlay + Consent-Pflicht beim Registrieren (`src/ui/Datenschutz.tsx`), Onboarding-Neustart via `DELETE /api/profile`. Registrieren braucht `{email, password, name, consent: true}`.
- **Deploy-Regel (wichtig, Vorfall 5010fbc/b63a800): NIE aus dem dreckigen Worktree deployen, sondern aus dem committeten Tree** (`git archive HEAD`), sonst landet unfertiges WIP auf dem Server und der Docker-Build platzt:
  1. lokal `npx vitest run` + `npm run typecheck` + `npm run build` grün, committen + `git push origin feat/app-core`
  2. `git archive HEAD | tar -x -C /tmp/clean-export` (zum Testen `node_modules` symlinken)
  3. `rsync -a --delete --exclude .env --exclude 'fitness.db*' --exclude '*.tsbuildinfo' --exclude node_modules /tmp/clean-export/ deploy@138.199.228.145:~/fitness-app/`
  4. `ssh deploy@138.199.228.145 'cd ~/fitness-app && docker compose up -d --build'`
  5. Verify: `curl -H "Origin: https://fitness.einfach-vorgekocht.de" …/api/health`, Bundle-Hash aus `/` mit lokalem Build vergleichen, `/api/workouts/today` ohne Token muss **401** sein, GitHub check-runs grün
- Server-Code liegt in `~/fitness-app/` (rsync-Kopie, **kein git**), DB im Docker-Volume (`/data/fitness.db`, überlebt Updates). `.env` auf dem Server (JWT_SECRET, DEVELOPER_EMAIL=h.winkler01@outlook.de, ALLOWED_ORIGINS) nie rsyncen/committen.
- **Prod-DB enthält 1 echten User (h.winkler01@outlook.de) — niemals Throwaway-Accounts in prod registrieren** (erster Register claimt Legacy-Daten; Account-Delete löscht alles cascade).
- Lokaler Smoke-Test: `FITNESS_DB=/tmp/smokeN.db JWT_SECRET=testsecret PORT=32xx node server/index.ts`, dann curl (register → Token → Equipment/Plan/Logs/Swaps).

## Workout-Bereich — Server-Features (Dez 2026)
- **Wochenplan**: `plan_exercises` pro Wochentag, Generator `server/plan.ts` + `splitFor`/`pickExercisesForDay` (Pool-Rotation gegen monotone Pläne) in `shared/algorithm.js`; Equipment-Filter über `user_equipment` (`GET/PUT /api/equipment`, `selectedEquipment`/`equipmentFilter` in `server/routes/equipment.ts`).
- **API**: `GET /api/workouts/today`, `GET /api/workouts/day/:date`, `POST /api/workouts/logs` (`{date, exercise_id, set_index, weight_kg, reps, rir|null}`, 400 bei reps<0), `GET /api/workouts/logs?date=…` bzw. ohne date = alle (Limit 200), Swaps `POST /api/workouts/swaps {date?,from,to}` / `DELETE /api/workouts/swaps/:date/:from`, Drops `POST /api/workouts/drops` / `DELETE …/:date/:exercise`, `POST /api/schedule/move {from,to}`, Alternativen `GET /api/exercises/:id/alternatives`, Details `GET /api/exercises/:id` → `{exercise, details}` (Wikipedia CC BY-SA, `server/exerciseDetails.data.js`, 32/40 mit Artikel, Seed-Skript `scripts/fetch-exercise-details.mjs`).
- **Swap-Semantik in `dayPlan` (server/routes/workouts.ts)**: Swap-Ziel steht **an der Position der Original-Übung** (stabile Reihenfolge), Dedupe über `appended`-Set (nie doppelt), Ziel bereits im Plan → nur `swappedFrom`-Badge am vorhandenen Eintrag.
- **UI Workout-Tab** (`src/ui/Workout.tsx`): `WeekStrip.tsx` (Mo–So, Punkt pro Trainingstag, grüner ✓ bei geloggten Sätzen, heute klickbar), Fortschritts-Card (Trainings erledigt/geplant diese Woche als Progress-Bar, Sätze, Σ kg×Wdh, Trainings gesamt — aus allen Logs), „Heute"-Karte (Badge „✓ Abgeschlossen" wenn alle geplanten Sätze geloggt; Button „Training starten/ansehen →"), `UpcomingPlan.tsx` (nächste 7 Tage aufklappbar: verschieben ⇅, tauschen ⇄, entfernen ✕, Drag&Drop-Reihenfolge via `workout_order`).
- **Session-Seite** (`src/ui/WorkoutSession.tsx`, eigener View pro Datum): geführt (eine Übung nach der anderen, Fortschrittsbalken, Überspringen/Alle anzeigen), Check-in-Slider (Zeit/Energie/Muskelkater → `adjustWorkout` live), Satz-Zeilen mit **String-Inputs** (leer = 0 kg, `.no-spinner`-CSS gegen Pfeiltasten), Zeit-Übungen (`target_reps` endet auf `s`, z. B. Plank `30-60s`): Feld „Sek", **RIR wird null geloggt**, nächster-Satz-Hinweis ±5 s statt Gewicht. Geloggte Sätze zeigen die echten Werte aus `workout_logs` („Training ansehen"). Nächster-Satz-Vorschlag via `recommendNextSet` (Gewicht ± Stufe bzw. Wdh bei Bodyweight), Pausen-Timer 90 s (`CFG.DAY_FORM.defaultRestS`).
- **Übungswechsel**: `ExercisePicker.tsx` — Bottom-Sheet mit Suche (client-seitig nach Name/Muskel/Equipment) + Chips (Alle/Grundübungen/Isolation), Zeilen mit `ExerciseTile` (Farbe nach Muskelgruppe) + Muskelgruppen-Label + Equipment-Badge; Auswahl übernimmt sofort. Undo ↺ vs. Entfernen ✕ sind getrennte Buttons.
- **Vorbild-Layout (MCI-Screenshot, s. Design-Entscheidung):** Übungskarten kompakt (Equipment-Tile, Muskelgruppe in Akzent, Name, „N Sätze“/kg-Badges, Status rechts: grüner Haken / Gear); aktive Karte klappt auf mit **Satz-Tabelle (Satz · Wdh · Kg · RIR)**, **Steppern (− Wert +)** für Wdh/Kg/RIR (Kg-Schritt = `progressionStepKg` je Gerät, bei Bodyweight ohne Kg-Stepper), Pausen-Timer-Pill + **„▶ Ausführung“** (öffnet Anleitung — `ExerciseDetailsPanel` dafür steuerbar via `open`/`onToggle`). Neue Line-Icons in `src/ui/icons.tsx` (2 px/24er-Raster: Gear, Info, Minus/Plus, Play/Pause, Clock, ChevronDown, X, Swap, Undo, Weight, Machine/Cable/Bodyweight; `IconProps` exportiert). Übersichts-Header: Eyebrow „Trainingsplan“ + „Individuell auf dich abgestimmt“.

## Was gebaut wurde (aus MCI re-engineered)
1. Onboarding (Ziel/Erfahrung/Rhythmus/Zeit/Equipment/Schmerzstellen) → regelbasierter Plan-Generator (Split, Equipment-Filter, Pain-Filter)
2. Workout-Tracking mit Satz-Logging (kg×Wdh×RIR), Streaks, Kalender, Stats, Tonnage
3. Adaptiver Algorithmus (`adaptation.ts`) + selbstlernender Coach (`learning.ts`: Least-Squares-Trend über Gesamtverlauf, Plateau→Variation/Deload, personalisierte Ziel-Wdh) — Tab „Coach"
4. **Live-Reactivity** (Commit `c873ed7`, Tests `tests/live.test.ts`) — alles ohne Neuladen, reiner React-State:
   - Satz abgehakt → Zeile grün + 90s-Pausen-Timer (Karte über Bottom-Nav, überspringbar) + sofortige Empfehlung fürs nächste Training: alle Sätze Ziel-Wdh UND RIR ≥ 2 → **+2,5 kg**, sonst halten (`nextWeightSuggestion`, `PROGRESSION_STEP_KG = 2.5` in `adaptation.ts`; UI `Today.tsx`)
   - Pre-Workout-Check-in (Zeit 15–90 Min, Energie 1–5) mit Live-Vorschau: **≤ 30 Min → nur max. 3 Grundübungen (compound)**, **Energie ≤ 2 → −1 Satz pro Übung (min. 1)** (`adjustDayForCheckin` in `readiness.ts`)
   - Ernährungs-Tab: Mahlzeit wird sofort vom Tagesziel abgezogen (`remainingGoals`/`isOverGoal` in `nutrition.ts`), Fortschrittsring wird **rot bei Überschreitung** (`Nutrition.tsx`)
5. **Zentrale Fitness-Engine** `src/domain/fitnessEngine.ts` (Commit `e7f6872`, 27 Tests in `tests/fitnessEngine.test.ts`): ALLE Rechenregeln als reine Funktionen, Schwellenwerte zentral in `CFG` oben (RIR-Bänder je Level, Gewichtsschritte je Equipment, Beine ×2, Epley ≤ 12 Wdh, 6-Wochen-Meso mit Deload Woche 6, Mifflin/Katch-McArdle + PAL, Protein g/kg je Ziel, Fett min. 20 %, Gewichtstrend per Least Squares, Check-in ±150 kcal). **Achtung: noch nicht vom UI importiert** — UI nutzt weiter `adaptation`/`readiness`/`nutrition`; Engine ist das Refactor-Ziel. Server-seitiger Algorithmus liegt in `shared/algorithm.js` + `shared/config.ts` (CFG) und wird von `server/plan.ts`/`server/routes/workouts.ts` genutzt.
6. Backup Export/Import JSON + Legacy-Import des alten `training_data`-Formats (Umlaut-/Prefix-Matching)
7. PWA fürs Handy (manifest, sw.js, Icons); **SW-Cache-Version wird bei UI-Änderungen hochgezählt** (aktuell `traningsapp-v18` in `public/sw.js`)
8. Drag & Drop der Übungs-Reihenfolge (Maus + Touch), pro Datum in `workout_order` persistiert
9. Express+SQLite-Server (`server/`, `node:sqlite`) mit Multi-User-JWT-Auth, Docker-Deploy (Details oben)

## Datenquellen (alle öffentlich/erklärt, ADR 001 `docs/adr/001-datenquellen-algorithmus.md`)
- mcisolutions.de Landingpage + Apple-Reviews-RSS + faq.mcisolutions.de (Pain Points, Tonnage-Definition)
- SisuLift 111.572 Sätze (Progression: Bank +4 %/8 Wo, Beine +7–10 %; Schritte 2,5 kg Langhantel / 1 kg KH)
- OpenPowerlifting (public domain) → Kraftstandards ×KG; `scripts/fetch-openpowerlifting.sh` + `analyze_opl.py` → `public/opl-percentiles.json` (noch NICHT ausgeführt), Perzentil-Anzeige P50/P75/P90 im Fortschritt vorbereitet
- Helms et al. PubMed 33312273 (RIR-Autoregulation), Sports Med 2024 (HRV/Readiness)
- Eigene alte App: `training_data_2026-12-04.json` (5 Sessions April 2026, importiert & getestet)
- Übungs-Anleitungen: de.wikipedia.org (CC BY-SA), gecrawlt via `scripts/fetch-exercise-details.mjs` → `server/exerciseDetails.data.js`

## Design
- **Aktives Corporate Design: `design-mci/` — „MCI Dark + Glow" (Variante B)**, Theme `mci-glow` (`index.html`), Commit `eb7ab6f`: Nacht `#0E0E10`, Karten `#17171B`, Linien `#3A3A44`, Orange `#FF6B00` (Hover `#FF8A3D`), Text `#F0F0F0`; Montserrat + IBM Plex Mono (inkl. Italic für kursive Display-Titel). `design-v2/` (H. v2 „Koralle“) bleibt unberührt und ist **nicht aktiv** — design-mci ist bewusst ein eigenes Paket.
  - **Glow-Prinzip:** radialer Orange-Hintergrund (fixed, `tokens.css`) + weiche Orange-Schatten auf aktiven Elementen: `.card--active`, `.glow-text`, `.glow-pill`, Progress/Range, aktiver Nav-Pill, Chips, `btn-3d` — über `--glow-*`-Vars in `design-mci/components.css`.
  - **Dateien:** `design-mci/tokens.js` (DaisyUI-Theme `mciGlow`), `tokens.css`, `tailwind.preset.js` (ember/coal, Fonts, dunkle Shadows), `components.css` (card, btn-3d + Varianten, field-3d, nav-3d, chip-3d, badge-soft, eyebrow, option-card, Glow-Klassen), `README.md`. Wiring: `tailwind.config.cjs` registriert nur `mci-glow`; `src/index.css` importiert `../design-mci/*`; `Profile.tsx` Theme-Picker nur „MCI Dark + Glow“. DaisyUI-Quirk: volle Farbe via `oklch(var(--p))` (in design-mci gelöst, siehe AGENTS.md).
  - **Entscheidungsprozess:** MCI-Vorbild-Screenshot (Trainingsansicht) → 4 Varianten gerendert in `design-v2/preview/training-view-vorschlaege.html` (A: MCI Dark flach · **B: MCI Dark + Glow — gewählt** · C: Koralle v2 dark + Glow · D: Koralle v2 light) → B als eigenes CD umgesetzt.

## Konventionen für Agents
- Commits: Conventional Commits auf Deutsch, immer mit Footer `Generated by Mistral Vibe.` + `Co-Authored-By: Mistral Vibe <vibe@mistral.ai>` (heredoc).
- Vor jedem Commit: `npx vitest run` + `npm run typecheck` grün. `tsconfig.app.tsbuildinfo` ist getrackt und wird mitgecommitted.
- **Deploy nur aus committed Tree via `git archive`** (nie rsync aus dem Worktree — WIP landet sonst in prod und der Build platzt). Unfertiges Design-WIP nicht in Feature-Commits mischen.
- SW-Cache `public/sw.js` bei jeder UI-Änderung bumpen.
- ESLint ist nicht konfiguriert (v9 ohne eslint.config).
- Mobile Verifikation: `mcp_t3_code.preview_*` mit Phone-Viewport (360–415 px), `scrollWidth <= innerWidth` prüfen. Lokaler Demo-Login fürs Preview: API :3001 (`npm run server`), `POST /api/auth/register` → Token in `localStorage['traningsapp_token']`, dann `PUT /api/profile`, `PUT /api/schedule/days`, `PUT /api/equipment`; Vite-Dev proxied `/api` → 3001.

## Gotchas
- **Branch/Worktree wird extern re-synct** (zwischen Sessions neu aufgesetzt): vor Arbeiten `git log` + `git status` prüfen — eigene Commits können bereits in der Historie sein (z. B. `eb7ab6f` design-mci), Worktree-Änderungen können dadurch verworfen werden. Direkt committen + pushen, was bleiben soll.
- **API error 520 (Cloudflare, mistral.ai)**: transienter Origin-Fehler, nicht prompt-bedingt. Vorgehen: retry; zuerst `git log` prüfen, ob die Arbeit bereits committed ist (war z. B. bei `c873ed7` der Fall).
- **Vite-Dev-Cache maskiert Fehler lokal**: Build kann lokal grün sein, auf dem Server (sauberer Build) aber rot — im Zweifel `git archive` + sauberer Build testen.
- Wikipedia-API rate-limited (HTTP 429) von der Server-IP — Seed-Skript hat Backoff + curated WIKI_MAP; nur bei Bedarf neu seeden (`npm run db:seed-details`).
- `src/ui/Today.tsx` (localStorage-Domain-Ära) ist **Dead Code** — wird nirgends importiert; nicht anfassen.
- Satz-Zeile darf nicht umbrechen (RIR muss in den Kasten passen); Gewichtsfeld leer statt „0", keine Spinner-Pfeile (`.no-spinner`).
- `npm run lint` ist broken (ESLint v9 ohne eslint.config) — bewusst so lassen.

## Offen / nächste Schritte
- PR `feat/app-core` → `main` anlegen (design-mci/CD-Wechsel), falls gewünscht — noch offen
- OPL-Perzentile ausführen: `scripts/fetch-openpowerlifting.sh`
- `fitnessEngine.ts` in die UI verdrahten (ersetzt `adaptation`/`readiness`/`nutrition`-Logik schrittweise)
- Nutzer hat MCI-App früher gehabt; Daten von dort via Export-Button auf Pages geholt (training_data_2026-12-04.json)
