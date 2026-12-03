# Corporate Design H. v2 — „Koralle“ — Komponenten-Spezifikation

Gilt für alle App-Projekte (Basis: Tailwind 3 + DaisyUI 4, Themes `h2-light`/`h2-dark`).
Fertige Klassen liegen in `components.css`, visuelle Referenz in `preview/design-seite.html`.
Eigenständig gegenüber dem alten Paket in `../design/` — dort gelten die Blau/Gelb-Regeln weiter.

Charakter: **präzise · einladend · seriös** — warme neutrale Basis (Milch/Nacht), eine
mutige Leitfarbe (Koralle), klare Kanten, 1px-Ränder, flache Buttons.

## Farben (60-30-10)

| Rolle | Token | Hell | Dunkel |
|---|---|---|---|
| 60 % Basis | `base-100/200/300` | Milch `#FAF6F0` / Sand `#F1EAE0` / Taupe `#978871` | Nacht `#171210` / `#211A15` / `#7A7466` |
| 30 % Text | `base-content` | Espresso `#231C16` | `#F5EFE6` |
| 10 % Primär | `primary` | Koralle `#D63F14` | `#FD7E57` |
| Sekundär/Tints | `secondary` | Pfirsich `#F7E0D3` | `#3B241B` |
| Akzent (sparsam) | `accent` | Espresso `#231C16` | Milch `#F5EFE6` |

Statusfarben nur funktional: success `#1E7A4C`/`#43C17E`, warning `#B45309`/`#E8A33D`,
error `#C02626`/`#F0655A` (nur Formular-Validierung), info warmes Grau.
**Kein Blau, kein Gelb** in der gesamten Palette.

## Typografie

- Display / Headlines / Wordmark: **Bricolage Grotesque** 500–800
- Fließtext / UI: **Inter** 400/500/600
- Badges / Eyebrows / Zahlen: **IBM Plex Mono** 500/600, uppercase, letter-spacing 0.14em

## Buttons

Zwei Stile: **flache** Standard-Buttons in der App, **3D-„Clay“-Buttons** für primäre Call-to-Actions (Marketing, Onboarding, „Mitmachen“).

| Stil | Klasse | Look |
|---|---|---|
| Primär flach | `btn btn-primary` | Koralle solid, weißer Text (dunkel: heller Koralle-Ton, dunkler Text); `:active` 1px nach unten |
| Outline | `btn btn-outline` | Rand `base-300`, Text `base-content`; Hover: Pfirsich-Tint + Koralle-Rand/-Text |
| Destructiv | `btn-error` | auf Akzent (Espresso/Milch) gemappt — Rot bleibt Validierung vorbehalten |
| Ghost | `btn btn-ghost` | transparent, Hover Pfirsich-Tint |
| 3D („Clay“) | `btn-3d` (+ `--accent`, `--paper`, `--sm`, `--lg`) | siehe Aufbau unten |

### 3D-Button — Aufbau
- Harte Kante unten in `--pf` (`0 var(--depth) 0 var(--pf)`), Tiefe default 5 px (`--sm` 3 px, `--lg` 7 px)
- Inset-Highlight oben (`inset 0 1px 0 rgb(255 255 255 / .28)`), warmer Schatten `rgb(35 28 22 / .28)`
- `:active` fährt die Kante ein (`translateY(depth)`) — der Button „drückt sich"; `:disabled` Deckkraft 55 %
- Varianten: `--accent` (Espresso/Milch, Kante `--af`), `--paper` (base-100, Kante base-300)
- Fokus-Ring: 3 px `color-mix(primary 45%, transparent)`

### Weitere 3D-Anwählfelder (Stil „Supermärkte & Gänge“, gemessen aus der App)
Button-Grundfläche in der App (Dark): Koralle `#FD7E57` mit Text `#33150A`; die 3D-Kante ist die **abgedunkelte** Grundfarbe (`color-mix(… 62–68 %, black)`), nicht die helle Fokusfarbe.

| Control | Klasse | Look |
|---|---|---|
| Outline-Button 3D | `btn-3d btn-3d--outline` | transparent, 1px Rand base-300, Kante `0 depth 0 base-300` — z. B. „Abmelden“ in der Topbar |
| Icon-Button 3D | `btn-3d btn-3d--icon` | 40×40 px, rund, Kante 3 px — z. B. „?“ Hilfe |
| Nav-Pill 3D | `.nav-3d a` / `.active` | aktiver Tab als Pill in Akzent (Espresso/Milch) mit 3px-Kante |
| Chip / Toggle 3D | `.chip-3d[aria-pressed="true"] .chip-dot` | Check-Kreis (22 px) in Primary mit 3px-Kante; unchecked = Ring in base-300 |
| Eingabefeld 3D | `.field-3d` auf input/select/textarea | 1px Rand base-300 + 3px Unterkante; Fokus: Ring Koralle + Unterkante Primary |

Alle 3D-Controls: `:active` fährt die Kante ein (`translateY(depth)`).

Fokus-Ring überall: 3 px `color-mix(primary 45%, transparent)`. Größen: `sm` 32 px · `md` 44 px (Standard) · `lg` 56 px — primäre Aktionen immer ≥ 44 px Tastziel.

## Boxen / Cards

| Variante | Klasse | Look |
|---|---|---|
| Standard | `card` | `base-100`, Rand `base-300/70`, Radius 1rem, `shadow-card`, Padding 1.5rem |
| Flach | `card card--flat` | ohne Rand/Schatten (auf farbigen Flächen) |
| Abgehoben | `card card--elevated` | `shadow-card-hover` |
| Getönt | `card card--tinted` | Pfirsich-Hintergrund (Hinweise) |
| Akzent-Bar | `card card--accent-bar` | 4 px Koralle-Kante links |

## Formulare

- `input` / `select` / `textarea`: Radius 0.625rem, Rand `base-300`, Fokus-Ring Koralle
- `label`: Inter 500, 0.875rem, `base-content/80`
- Fehler: Rand + Text in `error` (Rot)

## Badges & Eyebrows

- `badge`: Pill (`rounded-full`), **IBM Plex Mono**, `text-xs`, uppercase — Signatur-Detail von v2
- `badge-soft`: Pfirsich-Hintergrund, `pfirsich-ink`-Text
- `eyebrow`: Mono-Label über Überschriften in Koralle

## Barrierefreiheit (WCAG 2.2 AA)

Verbindlich für alle Apps auf Basis dieses Pakets:

- **Status nie allein über Farbe** — immer Icon + Text (z. B. Fehler = Warn-Icon + Meldungstext, nicht nur roter Rand). Grund: Koralle `#D63F14` vs. Error-Rot `#C02626` fallen unter simulierter Rot-Grün-Schwäche (Deuteranopie/Protanopie, Brettel-Modell) auf ΔE ≈ 10 zusammen; Koralle vs. Success-Grün bleibt dagegen mit ΔE ≥ 63 unterscheidbar.
- **Kontrast:** Text ≥ 4.5:1, UI/Nicht-Text (Ränder, Kanten, Icons) ≥ 3:1. Vollständig geprüft und bestanden (63 Paare, 21 Elemente × 3 Themes) — siehe `preview/kontrast-report.html` / `kontrast-report.png` (auch in Canva hochgeladen). Kernwerte: Button-Text Light 4.58:1 / Dark 6.63:1 / Contrast 6.07:1; Ränder (b3) Light 3.21:1 (`#978871`), Dark 4.00:1 (`#7A7466`), Contrast 4.09:1; Links/Eyebrows über `--pf` Light 5.63:1.
- **Tastziele:** primäre Aktionen ≥ 44 px (siehe Button-Größen).
- **Fokus-Ring:** immer sichtbar — 3 px **solid** `var(--p)` (Light 4.26:1, Dark 7.34:1; eine 45%-Aufhellung wäre im Dark nur 2.06:1 und fällt damit durch).
- **High-Contrast-Theme:** optional `h2-contrast` (in tokens.css/tokens.js) — reinweiß `#FFFFFF` / schwarz `#000000`, harte Kanten (`b3 #8A7B6C`, 4.09:1), Koralle kontrastverstärkt `#B5340E` (Button-Text 6.07:1). Umschalten: `document.documentElement.dataset.theme = "h2-contrast"` bzw. automatisch über `prefers-contrast: more`.
- **Motion:** `prefers-reduced-motion` respektieren — Button-Transitionen sind kurz (0.1–0.15 s).

## Icons & Signet

- Line-Icons, 2 px Strichstärke, 24-px-Raster, abgerundete Ecken
- Monochrom in Textfarbe (Espresso hell / Milch dunkel); aktive/interaktive Zustände in Koralle
- Signet: geometrisches „H.“ (zwei Balken + Steg) in Textfarbe, Punkt als Koralle-Quadrat — siehe `assets/signet-h.svg`
- App-Icon: 1024×1024 px, Signet zentriert mit ca. 10 % Rand, Grund Milch (light) bzw. Nacht (dark) — `assets/app-icon-light.svg` / `app-icon-dark.svg`
