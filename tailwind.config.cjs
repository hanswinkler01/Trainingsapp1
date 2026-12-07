const mciPreset = require('./design-mci/tailwind.preset.js');
const { mciGlow } = require('./design-mci/tokens.js');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  presets: [mciPreset],
  plugins: [require('daisyui')],
  daisyui: {
    // Eigenes Corporate Design „MCI Dark + Glow" (design-mci/) — design-v2 bleibt unberührt
    themes: [{ 'mci-glow': mciGlow }],
    darkTheme: 'mci-glow',
  },
};
