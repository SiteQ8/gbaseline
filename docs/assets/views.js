// Every page of the site as a tree (see vnode.js). scripts/prerender.mjs prints each one to HTML when an issue is
// published, so every page can be read, linked and cited without script; the browser renders only the live check
// again. Every page is built from the same parts: the header, a head with the title, sections with one heading each,
// and the footer, all on one measure. No view sets the states side by side or ranks them.
import { h, frag } from './vnode.js';
import { MARK } from './mark.js';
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
  out.push({ page: 'check', rel: 'check/' }, { page: 'method', rel: 'method/' }, { page: 'about', rel: 'about/' }, { page: 'film', rel: 'film/' }, { page: 'issues', rel: 'issues/' });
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
  const pct = (v) => (v === null || v === undefined ? t('no_data') : percent(v));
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

// A share standing on its own. In an Arabic sentence the percent sign falls to the left of its number, after it in
// the direction of reading, so a figure outside a sentence is laid out the same way.
const share = (k, v) => {
  const text = k.pct(v);
  if (!text.endsWith('%')) return h('span', {}, text);
  return k.lang === 'ar' ? h('bdi', { dir: 'rtl' }, ltr(text.slice(0, -1)), '%') : ltr(text);
};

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

/* ---------- the parts every page is built from ---------- */

// The mark is drawn once, in the header, and used again by reference.
const mark = (cls = 'logo', first = false) => h('svg', { class: cls, viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' }, first ? h('path', { id: 'mark', d: MARK }) : h('use', { href: '#mark' }));

// The name in two lines: the last two words of the Arabic and the last word of the English stand under the rest.
function nameLines(k, lang = k.lang) {
  const w = (lang === 'ar' ? k.B.project.name_ar : k.B.project.name_en).split(' ');
  const cut = lang === 'ar' ? w.length - 2 : w.length - 1;
  return [w.slice(0, cut).join(' '), w.slice(cut).join(' ')];
}
const nameTag = (k) => { const [a, b] = nameLines(k); return h('span', { class: 'name' }, h('span', {}, a), ' ', h('span', {}, b)); };

const NAV = [['standards', 'standards/', 'nav_standards'], ['countries', 'countries/', 'nav_states'], ['readiness', 'readiness/', 'nav_readiness'], ['method', 'method/', 'nav_method'], ['about', 'about/', 'nav_about']];

function header(k, active) {
  return h('header', { class: 'top' },
    h('div', { class: 'wrap bar-top' },
      h('a', { class: 'mark', href: k.href('') }, mark('logo', true), nameTag(k)),
      h('nav', { class: 'tab', 'aria-label': k.t('nav_label') }, h('ul', {}, NAV.map(([id, rel, key]) => h('li', {}, h('a', { href: k.href(rel), 'aria-current': id === active ? 'page' : null }, k.t(key)))))),
      h('div', { class: 'ends' },
        h('a', { class: 'lang', href: k.href(k.route.rel || '', k.other), hreflang: k.other, lang: k.other }, k.other === 'en' ? 'English' : 'العربية'),
        // A narrow phone shows the one word of the button, and a screen reader hears the whole label on every width.
        h('a', { class: 'act', href: k.href('check/'), 'aria-label': k.t('nav_check'), 'aria-current': active === 'check' ? 'page' : null }, h('span', { class: 'long' }, k.t('nav_check')), h('span', { class: 'short' }, k.t('domain_button'))))));
}

// The six states at night in one even grid, each photograph the way to its state.
function six(k) {
  return h('ul', { class: 'six' }, Object.keys(k.B.scope.countries).map((cc) => h('li', {}, h('a', { class: 'shot', href: k.href(`countries/${cc.toLowerCase()}/`) }, img(k, pictureOf(k, cc), 'thumb', { eager: true }), h('span', {}, k.place(cc))))));
}

// The head of a page: its title, what it holds and its one action, with a picture beside them on the pages that have
// one and the mark, tone on tone, on the pages that do not.
function cover(k, { lines, standfirst = null, action = null, photo = null, side = null, kind = 'page' }) {
  const p = photo ? pictureOf(k, photo) : null;
  const beside = side || (p ? h('figure', { class: 'cover-photo' }, img(k, p, 'tile', { eager: true }), h('figcaption', {}, k.P(p.caption))) : null);
  return h('div', { class: `cover ${kind}${beside ? ' split' : ''}` },
    h('div', { class: 'wrap' },
      h('div', { class: 'cover-text' },
        h('h1', { class: 'title' }, lines.filter(Boolean).map((l, i) => [i ? ' ' : null, h('span', { class: 'line' }, l)])),
        standfirst ? h('p', { class: 'standfirst' }, standfirst) : null,
        action),
      beside || mark('watermark')));
}

// Every section has the same parts in the same order: its heading, a line about it, what leads it, the tabs that
// change it and its body.
function section(k, id, head, body, { note = null, lead = null, tabs = false, cls = '', tag = 'section', label = null } = {}) {
  return h(tag, { class: `sec wrap ${cls}`.trim(), id, 'aria-labelledby': label ? null : `${id}-h`, 'aria-label': label },
    h('div', { class: 'sec-head' },
      h('h2', { id: `${id}-h` }, head),
      note ? h('p', { class: 'sec-note' }, note) : null),
    lead,
    tabs ? h('div', { class: 'tab-slot', id: `${id}-tabs` }) : null,
    h('div', { class: 'sec-body' }, body));
}

/* ---------- figures, citations and sectors ---------- */

// The buttons that copy each quotation of a citation box, shown by site.js where a page can copy.
function copies(k, langs, extra = null) {
  return h('p', { class: 'copies' },
    langs.map((lang) => h('button', { type: 'button', class: 'textbtn', 'data-copy': lang, hidden: true }, k.t(lang === 'ar' ? 'copy_ar' : 'copy_en'))),
    extra,
    h('span', { class: 'done', 'aria-live': 'polite', 'data-copied': k.t('copied') }));
}
const bothWays = (k) => (k.lang === 'ar' ? ['ar', 'en'] : ['en', 'ar']);
const quoteBox = (lang, ...kids) => h('blockquote', { lang, dir: lang === 'ar' ? 'rtl' : 'ltr', 'data-quote': lang }, ...kids);

function slip(k, cl, ref) {
  const quote = (lang) => {
    const vars = { pct: percent(ref.v), sector: k.tl(`of_${ref.sector}`, lang), sites: k.tl(`web_${ref.sector}`, lang), place: k.tl(`in_${ref.place}`, lang) };
    const url = k.abs(issueRel(ref.issue, ref.place), lang) + (ref.sector === 'all' ? '' : `?s=${ref.sector}`) + `#${clauseId(cl.n, ref.sector)}`;
    const name = lang === 'ar' ? k.B.project.name_ar : k.B.project.name_en;
    const [before, after = ''] = tr(k.B.ui.cite_source, lang).split('{url}');
    const vars2 = { name, clause: cl.n, issue: ref.issue, date: dateLong(ref.date, lang) };
    return quoteBox(lang, h('p', { class: 'q' }, k.tl(`cite_${cl.id}`, lang, vars)), h('p', { class: 'src' }, fill(before, vars2), ltr(url), fill(after, vars2)));
  };
  return h('div', { class: 'slip' }, bothWays(k).map(quote), copies(k, bothWays(k)));
}

export const clauseId = (n, sector) => (sector === 'all' ? `c${n}` : `c${n}-${sector}`);
export const issueRel = (n, place) => `issues/${n}/${place === 'GCC' ? '' : `${place.toLowerCase()}/`}`;

// One row for every figure on the site: the figure first on the edge the page reads from, what it measures beside
// it, and under that the line with its count or its links.
function figRow(tag, props, fig, label, detail = null) {
  // The spaces between the parts are not drawn, but a screen reader or a copy reads them, so a count never runs into
  // the figure before it.
  const spaced = (parts) => [parts].flat().filter(Boolean).flatMap((x, i) => (i ? [' ', x] : [x]));
  return h(tag, { ...props, class: `fig-row ${props.class || ''}`.trim() },
    h('span', { class: 'fig v' }, typeof fig === 'string' ? ltr(fig) : fig), ' ',
    h('span', { class: 'fig-label what' }, label),
    detail ? [' ', h('span', { class: 'fig-detail' }, spaced(detail))] : null);
}

function clauseList(k, issue, place, sector) {
  return h('ol', { class: 'clauses pairs' }, CLAUSES.map((cl) => {
    const f = clauseShare(issue.cell(cl.id, place, sector), cl.mode);
    const id = clauseId(cl.n, sector);
    if (!f.measured) return h('li', { id, class: 'none' }, figRow('div', { class: 'row' }, k.t('no_data'), k.t(`row_${cl.id}`)));
    return h('li', { id },
      h('details', { class: 'cite' },
        figRow('summary', { class: 'row' }, share(k, f.v), h('a', { href: k.href(`standards/${SLUGS[cl.id]}/`) }, k.t(`row_${cl.id}`)), [
          h('span', { class: 'basis' }, k.t('of_count', { pass: k.num(f.count), measured: k.num(f.measured) })),
          h('span', { class: 'cite-w' }, k.t('cite')),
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

const allTable = (k, issue, place) => section(k, 'all', place === 'GCC' ? k.t('all_table_GCC') : k.t('country_table', { place: k.t(`in_${place}`) }),
  sectorPanels(k, issue, place, (sector) => standardsTable(k, issue, place, sector), 'all-tabs'), { tabs: true, note: k.t('table_how') });

// The places a page can be read for: the Gulf and the six states, the one shown filled.
function placesNav(k, places, href, current = null, label = k.t('issue_places')) {
  return h('nav', { class: places.length === 6 ? 'places of-six' : 'places', 'aria-label': label }, h('ul', {}, places.map((p) => h('li', {}, h('a', { href: href(p), 'aria-current': p === current ? 'page' : null }, k.place(p))))));
}

/* ---------- the footer ---------- */

// Who runs the site, then the ways on in three short lists, then the licence.
function footer(k) {
  const { repo } = k.B.project;
  const to = (href, text, attrs = {}) => h('li', {}, h('a', { href, ...attrs }, text));
  const list = (head, items) => h('div', {}, h('h2', {}, k.t(head)), h('ul', {}, items));
  return h('footer', { class: 'foot', id: 'foot' },
    h('div', { class: 'wrap' },
      h('div', { class: 'foot-top' },
        h('div', { class: 'notes' },
          h('a', { class: 'mark', href: k.href('') }, mark(), nameTag(k)),
          h('p', {}, k.t('foot_note')),
          h('p', {}, h('a', { href: k.B.project.author_url, rel: 'author' }, ltr(k.B.project.author_url.replace('https://', ''))))),
        h('div', { class: 'links' },
          list('foot_site_h', [
            to(k.href('standards/'), k.t('nav_standards')),
            to(k.href('countries/'), k.t('nav_countries')),
            to(k.href('readiness/'), k.t('readiness_title')),
            to(k.href('cis/'), k.t('cis_title')),
            to(k.href('issues/'), k.t('nav_issues'))]),
          list('foot_data_h', [
            to(k.href('method/'), k.t('method_title')),
            to(`${k.href('method/')}#data`, k.t('foot_data')),
            to(`${k.href('method/')}#cli`, k.t('foot_tools')),
            to(repo, k.t('foot_code'))]),
          list('foot_more_h', [
            to(k.href('about/'), k.t('about_title')),
            to(`${k.href('')}#tour`, k.t('tour_name')),
            to(`${repo}/issues`, k.t('foot_report')),
            to(k.href('feed.xml'), k.t('foot_feed')),
            to('#top', k.t('foot_top'), { class: 'up' })]))),
      h('div', { class: 'meta' }, h('p', {}, k.t('foot_imprint')), h('p', {}, k.t('foot_weekly')))));
}

/* ---------- the notice of a first visit, and the tour of the home page ---------- */

function noticeBox(k) {
  const site = k.B.project.author_url;
  return h('dialog', { id: 'notice', class: 'notice', 'aria-labelledby': 'notice-h', 'aria-describedby': 'notice-p' },
    h('div', { class: 'notice-in' },
      mark(),
      h('h2', { id: 'notice-h' }, k.t('foot_note_h')),
      h('p', { id: 'notice-p' }, k.t('foot_note')),
      h('p', {}, h('a', { href: site, rel: 'author' }, ltr(site.replace('https://', '')))),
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

// The issue in one sentence, over the figures it sums up. The cover of a state has said how many domains were measured.
function lede(k, issue, place) {
  const g = (id) => clauseShare(issue.cell(id, place, 'all'), CLAUSES.find((c) => c.id === id).mode);
  const vars = {
    live: k.words(issue.live(place, 'all') ?? 0, 'w_live_domain'),
    where: k.t('where_GCC'),
    dmarc: k.pct(g('dmarc').v),
    dnssec: k.pct(g('dnssec').v),
  };
  return h('div', { class: 'lede' }, h('p', { class: 'statement' }, rich(k, place === 'GCC' ? 'lede' : 'lede_state', vars, ['live', 'dmarc', 'dnssec'])));
}

// The six figures of a place: the issue they belong to, unless the head of the page has named it, the issue in one
// sentence on the latest pages, the sector tabs, then two columns of rows.
function clausesSection(k, issue, place, { sentence = false, named = false } = {}) {
  const head = place === 'GCC' ? k.t('clauses_h') : k.t('clauses_state_h', { place: k.t(`in_${place}`) });
  // Each sector closes with its own count of domains, so the line under the rows always matches them.
  const source = (s) => {
    const live = issue.live(place, s);
    return live !== null ? h('p', { class: 'source' }, k.t('source_line', { date: k.date(issue.date), domains: k.words(live, 'w_live_domain') })) : null;
  };
  return section(k, 'figures', head,
    sectorPanels(k, issue, place, (s) => [clauseList(k, issue, place, s), source(s)], 'figures-tabs'),
    { note: named ? null : k.t('issue_full', { n: issue.n, date: k.date(issue.date) }), lead: sentence ? lede(k, issue, place) : null, tabs: true, cls: 'figures' });
}

// The thirteen standards by name, under the four groups they belong to, each name the way to its page.
function standardsSection(k) {
  return section(k, 'measure', k.t('standards_title'),
    h('div', { class: 'groups' }, GROUPS.map((g) => h('div', { class: `group g-${g}` },
      h('h3', {}, h('a', { href: `${k.href('standards/')}#${g}` }, k.P(k.B.groups[g]))),
      h('ul', {}, CHECKS.filter((c) => c.group === g).map((c) => h('li', {}, h('a', { href: k.href(`standards/${SLUGS[c.id]}/`) }, k.P(k.B.checks[c.id].short)))))))),
    { note: k.t('measure_outside') });
}

// Agreement is shown rounded down, so 99.95 reads as 99.9 and never as a perfect 100.0.
const agreeShown = (v) => (v === null ? null : Math.floor(v * 10) / 10);
const agreement = (q) => (q && q.agreement && (q.agreement.same + q.agreement.differ) ? (q.agreement.same / (q.agreement.same + q.agreement.differ)) * 100 : null);

// A numbered list of steps, each with its name and what happens in it.
const stepList = (steps) => h('ol', { class: 'stages' }, steps.map(([head, body, id]) => h('li', { id: id || null }, h('h3', {}, head), h('p', {}, body))));

function howWeMeasure(k) {
  const s = k.D.summary;
  const g = s.inventory.GCC.all;
  const q = s.quality || {};
  return section(k, 'how', k.t('how_h'), stepList([
    [k.t('how_1'), rich(k, 'how_1_note', { names: k.words(g.discovered, 'w_name') })],
    [k.t('how_2'), rich(k, 'how_2_note', { queries: k.words(q.queries || 0, 'w_query'), sites: k.words((q.web || {}).measured || 0, 'w_site') })],
    [k.t('how_3'), rich(k, 'how_3_note', { agree: k.pct(agreeShown(agreement(q))) })],
    [k.t('how_4'), k.t('how_4_note')],
  ]), { cls: 'across' });
}

function checkForm(k, { id = 'd', value = '' } = {}) {
  return h('form', { class: 'check-form', action: k.href('check/'), method: 'get', role: 'search' },
    h('label', { class: 'field', for: `${id}-input` }, h('span', {}, k.t('domain_label')),
      h('input', { id: `${id}-input`, name: 'd', type: 'text', inputmode: 'url', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', placeholder: 'example.com', dir: 'ltr', value: value || null, required: true })),
    h('button', { class: 'btn', type: 'submit' }, k.t('domain_button')));
}

function fieldSection(k) {
  return h('section', { class: 'field-sec', 'aria-labelledby': 'field-h' },
    h('div', { class: 'wrap' },
      h('div', { class: 'field-say' }, h('h2', { id: 'field-h' }, k.t('domain_title')), h('p', {}, k.t('field_title'))),
      h('div', { class: 'field-form' }, checkForm(k, { id: 'home' }), h('p', { class: 'small soft' }, k.t('domain_privacy')))));
}

function viewHome(k) {
  const s = k.D.summary;
  const issue = s ? issueOf(k.D, s.issue) : null;
  const action = h('p', { class: 'actions' },
    h('a', { class: 'btn', href: k.href('check/') }, k.t('hero_action')),
    s ? h('a', { class: 'textbtn', href: k.href(issueRel(s.issue, 'GCC')) }, k.t('hero_issue', { n: s.issue, date: k.date(s.date) })) : null);
  const main = [
    cover(k, { lines: [k.t('title_1'), k.t('title_2')], standfirst: k.t(s ? 'standfirst' : 'pending_body'), action, side: six(k), kind: 'home' }),
    issue ? clausesSection(k, issue, 'GCC', { sentence: true, named: true }) : h('section', { class: 'sec wrap' }, h('div', { class: 'sec-head' }, h('h2', {}, k.t('pending_title')))),
    readinessSection(k),
    standardsSection(k),
    s ? howWeMeasure(k) : null,
    aboutSection(k),
    fieldSection(k),
  ];
  return { active: 'home', title: k.t('title_full'), description: k.P(k.B.project.about), main };
}

/* ---------- the six states ---------- */

// A list of things in prose, joined the way the language joins them. Parts of several words take a comma in Arabic.
export function listed(k, parts, { commas = false } = {}) {
  if (k.lang === 'ar') return parts.join(commas ? '، و' : ' و');
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts.join('');
}

function sectorParts(k, inv) {
  return listed(k, Object.keys(k.B.scope.sectors).filter((s) => inv[s] && inv[s].live).map((s) => k.t(`part_${s}`, { n: k.num(inv[s].live) })), { commas: true });
}

function viewCountries(k) {
  const list = h('ul', { class: 'states' }, Object.keys(k.B.scope.countries).map((cc) => h('li', {}, h('a', { href: k.href(`countries/${cc.toLowerCase()}/`) },
    img(k, pictureOf(k, cc), 'tile'),
    h('h2', { class: 'who' }, k.place(cc)),
    h('ul', { class: 'sfx' }, k.B.scope.suffixes.filter((x) => x.country === cc).map((x) => h('li', {}, ltr(x.suffix))))))));
  const main = [
    cover(k, { lines: [k.t('countries_title')], standfirst: `${k.t('countries_intro')} ${k.t('countries_note')}` }),
    h('section', { class: 'wrap states-sec', 'aria-label': k.t('countries_title') }, list),
  ];
  return { active: 'countries', title: k.t('countries_title'), description: k.t('countries_note'), main };
}

// The suffixes of one state: the sector each belongs to and whether DNSSEC can reach the domains under it.
const chainOf = (k, suffix) => { const on = k.D.summary ? k.D.summary.chain[suffix] : undefined; return on === true ? 'pass' : on === false ? 'fail' : 'unknown'; };
const CHAIN = { pass: 'chain_yes', fail: 'chain_no', unknown: 'chain_unknown' };

function chainTable(k, cc) {
  return h('table', { class: 'plain chain' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, k.t('table_suffix')), h('th', { scope: 'col' }, k.t('sector_label')), h('th', { scope: 'col' }, k.t('table_dnssec')))),
    h('tbody', {}, k.B.scope.suffixes.filter((x) => x.country === cc).map((x) => {
      const state = chainOf(k, x.suffix);
      return h('tr', { class: state }, h('th', { scope: 'row' }, ltr(x.suffix)), h('td', {}, k.P(k.B.scope.sectors[x.sector])), h('td', {}, h('span', { class: 'lv' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), k.t(CHAIN[state]))));
    })));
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
  return h('table', { class: 'std-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'n' }, k.t('table_share')), h('th', { scope: 'col' }, k.t('table_check')), h('td', { class: 'bar-c', 'aria-hidden': 'true' }))),
    GROUPS.map((g) => h('tbody', {},
      h('tr', { class: 'group' }, h('th', { colspan: 3, scope: 'colgroup' }, k.P(k.B.groups[g]))),
      CHECKS.filter((c) => c.group === g).map((c) => {
        const [pass, measured] = issue.cell(c.id, place, sector);
        return h('tr', {},
          h('td', { class: 'n share' }, measured ? share(k, (pass / measured) * 100) : k.t('no_data')),
          h('th', { scope: 'row' }, h('a', { href: k.href(`standards/${SLUGS[c.id]}/`) }, k.P(k.B.checks[c.id].short)),
            measured ? h('span', { class: 'basis' }, k.t('of_count', { pass: k.num(pass), measured: k.num(measured) })) : null),
          h('td', { class: 'bar-c' }, measured ? bar((pass / measured) * 100) : null));
      }))));
}

function others(k, cc, rel) {
  return section(k, 'others', k.t('others_label'),
    h('ul', { class: 'six five' }, Object.keys(k.B.scope.countries).filter((x) => x !== cc).map((x) => h('li', {}, h('a', { class: 'shot', href: k.href(rel(x)) }, img(k, pictureOf(k, x), 'thumb'), h('span', {}, k.place(x)))))),
    { cls: 'others', tag: 'nav', label: k.t('others_label') });
}

function viewCountry(k, cc) {
  const s = k.D.summary;
  const issue = s ? issueOf(k.D, s.issue) : null;
  const inv = s ? s.inventory[cc] : null;
  const standfirst = inv ? k.t('country_lede', { domains: k.words(inv.all.live, 'w_live_domain'), parts: sectorParts(k, inv) }) : k.t('pending_body');
  const main = [
    cover(k, { lines: [k.place(cc)], standfirst, photo: cc }),
    issue ? clausesSection(k, issue, cc, { sentence: true }) : null,
    issue ? allTable(k, issue, cc) : null,
    section(k, 'chain', k.t('chain_h'), [
      chainTable(k, cc),
      inv && inv.all.retired ? h('p', { class: 'source' }, k.t('country_retired', { n: k.num(inv.all.retired) })) : null,
    ], { note: k.t('chain_note') }),
    issue ? cisSection(k, cc) : null,
    others(k, cc, (x) => `countries/${x.toLowerCase()}/`),
  ];
  return { active: 'countries', title: k.place(cc), description: standfirst, main };
}

/* ---------- the thirteen standards ---------- */

function viewStandards(k) {
  const s = k.D.summary;
  const groups = GROUPS.map((g) => section(k, g, k.P(k.B.groups[g]),
    h('ul', { class: 'std-list pairs' }, CHECKS.filter((c) => c.group === g).map((c) => {
      const cell = s ? s.checks[c.id].GCC.all : null;
      const m = cell ? cell.pass + cell.fail : 0;
      return h('li', {}, figRow('a', { href: k.href(`standards/${SLUGS[c.id]}/`) }, s ? (m ? share(k, (cell.pass / m) * 100) : k.t('no_data')) : '', k.P(k.B.checks[c.id].title), k.P(k.B.checks[c.id].question)));
    }))));
  return { active: 'standards', title: k.t('standards_title'), description: k.t('standards_intro'), main: [cover(k, { lines: [k.t('standards_title')], standfirst: k.t('standards_intro') }), groups] };
}

function markOf(id, level, B) {
  return PASS_LEVELS.has(level) ? 'pass' : NA_LEVELS.has(level) ? 'na' : (B.checks[id].levels || {})[level] || level === 'missing' ? 'fail' : 'unknown';
}
const levelText = (k, id, level) => k.P((k.B.checks[id].levels || {})[level] || k.B.common_levels[level] || { en: level, ar: level });

// One standard: what it is and how to apply it, with the Gulf's result beside it, the whole first, then by sector and
// by what was found.
function viewStandard(k, id) {
  const c = k.B.checks[id];
  const s = k.D.summary;
  const cell = s ? s.checks[id].GCC.all : null;
  const m = cell ? cell.pass + cell.fail : 0;
  const v = m ? (cell.pass / m) * 100 : null;
  const levels = cell ? Object.entries(cell.levels || {}).sort((a, b) => b[1] - a[1]) : [];
  const found = levels.reduce((a, [, n]) => a + n, 0);
  const sectors = s ? Object.keys(k.B.scope.sectors).filter((x) => s.checks[id].GCC[x] && (s.checks[id].GCC[x].pass + s.checks[id].GCC[x].fail)) : [];
  const side = s ? h('aside', { class: 'side', 'aria-labelledby': 'gulf-h' },
    h('h2', { id: 'gulf-h' }, k.t('check_gulf')),
    h('p', { class: 'side-n' }, v === null ? k.t('no_data') : share(k, v)),
    h('p', { class: 'side-cap' }, v === null ? k.t('no_data_sentence') : k.t('check_gulf_line')),
    v === null ? null : h('p', { class: 'small soft' }, k.t('basis', { count: k.num(cell.pass), domains: k.words(m, 'w_domain') })),
    sectors.length ? h('ul', { class: 'side-sectors' }, sectors.map((x) => { const cx = s.checks[id].GCC[x]; return figRow('li', {}, share(k, (cx.pass / (cx.pass + cx.fail)) * 100), k.sectorName(x)); })) : null,
    levels.length ? [
      h('h3', {}, k.t('check_found')),
      h('table', { class: 'found' }, h('tbody', {}, levels.map(([lvl, n]) => h('tr', { class: markOf(id, lvl, k.B) },
        h('th', { scope: 'row' }, h('span', { class: 'lv' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), levelText(k, id, lvl)), bar((n / found) * 100)),
        h('td', { class: 'n' }, ltr(k.num(n)))))))] : null,
    h('p', { class: 'small soft' }, h('a', { href: k.href(issueRel(s.issue, 'GCC')) }, k.t('issue_full', { n: s.issue, date: k.date(s.date) })))) : null;
  const part = (key, name, ...kids) => h('section', { 'aria-labelledby': `${name}-h` }, h('h2', { id: `${name}-h` }, k.t(key)), ...kids);
  const body = h('div', { class: 'body' },
    h('p', { class: 'question' }, k.P(c.question)),
    part('check_why', 'why', h('p', {}, k.P(c.why))),
    part('check_pass', 'pass', h('p', {}, k.P(c.pass))),
    part('check_fix', 'fix', h('ol', { class: 'steps' }, c.fix.map((f) => h('li', {}, k.P(f))))),
    c.example ? part('check_example', 'ex', h('pre', { dir: 'ltr' }, h('code', {}, c.example))) : null,
    part('check_refs', 'refs', h('ul', { class: 'refs' }, c.refs.map((r) => h('li', {}, h('a', { href: r.url, rel: 'noopener' }, ltr(r.label)))))));
  const back = h('p', { class: 'back' }, h('a', { href: k.href('standards/') }, k.t('standards_back')));
  const t = k.P(c.title);
  return { active: 'standards', title: t, description: k.P(c.question), main: [cover(k, { lines: [k.P(c.short)], standfirst: t === k.P(c.short) ? null : t }), h('div', { class: 'text wrap beside' }, body, side, back)] };
}

/* ---------- the live check ---------- */

// The check page: the form, a status line and an empty result that site.js fills in. The command line and the MCP
// server are documented on the method page.
function viewCheck(k) {
  const main = [
    cover(k, { lines: [k.t('domain_title')], standfirst: k.t('domain_intro') }),
    h('section', { class: 'live wrap', 'aria-labelledby': 'live-h' },
      h('h2', { id: 'live-h', class: 'sr' }, k.t('domain_title')),
      checkForm(k, { id: 'check' }),
      h('p', { class: 'small soft' }, k.t('domain_privacy')),
      h('p', { class: 'status', role: 'status', 'aria-live': 'polite', id: 'status' }),
      h('div', { class: 'result', id: 'result' })),
  ];
  return { active: 'check', title: k.t('domain_title'), description: k.t('domain_intro'), main };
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
    h('div', { class: 'res-head' },
      h('h2', { class: 'res-h' }, ltr(domain)),
      h('p', { class: 'lead' }, k.t('domain_summary', { pass: k.num(passed), checks: k.words(measured.length, 'w_check') })),
      web.state === 'done' && web.site ? h('p', { class: 'small soft' }, rich(k, 'domain_web_site', { site: ltr(web.site) }, [])) : null),
    h('div', { class: 'res-groups' },
      GROUPS.filter((g) => CHECKS.some((c) => c.group === g && shown(c))).map((g) => h('section', { class: 'res-group' },
        h('h3', {}, k.P(k.B.groups[g])),
        h('ul', { class: 'res' }, CHECKS.filter((c) => c.group === g && shown(c)).map((c) => {
          const r = results[c.id];
          return h('li', { class: r.state },
            h('span', { class: 'dot', 'aria-hidden': 'true' }),
            h('a', { class: 'what', href: k.href(`standards/${SLUGS[c.id]}/`) }, k.P(k.B.checks[c.id].short)),
            h('span', { class: 'lvl' }, h('b', {}, `${k.t(`state_${r.state}`)}:`), ' ', levelText(k, c.id, r.level)),
            r.state === 'pass' || r.state === 'fail' ? h('span', { class: 'gulf' }, gulf(c.id)) : null);
        })))),
      waiting ? h('section', { class: 'res-group', 'aria-labelledby': 'res-web-h' },
        h('h3', { id: 'res-web-h' }, k.t('domain_web_h')),
        h('p', { class: web.state === 'running' ? 'soft' : null }, k.t(`domain_web_${web.state === 'done' ? 'error' : web.state}`))) : null));
}

/* ---------- method and data ---------- */

// The suffixes measured: a state to a row and a sector to a column, each suffix marked by whether DNSSEC can reach the
// domains under it.
function suffixTable(k) {
  const sectors = Object.keys(k.B.scope.sectors);
  const cell = (cc, sector) => k.B.scope.suffixes.filter((x) => x.country === cc && x.sector === sector).map((x) => {
    const state = chainOf(k, x.suffix);
    return h('span', { class: `sfx ${state}` }, h('span', { class: 'dot', 'aria-hidden': 'true' }), ltr(x.suffix), h('span', { class: 'sr' }, ` ${k.t(CHAIN[state])}`));
  });
  return [
    h('table', { class: 'plain sfx-table' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, k.t('country_label')), sectors.map((s) => h('th', { scope: 'col' }, k.P(k.B.scope.sectors[s]))))),
      h('tbody', {}, Object.keys(k.B.scope.countries).map((cc) => h('tr', {}, h('th', { scope: 'row' }, k.place(cc)), sectors.map((s) => { const x = cell(cc, s); return h('td', { class: x.length ? null : 'empty', 'data-label': k.P(k.B.scope.sectors[s]) }, x); }))))),
    k.D.summary ? h('p', { class: 'legend small soft' }, ['pass', 'fail'].map((state) => h('span', { class: state }, h('span', { class: 'dot', 'aria-hidden': 'true' }), ' ', k.t(CHAIN[state])))) : null,
  ];
}

function viewMethod(k) {
  const s = k.D.summary;
  const all = (key) => k.B.ui[key].map(k.P);
  const paras = (key) => all(key).map((x) => h('p', {}, x));
  const sec = (id, key, ...kids) => h('section', { id, 'aria-labelledby': `${id}-h` }, h('h2', { id: `${id}-h` }, k.t(key)), ...kids);
  const repo = (k.B.project.repo.match(/github\.com\/([^/]+\/[^/#?]+)/) || [])[1];
  const code = (text) => h('pre', { dir: 'ltr' }, h('code', {}, text));
  const q = s ? s.quality : null;
  const steps = all('m_steps_h').map((head, i) => [head, all('m_steps')[i], i === 0 ? 'sources' : null]);
  const file = (url) => h('td', {}, url ? h('a', { href: url, download: '' }, ltr(url.endsWith('.csv') ? 'CSV' : 'JSON')) : '');
  const sets = [['d_issue', '/data/open/latest.csv', '/data/summary.json'], ['d_series', '/data/open/history.csv', '/data/history.json'], k.D.readiness ? ['d_ready', '/data/open/readiness.csv', '/data/readiness.json'] : null, ['d_cis', '/data/open/cis.csv', null]].filter(Boolean);
  const mcp = `{\n  "mcpServers": {\n    "${k.B.project.slug}": { "command": "npx", "args": ["-y", "github:${repo}", "mcp"] }\n  }\n}`;
  const body = [
    sec('scope', 'm_scope_h', paras('m_scope'), h('h3', {}, k.t('m_suffixes')), suffixTable(k)),
    sec('how', 'm_how_h', stepList(steps), h('h3', { id: 'live-check' }, k.t('m_live_h')), h('p', {}, k.t('m_live'))),
    sec('share', 'm_share_h', h('div', { class: 'formula', role: 'math', 'aria-label': `${k.t('m_share_is')} = ${k.t('m_share_top')} ÷ ${k.t('m_share_under')}` },
      h('span', {}, k.t('m_share_is')), h('span', {}, '='), h('span', { class: 'frac' }, h('span', {}, k.t('m_share_top')), h('span', {}, k.t('m_share_under'))))),
    sec('limits', 'm_limits_h', h('ul', { class: 'bullets' }, [...all('m_limits'), k.t('series_note')].map((x) => h('li', {}, x)))),
    q ? sec('quality', 'm_quality_h', h('ul', { class: 'pairs numbers' },
      figRow('li', {}, share(k, agreeShown(agreement(q))), k.t('q_agree')),
      figRow('li', {}, k.num(q.web.unreachable), k.t('q_unreachable')),
      q.queries ? figRow('li', {}, k.num(q.queries), k.t('q_queries')) : null,
      q.seconds ? figRow('li', {}, h('span', {}, k.words(Math.max(1, Math.round(q.seconds / 60)), 'w_minute')), k.t('q_time')) : null)) : null,
    sec('data', 'm_data_h', h('div', { id: 'publish' }, paras('m_data')), s ? h('table', { class: 'plain files' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, k.t('d_set')), h('th', { scope: 'col', colspan: 2 }, k.t('d_files')))),
      h('tbody', {}, sets.map(([key, csv, json]) => h('tr', {}, h('th', { scope: 'row' }, k.t(key)), file(csv), file(json))))) : null),
    sec('cite', 'm_cite_h', paras('m_cite'), s ? citeBlock(k, issueOf(k.D, s.issue)) : null),
    sec('cli', 'm_cli_h', paras('m_cli'), h('h3', {}, k.t('m_cli_line')), code(`npx -y github:${repo} check example.com --lang ${k.lang}`), h('h3', {}, k.t('m_cli_mcp')), code(mcp)),
    sec('code', 'm_code_h', paras('m_code'), h('p', {}, h('a', { href: k.B.project.repo }, ltr(k.B.project.repo.replace(/^https:\/\//, ''))))),
    sec('credits', 'm_credits_h', paras('m_credits'),
      h('table', { class: 'plain photos' },
        h('thead', {}, h('tr', {}, ['ph_place', 'ph_mission', 'ph_date', 'credit_source'].map((key) => h('th', { scope: 'col' }, k.t(key))))),
        h('tbody', {}, k.pictures.map((p) => h('tr', {}, h('th', { scope: 'row' }, k.P(p.place)), h('td', {}, ltr(String(p.expedition))), h('td', {}, k.date(p.date)), h('td', {}, h('a', { href: `https://commons.wikimedia.org/w/index.php?curid=${p.commons}` }, h('bdi', { dir: 'ltr' }, h('span', { class: 'long' }, 'Wikimedia '), 'Commons'))))))),
      h('p', {}, k.t('m_type'))),
  ];
  const groups = [
    ['toc_measure', [['scope', 'm_scope_h'], ['how', 'm_how_h'], ['share', 'm_share_h'], ['limits', 'm_limits_h']]],
    ['toc_data', [q ? ['quality', 'm_quality_h'] : null, ['data', 'm_data_h'], ['cite', 'm_cite_h']]],
    ['toc_tools', [['cli', 'm_cli_h'], ['code', 'm_code_h'], ['credits', 'm_credits_h']]],
  ];
  const toc = h('nav', { class: 'toc', 'aria-label': k.t('contents_label') }, groups.map(([head, items]) => h('div', {}, h('p', {}, k.t(head)), h('ul', {}, items.filter(Boolean).map(([id, key]) => h('li', {}, h('a', { href: `#${id}` }, k.t(key))))))));
  return { active: 'method', title: k.t('method_title'), description: k.t('method_intro'), main: [cover(k, { lines: [k.t('method_title')], standfirst: k.t('method_intro') }), h('div', { class: 'text wrap indexed' }, toc, h('div', { class: 'body' }, body))] };
}

/* ---------- about ---------- */

const bareUrl = (url) => ltr(url.replace(/^https:\/\//, '').replace(/\/$/, ''));
// Each language has its book: the textbook in English and the reference in Arabic, and the page leads with its own.
const bookOf = (k) => k.B.project.books[k.lang];

const booksImg = (k, eager = false) => h('img', { src: `/assets/books-${k.lang}.webp`, srcset: `/assets/books-${k.lang}-800.webp 800w, /assets/books-${k.lang}.webp 1400w`, sizes: '(max-width: 960px) 92vw, 680px', width: 1400, height: 1180, alt: k.t('about_books_alt'), loading: eager ? null : 'lazy', decoding: 'async', fetchpriority: eager ? 'high' : null });

// On the home page: the books, what the figures are for, and the way to the page that says more.
function aboutSection(k) {
  return h('section', { class: 'sec wrap about', id: 'about', 'aria-labelledby': 'about-h' },
    h('div', { class: 'about-say' },
      h('h2', { id: 'about-h' }, k.t('about_title')),
      h('p', { class: 'lead' }, k.t('about_intro')),
      h('p', { class: 'actions' }, h('a', { class: 'btn', href: k.href('about/') }, k.t('about_more')), h('a', { class: 'textbtn', href: bookOf(k).url }, k.t('about_book_link')))),
    h('a', { class: 'books', href: bookOf(k).url }, booksImg(k)));
}

// The week's figures that reach the book, in the order of its chapters, so their lines never cross.
function bookFigures(k) {
  const s = k.D.summary;
  if (!s) return [];
  const issue = issueOf(k.D, s.issue);
  const R = k.D.readiness;
  const top = R ? R.kev.map((e) => ({ e, x: exposureOf(R.places.GCC, e.cve) })).find((r) => r.x) : null;
  const fig = {
    domains: () => ({ v: k.num(issue.live('GCC', 'all') ?? 0), what: k.t('about_domains'), rel: 'countries/' }),
    readiness: () => (top ? { v: share(k, top.x.share), what: rich(k, 'about_readiness', { product: productName(k, top.e.product) }, []), rel: 'readiness/', of: k.t('kev_row_basis', { exposed: k.num(top.x.exposed), announced: k.num(top.x.announced) }) } : null),
  };
  return bookOf(k).figures.map(([id, chapter]) => {
    if (fig[id]) { const f = fig[id](); return f && { ...f, chapter }; }
    const f = clauseShare(issue.cell(id, 'GCC', 'all'), CLAUSES.find((c) => c.id === id).mode);
    return f.measured ? { v: share(k, f.v), what: k.t(`row_${id}`), rel: `standards/${SLUGS[id]}/`, of: k.t('of_count', { pass: k.num(f.count), measured: k.num(f.measured) }), chapter } : null;
  }).filter(Boolean);
}

// The figures on one side, the contents of the book on the other and a line from each figure to its chapter. On a
// phone the figures stand under their chapters and the lines are not needed.
function flow(k) {
  const s = k.D.summary;
  const { chapters, name, url } = bookOf(k);
  const figs = bookFigures(k);
  const step = chapters.length / figs.length;
  const line = ({ chapter }, i) => { const y = +((i + 0.5) * step).toFixed(2); return h('path', { d: `M0 ${y}C48 ${y} 52 ${chapter - 0.5} 100 ${chapter - 0.5}` }); };
  const cell = (f) => [h('span', { class: 'fig' }, f.v), ' ', h('span', { class: 'flow-say' }, h('a', { class: 'what', href: k.href(f.rel) }, f.what), f.of ? [' ', h('span', { class: 'small soft' }, f.of)] : null)];
  return h('div', { class: 'flow' },
    h('p', { class: 'flow-h' }, h('a', { href: k.href(issueRel(s.issue, 'GCC')) }, k.t('hero_issue', { n: s.issue, date: k.date(s.date) }))),
    h('p', { class: 'flow-h of' }, h('a', { href: url }, name)),
    h('ul', { class: 'flow-figs' }, figs.map((f) => h('li', {}, cell(f)))),
    h('svg', { class: 'flow-lines', viewBox: `0 0 100 ${chapters.length}`, preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' }, figs.map(line)),
    h('ol', { class: `flow-toc n${chapters.length}` }, chapters.map((title, i) => {
      const own = figs.filter((f) => f.chapter === i + 1);
      return h('li', { class: own.length ? 'on' : null }, h('span', { class: 'n' }, k.num(i + 1)), ' ', h('span', { class: 't' }, title),
        own.length ? h('ul', { class: 'own' }, own.map((f) => h('li', {}, cell(f)))) : null);
    })));
}

function viewAbout(k) {
  const { project } = k.B;
  const other = project.books[k.other];
  const paper = 'https://www.researchgate.net/publication/384449388';
  const links = { 4: paper, 5: project.repo.replace(/\/[^/]+$/, '') };
  const facts = k.B.ui.about_facts_h.map((head, i) => h('div', {}, h('dt', {}, k.P(head)), h('dd', {}, links[i] ? h('a', { href: links[i] }, k.P(k.B.ui.about_facts[i])) : k.P(k.B.ui.about_facts[i]))));
  const main = [
    h('div', { class: 'cover about-cover' },
      h('div', { class: 'sea', 'aria-hidden': 'true' }, h('img', { src: '/assets/sea.svg', width: 3448, height: 1352, alt: '' }), h('span', {}, k.t('about_sea'))),
      h('div', { class: 'wrap' },
        h('div', { class: 'cover-text' },
          h('h1', { class: 'title' }, k.t('about_title')),
          h('p', { class: 'about-lead' }, k.t('about_intro')),
          h('p', { class: 'actions' }, h('a', { class: 'btn', href: bookOf(k).url }, k.t('about_book_link')), h('a', { class: 'textbtn', href: other.url }, k.t('about_other')))),
        h('a', { class: 'books', href: bookOf(k).url }, booksImg(k, true)))),
    h('section', { class: 'author', id: 'author', 'aria-labelledby': 'author-h' },
      h('div', { class: 'wrap' },
        h('div', { class: 'author-head' },
          h('img', { class: 'author-face', src: '/assets/author.webp', width: 440, height: 440, alt: k.t('about_author_h'), loading: 'lazy', decoding: 'async' }),
          h('h2', { id: 'author-h' }, k.t('about_author_h')),
          h('p', {}, k.t('about_role')),
          h('p', {}, h('a', { href: project.author_url, rel: 'author' }, bareUrl(project.author_url)))),
        h('dl', { class: 'author-facts' }, facts))),
    k.D.summary ? section(k, 'flow', k.t('about_flow_h'), flow(k), { note: k.t('about_flow') }) : null,
  ];
  return { active: 'about', title: k.t('about_title'), description: k.t('about_intro'), main };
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
    `  note = {${tr(k.B.ui.standfirst, 'en').replace(/\.$/, '')}}`,
    '}',
  ].join('\n');
}

function citeBlock(k, issue) {
  const quote = (lang) => {
    const url = k.abs(issueRel(issue.n, 'GCC'), lang);
    const [before, after = ''] = citation(k, issue, lang).split(url);
    return quoteBox(lang, h('p', {}, before, ltr(url), after));
  };
  return h('div', { class: 'cite-issue' }, bothWays(k).map(quote),
    h('pre', { dir: 'ltr', 'data-quote': 'bib' }, h('code', {}, bibtex(k, issue))),
    copies(k, bothWays(k), h('button', { type: 'button', class: 'textbtn', 'data-copy': 'bib', hidden: true }, k.t('copy_bib'))));
}

function viewIssues(k) {
  const n = issueCount(k.D);
  const rows = [];
  for (let i = n; i >= 1; i -= 1) {
    const is = issueOf(k.D, i);
    const live = is.live('GCC', 'all');
    rows.push(h('li', {}, h('a', { href: k.href(issueRel(i, 'GCC')) },
      h('span', { class: 'n' }, k.t('issue', { n: i })), ' ',
      h('span', { class: 'd' }, k.date(is.date)), ' ',
      h('span', { class: 'l' }, live !== null ? k.words(live, 'w_live_domain') : ''),
      i === n ? [' ', h('span', { class: 'latest' }, k.t('latest_word'))] : null)));
  }
  const main = [
    cover(k, { lines: [k.t('issues_title')], standfirst: k.t('issues_intro') }),
    h('section', { class: 'wrap issues-sec', 'aria-label': k.t('issues_title') }, h('ol', { class: 'issues' }, rows), h('p', { class: 'soft' }, k.t('series_note')), h('p', {}, h('a', { href: `${k.B.project.repo}/releases` }, k.t('issues_releases')))),
  ];
  return { active: 'issues', title: k.t('issues_title'), description: k.t('issues_intro'), main };
}

function viewIssue(k, n, place) {
  const issue = issueOf(k.D, n);
  const latest = issueCount(k.D);
  const states = Object.keys(k.B.scope.countries);
  const live = issue.live(place, 'all');
  const standfirst = place === 'GCC' && live !== null ? k.t('issue_standfirst', { date: k.date(issue.date), live: k.words(live, 'w_live_domain') }) : k.t('issue_standfirst_state', { date: k.date(issue.date), place: k.t(`in_${place}`) });
  const main = [
    cover(k, { lines: [k.t('issue', { n }), place === 'GCC' ? null : k.place(place)], standfirst, photo: place === 'GCC' ? null : place }),
    h('div', { class: 'wrap ways' },
      n < latest ? h('p', { class: 'past', role: 'note' }, k.t('stats_past', { n, date: k.date(issue.date), latest }), ' ', h('a', { href: k.href(issueRel(latest, place)) }, k.t('stats_latest'))) : null,
      placesNav(k, ['GCC', ...states], (p) => k.href(issueRel(n, p)), place)),
    clausesSection(k, issue, place, { named: true }),
    allTable(k, issue, place),
    section(k, 'cite', k.t('cite_issue_h'), [
      citeBlock(k, issue),
      h('ul', { class: 'downloads' },
        h('li', {}, h('a', { href: `${k.B.project.repo}/releases/tag/issue-${n}` }, k.t('issue_release', { n }))),
        issue.latest ? h('li', {}, h('a', { href: '/data/open/latest.csv', download: '' }, k.t('dl_latest_csv'))) : null,
        h('li', {}, h('a', { href: '/data/open/history.csv', download: '' }, k.t('dl_history_csv')))),
    ], { cls: 'cite-sec' }),
    place === 'GCC' ? null : others(k, place, (x) => issueRel(n, x)),
  ];
  const title = place === 'GCC' ? k.t('issue_full', { n, date: k.date(issue.date) }) : `${k.t('issue', { n })} · ${k.place(place)}`;
  return { active: 'issues', title, description: standfirst, main };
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

// A product name reads in its own direction: خادم Apache from the right, PHP from the left.
const nameNode = (name) => h('bdi', { dir: /[\u0600-\u06FF]/.test(name) ? 'rtl' : 'ltr' }, name);
const productName = (k, id) => nameNode(k.P(PRODUCTS[id] || { en: id, ar: id }));
const cveId = (cve) => h('bdi', { class: 'cve', dir: 'ltr' }, cve);
const basis = (text) => h('span', { class: 'basis' }, text);

// Product names and version numbers listed after a colon, as vnodes. They are Latin or digits, and an Arabic و leaning
// on one of them is hard to read, so the Arabic list is parted by commas.
function listedNodes(k, parts) {
  if (k.lang === 'ar') return parts.flatMap((p, i) => (i ? ['، ', p] : [p]));
  return parts.flatMap((p, i) => (i === 0 ? [p] : i === parts.length - 1 ? [' and ', p] : [', ', p]));
}

// Every exploited vulnerability followed, newest first: the exposure of the place to it, the product and the entry,
// then its count, where it moved from and when it was catalogued. The sources are on the page of each one.
function kevList(k, R, place) {
  const p = R.places[place];
  if (!R.kev.length) return h('p', { class: 'lead' }, k.t('kev_none'));
  // The entries no site can be held against (no site announces a full version of their software) are named in
  // one line after the rows, so the list holds only what was measured.
  const measured = R.kev.filter((e) => { const x = exposureOf(p, e.cve); return x && x.exposed; });
  const clear = R.kev.filter((e) => { const x = exposureOf(p, e.cve); return x && !x.exposed; });
  const silent = R.kev.filter((e) => !exposureOf(p, e.cve));
  const silentLine = silent.length ? h('p', { class: 'source' }, silentText(k, silent)) : null;
  // Measured, and no site announcing an affected version: named in one compact list, each leading to its page.
  const clearList = clear.length ? h('div', { class: 'kev-clear' },
    h('h3', { class: 'sub-h' }, k.t('kev_clear_h', { n: k.num(clear.length) })),
    h('ul', {}, clear.map((e) => { const x = exposureOf(p, e.cve); return h('li', {}, h('a', { href: k.href(kevRel(e.cve)) }, productName(k, e.product), ' ', cveId(e.cve)), ' ', h('span', { class: 'soft' }, k.t('kev_clear_of', { announced: k.num(x.announced) }))); }))) : null;
  if (!measured.length) return [clearList || h('p', { class: 'lead' }, k.t('kev_none_announce')), silentLine];
  return [h('ol', { class: 'rows kev-list' }, measured.map((e) => {
    const x = exposureOf(p, e.cve);
    const was = place === 'GCC' ? firstExposure(R, e.cve) : null;
    return figRow('li', { id: e.cve.toLowerCase() }, share(k, x.share),
      h('a', { href: k.href(kevRel(e.cve)) }, productName(k, e.product), ' ', cveId(e.cve)),
      [
        h('span', { class: 'kev-name', dir: 'ltr', lang: 'en' }, e.name),
        basis(k.t('kev_row_basis', { exposed: k.num(x.exposed), announced: k.num(x.announced) })),
        was ? h('span', {}, k.t('kev_was', { pct: k.pct(was.share), date: k.date(was.date) })) : null,
        h('span', {}, k.t('kev_added', { date: k.date(e.added) })),
        e.ransomware === 'Known' ? h('span', { class: 'flag' }, k.t('kev_ransomware')) : null,
      ]);
  })), clearList, silentLine];
}

// The entries no site can be held against, in one sentence with the software they concern.
const silentText = (k, silent) => rich(k, 'kev_silent', { n: k.words(silent.length, 'w_vuln'), products: listedNodes(k, [...new Set(silent.map((e) => e.product))].map((id) => productName(k, id))) }, []);

// The products whose makers publish support cycles, most announced first: the share of their announcing sites on a
// version past its support, the count under it and the cycles seen most.
function eolItems(p) {
  return Object.entries(p.products).filter(([id, x]) => PRODUCTS[id] && (PRODUCTS[id].eol || PRODUCTS[id].cycles) && x.versioned).sort((a, b) => b[1].versioned - a[1].versioned || b[1].eol - a[1].eol);
}

function eolList(k, p) {
  const items = eolItems(p);
  if (!items.length) return h('p', { class: 'lead' }, k.t('eol_none'));
  return h('ul', { class: 'pairs eol-list' }, items.map(([id, x]) => {
    const cycles = Object.entries(x.cycles || {}).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1)).slice(0, 3).map(([c]) => ltr(c));
    return figRow('li', {}, share(k, (x.eol / x.versioned) * 100), productName(k, id), [
      basis(k.t('eol_row_basis', { eol: k.num(x.eol), versioned: k.num(x.versioned) })),
      cycles.length ? h('span', {}, rich(k, 'eol_cycles', { cycles: listedNodes(k, cycles) }, [])) : null,
    ]);
  }));
}

// What the first pages announce: four shares of the sites read, then the products announced most.
function announceList(k, p) {
  const a = p.announce;
  const row = (key, n) => figRow('li', {}, p.sites ? share(k, (n / p.sites) * 100) : k.t('no_data'), k.t(key), [basis(k.t('announce_of', { n: k.num(n), sites: k.num(p.sites) }))]);
  return h('ul', { class: 'pairs announce-list' }, row('announce_server', a.server), row('announce_version', a.version), row('announce_cms', a.cms), row('announce_front', a.front));
}

function productList(k, p) {
  const items = Object.entries(p.products).sort((a, b) => b[1].sites - a[1].sites || b[1].versioned - a[1].versioned).slice(0, 8);
  if (!items.length) return h('p', { class: 'lead' }, k.t('eol_none'));
  return h('ul', { class: 'pairs product-list' }, items.map(([id, x]) => figRow('li', {}, p.sites ? share(k, (x.sites / p.sites) * 100) : k.t('no_data'), productName(k, id), [basis(k.t(`products_row${x.versioned === 0 ? '_none' : x.versioned === x.sites ? '_all' : ''}`, { sites: k.words(x.sites, 'w_site'), versioned: k.num(x.versioned) }))])));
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
  return h('ul', { class: 'refs sources' }, items.map(([key, url, s]) => h('li', {}, h('a', { href: url, rel: 'noopener' }, k.t(key)), read(s) ? [' ', h('span', { class: 'small soft' }, read(s))] : null)));
}

function howSection(k, R) {
  return section(k, 'how', k.t('readiness_how_h'), h('div', { class: 'columns' },
    h('ul', { class: 'bullets' }, k.B.ui.readiness_how.map((x) => h('li', {}, k.P(x)))),
    h('div', {},
      h('h3', { class: 'sub-h' }, k.t('readiness_sources_h')),
      sourcesList(k, R),
      h('h3', { class: 'sub-h' }, k.t('readiness_follow_h')),
      h('p', {}, k.t('readiness_follow')),
      h('ul', { class: 'refs' },
        h('li', {}, h('a', { href: `${k.B.project.repo}/issues?q=label%3Areadiness-alert`, rel: 'noopener' }, k.t('readiness_follow_issues'))),
        h('li', {}, h('a', { href: k.href('readiness/feed.xml') }, k.t('readiness_feed_note')))))));
}

const measuredLine = (k, R, place) => k.t('readiness_measured', { date: k.date(R.date), place: k.t(`in_${place}`), sites: k.words(R.places[place].sites, 'w_site') });

// The readiness page of the Gulf or of one state: the places, the census in one sentence, then the exploited
// vulnerabilities, the software past its support, what the sites announce and how it is measured. Before the first
// census the page says so and keeps the method.
function viewReadiness(k, place) {
  const R = k.D.readiness;
  const states = Object.keys(k.B.scope.countries);
  const p = R ? R.places[place] : null;
  const measured = p ? measuredLine(k, R, place) : null;
  const intro = k.t('readiness_intro');
  const main = [
    cover(k, { lines: place === 'GCC' ? [k.t('readiness_title')] : [k.t('readiness_title'), k.place(place)], standfirst: intro, photo: place === 'GCC' ? null : place }),
    h('div', { class: 'wrap ways' },
      placesNav(k, ['GCC', ...states], (x) => k.href(readinessRel(x)), place),
      h('p', { class: 'lead census' }, p ? rich(k, 'readiness_measured', { date: k.date(R.date), place: k.t(`in_${place}`), sites: k.words(p.sites, 'w_site') }, ['sites']) : k.t('readiness_pending'))),
    R ? section(k, 'kev', k.t('kev_h'), [
      kevList(k, R, place),
      R.unmatched && R.unmatched.length ? h('p', { class: 'source' }, k.t('kev_unmatched', { n: k.num(R.unmatched.length) })) : null,
    ], { note: k.t('kev_note') }) : null,
    R ? section(k, 'eol', k.t('eol_h'), eolList(k, p), { note: k.t('eol_note') }) : null,
    R ? section(k, 'announce', k.t('announce_h'), announceList(k, p), { note: k.t('announce_note') }) : null,
    R ? section(k, 'products', k.t('products_h'), productList(k, p)) : null,
    howSection(k, R),
    place === 'GCC' ? null : others(k, place, (x) => readinessRel(x)),
  ];
  const title = place === 'GCC' ? k.t('readiness_title') : k.t('readiness_state_title', { place: k.t(`in_${place}`) });
  return { active: 'readiness', title, description: place === 'GCC' ? intro : `${intro} ${measured || k.t('readiness_pending')}`, main };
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
  const quote = (lang) => {
    const product = tr(PRODUCTS[e.product] || { en: e.product, ar: e.product }, lang);
    const url = k.abs(kevRel(e.cve), lang);
    const name = lang === 'ar' ? k.B.project.name_ar : k.B.project.name_en;
    const [before, after = ''] = tr(k.B.ui.kev_cite_src, lang).split('{url}');
    const vars = { name, date: dateLong(R.date, lang) };
    const sentence = k.tl('kev_cite', lang, { pct: percent(x.share), place: k.tl('in_GCC', lang), product, cve: e.cve }).split(e.cve);
    return quoteBox(lang,
      h('p', { class: 'q' }, sentence[0], cveId(e.cve), sentence[1]),
      h('p', { class: 'src' }, fill(before, vars), ltr(url), fill(after, vars)));
  };
  return h('div', { class: 'cite-issue' }, bothWays(k).map(quote), copies(k, bothWays(k)));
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
    cover(k, { lines: [ltr(e.cve), nameNode(product)], standfirst }),
    section(k, 'exposure', k.t('kev_exposure_h'), [
      h('ul', { class: 'facts' }, figRow('li', {}, share(k, x.share), rich(k, 'kev_exposure_label', { product: nameNode(product) }, []), [
        basis(k.t('kev_row_basis', { exposed: k.num(x.exposed), announced: k.num(x.announced) })),
        h('span', {}, measuredLine(k, R, 'GCC')),
      ])),
      h('div', { class: 'original', dir: 'ltr', lang: 'en' },
        h('p', { class: 'kev-name' }, e.name),
        e.description ? h('p', { class: 'small soft' }, e.description) : null),
      e.ransomware === 'Known' ? h('p', {}, h('span', { class: 'flag' }, k.t('kev_ransomware'))) : null,
      placesNav(k, states, (c) => `${k.href(readinessRel(c))}#${cve.toLowerCase()}`, null, k.t('readiness_places')),
      h('p', { class: 'source' }, k.t('kev_states_note')),
    ], { note: k.t('kev_added', { date: k.date(e.added) }), cls: 'kev-exposure' }),
    section(k, 'series', k.t('kev_series_h'), h('ol', { class: 'pairs series-list' }, series.map((s0) => {
      const [ex, an] = s0.kev[cve];
      return figRow('li', {}, share(k, (ex / an) * 100), k.date(s0.date), [basis(k.t('kev_row_basis', { exposed: k.num(ex), announced: k.num(an) }))]);
    })), { note: k.t('kev_series_note') }),
    section(k, 'versions', k.t('kev_versions_h'), [
      h('ul', { class: 'ranges' }, e.ranges.map((r) => h('li', {}, h('span', { class: 'r-product' }, productName(k, r.product)), ' ', h('bdi', { dir: 'ltr', class: 'r-range' }, rangeText(r))))),
      h('p', { class: 'fix' }, k.t('kev_fix', { product })),
      e.due ? h('p', { class: 'source' }, k.t('kev_due', { date: k.date(e.due) })) : null,
    ], { note: k.t('kev_versions_note') }),
    section(k, 'cite', k.t('kev_cite_h'), kevCite(k, R, e, x), { cls: 'cite-sec' }),
    section(k, 'read', k.t('kev_sources_h'), h('ul', { class: 'refs' },
      h('li', {}, h('a', { href: `https://www.cisa.gov/known-exploited-vulnerabilities-catalog?search_api_fulltext=${encodeURIComponent(cve)}`, rel: 'noopener' }, k.t('src_kev'))),
      h('li', {}, h('a', { href: `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(cve)}`, rel: 'noopener' }, k.t('src_nvd'))),
      vendor ? h('li', {}, h('a', { href: vendor, rel: 'noopener' }, k.t('kev_src_vendor'))) : null,
      h('li', {}, h('a', { href: k.href('readiness/') }, k.t('readiness_back'))),
      h('li', {}, h('a', { href: k.href('readiness/feed.xml') }, k.t('readiness_feed_note'))))),
  ];
  return { active: 'readiness', title: `${e.cve} · ${product}`, description: `${standfirst} ${k.t('kev_cite', { pct: k.pct(x.share), place: k.t('in_GCC'), product, cve })}.`, main };
}

/* ---------- the CIS Controls: what can be seen from outside for each safeguard ---------- */

// The evidence for one safeguard in one place: each check it rests on with its share of domains passing, and each
// figure of the readiness index with its share of sites meeting it. Every share reads the same way: what meets it.
function cisEvidenceRow(k, place, x) {
  const label = x.kind === 'check'
    ? h('a', { href: k.href(`standards/${SLUGS[x.id]}/`) }, k.P(k.B.checks[x.id].short))
    : h('a', { href: k.href(readinessRel(place)) }, k.t(`cis_ev_${x.id}`));
  if (x.pending) return figRow('li', {}, k.t('no_data'), label, [basis(k.t('cis_pending'))]);
  const counts = x.kind === 'check' ? k.t('of_count', { pass: k.num(x.pass), measured: k.num(x.of) }) : k.t('cis_ev_sites', { pass: k.num(x.pass), sites: k.words(x.of, 'w_site') });
  return figRow('li', {}, x.of ? share(k, x.share) : k.t('no_data'), label, x.of ? [basis(counts)] : null);
}

function cisList(k, place) {
  const C = k.B.cis;
  return h('ol', { class: 'cis-list' }, cisFigures(C, k.D.summary, k.D.readiness, place).map((g) => h('li', { class: 'cis-sg', id: `cis-${g.id.replace('.', '-')}` },
    h('div', { class: 'cis-head' },
      h('h3', { class: 'cis-h' }, h('span', { class: 'cis-n' }, ltr(g.id)), ' ', h('span', { class: 'cis-t' }, k.P(g.title))),
      h('p', { class: 'cis-c small soft' }, ltr(`CIS ${g.control}`), ' ', k.P(C.controls[g.control]), ' ', h('span', { class: 'cis-ig' }, k.t('cis_ig', { n: Math.min(...g.ig) })))),
    h('ul', { class: 'cis-ev' }, g.evidence.map((x) => cisEvidenceRow(k, place, x))))));
}

function cisCredit(k) {
  return h('p', { class: 'source' }, k.t('cis_credit'), ' ',
    h('a', { href: k.B.cis.source, rel: 'noopener' }, k.t('cis_more')), ' ',
    h('a', { href: k.B.cis.licence, rel: 'license noopener' }, k.t('cis_licence')));
}

// The section on the page of a state: its own figures against each safeguard, never another state's.
function cisSection(k, cc) {
  return section(k, 'cis', k.t('cis_h_state', { place: k.t(`in_${cc}`) }), [cisList(k, cc), h('p', {}, h('a', { href: k.href('cis/') }, k.t('cis_page_more'))), cisCredit(k)], { note: k.t('cis_note') });
}

function viewCis(k) {
  const s = k.D.summary;
  const states = Object.keys(k.B.scope.countries);
  const standfirst = k.t('cis_intro', { place: k.t('in_GCC') });
  const main = [
    cover(k, { lines: [k.t('cis_title')], standfirst }),
    s ? section(k, 'cis', k.t('cis_h_state', { place: k.t('in_GCC') }), [cisList(k, 'GCC'), cisCredit(k)], { note: k.t('cis_note') }) : null,
    section(k, 'cis-states', k.t('cis_states'), placesNav(k, states, (c) => `${k.href(`countries/${c.toLowerCase()}/`)}#cis`, null, k.t('cis_states'))),
  ];
  return { active: 'standards', title: k.t('cis_title'), description: standfirst, main };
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
    h('span', {}, `${k.t('report_title')}${k.lang === 'ar' ? '،' : ','} ${k.date(R.date)}`),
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
  const of = (n, all) => k.t('of_count', { pass: k.num(n), measured: k.num(all) });
  const key = (v, label, detail) => figRow('li', {}, share(k, v), label, detail ? [basis(detail)] : null);
  const front = sheet('cover-sheet',
    h('p', { class: 'r-name' }, mark(), name),
    h('h1', { class: 'r-title' }, k.t('report_title')),
    h('p', { class: 'r-kicker' }, k.t('report_kicker')),
    h('p', { class: 'r-date' }, k.t('report_census', { date: k.date(R.date) })),
    h('p', { class: 'r-intro' }, k.t('report_intro')),
    h('h2', { class: 'r-h' }, k.t('report_key_h')),
    h('ul', { class: 'r-keys' },
      key((g.sites / g.live) * 100, k.t('report_key_sites'), of(g.sites, g.live)),
      kev ? key(kev.x.share, rich(k, 'report_key_kev', { product: productName(k, kev.e.product), cve: cveId(kev.e.cve) }, []), k.t('kev_row_basis', { exposed: k.num(kev.x.exposed), announced: k.num(kev.x.announced) })) : null,
      eol ? key((eol[1].eol / eol[1].versioned) * 100, rich(k, 'report_key_eol', { product: productName(k, eol[0]) }, []), k.t('eol_row_basis', { eol: k.num(eol[1].eol), versioned: k.num(eol[1].versioned) })) : null,
      key((g.announce.version / g.sites) * 100, k.t('report_key_version'), k.t('announce_of', { n: k.num(g.announce.version), sites: k.num(g.sites) }))),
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
          h('td', { class: 'n share' }, share(k, x.share), bar(x.share)),
          h('th', { scope: 'row' }, h('span', { class: 'r-cve' }, productName(k, e.product), ' ', cveId(e.cve)), h('span', { class: 'r-sub', dir: 'ltr', lang: 'en' }, e.name), e.ransomware === 'Known' ? h('span', { class: 'flag' }, k.t('kev_ransomware')) : null),
          h('td', { class: 'n' }, of(x.exposed, x.announced)),
          h('td', { class: 'n' }, k.date(e.added)));
      }))),
    silent.length && i === chunks.length - 1 ? h('p', { class: 'r-note' }, silentText(k, silent)) : null));
  const eolRows = eolItems(g);
  const a = g.announce;
  const softSheet = sheet('',
    sheetHead(k, R, ++n),
    h('h2', { class: 'r-h2' }, k.t('report_eol_h')),
    h('p', { class: 'r-note' }, k.t('eol_note')),
    h('table', { class: 'r-table' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'n' }, k.t('report_col_share')), h('th', { scope: 'col' }, k.t('report_col_product')), h('th', { scope: 'col', class: 'n' }, k.t('report_col_eol')), h('th', { scope: 'col' }, k.t('report_col_cycles')))),
      h('tbody', {}, eolRows.map(([id, x]) => h('tr', {},
        h('td', { class: 'n share' }, share(k, (x.eol / x.versioned) * 100), bar((x.eol / x.versioned) * 100)),
        h('th', { scope: 'row' }, productName(k, id)),
        h('td', { class: 'n' }, of(x.eol, x.versioned)),
        h('td', {}, ltr(Object.entries(x.cycles || {}).sort((p0, p1) => p1[1] - p0[1]).slice(0, 3).map(([c]) => c).join(', '))))))),
    h('h2', { class: 'r-h2' }, k.t('report_announce_h')),
    h('p', { class: 'r-note' }, k.t('announce_note')),
    h('table', { class: 'r-table' },
      h('tbody', {}, [['announce_server', a.server], ['announce_version', a.version], ['announce_cms', a.cms], ['announce_front', a.front]].map(([key0, n]) => h('tr', {},
        h('td', { class: 'n share' }, share(k, (n / g.sites) * 100), bar((n / g.sites) * 100)),
        h('th', { scope: 'row' }, k.t(key0)),
        h('td', { class: 'n' }, of(n, g.sites)))))));
  const cisSheet = k.D.summary ? sheet('',
    sheetHead(k, R, ++n),
    h('h2', { class: 'r-h2' }, k.t('cis_h_state', { place: k.t('in_GCC') })),
    h('p', { class: 'r-note' }, k.t('cis_note')),
    h('table', { class: 'r-table compact' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'n' }, k.t('report_col_share')), h('th', { scope: 'col' }, k.t('cis_col_evidence')), h('th', { scope: 'col', class: 'n' }, k.t('cis_col_count')))),
      cisFigures(k.B.cis, k.D.summary, R, 'GCC').map((g) => h('tbody', {},
        h('tr', { class: 'group' }, h('th', { colspan: 3, scope: 'colgroup' }, h('span', { class: 'r-sg' }, ltr(g.id), ' ', k.P(g.title)), ' ', h('span', { class: 'r-ig' }, k.t('cis_ig', { n: Math.min(...g.ig) })))),
        g.evidence.map((x) => h('tr', {},
          h('td', { class: 'n share' }, x.of ? [share(k, x.share), bar(x.share)] : k.t('no_data')),
          h('th', { scope: 'row' }, x.kind === 'check' ? k.P(k.B.checks[x.id].short) : k.t(`cis_ev_${x.id}`)),
          h('td', { class: 'n' }, x.of ? of(x.pass, x.of) : '')))))),
    h('p', { class: 'r-note' }, k.t('cis_credit'))) : null;
  const year = R.date.slice(0, 4);
  const cite = (lang) => k.tl('report_cite', lang, { author: tr(k.B.project.author, lang), year, name: lang === 'ar' ? k.B.project.name_ar : k.B.project.name_en, date: dateLong(R.date, lang), url: k.abs(REPORT_REL, lang) });
  const src = (R.sources || {});
  const source = (key0, x, url) => h('li', {}, h('span', {}, k.t(key0)), ' ', ltr(url), x && x.fetched ? [' ', h('span', {}, k.t('src_read', { date: k.date(String(x.fetched).slice(0, 10)) }))] : null);
  const methodSheet = sheet('',
    sheetHead(k, R, ++n),
    h('h2', { class: 'r-h2' }, k.t('report_method_h')),
    k.B.ui.readiness_how.map((x) => h('p', { class: 'r-p' }, k.P(x))),
    h('p', { class: 'r-p' }, k.t('report_states')),
    h('h2', { class: 'r-h2' }, k.t('readiness_sources_h')),
    h('ul', { class: 'r-sources' },
      source('src_kev', src.kev, 'cisa.gov/known-exploited-vulnerabilities-catalog'),
      source('src_nvd', src.nvd, 'nvd.nist.gov'),
      source('src_eol', src.eol, 'endoflife.date')),
    h('h2', { class: 'r-h2' }, k.t('report_cite_h')),
    h('div', { class: 'cite-issue' }, bothWays(k).map((lang) => { const [before, after = ''] = cite(lang).split(k.abs(REPORT_REL, lang)); return quoteBox(lang, h('p', {}, before, ltr(k.abs(REPORT_REL, lang)), after)); }), copies(k, bothWays(k))),
    h('p', { class: 'r-imprint' }, k.t('foot_note'), ' ', k.t('foot_imprint')));
  const bar0 = h('div', { class: 'report-bar' },
    h('p', {}, k.t('report_page_note')),
    h('ul', {},
      h('li', {}, h('a', { class: 'btn', href: reportPdf(k.lang), download: '' }, k.t('report_pdf'))),
      h('li', {}, h('a', { href: reportPdf(k.other), download: '', hreflang: k.other }, k.t('report_pdf_other'))),
      h('li', {}, h('button', { type: 'button', class: 'textbtn', 'data-print': '', hidden: true }, k.t('report_print')))));
  const main = [
    bar0,
    h('div', { class: 'sheets' }, front, kevSheets, softSheet, cisSheet, methodSheet),
  ];
  return { active: 'readiness', title: `${k.t('report_title')} · ${k.date(R.date)}`, description: k.t('report_intro'), main };
}

// The readiness on the home page: the newest exploited vulnerability the Gulf's sites announce a version for and
// the product most often past its support, each in the row of the figures, then the way to the whole page.
function readinessSection(k) {
  const R = k.D.readiness;
  const p = R ? R.places.GCC : null;
  const top = R ? R.kev.map((e) => ({ e, x: exposureOf(p, e.cve) })).find((r) => r.x) : null;
  const eol = p ? eolItems(p).sort((a, b) => b[1].eol - a[1].eol || b[1].versioned - a[1].versioned)[0] : null;
  const body = [
    top || eol ? h('ul', { class: 'facts pairs' },
      top ? figRow('li', {}, share(k, top.x.share), h('a', { href: `${k.href('readiness/')}#${top.e.cve.toLowerCase()}` }, productName(k, top.e.product), ' ', cveId(top.e.cve)), [
        // CISA names a vulnerability in English only, so the Arabic home page leaves the name to the readiness page.
        k.lang === 'en' ? h('span', { class: 'kev-name' }, top.e.name) : null,
        basis(k.t('kev_row_basis', { exposed: k.num(top.x.exposed), announced: k.num(top.x.announced) })),
        h('span', {}, k.t('kev_added', { date: k.date(top.e.added) })),
      ]) : null,
      eol ? figRow('li', {}, share(k, (eol[1].eol / eol[1].versioned) * 100), h('a', { href: `${k.href('readiness/')}#eol` }, rich(k, 'eol_home_label', { product: productName(k, eol[0]) }, [])), [
        basis(k.t('eol_row_basis', { eol: k.num(eol[1].eol), versioned: k.num(eol[1].versioned) })),
      ]) : null) : h('p', { class: 'lead' }, k.t(R ? 'kev_none' : 'readiness_pending')),
    R ? h('p', { class: 'source' }, measuredLine(k, R, 'GCC')) : null,
    h('p', { class: 'more' },
      h('a', { href: k.href('readiness/') }, k.t('readiness_more')), ' ',
      h('a', { href: k.href(REPORT_REL) }, k.t('readiness_report_link')), ' ',
      h('a', { href: k.href('cis/') }, k.t('cis_home_link'))),
  ];
  return section(k, 'ready', k.t('readiness_title'), body, { note: k.t('readiness_home_note') });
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
  const film = (lang) => {
    const base = `/film/gbaseline-film-${lang}`;
    return h('section', { class: 'film', 'aria-labelledby': `film-${lang}-h` },
      h('h2', { id: `film-${lang}-h` }, k.t(lang === 'ar' ? 'film_ar' : 'film_en')),
      h('div', { class: 'film-box' }, filmVideo(k, lang)),
      h('ul', { class: 'downloads' },
        h('li', {}, h('a', { href: `${base}.mp4`, download: '' }, k.t('film_dl_mp4'))),
        h('li', {}, h('a', { href: `${base}.vtt`, download: '' }, k.t('film_dl_vtt'))),
        h('li', {}, h('a', { href: `${base}.srt`, download: '' }, k.t('film_dl_srt')))));
  };
  const main = [
    cover(k, { lines: [k.t('film_title')], standfirst: k.t('film_intro') }),
    h('div', { class: 'wrap films' }, bothWays(k).map(film)),
    section(k, 'since', k.t('film_since_h'), h('p', {}, k.t('film_since'))),
    section(k, 'made', k.t('film_about_h'), h('ul', { class: 'bullets' }, k.B.ui.film_about.map((x) => h('li', {}, k.P(x))))),
  ];
  return { active: null, title: k.t('film_title'), description: k.t('film_intro'), main };
}

/* ---------- not found ---------- */

function viewNotFound(k) {
  const action = h('p', { class: 'actions' }, h('a', { class: 'btn', href: k.href('') }, k.t('nf_home')), h('a', { class: 'textbtn', href: k.href('issues/') }, k.t('issues_title')));
  return { active: null, title: k.t('nf_title'), description: k.t('nf_body'), main: [cover(k, { lines: [k.t('nf_title')], standfirst: k.t('nf_body'), action })] };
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
  else if (r.page === 'about') v = viewAbout(k);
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
    header(k, v.active),
    h('main', { id: 'main', tabindex: '-1' }, v.main),
    footer(k),
    // The report is a sheet to print, so nothing opens over it.
    r.page === 'report' ? null : noticeBox(k),
    r.page === 'home' ? tourBox(k) : null);
  return { ...v, body, k };
}
