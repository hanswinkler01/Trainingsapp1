# DESIGN_SYSTEM.md — Traningsapp (verbindlich)

**Corporate Design: „MCI Dark + Glow"** (Paket `design-mci/`, Theme `mci-glow` — vom User ausgewählt, siehe `MEMORY.md`).

> **Diese Datei ist verbindlich für jeden Prompt, jeden Commit und jede Code-Änderung in diesem Projekt.**
> Wo ein Prompt von diesen Tokens abweichen möchte, muss das explizit mit dem User geklärt werden — keine stillen Abweichungen.
> `design-v2/` (H. v2 „Koralle & Espresso") gehört zu einem anderen Projekt und bleibt in dieser App **unberührt**.

Technische Quelle der Tokens: `design-mci/tokens.js` (DaisyUI-Theme), `design-mci/tokens.css` (CSS-Vars + Glow), `design-mci/tailwind.preset.js` (Tailwind: ember/coal, Fonts, Radius, Shadows), `design-mci/components.css` (Komponenten-Klassen). Wiring: `tailwind.config.cjs` + `src/index.css`.

**DaisyUI-Quirk:** DaisyUI schreibt Theme-Farben als oklch-Kanäle (`--p: …`). In CSS-Komponenten immer die volle Farbe als `oklch(var(--p))` (bzw. `--pf`, `--b1`, `--b3`, `--bc`, `--a`, `--af`, `--ac`) verwenden. In TSX nur semantische Tailwind-Klassen (`bg-primary`, `text-base-content`, …).

---

## 1. Farben (exakte Hex-Werte)

### Primär — Orange „Ember" (10 %)

| Token | Hex | Verwendung |
|---|---|---|
| `primary` / ember-500 / ember DEFAULT | `#FF6B00` | Primär-Buttons, aktive Zustände, Links, Eyebrows, Fokus-Ring |
| `primary-focus` / ember-400 / ember dark | `#FF8A3D` | Hover/Fokus auf Primary |
| `primary-content` | `#1A0E00` | Text auf Primary |
| ember-600 `#E85F00` · ember-700 `#C25200` · ember-800 `#8F3B00` · ember-900 `#5C2700` | — | nur Kanten/Tiefen (z. B. 3D-Kante), nie Text auf Dark |
| ember-50 `#FFF3E8` · ember-100 `#FFE3CC` · ember-200 `#FFC699` · ember-300 `#FFA366` | — | nur helle Tints/Verläufe |

### Basis — „Coal" (60 %)

| Token | Hex | Verwendung |
|---|---|---|
| `base-200` / coal DEFAULT | `#0E0E10` | App-Hintergrund |
| `base-100` / coal card | `#17171B` | Karten, Felder, Nav |
| coal card2 | `#1E1E26` | Felder, Tabellenköpfe |
| `base-300` / coal line | `#3A3A44` | Ränder, Trennlinien, 3D-Kanten |

### Text (30 %)

| Token | Hex | Verwendung |
|---|---|---|
| `base-content` | `#F0F0F0` | Fließtext |
| `text-base-content/80` · `/70` · `/60` · `/50` · `/40` | — | die **einzigen** erlaubten Text-Abstufungen (40 = muted) |

### Sekundär / Akzent

| Token | Hex |
|---|---|
| `secondary` / `accent` | `#26262E` |
| `secondary-focus` / `accent-focus` | `#32323C` |
| `secondary-content` / `accent-content` | `#F0F0F0` |

### Status (nur funktional — nie alleinige Information, immer Icon + Text)

| Token | Hex | Content | Verwendung |
|---|---|---|---|
| `success` | `#22C55E` | `#0E0E10` | „erledigt", Sweet Spot |
| `warning` | `#F59E0B` | `#0E0E10` | Deload, Warnungen |
| `error` | `#EF4444` | `#FFFFFF` | **nur Formular-Validierung / Fehlermeldungen** |
| `info` | `#8A8A96` | `#F0F0F0` | neutrale Hinweise |

### Glow (das „Dynamische")

Hintergrund: radialer Orange-Glow oben rechts + zwei dezentere Stufen, `fixed` (`design-mci/tokens.css`). Glow-Schatten **nur auf aktiven/primären Elementen**:

| Var | Wert |
|---|---|
| `--glow-strong` | `color-mix(in srgb, oklch(var(--p)) 34%, transparent)` |
| `--glow-mid` | `color-mix(in srgb, oklch(var(--p)) 20%, transparent)` |
| `--glow-soft` | `color-mix(in srgb, oklch(var(--p)) 12%, transparent)` |
| `--glow-shadow` | `0 0 26px color-mix(in srgb, oklch(var(--p)) 24%, transparent)` |
| `--glow-shadow-sm` | `0 0 14px color-mix(in srgb, oklch(var(--p)) 35%, transparent)` |
| `--glow-text` | `0 0 22px color-mix(in srgb, oklch(var(--p)) 55%, transparent)` |

### Farb-Regeln (Verbote)

- **Keine Hex-/rgb-Werte in `src/`** — einzige Ausnahmen: `index.html` (`theme-color` `#0E0E10`), `public/manifest.webmanifest`, `android/`.
- **Keine Tailwind-Default-Palette** (`rose-*`, `sky-*`, `amber-*`, `violet-*`, `emerald-*`, `orange-*`, `white`, `black` als Text/Buttons …) — nur die Tokens oben. Overlays: `bg-black/60`.
- **Kein Rot für destruktive Aktionen** — Rot (`error`) ist Formular-Validierung vorbehalten; destruktiv = `btn-error` (auf Akzent/Slate gemappt) bzw. Akzent-Text.
- Statusfarben nur für ihren Zweck; `badge-info` nur für neutrale Status.

## 2. Typografie

| Rolle | Schrift | Gewichte | Tokens |
|---|---|---|---|
| Display / Headlines / UI | **Montserrat** | 400–900; Headlines **800** (`font-display font-extrabold`), Session-Titel zusätzlich *italic* + `.glow-text` | `font-display` (= `font-sans` = Montserrat) |
| Badges / Eyebrows / Zahlen | **IBM Plex Mono** | 500/600, **uppercase, letter-spacing 0.14em** | `font-mono`, `.eyebrow`, `.badge` |

Schriften geladen in `index.html` (Google Fonts: Montserrat 400–900 + italic 700–900, IBM Plex Mono 500/600).

**Type-Scale (die einzigen erlaubten Größen):**

| Klasse | px | Verwendung |
|---|---|---|
| `text-xs` | 12 | kleinste erlaubte Größe — Labels, Badges, Micro-Texte |
| `text-sm` | 14 | Sekundärtext, Labels, Listen |
| `text-base` | 16 | Fließtext (Default) |
| `text-lg` | 18 | Kennzahlen (`font-mono font-bold`), Untertitel |
| `text-xl` | 20 | Karten-Titel (z. B. Workout-Name) |
| `text-2xl` | 24 | Seiten-Titel (`h1`) |

**Verboten:** `text-[10px]`, `text-[11px]`, `text-[9px]` und jedes andere `text-[…px]` — Micro-Labels sind `text-xs`. Keine ad-hoc `tracking-wider`/`tracking-tight` — Mono-Labels immer `0.14em` (über `.eyebrow`/`.badge`), Fließtext ohne Tracking.

## 3. Abstands-Skala (4-px-Raster)

| Token | px | Verwendung |
|---|---|---|
| `*-1` | 4 | engste Stufe (z. B. `mt-1` innerhalb einer Zeile/Gruppe) |
| `*-2` | 8 | Standard-Abstand in Zeilen (`gap-2`, `mt-2`) |
| `*-3` | 12 | Gruppen intern (`space-y-3`) |
| `*-4` | 16 | Standard-Abstand zwischen Sektionen (`mt-4`, `space-y-4`) |
| `*-6` | 24 | Card-Padding (Default) |
| `*-8` | 32 | Screen-Padding / leere Zustände (`p-8`) |

**Layout-Raster (verbindlich):**

- App-Shell: `mx-auto min-h-screen max-w-md px-4 pt-4 pb-28` (Bottom-Nav braucht `pb-28`).
- Bottom-Nav: `fixed bottom-3 left-3 right-3 z-10 … rounded-full`.
- Floating-Action-Bar (Session): `fixed inset-x-3 bottom-32 z-10`.
- Card-Padding: Default `p-6` (in `.card` enthalten); `p-4` nur für kompakte Listen-Cards. **Verboten auf `.card`:** `p-1`, `p-2`, `p-3`, `p-5`.
- `gap-1` (4) / `gap-2` (8) Standard, `gap-3` (12) in Reihen; `space-y-*` für vertikale Stapel statt einzelner `mt-*`.

## 4. Border-Radius

| Token | Wert | Verwendung |
|---|---|---|
| `--rounded-btn` / `rounded-btn` | `0.625rem` (10 px) | Buttons, Inputs, Selects, Textareas, Felder |
| `--rounded-box` / `rounded-box` | `1rem` (16 px) | Cards |
| `rounded-full` (9999 px) | — | **nur** Pills, Badges, Chips, Nav, Icon-Buttons, Segmented-Control-Container |
| `rounded-t-2xl` | 1rem oben | **nur** Bottom-Sheet (Modal von unten) |

**Verboten:** `rounded-lg`, `rounded-xl`/`rounded-2xl` auf Cards und Buttons, `rounded-full` auf normalen Buttons (außer Icon-Buttons/Segmented Control), beliebige `rounded-[…]`.

## 5. Schatten

| Token | Wert | Verwendung |
|---|---|---|
| `shadow-card` | `0 2px 4px rgb(0 0 0 / 0.35), 0 10px 28px rgb(0 0 0 / 0.45)` | alle Cards, Nav, Sheets |
| `shadow-card-hover` | `0 4px 8px rgb(0 0 0 / 0.4), 0 16px 36px rgb(0 0 0 / 0.5)` | `.card--elevated`, Hover |
| `--glow-shadow` / `--glow-shadow-sm` / `--glow-text` | siehe §1 | aktive/primäre Elemente (`.card--active`, `.glow-pill`, `.glow-text`, aktiver Nav-Pill, `chip-3d[aria-pressed]`, `btn-3d`) |

**Verboten:** `shadow-sm`/`shadow-md`/… und `shadow-[…]` in `src/` — nur die obigen Tokens. Alles außer aktiven Elementen bleibt flach dunkel.

## 6. Komponenten

**React-Primitives (verbindlich in TSX):** `src/ui/components.tsx` kapselt die Komponenten-Klassen — in TSX nur diese verwenden, keine rohen Klassen-Strings:

| Primitive | Klassen | Props |
|---|---|---|
| `<Card>` | `card` + `card--*` | `variant`: default/flat/elevated/tinted/accent-bar/active · `compact` = p-4 (sonst p-6) · `as`: section/div · `className` für Sonderfälle (z. B. `border-dashed border-primary/40` bei Drop-Zonen) |
| `<Btn>` | `btn` + `btn-*` | `variant`: primary/outline/ghost/error/success/accent/secondary · `size`: xs/sm/md/lg · `circle` (Icon-Buttons) |
| `<Btn3d>` | `btn btn-3d` + `btn-3d--*` | `variant`: primary (Default)/accent/paper/outline/icon · `size`: sm/md/lg — **nie** `btn-primary` o. Ä. zusätzlich setzen |
| `<Chip3d>` | `chip-3d` + `chip-dot` | `pressed` → `aria-pressed` (nie die Klasse `active`) |
| `<Input3d>` / `<Select3d>` | `input`/`select` + `field-3d` | alle Element-Props via Spread |

### Buttons

| Klasse | Verwendung |
|---|---|
| `btn btn-primary` | primäre Aktion, flach; `:active` 1 px down |
| `btn btn-outline` | sekundär; Hover = Primary-Tint + Primary-Rand/-Text |
| `btn btn-ghost` | tertiär / Icon-Aktionen in Listen |
| `btn btn-error` | destruktiv — auf Akzent (Slate) gemappt, **nie Rot** |
| `btn-3d` (+ `--sm` 3 px, `--lg` 7 px; Default-Tiefe 5 px) | primäre CTAs als 3D-„Clay": Kante `color-mix(in srgb, oklch(var(--p)) 68%, black)`, Inset-Highlight oben, `:active` fährt die Kante ein |
| `btn-3d--accent` / `--paper` / `--outline` / `--icon` | Varianten (icon = 40×40 rund) |

**Regeln:** `btn-3d` **nie** mit `btn-primary`/`btn-secondary`/`btn-accent`/`btn-outline` kombinieren (die Varianten heißen `btn-3d--*`). Primäre Aktionen ≥ 44 px Tastziel (`btn` md); `btn-sm` (32 px) nur sekundär; `btn-xs` nur icon-only in dichten Listen, nie als primäre Aktion. Fokus-Ring überall: `outline: 3px solid oklch(var(--p)); outline-offset: 2px`.

### Cards

Immer `.card` — enthält bereits `rounded-box border border-base-300 bg-base-100 p-6 shadow-card`. Padding-Override nur `p-4` (kompakt).

| Variante | Verwendung |
|---|---|
| `card--flat` | ohne Rand/Schatten |
| `card--elevated` | `shadow-card-hover` |
| `card--tinted` | Primary-Tint (12 %) + Primary-Rand (35 %) |
| `card--accent-bar` | 4 px Primary-Leiste links |
| `card--active` | aktiver Zustand (z. B. laufende Übung): Primary-Rand 55 % + `--glow-shadow` |

**Verboten:** manuelles Copy-pasten von `border border-base-300 bg-base-100 shadow-card` neben `.card`; `border-dashed` nur für Drop-Ziele; Akzent-Leisten nur als `card--accent-bar` (4 px), nicht `border-l-2`.

### Formulare

- `input` / `select` / `textarea` mit `.field-3d`: 1 px Rand + 3 px Unterkante `base-300`; Fokus: Unterkante Primary + 3 px Outline. Nummernfelder zusätzlich `.no-spinner`.
- `.label`: `text-sm font-medium text-base-content/80`.
- Validierungsfehler: `text-error` (die einzige erlaubte Rot-Verwendung).

### Chips / Toggles

`.chip-3d` mit **`aria-pressed="true"`** für ausgewählt (22-px-Check-Kreis in Primary + Kante + Glow). **Nie** die Klasse `active` verwenden — der CSS-Selektor greift nur auf `aria-pressed`.

### Navigation

`.nav-3d` — aktiver Tab = `a.active` (Primary-Tint + Primary-Text + 3-px-Kante + `--glow-shadow-sm`). App-Nav: `nav-3d fixed bottom-3 left-3 right-3 z-10 rounded-full border border-base-300 bg-base-100 px-2 py-2 shadow-card`.

### Badges / Eyebrows

`.badge` = Pill (`rounded-full`), `font-mono text-xs font-semibold uppercase tracking-wide`; `.badge-soft` = Primary-Tint. Status: `badge-success` / `badge-warning` / `badge-error` (nur Validierung) / `badge-info` (neutral). `.eyebrow` = Mono, Primary, uppercase, `tracking-[0.14em]` über Überschriften.

### Mini-Charts (Sparkline)

`.spark-line` / `.spark-area` / `.spark-dot` = `oklch(var(--p))` (Linie, Fläche, Endpunkt mit `drop-shadow(var(--glow-shadow-sm))`); `.spark-grid` = `oklch(var(--b3))` (Gitternetz). **Nie** `stroke="var(--p)"` / `fill="var(--p)"` als SVG-Attribut verwenden — `--p` ist nur der oklch-Kanal, kein gültiger Farbwert; das rendert grau/schwarz statt Primary.

### Modals / Overlays (Z-Skala verbindlich)

| Ebene | z | Pattern |
|---|---|---|
| Bottom-Nav / Floating-Bar | `z-10` | `fixed bottom-…` |
| Bottom-Sheet (z. B. ExercisePicker) | `z-30` | `fixed inset-0` + Overlay `bg-black/60`; Sheet `rounded-t-2xl max-h-[78vh] border border-base-300 bg-base-100 p-4 shadow-card` |
| Vollbild-Seite (z. B. Datenschutz) | `z-50` | `fixed inset-0 overflow-y-auto bg-base-100`; Content `mx-auto max-w-2xl px-4 py-6` |

### Icons

Line-Icons in `src/ui/icons.tsx`: `viewBox 0 0 24 24`, `strokeWidth={2}`, `strokeLinecap/join="round"`, `fill="none"`, `stroke="currentColor"` (monochrom Textfarbe; aktive Zustände Primary). Größen: Default 24, Inline 20, Bottom-Nav 17. Neue Icons immer als Set im gleichen Raster.

## 7. Verbotsliste (aus dem Codebase-Audit, am 2026-12-13 aufgeräumt)

Folgende Muster wurden im Audit gefunden und sind **untersagt** (die Existing-Stellen wurden migriert — Neuverstöße fallen im Review auf):

1. Tailwind-Default-Farben in `src/` (`bg-rose-500/20 text-rose-300` etc. in `ExercisePicker.tsx`, `bg-white text-black` in `Dashboard.tsx`).
2. `text-[9px]` / `text-[10px]` / `text-[11px]` (~39 Stellen) — stattdessen `text-xs`.
3. `rounded-lg` (33×) — stattdessen `rounded-box` (Cards) / `rounded-btn` (Controls) / `rounded-full` (Pills).
4. Manuelles Card-Markup (`border border-base-300 bg-base-100 … shadow-card` neben `.card`, 55×) — stattdessen `.card` + Varianten.
5. Card-Padding `p-1`/`p-2`/`p-3`/`p-5` — stattdessen `p-6` (Default) oder `p-4` (kompakt).
6. `btn-3d` kombiniert mit `btn-primary`/`btn-secondary`/`btn-accent`/`btn-outline` — stattdessen `btn-3d--*`.
7. `chip-3d … 'active'` ohne `aria-pressed` — stattdessen `aria-pressed={…}`.
8. `text-error` auf Lösch-/Logout-Buttons (Rot) — stattdessen Akzent (`btn-error`/`text-base-content`) bzw. Rot nur für Validierungsfehler.
9. `glow-text` / `glow-pill` / `card--active` / `card--tinted` / `card--accent-bar` / `option-card` definiert, aber 0× genutzt — ab sofort für die vorgesehenen Zustände verwenden.
10. `tracking-wider` ad hoc — stattdessen `.eyebrow`/`.badge` (0.14em) oder normal.
11. Gemischte Modal-Pattern ohne Z-Skala — stattdessen §6.

## 8. Änderungen am Design-System

Token-Änderungen nur in `design-mci/` (tokens.js / tokens.css / tailwind.preset.js / components.css) **und gleichzeitig** in dieser Datei. Design-Entscheidungen dokumentieren (`MEMORY.md`). `design-v2/` nicht anfassen.
