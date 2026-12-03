# Corporate Design H. v2 — „Koralle“ — Design-System für App-Projekte

Komplett eigenständiges Design-System neben dem bisherigen Blau/Gelb-Paket in
[`../design/`](../design/README.md) (Themes `h-light`/`h-dark` — bleibt unverändert).
Basis für alle neuen Apps: Tailwind 3 + DaisyUI 4, Themes **`h2-light` / `h2-dark`**.

**Charakter:** präzise · einladend · seriös — Zielgruppe Consumer, emotional & wiedererkennbar.
**Palette (60-30-10, kein Blau/Gelb):** Milch `#FAF6F0` / Nacht `#171210` (60 % Basis) ·
Espresso `#231C16` (30 % Text) · Koralle `#D63F14` (hell) / `#FD7E57` (dunkel) als einzige
Leitfarbe (10 %) · Pfirsich `#F7E0D3`/`#3B241B` als Tint · Akzent Espresso/Milch (sparsam).
**Typografie:** Display **Bricolage Grotesque** 500–800 · Text **Inter** 400/500/600 ·
Badges/Eyebrows **IBM Plex Mono** 500/600 (uppercase).
**Formensprache:** flache Standard-Buttons + 3D-„Clay“-Buttons (`btn-3d`) für primäre CTAs,
1px-Ränder, Radius 10px (btn) / 16px (box), warme Espresso-Schatten.

## Dateien

- `tokens.css` — DaisyUI-Theme-Variablen für `h2-light`, `h2-dark` und optional `h2-contrast` (High Contrast, WCAG AA+)
- `tokens.js` — dieselben Themes als DaisyUI-Theme-Objekte für `tailwind.config.js`
- `tailwind.preset.js` — Tailwind-Preset (Farb-Skala `koralle`, `pfirsich`, `milch`, `espresso`, `nacht`; Fonts; Schatten)
- `components.css` — fertige Klassen: `card`, `btn-3d` (+ `--accent`/`--paper`/`--outline`/`--icon`/`--sm`/`--lg`), `nav-3d`, `chip-3d`, `field-3d`, `btn-outline`/`btn-error` (auf Espresso gemappt), `input`, `badge` (Mono), `eyebrow`
- `COMPONENTS.md` — Spezifikation: Farben, Typografie, Buttons, Cards, Formulare, Badges, Icons, Signet
- `assets/` — `signet-h.svg`, `signet-h-invert.svg`, `app-icon-light.svg`, `app-icon-dark.svg` (1024×1024)
- `preview/design-seite.html` — gerenderte Übersichtsseite (h2-light / h2-dark / h2-contrast)
- `preview/kontrast-report.html` — WCAG-AA-Kontrast-Report aller klickbaren Elemente (63/63 PASS), als PNG auch in Canva hochgeladen

## In ein neues Projekt übernehmen

1. `design-v2/` ins neue Projekt kopieren.
2. `tailwind.config.js`:
   ```js
   import h2Preset from "../../design-v2/tailwind.preset.js"; // Pfad anpassen
   import { h2Light, h2Dark, h2Contrast } from "../../design-v2/tokens.js";
   export default {
     content: ["./index.html", "./src/**/*.{ts,tsx}"],
     presets: [h2Preset],
     plugins: [require("daisyui")],
     daisyui: { themes: { "h2-light": h2Light, "h2-dark": h2Dark, "h2-contrast": h2Contrast }, darkTheme: "h2-dark" },
   };
   ```
3. `src/index.css`:
   ```css
   @import "../../design-v2/tokens.css";      /* Pfad anpassen */
   @import "../../design-v2/components.css";
   @tailwind base;
   @tailwind components;
   @tailwind utilities;

   @layer base {
     body { @apply bg-base-200 font-sans text-base-content min-h-screen antialiased; }
     h1, h2, h3 { @apply font-display; }
   }
   ```
4. `index.html`: `<html lang="de" data-theme="h2-light">` + Fonts:
   ```html
   <link rel="preconnect" href="https://fonts.googleapis.com">
   <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@500;600;700;800&family=IBM+Plex+Mono:wght@500;600&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
   ```
5. Dark Mode umschalten: `document.documentElement.dataset.theme = "h2-dark"`.

## Schnellstart Komponenten

```html
<button class="btn btn-primary">Primär (flach, :active 1px down)</button>
<button class="btn-3d">3D Call-to-Action (Hintergrund Koralle #D63F14/#FD7E57, Kante dunkel, fährt bei :active ein)</button>
<button class="btn-3d btn-3d--outline">Abmelden (Outline 3D)</button>
<button class="btn btn-outline">Outline</button>
<nav class="nav-3d"><a href="#">Übersicht</a><a class="active" href="#">Supermärkte</a></nav>
<button class="chip-3d" aria-pressed="true"><span class="chip-dot">✓</span>Rewe</button>
<input class="field-3d" placeholder="Name (z. B. Rewe Ffm)">
<button class="btn btn-error">Löschen (Espresso, kein Rot)</button>
<p class="eyebrow">Eyebrow-Label</p>
<div class="card">…</div>
<div class="card card--tinted">Hinweis-Box (Pfirsich)</div>
<div class="card card--accent-bar">Warnung (Koralle-Bar)</div>
<span class="badge">Neu</span> <span class="badge badge-soft">Beta</span>
```

## Regeln

- Keine Blautöne und kein Gelb in der Palette — Koralle ist die einzige Leitfarbe
- Icons: Line-Icons, 2 px, 24-px-Raster, abgerundet; monochrom in Textfarbe, aktive Zustände in Koralle
- Destruktive Aktionen nie in Rot — `btn-error` ist auf Akzent (Espresso/Milch) gemappt; Rot nur für Formular-Validierung
- 3D-Buttons (`btn-3d`) nur für primäre CTAs (Marketing, Onboarding) — in dichter App-Navigation flach bleiben
- Barrierefreiheit (WCAG 2.2 AA) verbindlich — Abschnitt in `COMPONENTS.md`: Status immer Icon + Text, AA-Kontraste, Tastziele ≥ 44 px, sichtbarer Fokus-Ring; optional Theme `h2-contrast` (High Contrast)
- Signet immer als komplettes „H.“ mit Koralle-Punkt, nie freigestellt ohne Punkt
