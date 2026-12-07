/**
 * Corporate Design „MCI Dark + Glow" — DaisyUI-Theme für die Traningsapp.
 *
 * Eigenständiges Design-Paket (design-mci/), gemessen am Vorbild mcisolutions.de:
 * dunkler Grund (#0E0E10), Karten #17171B, Akzent Orange #FF6B00 — plus
 * „Glow"-Akzenten (radialer Hintergrund, leuchtende Primär-Elemente), siehe tokens.css.
 *
 * Das Paket design-v2/ („Koralle & Espresso") bleibt unberührt und gehört zum
 * anderen Projekt — hier wird es nicht mehr importiert.
 *
 * Verwendung in tailwind.config.cjs:
 *   const { mciGlow } = require('./design-mci/tokens.js');
 *   daisyui: { themes: [{ 'mci-glow': mciGlow }] }
 */
const mciGlow = {
  primary: '#FF6B00',
  'primary-focus': '#FF8A3D',
  'primary-content': '#1A0E00',
  secondary: '#26262E',
  'secondary-focus': '#32323C',
  'secondary-content': '#F0F0F0',
  accent: '#26262E',
  'accent-focus': '#32323C',
  'accent-content': '#F0F0F0',
  neutral: '#F0F0F0',
  'neutral-focus': '#0E0E10',
  'neutral-content': '#0E0E10',
  'base-100': '#17171B',
  'base-200': '#0E0E10',
  'base-300': '#3A3A44',
  'base-content': '#F0F0F0',
  info: '#8A8A96',
  'info-content': '#F0F0F0',
  success: '#22C55E',
  'success-content': '#0E0E10',
  warning: '#F59E0B',
  'warning-content': '#0E0E10',
  error: '#EF4444',
  'error-content': '#FFFFFF',
  '--rounded-box': '1rem',
  '--rounded-btn': '0.625rem',
  '--rounded-badge': '9999px',
};

module.exports = { mciGlow };
