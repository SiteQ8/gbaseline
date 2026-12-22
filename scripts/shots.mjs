// The pictures in the README, taken the way a visitor sees the site: the printed pages in docs/ served locally,
// and the check page from the live site, because only the live check server can answer it.
//
//   npm run shots        writes .github/media/*.jpg
//
// Needs Playwright, and the network for the check page. Motion is switched off so each shot is the settled page.
// The sample domain is example.com, which is reserved for documentation, so no organisation is shown with results.
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_MODULE || 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const media = join(root, '.github/media');
const project = JSON.parse(readFileSync(join(root, 'data/src/project.json'), 'utf8'));
const PORT = 8781;
const local = (path) => `http://127.0.0.1:${PORT}${path}`;
const live = (path) => `https://${project.domain}${path}`;
const SAMPLE = 'example.com';
const NAVY = '#0f1928';
const JPEG = { type: 'jpeg', quality: 84 };

mkdirSync(media, { recursive: true });
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', join(root, 'docs')], { stdio: 'ignore' });
// Wait until the port answers. A plain socket, because a request to a server still starting can fail noisily.
const listening = () => new Promise((resolve) => {
  const socket = connect(PORT, '127.0.0.1', () => { socket.end(); resolve(true); });
  socket.on('error', () => resolve(false));
});
for (let i = 0; i < 50 && !(await listening()); i += 1) await new Promise((r) => setTimeout(r, 100));

// Behind a proxy that inspects TLS the certificates are the proxy's own, so only then are they not checked.
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROME || undefined,
  args: ['--no-sandbox'],
  proxy: proxy ? { server: proxy, bypass: '127.0.0.1,localhost' } : undefined,
});

// Fonts loaded and nothing left moving.
async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))), new Promise((r) => setTimeout(r, 4000))]));
}

async function open(url, { width = 1440, height = 900, scale = 1 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: 'reduce', ignoreHTTPSErrors: Boolean(proxy) });
  // The pictures show the pages as a returning reader sees them.
  await context.addInitScript(() => localStorage.setItem('gbaseline-notice', '1'));
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  await settle(page);
  return { page, done: () => context.close() };
}

// The live check is ready once every standard has its row and the status line is empty again.
async function checked(page) {
  await page.waitForFunction(() => document.querySelectorAll('.res li').length === 13 && !document.querySelector('.status').textContent, null, { timeout: 90000 });
  await settle(page);
}

// The lowest line at or above a height that runs through no paragraph, heading, row or button, so a shot never ends
// halfway through a sentence, or on a heading whose text is left out.
function cleanCut(height) {
  const blocks = [...document.querySelectorAll('main :is(p, h1, h2, h3, li, blockquote, figcaption, button, img, .btn, .places a)')]
    .map((e) => ({ e, box: e.getBoundingClientRect() })).filter(({ box }) => box.height > 0)
    .map(({ e, box }) => ({ top: box.top + scrollY, bottom: box.bottom + scrollY, left: box.left, right: box.right, heading: /^H[23]$/.test(e.tagName) && box.height > 4 }));
  const ends = blocks.filter((x) => x.bottom <= height && !x.heading).map((x) => x.bottom).sort((p, q) => q - p);
  const below = (h, y) => blocks.some((x) => !x.heading && x.top >= h.bottom - 1 && x.bottom <= y && x.left < h.right && x.right > h.left);
  for (const y of ends) {
    if (blocks.some((x) => x.top < y && x.bottom > y + 1)) continue;
    // A heading in either column needs some of its own text in the shot too.
    if (blocks.some((h) => h.heading && h.bottom <= y && !below(h, y))) continue;
    // Rows that touch leave no gap to end in, so the shot takes in only the edge of the next one.
    const next = Math.min(...blocks.map((x) => x.top).filter((top) => top >= y - 1), y + 48);
    return Math.round(y + Math.max(8, next - y - 8));
  }
  return height;
}

async function save(name, page, options = {}) {
  const path = join(media, `${name}.jpg`);
  await page.screenshot({ path, ...JPEG, ...options });
  console.log(`shots: .github/media/${name}.jpg`);
}

async function grab(url, opts = {}, prepare) {
  const { page, done } = await open(url, opts);
  if (prepare) await prepare(page);
  const buffer = await page.screenshot({ type: 'png' });
  await done();
  return `data:image/png;base64,${buffer.toString('base64')}`;
}

// A plain page that lays pictures out on the navy of the site, photographed as one image.
async function board(name, html, width, background = NAVY) {
  const context = await browser.newContext({ viewport: { width, height: 400 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.setContent(`<!doctype html><html><head><style>
    html, body { margin: 0; background: ${background}; }
    .row { display: flex; gap: 40px; justify-content: center; align-items: flex-start; padding: 48px; }
    .row img { display: block; height: auto; }
    .phone img { width: 360px; border-radius: 34px; border: 10px solid #1d2a3d; }
    .sheet img { width: 470px; box-shadow: 0 18px 40px rgba(0, 0, 0, 0.45); }
  </style></head><body>${html}</body></html>`, { waitUntil: 'load' });
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  await save(name, page, { fullPage: true });
  await context.close();
}

try {
  // Desktop: the top of each page, cut below the last whole block that fits the height asked for.
  const desktop = [
    ['home-en', local('/en/'), 1000],
    ['home-ar', local('/'), 1000],
    ['state-en', local('/en/countries/kw/'), 960],
    ['standard-en', local('/en/standards/pq-kex/'), 1180],
    ['readiness-en', local('/en/readiness/'), 960],
    ['check-en', live(`/en/check/?d=${SAMPLE}`), 1360],
  ];
  // The window stays 900 high whatever the cut, as most readers have it.
  for (const [name, url, height] of desktop) {
    const { page, done } = await open(url);
    if (name.startsWith('check')) await checked(page);
    const cut = await page.evaluate(cleanCut, height);
    await save(name, page, { fullPage: true, clip: { x: 0, y: 0, width: 1440, height: cut } });
    await done();
  }
  {
    const { page, done } = await open(local('/en/'), { height: 1200 });
    const path = join(media, 'figures-en.jpg');
    const box = await page.locator('#figures').boundingBox();
    await page.screenshot({ path, ...JPEG, fullPage: true, clip: { x: 60, y: box.y, width: 1320, height: box.height } });
    console.log('shots: .github/media/figures-en.jpg');
    await done();
  }

  // Three phones, in Arabic: the home page, the live check and the page of one standard.
  const phone = { width: 390, height: 844, scale: 2 };
  const phones = [
    await grab(local('/'), phone),
    await grab(live(`/check/?d=${SAMPLE}`), phone, async (page) => {
      await checked(page);
      await page.evaluate(() => window.scrollTo(0, document.querySelector('.result').getBoundingClientRect().top + window.scrollY - 16));
    }),
    await grab(local('/standards/pq-kex/'), phone),
  ];
  await board('phones-ar', `<div class="row">${phones.map((src) => `<div class="phone"><img src="${src}" alt=""></div>`).join('')}</div>`, 1360);

  // The readiness report as it prints: the cover in each language and the first sheet of the table.
  const sheets = [];
  for (const [path, index] of [['/en/readiness/report/', 0], ['/en/readiness/report/', 1], ['/readiness/report/', 0]]) {
    const { page, done } = await open(local(path), { width: 900, height: 1200, scale: 2 });
    await page.emulateMedia({ media: 'print' });
    const buffer = await page.locator('.sheet').nth(index).screenshot({ type: 'png' });
    sheets.push(`data:image/png;base64,${buffer.toString('base64')}`);
    await done();
  }
  // A lighter ground than the cover, so the navy sheets still read as paper.
  await board('report', `<div class="row">${sheets.map((src) => `<div class="sheet"><img src="${src}" alt=""></div>`).join('')}</div>`, 1600, '#25324a');
} finally {
  await browser.close();
  server.kill();
}
