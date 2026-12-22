/* "Me?" box: a friendly boxing match against Lakshay, drawn as green particles.
   Flow: his photo forms out of particles -> LET'S PLAY A BOXING MATCH -> how to play -> FIGHT: the particles flow into
   his boxing poses (guard, jab, straight, hook, overhand, duck) and, when your combos land, his getting-hit poses.
   They are cut out of tools/poses-grid.png and tools/hits-grid.png and packed into images/fight-poses.bin by
   tools/build-poses.py. Particle i is matched across all poses, so any pose morphs into any other.
   OFFENCE: green numbered COMBO circles keep popping up on him: hit them in order before their rings close.
            Click him anywhere for a plain punch (he ducks some).
   DEFENCE: when he winds up, orange numbered SHIELDS appear on that side: click them in order before his punch lands.
   Score + level at the top; each K.O. = next level (tougher, quicker, longer combos, more shields). */
const box = document.querySelector('.game-box');
if (box) {
  const canvas = box.querySelector('canvas'), ctx = canvas.getContext('2d');
  const ui = box.querySelector('.game-ui'), uiTitle = ui.querySelector('.game-title'), uiSub = ui.querySelector('.game-sub');
  const uiBtn = ui.querySelector('button'), legend = ui.querySelector('.game-legend');
  const VW = 400, VH = 500, CX = 200, CY = 330, CELL = 8, GW = VW / CELL, GH = Math.ceil(VH / CELL);
  const BANDS = [['#4f7a16', 1.9, .7], ['#86c21c', 2, .85], ['#c8ff3a', 2.3, 1], ['#f2ffd8', 2.6, 1]];   // colour, size, alpha: dark .. bright
  // poses in fight-poses.bin (order set in tools/build-poses.py); the other-side versions are mirrored on load
  const PHOTO = 0, GUARDS = [1, 2, 3], JAB = 4, STRAIGHT = 5, HOOK = 6, DUCK = 7, OVERHAND = 8;
  const IMPACT = 9, SNAP = 10, GLANCE = 11, COVER = 12, HUNCH = 13, RECOVER = 14;   // getting hit (from your right)
  let PUNCHES, HIT = null;   // by side: 1 = your right, -1 = your left
  const FONT = s => `600 ${s}px Michroma, system-ui`;
  const rand = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  let best = 0; try { best = +localStorage.getItem('fight-best') || 0; } catch {}

  // ---------- particles: N of them, with a target spot and shade in every pose ----------
  let N = 0, poses = [], spots = [], headY = 0, px, py, vx, vy, pk, pb, heat;
  new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); load(); } }, { rootMargin: '600px' }).observe(box);
  async function load() {
    const buf = await (await fetch(box.dataset.src)).arrayBuffer(), dv = new DataView(buf), b = new Uint8Array(buf, 4);
    const n = dv.getUint16(0, true), P = dv.getUint16(2, true);
    for (let p = 0, o = 0; p < P; p++) {
      const xy = new Float32Array(n * 2), bd = new Uint8Array(n), grid = new Uint8Array(GW * GH);
      for (let i = 0; i < n; i++, o += 3) {   // x | y << 10 | band << 20, x and y in half pixels
        const v = b[o] | b[o + 1] << 8 | b[o + 2] << 16, x = (v & 1023) / 2, y = (v >> 10 & 1023) / 2;
        xy[2 * i] = x; xy[2 * i + 1] = y; bd[i] = v >> 20; grid[(y / CELL | 0) * GW + (x / CELL | 0)] = 1;
      }
      poses.push({ xy, bd, grid });   // grid: which 8px cells he fills in this pose (hit tests)
    }
    const mirror = new Uint16Array(buf, 4 + P * n * 3, n);   // mirror[i]: the guard particle on i's mirror spot
    const flip = p => {   // pose p from the other side; particle i takes its mirror partner's spot
      const s = poses[p], xy = new Float32Array(n * 2), bd = new Uint8Array(n), grid = new Uint8Array(GW * GH);
      for (let i = 0; i < n; i++) {
        const j = mirror[i], x = Math.min(VW - s.xy[2 * j], VW - .5), y = s.xy[2 * j + 1];
        xy[2 * i] = x; xy[2 * i + 1] = y; bd[i] = s.bd[j]; grid[(y / CELL | 0) * GW + (x / CELL | 0)] = 1;
      }
      return poses.push({ xy, bd, grid }) - 1;
    };
    PUNCHES = { 1: [JAB, STRAIGHT, flip(HOOK), OVERHAND], '-1': [flip(JAB), flip(STRAIGHT), HOOK, flip(OVERHAND)] };
    if (P > RECOVER) HIT = { impact: { 1: IMPACT, '-1': flip(IMPACT) }, snap: { 1: SNAP, '-1': flip(SNAP) }, glance: { 1: GLANCE, '-1': flip(GLANCE) } };
    // combo circles go well inside him in every guard pose
    const inAll = (c, r) => GUARDS.every(g => poses[g].grid[r * GW + c]);
    for (let r = 12; r < GH - 4; r++) for (let c = 2; c < GW - 2; c++)
      if ([-2, 0, 2].every(dr => [-2, 0, 2].every(dc => inAll(c + dc, r + dr)))) spots.push([c * CELL + CELL / 2, r * CELL + CELL / 2]);
    const g = poses[GUARDS[0]].xy; headY = VH;
    for (let i = 1; i < g.length; i += 2) headY = Math.min(headY, g[i]);
    headY += 100;   // head shots: the top 100px of his guard
    px = new Float32Array(n); py = new Float32Array(n); vx = new Float32Array(n); vy = new Float32Array(n);
    pk = new Float32Array(n); pb = poses[PHOTO].bd.slice(); heat = new Float32Array(n);
    for (let i = 0; i < n; i++) {   // fly in from a ring around the box; slightly different springs = organic morphs
      const a = rand(0, 7), r = rand(280, 480);
      px[i] = CX + Math.cos(a) * r; py[i] = 250 + Math.sin(a) * r; pk[i] = rand(.9, 1.1);
    }
    N = n; size(); start();
  }

  // ---------- game state ----------
  const S = { mode: 'title', score: 0, level: 1, you: 100, opp: 100, oppMax: 100, combo: 0, act: null, actT: 0, nextAct: 2,
    nextCombo: 1, chain: 0, side: 0, pose: PHOTO, guard: GUARDS[0], idleT: 0, punchPose: JAB, seq: [],
    ox: 0, lean: 0, scale: 1, shake: 0, hurt: 0, cool: 0, spring: 1, snap: 0, struck: false, push: 0, pushSide: 1 };
  let texts = [], rings = [], targets = [], shields = [], punches = [];
  const FIST = (() => {   // your glove as particles: a neon outline (fist, thumb, knuckles, cuff) drawn once and sampled
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d', { willReadFrequently: true }), out = [];
    g.strokeStyle = '#fff'; g.lineWidth = 3;
    g.beginPath(); g.ellipse(31, 27, 17, 19, 0, 0, 7); g.stroke();
    g.beginPath(); g.ellipse(46, 35, 6, 9, -.35, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(19, 20); g.quadraticCurveTo(31, 13, 43, 20); g.stroke();
    g.strokeRect(20, 46, 22, 13);
    const d = g.getImageData(0, 0, 64, 64).data;
    for (let y = 0; y < 64; y += 2) for (let x = 0; x < 64; x += 2) if (d[(y * 64 + x) * 4 + 3] > 120) out.push([x - 32, y - 34]);
    return out;
  })();
  const HOT = [[.15, .55, '#ff7a5c', 2.3], [.55, 2, '#ff3b2f', 2.7]];   // heat range, colour, size: his particles where you hit

  // banner: big particle text above his head (COMBO x2, BLOCKED!, OUCH!...); each new one morphs out of the last
  const BAN_Y = 92, glyphs = new Map();
  let ban = null;
  function textPoints(text) {   // the text's pixels, column by column (so COMBO x2 -> x3 only moves the digit)
    if (!glyphs.has(text)) {
      const c = document.createElement('canvas'); c.width = VW; c.height = 48;
      const g = c.getContext('2d', { willReadFrequently: true }); let size = 30; g.font = FONT(size);
      while (size > 14 && g.measureText(text).width > VW - 40) g.font = FONT(size -= 2);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(text, VW / 2, 24);
      const d = g.getImageData(0, 0, VW, 48).data, out = [];
      for (let x = 0; x < VW; x += 2) for (let y = 0; y < 48; y += 2) if (d[(y * VW + x) * 4 + 3] > 140) out.push(x, BAN_Y - 24 + y);
      glyphs.set(text, out);
    }
    return glyphs.get(text);
  }
  function banner(text, color, sub = '') {
    const tp = textPoints(text), n = tp.length / 2, p = new Float32Array(n * 4);   // x, y, vx, vy
    for (let i = 0; i < n; i++)
      if (ban && i < ban.n) { p[4 * i] = ban.p[4 * i]; p[4 * i + 1] = ban.p[4 * i + 1]; }
      else { p[4 * i] = tp[2 * i] + rand(-70, 70); p[4 * i + 1] = tp[2 * i + 1] + rand(-40, 40); }
    ban = { tp, p, n, color, sub, t: 0 };
  }
  const lv = () => S.level - 1;
  // difficulty per round: rounds 1-2 are slow so you can learn what's happening, then it speeds up every round.
  // len: circles per combo, life: seconds each stays, stagger: between circles, next: pause before the next combo,
  // shields: to click per punch, windup: seconds to block, gap: seconds between his punches, dodge: chance he ducks
  // a plain punch, chain: chance of his 1-2 (next punch at once from the other side), first: his first punch
  const pace = level => {
    if (level === 1) return { len: 2, life: 3, stagger: .6, next: 1.6, shields: 1, windup: 2.4, gap: [4, 5.5], dodge: 0, chain: 0, first: 5 };
    if (level === 2) return { len: 3, life: 2.2, stagger: .45, next: 1.1, shields: 1, windup: 1.9, gap: [3, 4], dodge: .06, chain: 0, first: 3.5 };
    const l = level - 3, shields = Math.min(1 + Math.floor((l + 1) / 2), 4), f = 1 + .12 * l;
    return { len: Math.min(3 + Math.floor(l / 2), 6), life: Math.max(.85, 1.5 - .1 * l), stagger: .18, next: .35, shields,
      windup: Math.max(.75, 1.25 - .07 * l) + .38 * (shields - 1), gap: [1.1 / f, 2 / f], dodge: Math.min(.12 + .06 * l, .5),
      chain: Math.min(.3 + .08 * l, .7), first: 2 };
  };
  let D = pace(1);   // this round's pace, set in begin()

  // his body transform (pose point -> screen point), shared by drawing, hit tests and combo circles
  let bob = 0;
  function toScreen(x, y) {
    const c = Math.cos(S.lean), s = Math.sin(S.lean), dx = (x - CX) * S.scale, dy = (y - CY) * S.scale;
    return [CX + S.ox + dx * c - dy * s, CY + bob + dx * s + dy * c];
  }
  function toRest(x, y) {
    const c = Math.cos(-S.lean), s = Math.sin(-S.lean), dx = (x - CX - S.ox) / S.scale, dy = (y - CY - bob) / S.scale;
    return [CX + dx * c - dy * s, CY + dx * s + dy * c];
  }
  function onHim(x, y) {   // in (or within a cell of) his current pose
    const g = poses[S.pose].grid, c = x / CELL | 0, r = y / CELL | 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const cc = c + dc, rr = r + dr;
      if (cc >= 0 && rr >= 0 && cc < GW && rr < GH && g[rr * GW + cc]) return true;
    }
    return false;
  }

  function setUI(title, sub, btn, rules = false) {   // no button = overlay hidden
    ui.hidden = !btn; legend.hidden = !rules; ui.classList.toggle('rules', rules);
    uiTitle.hidden = !title; uiSub.hidden = !sub;
    uiTitle.textContent = title || ''; uiSub.textContent = sub || ''; if (btn) uiBtn.textContent = btn;
  }
  function begin(fresh) {
    if (fresh) Object.assign(S, { score: 0, level: 1, you: 100 });
    S.oppMax = 100 + 30 * lv(); D = pace(S.level);
    Object.assign(S, { mode: 'fight', opp: S.oppMax, combo: 0, act: null, nextAct: D.first, nextCombo: 1.1, chain: 0, ox: 0, lean: 0, scale: 1, spring: 1, struck: false, seq: [], push: 0 });
    targets = []; shields = []; setUI(); box.classList.add('fighting'); banner('FIGHT!', '#c8ff3a');
  }
  uiBtn.addEventListener('click', () => {
    if (S.mode === 'title') { S.mode = 'rules'; setUI("LET'S HAVE A FRIENDLY FIGHT", "C'MON!", 'FIGHT ▶', true); }
    else if (N) begin(S.mode !== 'levelup');
  });
  setUI(null, null, "LET'S PLAY A BOXING MATCH ▶");

  // ---------- input ----------
  function toLocal(e) { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * VW, (e.clientY - r.top) / r.height * VH]; }
  canvas.addEventListener('pointerdown', e => {
    if (S.mode !== 'fight') return;
    const [x, y] = toLocal(e);
    rings.push({ x, y, t: 0 });
    // 1. blocking: the next shield in order
    if (shields.length) {
      const sh = shields[0];
      if (Math.hypot(x - sh.x, y - sh.y) < 26) {
        shields.shift(); S.score += 3 * S.level; float('BLOCK', sh.x, sh.y - 24, '#ffb08a');
        return;
      }
      if (shields.some(s2 => Math.hypot(x - s2.x, y - s2.y) < 26)) { float('IN ORDER!', x, y, '#ffb08a'); return; }
    }
    if (S.cool > 0) return;
    S.cool = .22;
    // 2. combo circles: the next one in order
    if (targets.length) {
      const tg = targets[0], [tx, ty] = toScreen(tg.x, tg.y);
      if (Math.hypot(x - tx, y - ty) < 24) {
        targets.shift(); S.combo++; if (!targets.length) S.nextCombo = D.next;
        const full = !targets.length && tg.n > 1, dmg = 6 + 3 * tg.n;   // full: the last circle of the set
        const pts = Math.round(dmg * S.level * (1 + (S.combo - 1) * .3)) + (full ? 25 * S.level * tg.n : 0);
        land(dmg, pts, tx, ty, full ? 'full' : 'combo', full ? 'FULL COMBO!' : S.combo > 1 ? `COMBO x${S.combo}` : 'COMBO!', full ? '#f2ffd8' : '#c8ff3a');
        return;
      }
    }
    // 3. a plain punch: must be on him; he may duck it
    const [lx, ly] = toRest(x, y);
    if (!onHim(lx, ly)) { S.combo = 0; float('MISS', x, y, '#9aa58a'); return; }
    if (S.act !== 'attack' && Math.random() < D.dodge) {
      S.act = 'dodge'; S.actT = 0; S.side = x < CX + S.ox ? 1 : -1; S.combo = 0; S.seq = []; banner('DUCKED!', '#ffffff'); return;
    }
    const head = ly < headY, dmg = head ? 5 : 3;   // plain punches chip; combos do the real damage
    land(dmg, dmg * S.level, x, y, 'punch', head ? 'HEAD SHOT' : 'BODY SHOT', '#c8ff3a');
  });
  function land(dmg, pts, x, y, kind, title, color) {
    const side = x > CX + S.ox ? 1 : -1, head = toRest(x, y)[1] < headY, big = kind !== 'punch';
    S.score += pts; S.opp = Math.max(0, S.opp - dmg);
    banner(title, color, `+${pts}`); redHit(x, y, big ? 48 : 36, big ? 1.1 : .85, side);
    S.push = Math.max(S.push, big ? 1 : .55); S.pushSide = side;   // knocked back, away from your side, then he steps back in
    // his getting-hit frames, held long enough to read; one reaction plays out before the next starts
    if (HIT && (S.seq.length <= 1 || kind === 'full')) S.seq = (kind === 'punch' ? (head ? [[HIT.glance[side], .26], [HIT.snap[side], .36]] : [[HUNCH, .4]])
      : kind === 'full' ? [[HIT.impact[side], .3], [HIT.snap[side], .45], [COVER, .55], [RECOVER, .4]]
      : head ? [[HIT.impact[side], .28], [HIT.snap[side], .42], [RECOVER, .3]] : [[HUNCH, .45], [RECOVER, .3]]).map(([p, d]) => ({ p, d }));
    if (kind === 'full' && !S.act) S.nextAct = Math.min(S.nextAct, 1);   // ...then he comes back at you
    if (S.opp <= 0) ko();
  }
  function redHit(x, y, r, s, side) {   // your punch: red particle glove + his particles there glow red
    punches.push({ x, y, s, side, t: 0 });
    for (let i = 0; i < N; i++) { const d = Math.hypot(px[i] - x, py[i] - y); if (d < r) heat[i] = Math.max(heat[i], 1 - .6 * d / r); }
  }
  function float(text, x, y, color, life = .9) { texts.push({ text, x, y, color, life, t: 0 }); }
  function explode() { S.spring = 0; for (let i = 0; i < N; i++) { const a = rand(0, 7), v = rand(250, 800); vx[i] += Math.cos(a) * v; vy[i] += Math.sin(a) * v; } }
  function ko() {
    const bonus = 100 * S.level; S.score += bonus; S.mode = 'levelup'; S.act = null; targets = []; shields = []; explode();
    banner('K.O.!', '#f2ffd8', `+${bonus}`);
    setTimeout(() => { S.spring = 1; S.level++; S.you = Math.min(100, S.you + 30);
      setUI(`LEVEL ${S.level - 1} CLEARED`, S.level === 2 ? 'Round 2: a little faster.' : S.level === 3 ? 'Warm-up over. Round 3 gets fast!' : `Round ${S.level}: longer combos, more shields, less time.`, 'NEXT ROUND ▶'); }, 1300);
  }
  function lose() {
    S.mode = 'over'; S.act = null; targets = []; shields = []; box.classList.remove('fighting');
    if (S.score > best) { best = S.score; try { localStorage.setItem('fight-best', best); } catch {} }
    setUI('KNOCKED OUT!', `Score ${S.score} · reached level ${S.level} · best ${best}. Good fight though.`, 'REMATCH ▶');
  }

  // ---------- his moves ----------
  function spawnCombo() {
    const n = D.len, picked = [];
    for (let tries = 0; picked.length < n && tries < 200; tries++) {
      const sp = spots[(Math.random() * spots.length) | 0];
      if (sp && picked.every(p => Math.hypot(p[0] - sp[0], p[1] - sp[1]) > 46)) picked.push(sp);
    }
    targets = picked.map(([x, y], i) => ({ x, y, n: i + 1, t: -i * D.stagger, life: D.life + i * D.stagger }));
    if (S.level === 1) float('TAP 1, THEN 2', CX, 170, '#c8ff3a', 2.2);   // round 1 teaches
  }
  function spawnShields() {   // outside him, on the side the punch comes from
    const n = D.shields, xs = S.side < 0 ? [30, 70] : [330, 370];
    shields = Array.from({ length: n }, (_, i) => ({ x: rand(...xs), y: 120 + (i + rand(.1, .9)) * (320 / n), n: i + 1 }));
  }
  function ai(dt) {
    if (S.mode !== 'fight') return;
    S.actT += dt;
    // combos: continuous, a new one right after the last is finished or missed
    for (const tg of targets) tg.t += dt;
    if (targets.length && targets[0].t > targets[0].life) { targets = []; S.combo = 0; S.nextCombo = D.next + .2; banner('TOO SLOW', '#9aa58a'); }
    if (!targets.length && (S.nextCombo -= dt) <= 0) spawnCombo();
    // his punches, at the same time
    if (!S.act) {
      if ((S.nextAct -= dt) <= 0) {
        S.act = 'attack'; S.actT = 0; S.side = S.chain || (Math.random() < .5 ? -1 : 1); S.struck = false; spawnShields();
        if (S.level === 1) float('BLOCK: TAP THE SHIELD!', CX, 145, '#ffb08a', 2.2);
      }
    } else if (S.act === 'dodge' && S.actT > .6) S.act = null;
    else if (S.act === 'attack') {
      if (S.actT >= D.windup && !S.struck) {   // the punch lands now
        const opts = PUNCHES[S.side];
        S.struck = true; S.scale = shields.length ? 1.25 : 1.05; S.snap = 1; S.punchPose = opts[(Math.random() * opts.length) | 0];   // unblocked: he lunges at you
        if (!shields.length) { const p = 10 * S.level; S.score += p; banner('BLOCKED!', '#ffd2b8', `+${p}`); }
        else { shields = []; S.you = Math.max(0, S.you - (10 + 2 * lv())); S.hurt = 1; S.shake = 1; S.combo = 0; banner('OUCH!', '#ff5a4a'); if (S.you <= 0) lose(); }
      }
      if (S.actT > D.windup + .45) { S.act = null; S.chain = !S.chain && Math.random() < D.chain ? -S.side : 0; S.nextAct = S.chain ? .15 : rand(...D.gap); }
    }
  }
  function pickPose(dt) {   // which pose the particles flow into right now
    if (S.mode !== 'fight' && S.mode !== 'levelup') return PHOTO;
    if (S.act === 'attack' && S.struck) return S.punchPose;   // his punch beats everything
    if (S.seq.length) { const r = S.seq[0]; if ((r.d -= dt) <= 0) S.seq.shift(); return r.p; }   // getting hit
    if (S.act === 'dodge') return DUCK;
    if (S.act === 'attack') return GUARDS[1];   // tight guard while winding up
    if ((S.idleT -= dt) <= 0) {   // bounce between his guard frames
      S.idleT = rand(.7, 1.2); S.guard = GUARDS[(GUARDS.indexOf(S.guard) + 1 + (Math.random() * 2 | 0)) % GUARDS.length];
    }
    return S.guard;
  }

  // ---------- loop ----------
  let scale = 1, last = 0, running = false;
  function size() {
    const r = box.getBoundingClientRect(), dpr = Math.min(devicePixelRatio, 1.5);
    canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr); scale = canvas.width / VW;
  }
  addEventListener('resize', () => N && size());
  function start() {
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !running) { running = true; last = performance.now(); requestAnimationFrame(tick); }
      else if (!e.isIntersecting) running = false;   // pauses the fight too
    }).observe(box);
  }
  function circle(x, y, r, col, lw, glow) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.shadowColor = col; ctx.shadowBlur = glow; ctx.stroke(); ctx.shadowBlur = 0; }
  function tick(now) {
    if (!running) return;
    requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, .05), t = now / 1000; last = now;
    S.cool = Math.max(0, S.cool - dt); S.hurt = Math.max(0, S.hurt - dt * 2.2);
    S.shake = Math.max(0, S.shake - dt * 3); S.snap = Math.max(0, S.snap - dt * 2); S.push = Math.max(0, S.push - dt * 1.3);
    ai(dt);
    S.pose = pickPose(dt);
    // body: sways like a boxer, leans into a wind-up, slips sideways when ducking
    let tox = Math.sin(t * 1.6) * 10, tlean = 0, tsc = 1;
    if (S.act === 'dodge') { tox = S.side * 50; tlean = S.side * .08; }
    if (S.act === 'attack' && !S.struck) { const k = Math.min(S.actT / D.windup, 1); tox = S.side * 18 * k; tlean = S.side * .07 * k; tsc = 1 + .04 * k; }
    if (S.mode !== 'fight') tox = Math.sin(t * 1.3) * 6;
    tsc *= 1 - .1 * S.push; tox -= S.pushSide * 24 * S.push;   // knocked back by your hits (eases out and back)
    const ease = 1 - Math.pow(.0005, dt);
    S.ox += (tox - S.ox) * ease; S.lean += (tlean - S.lean) * ease; S.scale += (tsc - S.scale) * (1 - Math.pow(.01, dt));
    bob = Math.sin(t * (S.mode === 'fight' ? 6 : 2)) * (S.mode === 'fight' ? 4 : 2) + (S.scale < 1 ? (VH + 4 - CY) * (1 - S.scale) : 0);   // knocked back: stays on the ground
    // particles spring to their spot in the pose, well damped so each pose settles crisp: stiffer while he punches,
    // softer while he reels from a hit so the shapes glide and stay readable
    const T = poses[S.pose], tg = T.xy, tb = T.bd;
    const c = Math.cos(S.lean), s = Math.sin(S.lean), k = (S.seq.length ? 170 : 300 + 300 * S.snap) * S.spring, damp = Math.exp(-(S.spring ? 24 : 6) * dt);
    for (let i = 0; i < N; i++) {
      const dx = (tg[2 * i] - CX) * S.scale, dy = (tg[2 * i + 1] - CY) * S.scale;
      const ex = CX + S.ox + dx * c - dy * s - px[i], ey = CY + bob + dx * s + dy * c - py[i];
      vx[i] = (vx[i] + ex * k * pk[i] * dt) * damp; vy[i] = (vy[i] + ey * k * pk[i] * dt) * damp;
      px[i] += vx[i] * dt; py[i] += vy[i] * dt;
      if (ex * ex + ey * ey < 64) pb[i] = tb[i];   // takes on the new pose's shade as it arrives
      if (heat[i] > 0) heat[i] -= dt * 1.1;
    }

    // ---- draw ----
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    const sh = S.shake * 8; ctx.setTransform(scale, 0, 0, scale, rand(-sh, sh) * scale, rand(-sh, sh) * scale);
    if (S.act === 'attack' && !S.struck) {   // incoming glow on his punching side
      const pulse = .1 + .1 * Math.sin(t * 18), gr = ctx.createLinearGradient(S.side < 0 ? 0 : VW, 0, CX, 0);
      gr.addColorStop(0, `rgba(255,110,60,${pulse + .08})`); gr.addColorStop(1, 'rgba(255,110,60,0)');
      ctx.fillStyle = gr; ctx.fillRect(S.side < 0 ? 0 : CX, 0, CX, VH);
    }
    ctx.globalCompositeOperation = 'lighter';
    BANDS.forEach(([col, sz, a], b) => {
      ctx.fillStyle = col; ctx.globalAlpha = a;
      for (let i = 0; i < N; i++) if (pb[i] === b && heat[i] < .15) ctx.fillRect(px[i], py[i], sz, sz);
    });
    ctx.globalAlpha = 1;
    for (const [lo, hi, col, sz] of HOT) { ctx.fillStyle = col; for (let i = 0; i < N; i++) if (heat[i] >= lo && heat[i] < hi) ctx.fillRect(px[i], py[i], sz, sz); }
    punches = punches.filter(pu => (pu.t += dt) < .45);
    for (const pu of punches) {   // flies in from your side shrinking onto the spot, holds, then fades
      const u = Math.min(pu.t / .12, 1), fade = pu.t < .2 ? 1 : 1 - (pu.t - .2) / .25;
      const k = pu.s * (u < 1 ? 3 - 2 * u : 1.15 - .15 * fade), cx = pu.x + (1 - u) * pu.side * 40, cy = pu.y + (1 - u) * 70;
      ctx.fillStyle = '#ff4636'; ctx.globalAlpha = (.5 + .5 * u) * fade;
      for (const [fx, fy] of FIST) ctx.fillRect(cx + fx * pu.side * k, cy + fy * k, 2.2, 2.2);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    // combo circles on him (they ride with his body); approach ring closes as time runs out
    targets.forEach((tg2, i) => {
      if (tg2.t < 0) return;
      const [x, y] = toScreen(tg2.x, tg2.y), left = 1 - tg2.t / tg2.life, next = i === 0;
      ctx.fillStyle = next ? 'rgba(183,255,0,.22)' : 'rgba(183,255,0,.08)'; ctx.beginPath(); ctx.arc(x, y, 16, 0, 7); ctx.fill();
      circle(x, y, 16, next ? '#c8ff3a' : 'rgba(200,255,58,.5)', 2.5, next ? 14 : 0);
      circle(x, y, 16 + 26 * left, `rgba(200,255,58,${.25 + .5 * (1 - left)})`, 1.5, 0);
      ctx.fillStyle = '#f2ffd8'; ctx.font = FONT(13); ctx.fillText(tg2.n, x, y + 1);
      if (next && tg2.n === 1 && S.level === 1) { ctx.font = FONT(9); ctx.fillStyle = '#c8ff3a'; ctx.fillText('COMBO', x, y - 28); }   // round 1 only
    });
    // block shields outside him
    shields.forEach((sd, i) => {
      const left = 1 - Math.min(S.actT / D.windup, 1), next = i === 0;
      ctx.fillStyle = next ? 'rgba(255,140,80,.25)' : 'rgba(255,140,80,.1)';
      ctx.beginPath(); ctx.moveTo(sd.x, sd.y - 19); ctx.lineTo(sd.x + 16, sd.y - 11); ctx.lineTo(sd.x + 13, sd.y + 9); ctx.lineTo(sd.x, sd.y + 19); ctx.lineTo(sd.x - 13, sd.y + 9); ctx.lineTo(sd.x - 16, sd.y - 11); ctx.closePath();
      ctx.fill(); ctx.strokeStyle = next ? '#ffb08a' : 'rgba(255,176,138,.5)'; ctx.lineWidth = 2.5; ctx.shadowColor = '#ff8a50'; ctx.shadowBlur = next ? 14 : 0; ctx.stroke(); ctx.shadowBlur = 0;
      if (next) circle(sd.x, sd.y, 22 + 22 * left, `rgba(255,176,138,${.3 + .5 * (1 - left)})`, 1.5, 0);
      ctx.fillStyle = '#fff1e8'; ctx.font = FONT(12); ctx.fillText(sd.n, sd.x, sd.y + 1);
    });
    if (shields.length) { ctx.fillStyle = '#ffb08a'; ctx.font = FONT(11); ctx.fillText('BLOCK!', S.side < 0 ? 50 : 350, 96); }
    if (ban && (ban.t += dt) < 1.4) {   // banner: particles spring into the text above his head, hold, then fade
      const p = ban.p, tp = ban.tp, kk = 260 * dt, dd = Math.exp(-20 * dt);
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, (1.4 - ban.t) / .35); ctx.fillStyle = ban.color;
      for (let i = 0, o = 0; i < ban.n; i++, o += 4) {
        p[o + 2] = (p[o + 2] + (tp[2 * i] - p[o]) * kk) * dd; p[o + 3] = (p[o + 3] + (tp[2 * i + 1] - p[o + 1]) * kk) * dd;
        p[o] += p[o + 2] * dt; p[o + 1] += p[o + 3] * dt; ctx.fillRect(p[o], p[o + 1], 1.9, 1.9);
      }
      ctx.globalCompositeOperation = 'source-over';
      if (ban.sub) { ctx.font = FONT(12); ctx.fillText(ban.sub, CX, BAN_Y + 27); }
      ctx.globalAlpha = 1;
    } else ban = null;
    // punch rings + floating texts
    rings = rings.filter(r => (r.t += dt) < .35);
    for (const r of rings) circle(r.x, r.y, 8 + r.t * 90, `rgba(200,255,58,${1 - r.t / .35})`, 3, 0);
    texts = texts.filter(f => (f.t += dt) < f.life);
    ctx.font = FONT(14);
    for (const f of texts) { ctx.globalAlpha = 1 - f.t / f.life; ctx.fillStyle = f.color; ctx.fillText(f.text, clamp(f.x, 70, VW - 70), f.y - f.t / f.life * 45); }
    ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic';
    if (S.hurt > 0) { const v = ctx.createRadialGradient(CX, 250, 120, CX, 250, 330); v.addColorStop(0, 'rgba(255,60,40,0)'); v.addColorStop(1, `rgba(255,60,40,${.45 * S.hurt})`); ctx.fillStyle = v; ctx.fillRect(0, 0, VW, VH); }
    if (S.mode !== 'title' && S.mode !== 'rules') hud();
  }
  function hud() {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = 'rgba(5,8,3,.6)'; ctx.fillRect(0, 0, VW, 58);
    ctx.font = FONT(14); ctx.textAlign = 'left'; ctx.fillStyle = '#e8eedd'; ctx.fillText(`SCORE ${S.score}`, 14, 22);
    ctx.textAlign = 'right'; ctx.fillStyle = '#c8ff3a'; ctx.fillText(`LV ${S.level}${S.combo > 1 ? `  x${S.combo}` : ''}`, VW - 14, 22);
    const bar = (x, label, v, max, col) => {
      ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(x, 36, 170, 8);
      ctx.fillStyle = col; ctx.fillRect(x, 36, 170 * v / max, 8);
      ctx.font = FONT(9); ctx.textAlign = 'left'; ctx.fillStyle = '#9aa58a'; ctx.fillText(label, x, 55);
    };
    bar(14, 'YOU', S.you, 100, '#c8ff3a'); bar(VW - 184, 'LAKSHAY', S.opp, S.oppMax, '#f2ffd8');
  }
}
