import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import uiScale from './scripts/postcss-ui-scale.js';

export default {
  plugins: [
    tailwindcss,
    uiScale(),
    autoprefixer,
  ],
}
