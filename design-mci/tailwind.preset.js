/** Corporate Design „MCI Dark + Glow" — Tailwind-Preset für die Traningsapp.
 *  Eigenständig; design-v2/ (Koralle) wird von dieser App nicht mehr verwendet.
 *  Verwendung in tailwind.config.cjs:
 *    const mciPreset = require("./design-mci/tailwind.preset.js");
 *    presets: [mciPreset]
 *
 *  Palette: Orange #FF6B00 auf Nacht #0E0E10, Karten #17171B, Linien #3A3A44.
 *  Schriften: Montserrat (Display/UI, auch 800/900 italic) + IBM Plex Mono (Badges/Eyebrows/Zahlen).
 */
module.exports = {
  theme: {
    extend: {
      colors: {
        ember: {
          50: '#FFF3E8',
          100: '#FFE3CC',
          200: '#FFC699',
          300: '#FFA366',
          400: '#FF8A3D', // primary-focus / Hover
          500: '#FF6B00', // primary
          600: '#E85F00',
          700: '#C25200',
          800: '#8F3B00',
          900: '#5C2700',
          DEFAULT: '#FF6B00',
          dark: '#FF8A3D',
        },
        coal: {
          DEFAULT: '#0E0E10', // Basis/Hintergrund
          card: '#17171B', // Karten (base-100)
          card2: '#1E1E26', // Felder, Tabellenköpfe (base-200 hell)
          line: '#3A3A44', // Ränder (base-300)
        },
      },
      fontFamily: {
        display: ["'Montserrat'", 'ui-sans-serif', 'system-ui', 'sans-serif"],
        sans: ["'Montserrat'", 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif"],
        mono: ["'IBM Plex Mono'", 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: {
        box: '1rem',
        btn: '0.625rem',
      },
      boxShadow: {
        card: '0 2px 4px rgb(0 0 0 / 0.35), 0 10px 28px rgb(0 0 0 / 0.45)',
        'card-hover': '0 4px 8px rgb(0 0 0 / 0.4), 0 16px 36px rgb(0 0 0 / 0.5)',
      },
    },
  },
};
