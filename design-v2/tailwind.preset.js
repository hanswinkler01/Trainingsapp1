/** Corporate Design H. v2 — „Koralle“ — Tailwind-Preset für neue App-Projekte.
 *  Eigenständig gegenüber ../design/tailwind.preset.js (altes Blau/Gelb).
 *  Verwendung in tailwind.config.js:
 *    import h2Preset from "../../design-v2/tailwind.preset.js";
 *    export default { content: [...], presets: [h2Preset], plugins: [require("daisyui")], daisyui: { themes: { "h2-light": h2Light, "h2-dark": h2Dark } } };
 *  DaisyUI-Tokens (Farben als CSS-Variablen) liegen in design-v2/tokens.css.
 *
 *  Palette „Koralle & Espresso“ (KEIN Blau/Gelb):
 *  Koralle #D63F14 (hell) · #FD7E57 (dunkel) · Pfirsich #F7E0D3 / #3B241B
 *  Milch #FAF6F0 · Sand #F1EAE0 · Taupe #978871 · Espresso #231C16 · Nacht #171210
 */
module.exports = {
  theme: {
    extend: {
      colors: {
        koralle: {
          50: "#fff4ef",
          100: "#ffe6db",
          200: "#ffcdb8",
          300: "#ffa88c",
          400: "#fd7e57", // primary dunkel
          500: "#f9572b",
          600: "#e8491d",
          700: "#d63f14", // primary hell (Buttons)
          800: "#b5340e", // Links / Hover
          900: "#8f2b0c",
          DEFAULT: "#d63f14",
          dark: "#fd7e57",
        },
        pfirsich: {
          DEFAULT: "#f7e0d3",
          deep: "#efd0be",
          ink: "#8f2b0c",
          dark: "#3b241b",
        },
        milch: { DEFAULT: "#faf6f0", deep: "#f1eae0", line: "#978871" },
        espresso: { DEFAULT: "#231c16", soft: "#5c5348", deep: "#171210" },
        nacht: { DEFAULT: "#171210", 2: "#211a15", 3: "#7a7466" },
      },
      fontFamily: {
        display: ["'Bricolage Grotesque'", "Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ["Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["'IBM Plex Mono'", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      borderRadius: {
        box: "1rem",
        btn: "0.625rem",
      },
      boxShadow: {
        card: "0 1px 2px rgb(35 28 22 / 0.05), 0 4px 14px rgb(35 28 22 / 0.07)",
        "card-hover": "0 2px 4px rgb(35 28 22 / 0.07), 0 12px 28px rgb(35 28 22 / 0.11)",
      },
    },
  },
};
