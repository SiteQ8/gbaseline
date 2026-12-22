import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const readJson = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
export const ARABIC = /[\u0600-\u06FF]/;
const stripPlaceholders = (s) => s.replace(/\{[^}]*\}/g, '');
// Version numbers such as 1.3 or 3.5 are numbers, and names such as security.txt or crt.sh are names: neither is punctuation.
const stripVersions = (s) => s.replace(/\d+(?:\.\d+)+/g, '');
const stripNames = (s) => s.replace(/[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, 'NAME');
const clean = (s) => stripNames(stripVersions(stripPlaceholders(s)));
export const sentencePeriods = (s) => (clean(s).match(/\./g) || []).length;
export const digits = (s) => (stripPlaceholders(s).match(/\d+/g) || []).sort();
const latinTokens = (s) => clean(s).match(/[A-Za-z][A-Za-z0-9/&+-]*/g) || [];

// Words readers stumbled on, each with a plain one in its place: a domain in use is نطاق نشط, a resolver is خادم DNS,
// the readiness index is مؤشر الجاهزية, a security fix is a تحديث, and a photograph anyone may use says so. The site is
// a weekly report on internet domains with data files to download, never an "open measurement" of "public domains" with
// "open data", which are English in Arabic letters. Two of the rest read two ways without vowel marks: عامين is also "two years", and in تظهر إصدارا nobody can
// tell whether the site shows a version or a version shows.
const RETIRED = /مفتوح|النطاقات العامة|عامين|المقيس|الصفحة الأولى|تظهر (?:إصدار|رقم|نوع|نظام|الإصدار|أحدث)|استعدادية|الملك العام|كتالوج|ترقيع|إصدار(ا|ات)? مصاب|نطاق(ا|ان|ات)? (حي|حية|حيا|حيان)(?![ء-ي])|المحلل|محللين|محللان|مصافحة|يصافح|مدخل BibTeX|الماسح|وكيل مستخدم|وسم المولد|غير حاسم/;
const words = (s) => s.split(/\s+/).filter(Boolean).length;
// The sentence with a word in place of each placeholder, version and name, so only its own marks are left to read.
const shape = (s) => stripNames(s.replace(/\{[^}]*\}/g, 'س').replace(/\d+(?:\.\d+)+/g, '1'));

// What holds for any Arabic on the site: a comma parts clauses and the items of a list, a colon opens a list, neither
// has a space before it and both have one after, and nothing runs on so long that the reader loses its start.
function arabicProse(ar, where) {
  assert.ok(ARABIC.test(ar), `${where}: Arabic text expected`);
  const s = shape(ar);
  assert.ok(!/[؛,;]/.test(s), `${where}: the Arabic comma parts the clauses, with no semicolon and no Latin comma`);
  assert.ok(!/\s[،:.؟]/.test(s), `${where}: no space before a mark`);
  assert.ok(!/[،:](?=\S)/.test(s), `${where}: a space after a comma or a colon`);
  assert.ok(!/\s{2}|[\u00A0\u2000-\u200A\u202F]/.test(ar), `${where}: one plain space between words`);
  // A one letter word leans on the next one, so an Arabic word stands before every Latin name, and two bare numbers
  // never stand side by side with only a comma between them.
  assert.ok(!/(?:^|[\s(])[وفبكل][A-Za-z]/.test(ar), `${where}: a one letter Arabic word leans on a Latin one`);
  assert.ok(!/(?:\{(?:n|issue)\}|\d)،\s*(?:\{date\}|\d)/.test(ar), `${where}: two numbers with only a comma between them`);
  assert.ok(!RETIRED.test(ar), `${where}: "${(ar.match(RETIRED) || [])[0]}" has a plainer word`);
  for (const run of s.split(/[،:.؟()]/)) assert.ok(words(run) <= 20, `${where}: ${words(run)} words without a pause in "${run.trim()}"`);
  for (const tok of latinTokens(ar)) assert.match(tok, /^[A-Z0-9]/, `${where}: stray lowercase Latin word "${tok}"`);
}

// Arabic sentences: each one is whole and ends with a full stop, and none opens with the connective that would have
// joined it to the one before.
export function arabicSentence(ar, where) {
  arabicProse(ar, where);
  assert.ok(ar.trim().endsWith('.'), `${where}: must end with a period`);
  const parts = shape(ar).trim().split(/(?<=\.)\s+/);
  for (const p of parts) assert.ok(words(p) <= 36, `${where}: a sentence of ${words(p)} words`);
  for (const p of parts.slice(1)) assert.ok(!OPENS_JOINED.test(p), `${where}: "${p.slice(0, 24)}" belongs to the sentence before it`);
}

// و or ف standing for "and" or "so" at the head of a sentence, and not the first letter of a word such as وصلت or في.
export const OPENS_JOINED = /^(?:و(?=ال|لا |لم |لن |قد |هذ|هو |هي |كل |في |من |على |إذا |إن |ي[ء-ي]{3})|ف(?=ال|لا |لم |لن |قد |إن |هو |هي |كل |ي[ء-ي]{3})(?!يديو))/;

// An Arabic label, title or question: no period at all, the same marks and token rules.
export function arabicLabel(ar, where) {
  arabicProse(ar, where);
  assert.equal(sentencePeriods(ar), 0, `${where}: a label carries no period`);
}

export function pair(en, ar, where) {
  assert.ok(en && ar, `${where}: both languages required`);
  assert.ok(!ARABIC.test(en), `${where}: English text contains Arabic`);
  assert.deepEqual(digits(ar), digits(en), `${where}: every number must survive translation`);
}

export function pairs(value, path = '$', out = []) {
  if (Array.isArray(value)) value.forEach((v, i) => pairs(v, `${path}[${i}]`, out));
  else if (value && typeof value === 'object') {
    if (typeof value.en === 'string' && typeof value.ar === 'string') out.push({ en: value.en, ar: value.ar, path });
    for (const [k, v] of Object.entries(value)) if (k !== 'en' && k !== 'ar') pairs(v, `${path}.${k}`, out);
  }
  return out;
}

const TEXT = new Set(['.js', '.mjs', '.json', '.md', '.html', '.css', '.txt', '.xml', '.svg', '.yml', '.csv', '']);
// Dot folders other than these two hold local state, not the project.
export const localDir = (name) => name === 'node_modules' || (name.startsWith('.') && name !== '.github' && name !== '.well-known');
const SKIP_FILES = new Set(['PRODUCT.md', 'DESIGN.md']);

// The files of the project: what git tracks or would add, so the working data of a run (the inventory of names and
// the scanned rows, both ignored) is never read as the project's own text. Outside a git checkout, every file.
export function repoFiles() {
  const git = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
  if (git.status === 0 && git.stdout) return [...new Set(git.stdout.split('\0').filter(Boolean))].filter((f) => existsSync(join(root, f)) && !f.split('/').slice(0, -1).some(localDir) && !SKIP_FILES.has(f));
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (SKIP_FILES.has(name)) continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) { if (!localDir(name)) walk(p); }
      else out.push(relative(root, p));
    }
  };
  walk(root);
  return out;
}

export function textFiles() {
  return repoFiles().filter((f) => { const name = f.split('/').pop(); return TEXT.has(extname(name)) || ['LICENSE', 'CNAME', '.gitignore', '.nojekyll'].includes(name); });
}

// An offline resolver: answers come from a table keyed "name TYPE", optionally per provider.
export function fakeResolver(table, { providers = {} } = {}) {
  const calls = [];
  return {
    calls,
    stats: { queries: 0, network: 0, failures: 0 },
    async query(name, type, opts = {}) {
      calls.push(`${name} ${type}${opts.provider ? ` @${opts.provider}` : ''}${opts.cd ? ' cd' : ''}`);
      const key = `${name} ${type}`;
      const scoped = opts.provider && providers[opts.provider] && providers[opts.provider][key + (opts.cd ? ' cd' : '')];
      const hit = scoped || table[key + (opts.cd ? ' cd' : '')] || table[key];
      if (!hit) return { status: 'NOERROR', ad: false, answers: [], authority: [], provider: opts.provider || 'cloudflare' };
      if (typeof hit === 'string') return { status: hit, ad: false, answers: [], authority: [], provider: opts.provider || 'cloudflare' };
      return { status: hit.status || 'NOERROR', ad: Boolean(hit.ad), answers: (hit.answers || []).map((d) => ({ name, ttl: 300, data: d, text: type === 'TXT' ? d : undefined })), authority: [], provider: opts.provider || 'cloudflare' };
    },
  };
}
