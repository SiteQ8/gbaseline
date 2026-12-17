// Only public addresses are ever contacted by the live check's server: a name that points inside a network, at the
// machine itself or at an address kept for documentation is treated as a name with no address. The lookup below
// takes the place of Node's own for every connection the probes open, so a name cannot change its answer between
// the first look and the handshake.
import dns from 'node:dns';
import net from 'node:net';

const V4 = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
];
const V6 = [
  ['::', 128], ['::1', 128], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 23], ['2001:db8::', 32],
  ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
];
const deny = new net.BlockList();
for (const [a, p] of V4) deny.addSubnet(a, p, 'ipv4');
for (const [a, p] of V6) deny.addSubnet(a, p, 'ipv6');

// An IPv6 address that carries an IPv4 one (mapped, NAT64 or 6to4) is judged by the IPv4 address inside it.
function embedded(address) {
  const a = address.toLowerCase();
  const dotted = a.match(/^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) return dotted[1];
  const hex = a.match(/^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  const six = a.match(/^2002:([0-9a-f]{1,4}):([0-9a-f]{1,4}):/);
  const m = hex || six;
  if (!m) return null;
  const n = (parseInt(m[1], 16) << 16 >>> 0) + parseInt(m[2], 16);
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

export function isPublic(address) {
  const family = net.isIP(address);
  if (family === 4) return !deny.check(address, 'ipv4');
  if (family === 6) {
    const inner = embedded(address);
    if (inner) return isPublic(inner);
    if (/^::ffff:/i.test(address)) return false;
    return !deny.check(address, 'ipv6');
  }
  return false;
}

// A drop-in for dns.lookup: the same answers with every address that is not public taken out, and "not found" when
// none is left.
export function publicLookup(hostname, options, callback) {
  if (typeof options === 'function') { callback = options; options = {}; }
  const opts = typeof options === 'number' ? { family: options } : { ...(options || {}) };
  dns.lookup(hostname, { ...opts, all: true }, (err, list) => {
    if (err) { callback(err); return; }
    const ok = (list || []).filter((x) => isPublic(x.address));
    if (!ok.length) {
      const e = new Error(`${hostname} has no public address`);
      e.code = 'ENOTFOUND';
      callback(e);
      return;
    }
    if (opts.all) callback(null, ok);
    else callback(null, ok[0].address, ok[0].family);
  });
}
