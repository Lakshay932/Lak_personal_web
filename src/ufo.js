/* UFO with a camera gimbal: hovers over the hero and the "Me?" section, sweeps its beam letter by letter over
   every [data-sweep] heading, follows the mouse, flies off before "My work" and comes back for "Connect with me". One fixed transparent canvas + a DOM light pool.
   All tweakables are in T below. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import initGlass, { POOL_R } from './glass.js';

const T = {
  beamColor: 0xb4ff1e,
  beamIntensity: 1,        // 0..2
  bloom: [0.3, 0.2, 0.9], // strength, radius, threshold
  letterTime: 0.15,        // s per letter as the beam glides across a heading
  glowSpread: 2.5,         // letters either side of the beam that glow (soft gradient)
  afterglow: 0.8,          // s for a letter to fade out after the beam passes
  driftIn: 1.2,            // s for the UFO to drift in at load
  width: [140, 0.12, 210], // UFO width in px: clamp(min, vw fraction, max); phones use phoneWidth
  phoneWidth: 96,
  scrub: 0.08,             // scroll smoothing per frame (smaller = floatier)
  damping: 0.1,            // gimbal lerp per frame (intro uses 0.35)
  maxDpr: 1,               // UFO render resolution (1 = smooth; 1.5-2 = sharper but heavier)
  spring: 7,               // UFO position spring stiffness (rad/s): lower = floatier, higher = snappier
  pitchLimits: [-10, 80],  // degrees, positive = lens down
};

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = t => t * t * (3 - 2 * t);
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const D2R = Math.PI / 180;

export default async function initUfo(bg) {
  // ---------- Headings the beam sweeps letter by letter ([data-sweep] in index.html) ----------
  const sweeps = [...document.querySelectorAll('[data-sweep]')].map(el => {
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    (function wrap(node) {   // wrap every letter in a .ch span, keeping any inner spans (e.g. the name's two lines)
      for (const n of [...node.childNodes]) {
        if (n.nodeType !== 3) { wrap(n); continue; }
        const f = document.createDocumentFragment();
        for (const c of n.textContent) f.append(/\s/.test(c) ? c : Object.assign(document.createElement('span'),
          { className: 'ch', textContent: c, ariaHidden: 'true' }));
        f.querySelectorAll?.('.ch').forEach(s => s.dataset.text = s.textContent);
        n.replaceWith(f);
      }
    })(el);
    const letters = [...el.querySelectorAll('.ch')];
    return { el, letters, glow: letters.map(() => 0), pts: [], box: null, done: reduced };
  });
  const glass = initGlass();

  // ---------- Layers ----------
  const canvas = Object.assign(document.createElement('canvas'), { className: 'ufo-layer' });
  const pool = Object.assign(document.createElement('div'), { className: 'ufo-pool' });
  document.querySelector('.content').append(canvas, pool);

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  cam.position.z = 10;
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(3, 5, 6);
  const rim = new THREE.DirectionalLight(0x88aaff, 1.6); rim.position.set(-4, 2, -4);
  scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.15));

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, cam));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), ...T.bloom);
  composer.addPass(bloom);
  // Bloom adds light (rgb) but never alpha, so the canvas stays see-through; the glow composites additively.
  Object.assign(bloom.blendMaterial, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  composer.addPass(new OutputPass());

  // ---------- Model ----------
  const draco = new DRACOLoader().setDecoderPath('draco/');
  const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync('nadir/ufo.glb');
  const ufo = gltf.scene.getObjectByName('UFO');
  const gimbal = ufo.getObjectByName('Camera_Gimbal');
  const pitch = ufo.getObjectByName('Camera_Pitch');
  const beamOrigin = ufo.getObjectByName('Beam_Origin');
  scene.add(gltf.scene);

  const neon = c => new THREE.MeshStandardMaterial({ color: 0x223300, emissive: c, emissiveIntensity: .9, roughness: .4 });
  const MATS = {   // by glTF material name
    'Neon Gel Glass': new THREE.MeshPhysicalMaterial({ color: 0x8fe600, roughness: .05, clearcoat: 1, transparent: true, opacity: .8,
      emissive: 0x9dff00, emissiveIntensity: .35 }),
    'Green Trim': neon(0xb4ff1e), 'Neon Strip': neon(0xb4ff1e),
    'Acrylic Shell': new THREE.MeshPhysicalMaterial({ color: 0xcfffe0, roughness: .03, ior: 1.45, clearcoat: 1, transparent: true,
      opacity: .22, depthWrite: false }),
    'Lens Glass': new THREE.MeshPhysicalMaterial({ color: 0x050805, roughness: .05, metalness: .2, clearcoat: 1 }),
  };
  ufo.traverse(o => {
    if (!o.isMesh) return;
    const m = MATS[o.material.name];
    if (m) o.material = m;
    else if (/Gunmetal|Silver|Hull Dark/.test(o.material.name)) Object.assign(o.material, { metalness: .85, roughness: .3 });
  });
  // ponytail: plain transparency instead of transmission; transmission samples a black backdrop on an alpha canvas.
  const glow = new THREE.PointLight(0xb4ff1e, 2, 3); glow.position.set(0, -.5, 0); ufo.add(glow);

  // ---------- Beam ----------
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 32, 1, true).translate(0, -.5, 0);   // y: 0 (lens) .. -1 (target)
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uLen: { value: 1 }, uR0: { value: .03 }, uR1: { value: .3 }, uI: { value: 0 }, uTime: { value: 0 },
      uColor: { value: new THREE.Color(T.beamColor) } },
    vertexShader: `uniform float uLen, uR0, uR1; varying float vT; varying vec3 vN;
      void main() { vT = -position.y; vec3 p = position; p.xz *= mix(uR0, uR1, vT); p.y *= uLen;
        vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
    fragmentShader: `uniform float uI, uTime; uniform vec3 uColor; varying float vT; varying vec3 vN;
      void main() { float edge = pow(abs(vN.z), 1.6);
        float flick = .88 + .12 * sin(uTime * 37. + vT * 9.) * sin(uTime * 23.);
        float a = pow(1. - vT, 1.4) * edge * uI * flick * .55; gl_FragColor = vec4(uColor * a, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.frustumCulled = false;
  scene.add(beam);

  // ---------- Layout (layout reads only here, on resize) ----------
  const L = {};
  const docRect = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top + scrollY, w: r.width, h: r.height }; };
  function layout() {
    const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio, T.maxDpr);   // full-screen canvas + bloom: higher res made frames uneven (= jitter)
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    composer.setPixelRatio(dpr); composer.setSize(W, H);
    cam.aspect = W / H; cam.updateProjectionMatrix();
    L.W = W; L.H = H;
    L.ppu = H / (2 * cam.position.z * Math.tan(cam.fov * D2R / 2));     // px per world unit at z = 0
    const px = W < 600 ? T.phoneWidth : clamp(W * T.width[1], T.width[0], T.width[2]);
    L.scale = px / (2.14 * L.ppu); L.unit = px / 2.14;                  // px per model unit
    sweeps.forEach(w => { w.box = docRect(w.el); w.pts = w.letters.map(docRect).map(r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })); });

    // UFO hovering just above an element, when the page is scrolled to s
    const above = (el, s) => { const r = docRect(el); return [s, r.x + r.w / 2, Math.max(r.y - s - 1.02 * L.unit - 28, .6 * L.unit + 8)]; };
    const me = docRect(document.getElementById('me')), meHead = document.querySelector('#me h2');
    const conHead = document.querySelector('#connect h2'), maxS = document.documentElement.scrollHeight - H;
    const tools = docRect(document.querySelector('.me-tools')), grid = docRect(document.querySelector('.me-grid'));
    const meX = clamp(grid.x + grid.w - px / 2, px / 2 + 12, W - px / 2 - 12), meY = (W <= 760 ? grid.y : tools.y) - 1.02 * L.unit - 44;   // page coords (phones: columns stack, so above the grid)
    const sMe = me.y - .15 * H, sCon = Math.min(docRect(conHead).y - .45 * H, maxS), off = -1.5 * L.unit;
    L.heroA = above(document.querySelector('.eyebrow'), 0);                       // hero: above the name
    L.heroB = [0, clamp(W * .1, px / 2 + 16, W / 2), L.heroA[2]];                // after the sweep: off to the left
    const stops = [   // [scroll position, x, y] (viewport px)
      [...L.heroA],
      [sMe, meX, meY - sMe],                          // "Me?": top right, above the software panel
      [me.y + me.h - .75 * H, meX, meY - (me.y + me.h - .75 * H), true],   // scrolls with the page, never over text
      [me.y + me.h - .3 * H, W * .85, off],           // flies off the top after the intro section
      [sCon - .9 * H, -1.5 * L.unit, off],            // hidden (off the top-left) over "My work", the animation and the reels
      [sCon - .1 * H, -1.5 * L.unit, above(conHead, sCon)[2]],   // waits off the left edge at heading height (until the cards have scrolled past)...
      above(conHead, sCon),                           // ...then glides in for "Connect with me" (never crosses the cards)
    ];
    for (let i = 1; i < stops.length; i++) stops[i][0] = Math.max(stops[i][0], stops[i - 1][0] + 1);
    L.stops = stops;
  }
  function flightAt(s) {
    const S = L.stops;
    if (s <= S[0][0]) return [S[0][1], S[0][2]];
    for (let i = 1; i < S.length; i++) if (s <= S[i][0]) {
      const t = (s - S[i - 1][0]) / (S[i][0] - S[i - 1][0]), k = S[i][3] ? t : smooth(t);   // linear = moves exactly with the page
      return [lerp(S[i - 1][1], S[i][1], k), lerp(S[i - 1][2], S[i][2], k)];
    }
    return [S.at(-1)[1], S.at(-1)[2]];
  }
  // screen px → world point on the plane z
  const ray = new THREE.Vector3();
  function toWorld(x, y, z, out) {
    ray.set(x / L.W * 2 - 1, -(y / L.H) * 2 + 1, .5).unproject(cam).sub(cam.position).normalize();
    return out.copy(cam.position).addScaledVector(ray, (z - cam.position.z) / ray.z);
  }

  // ---------- Input ----------
  let pointer = null, lastTouch = -1e9;
  addEventListener('pointermove', e => { pointer = [e.clientX, e.clientY]; if (e.pointerType === 'touch') lastTouch = performance.now(); }, { passive: true });
  addEventListener('pointerdown', e => { pointer = [e.clientX, e.clientY]; if (e.pointerType === 'touch') lastTouch = performance.now(); }, { passive: true });
  addEventListener('resize', layout);
  document.fonts?.ready.then(layout);   // web fonts change letter positions
  layout();

  // ---------- Loop ----------
  const start = performance.now() / 1000;
  let sm = scrollY, last = start, yaw = -Math.PI / 2, pDown = 0, intensity = 0, bank = 0;
  let px = null, py = 0, vxs = 0, vys = 0;   // spring-smoothed screen position and velocity (px, px/s)
  let sweep = null, sweepPos = 0, idle = false, heroK = reduced ? 1 : 0;
  const nameGlow = document.querySelector('.name-glow');
  const glowing = new Set();   // headings with letters still lit
  let target = [L.W / 2, L.H / 2];
  const vTarget = new THREE.Vector3(), vLocal = new THREE.Vector3(), vOrigin = new THREE.Vector3();
  const PIVOT = new THREE.Vector3(0, -.793, 0);   // Camera_Pitch pivot in UFO space

  function tick() {
    requestAnimationFrame(tick);   // rAF stops by itself while the tab is hidden
    const now = performance.now() / 1000, dt = Math.min(now - last, .1), t = now - start; last = now;
    const f60 = dt * 60, s = scrollY;
    sm = reduced ? s : lerp(sm, s, 1 - Math.pow(1 - T.scrub, f60));

    // --- position (the hero stop slides left once the name is swept) ---
    heroK = lerp(heroK, sweeps[0]?.done ? 1 : 0, 1 - Math.pow(.97, f60));
    L.stops[0][1] = lerp(L.heroA[1], L.heroB[1], smooth(heroK));
    let [x, y] = flightAt(sm);
    if (!reduced) y = lerp(-1.5 * L.unit, y, smooth(clamp(t / T.driftIn, 0, 1)));   // drift in
    // critically damped spring towards the flight path: smooth speed AND acceleration, so wheel-scroll steps don't jolt it
    if (px === null || reduced) { px = x; py = y; vxs = vys = 0; }
    else for (let h = dt; h > 0; h -= 1 / 120) {   // fixed small sub-steps: identical motion at any frame rate
      const st = Math.min(h, 1 / 120), w = T.spring;
      vxs += (w * w * (x - px) - 2 * w * vxs) * st; px += vxs * st;
      vys += (w * w * (y - py) - 2 * w * vys) * st; py += vys * st;
    }
    x = px; y = py + (reduced ? 0 : Math.sin(t * 2.1) * 4);   // gentle bob on top
    const onScreen = y > -.6 * L.unit && y < L.H + .3 * L.unit;

    // --- aim ---
    let damp = T.damping, beamOn = onScreen && (reduced || t > T.driftIn) ? 1 : 0;
    if (!sweep && beamOn && !reduced) {   // start a sweep on a heading that's in view and not swept yet
      sweep = sweeps.find(w => !w.done && w.box.y - s > .05 * L.H && w.box.y - s < .6 * L.H);
      if (sweep) { sweepPos = 0; glowing.add(sweep); }
    }
    if (sweep) {                                           // A. beam glides left → right across the heading
      const n = sweep.letters.length;
      sweepPos += dt / T.letterTime;   // always full speed: mouse moves / clicks don't cut it short
      const k = Math.min(Math.floor(sweepPos), n - 1), f = Math.min(sweepPos - k, 1);
      const a = sweep.pts[k], b = sweep.pts[Math.min(k + 1, n - 1)];
      target = [lerp(a.x, b.x, f), lerp(a.y, b.y, f) - s];
      damp = .35;
      if (sweepPos >= n - .5) { sweep.done = true; if (sweep === sweeps[0]) nameGlow?.classList.add('on'); sweep = null; }
    } else if (coarse && performance.now() - lastTouch > 4000) {   // touch, idle: slow sweep
      target = [x + Math.sin(t * .5) * L.W * .3, y + L.H * .35];
    } else if (pointer) target = pointer;                  // B. mouse

    // --- letter glow: a soft gradient around the beam, fading out behind it ---
    const decay = Math.pow(.02, dt / T.afterglow);
    for (const w of glowing) {
      let any = w === sweep;
      w.letters.forEach((el, i) => {
        const near = w === sweep ? smooth(clamp(1 - Math.abs(i - sweepPos) / T.glowSpread, 0, 1)) : 0;
        const g = Math.max(w.glow[i] * decay, near);
        if (Math.abs(g - w.glow[i]) > .004 || (g < .004 && w.glow[i] > 0)) el.style.setProperty('--glow', (g < .004 ? 0 : g).toFixed(3));
        w.glow[i] = g < .004 ? 0 : g; any ||= g > 0;
      });
      if (!any) glowing.delete(w);
    }

    // --- place the UFO ---
    toWorld(x, y, 0, ufo.position);
    ufo.scale.setScalar(L.scale);
    bank = lerp(bank, clamp(-vxs * .0006, -.3, .3), 1 - Math.pow(.9, f60));   // lean into horizontal speed (spring velocity: no frame noise)
    ufo.rotation.set(.22, 0, reduced ? 0 : bank);

    // --- gimbal: yaw on Camera_Gimbal Y, pitch on Camera_Pitch Z ---
    toWorld(target[0], target[1], 1.2 * L.scale, vTarget);   // a little in front of the UFO, so yaw turns smoothly
    ufo.updateMatrixWorld();
    ufo.worldToLocal(vLocal.copy(vTarget)).sub(PIVOT);
    const wantYaw = Math.atan2(-vLocal.z, vLocal.x);
    const wantPitch = clamp(Math.atan2(-vLocal.y, Math.hypot(vLocal.x, vLocal.z)), T.pitchLimits[0] * D2R, T.pitchLimits[1] * D2R);
    const k = reduced ? 1 : 1 - Math.pow(1 - damp, f60);
    yaw = lerp(yaw, wantYaw, k); pDown = lerp(pDown, wantPitch, k);
    gimbal.rotation.y = yaw;
    pitch.rotation.z = -pDown;   // negative Z tips the +X lens downward

    // --- beam: from the lens to the target ---
    ufo.updateMatrixWorld(true);
    beamOrigin.getWorldPosition(vOrigin);
    const dir = vTarget.clone().sub(vOrigin), len = dir.length();
    beam.position.copy(vOrigin);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize());
    intensity = lerp(intensity, beamOn * T.beamIntensity, 1 - Math.pow(.9, f60));
    beamMat.uniforms.uLen.value = len; beamMat.uniforms.uR0.value = .035 * L.scale; beamMat.uniforms.uR1.value = .35 * L.scale + len * .06;
    beamMat.uniforms.uI.value = intensity; beamMat.uniforms.uTime.value = t;

    // --- light pool on the page + particles ---
    pool.style.transform = `translate3d(${target[0]}px, ${target[1]}px, 0)`;
    pool.style.opacity = intensity.toFixed(3);
    if (intensity > .3) bg?.setPointer?.(target[0], target[1]);
    const poolR = clamp(POOL_R[0] + len * L.ppu * .08, POOL_R[0], POOL_R[1]);
    pool.style.setProperty('--r', poolR.toFixed(0) + 'px');
    glass(target[0], target[1], poolR, intensity);

    if (!onScreen && intensity < .01) { if (!idle) { renderer.clear(); idle = true; } return; }   // nothing to draw
    idle = false;
    composer.render();
  }
  tick();
}
