import NeonGrid from './neon-background.js';
import './nadir-scroll.js';
import './reels.js';
import './game.js';

const bg = NeonGrid({
  el: '#bg',
  color: 0xc8ff00,   // accent colour
  speed: 1,          // animation speed
  haze: 1,           // 0 to 1.5, drifting light haze
  grain: 1,          // 0 to 1.5, film grain
  dust: true,        // drifting dust and the centre particles
  stars: true,       // the two dotted stars
  distort: 1,        // how much the cursor and clicks scatter the particles (0 = off)
});

// The UFO (three.js) loads after the page, so it never delays the first paint.
import('./ufo.js').then(m => m.default(bg)).catch(e => console.warn('UFO failed to load', e));

// Clean up when Vite hot-reloads this file, so you never get two backgrounds.
if (import.meta.hot) import.meta.hot.dispose(() => bg.destroy());

