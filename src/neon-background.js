/* NeonGrid — animated background: drifting haze, film grain and dotted particle stars.
   Usage: const bg = NeonGrid({ el: '#bg', color: 0xc8ff00 });  bg.setOptions({...});  bg.destroy(); */
const global = window;


var VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';

var FRAG = [
  '#ifdef GL_FRAGMENT_PRECISION_HIGH',
  'precision highp float;',
  '#else',
  'precision mediump float;',
  '#endif',
  'uniform vec2 uRes; uniform float uTime; uniform vec2 uMouse; uniform float uMouseAmt;',
  'uniform vec3 uColor; uniform vec3 uRipple; uniform float uHaze; uniform float uGrain;',
  'uniform vec3 uGlow[8]; uniform int uGlowN;',
  'float hash1(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }',
  'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);',
  '  return mix(mix(hash1(i), hash1(i + vec2(1.0, 0.0)), f.x), mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), f.x), f.y); }',
  'float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a*vnoise(p); p = p*2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }',
  'void main(){',
  '  vec2 frag = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);',
  '  vec2 uv = (frag - 0.5*uRes) / uRes.y; float t = uTime;',
  /* slow, domain-warped haze: two drifting light fields */
  '  vec2 q = uv * 0.85;',
  '  q += 0.35 * vec2(fbm(q*1.2 + vec2(0.0, t*0.03)), fbm(q*1.2 + vec2(5.2, -t*0.025)));',
  '  float a1 = pow(smoothstep(0.30, 0.85, fbm(q + vec2(t*0.012, -t*0.008))), 1.6);',
  '  float a2 = pow(smoothstep(0.35, 0.90, fbm(q*0.8 + vec2(9.7 - t*0.010, 3.1 + t*0.006))), 1.6);',
  '  vec3 col = vec3(0.006, 0.009, 0.003);',
  '  col += uColor * (0.018 + 0.15*a1) * uHaze;',
  '  col += vec3(0.42, 0.26, 1.0) * 0.085 * a2 * uHaze;',
  /* each star lights the haze around it */
  '  for (int i = 0; i < 8; i++) { if (i >= uGlowN) break; vec3 s = uGlow[i];',
  '    float d = distance(frag, s.xy) / (s.z * 3.4); col += uColor * 0.075 * exp(-d*d*2.0); }',
  /* pointer light + soft ripple ring */
  '  float md = distance(frag, uMouse) / (uRes.y * 0.32);',
  '  col += uColor * 0.06 * exp(-md*md*3.0) * uMouseAmt;',
  '  float rt = uTime - uRipple.z; float rd = distance(frag, uRipple.xy) / uRes.y;',
  '  col += uColor * 0.08 * smoothstep(0.05, 0.0, abs(rd - rt*0.55)) * exp(-rt*1.6) * step(0.0, rt);',
  '  float edge = length((frag - 0.5*uRes) / (0.5*length(uRes)));',
  '  col *= mix(1.0, 0.35, smoothstep(0.35, 1.05, edge));',
  /* film grain (also hides banding in the dark gradients) */
  '  col += (hash1(frag + fract(t)*71.0) - 0.5) * 0.034 * uGrain;',
  '  gl_FragColor = vec4(max(col, 0.0), 1.0);',
  '}'
].join('\n');

/* dotted stars: thousands of points, displaced on the GPU by pointer + ripple */
var PVERT = [
  'attribute vec2 aHome; attribute vec4 aRnd;',
  'uniform vec2 uRes; uniform float uTime; uniform float uDpr; uniform vec2 uMouse; uniform float uMouseAmt;',
  'uniform vec3 uRipple; uniform float uDistort;',
  'varying float vA;',
  'void main(){',
  '  float t = uTime;',
  '  float isStar = step(0.5, aRnd.w); float amp = mix(22.0, 4.5, isStar); float sp = mix(0.3, 1.0, isStar);',
  '  vec2 p = aHome + amp*vec2(sin(t*0.8*sp + aRnd.x*40.0), cos(t*0.7*sp + aRnd.y*31.0));',
  '  p += isStar * 5.5 * vec2(sin(aHome.y*0.022 + t*0.7), cos(aHome.x*0.022 + t*0.55));',
  '  vec2 d = p - uMouse; float dist = length(d) + 0.001; vec2 dir = d / dist;',
  '  float prox = exp(-dist*dist / (170.0*170.0)) * uMouseAmt * uDistort;',
  '  p += dir * prox * (30.0 + 130.0*aRnd.z*aRnd.z);',
  '  p += vec2(-dir.y, dir.x) * prox * 40.0 * sin(t*1.3 + aRnd.x*6.2831);',
  '  p += prox * 22.0 * vec2(sin(p.y*0.045 + t*2.6 + aRnd.y*6.2831), cos(p.x*0.045 - t*2.2 + aRnd.x*6.2831));',
  '  float rt = uTime - uRipple.z; vec2 rv = p - uRipple.xy; float rl = length(rv) + 0.001;',
  '  float ring = (1.0 - smoothstep(0.0, 0.07*uRes.y, abs(rl - rt*0.55*uRes.y))) * exp(-rt*1.6) * step(0.0, rt) * uDistort;',
  '  p += rv / rl * ring * (10.0 + 14.0*aRnd.z);',
  '  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);',
  '  gl_PointSize = uDpr * (1.2 + 2.6*aRnd.y*aRnd.y) * (1.0 + 0.5*prox + 0.6*ring);',
  '  vA = (0.75 + 0.25*sin(t*1.5 + aRnd.x*50.0)) * (0.6 + 0.4*aRnd.z) * aRnd.w;',
  '}'
].join('\n');
var PFRAG = [
  'precision mediump float;',
  'uniform vec3 uColor; varying float vA;',
  'void main(){ float a = (1.0 - smoothstep(0.32, 0.5, length(gl_PointCoord - 0.5))) * vA; gl_FragColor = vec4(uColor * a, a); }'
].join('\n');

var DEFAULTS = {
  color: 0xc8ff00,      // accent: number (0xRRGGBB) or '#rrggbb'
  speed: 1,             // animation speed multiplier
  haze: 1,              // 0..1.5 strength of the drifting light haze
  grain: 1,             // 0..1.5 film grain
  dust: true,           // sparse drifting dust between the stars
  mouseControls: true,
  touchControls: true,
  stars: true,          // dotted particle stars
  starColor: null,      // null = follow `color`; or 0xRRGGBB / '#rrggbb'
  distort: 1            // how strongly pointer + ripple scatter the stars (0 = off)
};

function toRgb(c) {
  if (typeof c === 'string') c = parseInt(c.replace('#', ''), 16);
  return [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255];
}
function toCss(rgb) {
  return 'rgb(' + rgb.map(function (v) { return Math.round(v * 255); }).join(' ') + ')';
}

function NeonGrid(userOpts) {
  var o = {}, k;
  for (k in DEFAULTS) o[k] = DEFAULTS[k];
  for (k in userOpts) o[k] = userOpts[k];
  var el = typeof o.el === 'string' ? document.querySelector(o.el) : o.el;
  if (!el) throw new Error('NeonGrid: element not found');

  var reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)');
  var coarse = global.matchMedia && global.matchMedia('(pointer: coarse)').matches;
  var canvas = document.createElement('canvas');
  var gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  var target = toRgb(o.color), color = target.slice();
  var W = 1, H = 1, dpr = 1, raf = 0, last = 0, time = 0, destroyed = false;
  var mouse = [-9999, -9999], mouseAmt = 0, mouseGoal = 0, idleTimer = 0;
  var ripple = [0, 0, -100];
  var U = {}, glows = [];

  /* ---- WebGL setup ---- */
  function program(vs, fs, attribs) {
    var pr = gl.createProgram(), ok = true;
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) {
      var sh = gl.createShader(s[0]); gl.shaderSource(sh, s[1]); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(sh)); ok = false; }
      gl.attachShader(pr, sh);
    });
    attribs.forEach(function (n, i) { gl.bindAttribLocation(pr, i, n); });
    gl.linkProgram(pr);
    return ok && gl.getProgramParameter(pr, gl.LINK_STATUS) ? pr : null;
  }
  function uniforms(pr, names) { var u = {}; names.forEach(function (n) { u[n] = gl.getUniformLocation(pr, n); }); return u; }
  var prog, pprog, quad, pbuf, P = {}, pcount = 0;
  if (gl) {
    prog = program(VERT, FRAG, ['p']); pprog = program(PVERT, PFRAG, ['aHome', 'aRnd']);
    if (!prog || !pprog) gl = null;
  }
  if (gl) {
    quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    pbuf = gl.createBuffer();
    U = uniforms(prog, ['uRes', 'uTime', 'uMouse', 'uMouseAmt', 'uColor', 'uRipple', 'uHaze', 'uGrain', 'uGlow', 'uGlowN']);
    P = uniforms(pprog, ['uRes', 'uTime', 'uDpr', 'uMouse', 'uMouseAmt', 'uRipple', 'uDistort', 'uColor']);
    gl.enableVertexAttribArray(0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    el.appendChild(canvas);
  }
  if (!gl) el.classList.add('no-webgl');

  /* ---- dotted stars: point clouds generated from a fixed seed, rebuilt on resize ---- */
  function buildStars() {
    if (!gl) return;
    var seed = 20261112;
    function rnd() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
    function g() { return (rnd() + rnd() + rnd() + rnd() - 2) / 0.577; }
    var out = [];
    function star(cx, cy, R, kind) {
      var arms = rnd() < 0.5 ? 4 : 5, rot = rnd() * 6.283, A = [], i;
      for (i = 0; i < arms; i++) A.push({ a: rot + i * 6.283 / arms + (rnd() - 0.5) * 0.5, len: 0.65 + rnd() * 0.75, bend: (rnd() - 0.5) * 0.5 });
      var ba = rnd() * 6.283, bx = Math.cos(ba) * 0.38 * R, by = Math.sin(ba) * 0.38 * R, br = 0.34 * R;   // eroded patch
      var n = Math.round(Math.max(70, Math.min(7500, R * R * 0.95)));
      for (var k = 0; k < n; k++) {
        var x, y;
        if (rnd() < 0.22) { var r = Math.abs(g()) * 0.16 * R, an = rnd() * 6.283; x = Math.cos(an) * r; y = Math.sin(an) * r; }
        else {
          var arm = A[rnd() * arms | 0], t = Math.pow(rnd(), 1.5) * arm.len;
          var w = 0.30 * Math.pow(1 - t / arm.len, 2) + 0.014, off = g() * w;
          if (rnd() < 0.12) off *= 2.6;                                  // loose fringe dots
          var perp = off + arm.bend * t * t, c = Math.cos(arm.a), sn = Math.sin(arm.a);
          x = (c * t - sn * perp) * R; y = (sn * t + c * perp) * R;
        }
        var bd = Math.sqrt((x - bx) * (x - bx) + (y - by) * (y - by));
        if (bd < br && rnd() < 0.85 * (1 - bd / br)) continue;
        out.push(cx + x, cy + y, rnd(), kind < 1 ? rnd() * 0.4 : rnd(), rnd(), kind);
      }
    }
    var all = [], sc = 1;
    if (o.stars) {
      var small = W < 640; sc = small ? 1 : Math.max(0.7, Math.min(1.15, Math.min(W, H) / 800));
      all = small ? [[.82, .16, 56], [.16, .86, 50]] : [[.90, .17, 95], [.085, .86, 80]];   // top-right, bottom-left
      all.forEach(function (c) { star(c[0] * W, c[1] * H, c[2] * sc, 1); });
    }
    glows = all.map(function (c) { return [c[0] * W, c[1] * H, c[2] * sc]; });
    if (o.dust) {          // dust shed by the stars: denser near them, thin elsewhere
      var nd = Math.round(Math.min(900, W * H / 1800));
      for (var k = 0; k < nd; k++) {
        var x, y;
        if (all.length && rnd() < 0.6) { var c = all[rnd() * all.length | 0], spd = c[2] * sc * 2.6; x = c[0] * W + g() * spd; y = c[1] * H + g() * spd; }
        else { x = rnd() * W; y = rnd() * H; }
        out.push(x, y, rnd(), rnd() * 0.5, rnd(), 0.45);
      }
      var nc = Math.round(Math.min(1400, W * H / 900));          // a soft, loose cluster in the middle
      for (k = 0; k < nc; k++) out.push(W / 2 + g() * W * 0.17, H / 2 + g() * H * 0.2, rnd(), 0.15 + rnd() * 0.75, 0.4 + rnd() * 0.6, 0.49);
    }
    pcount = out.length / 6;
    gl.bindBuffer(gl.ARRAY_BUFFER, pbuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW);
  }

  /* ---- sizing ---- */
  function resize() {
    var r = el.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    // capped at 1x: the haze/grain is soft anyway, and a 2x full-screen pass every frame made page scrolling stutter
    dpr = Math.min(global.devicePixelRatio || 1, o.maxDpr || 1);
    if (gl) {
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    buildStars();
    if (!raf) draw(0);
  }

  /* ---- render ---- */
  function draw(dt) {
    if (!gl) return;
    for (var i = 0; i < 3; i++) color[i] += (target[i] - color[i]) * Math.min(1, dt * 5 || 1);
    mouseAmt += (mouseGoal - mouseAmt) * Math.min(1, dt * 4 || 1);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.disableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, time);
    gl.uniform2f(U.uMouse, mouse[0] * dpr, mouse[1] * dpr);
    gl.uniform1f(U.uMouseAmt, mouseAmt);
    gl.uniform3f(U.uColor, color[0], color[1], color[2]);
    gl.uniform3f(U.uRipple, ripple[0] * dpr, ripple[1] * dpr, ripple[2]);
    gl.uniform1f(U.uHaze, o.haze); gl.uniform1f(U.uGrain, o.grain);
    var gb = new Float32Array(24);
    glows.forEach(function (g, i) { gb[i * 3] = g[0] * dpr; gb[i * 3 + 1] = g[1] * dpr; gb[i * 3 + 2] = g[2] * dpr; });
    gl.uniform3fv(U.uGlow, gb); gl.uniform1i(U.uGlowN, glows.length);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (pcount) {
      var sc = o.starColor == null ? color : toRgb(o.starColor);
      gl.useProgram(pprog);
      gl.bindBuffer(gl.ARRAY_BUFFER, pbuf);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 8);
      gl.uniform2f(P.uRes, W, H); gl.uniform1f(P.uTime, time); gl.uniform1f(P.uDpr, dpr);
      gl.uniform2f(P.uMouse, mouse[0], mouse[1]); gl.uniform1f(P.uMouseAmt, mouseAmt);
      gl.uniform3f(P.uRipple, ripple[0], ripple[1], ripple[2]); gl.uniform1f(P.uDistort, o.distort);
      gl.uniform3f(P.uColor, sc[0], sc[1], sc[2]);
      gl.enable(gl.BLEND); gl.drawArrays(gl.POINTS, 0, pcount); gl.disable(gl.BLEND);
    }
  }
  function frame(now) {
    raf = 0;
    if (destroyed) return;
    var dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
    time += dt * o.speed;
    draw(dt);
    start();
  }
  function start() {
    if (raf || destroyed || !gl || document.hidden || (reduced && reduced.matches)) return;
    raf = global.requestAnimationFrame(frame);
  }
  function stop() { if (raf) { global.cancelAnimationFrame(raf); raf = 0; } }

  /* ---- input ---- */
  function allowed(e) { return e.pointerType === 'touch' ? o.touchControls : o.mouseControls; }
  function local(e) { var r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function onMove(e) {
    if (!allowed(e)) return;
    mouse = local(e); mouseGoal = 1;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () { mouseGoal = 0; }, 2500);
  }
  function onDown(e) {
    if (!allowed(e)) return;
    var p = local(e); ripple = [p[0], p[1], time]; onMove(e);
  }
  function onLeave() { mouseGoal = 0; }
  function onVis() { if (document.hidden) stop(); else { last = performance.now(); start(); } }
  function onMotion() { if (reduced.matches) { stop(); draw(0); } else { last = performance.now(); start(); } }

  global.addEventListener('pointermove', onMove, { passive: true });
  global.addEventListener('pointerdown', onDown, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  document.addEventListener('visibilitychange', onVis);
  if (reduced && reduced.addEventListener) reduced.addEventListener('change', onMotion);
  var ro = global.ResizeObserver ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(el); else global.addEventListener('resize', resize);

  el.style.setProperty('--accent', toCss(target));
  time = 40;               // start mid-pattern so the first frame is already populated
  resize();
  last = performance.now();
  start();

  return {
    setOptions: function (n) {
      for (var key in n) o[key] = n[key];
      if (n.color !== undefined) { target = toRgb(n.color); el.style.setProperty('--accent', toCss(target)); }
      if (n.stars !== undefined || n.dust !== undefined) buildStars();
      if (!raf) { if (reduced && reduced.matches) color = target.slice(); draw(0); }
    },
    // Point the cursor light / particle scatter somewhere (viewport px), e.g. where the UFO's beam lands.
    setPointer: function (x, y) { mouse = [x, y]; mouseGoal = 1; },
    resize: resize,
    destroy: function () {
      destroyed = true; stop(); clearTimeout(idleTimer);
      global.removeEventListener('pointermove', onMove);
      global.removeEventListener('pointerdown', onDown);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVis);
      if (reduced && reduced.removeEventListener) reduced.removeEventListener('change', onMotion);
      if (ro) ro.disconnect(); else global.removeEventListener('resize', resize);
      if (canvas.parentNode) canvas.remove();
      var ext = gl && gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext();
    }
  };
}


export default NeonGrid;
