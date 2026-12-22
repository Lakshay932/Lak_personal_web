/* NADIR scroll animation: scroll position → frame number → draw that frame on a transparent canvas.

   The frames (public/nadir/frames/frame_0001.webp … frame_0210.webp) are pre-rendered from Blender
   with a transparent background, so the site's neon background shows around and through them. */

const TOTAL = 210;          // frames in the sequence
const HOLD = 0.12;          // last 12% of the scroll holds the final frame
const FIRST_BATCH = 20;     // load these first so the section is usable quickly
const PARALLEL = 6;         // how many frames to download at once after that
const VIDEO_FROM = 188;     // frame at which the video appears (screen starts going green ~185, so just a quick flash)

const section = document.getElementById('reel');
// Three full-size canvases, each in its own tilted panel (see styles.css):
//   left  = the case (left of CUT), right = the player (right of CUT, drawn bigger),
//   cd    = the flying CD, cut out as a circle. Its panel blends from the case's tilt/size to the
//           player's while it travels, so the CD grows gradually instead of jumping when it changes sides.
const [left, right, cdLayer] = ['nadir-left', 'nadir-right', 'nadir-cd'].map(id => document.getElementById(id).getContext('2d'));
const cdPanel = cdLayer.canvas.parentElement;
const CUT = 0.442;           // just right of the case's edge: nothing but the CD ever crosses it

// Where the CD is while it flies across (measured from the frames once): [frame, centre x, centre y] as 0..1
// of the frame, straight lines in between. Before the first frame it's on the case; after the last, in the player.
const CD_PATH = [[109, .3615, .448], [124, .4406, .4407], [138, .5031, .4593], [154, .5323, .4611], [173, .674, .463]];
const CD_RADIUS = 164 / 1920; // CD radius as a fraction of frame width (~158px of 1920, plus a little margin)
const CD_BLEND = [109, 156]; // frames over which it turns from the case's angle/size to the player's

function cdAt(f) {
  if (f < CD_PATH[0][0] || f > CD_PATH.at(-1)[0]) return null;
  let i = 0;
  while (CD_PATH[i + 1][0] < f) i++;
  const [f0, x0, y0] = CD_PATH[i], [f1, x1, y1] = CD_PATH[i + 1] ?? CD_PATH[i], k = (f - f0) / (f1 - f0 || 1);
  const t = Math.min(Math.max((f - CD_BLEND[0]) / (CD_BLEND[1] - CD_BLEND[0]), 0), 1);
  return { x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k, t: t * t * (3 - 2 * t) };   // smoothstep: eases in and out
}
const loader = document.getElementById('nadir-loader');
const pct = document.getElementById('nadir-pct');
const hint = document.getElementById('nadir-hint');
const video = document.getElementById('nadir-video');

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const step = matchMedia('(max-width: 768px)').matches ? 2 : 1;   // phones: every 2nd frame (105 total)

// Frame numbers we'll actually use, e.g. [1,2,3,…,210] or [1,3,5,…,209,210] on phones.
const used = [];
for (let n = 1; n <= TOTAL; n += step) used.push(n);
if (used.at(-1) !== TOTAL) used.push(TOTAL);

// Desktop: 1280px frames (~90 KB). Phones: 800px frames (~50 KB). Originals are 1920px in NADIR_web.
const DIR = step === 2 ? 'frames-sm' : 'frames';
const url = n => `nadir/${DIR}/frame_${String(n).padStart(4, '0')}.webp`;
const images = new Map();   // frame number → loaded <img>

function load(n) {
  return new Promise(resolve => {
    const img = new Image();
    img.decoding = 'async';
    // decode before use, so drawing it later never stalls the scroll
    img.onload = () => (img.decode ? img.decode() : Promise.resolve()).catch(() => {}).then(() => { images.set(n, img); resolve(); });
    img.onerror = resolve;    // a missing frame just gets skipped (we draw the nearest loaded one)
    img.src = url(n);
  });
}

// ---------- Drawing ----------
let shown = -1;   // frame currently on the canvas
let want = 1;     // frame the scroll position asks for (the loader fetches around it first)

// Closest loaded frame at or before n (so scrolling ahead of the download never shows a blank).
function nearestLoaded(n) {
  for (let i = n; i >= 1; i--) if (images.has(i)) return i;
  return null;
}

function draw(n) {
  const f = nearestLoaded(n);
  if (f === null || f === shown) return;   // only redraw when the frame actually changes
  shown = f;
  const img = images.get(f), W = left.canvas.width, H = left.canvas.height, path = cdAt(f);   // canvases are 1280x720
  const cd = path && path.t < 1 ? path : null;   // once fully blended, the player's panel just draws the CD itself
  const circle = ctx => { ctx.beginPath(); ctx.arc(cd.x * W, cd.y * H, CD_RADIUS * W, 0, Math.PI * 2); };

  // Case and player: each draws its side of the frame, minus the CD while it's flying.
  [[left, 0, CUT * W], [right, CUT * W, W]].forEach(([ctx, x0, x1]) => {
    ctx.clearRect(0, 0, W, H);                       // never fill: keep it transparent
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, 0, x1 - x0, H); ctx.clip();
    ctx.drawImage(img, 0, 0, W, H);
    if (cd) { ctx.globalCompositeOperation = 'destination-out'; circle(ctx); ctx.fill(); }   // punch the CD out
    ctx.restore();
  });

  // Flying CD: just the circle, in a panel whose tilt/size is part-way between case (t=0) and player (t=1).
  cdLayer.clearRect(0, 0, W, H);
  if (cd) {
    cdLayer.save(); circle(cdLayer); cdLayer.clip(); cdLayer.drawImage(img, 0, 0, W, H); cdLayer.restore();
    cdPanel.style.setProperty('--t', cd.t);
  }
}

// Scroll progress through the section, 0 at its top, 1 at its bottom.
function progress() {
  const r = section.getBoundingClientRect();          // read-only: no layout thrashing
  const scrollable = r.height - innerHeight;
  return scrollable > 0 ? Math.min(Math.max(-r.top / scrollable, 0), 1) : 1;
}

function frameFor(p) {
  const t = Math.min(p / (1 - HOLD), 1);              // reach the last frame before the end, then hold
  return used[Math.round(t * (used.length - 1))];
}

// Redraw at most once per animation frame, and only when something scrolled.
let queued = false;
function update() {
  queued = false;
  const p = progress();
  const frame = reduced ? TOTAL : frameFor(p);
  draw(frame);
  want = frame;
  if (frame > 120 && video.preload !== 'auto') { video.preload = 'auto'; video.load(); }   // fetch the screen video only when it's nearly needed
  setVideo(frame >= VIDEO_FROM);
  hint.classList.toggle('gone', p > 0.03);
}

// ---------- Screen video ----------
// Fades in and plays from the start once the screen is on; scrolling back pauses, hides and rewinds it.
function setVideo(on) {
  if (on === video.classList.contains('on')) return;   // no change
  video.classList.toggle('on', on);
  if (on) {
    video.currentTime = 0;
    if (!reduced) video.play().catch(() => {});        // muted, so autoplay is allowed
  } else {
    video.pause();
    video.currentTime = 0;
  }
}
function requestUpdate() {
  if (!queued) { queued = true; requestAnimationFrame(update); }
}
addEventListener('scroll', requestUpdate, { passive: true });
addEventListener('resize', requestUpdate);

// ---------- Loading ----------
async function preload() {
  // Reduced motion: only the final frame is ever shown.
  const order = reduced ? [TOTAL] : used;
  const first = order.slice(0, FIRST_BATCH);
  let done = 0;
  const tick = () => { pct.textContent = Math.round(++done / order.length * 100); };

  await Promise.all(first.map(n => load(n).then(tick)));
  loader.classList.add('gone');
  requestUpdate();

  // The rest, a few at a time, always the missing frame nearest to (preferably just ahead of) where the user is.
  const pending = new Set(order.slice(FIRST_BATCH));
  const next = () => {
    let best = null, bd = Infinity;
    for (const n of pending) { const d = n >= want ? n - want : (want - n) * 3; if (d < bd) { bd = d; best = n; } }
    pending.delete(best);
    return best;
  };
  const worker = async () => {
    while (pending.size) { await load(next()); tick(); requestUpdate(); }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}
preload();
