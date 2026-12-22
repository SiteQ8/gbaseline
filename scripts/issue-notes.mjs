// The notes of the release each weekly issue is archived as: the issue, its date, how many domains it measured
// and the Arabian Gulf's six headline figures in Arabic and English, each with how far it moved since the issue
// before and the link to its page. No domain is named.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CLAUSES, clauseShare } from '../docs/assets/engine/clauses.js';
import { tr, fill, percent, counted, dateLong } from '../docs/assets/engine/i18n.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// How far a figure moved, worked out on the figures as printed (one decimal), so the note agrees with them.
export function moved(now, then) {
  if (now === null || then === null) return null;
  return (Math.round(now * 10) - Math.round(then * 10)) / 10;
}

function movedText(d, issue, lang) {
  const points = Math.abs(d).toFixed(1);
  if (lang === 'ar') return d === 0 ? `كما في العدد ${issue}` : `${d > 0 ? 'أعلى' : 'أقل'} بـ ${points} نقطة مئوية من العدد ${issue}`;
  return d === 0 ? `unchanged since issue ${issue}` : `${points} points ${d > 0 ? 'higher' : 'lower'} than issue ${issue}`;
}

// The change goes inside the sentence, before its full stop, so the sentence still ends where it should.
const withChange = (sentence, change) => (change ? `${sentence.replace(/\.\s*$/, '')} (${change}).` : sentence);

export function issueNotes(summary, bundle, history = []) {
  const ui = (key, lang, vars) => fill(tr(bundle.ui[key], lang), vars);
  const p = bundle.project;
  const base = p.domain ? `https://${p.domain}/` : '';
  const live = summary.inventory.GCC.all.live;
  const before = history.filter((x) => x.date < summary.date).pop() || null;
  const page = (lang) => `${base}${lang === 'ar' ? '' : 'en/'}issues/${summary.issue}/`;
  const lines = (lang) => CLAUSES.map((cl) => {
    const f = clauseShare(summary.checks[cl.id].GCC.all, cl.mode);
    const sentence = ui(`cite_${cl.id}`, lang, { pct: f.v === null ? ui('no_data', lang) : percent(f.v), sector: ui('of_all', lang), sites: ui('web_all', lang), place: ui('in_GCC', lang) });
    const then = before && before.c[cl.id] ? clauseShare(before.c[cl.id].GCC.all, cl.mode).v : null;
    const d = moved(f.v, then);
    return `- ${withChange(sentence, d === null ? '' : movedText(d, summary.issue - 1, lang))}\n  ${page(lang)}#c${cl.n}`;
  });
  const ar = [
    `## ${p.name_ar}، العدد ${summary.issue}`,
    '',
    `صدر العدد ${summary.issue} في ${dateLong(summary.date, 'ar')}، وشمل ${counted(live, bundle.ui.w_live_domain, 'ar')} في دول الخليج العربي الست.`,
    '',
    ...lines('ar'),
    '',
    `ملفات بيانات العدد مرفقة، ويمكن قراءة العدد كاملا على ${page('ar')}.`,
  ];
  const en = [
    `## ${p.name_en}, issue ${summary.issue}`,
    '',
    `Issue ${summary.issue}, published on ${dateLong(summary.date, 'en')}, measured ${counted(live, bundle.ui.w_live_domain, 'en')} across the six Arabian Gulf states.`,
    '',
    ...lines('en'),
    '',
    `The open data of this issue is attached as CSV and JSON, and the whole issue is at ${page('en')}.`,
  ];
  return `${[...ar, '', ...en].join('\n')}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const read = (f) => JSON.parse(readFileSync(join(root, f), 'utf8'));
  const history = existsSync(join(root, 'docs/data/history.json')) ? read('docs/data/history.json') : [];
  process.stdout.write(issueNotes(read('docs/data/summary.json'), read('docs/data/bundle.json'), history));
}
