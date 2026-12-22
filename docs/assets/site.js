// What the browser adds to a printed page: old addresses sent to their new pages, tabs over the sector panels,
// the copy buttons on every citation, the live check, and the motion that brings in each section. Every page
// reads in full without it.
import { toDom } from './vnode.js';
import { guide } from './guide.js';

const doc = document;
const root = doc.documentElement;
const lang = root.lang === 'en' ? 'en' : 'ar';
const base = lang === 'ar' ? '/' : '/en/';

// Addresses from the first version of the site were routes after a hash (#/countries/KW?s=education&i=1&c=2) and
// ?lang=en for English. Each one now has a page of its own.
function legacy() {
  const query = new URLSearchParams(location.search);
  const hash = location.hash;
  if (hash.startsWith('#/')) {
    const [path, rest = ''] = hash.slice(2).split('?');
    const p = new URLSearchParams(rest);
    const prefix = query.get('lang') === 'en' ? '/en/' : base;
    const [view, arg] = path.split('/');
    const cc = arg && /^[A-Za-z]{2}$/.test(arg) ? arg.toLowerCase() : null;
    let rel = '';
    if (view === 'countries') rel = cc ? `countries/${cc}/` : 'countries/';
    else if (view === 'checks') rel = arg && /^[a-z_0-9]+$/.test(arg) ? `standards/${arg.replace(/_/g, '-')}/` : 'standards/';
    else if (view === 'domain') rel = 'check/';
    else if (view === 'method') rel = 'method/';
    const issue = p.get('i');
    if (issue && /^\d+$/.test(issue) && (view === '' || view === 'countries')) rel = `issues/${issue}/${cc ? `${cc}/` : ''}`;
    const next = new URLSearchParams();
    const sector = p.get('s');
    if (sector && /^[a-z]+$/.test(sector)) next.set('s', sector);
    if (view === 'domain' && p.get('d')) next.set('d', p.get('d'));
    const clause = p.get('c');
    const to = clause && /^\d+$/.test(clause) ? `#c${clause}${sector && sector !== 'all' ? `-${sector}` : ''}` : p.get('to') ? `#${encodeURIComponent(p.get('to'))}` : '';
    location.replace(`${prefix}${rel}${next.toString() ? `?${next}` : ''}${to}`);
    return true;
  }
  if (query.get('lang') === 'en' && lang === 'ar' && location.pathname === '/') { location.replace('/en/'); return true; }
  return false;
}

// Tabs over the sector panels: one panel shows, the others wait, and the address remembers the choice. Every list
// of tabs on a page follows the same choice, so the figures and the table below them always show the same sector.
function tabs() {
  const want = new URLSearchParams(location.search).get('s');
  const target = location.hash ? doc.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  const boxes = [];
  const choose = (sector, from, focus) => {
    for (const x of boxes) if (x.has(sector)) x.select(sector, { focus: focus && x === from });
    const url = new URL(location.href);
    if (sector === 'all') url.searchParams.delete('s'); else url.searchParams.set('s', sector);
    url.hash = '';
    history.replaceState(null, '', url);
  };
  doc.querySelectorAll('[data-tabs]').forEach((box, bi) => {
    const panels = [...box.children].filter((n) => n.classList.contains('panel'));
    if (panels.length < 2) { box.classList.add('single'); return; }
    const list = doc.createElement('div');
    list.className = 'tablist';
    list.setAttribute('role', 'tablist');
    list.setAttribute('aria-label', box.dataset.label || '');
    const buttons = panels.map((panel) => {
      const sector = panel.dataset.sector;
      panel.id = panel.id || `panel-${bi}-${sector}`;
      const b = doc.createElement('button');
      b.type = 'button';
      b.id = `tab-${bi}-${sector}`;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', panel.id);
      b.dataset.sector = sector;
      b.textContent = panel.querySelector('.panel-h').textContent;
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', b.id);
      panel.removeAttribute('aria-label');
      list.append(b);
      return b;
    });
    const slot = box.dataset.slot ? doc.getElementById(box.dataset.slot) : null;
    (slot || box).prepend(list);
    box.classList.add('tabbed');
    const select = (sector, { focus = false } = {}) => {
      for (const b of buttons) {
        const on = b.dataset.sector === sector;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
        doc.getElementById(b.getAttribute('aria-controls')).hidden = !on;
        if (on && focus) b.focus();
      }
    };
    const self = { select, has: (sector) => buttons.some((b) => b.dataset.sector === sector) };
    boxes.push(self);
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[role="tab"]');
      if (b) choose(b.dataset.sector, self, false);
    });
    list.addEventListener('keydown', (e) => {
      const i = buttons.indexOf(doc.activeElement);
      if (i < 0) return;
      const forward = lang === 'ar' ? 'ArrowLeft' : 'ArrowRight';
      const back = lang === 'ar' ? 'ArrowRight' : 'ArrowLeft';
      let j = null;
      if (e.key === forward) j = (i + 1) % buttons.length;
      else if (e.key === back) j = (i - 1 + buttons.length) % buttons.length;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = buttons.length - 1;
      if (j === null) return;
      e.preventDefault();
      choose(buttons[j].dataset.sector, self, true);
    });
    self.first = buttons[0].dataset.sector;
  });
  // The page opens on the sector of the cited row, or the one in the address, in every list at once.
  const held = target && target.closest('.panel[data-sector]') ? target.closest('.panel').dataset.sector : null;
  const first = held || want || 'all';
  for (const x of boxes) x.select(x.has(first) ? first : x.has('all') ? 'all' : x.first);
}

// A cited row opens with its citation showing.
function stamp() {
  if (!location.hash) return;
  const el = doc.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (!el || !el.closest('.clauses')) return;
  el.classList.add('stamped');
  const d = el.querySelector('details');
  if (d) d.open = true;
  requestAnimationFrame(() => el.scrollIntoView({ block: 'center' }));
}

async function copyText(text, node) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const range = doc.createRange();
    range.selectNodeContents(node);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    return false;
  }
}

// The report prints itself from a button, shown only where script runs.
function printing() {
  doc.querySelectorAll('[data-print]').forEach((b) => { b.hidden = false; b.addEventListener('click', () => window.print()); });
}

function copies() {
  doc.querySelectorAll('[data-copy]').forEach((b) => {
    b.hidden = false;
    b.addEventListener('click', async () => {
      const box = b.closest('.slip, .cite-issue');
      const node = box.querySelector(`[data-quote="${b.dataset.copy}"]`);
      const text = [...node.querySelectorAll('p')].map((p) => p.innerText.trim()).join('\n') || node.innerText.trim();
      const done = box.querySelector('.done');
      const ok = await copyText(text, node);
      if (ok && done) {
        done.textContent = done.dataset.copied;
        setTimeout(() => { done.textContent = ''; }, 1800);
      }
    });
  });
}

// The website half of the live check: the check server opens the TLS handshakes a browser cannot, with the weekly
// scan's own probes, and answers the seven website results. The name travels in the body and nowhere else.
async function website(probe, domain) {
  if (!probe) return { state: 'off' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 55000);
  try {
    const r = await fetch(`${probe}/api/check`, { method: 'POST', body: domain, headers: { 'content-type': 'text/plain' }, credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctrl.signal });
    if (r.status === 429) return { state: 'busy' };
    if (r.status === 422) return { state: 'private' };
    const body = r.ok ? await r.json() : null;
    return body && body.results ? { state: 'done', results: body.results, site: body.site } : { state: 'error' };
  } catch {
    return { state: 'error' };
  } finally {
    clearTimeout(timer);
  }
}

// The live check: the browser asks two public resolvers and evaluates the answers with the same engine as the
// weekly scan, and the check server measures the website at the same time; each half is drawn as it arrives.
async function live() {
  const form = doc.querySelector('.p-check .check-form');
  if (!form) return;
  const input = form.querySelector('input');
  const button = form.querySelector('button');
  const status = doc.getElementById('status');
  const box = doc.getElementById('result');
  const [dns, checks, views] = await Promise.all([import('./engine/dns.js'), import('./engine/checks.js'), import('./views.js')]);
  const getJson = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [B, summary] = await Promise.all([getJson('/data/bundle.json'), getJson('/data/summary.json')]);
  if (!B) return;
  const k = views.kit({ B, D: { summary: summary && summary.checks ? summary : null, history: [] }, lang, route: { page: 'check', rel: 'check/' }, pictures: [] });
  const t = (key) => k.t(key);
  const suffixFor = (domain) => [...B.scope.suffixes].sort((a, b) => b.suffix.length - a.suffix.length).find((x) => domain.endsWith(`.${x.suffix}`));
  let runs = 0;
  async function run() {
    const domain = dns.cleanDomain(input.value);
    status.classList.remove('error');
    if (!domain) { status.textContent = t('domain_invalid'); status.classList.add('error'); return; }
    history.replaceState(null, '', `?d=${encodeURIComponent(domain)}`);
    const ticket = (runs += 1);
    button.disabled = true;
    status.textContent = t('domain_running');
    box.replaceChildren();
    const site = website(B.project.probe, domain);
    try {
      const resolver = dns.createResolver({ timeout: 8000 });
      const hit = suffixFor(domain);
      const chain = hit ? await checks.suffixChain(hit.suffix, resolver) : undefined;
      const obs = await checks.observeDns(domain, resolver);
      if (ticket !== runs) return;
      if (obs.dns.state === 'nxdomain') { status.textContent = t('domain_nx'); return; }
      if (obs.dns.state !== 'live') { status.textContent = obs.dns.rcode === 'ERROR' ? t('domain_error') : t('domain_broken'); status.classList.add('error'); return; }
      const results = checks.evaluate(obs, { chain });
      const draw = (web) => box.replaceChildren(toDom(views.checkResult(k, domain, { ...results, ...(web.results || {}) }, web)));
      draw({ state: 'running' });
      status.textContent = t('domain_running_web');
      box.querySelector('h2').setAttribute('tabindex', '-1');
      box.querySelector('h2').focus({ preventScroll: false });
      button.disabled = false;
      const web = await site;
      if (ticket !== runs) return;
      status.textContent = '';
      const y = window.scrollY;
      draw(web);
      window.scrollTo(0, y);
    } catch {
      if (ticket !== runs) return;
      status.textContent = t('domain_error');
      status.classList.add('error');
    } finally {
      if (ticket === runs) button.disabled = false;
    }
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); run(); });
  const asked = new URLSearchParams(location.search).get('d');
  if (asked) { input.value = asked; run(); }
}

// Each part rises in as it arrives, a little after the one before it in the same block; the parts already on screen
// rise as the page opens, with the title. Nothing is hidden when motion is reduced or the observer is missing.
function motion() {
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const parts = [...doc.querySelectorAll('[data-rise]')];
  const order = new Map();
  for (const n of parts) {
    const i = order.get(n.parentElement) || 0;
    order.set(n.parentElement, i + 1);
    n.style.setProperty('--i', String(Math.min(i, 6)));
  }
  root.classList.add('motion');
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.01 });
  // Two frames later, so what is on screen is painted at its starting point once and then rises.
  requestAnimationFrame(() => requestAnimationFrame(() => { for (const n of parts) io.observe(n); }));
  addEventListener('beforeprint', () => parts.forEach((p) => p.classList.add('in')));
}

if (!legacy()) {
  tabs();
  copies();
  printing();
  stamp();
  motion();
  live();
  guide();
}
