// The live check's server: what a browser cannot measure about one domain (its website over HTTPS and plain HTTP,
// HSTS, the TLS versions it accepts, the post quantum key exchange and security.txt), measured on request with the
// same probes and the same evaluator as the weekly scan. A standard Request comes in and a Response goes out, so any
// host that speaks fetch can serve it; api/check.mjs serves it on Vercel.
// The name arrives in the body of the request, so it is never part of an address that a log keeps. Only public
// addresses are contacted, nothing is written anywhere, and each name is measured at most once every few minutes.
import { cleanDomain, createResolver } from '../docs/assets/engine/dns.js';
import { evaluateWeb, WEB_CHECKS } from '../docs/assets/engine/checks.js';
import { observeWeb, pqCapable } from './probe.mjs';
import { publicLookup, isPublic } from './guard.mjs';
import pkg from '../package.json' with { type: 'json' };

// The site and the version come from package.json, the one file every host bundles with the function.
const site = new URL(pkg.homepage).origin;
export const ORIGINS = new Set([site]);
export const AGENT = `Mozilla/5.0 (compatible; ${pkg.name}-live/${pkg.version}; +${site}/check/)`;
export const LIMITS = { perMinute: 6, perHour: 60, fresh: 5 * 60e3, deadline: 45e3, timeout: 6000 };

// The public addresses a name has in DNS, asked of the same two resolvers the browser asks.
async function publicHosts(domain, resolver) {
  const side = async (name) => {
    const res = await Promise.all(['A', 'AAAA'].map((t) => resolver.query(name, t)));
    const all = res.flatMap((r) => r.answers.map((a) => String(a.data)));
    const open = all.filter(isPublic);
    return { all: all.length, v4: open.filter((a) => !a.includes(':')).length, v6: open.filter((a) => a.includes(':')).length };
  };
  const [apex, www] = await Promise.all([side(domain), side(`www.${domain}`)]);
  return { apex, www, hidden: apex.all + www.all > 0 && apex.v4 + apex.v6 + www.v4 + www.v6 === 0 };
}

// The lookup and the ports can be replaced only by tests, which point them at servers on the same machine.
export async function measure(domain, { observe = observeWeb, resolver = createResolver({ timeout: LIMITS.timeout }), timeout = LIMITS.timeout, lookup = publicLookup, ports = {}, pause } = {}) {
  const started = Date.now();
  const hosts = await publicHosts(domain, resolver);
  if (hosts.hidden) return { status: 422, error: 'private' };
  const web = await observe(domain, hosts, { timeout, agent: AGENT, lookup, httpsPort: ports.httpsPort, httpPort: ports.httpPort, pause });
  const results = evaluateWeb(web);
  const t = web && web.tls;
  return {
    domain,
    at: new Date().toISOString(),
    site: web && web.site ? web.site : null,
    results: Object.fromEntries(WEB_CHECKS.map((id) => [id, results[id]])),
    // What the verdicts rest on: the version the page's own connection settled on, and how the server answered a
    // handshake that offered nothing but the hybrid group (the error or alert it ended with, if it did not complete).
    tls: t && t.protocol ? { protocol: t.protocol, hybrid: t.pqAnswer ? { accepted: !t.pqAnswer.error, error: t.pqAnswer.error, tries: t.pqAnswer.tries } : null } : null,
    ms: Date.now() - started,
    probe: { node: process.versions.node, openssl: process.versions.openssl, pq: pqCapable() },
  };
}

// The handler, with its memory of recent requests. Every part a test needs to replace can be passed in.
export function createHandler(options = {}) {
  const limits = { ...LIMITS, ...(options.limits || {}) };
  const origins = options.origins || ORIGINS;
  const now = options.now || (() => Date.now());
  const run = options.measure || ((domain) => measure(domain, { timeout: limits.timeout }));
  const seen = new Map();
  const recent = new Map();
  const running = new Map();

  const allowed = (client) => {
    const t = now();
    const list = (seen.get(client) || []).filter((x) => t - x < 3600e3);
    if (list.filter((x) => t - x < 60e3).length >= limits.perMinute || list.length >= limits.perHour) { seen.set(client, list); return false; }
    list.push(t);
    seen.set(client, list);
    if (seen.size > 5000) for (const [k, v] of seen) if (!v.some((x) => t - x < 3600e3)) seen.delete(k);
    return true;
  };

  // A measurement that outlives the deadline is answered as timed out; the clock stops as soon as it ends.
  const withDeadline = (p) => new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ status: 504, error: 'timeout' }), limits.deadline);
    p.then((v) => { clearTimeout(timer); resolve(v); }, () => { clearTimeout(timer); resolve({ status: 502, error: 'failed' }); });
  });

  return async function handle(request) {
    const origin = request.headers.get('origin');
    const cors = origin && origins.has(origin) ? { 'access-control-allow-origin': origin, vary: 'Origin' } : { vary: 'Origin' };
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex', ...cors } });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
    if (request.method !== 'POST') return reply(405, { error: 'method' });
    const domain = cleanDomain((await request.text()).slice(0, 300));
    if (!domain) return reply(400, { error: 'invalid' });
    const client = (request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown').split(',')[0].trim();
    const kept = recent.get(domain);
    if (kept && now() - kept.at < limits.fresh) return reply(200, { ...kept.body, cached: true });
    if (!allowed(client)) return reply(429, { error: 'busy' });
    if (!running.has(domain)) {
      running.set(domain, withDeadline(Promise.resolve().then(() => run(domain))).finally(() => running.delete(domain)));
    }
    const body = await running.get(domain);
    if (body.error) return reply(body.status || 502, { error: body.error });
    recent.set(domain, { at: now(), body });
    if (recent.size > 2000) for (const [k, v] of recent) if (now() - v.at >= limits.fresh) recent.delete(k);
    return reply(200, body);
  };
}
