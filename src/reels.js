/* Reels row: 9:16 cards in a sliding, Netflix-style row. Banner = Instagram's official embed of the reel,
   link under it opens the reel. Edit REELS to add, remove or reorder reels. */
const REELS = [
  'https://www.instagram.com/saturnalia.thapar/reel/De6-VP2zPe0/',
  'https://www.instagram.com/backslashtiet/reel/DUF_Ww1ExsM/',
  'https://www.instagram.com/fapstietdb/reel/DOOUm96CRdC/',
  'https://www.instagram.com/backslashtiet/reel/DN0ZowS5gQT/',
  'https://www.instagram.com/backslashtiet/reel/DNCtchfpZSb/',
  'https://www.instagram.com/reel/DcNp8uUyRBP/',
  'https://www.instagram.com/reel/DcEDmhSSRuD/',
];
const AUTO_SLIDE = 3500;   // ms between slides (0 = off)

const track = document.querySelector('.reels-track');
track.innerHTML = REELS.map((url, i) => {
  const code = url.match(/\/reel\/([^/?]+)/)[1];
  const account = url.match(/instagram\.com\/([^/]+)\/reel\//)?.[1];
  return `<article class="reel-card">
    <div class="reel-banner"><iframe src="https://www.instagram.com/reel/${code}/embed" loading="lazy" tabindex="-1"
      title="Instagram reel ${i + 1}${account ? ' by ' + account : ''}"></iframe></div>
    <a class="reel-link" href="${url}" target="_blank" rel="noopener">${account ? '@' + account : 'Reel ' + (i + 1)} ↗</a>
  </article>`;
}).join('');

const step = () => track.querySelector('.reel-card').offsetWidth + parseFloat(getComputedStyle(track).columnGap || 0);
const slide = dir => {
  const end = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
  if (dir > 0 && end) track.scrollTo({ left: 0, behavior: 'smooth' });   // loop back to the start
  else track.scrollBy({ left: dir * step(), behavior: 'smooth' });
};
document.querySelector('.reels-nav.prev').addEventListener('click', () => slide(-1));
document.querySelector('.reels-nav.next').addEventListener('click', () => slide(1));

// auto-slide while the row is on screen, paused on hover / keyboard focus / reduced motion
let visible = false, paused = false;
const row = track.closest('.reels-row');
new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(row);
row.addEventListener('pointerenter', () => { paused = true; });
row.addEventListener('pointerleave', () => { paused = false; });
row.addEventListener('focusin', () => { paused = true; });
row.addEventListener('focusout', () => { paused = false; });
if (AUTO_SLIDE && !matchMedia('(prefers-reduced-motion: reduce)').matches)
  setInterval(() => { if (visible && !paused && !document.hidden) slide(1); }, AUTO_SLIDE);
