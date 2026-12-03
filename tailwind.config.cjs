const h2Preset = require('./design-v2/tailwind.preset.js');
const { h2Light, h2Dark, h2Contrast } = require('./design-v2/tokens.js');

// MCI-Design (gemessen an mcisolutions.de): Montserrat, dunkler Grund, lila Akzent
const mci = {
  primary: '#8B5CF6',
  'primary-focus': '#A78BFA',
  'primary-content': '#FFFFFF',
  secondary: '#26262E',
  'secondary-focus': '#32323C',
  'secondary-content': '#F0F0F0',
  accent: '#F0F0F0',
  'accent-focus': '#0E0E10',
  'accent-content': '#0E0E10',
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

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  presets: [h2Preset],
  plugins: [require('daisyui')],
  daisyui: {
    themes: [{ mci }, { 'h2-light': h2Light }, { 'h2-dark': h2Dark }, { 'h2-contrast': h2Contrast }],
    darkTheme: 'h2-dark',
  },
};
