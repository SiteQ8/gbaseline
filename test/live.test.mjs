import { test } from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHandler, measure, ORIGINS } from '../src/live.mjs';
import { isPublic, publicLookup } from '../src/guard.mjs';
import { pqCapable } from '../src/probe.mjs';
import { WEB_CHECKS } from '../docs/assets/engine/checks.js';
import { fakeResolver } from './helpers.mjs';

const SITE = [...ORIGINS][0];
const post = (body, headers = {}) => new Request('https://probe.example/api/check', { method: 'POST', body, headers: { 'content-type': 'text/plain', origin: SITE, 'x-forwarded-for': '198.51.100.7', ...headers } });
const answer = (domain) => ({ domain, at: '2026-12-17T10:00:00.000Z', site: domain, results: Object.fromEntries(WEB_CHECKS.map((id) => [id, { state: 'pass', level: 'x' }])), probe: {} });

test('only public addresses are ever contacted', async () => {
  for (const a of ['8.8.8.8', '1.1.1.1', '150.171.110.211', '2606:4700:4700::1111', '::ffff:8.8.8.8', '2002:0808:0808::1']) assert.equal(isPublic(a), true, a);
  for (const a of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '203.0.113.9', '224.0.0.1', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::a9fe:a9fe', '2002:7f00:1::1', 'not an address']) assert.equal(isPublic(a), false, a);
  const err = await new Promise((resolve) => publicLookup('localhost', {}, (e) => resolve(e)));
  assert.equal(err && err.code, 'ENOTFOUND', 'a name that points at the machine itself has no address');
});

test('the handler answers the site, checks its input, keeps a short memory and stays polite', async () => {
  let calls = 0;
  const handle = createHandler({ measure: async (d) => { calls += 1; return answer(d); }, limits: { perMinute: 2 } });
  const pre = await handle(new Request('https://probe.example/api/check', { method: 'OPTIONS', headers: { origin: SITE } }));
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), SITE);
  assert.equal((await handle(post('not a domain'))).status, 400);
  assert.equal((await handle(new Request('https://probe.example/api/check?d=example.com', { headers: { origin: SITE } }))).status, 405, 'the name never travels in the address');
  const first = await handle(post('https://Kafo.example.com.kw/path'));
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('access-control-allow-origin'), SITE);
  assert.equal(first.headers.get('cache-control'), 'no-store');
  assert.equal((await first.json()).domain, 'kafo.example.com.kw', 'the name is cleaned the way the site cleans it');
  const again = await (await handle(post('kafo.example.com.kw'))).json();
  assert.equal(again.cached, true);
  assert.equal(calls, 1, 'a name is measured once in a few minutes');
  const elsewhere = await handle(post('other.example', { origin: 'https://elsewhere.example' }));
  assert.equal(elsewhere.headers.get('access-control-allow-origin'), null, 'other sites cannot read the answer');
  assert.equal((await handle(post('third.example'))).status, 429, 'a client asking too often waits');
});

test('a name being measured is measured once, and a measurement that runs too long ends', async () => {
  let calls = 0;
  let release;
  const gate = new Promise((r) => { release = r; });
  const handle = createHandler({ measure: async (d) => { calls += 1; await gate; return answer(d); } });
  const both = Promise.all([handle(post('same.example')), handle(post('same.example', { 'x-forwarded-for': '198.51.100.8' }))]);
  release();
  assert.deepEqual((await both).map((r) => r.status), [200, 200]);
  assert.equal(calls, 1);
  const slow = createHandler({ measure: () => new Promise(() => {}), limits: { deadline: 30 } });
  const r = await slow(post('slow.example'));
  assert.equal(r.status, 504);
  assert.deepEqual(await r.json(), { error: 'timeout' });
});

test('a name that points only inside a network is refused before anything is contacted', async () => {
  let observed = 0;
  const observe = async () => { observed += 1; return { state: 'none' }; };
  const inside = await measure('inside.example', { observe, resolver: fakeResolver({ 'inside.example A': { answers: ['10.0.0.5'] }, 'www.inside.example A': { answers: ['192.168.1.9'] } }) });
  assert.deepEqual(inside, { status: 422, error: 'private' });
  assert.equal(observed, 0);
  const none = await measure('quiet.example', { observe, resolver: fakeResolver({}) });
  assert.deepEqual(none.results.pq_kex, { state: 'na', level: 'no-web' }, 'no address means no website');
  assert.deepEqual(Object.keys(none.results), WEB_CHECKS);
});

// Two real TLS servers on this machine, one that accepts the hybrid group and one that does not, measured through the
// server's own code path with the address lookup pointed at them.
test('the server tells a hybrid post quantum handshake from a classical one', { skip: !pqCapable() && 'needs OpenSSL 3.5 for the hybrid group' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'live-pki-'));
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', 'k.pem', '-out', 'c.pem', '-days', '2', '-subj', '/CN=live.test', '-addext', 'subjectAltName=DNS:live.test'], { cwd: dir, stdio: 'pipe' });
    const tlsOpts = { key: readFileSync(join(dir, 'k.pem')), cert: readFileSync(join(dir, 'c.pem')), minVersion: 'TLSv1.2' };
    const start = (ecdhCurve, more = {}) => new Promise((resolve) => { const s = https.createServer({ ...tlsOpts, ecdhCurve, ...more }, (req, res) => res.end('ok')); s.listen(0, '127.0.0.1', () => resolve(s)); });
    const [hybrid, classical, picky, old] = await Promise.all([
      start('X25519MLKEM768:X25519'),
      start('X25519'),
      // Refuses any connection that names an application protocol, as some servers do. Browsers name one, plain
      // node:https does not, so a probe that named one would fail here while the page loads.
      start('X25519MLKEM768:X25519', { ALPNCallback: () => undefined }),
      start('X25519:P-256', { maxVersion: 'TLSv1.2' }),
    ]);
    const lookup = (host, opts, cb) => { if (typeof opts === 'function') { cb = opts; opts = {}; } if (opts && opts.all) cb(null, [{ address: '127.0.0.1', family: 4 }]); else cb(null, '127.0.0.1', 4); };
    const resolver = fakeResolver({ 'live.test A': { answers: ['93.184.216.34'] } });
    try {
      const at = (server) => measure('live.test', { resolver, lookup, ports: { httpsPort: server.address().port, httpPort: 9 }, timeout: 4000, pause: 0 });
      const [a, b, c, d] = await Promise.all([at(hybrid), at(classical), at(picky), at(old)]);
      assert.deepEqual(a.results.pq_kex, { state: 'pass', level: 'hybrid' });
      assert.deepEqual(b.results.pq_kex, { state: 'fail', level: 'classical' });
      assert.deepEqual([a.results.tls13.level, a.results.legacy_tls.level], ['supported', 'refused']);
      assert.equal(a.probe.pq, true);
      assert.deepEqual(a.tls, { protocol: 'TLSv1.3', hybrid: { accepted: true, error: null, tries: 1 } }, 'the answer shows what the verdict rests on');
      assert.equal(b.tls.hybrid.accepted, false);
      assert.match(b.tls.hybrid.error, /ALERT/, 'a classical server ends the hybrid only handshake with an alert');
      assert.deepEqual([c.results.tls13.level, c.results.pq_kex.level], ['supported', 'hybrid'], 'a server that refuses ALPN is still measured');
      assert.deepEqual([d.results.tls13, d.results.pq_kex], [{ state: 'fail', level: 'not-supported' }, { state: 'fail', level: 'no-tls13' }], 'a TLS 1.2 server cannot take the hybrid group');
      assert.equal(d.tls.protocol, 'TLSv1.2');
      assert.equal(typeof a.ms, 'number');
    } finally {
      for (const s of [hybrid, classical, picky, old]) s.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
