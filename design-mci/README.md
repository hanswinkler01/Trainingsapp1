# Corporate Design „MCI Dark + Glow" (design-mci)

Eigenständiges Corporate Design **nur für die Traningsapp** — Variante B aus
`design-v2/preview/training-view-vorschlaege.html` (ausgewählt vom User).
Gemessen am Vorbild [mcisolutions.de](https://mcisolutions.de): dunkler Grund,
Orange-Akzent, „dynamischer" Glow. Das Paket `design-v2/` („Koralle & Espresso")
gehört zum anderen Projekt und bleibt **unberührt** — diese App importiert es nicht mehr.

## Palette (60-30-10)

| Rolle | Token | Wert |
|---|---|---|
| Basis (60 %) | `base-200` Hintergrund | `#0E0E10` |
| Karten | `base-100` | `#17171B` |
| Linien | `base-300` | `#3A3A44` |
| Text (30 %) | `base-content` | `#F0F0F0` |
| Primär (10 %) | `primary` | `#FF6B00` (Hover/Fokus `#FF8A3D`, Text darauf `#1A0E00`) |
| Status | success / warning / error | `#22C55E` / `#F59E0B` / `#EF4444` (Rot nur Validierung) |

## Glow-Prinzip (das „Dynamische")

- **Hintergrund:** radialer Orange-Glow oben rechts + zwei dezentere Stufen (fixed) — `tokens.css`
- **Glow auf Primär-Elementen:** aktive Karte (`.card--active`), Display-Titel (`.glow-text`), Timer-Pill (`.glow-pill`), Progress/Range, aktiver Nav-Punkt, ausgewählte Chips, primäre 3D-Buttons — weiche Orange-Schatten via `--glow-*`
- Alles andere bleibt flach dunkel — der Kontrast macht die aktiven Stellen sichtbar

## Typografie

- Display/UI: **Montserrat** 400–900, Headlines 800 (Session-Titel zusätzlich *italic* + Glow)
- Badges / Eyebrows / Zahlen: **IBM Plex Mono** 500/600, uppercase, letter-spacing 0.14em

## Dateien

- `tokens.js` — DaisyUI-Theme `mci-glow` (nach `tailwind.config.cjs`)
- `tokens.css` — `[data-theme='mci-glow']`: color-scheme, `--glow-*`-Vars, Body-Glow
- `tailwind.preset.js` — Farben (ember/coal), Fonts, Radius, Schatten
- `components.css` — alle Komponenten-Klassen (card, btn-3d, field-3d, nav-3d, chip-3d, badge-soft, eyebrow, option-card, Glow-Klassen)

DaisyUI schreibt Theme-Farben als oklch-Kanäle — in `components.css` deshalb
immer `oklch(var(--p))` als volle Farbe verwenden.

## Umschalten

`index.html`: `<html data-theme="mci-glow">`. Im Profil-Tab ist genau dieses
eine Theme wählbar.

## Icons

Line-Icons, Strichstärke 2 px im 24-px-Raster, abgerundete Ecken, monochrom in
Textfarbe; Akzent-Zustände in Orange `#FF6B00` (siehe `src/ui/icons.tsx`).
