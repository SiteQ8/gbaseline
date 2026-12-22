// The notice that greets a first visit, and the tour of the home page. The words are printed in the page by views.js;
// this file only opens them, moves between the steps and remembers that the notice has been read.
const doc = document;
const SEEN = 'gbaseline-notice';
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function seen() {
  // With storage switched off the notice greets the home page only, so it never follows a reader from page to page.
  try { return localStorage.getItem(SEEN) === '1'; } catch { return !doc.querySelector('.p-home'); }
}
function remember() {
  try { localStorage.setItem(SEEN, '1'); } catch { /* storage is off */ }
}

function notice() {
  const box = doc.getElementById('notice');
  if (!box || !box.showModal || seen()) return;
  for (const e of ['cancel', 'close']) box.addEventListener(e, remember);
  box.querySelector('[data-enter]').addEventListener('click', () => box.close());
  box.querySelector('[data-tour]').addEventListener('click', () => { remember(); box.close(); });
  // A click on the dimmed page around the box closes it too.
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  box.showModal();
}

function tour() {
  const box = doc.getElementById('tour');
  if (!box || !box.showModal) return;
  const ring = box.querySelector('.ring');
  const card = box.querySelector('.tour-card');
  const [back, next, end] = ['back', 'next', 'end'].map((x) => box.querySelector(`[data-${x}]`));
  const count = box.querySelector('.tour-n');
  const place = (sel) => [...doc.querySelectorAll(sel)].find((n) => n.getClientRects().length);
  let steps = [];
  let at = 0;
  let frame = 0;

  // The frame follows its part of the page through the scroll, and stops where the card begins when the part is
  // taller than the room beside it. The menu has air of its own around its links, so its frame adds none.
  function follow() {
    const { part } = steps[at];
    const r = part.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    const pad = part.closest('.top') ? 0 : 8;
    const up = card.classList.contains('up');
    const top = up ? Math.max(r.top - pad, c.bottom + 12) : r.top - pad;
    const bottom = up ? r.bottom + pad : Math.min(r.bottom + pad, c.top - 12);
    const left = Math.max(4, r.left - pad);
    const right = Math.min(doc.documentElement.clientWidth - 4, r.right + pad);
    ring.style.setProperty('left', `${left}px`);
    ring.style.setProperty('top', `${top}px`);
    ring.style.setProperty('width', `${right - left}px`);
    ring.style.setProperty('height', `${Math.max(0, bottom - top)}px`);
    frame = requestAnimationFrame(follow);
  }

  function show(i) {
    at = i;
    for (const [j, s] of steps.entries()) s.words.hidden = j !== i;
    const last = i === steps.length - 1;
    count.textContent = box.dataset.count.replace('{n}', i + 1).replace('{all}', steps.length);
    back.hidden = i === 0;
    end.hidden = last;
    next.textContent = last ? next.dataset.done : next.dataset.next;
    // The part goes to the middle of the room the card leaves above it. Near an end of the page the scroll stops
    // short, and the card moves to the top when it would cover the part.
    const r = steps[i].part.getBoundingClientRect();
    const tall = card.offsetHeight + 32;
    const room = innerHeight - tall;
    const want = r.top + scrollY - Math.max(24, (room - r.height) / 2);
    const to = Math.min(Math.max(0, want), doc.documentElement.scrollHeight - innerHeight);
    const top = r.top + scrollY - to;
    card.classList.toggle('up', top + r.height > room && top > tall);
    scrollTo({ top: to, behavior: still() ? 'instant' : 'smooth' });
    next.focus({ preventScroll: true });
  }

  function start() {
    steps = [...box.querySelectorAll('.tour-step')].map((words) => ({ words, part: place(words.dataset.at) })).filter((s) => s.part);
    if (!steps.length || box.open) return;
    remember();
    box.showModal();
    show(0);
    follow();
  }

  next.addEventListener('click', () => (at === steps.length - 1 ? box.close() : show(at + 1)));
  back.addEventListener('click', () => show(at - 1));
  end.addEventListener('click', () => box.close());
  box.addEventListener('close', () => cancelAnimationFrame(frame));
  box.addEventListener('keydown', (e) => {
    const rtl = doc.documentElement.dir === 'rtl';
    if (e.key === (rtl ? 'ArrowLeft' : 'ArrowRight') && at < steps.length - 1) show(at + 1);
    else if (e.key === (rtl ? 'ArrowRight' : 'ArrowLeft') && at > 0) show(at - 1);
  });
  // The tour has an address of its own, so any page can lead to it.
  const asked = () => {
    if (location.hash !== '#tour') return false;
    history.replaceState(null, '', location.pathname + location.search);
    start();
    return true;
  };
  addEventListener('hashchange', asked);
  return asked();
}

export function guide() {
  if (!tour()) notice();
}
