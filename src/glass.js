/* Glass text: tags text with a tier class and a lit duplicate (::after, see styles.css) that the UFO's light
   pool reveals through a radial mask. update() is called from the UFO's rAF loop; layout is read only on resize. */
const TIERS = {
  'glass-display': '.section h2, .nadir h2, .card h3, .me h3, .eyebrow',
  'glass-body': '.lead, .card p, .me-intro p, .me-tools .sw-name, .links a, .footer',
};
export const POOL_R = [90, 160];   // pool radius px: near .. far from the UFO

export default function initGlass() {
  const items = [];
  for (const [cls, sel] of Object.entries(TIERS)) for (const el of document.querySelectorAll(sel)) {
    el.classList.add('glass', cls);
    el.dataset.text = el.textContent;   // the lit duplicate's text (::after { content: attr(data-text) })
    items.push({ el, x: 0, y: 0, w: 0, h: 0, on: false, lit: false });
  }
  const measure = () => items.forEach(it => {
    const r = it.el.getBoundingClientRect();
    Object.assign(it, { x: r.left, y: r.top + scrollY, w: r.width, h: r.height });
  });
  const io = new IntersectionObserver(es => es.forEach(e => { items.find(i => i.el === e.target).on = e.isIntersecting; }));
  items.forEach(it => io.observe(it.el));
  addEventListener('resize', measure);
  document.fonts?.ready.then(measure);
  measure();

  // pool centre (viewport px), radius px, intensity 0..1
  return function update(px, py, r, on) {
    const s = scrollY;
    for (const it of items) {
      if (!it.on) continue;
      const lx = px - it.x, ly = py - (it.y - s);
      const near = on > .02 && lx > -r && ly > -r && lx < it.w + r && ly < it.h + r;
      if (!near && !it.lit) continue;   // already dark: nothing to write
      it.lit = near;
      const st = it.el.style;
      st.setProperty('--lx', lx.toFixed(1) + 'px');
      st.setProperty('--ly', ly.toFixed(1) + 'px');
      st.setProperty('--beam-r', near ? r.toFixed(1) + 'px' : '0px');
      st.setProperty('--beam-on', near ? on.toFixed(3) : '0');
    }
  };
}
