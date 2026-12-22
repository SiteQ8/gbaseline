import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { root, textFiles, readJson, pairs, pair, arabicLabel } from './helpers.mjs';
import { parseSecurityTxt } from '../docs/assets/engine/records.js';
import { readText, PROVENANCE_KEY } from '../scripts/og.mjs';
import { loadData, renderSite, checkSite, CSP, cspFor } from '../scripts/prerender.mjs';
import { routes, pathOf, LANGS, reportChunks, rowRoom, SHEET_ROOM } from '../docs/assets/views.js';

const read = (p) => readFileSync(join(root, p), 'utf8');
const html = read('docs/index.html');
const views = read('docs/assets/views.js');
const site = read('docs/assets/site.js');
const css = read('docs/assets/styles.css') + read('docs/assets/fonts.css');
const project = readJson('data/src/project.json');
const ui = readJson('data/src/ui.json');
const { pictures } = readJson('data/src/pictures.json');

// Every page the printer wrote, as paths under docs/.
function pages() {
  const out = [];
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) { if (!['assets', 'fonts', 'img', 'data'].includes(n)) walk(p); } else if (n.endsWith('.html')) out.push(relative(join(root, 'docs'), p)); } };
  walk(join(root, 'docs'));
  return out;
}

test('every page is printed from the data, and the printed pages are current', () => {
  const data = loadData(root);
  const want = Object.keys(renderSite(data)).filter((f) => f.endsWith('.html')).sort();
  assert.deepEqual(pages().sort(), want, 'the pages on disk are exactly the pages the data prints');
  const { stale, extra } = checkSite(renderSite(data), join(root, 'docs'));
  assert.deepEqual([...stale, ...extra], [], 'run node scripts/prerender.mjs');
  assert.ok(want.length >= 2 * (1 + 1 + 6 + 1 + 13 + 3), 'both languages, the home page, the states, the standards, the check, the method and the issues');
});

test('every page declares the same strict CSP, whose only outside connections are the two resolvers and the check server', () => {
  const B = JSON.parse(read('docs/data/bundle.json'));
  const csp = cspFor(B);
  const server = B.project.probe ? ` ${new URL(B.project.probe).origin}` : '';
  assert.ok(!B.project.probe || /^https:\/\/[a-z0-9.-]+$/.test(B.project.probe), 'the check server is an https origin with no path');
  assert.equal(CSP, cspFor(null));
  assert.match(csp, /default-src 'self'; script-src 'self'; style-src 'self'/);
  assert.ok(csp.includes(`connect-src 'self' https://cloudflare-dns.com https://dns.google${server};`), 'nothing else is ever contacted');
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /base-uri 'self'/);
  assert.match(csp, /form-action 'self'/, 'the check form posts to this site only');
  assert.ok(!/unsafe-/.test(csp));
  for (const p of pages()) assert.ok(read(`docs/${p}`).includes(`<meta http-equiv="Content-Security-Policy" content="${csp}">`), p);
});

test('Arabic at the root and English under /en/, own assets only, no inline code or styles', () => {
  for (const p of pages()) {
    const h = read(`docs/${p}`);
    const en = p.startsWith('en/');
    assert.match(h, en ? /<html lang="en" dir="ltr">/ : /<html lang="ar" dir="rtl">/, p);
    for (const a of ['/assets/site.js', '/assets/styles.css', '/assets/fonts.css', '/favicon.svg']) assert.ok(h.includes(a), `${p}: ${a}`);
    const scripts = [...h.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/g)].map((m) => m[1]);
    assert.ok(scripts.every((attrs) => /type="application\/ld\+json"/.test(attrs)), `${p}: the only inline script is the dataset description, which never runs`);
    assert.ok(!/\sstyle=/.test(h), `${p}: no inline style attributes`);
    assert.ok(!/\son[a-z]+\s*=\s*["']/i.test(h), `${p}: no inline handlers`);
    const remote = [...h.matchAll(/(?:src|href)="(https?:[^"]+)"/g)].map((m) => m[1]).filter((u) => /\.(js|css|woff2?|jpe?g|png|svg)(\?|$)/.test(u));
    assert.deepEqual(remote, [], `${p}: no remote assets`);
    for (const m of h.matchAll(/(?:src|href)="(\/(?:assets|fonts|img|data)\/[^"#?]+)"/g)) assert.ok(existsSync(join(root, 'docs', m[1])), `${p}: ${m[1]} exists`);
  }
  for (const code of [views, site]) assert.ok(!/style=|\.innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(code), 'pages are built as trees of nodes, never markup strings, style attributes or eval');
  assert.ok(!/url\(\s*['"]?https?:/.test(css), 'fonts and images are self-hosted');
});

test('every page can be found: canonical, both languages, the sitemap and the dataset', { skip: !project.domain && 'no name yet' }, () => {
  const data = loadData(root);
  const all = routes(data.B, data.D);
  const sitemap = read('docs/sitemap.xml');
  for (const r of all) {
    for (const lang of LANGS) {
      const url = `https://${project.domain}${pathOf(lang, r.rel)}`;
      const h = read(`docs/${pathOf(lang, r.rel).slice(1)}index.html`);
      assert.ok(h.includes(`<link rel="canonical" href="${url}">`), `${url} names itself`);
      for (const l of LANGS) assert.ok(h.includes(`<link rel="alternate" hreflang="${l}" href="https://${project.domain}${pathOf(l, r.rel)}">`), `${url} links its ${l} version`);
      assert.ok(sitemap.includes(`<loc>${url}</loc>`), `${url} is in the sitemap`);
    }
  }
  for (const p of ['index.html', 'en/index.html']) {
    const ld = [...read(`docs/${p}`).matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)].map((m) => JSON.parse(m[1])).find((o) => o['@type'] === 'Dataset');
    assert.ok(ld, `${p}: the dataset is on the home page`);
    for (const k of ['name', 'alternateName', 'description', 'license', 'creator', 'spatialCoverage', 'variableMeasured', 'distribution']) assert.ok(ld[k], `${p}: the dataset has ${k}`);
    assert.equal(ld.spatialCoverage.length, 6, 'the six states');
    for (const d of ld.distribution) assert.ok(existsSync(join(root, 'docs', new URL(d.contentUrl).pathname)), `${d.contentUrl} exists`);
  }
  assert.ok(existsSync(join(root, 'docs/404.html')), 'a page for addresses that do not exist');
  assert.match(read('docs/404.html'), /<meta name="robots" content="noindex">/);
});

test('the site can be followed and read by machines: the feed, the structured data and llms.txt', { skip: !project.domain && 'no name yet' }, () => {
  const data = loadData(root);
  const latest = data.D.summary ? data.D.summary.issue : 0;
  for (const lang of ['ar', 'en']) {
    const feed = read(lang === 'ar' ? 'docs/feed.xml' : 'docs/en/feed.xml');
    assert.match(feed, /^<\?xml version="1.0" encoding="utf-8"\?>\n<feed xmlns="http:\/\/www\.w3\.org\/2005\/Atom"/, `${lang}: an Atom feed`);
    assert.equal((feed.match(/<entry>/g) || []).length, latest, `${lang}: one entry per issue`);
    if (latest) assert.ok(feed.includes(`<id>https://${project.domain}${lang === 'ar' ? '/' : '/en/'}issues/${latest}/</id>`), `${lang}: the latest issue leads the feed`);
    assert.ok(!/[<>]/.test(feed.replace(/<[^>]+>/g, '').replace(/&(lt|gt|amp|quot);/g, '')), `${lang}: the feed is well formed`);
    const page = read(lang === 'ar' ? 'docs/index.html' : 'docs/en/index.html');
    assert.ok(page.includes(`<link rel="alternate" type="application/atom+xml" title="${ui.feed_title[lang]}" href="${lang === 'ar' ? '/' : '/en/'}feed.xml">`), `${lang}: the home page announces the feed`);
  }
  const ld = (file) => [...read(file).matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  assert.deepEqual(ld('docs/index.html').map((o) => o['@type']), ['WebSite', 'Dataset'], 'the home page carries the site and the dataset');
  assert.deepEqual(ld('docs/standards/dmarc/index.html').map((o) => o['@type']), ['WebSite', 'BreadcrumbList', 'TechArticle']);
  assert.deepEqual(ld('docs/film/index.html').map((o) => o['@type']), ['WebSite', 'BreadcrumbList', 'VideoObject', 'VideoObject']);
  if (latest) {
    const issue = ld(`docs/issues/${latest}/index.html`);
    assert.deepEqual(issue.map((o) => o['@type']), ['WebSite', 'BreadcrumbList', 'Dataset']);
    assert.equal(issue[2].version, String(latest));
    assert.ok(issue[2].distribution.some((d) => d.contentUrl.endsWith(`/releases/download/issue-${latest}/latest.csv`)), 'the issue dataset points at its archived data');
  }
  const crumbs = ld('docs/en/countries/kw/index.html')[1].itemListElement.map((x) => x.item);
  assert.deepEqual(crumbs, [`https://${project.domain}/en/`, `https://${project.domain}/en/countries/`, `https://${project.domain}/en/countries/kw/`], 'the path to a state page');
  assert.match(read('docs/sitemap.xml'), /<video:video>[\s\S]*<video:content_loc>https:\/\/[^<]+\/film\/gbaseline-film-ar\.mp4<\/video:content_loc>/, 'the sitemap carries the film');
  const txt = read('docs/llms.txt');
  assert.ok(txt.startsWith(`# ${project.name_en} | ${project.name_ar}`), 'llms.txt opens with the name');
  for (const path of ['/data/open/latest.csv', '/standards/', '/issues/', '/feed.xml', '/en/feed.xml']) assert.ok(txt.includes(`https://${project.domain}${path}`), `llms.txt links ${path}`);
  assert.ok(!/[\u2013\u2014]/.test(txt), 'no dashes');
});

test('the published folder is complete', () => {
  const need = ['docs/.nojekyll', 'docs/favicon.svg', 'docs/fonts/OFL.txt', 'docs/data/bundle.json', 'LICENSE', 'NOTICE.md', 'README.md', 'SECURITY.md', 'CHANGELOG.md', 'CITATION.cff'];
  if (project.domain) need.push('docs/CNAME', 'docs/robots.txt', 'docs/sitemap.xml', 'docs/og.png');
  for (const f of need) assert.ok(existsSync(join(root, f)), f);
  for (const m of css.matchAll(/url\('\.\.\/fonts\/([^']+)'\)/g)) assert.ok(existsSync(join(root, 'docs/fonts', m[1])), m[1]);
  if (project.domain) assert.equal(read('docs/CNAME').trim(), project.domain);
});

test('once named, the site files agree with the name and the share card carries its provenance', { skip: !project.domain && 'no name yet' }, () => {
  const st = parseSecurityTxt(read('docs/.well-known/security.txt'));
  assert.ok(st.valid, `security.txt: ${st.problems.join(', ')}`);
  assert.match(read('docs/.well-known/security.txt'), new RegExp(`^Canonical: https://${project.domain.replace(/\./g, '\\.')}/\\.well-known/security\\.txt$`, 'm'));
  assert.ok(read('docs/robots.txt').includes(`Sitemap: https://${project.domain}/sitemap.xml`));
  assert.ok(read('docs/sitemap.xml').includes(`<loc>https://${project.domain}/</loc>`));
  assert.ok(html.includes(`<meta property="og:image" content="https://${project.domain}/og.png">`));
  const png = readFileSync(join(root, 'docs/og.png'));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], 'the share card is 1200 by 630');
  const note = readText(png)[PROVENANCE_KEY] || '';
  assert.match(note, /^Origin: /, 'the share card says how it was made');
  for (const p of pictures) assert.ok(note.includes(String(p.commons)), `the share card names the source of the photograph of ${p.state}`);
});

test('house style holds in every text file', () => {
  const dash = /[\u2010-\u2015]/;
  // Arabic is written without tanween or tashkeel, as most Arabic is read today.
  const marks = /[\u064B-\u0652\u0670]/;
  const banned = new RegExp(['cla' + 'ude', 'anthro' + 'pic', '\\bnb' + 'k\\b', 'co-authored' + '-by'].join('|'), 'i');
  for (const f of textFiles()) {
    const s = read(f);
    assert.ok(!dash.test(s), `${f}: no Unicode dashes`);
    assert.ok(!marks.test(s), `${f}: no tanween or tashkeel in the Arabic`);
    assert.ok(!banned.test(s), `${f}: no tool or employer attribution`);
  }
});

test('no published file names a domain', () => {
  const named = /[a-z0-9-]\.(gov|edu|ac|sch|med|com|co|org|net)\.(kw|sa|ae|qa|bh|om)\b/;
  for (const f of ['docs/data/summary.json', 'docs/data/history.json', 'docs/data/open/latest.csv', 'docs/data/open/history.csv', ...pages().map((p) => `docs/${p}`)]) {
    if (!existsSync(join(root, f))) continue;
    const s = read(f);
    assert.ok(!/"d"\s*:/.test(s) && !named.test(s), `${f} carries totals only`);
  }
  assert.ok(!existsSync(join(root, 'docs/data/hall.json')), 'no list of named domains is published');
  assert.ok(!spawnSync('git', ['ls-files', 'data/inventory'], { cwd: root, encoding: 'utf8' }).stdout.trim(), 'the inventory of names is never committed');
});

// A JPEG comment segment written right after the start of image, keyed like the share card's PNG chunk.
function jpegComments(buf) {
  const out = [];
  for (let i = 2; i + 4 <= buf.length && buf[i] === 0xff;) {
    const marker = buf[i + 1];
    if (marker === 0xda) break;
    const len = buf.readUInt16BE(i + 2);
    if (marker === 0xfe) out.push(buf.toString('latin1', i + 4, i + 2 + len));
    i += 2 + len;
  }
  return out;
}

test('one NASA night photograph for each state, credited in both languages and inside every file', () => {
  const dir = join(root, 'docs/img');
  const files = readdirSync(dir).filter((f) => /\.(jpe?g|png|webp|avif)$/i.test(f));
  const listed = pictures.flatMap((p) => Object.values(p.files).map((v) => v.file));
  assert.deepEqual(files.sort(), [...listed].sort(), 'every picture on disk is in the register, and every one in the register is on disk');
  assert.deepEqual(pictures.map((p) => p.state).sort(), Object.keys(readJson('data/src/scope.json').countries).sort(), 'one for each state');
  for (const p of pictures) {
    for (const k of ['alt', 'caption', 'credit']) { pair(p[k].en, p[k].ar, `${p.state}.${k}`); arabicLabel(p[k].ar, `${p.state}.${k}`); }
    assert.ok(p.alt.en.length > 30, `${p.state}: the alt text says what the picture shows`);
    for (const v of Object.values(p.files)) {
      const notes = jpegComments(readFileSync(join(dir, v.file))).filter((c) => c.startsWith(`${PROVENANCE_KEY}\0`));
      assert.equal(notes.length, 1, `${v.file} carries one origin note`);
      assert.match(notes[0], new RegExp(`\\0Origin: photograph of .+ at night, taken from the International Space Station by the NASA Expedition ${p.expedition} crew .+ public domain, from Wikimedia Commons page ${p.commons} .+ Not generated\\.$`), `${v.file} names its source and licence`);
    }
    assert.ok(read('NOTICE.md').includes(`curid=${p.commons}`), `NOTICE.md credits the photograph of ${p.state}`);
  }
});

test('one typeface under the Open Font License, and nothing that sets the states side by side', () => {
  const families = new Set([...css.matchAll(/font-family:\s*'([^']+)'/g)].map((m) => m[1]));
  assert.deepEqual([...families].sort(), ['Alexandria']);
  assert.match(read('docs/fonts/OFL.txt'), /Alexandria: Copyright/);
  for (const p of pages()) for (const m of read(`docs/${p}`).matchAll(/rel="preload" href="(\/fonts\/[^"]+)"/g)) assert.ok(existsSync(join(root, 'docs', m[1])), `${m[1]} is preloaded and exists`);
  assert.ok(!/compare|ranking/i.test(views), 'the site has no comparison of states');
});

test('the figures of the About page run to real chapters of the book in each language, in the order of the book', () => {
  const { books } = readJson('data/src/project.json');
  assert.deepEqual(Object.keys(books).sort(), ['ar', 'en']);
  for (const [lang, b] of Object.entries(books)) {
    const at = b.figures.map(([, chapter]) => chapter);
    assert.deepEqual(at, [...at].sort((x, y) => x - y), `${lang}: the lines never cross`);
    for (const chapter of at) assert.ok(b.chapters[chapter - 1], `${lang}: chapter ${chapter} exists`);
    for (const f of [`books-${lang}.webp`, `books-${lang}-800.webp`]) assert.ok(existsSync(join(root, 'docs/assets', f)), f);
    const page = read(`docs/${lang === 'ar' ? '' : 'en/'}about/index.html`);
    assert.ok(page.includes(b.url) && page.includes(b.name), `${lang}: the page leads to its book`);
    assert.equal((page.match(/<path d="M0 /g) || []).length, b.figures.length, `${lang}: a line for every figure`);
  }
});

test('every word the pages use is written in both languages', () => {
  const used = new Set([...views.matchAll(/\bt[l]?\('([a-z0-9_]+)'/g), ...site.matchAll(/\bt\('([a-z0-9_]+)'/g)].map((m) => m[1]));
  for (const k of used) assert.ok(ui[k], `ui.json has ${k}`);
  assert.ok(pairs(ui).length > 150, 'the interface strings are read as pairs');
});

test('a long table of vulnerabilities carries on to the next sheet instead of running off the page', () => {
  const row = (i) => ({ cve: `CVE-2030-${i}`, name: i % 2 ? 'Short name' : 'A name long enough to wrap onto a second line of the table', ransomware: i % 3 ? 'Unknown' : 'Known' });
  const rows = Array.from({ length: 40 }, (_, i) => row(i));
  const chunks = reportChunks(rows, true);
  assert.ok(chunks.length > 1);
  assert.deepEqual(chunks.flat().map((e) => e.cve), rows.map((e) => e.cve), 'every row once, in order');
  chunks.forEach((c, i) => {
    const used = c.reduce((t, e) => t + rowRoom(e), 0) + (i === chunks.length - 1 ? SHEET_ROOM.note : 0);
    assert.ok(used <= (i ? SHEET_ROOM.more : SHEET_ROOM.first), `sheet ${i + 1} holds what it can print`);
  });
  assert.deepEqual(reportChunks(rows.slice(0, 3), true).map((c) => c.length), [3], 'a short table stays on one sheet');
  assert.deepEqual(reportChunks([], false), [[]]);
});
