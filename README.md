# Lakshay Sachdeva — portfolio site

Editor · cinematographer · filmmaker. One page: hero (name), "Me?" (photo, intro, software), "My work" with a scroll-driven CD animation (NADIR) and links to projects, and contact links, all over an animated neon background. A 3D UFO lights up the headings with its beam.

## Run it locally

Needs [Node.js](https://nodejs.org) 18+.

```
npm install      # once
npm run dev      # opens http://localhost:5173 (or the next free port)
```

Ctrl + C stops it.

## Your content

- **Boxing game ("Me?" box):** `src/game.js`. Your photo forms out of particles; **LET'S PLAY A BOXING MATCH** opens the how-to-play legend (`.game-legend` in `index.html`); **FIGHT** morphs you into your boxing poses. Combo circles (green, numbered, on you) come back to back; when you wind up, the player clicks the orange shields in order to block (unblocked, you lunge in with the punch). Every hit the player lands plays your getting-hit frames slowly enough to read (knocked back, away from the side they hit): a red particle glove lands where they hit and that spot of you glows red. COMBO x2, FULL COMBO!, BLOCKED!, OUCH! and the points show as particle text above your head (`banner()`). After a full combo you come back with a punch. Difficulty per round is `pace()` near the top of the file: rounds 1-2 are slow (few circles that stay up long, rare, slow punches, on-screen tips in round 1) so players learn the game; from round 3 it speeds up every round.
- **Boxing poses:** all poses live in `public/images/fight-poses.bin` (5000 particles per pose), built by `/usr/bin/python3 tools/build-poses.py` from `tools/me-cutout.png` (pose 0, the photo), `tools/poses-grid.png` (3x3 grid of boxing frames) and `tools/hits-grid.png` (3x3 grid of getting-hit frames; played when your hits land). Frames are cut out with u2net; the game mirrors punches and hits for the other side itself. To change a pose, replace a grid image (same 3x3 layout, black lines between frames) and re-run the script. `POSES` in the script and the pose names at the top of `game.js` say which frame is which; `GLOVES` marks where the gloves are in each frame (they glow brighter).
- **Software logos:** inline SVGs from Simple Icons (CC0 icon data; the brands belong to their owners). CapCut has no Simple Icons logo, so it uses a generic clip icon. To add one, copy its path from simpleicons.org into a new `<li>` like the others.
- **Intro and software:** edit the text in the `#me` section of `index.html`.
- **Work links:** replace each `href="#"` on the cards in the `#work` section.
- **Reels:** add or remove links in `REELS` at the top of `src/reels.js`.

## Performance notes

The animated background renders at 1x resolution, the CD animation canvases are 1280x720, and there are no `backdrop-filter`s, blend modes or filters on the animation canvases: each of those re-rendered on every scroll frame. Keep it that way if you add effects.

## Deploy

```
npm run build
```

This creates the **`deploy/`** folder: the whole site (page, code, 210 animation frames, screen video). Upload that folder to any static host:

- **Netlify:** drag `deploy/` onto app.netlify.com/drop.
- **Vercel / Netlify from Git:** build command `npm run build`, output directory `deploy`.
- **GitHub Pages or any web server:** upload the contents of `deploy/`. Paths are relative, so a sub-folder works too.

It must be served over http(s); double-clicking `deploy/index.html` won't work (browsers block modules on `file://`). To check the build locally: `npm run preview`.

## Files

| Path | What it is |
|---|---|
| `index.html` | The page and all its sections. |
| `src/site.js` | Entry point: starts the background and the NADIR animation. Background options live here. |
| `src/neon-background.js` | The animated background (WebGL haze, grain, particle stars that react to the cursor). |
| `src/nadir-scroll.js` | Scroll → frame animation and the screen video. Timings at the top. |
| `src/ufo.js` | The UFO (three.js): sweeps every `data-sweep` heading letter by letter, follows the mouse, hovers over the hero and "Me?", hides during "My work", returns for "Connect with me". Settings in `T` at the top. |
| `src/reels.js` | The Reels row after the CD animation: list of Instagram reel links (`REELS`) and auto-slide speed (`AUTO_SLIDE`). Each card shows Instagram's official embed as its 9:16 banner, with the link underneath. |
| `src/glass.js` | Glass text: which elements get which tier, and the lit layer the beam reveals. |
| `public/nadir/ufo.glb`, `public/draco/` | UFO model (Draco-compressed) and its decoder. |
| `src/styles.css` | All styles. |
| `public/nadir/frames/` | The 210 transparent WebP frames, re-encoded at 1280px (~90 KB each) for desktop. Originals (1920px) stay in NADIR_web. |
| `public/nadir/frames-sm/` | The same frames at 800px (~50 KB) for phones. |
| `public/nadir/screen_video.mp4` | The video shown on the player's screen. |

Everything in `public/` is copied into `deploy/` as-is.

## Tweaking the NADIR animation

| What | Where | Default |
|---|---|---|
| Scroll length (taller = slower) | `.nadir { height }` in `src/styles.css` | `450vh` |
| Frame where the video appears | `VIDEO_FROM` in `src/nadir-scroll.js` | `188` |
| How long the last frame holds | `HOLD` in `src/nadir-scroll.js` | `0.12` (last 12% of the scroll) |
| Video fade | `.nadir-video { transition }` in `src/styles.css` | `.25s` |

## Tweaking the UFO (`T` in `src/ufo.js`)

| What | Setting | Default |
|---|---|---|
| Beam colour / strength | `beamColor`, `beamIntensity` | `0xb4ff1e`, `1` |
| Bloom (strength, radius, threshold) | `bloom` | `[0.3, 0.2, 0.9]` |
| UFO smoothness | `spring` (position spring), `maxDpr` (render resolution) in `T` | `7`, `1` |
| Sweep speed / drift-in | `letterTime`, `driftIn` | `0.15` s per letter, `1.2` s |
| UFO size | `width` (min px, vw fraction, max px), `phoneWidth` | `[140, .12, 210]`, `96` |
| Scroll smoothing | `scrub` | `0.08` |
| Gimbal damping / pitch limits | `damping`, `pitchLimits` | `0.1`, `[-10, 80]`° |
| Scroll stops | `stops` in `layout()` | above name → above "Me?" → off the top → hidden → above "Connect with me" |
| Which headings get swept | `data-sweep` attribute in `index.html` | name, "Me?", "Connect with me" |

## Tweaking the glass text

| What | Where | Default |
|---|---|---|
| Tier fills (name / display) | `--glass-name`, `--glass-display` in `src/styles.css` | per the spec (0.35/0.08/0.22, 0.9/0.55/0.8) |
| Lit colours and glow | `--lit-fill`, `--lit-glow` | `#f2ffb8 → #b4ff1e → #7fd100` |
| Pool radius | `POOL_R` in `src/glass.js` | `90`–`160` px |
| Heading sweep: glow width / afterglow | `glowSpread`, `afterglow` in `T` (`src/ufo.js`) | `2.5` letters, `0.8` s |
| Name logo (LAKSHAY / SACHDEVA) | "Name logo" block in `src/styles.css`: fonts Michroma + Exo 2 (Google Fonts), sizes via `clamp()`, glass gradient, sheen `nm-sheen` 8s, orbit ring + flares | text is editable in `index.html` |
| "My work" heading position (over the CD animation) | `--work-x` / `--work-y` on `h2.work-heading` in `src/styles.css` (% of the 16:9 stage) | `9%` / `-1%` |
| Glow under the name | `.name-glow` in `src/styles.css` | on after the sweep |
| Glass boxes (cards, Me? panels, link pills) | "Glass boxes" block in `src/styles.css` | blur 14px, white 13% sheen |
| Sheen loop | `.glass-display { animation }` | `10s` |

## Background options

Set in `src/site.js`, or live with `bg.setOptions({ ... })`.

| Option | Default | What it does |
|---|---|---|
| `color` | `0xc8ff00` | Accent colour (number or `'#rrggbb'`) |
| `speed` | `1` | Animation speed |
| `haze` | `1` | Drifting light haze, 0 to 1.5 |
| `grain` | `1` | Film grain, 0 to 1.5 |
| `dust` | `true` | Drifting dust and centre particles |
| `stars` | `true` | The two dotted stars |
| `starColor` | `null` | Separate star colour; `null` follows `color` |
| `distort` | `1` | How much the cursor and clicks scatter particles; 0 turns it off |
| `mouseControls` / `touchControls` | `true` | Turn pointer interaction on or off |
