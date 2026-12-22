// Every page of the site as a tree (see vnode.js). scripts/prerender.mjs prints each one to HTML when an issue is
// published, so every page can be read, linked and cited without script; the browser renders only the live check
// again. The layout is a printed annual: a mosaic of the six states at night across the top, titles hung on one
// axis, figures set inside sentences, and solid colour pages. No view sets the states side by side or ranks them.
import { h, frag } from './vnode.js';
import { CHECKS, GROUPS, PASS_LEVELS, NA_LEVELS } from './engine/checks.js';
import { CLAUSES, clauseShare } from './engine/clauses.js';
import { PRODUCTS } from './engine/software.js';
import { cisFigures } from './engine/cis.js';
import { tr, fill, number, percent, counted, dateLong } from './engine/i18n.js';

export const LANGS = ['ar', 'en'];
export const SLUGS = Object.fromEntries(CHECKS.map((c) => [c.id, c.id.replace(/_/g, '-')]));
export const RUN_TIME = '02:17';

// The address of a page in a language: Arabic at the root, English under /en/.
export const pathOf = (lang, rel = '') => `${lang === 'ar' ? '/' : '/en/'}${rel}`;

// Every page the site prints, in the order of the sitemap. Each issue keeps a page for the Gulf and one per state,
// and so does the readiness index.
export function routes(B, D) {
  const cc = Object.keys(B.scope.countries);
  const out = [{ page: 'home', rel: '' }, { page: 'countries', rel: 'countries/' }];
  for (const c of cc) out.push({ page: 'country', cc: c, rel: `countries/${c.toLowerCase()}/` });
  out.push({ page: 'readiness', place: 'GCC', rel: readinessRel('GCC') });
  for (const c of cc) out.push({ page: 'readiness', place: c, rel: readinessRel(c) });
  if (D && D.readiness) out.push({ page: 'report', rel: REPORT_REL });
  for (const e of kevMeasured(D)) out.push({ page: 'kev', cve: e.cve, rel: kevRel(e.cve) });
  out.push({ page: 'cis', rel: 'cis/' });
  out.push({ page: 'standards', rel: 'standards/' });
  for (const c of CHECKS) out.push({ page: 'standard', id: c.id, rel: `standards/${SLUGS[c.id]}/` });
  out.push({ page: 'check', rel: 'check/' }, { page: 'method', rel: 'method/' }, { page: 'film', rel: 'film/' }, { page: 'issues', rel: 'issues/' });
  for (let n = 1; n <= issueCount(D); n += 1) {
    out.push({ page: 'issue', n, place: 'GCC', rel: `issues/${n}/` });
    for (const c of cc) out.push({ page: 'issue', n, place: c, rel: `issues/${n}/${c.toLowerCase()}/` });
  }
  return out;
}

export const issueCount = (D) => (D.summary ? D.summary.issue : 0);

/* ---------- the kit: words, numbers and addresses in the page's language ---------- */

export function kit(ctx) {
  const { B, lang } = ctx;
  const t = (key, vars) => fill(tr(B.ui[key], lang), vars);
  const tl = (key, l, vars) => fill(tr(B.ui[key], l), vars);
  const P = (pair) => tr(pair, lang);
  const num = (n) => number(n, lang);
  const pct = (v) => (v === null || v === undefined ? t('no_data') : percent(v, lang));
  const words = (n, key) => counted(n, B.ui[key], lang);
  const href = (rel, l = lang) => pathOf(l, rel);
  const abs = (rel, l = lang) => `https://${B.project.domain}${pathOf(l, rel)}`;
  const place = (p) => (p === 'GCC' ? t('place_GCC') : P(B.scope.countries[p]));
  const sectorName = (s) => (s === 'all' ? t('sector_all') : P(B.scope.sectors[s]));
  const date = (iso) => dateLong(iso, lang);
  return { ...ctx, t, tl, P, num, pct, words, href, abs, place, sectorName, date, other: lang === 'ar' ? 'en' : 'ar' };
}

// A template whose placeholders are printed in full ink: figures written into prose.
function rich(k, key, vars, strong = Object.keys(vars)) {
  const parts = tr(k.B.ui[key], k.lang).split(/(\{\w+\})/);
  return parts.filter(Boolean).map((p) => {
    const m = p.match(/^\{(\w+)\}$/);
    if (!m) return p;
    const v = vars[m[1]];
    return strong.includes(m[1]) ? h('strong', {}, v) : v;
  });
}

const ltr = (text) => h('bdi', { dir: 'ltr' }, text);

// One issue's figures, from the full summary when it is the latest and from the weekly series otherwise.
export function issueOf(D, n) {
  const latest = issueCount(D);
  if (!latest || n < 1 || n > latest) return null;
  if (n === latest) {
    const s = D.summary;
    return {
      n, latest: true, date: s.date,
      cell: (id, place, sector) => { const c = ((s.checks[id] || {})[place] || {})[sector]; return c ? [c.pass, c.pass + c.fail] : [0, 0]; },
      live: (place, sector) => (((s.inventory[place] || {})[sector]) || {}).live ?? null,
      sectors: (place) => ['all', ...Object.keys(s.inventory[place] || {}).filter((x) => x !== 'all' && s.inventory[place][x].live)],
    };
  }
  const e = D.history[n - 1];
  if (!e) return null;
  const cell = (id, place, sector) => ((((e.c || {})[id] || {})[place] || {})[sector]) || [0, 0];
  return {
    n, latest: false, date: e.date, cell,
    live: (place, sector) => (place === 'GCC' && sector === 'all' ? e.live ?? null : null),
    sectors: (place) => ['all', ...Object.keys((((e.c || {}).dmarc || {})[place]) || {}).filter((x) => x !== 'all')],
  };
}

/* ---------- pictures ---------- */

// The six night photographs, one per state, in the order the scope lists the states.
const pictureOf = (k, cc) => k.pictures.find((p) => p.state === cc);

function img(k, p, size, attrs = {}) {
  const v = p.files[size];
  return h('img', { src: `/img/${v.file}`, width: v.width, height: v.height, alt: attrs.alt ?? k.P(p.alt), loading: attrs.eager ? null : 'lazy', decoding: 'async', fetchpriority: attrs.eager ? 'high' : null, class: attrs.class || null });
}

/* ---------- the top of every page ---------- */

function nameLines(k, lang = k.lang) {
  const name = lang === 'ar' ? k.B.project.name_ar : k.B.project.name_en;
  const w = name.split(' ');
  const cut = lang === 'ar' ? w.length - 2 : w.length - 1;
  return [w.slice(0, cut).join(' '), w.slice(cut).join(' ')];
}

const NAV = [['standards', 'standards/', 'nav_standards'], ['countries', 'countries/', 'nav_countries'], ['readiness', 'readiness/', 'nav_readiness'], ['method', 'method/', 'nav_method']];

function header(k, active) {
  const [a, b] = nameLines(k);
  return h('header', { class: 'top' },
    h('div', { class: 'run' },
      h('a', { class: 'mark', href: k.href('') }, h('span', {}, a), h('span', {}, b)),
      h('nav', { class: 'tab', 'aria-label': k.t('nav_label') }, h('ul', {}, NAV.map(([id, rel, key]) => h('li', {}, h('a', { href: k.href(rel), 'aria-current': id === active ? 'page' : null }, k.t(key))))))),
    h('div', { class: 'ends' },
      h('a', { class: 'lang', href: k.href(k.route.rel || '', k.other), hreflang: k.other, lang: k.other }, k.other === 'en' ? 'English' : 'العربية'),
      h('a', { class: 'act', href: k.href('check/'), 'aria-current': active === 'check' ? 'page' : null }, k.t('nav_check'))));
}

// The masthead mosaic: six photographs and four colour tiles butted together. The wide tile moves to the next
// state with every issue, so no state leads the page every week.
function mosaic(k, issueN, { linked = true } = {}) {
  const states = Object.keys(k.B.scope.countries);
  const start = ((issueN || 1) - 1) % states.length;
  const order = states.slice(start).concat(states.slice(0, start));
  const photo = (cc, cls, size) => {
    const p = pictureOf(k, cc);
    const pic = img(k, p, size, { eager: true, alt: k.P(p.alt) });
    return h('div', { class: `cell ph ${cls}` }, linked ? h('a', { href: k.href(`countries/${cc.toLowerCase()}/`), 'aria-label': k.place(cc) }, pic) : pic);
  };
  return h('div', { class: 'mosaic' },
    photo(order[0], 'm-a', 'wide'),
    photo(order[1], 'm-b', 'tile'),
    h('div', { class: 'cell tone amber m-t', 'aria-hidden': 'true' }),
    h('div', { class: 'cell tone navy m-c', 'aria-hidden': 'true' }),
    photo(order[2], 'm-d', 'tile'),
    photo(order[3], 'm-e', 'tile'),
    h('div', { class: 'cell tone led m-f', 'aria-hidden': 'true' }),
    photo(order[4], 'm-g', 'tile'),
    photo(order[5], 'm-h', 'tile'),
    h('div', { class: 'cell tone deep m-i', 'aria-hidden': 'true' }));
}

// A single photograph across the top, for the page of one state.
function band(k, cc) {
  const p = pictureOf(k, cc);
  return h('figure', { class: 'band' }, img(k, p, 'wide', { eager: true }), h('figcaption', {}, k.P(p.caption)));
}

// A strip of the six photographs for the text pages: the same night, smaller.
function strip(k) {
  return h('div', { class: 'strip' }, Object.keys(k.B.scope.countries).map((cc) => h('a', { class: 'cell ph', href: k.href(`countries/${cc.toLowerCase()}/`), 'aria-label': k.place(cc) }, img(k, pictureOf(k, cc), 'tile', { eager: true }))));
}

// The title hung on the axis, in two lines the masthead reveals one after the other.
function title(lines, cls = '') {
  return h('h1', { class: `title ${cls}`.trim() }, lines.filter(Boolean).map((l, i) => [i ? ' ' : null, h('span', { class: 'line' }, h('span', {}, l))]));
}

function cover(k, { lines, standfirst, action, kind = 'home' }) {
  return h('div', { class: `cover ${kind}` },
    title(lines),
    h('div', { class: 'stand' },
      standfirst ? h('p', { class: 'standfirst' }, standfirst) : null,
      action || null));
}

/* ---------- figures, citations and sectors ---------- */

function slip(k, cl, ref) {
  const quote = (lang) => {
    const vars = { pct: percent(ref.v, lang), sector: k.tl(`of_${ref.sector}`, lang), place: k.tl(`in_${ref.place}`, lang) };
    const sentence = k.tl(`cite_${cl.id}`, lang, vars);
    const url = k.abs(issueRel(ref.issue, ref.place), lang) + (ref.sector === 'all' ? '' : `?s=${ref.sector}`) + `#${clauseId(cl.n, ref.sector)}`;
    const name = lang === 'ar' ? k.B.project.name_ar : k.B.project.name_en;
    const [before, after = ''] = tr(k.B.ui.cite_source, lang).split('{url}');
    const vars2 = { name, clause: cl.n, issue: ref.issue, date: dateLong(ref.date, lang) };
    return h('blockquote', { lang, dir: lang === 'ar' ? 'rtl' : 'ltr', 'data-quote': lang },
      h('p', { class: 'q' }, sentence),
      h('p', { class: 'src' }, fill(before, vars2), ltr(url), fill(after, vars2)));
  };
  const order = k.lang === 'ar' ? ['ar', 'en'] : ['en', 'ar'];
  return h('div', { class: 'slip' },
    order.map(quote),
    h('p', { class: 'copies' },
      h('button', { type: 'button', class: 'textbtn', 'data-copy': order[0], hidden: true }, k.t(order[0] === 'ar' ? 'copy_ar' : 'copy_en')),
      h('button', { type: 'button', class: 'textbtn', 'data-copy': order[1], hidden: true }, k.t(order[1] === 'ar' ? 'copy_ar' : 'copy_en')),
      h('span', { class: 'done', 'aria-live': 'polite', 'data-copied': k.t('copied') })));
}

export const clauseId = (n, sector) => (sector === 'all' ? `c${n}` : `c${n}-${sector}`);
export const issueRel = (n, place) => `issues/${n}/${place === 'GCC' ? '' : `${place.toLowerCase()}/`}`;

// One row for every figure on the site: the figure first on the edge the page reads from, what it measures beside
// it, and under that the line with its count or its links. The figure is isolated left to right inside a block that
// keeps the direction of the page, so an Arabic figure stands on the same edge as its words.
function figRow(tag, props, fig, label, detail = null) {
  // The spaces between the parts are not drawn, but a screen reader or a copy reads them, so a count never runs into
  // the figure before it.
  const spaced = (parts) => [parts].flat().filter(Boolean).flatMap((x, i) => (i ? [' ', x] : [x]));
  return h(tag, { ...props, class: `fig-row ${props.class || ''}`.trim() },
    h('span', { class: 'fig v' }, ltr(fig)), ' ',
    h('span', { class: 'fig-label what' }, label),
    detail ? [' ', h('span', { class: 'fig-detail' }, spaced(detail))] : null);
}

function clauseList(k, issue, place, sector) {
  return h('ol', { class: 'clauses' }, CLAUSES.map((cl) => {
    const f = clauseShare(issue.cell(cl.id, place, sector), cl.mode);
    const id = clauseId(cl.n, sector);
    if (!f.measured) return h('li', { id, class: 'none', 'data-rise': '' }, figRow('div', { class: 'row' }, k.t('no_data'), k.t(`row_${cl.id}`)));
    return h('li', { id, 'data-rise': '' },
      h('details', { class: 'cite' },
        figRow('summary', { class: 'row' }, k.pct(f.v), k.t(`row_${cl.id}`), [
          h('span', { class: 'basis' }, k.t('of_count', { pass: k.num(f.count), measured: k.num(f.measured) })),
          h('span', { class: 'cite-w' }, k.t('cite')),
          h('a', { class: 'std-w', href: k.href(`standards/${SLUGS[cl.id]}/`), title: k.P(k.B.checks[cl.id].short) }, k.t('clause_standard')),
        ]),
        slip(k, cl, { issue: issue.n, date: issue.date, place, sector, v: f.v })));
  }));
}

// One panel per sector, all printed; the browser shows one at a time behind a row of tabs, placed in the slot named
// by its id when there is one.
function sectorPanels(k, issue, place, body, slot = null) {
  const sectors = issue.sectors(place);
  return h('div', { class: 'sectors', 'data-tabs': '', 'data-label': k.t('sector_label'), 'data-slot': slot },
    sectors.map((s) => h('section', { class: 'panel', 'data-sector': s, 'aria-label': k.sectorName(s) },
      h('h3', { class: 'panel-h' }, k.sectorName(s)),
      body(s))));
}

// Every section of the site has the same two parts: its heading, with a note and the tabs that change it, held on
// the edge the page reads from; and its body from the axis. A picture that belongs to the section stands under the
// heading on a wide screen and after the body on a phone. On a phone everything hangs from the one margin.
function ledger(k, id, head, body, { note = null, tabs = false, after = null, aside = null, panel = true, cls = '', tag = 'section', label = null } = {}) {
  const classes = ['text-sec', 'ledger', cls, aside ? 'has-aside' : '', panel ? 'panelled' : ''].filter(Boolean).join(' ');
  return h(tag, { class: classes, id, 'aria-labelledby': label ? null : `${id}-h`, 'aria-label': label },
    h('div', { class: 'ledger-head' },
      h('h2', { id: `${id}-h`, class: 'big-h', 'data-rise': '' }, head),
      note ? h('p', { class: 'ledger-note', 'data-rise': '' }, note) : null,
      tabs ? h('div', { class: 'tab-slot', id: `${id}-tabs` }) : null,
      after ? h('p', { class: 'ledger-note', 'data-rise': '' }, after) : null),
    h('div', { class: 'ledger-body' }, body),
    aside ? h('div', { class: 'ledger-aside' }, aside) : null);
}

const allTable = (k, issue, place) => ledger(k, 'all', place === 'GCC' ? k.t('all_table_GCC') : k.t('country_table', { place: k.t(`in_${place}`) }),
  sectorPanels(k, issue, place, (sector) => standardsTable(k, issue, place, sector), 'all-tabs'), { tabs: true, after: k.t('table_how') });

/* ---------- the footer: the repository as the way to reach us ---------- */

function footer(k) {
  const repo = k.B.project.repo;
  const repoText = repo.replace(/^https:\/\/(www\.)?/, '');
  const [owner, name] = repoText.replace(/^github\.com\//, '').split('/');
  const s = k.D.summary;
  // The same two edges as the page: what the project is on the edge it reads from, where to go next from the axis,
  // then the address to write to across both, then the imprint.
  return h('footer', { class: 'foot', id: 'foot' },
    h('div', { class: 'foot-top' },
      h('div', { class: 'notes' },
        h('p', {}, h('b', {}, k.t('foot_note_h'))),
        h('p', {}, k.t('foot_note')),
        h('p', {}, h('a', { href: k.B.project.author_url, rel: 'author' }, h('bdi', { dir: 'ltr' }, k.B.project.author_url.replace('https://', '')))),
        h('p', {}, k.t('foot_weekly')),
        s ? h('p', {}, h('a', { href: k.href(issueRel(s.issue, 'GCC')) }, k.t('hero_issue', { n: s.issue, date: k.date(s.date) }))) : null),
      h('ul', { class: 'links' },
        h('li', {}, h('a', { href: k.href('issues/') }, k.t('nav_issues'))),
        h('li', {}, h('a', { href: k.href('readiness/') }, k.t('nav_readiness'))),
        h('li', {}, h('a', { href: k.href('cis/') }, k.t('cis_title'))),
        h('li', {}, h('a', { href: k.href('film/') }, k.t('film_title'))),
        h('li', {}, h('a', { href: `${k.href('method/')}#data` }, k.t('foot_data'))),
        h('li', {}, h('a', { href: `${k.href('method/')}#cli` }, k.t('foot_tools'))),
        h('li', {}, h('a', { href: repo }, k.t('foot_code'))),
        h('li', {}, h('a', { href: `${k.href('')}#tour` }, k.t('tour_name'))),
        h('li', {}, h('a', { class: 'up', href: '#top' }, k.t('foot_top'))))),
    h('div', { class: 'reach' },
      h('p', { class: 'reach-note' }, k.t('foot_contact_note')),
      h('a', { class: 'reach-line', href: `${repo}/issues`, dir: 'ltr' }, h('span', {}, `github.com/${owner}/`), h('span', {}, name))),
    h('div', { class: 'meta' },
      h('p', { class: 'credits' }, k.t('foot_imprint')),
      h('p', { class: 'by' }, k.t('foot_author', { author: k.P(k.B.project.author) }))));
}

/* ---------- the notice of a first visit, and the tour of the home page ---------- */

function noticeBox(k) {
  const site = k.B.project.author_url;
  return h('dialog', { id: 'notice', class: 'notice', 'aria-labelledby': 'notice-h', 'aria-describedby': 'notice-p' },
    h('div', { class: 'notice-in' },
      h('h2', { id: 'notice-h' }, k.t('foot_note_h')),
      h('p', { id: 'notice-p' }, k.t('foot_note')),
      h('p', {}, h('a', { href: site, rel: 'author' }, h('bdi', { dir: 'ltr' }, site.replace('https://', '')))),
      h('div', { class: 'notice-go' },
        h('button', { type: 'button', class: 'btn', 'data-enter': '', autofocus: true }, k.t('notice_enter')),
        h('a', { class: 'textbtn', href: `${k.href('')}#tour`, 'data-tour': '' }, k.t('notice_tour')))));
}

// Each step names the part of the page it stands beside; a part that is missing drops its step.
function tourBox(k) {
  const steps = [
    ['.top .tab ul', k.t('tour_nav_h'), k.t('tour_nav')],
    ['.lede .statement', k.t('tour_lede_h'), k.t('tour_lede')],
    ['#figures-tabs .tablist', k.t('tour_sector_h'), k.t('tour_sector')],
    ['#figures .clauses > li', k.t('tour_figure_h'), k.t('tour_figure')],
    ['#ready .facts > li', k.t('tour_ready_h'), k.t('tour_ready')],
    ['.field-form .check-form', k.t('tour_check_h'), k.t('tour_check')],
    ['.foot .links', k.t('tour_more_h'), k.t('tour_more')],
  ];
  return h('dialog', { id: 'tour', class: 'tour', 'aria-label': k.t('tour_name'), 'data-count': k.t('tour_count') },
    h('div', { class: 'ring', 'aria-hidden': 'true' }),
    h('div', { class: 'tour-card' },
      h('p', { class: 'tour-n' }),
      h('div', { 'aria-live': 'polite' }, steps.map(([at, head, body]) => h('div', { class: 'tour-step', 'data-at': at, hidden: true }, h('h2', {}, head), h('p', {}, body)))),
      h('div', { class: 'tour-go' },
        h('button', { type: 'button', class: 'btn', 'data-next': k.t('tour_next'), 'data-done': k.t('tour_done') }, k.t('tour_next')),
        h('button', { type: 'button', class: 'textbtn', 'data-back': '' }, k.t('tour_back')),
        h('button', { type: 'button', class: 'textbtn', 'data-end': '' }, k.t('tour_end')))));
}

/* ---------- home ---------- */

function lede(k, issue, place) {
  const g = (id) => clauseShare(issue.cell(id, place, 'all'), CLAUSES.find((c) => c.id === id).mode);
  const live = issue.live(place, 'all');
  const vars = {
    live: k.words(live ?? 0, 'w_live_domain'),
    where: place === 'GCC' ? k.t('where_GCC') : k.t('where_state', { place: k.t(`in_${place}`) }),
    dmarc: k.pct(g('dmarc').v),
    dnssec: k.pct(g('dnssec').v),
  };
  return h('section', { class: 'lede', 'aria-labelledby': 'lede-h' },
    h('h2', { id: 'lede-h', class: 'sr' }, k.t('lede_h')),
    h('p', { class: 'statement', 'data-rise': '' }, rich(k, 'lede', vars, ['live', 'dmarc', 'dnssec'])));
}

// The six figures: the heading, the issue and the sector tabs on the edge the page reads from, the rows from the
// axis, and the photograph under the heading.
function clausesSection(k, issue, place, { photo, detail = false } = {}) {
  const head = place === 'GCC' ? k.t('clauses_h') : k.t('clauses_state_h', { place: k.t(`in_${place}`) });
  const aside = photo ? h('figure', { class: 'aside-photo', 'data-rise': '' }, img(k, photo, 'portrait'), h('figcaption', {}, detail ? k.t('photo_detail') : k.P(photo.caption))) : null;
  // Each sector closes with its own count of domains, so the line under the rows always matches them.
  const source = (s) => {
    const live = issue.live(place, s);
    return live !== null ? h('p', { class: 'source after' }, k.t('source_line', { date: k.date(issue.date), domains: k.words(live, 'w_live_domain') })) : null;
  };
  return ledger(k, 'figures', head,
    sectorPanels(k, issue, place, (s) => [clauseList(k, issue, place, s), source(s)], 'figures-tabs'),
    { note: k.t('issue_full', { n: issue.n, date: k.date(issue.date) }), tabs: true, aside, cls: 'figures' });
}

// What we measure, in the same rows as the figures: the thirteen standards with their four groups under them, the
// suffixes, then the two things the measure never does.
function measureSection(k) {
  const s = k.D.summary;
  const groups = GROUPS.map((g) => h('a', { href: `${k.href('standards/')}#${g}` }, k.P(k.B.groups[g])));
  const p = pictureOf(k, Object.keys(k.B.scope.countries)[((s ? s.issue : 1) + 2) % 6]);
  const sfx = k.B.scope.suffixes;
  return ledger(k, 'measure', k.t('measure_h'), [
    h('ul', { class: 'facts' },
      figRow('li', { 'data-rise': '' }, k.num(CHECKS.length), h('a', { href: k.href('standards/') }, k.t('measure_count')), groups),
      figRow('li', { 'data-rise': '' }, k.num(sfx.length), k.t('measure_suffixes', { states: listed(k, Object.keys(k.B.scope.countries).map((cc) => k.place(cc))), first: sfx[0].suffix, last: sfx[sfx.length - 1].suffix }))),
    h('p', { class: 'lead', 'data-rise': '' }, k.t('measure_outside')),
  ], { aside: h('figure', { class: 'aside-photo', 'data-rise': '' }, img(k, p, 'tile'), h('figcaption', {}, k.P(p.caption))), panel: false, cls: 'measure' });
}

// Agreement is shown rounded down, so 99.95 reads as 99.9 and never as a perfect 100.0.
const agreeShown = (v) => (v === null ? null : Math.floor(v * 10) / 10);

function stairs(k) {
  const s = k.D.summary;
  const g = s.inventory.GCC.all;
  const q = s.quality || {};
  const agree = q.agreement && (q.agreement.same + q.agreement.differ) ? (q.agreement.same / (q.agreement.same + q.agreement.differ)) * 100 : null;
  const steps = [
    ['how_1', 'how_1_note', { names: k.words(g.discovered, 'w_name') }],
    ['how_2', 'how_2_note', { queries: k.words(q.queries || 0, 'w_query'), sites: k.words((q.web || {}).measured || 0, 'w_site') }],
    ['how_3', 'how_3_note', { agree: k.pct(agreeShown(agree)) }],
    ['how_4', 'how_4_note', {}],
  ];
  return h('section', { class: 'stairs', 'aria-labelledby': 'how-1' },
    h('ol', {}, steps.map(([line, note, vars], i) => h('li', { class: `step s${i + 1}`, 'data-rise': '' },
      i === 0 ? h('h2', { id: 'how-1', class: 'step-line' }, k.t(line)) : h('p', { class: 'step-line' }, k.t(line)),
      h('p', { class: 'step-note' }, rich(k, note, vars))))));
}

function checkForm(k, { id = 'd', value = '' } = {}) {
  return h('form', { class: 'check-form', action: k.href('check/'), method: 'get', role: 'search' },
    h('label', { class: 'field', for: `${id}-input` }, h('span', {}, k.t('domain_label')),
      h('input', { id: `${id}-input`, name: 'd', type: 'text', inputmode: 'url', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: 'example.com', dir: 'ltr', value: value || null, required: true })),
    h('button', { class: 'btn', type: 'submit' }, k.t('domain_button')));
}

function fieldSection(k) {
  const states = Object.keys(k.B.scope.countries);
  const n = k.D.summary ? k.D.summary.issue : 1;
  const three = [3, 4, 5].map((i) => states[(n - 1 + i) % states.length]);
  return h('section', { class: 'field-sec', 'aria-labelledby': 'field-h' },
    h('div', { class: 'three' }, three.map((cc) => img(k, pictureOf(k, cc), 'tile'))),
    h('div', { class: 'field-band' },
      h('h2', { id: 'field-h', class: 'field-say', 'data-rise': '' }, k.t('field_title')),
      h('div', { class: 'field-form', 'data-rise': '' }, checkForm(k, { id: 'home' }), h('p', { class: 'small' }, k.t('domain_privacy')))));
}

function viewHome(k) {
  const s = k.D.summary;
  const issue = s ? issueOf(k.D, s.issue) : null;
  const action = h('a', { class: 'btn', href: k.href('check/') }, k.t('hero_action'));
  const standfirst = s ? k.t('standfirst', { n: s.issue, date: k.date(s.date) }) : k.t('pending_body');
  const main = [
    h('div', { class: 'masthead' }, header(k, 'home'), mosaic(k, s ? s.issue : null)),
    cover(k, { lines: [k.t('title_1'), k.t('title_2')], standfirst, action }),
    issue ? lede(k, issue, 'GCC') : h('section', { class: 'lede' }, h('h2', {}, k.t('pending_title'))),
    issue ? clausesSection(k, issue, 'GCC', { photo: pictureOf(k, Object.keys(k.B.scope.countries)[(s.issue + 1) % 6]) }) : null,
    readinessSection(k),
    measureSection(k),
    s ? stairs(k) : null,
    ledger(k, 'watch', k.t('film_title'), [
      h('div', { class: 'film-box' }, filmVideo(k, k.lang)),
      h('p', { class: 'after', 'data-rise': '' }, h('a', { href: k.href('film/') }, k.t('film_more'))),
    ], { note: k.t('film_note'), panel: false, cls: 'watch' }),
    fieldSection(k),
  ];
  return { title: k.t('title_full'), description: k.P(k.B.project.about), main };
}

/* ---------- the six states ---------- */

function textPage(k, active, { lines, standfirst, action, top, side, span = false, numbers = false }, body) {
  // The parts of a section rise one after another: its heading, then its text, then what it holds. A part whose own
  // children already rise one by one is left to them.
  const rises = (n) => Boolean(n && n.kids && n.kids.some((c) => c && c.props && ('data-rise' in c.props || rises(c))));
  const mark = (n) => (n && typeof n === 'object' && n.tag && !rises(n) && !('data-still' in n.props) ? { ...n, props: { ...n.props, 'data-rise': '' } } : n);
  const rise = (n) => (n && n.tag === 'section' ? { ...n, kids: n.kids.map(mark) } : mark(n));
  return [
    h('div', { class: 'masthead slim' }, header(k, active), top || strip(k)),
    cover(k, { lines, standfirst, action, kind: 'page' }),
    h('div', { class: 'text' }, side ? h('aside', { class: numbers ? 'side numbers' : 'side', 'aria-label': side.label }, side.body) : null, h('div', { class: span ? 'body span' : 'body' }, [body].flat().map(rise))),
  ];
}

// The side of a text page: links to the sections of a long page.
function contents(k, items) {
  return { label: k.t('contents_label'), body: h('ol', { class: 'toc' }, items.map(([id, label]) => h('li', {}, h('a', { href: `#${id}` }, label)))) };
}

// Arabic joins with و, and a hair space after it before a Latin word keeps it from reading as a Latin g.
const AND = ' و';

// A list of things in prose, joined the way the language joins them.
export function listed(k, parts) {
  if (k.lang === 'ar') return parts.map((p, i) => (i ? `${AND}${/^[A-Za-z0-9]/.test(p) ? '\u2009' : ''}${p}` : p)).join('');
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts.join('');
}

function sectorParts(k, inv) {
  return listed(k, Object.keys(k.B.scope.sectors).filter((s) => inv[s] && inv[s].live).map((s) => k.t(`part_${s}`, { n: k.num(inv[s].live) })));
}

function viewCountries(k) {
  const states = Object.keys(k.B.scope.countries);
  const list = h('ul', { class: 'states' }, states.map((cc) => {
    const p = pictureOf(k, cc);
    return h('li', { 'data-rise': '' }, h('a', { href: k.href(`countries/${cc.toLowerCase()}/`) },
      img(k, p, 'tile'),
      h('span', { class: 'who' }, k.place(cc)),
      h('span', { class: 'sfx' }, ltr(k.B.scope.suffixes.filter((x) => x.country === cc).map((x) => x.suffix).join(' · ')))));
  }));
  const main = [
    h('div', { class: 'masthead' }, header(k, 'countries'), mosaic(k, k.D.summary ? k.D.summary.issue : null, { linked: true })),
    cover(k, { lines: [k.t('countries_title')], standfirst: k.t('countries_intro'), kind: 'page' }),
    h('div', { class: 'text' }, h('section', { class: 'states-sec', 'aria-label': k.t('countries_title') }, h('p', { class: 'lead' }, k.t('countries_note')), list)),
  ];
  return { title: k.t('countries_title'), description: k.t('countries_intro'), main };
}

function chainList(k, cc) {
  const s = k.D.summary;
  return h('ul', { class: 'chain' }, k.B.scope.suffixes.filter((x) => x.country === cc).map((x) => {
    const on = s ? s.chain[x.suffix] : undefined;
    return h('li', { class: on === true ? 'on' : on === false ? 'off' : 'unknown' },
      h('span', { class: 'sfx' }, ltr(x.suffix)),
      h('span', {}, on === undefined ? k.t('chain_unknown') : k.t(on ? 'chain_on' : 'chain_off', { suffix: x.suffix })));
  }));
}

// A share drawn as a bar, for the eye only: the figure beside it is what is read and cited.
function bar(v) {
  const w = Math.round(Math.max(0, Math.min(100, v)) * 10) / 10;
  return h('svg', { class: 'bar', viewBox: '0 0 100 10', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' },
    h('rect', { class: 'track', width: '100', height: '10' }),
    h('rect', { class: 'fill', width: String(w), height: '10' }));
}

// Every standard for one place and sector, in the row of the figures: the share first, the standard beside it with
// how many passed of how many were measured under its name, and the share drawn as a bar where there is room.
function standardsTable(k, issue, place, sector) {
  return h('table', { class: 'std-table', 'data-rise': '' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'n' }, k.t('table_share')), h('th', { scope: 'col' }, k.t('table_check')), h('td', { class: 'bar-c', 'aria-hidden': 'true' }))),
    GROUPS.map((g) => h('tbody', {},
      h('tr', { class: 'group' }, h('th', { colspan: 3, scope: 'colgroup' }, k.P(k.B.groups[g]))),
      CHECKS.filter((c) => c.group === g).map((c) => {
        const [pass, measured] = issue.cell(c.id, place, sector);
        return h('tr', {},
          h('td', { class: 'n share' }, ltr(measured ? k.pct((pass / measured) * 100) : k.t('no_data'))),
          h('th', { scope: 'row' }, h('a', { href: k.href(`standards/${SLUGS[c.id]}/`) }, k.P(k.B.checks[c.id].short)),
            measured ? h('span', { class: 'basis' }, k.t('of_count', { pass: k.num(pass), measured: k.num(measured) })) : null),
          h('td', { class: 'bar-c' }, measured ? bar((pass / measured) * 100) : null));
      }))));
}

function others(k, cc, rel) {
  return ledger(k, 'others', k.t('others_label'),
    h('ul', { class: 'others-list' }, Object.keys(k.B.scope.countries).filter((x) => x !== cc).map((x) => h('li', { 'data-rise': '' }, h('a', { class: 'cell', href: k.href(rel(x)) }, img(k, pictureOf(k, x), 'tile'), h('span', {}, k.place(x)))))),
    { panel: false, cls: 'others', tag: 'nav', label: k.t('others_label') });
}

function viewCountry(k, cc) {
  const s = k.D.summary;
  const issue = s ? issueOf(k.D, s.issue) : null;
  const inv = s ? s.inventory[cc] : null;
  const standfirst = inv ? k.t('country_lede', { domains: k.words(inv.all.live, 'w_live_domain'), parts: sectorParts(k, inv) }) : k.t('pending_body');
  const main = [
    h('div', { class: 'masthead slim' }, header(k, 'countries'), band(k, cc)),
    cover(k, { lines: [k.place(cc)], standfirst, kind: 'page' }),
    issue ? lede(k, issue, cc) : null,
    issue ? clausesSection(k, issue, cc, { photo: pictureOf(k, cc), detail: true }) : null,
    issue ? allTable(k, issue, cc) : null,
    ledger(k, 'chain', k.t('chain_h'), [
      h('div', { 'data-rise': '' }, chainList(k, cc)),
      inv && inv.all.retired ? h('p', { class: 'after', 'data-rise': '' }, k.t('country_retired', { n: k.num(inv.all.retired) })) : null,
      h('p', { class: 'small soft after', 'data-rise': '' }, k.t('countries_intro')),
    ], { note: k.t('chain_note') }),
    issue ? cisSection(k, cc) : null,
    others(k, cc, (x) => `countries/${x.toLowerCase()}/`),
  ];
  return { title: k.place(cc), description: standfirst, main };
}

/* ---------- the thirteen standards ---------- */

function viewStandards(k) {
  const s = k.D.summary;
  const body = GROUPS.map((g) => h('section', { class: 'group-sec', id: g, 'aria-labelledby': `g-${g}` },
    h('h2', { id: `g-${g}`, class: 'group-h', 'data-rise': '' }, k.P(k.B.groups[g])),
    h('ul', { class: 'std-list' }, CHECKS.filter((c) => c.group === g).map((c) => {
      const cell = s ? s.checks[c.id].GCC.all : null;
      const m = cell ? cell.pass + cell.fail : 0;
      return h('li', { 'data-rise': '' }, figRow('a', { href: k.href(`standards/${SLUGS[c.id]}/`) },
        s ? (m ? k.pct((cell.pass / m) * 100) : k.t('no_data')) : '',
        k.P(k.B.checks[c.id].title),
        k.P(k.B.checks[c.id].question)));
    }))));
  return { title: k.t('standards_title'), description: k.t('standards_intro'), main: textPage(k, 'standards', { lines: [k.t('standards_title')], standfirst: k.t('standards_intro'), span: true }, body) };
}

function markOf(id, level, B) {
  return PASS_LEVELS.has(level) ? 'pass' : NA_LEVELS.has(level) ? 'na' : (B.checks[id].levels || {})[level] || level === 'missing' ? 'fail' : 'unknown';
}
const levelText = (k, id, level) => k.P((k.B.checks[id].levels || {})[level] || k.B.common_levels[level] || { en: level, ar: level });

function viewStandard(k, id) {
  const c = k.B.checks[id];
  const s = k.D.summary;
  const cell = s ? s.checks[id].GCC.all : null;
  const m = cell ? cell.pass + cell.fail : 0;
  const v = m ? (cell.pass / m) * 100 : null;
  const levels = cell ? Object.entries(cell.levels || {}).sort((a, b) => b[1] - a[1]) : [];
  const found = levels.reduce((a, [, n]) => a + n, 0);
  const sectors = s ? ['all', ...Object.keys(k.B.scope.sectors).filter((x) => s.checks[id].GCC[x] && (s.checks[id].GCC[x].pass + s.checks[id].GCC[x].fail))] : [];
  const side = s ? {
    label: k.t('check_gulf'),
    body: [
      h('p', { class: 'side-n' }, v === null ? '' : ltr((Math.round(v * 10) / 10).toFixed(1))),
      h('p', { class: 'side-cap' }, v === null ? k.t('no_data_sentence') : k.t('check_gulf_line')),
      v === null ? null : h('p', { class: 'small soft' }, k.t('basis', { count: k.num(cell.pass), domains: k.words(m, 'w_domain') })),
      sectors.length > 1 ? h('ul', { class: 'side-sectors' }, sectors.filter((x) => x !== 'all').map((x) => {
        const cx = s.checks[id].GCC[x];
        return figRow('li', {}, k.pct((cx.pass / (cx.pass + cx.fail)) * 100), k.sectorName(x));
      })) : null,
      levels.length ? h('section', { class: 'found-sec', 'aria-labelledby': 'found-h' }, h('h2', { id: 'found-h' }, k.t('check_found')),
        h('table', { class: 'found', 'data-rise': '' }, h('tbody', {}, levels.map(([lvl, n]) => h('tr', { class: markOf(id, lvl, k.B) },
          h('td', { class: 'n' }, ltr(k.num(n))),
          h('th', { scope: 'row' }, h('span', { class: 'lv' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), levelText(k, id, lvl))),
          h('td', { class: 'bar-c' }, bar((n / found) * 100))))))) : null,
      h('p', { class: 'small soft source' }, h('a', { href: k.href(issueRel(s.issue, 'GCC')) }, k.t('issue_full', { n: s.issue, date: k.date(s.date) }))),
    ],
  } : null;
  const body = [
    h('p', { class: 'lead question' }, k.P(c.question)),
    h('section', { 'aria-labelledby': 'why-h' }, h('h2', { id: 'why-h' }, k.t('check_why')), h('p', {}, k.P(c.why))),
    h('section', { 'aria-labelledby': 'pass-h' }, h('h2', { id: 'pass-h' }, k.t('check_pass')), h('p', {}, k.P(c.pass))),
    h('section', { 'aria-labelledby': 'fix-h' }, h('h2', { id: 'fix-h' }, k.t('check_fix')), h('ol', { class: 'steps' }, c.fix.map((f) => h('li', {}, k.P(f))))),
    c.example ? h('section', { 'aria-labelledby': 'ex-h' }, h('h2', { id: 'ex-h' }, k.t('check_example')), h('pre', { dir: 'ltr' }, h('code', {}, c.example))) : null,
    h('section', { 'aria-labelledby': 'refs-h' }, h('h2', { id: 'refs-h' }, k.t('check_refs')), h('ul', { class: 'refs' }, c.refs.map((r) => h('li', {}, h('a', { href: r.url, rel: 'noopener' }, r.label))))),
    h('p', { class: 'back' }, h('a', { href: k.href('standards/') }, k.t('standards_back'))),
  ];
  const t = k.P(c.title);
  return { title: t, description: k.P(c.question), main: textPage(k, 'standards', { lines: [k.P(c.short)], standfirst: t, side, numbers: true }, body) };
}

/* ---------- the live check ---------- */

// The check page: the form, a status line and an empty result that site.js fills in. The command line and the MCP
// server are documented on the method page.
function viewCheck(k) {
  const body = [
    h('section', { class: 'live', 'aria-labelledby': 'live-h' },
      h('h2', { id: 'live-h', class: 'sr' }, k.t('domain_title')),
      checkForm(k, { id: 'check' }),
      h('p', { class: 'status', role: 'status', 'aria-live': 'polite', id: 'status' }),
      h('p', { class: 'small' }, k.t('domain_privacy')),
      h('div', { class: 'result', id: 'result' })),
  ];
  return { title: k.t('domain_title'), description: k.t('domain_intro'), main: textPage(k, 'check', { lines: [k.t('domain_title')], standfirst: k.t('domain_intro') }, body) };
}

// The answer for one domain, rendered in the browser: each standard, what was found, and the Gulf beside it. Email and
// DNS come from the browser and the website from the check server. Until the server answers, or if it cannot, its
// seven standards are held back behind a single line that says what is happening.
export function checkResult(k, domain, results, web = { state: 'done' }) {
  const measured = Object.values(results).filter((x) => x.state === 'pass' || x.state === 'fail');
  const passed = measured.filter((x) => x.state === 'pass').length;
  const s = k.D.summary;
  const gulf = (id) => { const c = s ? s.checks[id].GCC.all : null; const m = c ? c.pass + c.fail : 0; return m ? k.t('result_gulf', { pct: k.pct((c.pass / m) * 100) }) : ''; };
  const shown = (c) => results[c.id].level !== 'not-measured';
  const waiting = CHECKS.some((c) => !shown(c));
  return frag(
    h('h2', { class: 'res-h' }, ltr(domain)),
    h('p', { class: 'lead' }, k.t('domain_summary', { pass: k.num(passed), checks: k.words(measured.length, 'w_check') })),
    web.state === 'done' && web.site ? h('p', { class: 'small soft' }, rich(k, 'domain_web_site', { site: ltr(web.site) }, [])) : null,
    GROUPS.filter((g) => CHECKS.some((c) => c.group === g && shown(c))).map((g) => h('section', { class: 'res-group' },
      h('h3', {}, k.P(k.B.groups[g])),
      h('ul', { class: 'res' }, CHECKS.filter((c) => c.group === g && shown(c)).map((c) => {
        const r = results[c.id];
        return h('li', { class: r.state },
          h('span', { class: 'dot', 'aria-hidden': 'true' }),
          h('a', { class: 'what', href: k.href(`standards/${SLUGS[c.id]}/`) }, k.P(k.B.checks[c.id].short)),
          h('span', { class: 'lvl' }, `${k.t(`state_${r.state}`)} · ${levelText(k, c.id, r.level)}`),
          r.state === 'pass' || r.state === 'fail' ? h('span', { class: 'gulf' }, gulf(c.id)) : null);
      })))),
    waiting ? h('section', { class: 'res-group', 'aria-labelledby': 'res-web-h' },
      h('h3', { id: 'res-web-h' }, k.t('domain_web_h')),
      h('p', { class: web.state === 'running' ? 'soft' : null }, k.t(`domain_web_${web.state === 'done' ? 'error' : web.state}`))) : null);
}

/* ---------- method and data ---------- */

function viewMethod(k) {
  const s = k.D.summary;
  const paras = (key) => k.B.ui[key].map((x) => h('p', {}, tr(x, k.lang)));
  const sec = (id, key, ...kids) => h('section', { id, 'aria-labelledby': `${id}-h` }, h('h2', { id: `${id}-h` }, k.t(key)), ...kids);
  const repo = (k.B.project.repo.match(/github\.com\/([^/]+\/[^/#?]+)/) || [])[1];
  // The suffixes of each state on one line, each marked by whether DNSSEC can reach the domains under it.
  const legend = s ? h('p', { class: 'small soft legend' }, h('span', { class: 'pass' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), ' ', k.t('chain_yes')), h('span', { class: 'fail' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), ' ', k.t('chain_no'))) : null;
  const suffixes = h('ul', { class: 'sfx-groups' }, Object.keys(k.B.scope.countries).map((cc) => h('li', {},
    h('span', { class: 'who' }, k.place(cc)),
    h('ul', { class: 'sfx' }, k.B.scope.suffixes.filter((x) => x.country === cc).map((x) => {
      const on = s ? s.chain[x.suffix] : undefined;
      return h('li', { class: on === true ? 'pass' : on === false ? 'fail' : 'unknown' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), h('bdi', {}, x.suffix), h('span', { class: 'soft' }, k.P(k.B.scope.sectors[x.sector])), h('span', { class: 'sr' }, on === undefined ? '' : k.t(on ? 'chain_yes' : 'chain_no')));
    })))));
  const q = s ? s.quality : null;
  const agree = q && (q.agreement.same + q.agreement.differ) ? (q.agreement.same / (q.agreement.same + q.agreement.differ)) * 100 : null;
  const dl = [['dl_latest_csv', '/data/open/latest.csv'], ['dl_history_csv', '/data/open/history.csv'], ['dl_summary_json', '/data/summary.json'], ['dl_history_json', '/data/history.json'], ['dl_cis_csv', '/data/open/cis.csv'], ...(k.D.readiness ? [['dl_readiness_csv', '/data/open/readiness.csv'], ['dl_readiness_json', '/data/readiness.json']] : [])];
  const mcp = JSON.stringify({ mcpServers: { [k.B.project.slug]: { command: 'npx', args: ['-y', `github:${repo}`, 'mcp'] } } }, null, 2);
  const body = [
    sec('scope', 'm_scope_h', paras('m_scope'), h('h3', {}, k.t('m_suffixes')), legend, suffixes),
    sec('sources', 'm_sources_h', paras('m_sources')),
    sec('how', 'm_how_h', paras('m_how')),
    sec('publish', 'm_publish_h', paras('m_publish')),
    sec('limits', 'm_limits_h', paras('m_limits')),
    q ? sec('quality', 'm_quality_h',
      h('p', {}, k.t('q_agree', { pct: k.pct(agreeShown(agree)) })),
      h('p', {}, k.t('q_unreachable', { n: k.num(q.web.unreachable) })),
      q.seconds ? h('p', {}, k.t('q_runtime', { minutes: k.words(Math.max(1, Math.round(q.seconds / 60)), 'w_minute'), queries: k.words(q.queries || 0, 'w_query') })) : null) : null,
    sec('data', 'm_data_h', paras('m_data'), s ? h('ul', { class: 'downloads' }, dl.map(([key, url]) => h('li', {}, h('a', { href: url, download: '' }, k.t(key))))) : null),
    sec('cite', 'm_cite_h', paras('m_cite'), s ? citeBlock(k, issueOf(k.D, s.issue)) : null),
    sec('cli', 'm_cli_h', paras('m_cli'), h('pre', { dir: 'ltr' }, h('code', {}, `npx -y github:${repo} check example.com\nnpx -y github:${repo} check example.com --lang ar --json`)), h('pre', { dir: 'ltr' }, h('code', {}, mcp))),
    sec('code', 'm_code_h', paras('m_code'), h('p', {}, h('a', { href: k.B.project.repo }, ltr(k.B.project.repo.replace(/^https:\/\//, ''))))),
    sec('credits', 'm_credits_h', paras('m_credits'), h('ul', { class: 'credits-list' }, k.pictures.map((p) => h('li', {}, k.P(p.credit), ' ', h('a', { href: `https://commons.wikimedia.org/w/index.php?curid=${p.commons}` }, k.t('credit_source')))))),
  ];
  const toc = [['scope', 'm_scope_h'], ['sources', 'm_sources_h'], ['how', 'm_how_h'], ['publish', 'm_publish_h'], ['limits', 'm_limits_h'], q ? ['quality', 'm_quality_h'] : null, ['data', 'm_data_h'], ['cite', 'm_cite_h'], ['cli', 'm_cli_h'], ['code', 'm_code_h'], ['credits', 'm_credits_h']].filter(Boolean).map(([id, key]) => [id, k.t(key)]);
  return { title: k.t('method_title'), description: tr(k.B.ui.m_scope[0], k.lang), main: textPage(k, 'method', { lines: [k.t('method_title')], standfirst: k.t('method_intro'), side: contents(k, toc) }, body) };
}

/* ---------- issues ---------- */

// How to cite one issue: the reference in Arabic and in English, and a BibTeX entry.
export function citation(k, issue, lang) {
  const year = issue.date.slice(0, 4);
  const author = tr(k.B.project.author, lang);
  const name = lang === 'ar' ? k.B.project.name_ar : k.B.project.name_en;
  return k.tl('cite_issue', lang, { author, year, name, n: issue.n, date: dateLong(issue.date, lang), url: k.abs(issueRel(issue.n, 'GCC'), lang) });
}

export function bibtex(k, issue) {
  const [last, ...first] = k.B.project.author.en.split(' ').reverse();
  return [
    `@misc{${k.B.project.slug}-issue-${issue.n},`,
    `  author = {${last}, ${first.reverse().join(' ')}},`,
    `  title = {${k.B.project.name_en}, issue ${issue.n}},`,
    `  year = {${issue.date.slice(0, 4)}},`,
    `  date = {${issue.date}},`,
    `  url = {${k.abs(issueRel(issue.n, 'GCC'), 'en')}},`,
    `  note = {${tr(k.B.project.about, 'en').replace(/\.$/, '')}}`,
    '}',
  ].join('\n');
}

function citeBlock(k, issue) {
  const order = k.lang === 'ar' ? ['ar', 'en'] : ['en', 'ar'];
  const quote = (lang) => {
    const url = k.abs(issueRel(issue.n, 'GCC'), lang);
    const [before, after = ''] = citation(k, issue, lang).split(url);
    return h('blockquote', { lang, dir: lang === 'ar' ? 'rtl' : 'ltr', 'data-quote': lang }, h('p', {}, before, ltr(url), after));
  };
  return h('div', { class: 'cite-issue' },
    order.map(quote),
    h('pre', { dir: 'ltr', 'data-quote': 'bib' }, h('code', {}, bibtex(k, issue))),
    h('p', { class: 'copies' },
      order.map((lang) => h('button', { type: 'button', class: 'textbtn', 'data-copy': lang, hidden: true }, k.t(lang === 'ar' ? 'copy_ar' : 'copy_en'))),
      h('button', { type: 'button', class: 'textbtn', 'data-copy': 'bib', hidden: true }, k.t('copy_bib')),
      h('span', { class: 'done', 'aria-live': 'polite', 'data-copied': k.t('copied') })));
}

function viewIssues(k) {
  const n = issueCount(k.D);
  const rows = [];
  for (let i = n; i >= 1; i -= 1) {
    const is = issueOf(k.D, i);
    const live = is.live('GCC', 'all');
    rows.push(h('li', { 'data-rise': '' }, h('a', { href: k.href(issueRel(i, 'GCC')) },
      h('span', { class: 'n' }, k.t('issue', { n: i })),
      i === n ? h('span', { class: 'latest' }, k.t('latest_word')) : null,
      h('span', { class: 'd' }, k.date(is.date), live !== null ? [' · ', h('span', { class: 'l' }, k.words(live, 'w_live_domain'))] : null))));
  }
  const body = [h('ol', { class: 'issues' }, rows), h('p', {}, h('a', { href: `${k.B.project.repo}/releases` }, k.t('issues_releases')))];
  return { title: k.t('issues_title'), description: k.t('issues_intro'), main: textPage(k, 'issues', { lines: [k.t('issues_title')], standfirst: k.t('issues_intro') }, body) };
}

function viewIssue(k, n, place) {
  const issue = issueOf(k.D, n);
  const latest = issueCount(k.D);
  const states = Object.keys(k.B.scope.countries);
  const places = h('nav', { class: 'places', 'aria-label': k.t('issue_places') }, h('ul', {}, ['GCC', ...states].map((p) => h('li', {}, h('a', { href: k.href(issueRel(n, p)), 'aria-current': p === place ? 'page' : null }, k.place(p))))));
  const live = issue.live(place, 'all');
  const standfirst = place === 'GCC' && live !== null ? k.t('issue_standfirst', { date: k.date(issue.date), live: k.words(live, 'w_live_domain') }) : k.t('issue_standfirst_state', { date: k.date(issue.date), place: k.t(`in_${place}`) });
  const body = [
    n < latest ? h('p', { class: 'past', role: 'note', 'data-rise': '' }, k.t('stats_past', { n, date: k.date(issue.date), latest }), ' ', h('a', { href: k.href(issueRel(latest, place)) }, k.t('stats_latest'))) : null,
    { ...places, props: { ...places.props, 'data-rise': '' } },
  ];
  const lines = [k.t('issue', { n }), place === 'GCC' ? null : k.place(place)];
  const main = [
    h('div', { class: 'masthead slim' }, header(k, 'issues'), place === 'GCC' ? strip(k) : band(k, place)),
    cover(k, { lines, standfirst, kind: 'page' }),
    h('div', { class: 'text' }, body),
    clausesSection(k, issue, place, { photo: pictureOf(k, place === 'GCC' ? states[(n + 1) % states.length] : place), detail: place !== 'GCC' }),
    allTable(k, issue, place),
    ledger(k, 'cite', k.t('cite_issue_h'), [
      h('div', { 'data-rise': '' }, citeBlock(k, issue)),
      h('ul', { class: 'downloads after', 'data-rise': '' },
        h('li', {}, h('a', { href: `${k.B.project.repo}/releases/tag/issue-${n}` }, k.t('issue_release', { n }))),
        issue.latest ? h('li', {}, h('a', { href: '/data/open/latest.csv', download: '' }, k.t('dl_latest_csv'))) : null,
        h('li', {}, h('a', { href: '/data/open/history.csv', download: '' }, k.t('dl_history_csv')))),
    ], { panel: false, cls: 'cite-sec' }),
    place === 'GCC' ? null : others(k, place, (x) => issueRel(n, x)),
  ];
  const title = place === 'GCC' ? k.t('issue_full', { n, date: k.date(issue.date) }) : `${k.t('issue', { n })} · ${k.place(place)}`;
  return { title, description: standfirst, main };
}

/* ---------- readiness: what the sites announce, held against the exploited vulnerabilities and the support cycles ---------- */

export const readinessRel = (place) => `readiness/${place === 'GCC' ? '' : `${place.toLowerCase()}/`}`;
export const kevRel = (cve) => `readiness/${cve.toLowerCase()}/`;
export const REPORT_REL = 'readiness/report/';
export const reportPdf = (lang) => `/${REPORT_REL}gbaseline-readiness-${lang}.pdf`;

// The vulnerabilities the Gulf can be measured against: each has a page of its own that can be cited.
export function kevMeasured(D) {
  const R = D && D.readiness;
  if (!R) return [];
  return R.kev.filter((e) => { const x = R.places.GCC.kev[e.cve]; return x && x.announced; });
}

// The exposure of a place to one catalogued vulnerability: of the sites announcing a version of its product, the
// share announcing an affected one. Null when no site announces a version, so nothing is read into silence.
const exposureOf = (p, cve) => {
  const x = p && p.kev && p.kev[cve];
  return x && x.announced ? { share: (x.exposed / x.announced) * 100, exposed: x.exposed, announced: x.announced } : null;
};

// The first time a vulnerability's exposure was measured before this census, for the Gulf, so a row can say how far
// the share has moved since.
function firstExposure(R, cve) {
  for (const e of R.history || []) {
    if (e.date >= R.date) continue;
    const x = e.kev && e.kev[cve];
    if (x && x[1]) return { date: e.date, share: (x[0] / x[1]) * 100 };
  }
  return null;
}

// The link to the maker's own advisory among the catalogue's notes, when it gives one.
const vendorNote = (e) => (e.notes || []).find((u) => !/nvd\.nist\.gov|cisa\.gov/.test(u)) || null;

const productName = (k, id) => ltr(k.P(PRODUCTS[id] || { en: id, ar: id }));
const cveId = (cve) => h('bdi', { class: 'cve', dir: 'ltr' }, cve);
const basis = (text) => h('span', { class: 'basis' }, text);

// Parts listed in prose, as vnodes: the way the language joins them, with each part kept whole.
function listedNodes(k, parts) {
  if (k.lang === 'ar') return parts.flatMap((p, i) => (i ? [`${AND}\u2009`, p] : [p]));
  return parts.flatMap((p, i) => (i === 0 ? [p] : i === parts.length - 1 ? [' and ', p] : [', ', p]));
}

// Every exploited vulnerability followed, newest first: the exposure of the place to it, the product and the entry,
// then its count, when it was catalogued, where it moved from and the three places to read more.
function kevList(k, R, place) {
  const p = R.places[place];
  if (!R.kev.length) return h('p', { class: 'lead', 'data-rise': '' }, k.t('kev_none'));
  // The entries no site can be held against (no site announces a full version of their software) are named in
  // one line after the rows, so the list holds only what was measured.
  const measured = R.kev.filter((e) => { const x = exposureOf(p, e.cve); return x && x.exposed; });
  const clear = R.kev.filter((e) => { const x = exposureOf(p, e.cve); return x && !x.exposed; });
  const silent = R.kev.filter((e) => !exposureOf(p, e.cve));
  const silentLine = silent.length ? h('p', { class: 'after small soft', 'data-rise': '' }, rich(k, 'kev_silent', { n: k.num(silent.length), products: listedNodes(k, [...new Set(silent.map((e) => e.product))].map((id) => productName(k, id))) }, [])) : null;
  // Measured, and no site announcing an affected version: named in one compact list, each leading to its page.
  const clearList = clear.length ? h('div', { class: 'kev-clear', 'data-rise': '' },
    h('h3', { class: 'sub-h' }, k.t('kev_clear_h', { n: k.num(clear.length) })),
    h('ul', {}, clear.map((e) => { const x = exposureOf(p, e.cve); return h('li', {}, h('a', { href: k.href(kevRel(e.cve)) }, productName(k, e.product), ' ', cveId(e.cve)), ' ', h('span', { class: 'soft' }, k.t('kev_clear_of', { announced: k.num(x.announced) }))); }))) : null;
  if (!measured.length) return [clearList || h('p', { class: 'lead', 'data-rise': '' }, k.t('kev_none_announce')), silentLine];
  return [h('ol', { class: 'rows kev-list' }, measured.map((e) => {
    const x = exposureOf(p, e.cve);
    const was = place === 'GCC' ? firstExposure(R, e.cve) : null;
    const vendor = vendorNote(e);
    return figRow('li', { id: e.cve.toLowerCase(), 'data-rise': '' }, k.pct(x.share),
      h('a', { href: k.href(kevRel(e.cve)) }, productName(k, e.product), ' ', cveId(e.cve)),
      [
        h('span', { class: 'kev-name', dir: 'ltr', lang: 'en' }, e.name),
        basis(k.t('kev_row_basis', { exposed: k.num(x.exposed), announced: k.num(x.announced) })),
        was ? h('span', {}, k.t('kev_was', { pct: k.pct(was.share), date: k.date(was.date) })) : null,
        h('span', {}, k.t('kev_added', { date: k.date(e.added) })),
        e.ransomware === 'Known' ? h('span', { class: 'flag' }, k.t('kev_ransomware')) : null,
        h('a', { href: `https://www.cisa.gov/known-exploited-vulnerabilities-catalog?search_api_fulltext=${encodeURIComponent(e.cve)}`, rel: 'noopener' }, k.t('kev_src_cisa')),
        h('a', { href: `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(e.cve)}`, rel: 'noopener' }, k.t('kev_src_nvd')),
        vendor ? h('a', { href: vendor, rel: 'noopener' }, k.t('kev_src_vendor')) : null,
      ]);
  })), clearList, silentLine];
}

// The products whose makers publish support cycles, most announced first: the share of their announcing sites on a
// version past its support, the count under it and the cycles seen most.
function eolItems(p) {
  return Object.entries(p.products).filter(([id, x]) => PRODUCTS[id] && (PRODUCTS[id].eol || PRODUCTS[id].cycles) && x.versioned).sort((a, b) => b[1].versioned - a[1].versioned || b[1].eol - a[1].eol);
}

function eolList(k, p) {
  const items = eolItems(p);
  if (!items.length) return h('p', { class: 'lead', 'data-rise': '' }, k.t('eol_none'));
  return h('ul', { class: 'rows eol-list' }, items.map(([id, x]) => {
    const cycles = Object.entries(x.cycles || {}).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1)).slice(0, 3).map(([c]) => ltr(c));
    return figRow('li', { 'data-rise': '' }, k.pct((x.eol / x.versioned) * 100), productName(k, id), [
      basis(k.t('eol_row_basis', { eol: k.num(x.eol), versioned: k.num(x.versioned) })),
      cycles.length ? h('span', {}, rich(k, 'eol_cycles', { cycles: listedNodes(k, cycles) }, [])) : null,
    ]);
  }));
}

// What the first pages announce: four shares of the sites read, then the products announced most.
function announceList(k, p) {
  const a = p.announce;
  const row = (key, n) => figRow('li', { 'data-rise': '' }, k.pct(p.sites ? (n / p.sites) * 100 : null), k.t(key), [basis(k.t('announce_of', { n: k.num(n), sites: k.num(p.sites) }))]);
  return h('ul', { class: 'rows announce-list' }, row('announce_server', a.server), row('announce_version', a.version), row('announce_cms', a.cms), row('announce_front', a.front));
}

function productList(k, p) {
  const items = Object.entries(p.products).sort((a, b) => b[1].sites - a[1].sites || b[1].versioned - a[1].versioned).slice(0, 8);
  if (!items.length) return h('p', { class: 'lead', 'data-rise': '' }, k.t('eol_none'));
  return h('ul', { class: 'rows product-list' }, items.map(([id, x]) => figRow('li', { 'data-rise': '' }, k.pct(p.sites ? (x.sites / p.sites) * 100 : null), productName(k, id), [basis(k.t('products_row', { sites: k.words(x.sites, 'w_site'), versioned: k.num(x.versioned) }))])));
}

// The three publishers the index measures against, each with the day it was last read.
function sourcesList(k, R) {
  const src = (R && R.sources) || {};
  const read = (s) => (s && s.fetched ? k.t('src_read', { date: k.date(String(s.fetched).slice(0, 10)) }) : null);
  const items = [
    ['src_kev', 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog', src.kev],
    ['src_nvd', 'https://nvd.nist.gov/vuln', src.nvd],
    ['src_eol', 'https://endoflife.date/', src.eol],
  ];
  return h('ul', { class: 'refs sources' }, items.map(([key, url, s]) => h('li', { 'data-rise': '' }, h('a', { href: url, rel: 'noopener' }, k.t(key)), read(s) ? [' ', h('span', { class: 'small soft' }, read(s))] : null)));
}

function howSection(k, R) {
  return ledger(k, 'how', k.t('readiness_how_h'), [
    k.B.ui.readiness_how.map((x) => h('p', { class: 'how-p', 'data-rise': '' }, tr(x, k.lang))),
    h('h3', { class: 'sub-h', 'data-rise': '' }, k.t('readiness_sources_h')),
    sourcesList(k, R),
    h('h3', { class: 'sub-h', 'data-rise': '' }, k.t('readiness_follow_h')),
    h('p', { class: 'how-p', 'data-rise': '' }, k.t('readiness_follow')),
    h('ul', { class: 'refs', 'data-rise': '' },
      h('li', {}, h('a', { href: `${k.B.project.repo}/issues?q=label%3Areadiness-alert`, rel: 'noopener' }, k.t('readiness_follow_issues'))),
      h('li', {}, h('a', { href: k.href('readiness/feed.xml') }, k.t('readiness_feed_note')))),
  ], { panel: false, cls: 'how' });
}

const measuredLine = (k, R, place) => k.t('readiness_measured', { date: k.date(R.date), place: k.t(`in_${place}`), sites: k.words(R.places[place].sites, 'w_site') });

// The readiness page of the Gulf or of one state: the places, the census in one sentence, then the exploited
// vulnerabilities, the software past its support, what the sites announce and how it is measured. Before the first
// census the page says so and keeps the method.
function viewReadiness(k, place) {
  const R = k.D.readiness;
  const states = Object.keys(k.B.scope.countries);
  const p = R ? R.places[place] : null;
  const places = h('nav', { class: 'places', 'aria-label': k.t('issue_places'), 'data-rise': '' }, h('ul', {}, ['GCC', ...states].map((x) => h('li', {}, h('a', { href: k.href(readinessRel(x)), 'aria-current': x === place ? 'page' : null }, k.place(x))))));
  const measured = p ? measuredLine(k, R, place) : null;
  const standfirst = k.t('readiness_intro');
  const lines = place === 'GCC' ? [k.t('readiness_title')] : [k.t('readiness_title'), k.place(place)];
  const photo = pictureOf(k, place === 'GCC' ? states[(R ? R.history.length : 0) % states.length] : place);
  const main = [
    h('div', { class: 'masthead slim' }, header(k, 'readiness'), place === 'GCC' ? strip(k) : band(k, place)),
    cover(k, { lines, standfirst, kind: 'page' }),
    h('div', { class: 'text places-only' }, h('div', { class: 'body span' }, places)),
    h('section', { class: 'lede', 'aria-labelledby': 'census-h' },
      h('h2', { id: 'census-h', class: 'sr' }, k.t('readiness_title')),
      h('p', { class: 'statement', 'data-rise': '' }, p ? rich(k, 'readiness_measured', { date: k.date(R.date), place: k.t(`in_${place}`), sites: k.words(p.sites, 'w_site') }, ['sites']) : k.t('readiness_pending'))),
    R ? ledger(k, 'kev', k.t('kev_h'), [
      kevList(k, R, place),
      R.unmatched && R.unmatched.length ? h('p', { class: 'after small soft', 'data-rise': '' }, k.t('kev_unmatched', { n: k.num(R.unmatched.length) })) : null,
    ], { note: k.t('kev_note'), cls: 'kev' }) : null,
    R ? ledger(k, 'eol', k.t('eol_h'), eolList(k, p), { note: k.t('eol_note'), cls: 'eol' }) : null,
    R ? ledger(k, 'announce', k.t('announce_h'), announceList(k, p), {
      note: k.t('announce_note'), cls: 'announce',
      aside: h('figure', { class: 'aside-photo', 'data-rise': '' }, img(k, photo, 'portrait'), h('figcaption', {}, place === 'GCC' ? k.P(photo.caption) : k.t('photo_detail'))),
    }) : null,
    R ? ledger(k, 'products', k.t('products_h'), productList(k, p), { cls: 'products' }) : null,
    howSection(k, R),
    place === 'GCC' ? null : others(k, place, (x) => readinessRel(x)),
  ];
  const title = place === 'GCC' ? k.t('readiness_title') : k.t('readiness_state_title', { place: k.t(`in_${place}`) });
  return { title, description: place === 'GCC' ? standfirst : `${standfirst} ${measured || k.t('readiness_pending')}`, main };
}

// A range NVD gives, written the way it is read: 2.4.0 ≤ v < 2.4.60, or = 6.0 for one version.
export function rangeText(r) {
  if (r.exact) return `v = ${r.exact}`;
  const lo = r.start ? `${r.start} ${r.startIncluded === false ? '<' : '≤'} ` : '';
  const hi = r.end ? ` ${r.endIncluded ? '≤' : '<'} ${r.end}` : '';
  return `${lo}v${hi}`;
}

// The citation of one vulnerability's exposure in both languages, the page's language first.
function kevCite(k, R, e, x) {
  const order = k.lang === 'ar' ? ['ar', 'en'] : ['en', 'ar'];
  const quote = (lang) => {
    const product = tr(PRODUCTS[e.product] || { en: e.product, ar: e.product }, lang);
    const url = k.abs(kevRel(e.cve), lang);
    const name = lang === 'ar' ? k.B.project.name_ar : k.B.project.name_en;
    const [before, after = ''] = tr(k.B.ui.kev_cite_src, lang).split('{url}');
    const vars = { name, date: dateLong(R.date, lang) };
    return h('blockquote', { lang, dir: lang === 'ar' ? 'rtl' : 'ltr', 'data-quote': lang },
      h('p', {}, k.tl('kev_cite', lang, { pct: percent(x.share, lang), place: k.tl('in_GCC', lang), product, cve: e.cve })),
      h('p', {}, fill(before, vars), ltr(url), fill(after, vars)));
  };
  return h('div', { class: 'cite-issue' },
    order.map(quote),
    h('p', { class: 'copies' },
      order.map((lang) => h('button', { type: 'button', class: 'textbtn', 'data-copy': lang, hidden: true }, k.t(lang === 'ar' ? 'copy_ar' : 'copy_en'))),
      h('span', { class: 'done', 'aria-live': 'polite', 'data-copied': k.t('copied') })));
}

// The page of one exploited vulnerability: the Gulf's exposure, the way to each state, the series, the affected
// versions with the fix, the citation and the sources. Every figure is the Gulf's; a state's is on its own page.
function viewKev(k, cve) {
  const R = k.D.readiness;
  const e = R.kev.find((x) => x.cve === cve);
  const x = exposureOf(R.places.GCC, cve);
  const product = k.P(PRODUCTS[e.product] || { en: e.product, ar: e.product });
  const states = Object.keys(k.B.scope.countries);
  const standfirst = k.t('kev_page_intro', { date: k.date(e.added), product });
  const series = (R.history || []).filter((h0) => h0.kev && h0.kev[cve] && h0.kev[cve][1]).slice().reverse();
  const vendor = vendorNote(e);
  const main = [
    h('div', { class: 'masthead slim' }, header(k, 'readiness'), strip(k)),
    cover(k, { lines: [e.cve, product], standfirst, kind: 'page kev-cover' }),
    ledger(k, 'exposure', k.t('kev_exposure_h'), [
      h('ul', { class: 'facts' }, figRow('li', { 'data-rise': '' }, k.pct(x.share), k.t('kev_exposure_label', { product }), [
        basis(k.t('kev_row_basis', { exposed: k.num(x.exposed), announced: k.num(x.announced) })),
        h('span', {}, measuredLine(k, R, 'GCC')),
      ])),
      h('p', { class: 'kev-name big', dir: 'ltr', lang: 'en', 'data-rise': '' }, e.name),
      e.description ? h('p', { class: 'small soft', dir: 'ltr', lang: 'en', 'data-rise': '' }, e.description) : null,
      e.ransomware === 'Known' ? h('p', { 'data-rise': '' }, h('span', { class: 'flag' }, k.t('kev_ransomware'))) : null,
      h('nav', { class: 'places after', 'aria-label': k.t('readiness_places'), 'data-rise': '' }, h('ul', {}, states.map((c) => h('li', {}, h('a', { href: `${k.href(readinessRel(c))}#${cve.toLowerCase()}` }, k.place(c)))))),
      h('p', { class: 'after small soft', 'data-rise': '' }, k.t('kev_states_note')),
    ], { note: k.t('kev_added', { date: k.date(e.added) }), panel: false, cls: 'kev-exposure' }),
    ledger(k, 'series', k.t('kev_series_h'), h('ol', { class: 'rows series-list' }, series.map((s0) => {
      const [ex, an] = s0.kev[cve];
      return figRow('li', { 'data-rise': '' }, k.pct((ex / an) * 100), k.date(s0.date), [basis(k.t('kev_row_basis', { exposed: k.num(ex), announced: k.num(an) }))]);
    })), { note: k.t('kev_series_note'), cls: 'series' }),
    ledger(k, 'versions', k.t('kev_versions_h'), [
      h('ul', { class: 'ranges', 'data-rise': '' }, e.ranges.map((r) => h('li', {}, h('span', { class: 'r-product' }, productName(k, r.product)), ' ', h('bdi', { dir: 'ltr', class: 'r-range' }, rangeText(r))))),
      h('p', { class: 'after', 'data-rise': '' }, k.t('kev_fix', { product })),
      e.due ? h('p', { class: 'after small soft', 'data-rise': '' }, k.t('kev_due', { date: k.date(e.due) })) : null,
    ], { note: k.t('kev_versions_note'), panel: false, cls: 'versions' }),
    ledger(k, 'cite', k.t('kev_cite_h'), h('div', { 'data-rise': '' }, kevCite(k, R, e, x)), { panel: false, cls: 'cite-sec' }),
    ledger(k, 'read', k.t('kev_sources_h'), h('ul', { class: 'refs' },
      h('li', {}, h('a', { href: `https://www.cisa.gov/known-exploited-vulnerabilities-catalog?search_api_fulltext=${encodeURIComponent(cve)}`, rel: 'noopener' }, k.t('src_kev'))),
      h('li', {}, h('a', { href: `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(cve)}`, rel: 'noopener' }, k.t('src_nvd'))),
      vendor ? h('li', {}, h('a', { href: vendor, rel: 'noopener' }, k.t('kev_src_vendor'))) : null,
      h('li', {}, h('a', { href: k.href('readiness/') }, k.t('readiness_back'))),
      h('li', {}, h('a', { href: k.href('readiness/feed.xml') }, k.t('readiness_feed_note')))), { panel: false, cls: 'read' }),
  ];
  return { title: `${e.cve} · ${product}`, description: `${standfirst} ${k.t('kev_cite', { pct: k.pct(x.share), place: k.t('in_GCC'), product, cve })}.`, main };
}

/* ---------- the CIS Controls: what can be seen from outside for each safeguard ---------- */

// The evidence for one safeguard in one place: each check it rests on with its share of domains passing, and each
// figure of the readiness index with its share of sites meeting it. Every share reads the same way: what meets it.
function cisEvidenceRow(k, place, x) {
  if (x.kind === 'check') {
    return figRow('li', { 'data-rise': '' }, x.of ? k.pct(x.share) : k.t('no_data'),
      h('a', { href: k.href(`standards/${SLUGS[x.id]}/`) }, k.P(k.B.checks[x.id].short)),
      x.of ? [basis(k.t('of_count', { pass: k.num(x.pass), measured: k.num(x.of) }))] : null);
  }
  const label = h('a', { href: k.href(readinessRel(place)) }, k.t(`cis_ev_${x.id}`));
  if (x.pending) return figRow('li', { 'data-rise': '' }, k.t('no_data'), label, [basis(k.t('cis_pending'))]);
  return figRow('li', { 'data-rise': '' }, x.of ? k.pct(x.share) : k.t('no_data'), label,
    x.of ? [basis(k.t('cis_ev_sites', { pass: k.num(x.pass), sites: k.words(x.of, 'w_site') }))] : null);
}

function cisList(k, place) {
  const C = k.B.cis;
  return h('ol', { class: 'cis-list' }, cisFigures(C, k.D.summary, k.D.readiness, place).map((g) => h('li', { class: 'cis-sg', id: `cis-${g.id.replace('.', '-')}` },
    h('h3', { class: 'cis-h', 'data-rise': '' },
      h('span', { class: 'cis-n' }, ltr(g.id)), ' ',
      h('span', { class: 'cis-t' }, k.P(g.title))),
    h('p', { class: 'cis-c small soft', 'data-rise': '' }, h('span', { class: 'cis-ig' }, k.t('cis_ig', { n: Math.min(...g.ig) })), ' ', ltr(`CIS ${g.control}`), ' ', k.P(C.controls[g.control])),
    h('ul', { class: 'rows cis-ev' }, g.evidence.map((x) => cisEvidenceRow(k, place, x))))));
}

function cisCredit(k) {
  return h('p', { class: 'after small soft', 'data-rise': '' }, k.t('cis_credit'), ' ',
    h('a', { href: k.B.cis.source, rel: 'noopener' }, k.t('cis_more')), ' ',
    h('a', { href: k.B.cis.licence, rel: 'license noopener' }, k.t('cis_licence')));
}

// The section on the page of a state: its own figures against each safeguard, never another state's.
function cisSection(k, cc) {
  return ledger(k, 'cis', k.t('cis_h_state', { place: k.t(`in_${cc}`) }), [cisList(k, cc), h('p', { class: 'after', 'data-rise': '' }, h('a', { href: k.href('cis/') }, k.t('cis_page_more'))), cisCredit(k)],
    { note: k.t('cis_note'), cls: 'cis' });
}

function viewCis(k) {
  const s = k.D.summary;
  const states = Object.keys(k.B.scope.countries);
  const standfirst = k.t('cis_intro', { place: k.t('in_GCC') });
  const main = [
    h('div', { class: 'masthead slim' }, header(k, 'standards'), strip(k)),
    cover(k, { lines: [k.t('cis_title')], standfirst, kind: 'page' }),
    h('section', { class: 'lede', 'aria-labelledby': 'cis-why-h' }, h('h2', { id: 'cis-why-h', class: 'sr' }, k.t('cis_title')), h('p', { class: 'statement', 'data-rise': '' }, k.t('cis_why'))),
    s ? ledger(k, 'cis', k.t('cis_h_state', { place: k.t('in_GCC') }), [cisList(k, 'GCC'), cisCredit(k)], { note: k.t('cis_note'), cls: 'cis' }) : null,
    ledger(k, 'cis-states', k.t('cis_states'), h('nav', { class: 'places', 'aria-label': k.t('cis_states'), 'data-rise': '' }, h('ul', {}, states.map((c) => h('li', {}, h('a', { href: `${k.href(`countries/${c.toLowerCase()}/`)}#cis` }, k.place(c)))))), { panel: false, cls: 'cis-states' }),
  ];
  return { title: k.t('cis_title'), description: standfirst, main };
}

/* ---------- the readiness report: the same figures as sheets of A4, to print, to send and to keep as PDF ---------- */

// The figures the report leads with: how many sites answered, the vulnerability most sites are exposed to, the
// software most often past its support, and how many sites announce a version at all.
export function reportKeys(R) {
  const g = R.places.GCC;
  const kev = R.kev.map((e) => ({ e, x: exposureOf(g, e.cve) })).filter((r) => r.x && r.x.exposed).sort((a, b) => b.x.exposed - a.x.exposed || b.x.share - a.x.share)[0] || null;
  const eol = eolItems(g).filter(([, x]) => x.eol).sort((a, b) => b[1].eol - a[1].eol)[0] || null;
  return { g, kev, eol };
}

function sheet(cls, ...kids) {
  return h('article', { class: `sheet ${cls}` }, ...kids);
}

// A printed sheet is exactly A4 and clips whatever runs past its foot, so a long table is cut into sheets before it
// is printed. Row heights are estimated on the high side from the two things that make a row taller (a ransomware
// flag, and a name long enough to wrap), in CSS pixels, against the room a sheet leaves under its heading.
export const SHEET_ROOM = { first: 740, more: 860, note: 96 };
export const rowRoom = (e) => 72 + (e.ransomware === 'Known' ? 26 : 0) + (String(e.name || '').length > 56 ? 22 : 0);

export function reportChunks(rows, withNote = false) {
  const chunks = [[]];
  let used = 0;
  const room = () => (chunks.length === 1 ? SHEET_ROOM.first : SHEET_ROOM.more);
  for (const e of rows) {
    if (chunks[chunks.length - 1].length && used + rowRoom(e) > room()) { chunks.push([]); used = 0; }
    chunks[chunks.length - 1].push(e);
    used += rowRoom(e);
  }
  // The note after the table needs its own room on the last sheet; if there is none, the last row moves on with it.
  const last = chunks[chunks.length - 1];
  if (withNote && last.length > 1 && used + SHEET_ROOM.note > room()) chunks.push([last.pop()]);
  return chunks;
}

function sheetHead(k, R, n) {
  return h('header', { class: 'sheet-head' },
    h('span', {}, k.lang === 'ar' ? k.B.project.name_ar : k.B.project.name_en),
    h('span', {}, `${k.t('report_title')} · ${k.date(R.date)}`),
    h('span', { class: 'sheet-n' }, ltr(String(n))));
}

function viewReport(k) {
  const R = k.D.readiness;
  const { g, kev, eol } = reportKeys(R);
  const name = k.lang === 'ar' ? k.B.project.name_ar : k.B.project.name_en;
  const states = Object.keys(k.B.scope.countries);
  const photo = pictureOf(k, states[(R.history.length + 2) % states.length]);
  const measured = R.kev.filter((e) => exposureOf(g, e.cve));
  const silent = R.kev.filter((e) => !exposureOf(g, e.cve));
  const key = (fig, label, detail) => figRow('li', {}, fig, label, detail ? [basis(detail)] : null);
  const cover = sheet('cover-sheet',
    h('p', { class: 'r-name' }, name),
    h('h1', { class: 'r-title' }, k.t('report_title')),
    h('p', { class: 'r-kicker' }, k.t('report_kicker')),
    h('p', { class: 'r-date' }, k.t('report_census', { date: k.date(R.date) })),
    h('p', { class: 'r-intro' }, k.t('report_intro')),
    h('h2', { class: 'r-h' }, k.t('report_key_h')),
    h('ul', { class: 'r-keys' },
      key(k.pct((g.sites / g.live) * 100), k.t('report_key_sites'), [ltr(`${k.num(g.sites)} / ${k.num(g.live)}`), ' · ', k.t('report_census', { date: k.date(R.date) })]),
      kev ? key(k.pct(kev.x.share), rich(k, 'report_key_kev', { product: productName(k, kev.e.product), cve: cveId(kev.e.cve) }, []), k.t('kev_row_basis', { exposed: k.num(kev.x.exposed), announced: k.num(kev.x.announced) })) : null,
      eol ? key(k.pct((eol[1].eol / eol[1].versioned) * 100), rich(k, 'report_key_eol', { product: productName(k, eol[0]) }, []), k.t('eol_row_basis', { eol: k.num(eol[1].eol), versioned: k.num(eol[1].versioned) })) : null,
      key(k.pct((g.announce.version / g.sites) * 100), k.t('report_key_version'), k.t('announce_of', { n: k.num(g.announce.version), sites: k.num(g.sites) }))),
    h('figure', { class: 'r-photo' }, img(k, photo, 'wide', { eager: true }), h('figcaption', {}, k.P(photo.caption))));
  // Sheets are numbered as they come; the cover counts as the first and carries no number.
  let n = 1;
  const chunks = reportChunks(measured, silent.length > 0);
  const kevSheets = chunks.map((rows, i) => sheet('',
    sheetHead(k, R, ++n),
    h('h2', { class: 'r-h2' }, k.t(i ? 'report_kev_h_more' : 'report_kev_h')),
    i ? null : h('p', { class: 'r-note' }, k.t('kev_note')),
    h('table', { class: 'r-table' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'n' }, k.t('report_col_share')), h('th', { scope: 'col' }, k.t('report_col_cve')), h('th', { scope: 'col', class: 'n' }, k.t('report_col_count')), h('th', { scope: 'col', class: 'n' }, k.t('report_col_added')))),
      h('tbody', {}, rows.map((e) => {
        const x = exposureOf(g, e.cve);
        return h('tr', {},
          h('td', { class: 'n share' }, ltr(k.pct(x.share)), bar(x.share)),
          h('th', { scope: 'row' }, h('span', { class: 'r-cve' }, productName(k, e.product), ' ', cveId(e.cve)), h('span', { class: 'r-sub', dir: 'ltr', lang: 'en' }, e.name), e.ransomware === 'Known' ? h('span', { class: 'flag' }, k.t('kev_ransomware')) : null),
          h('td', { class: 'n' }, ltr(`${k.num(x.exposed)} / ${k.num(x.announced)}`)),
          h('td', { class: 'n' }, k.date(e.added)));
      }))),
    silent.length && i === chunks.length - 1 ? h('p', { class: 'r-note' }, rich(k, 'kev_silent', { n: k.num(silent.length), products: listedNodes(k, [...new Set(silent.map((e) => e.product))].map((id) => productName(k, id))) }, [])) : null));
  const eolRows = eolItems(g);
  const a = g.announce;
  const softSheet = sheet('',
    sheetHead(k, R, ++n),
    h('h2', { class: 'r-h2' }, k.t('report_eol_h')),
    h('p', { class: 'r-note' }, k.t('eol_note')),
    h('table', { class: 'r-table' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'n' }, k.t('report_col_share')), h('th', { scope: 'col' }, k.t('report_col_product')), h('th', { scope: 'col', class: 'n' }, k.t('report_col_eol')), h('th', { scope: 'col' }, k.t('report_col_cycles')))),
      h('tbody', {}, eolRows.map(([id, x]) => h('tr', {},
        h('td', { class: 'n share' }, ltr(k.pct((x.eol / x.versioned) * 100)), bar((x.eol / x.versioned) * 100)),
        h('th', { scope: 'row' }, productName(k, id)),
        h('td', { class: 'n' }, ltr(`${k.num(x.eol)} / ${k.num(x.versioned)}`)),
        h('td', {}, ltr(Object.entries(x.cycles || {}).sort((p0, p1) => p1[1] - p0[1]).slice(0, 3).map(([c]) => c).join('  ·  '))))))),
    h('h2', { class: 'r-h2' }, k.t('report_announce_h')),
    h('p', { class: 'r-note' }, k.t('announce_note')),
    h('table', { class: 'r-table' },
      h('tbody', {}, [['announce_server', a.server], ['announce_version', a.version], ['announce_cms', a.cms], ['announce_front', a.front]].map(([key0, n]) => h('tr', {},
        h('td', { class: 'n share' }, ltr(k.pct((n / g.sites) * 100)), bar((n / g.sites) * 100)),
        h('th', { scope: 'row' }, k.t(key0)),
        h('td', { class: 'n' }, ltr(`${k.num(n)} / ${k.num(g.sites)}`)))))));
  const cisSheet = k.D.summary ? sheet('',
    sheetHead(k, R, ++n),
    h('h2', { class: 'r-h2' }, k.t('cis_h_state', { place: k.t('in_GCC') })),
    h('p', { class: 'r-note' }, k.t('cis_note')),
    h('table', { class: 'r-table compact' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'n' }, k.t('report_col_share')), h('th', { scope: 'col' }, k.t('cis_col_evidence')), h('th', { scope: 'col', class: 'n' }, k.t('cis_col_count')))),
      cisFigures(k.B.cis, k.D.summary, R, 'GCC').map((g) => h('tbody', {},
        h('tr', { class: 'group' }, h('th', { colspan: 3, scope: 'colgroup' }, h('span', { class: 'r-sg' }, ltr(g.id), ' ', k.P(g.title)), ' ', h('span', { class: 'r-ig' }, k.t('cis_ig', { n: Math.min(...g.ig) })))),
        g.evidence.map((x) => h('tr', {},
          h('td', { class: 'n share' }, x.of ? [ltr(k.pct(x.share)), bar(x.share)] : k.t('no_data')),
          h('th', { scope: 'row' }, x.kind === 'check' ? k.P(k.B.checks[x.id].short) : k.t(`cis_ev_${x.id}`)),
          h('td', { class: 'n' }, x.of ? ltr(`${k.num(x.pass)} / ${k.num(x.of)}`) : '')))))),
    h('p', { class: 'r-note' }, k.t('cis_credit'))) : null;
  const year = R.date.slice(0, 4);
  const cite = (lang) => k.tl('report_cite', lang, { author: tr(k.B.project.author, lang), year, name: lang === 'ar' ? k.B.project.name_ar : k.B.project.name_en, date: dateLong(R.date, lang), url: k.abs(REPORT_REL, lang) });
  const src = (R.sources || {});
  const read = (x) => (x && x.fetched ? ` · ${k.t('src_read', { date: k.date(String(x.fetched).slice(0, 10)) })}` : '');
  const methodSheet = sheet('',
    sheetHead(k, R, ++n),
    h('h2', { class: 'r-h2' }, k.t('report_method_h')),
    k.B.ui.readiness_how.map((x) => h('p', { class: 'r-p' }, tr(x, k.lang))),
    h('p', { class: 'r-p' }, k.t('report_states')),
    h('h2', { class: 'r-h2' }, k.t('readiness_sources_h')),
    h('ul', { class: 'r-sources' },
      h('li', {}, k.t('src_kev'), read(src.kev), ' ', ltr('cisa.gov/known-exploited-vulnerabilities-catalog')),
      h('li', {}, k.t('src_nvd'), read(src.nvd), ' ', ltr('nvd.nist.gov')),
      h('li', {}, k.t('src_eol'), read(src.eol), ' ', ltr('endoflife.date'))),
    h('h2', { class: 'r-h2' }, k.t('report_cite_h')),
    h('div', { class: 'cite-issue' },
      (k.lang === 'ar' ? ['ar', 'en'] : ['en', 'ar']).map((lang) => h('blockquote', { lang, dir: lang === 'ar' ? 'rtl' : 'ltr', 'data-quote': lang }, h('p', {}, cite(lang)))),
      h('p', { class: 'copies' },
        (k.lang === 'ar' ? ['ar', 'en'] : ['en', 'ar']).map((lang) => h('button', { type: 'button', class: 'textbtn', 'data-copy': lang, hidden: true }, k.t(lang === 'ar' ? 'copy_ar' : 'copy_en'))),
        h('span', { class: 'done', 'aria-live': 'polite', 'data-copied': k.t('copied') }))),
    h('p', { class: 'r-imprint' }, k.t('foot_imprint'), ' ', k.t('foot_author', { author: k.P(k.B.project.author) })));
  const bar0 = h('div', { class: 'report-bar' },
    h('p', {}, k.t('report_page_note')),
    h('ul', {},
      h('li', {}, h('a', { class: 'btn', href: reportPdf(k.lang), download: '' }, k.t('report_pdf'))),
      h('li', {}, h('a', { href: reportPdf(k.other), download: '', hreflang: k.other }, k.t('report_pdf_other'))),
      h('li', {}, h('button', { type: 'button', class: 'textbtn', 'data-print': '', hidden: true }, k.t('report_print')))));
  const main = [
    h('div', { class: 'masthead report-top' }, header(k, 'readiness')),
    bar0,
    h('div', { class: 'sheets' }, cover, kevSheets, softSheet, cisSheet, methodSheet),
  ];
  return { title: `${k.t('report_title')} · ${k.date(R.date)}`, description: k.t('report_intro'), main };
}

// The readiness on the home page: the newest exploited vulnerability the Gulf's sites announce a version for and
// the product most often past its support, each in the row of the figures, then the way to the whole page.
function readinessSection(k) {
  const R = k.D.readiness;
  const p = R ? R.places.GCC : null;
  const top = R ? R.kev.map((e) => ({ e, x: exposureOf(p, e.cve) })).find((r) => r.x) : null;
  const eol = p ? eolItems(p).sort((a, b) => b[1].eol - a[1].eol || b[1].versioned - a[1].versioned)[0] : null;
  const more = h('p', { class: 'after', 'data-rise': '' }, h('a', { href: k.href('readiness/') }, k.t('readiness_more')));
  const body = R ? [
    top || eol ? h('ul', { class: 'facts ready' },
      top ? figRow('li', { 'data-rise': '' }, k.pct(top.x.share), h('a', { href: `${k.href('readiness/')}#${top.e.cve.toLowerCase()}` }, productName(k, top.e.product), ' ', cveId(top.e.cve)), [
        h('span', { class: 'kev-name', dir: 'ltr', lang: 'en' }, top.e.name),
        basis(k.t('kev_row_basis', { exposed: k.num(top.x.exposed), announced: k.num(top.x.announced) })),
        h('span', {}, k.t('kev_added', { date: k.date(top.e.added) })),
      ]) : null,
      eol ? figRow('li', { 'data-rise': '' }, k.pct((eol[1].eol / eol[1].versioned) * 100), h('a', { href: `${k.href('readiness/')}#eol` }, rich(k, 'eol_home_label', { product: productName(k, eol[0]) }, [])), [
        basis(k.t('eol_row_basis', { eol: k.num(eol[1].eol), versioned: k.num(eol[1].versioned) })),
      ]) : null) : h('p', { class: 'lead', 'data-rise': '' }, k.t('kev_none')),
    h('p', { class: 'source after', 'data-rise': '' }, measuredLine(k, R, 'GCC')),
    more,
  ] : [h('p', { class: 'lead', 'data-rise': '' }, k.t('readiness_pending')), more];
  body.push(h('p', { class: 'after', 'data-rise': '' }, h('a', { href: k.href(REPORT_REL) }, k.t('readiness_report_link'))));
  body.push(h('p', { class: 'after', 'data-rise': '' }, h('a', { href: k.href('cis/') }, k.t('cis_home_link'))));
  return ledger(k, 'ready', k.t('readiness_title'), body, { note: k.t('readiness_home_note'), panel: false, cls: 'ready' });
}

/* ---------- the launch film ---------- */

// The two films with their captions, the one in the page's language first, then how the film was made and the
// files to download. The films are served from the site itself.
// The launch film: when it was finished and how long each language runs, for the page and for search engines.
export const FILM = { date: '2026-10-22', seconds: { ar: 62, en: 59 } };
export const filmFile = (lang, ext) => `/film/gbaseline-film-${lang}.${ext}`;

// The film in one language, with its captions, its poster and a line for a browser that plays no video.
function filmVideo(k, lang) {
  return h('video', { class: 'film-v', controls: true, playsinline: true, preload: 'metadata', poster: filmFile(lang, 'jpg'), width: 1920, height: 1080, lang },
    h('source', { src: filmFile(lang, 'mp4'), type: 'video/mp4' }),
    h('track', { kind: 'captions', srclang: lang, src: filmFile(lang, 'vtt'), label: lang === 'ar' ? 'العربية' : 'English', default: lang === k.lang }),
    k.t('film_fallback'));
}

function viewFilm(k) {
  const order = k.lang === 'ar' ? ['ar', 'en'] : ['en', 'ar'];
  const film = (lang) => {
    const base = `/film/gbaseline-film-${lang}`;
    return h('section', { class: 'film', 'aria-labelledby': `film-${lang}-h` },
      h('h2', { id: `film-${lang}-h` }, k.t(lang === 'ar' ? 'film_ar' : 'film_en')),
      h('div', { class: 'film-box', 'data-still': '' }, filmVideo(k, lang)),
      h('ul', { class: 'downloads' },
        h('li', {}, h('a', { href: `${base}.mp4`, download: '' }, k.t('film_dl_mp4'))),
        h('li', {}, h('a', { href: `${base}.vtt`, download: '' }, k.t('film_dl_vtt'))),
        h('li', {}, h('a', { href: `${base}.srt`, download: '' }, k.t('film_dl_srt')))));
  };
  const body = [
    ...order.map(film),
    h('section', { 'aria-labelledby': 'film-about-h' }, h('h2', { id: 'film-about-h' }, k.t('film_about_h')), k.B.ui.film_about.map((x) => h('p', {}, tr(x, k.lang)))),
  ];
  return { title: k.t('film_title'), description: k.t('film_intro'), main: textPage(k, null, { lines: [k.t('film_title')], standfirst: k.t('film_intro'), span: true }, body) };
}

/* ---------- not found ---------- */

function viewNotFound(k) {
  const body = [h('p', { class: 'lead' }, k.t('nf_body')), h('ul', { class: 'downloads' }, h('li', {}, h('a', { href: k.href('') }, k.t('nf_home'))), h('li', {}, h('a', { href: k.href('issues/') }, k.t('issues_title'))))];
  return { title: k.t('nf_title'), description: k.t('nf_body'), main: textPage(k, null, { lines: [k.t('nf_title')] }, body) };
}

/* ---------- a whole page ---------- */

export function page(ctx) {
  const k = kit(ctx);
  const r = ctx.route;
  let v;
  if (r.page === 'home') v = viewHome(k);
  else if (r.page === 'countries') v = viewCountries(k);
  else if (r.page === 'country') v = viewCountry(k, r.cc);
  else if (r.page === 'standards') v = viewStandards(k);
  else if (r.page === 'standard') v = viewStandard(k, r.id);
  else if (r.page === 'check') v = viewCheck(k);
  else if (r.page === 'method') v = viewMethod(k);
  else if (r.page === 'issues') v = viewIssues(k);
  else if (r.page === 'issue') v = viewIssue(k, r.n, r.place);
  else if (r.page === 'film') v = viewFilm(k);
  else if (r.page === 'readiness') v = viewReadiness(k, r.place);
  else if (r.page === 'kev') v = viewKev(k, r.cve);
  else if (r.page === 'report') v = viewReport(k);
  else if (r.page === 'cis') v = viewCis(k);
  else v = viewNotFound(k);
  const body = h('div', { class: `site p-${r.page}`, id: 'top' },
    h('a', { class: 'skip', href: '#main' }, k.t('skip')),
    h('main', { id: 'main', tabindex: '-1' }, v.main),
    footer(k),
    // The report is a sheet to print, so nothing opens over it.
    r.page === 'report' ? null : noticeBox(k),
    r.page === 'home' ? tourBox(k) : null);
  return { ...v, body, k };
}
