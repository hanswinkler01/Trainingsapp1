const h2Preset = require('./design-v2/tailwind.preset.js');
const { h2Light, h2Dark, h2Contrast } = require('./design-v2/tokens.js');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  presets: [h2Preset],
  plugins: [require('daisyui')],
  daisyui: {
    themes: { 'h2-light': h2Light, 'h2-dark': h2Dark, 'h2-contrast': h2Contrast },
    darkTheme: 'h2-dark',
  },
};
