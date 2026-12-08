# MEMORY — Traningsapp (Re-Engineering von mcisolutions.de / MCI)

Stand: 2026-12-05 · Branch `feat/app-core` · 85 Tests grün · Build grün

## Projekt
- Repo: `/Users/hanswinkler/.t3/projects/traningsapp` (Vite + React 18 + TS strict, Tailwind 3 + DaisyUI 4, Vitest, localStorage-Persistenz `traningsapp:v1`)
- Dev-Server: `npm run dev` → http://localhost:5180 (Port 5173 war belegt)
- Altes Repo: `/Users/hanswinkler/Documents/GitHub/Trainingsapp` → GitHub `hanswinkler01/Trainings-app` (Pages live: https://hanswinkler01.github.io/Trainings-app/), dort JSON-Export-Button gepatcht

## Was gebaut wurde (aus MCI re-engineered)
1. Onboarding (Ziel/Erfahrung/Rhythmus/Zeit/Equipment/Schmerzstellen) → regelbasierter Plan-Generator (Split, Equipment-Filter, Pain-Filter)
2. Workout-Tracking mit Satz-Logging (kg×Wdh×RIR), Streaks, Kalender, Stats, Tonnage
3. Adaptiver Algorithmus (`adaptation.ts`) + selbstlernender Coach (`learning.ts`: Least-Squares-Trend, Plateau→Variation/Deload, personalisierte Ziel-Wdh) — Tab „Coach"
4. Live-Reactivity: Satz abgehakt → Zeile grün + 90s-Pausen-Timer + sofortige Empfehlung (+2,5 kg bei Ziel-Wdh & RIR≥2, sonst halten); Pre-Workout-Check-in (Zeit 15–90, Energie 1–5) passt Liste live (≤30 Min → nur 3 Grundübungen/compound, Energie≤2 → −1 Satz); Ernährungs-Tab mit Live-Ring (rot bei Zielüberschreitung)
5. Backup Export/Import JSON + Legacy-Import des alten `training_data`-Formats (Umlaut-/Prefix-Matching)
6. PWA fürs Handy (manifest, sw.js, Icons 192/512/maskable/apple-touch, MCI-Look)
7. Deploy-Struktur vorbereitet, NICHT deployt: Dockerfile+nginx+docker-compose, CI-Workflow, Deploy-Workflow nur `workflow_dispatch` (Secrets DEPLOY_HOST/USER/PATH/SSH_KEY fehlen noch)

## Datenquellen (alle öffentlich/erklärt, ADR 001)
- mcisolutions.de Landingpage + Apple-Reviews-RSS + faq.mcisolutions.de (Pain Points, Tonnage-Definition)
- SisuLift 111.572 Sätze (Progression: Bank +4 %/8 Wo, Beine +7–10 %; Schritte 2,5 kg Langhantel / 1 kg KH)
- OpenPowerlifting (public domain) → Kraftstandards ×KG; `scripts/fetch-openpowerlifting.sh` + `analyze_opl.py` → `public/opl-percentiles.json` (noch NICHT ausgeführt), Perzentil-Anzeige P50/P75/P90 im Fortschritt vorbereitet
- Helms et al. PubMed 33312273 (RIR-Autoregulation), Sports Med 2024 (HRV/Readiness)
- Eigene alte App: `training_data_2026-12-04.json` (5 Sessions April 2026, importiert & getestet)

## Design
- MCI-Theme `mci` (Default): Montserrat, BG #0E0E10, Text #F0F0F0, Akzent Lila #8B5CF6 — gemessen an mcisolutions.de; umschaltbar mit h2-light/dark/contrast (Corporate Design H. v2 in `design-v2/`)

## Offen / nächste Schritte
- OPL-Perzentile ausführen: `scripts/fetch-openpowerlifting.sh`
- Deploy: Secrets in GitHub setzen, dann `workflow_dispatch` im deploy.yml
- Push lokal: Remote ist `git@github.com:hanswinkler01/Trainings-app.git`, Terminal hat keine GH-Credentials (HTTPS: „Device not configured", SSH-Key nicht freigegeben) → Upload via Web-UI oder gh login
- Nutzer hat MCI-App früher gehabt; Daten von dort via Export-Button auf Pages geholt (training_data_2026-12-04.json)
- mcisolutions.de lieferte am 05.12. zeitweise API error 520 (Site down) — nur Info
