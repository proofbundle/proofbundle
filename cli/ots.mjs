#!/usr/bin/env node
// OpenTimestamps client built into ProofBundle: stamp, upgrade, info, verify.
// No external `ots` program and no third-party library. SHA-256 and Keccak-256
// come from this repository's own modules; SHA-1 and RIPEMD-160 (only needed to
// read old proofs) are implemented below. The network is used only by `stamp`
// and `upgrade` (calendar servers) and by `verify --explorer` (a block header).
//
// File format (python-opentimestamps DetachedTimestampFile): 31-byte magic,
// varuint version 1, file-hash op tag, digest, then the timestamp tree. In the
// tree, 0xff means "another branch follows"; a branch is 0x00 + attestation
// (8-byte type, varbytes payload) or an op tag (+ varbytes argument for
// append/prepend) followed by the child tree.
import { sha256 } from '../crypto/sha256.mjs';
import { keccak256 } from '../crypto/keccak-raw.mjs';
import { randomBytes } from '../crypto/random.mjs';

export const MAGIC = Uint8Array.from([0x00, 0x4f, 0x70, 0x65, 0x6e, 0x54, 0x69, 0x6d, 0x65, 0x73, 0x74, 0x61, 0x6d, 0x70, 0x73, 0x00, 0x00, 0x50, 0x72, 0x6f, 0x6f, 0x66, 0x00, 0xbf, 0x89, 0xe2, 0xe8, 0x84, 0xe8, 0x92, 0x94]);
const TYPE_PENDING = '83dfe30d2ef90c8e', TYPE_BITCOIN = '0588960d73d71901', TYPE_LITECOIN = '06869a0d73d71b45';
const MAX_ARG = 4096, MAX_MSG = 4096, MAX_PAYLOAD = 8192, MAX_URI = 1000, MAX_DEPTH = 256, MAX_NODES = 100000, MAX_RESPONSE = 10000;
const MAX_TREE_MESSAGE_BYTES = 16 * 1024 * 1024;
export const DEFAULT_CALENDARS = ['https://a.pool.opentimestamps.org', 'https://b.pool.opentimestamps.org', 'https://a.pool.eternitywall.com'];
export const DEFAULT_WHITELIST = [/^https:\/\/[a-z0-9.-]+\.calendar\.opentimestamps\.org$/, /^https:\/\/[a-z0-9.-]+\.calendar\.eternitywall\.com$/, /^https:\/\/[a-z0-9.-]+\.calendar\.catallaxy\.com$/];

export class OtsError extends Error { constructor(m) { super(m); this.name = 'OtsError'; } }
export const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const unhex = (s) => { if (!/^([0-9a-fA-F]{2})*$/.test(s)) throw new OtsError('bad hex'); return Uint8Array.from(s.match(/../g) || [], (x) => parseInt(x, 16)); };
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of a) { o.set(x, at); at += x.length; } return o; };
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// ---- SHA-1 (FIPS 180-4) and RIPEMD-160: legacy ops, read-only use ----
const rotl = (x, n) => ((x << n) | (x >>> (32 - n))) >>> 0;
function pad64(msg, bigEndian) {
  const n = msg.length, total = ((n + 9 + 63) >> 6) << 6, p = new Uint8Array(total), v = new DataView(p.buffer);
  p.set(msg); p[n] = 0x80;
  const hi = Math.floor(n / 0x20000000), lo = (n << 3) >>> 0;
  if (bigEndian) { v.setUint32(total - 8, hi); v.setUint32(total - 4, lo); } else { v.setUint32(total - 8, lo, true); v.setUint32(total - 4, hi, true); }
  return v;
}
export function sha1(msg) {
  const v = pad64(msg, true), h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0], w = new Uint32Array(80);
  for (let o = 0; o < v.byteLength; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = v.getUint32(o + 4 * i);
    for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let [a, b, c, d, e] = h;
    for (let i = 0; i < 80; i++) {
      const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1] : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6];
      const t = (rotl(a, 5) + (f >>> 0) + e + k + w[i]) >>> 0; e = d; d = c; c = rotl(b, 30); b = a; a = t;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0; h[4] = (h[4] + e) >>> 0;
  }
  const out = new Uint8Array(20), ov = new DataView(out.buffer); h.forEach((x, i) => ov.setUint32(4 * i, x)); return out;
}
const RL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 7, 4, 13, 1, 10, 6, 15, 3, 12, 0, 9, 5, 2, 14, 11, 8, 3, 10, 14, 4, 9, 15, 8, 1, 2, 7, 0, 6, 13, 11, 5, 12, 1, 9, 11, 10, 0, 8, 12, 4, 13, 3, 7, 15, 14, 5, 6, 2, 4, 0, 5, 9, 7, 12, 2, 10, 14, 1, 3, 8, 11, 6, 15, 13];
const RR = [5, 14, 7, 0, 9, 2, 11, 4, 13, 6, 15, 8, 1, 10, 3, 12, 6, 11, 3, 7, 0, 13, 5, 10, 14, 15, 8, 12, 4, 9, 1, 2, 15, 5, 1, 3, 7, 14, 6, 9, 11, 8, 12, 2, 10, 0, 4, 13, 8, 6, 4, 1, 3, 11, 15, 0, 5, 12, 2, 13, 9, 7, 10, 14, 12, 15, 10, 4, 1, 5, 8, 7, 6, 2, 13, 14, 0, 3, 9, 11];
const SL = [11, 14, 15, 12, 5, 8, 7, 9, 11, 13, 14, 15, 6, 7, 9, 8, 7, 6, 8, 13, 11, 9, 7, 15, 7, 12, 15, 9, 11, 7, 13, 12, 11, 13, 6, 7, 14, 9, 13, 15, 14, 8, 13, 6, 5, 12, 7, 5, 11, 12, 14, 15, 14, 15, 9, 8, 9, 14, 5, 6, 8, 6, 5, 12, 9, 15, 5, 11, 6, 8, 13, 12, 5, 12, 13, 14, 11, 8, 5, 6];
const SR = [8, 9, 9, 11, 13, 15, 15, 5, 7, 7, 8, 11, 14, 14, 12, 6, 9, 13, 15, 7, 12, 8, 9, 11, 7, 7, 12, 7, 6, 15, 13, 11, 9, 7, 15, 11, 8, 6, 6, 14, 12, 13, 5, 14, 13, 13, 7, 5, 15, 5, 8, 11, 14, 14, 6, 14, 6, 9, 12, 9, 12, 5, 15, 8, 8, 5, 12, 9, 12, 5, 14, 6, 8, 13, 6, 5, 15, 13, 11, 11];
const KL = [0, 0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xa953fd4e], KR = [0x50a28be6, 0x5c4dd124, 0x6d703ef3, 0x7a6d76e9, 0];
const rmdF = (j, x, y, z) => (j === 0 ? x ^ y ^ z : j === 1 ? (x & y) | (~x & z) : j === 2 ? (x | ~y) ^ z : j === 3 ? (x & z) | (y & ~z) : x ^ (y | ~z)) >>> 0;
export function ripemd160(msg) {
  const v = pad64(msg, false), h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0], x = new Uint32Array(16);
  for (let o = 0; o < v.byteLength; o += 64) {
    for (let i = 0; i < 16; i++) x[i] = v.getUint32(o + 4 * i, true);
    let [al, bl, cl, dl, el] = h, [ar, br, cr, dr, er] = h;
    for (let i = 0; i < 80; i++) {
      const j = (i / 16) | 0;
      let t = (rotl((al + rmdF(j, bl, cl, dl) + x[RL[i]] + KL[j]) >>> 0, SL[i]) + el) >>> 0; al = el; el = dl; dl = rotl(cl, 10); cl = bl; bl = t;
      t = (rotl((ar + rmdF(4 - j, br, cr, dr) + x[RR[i]] + KR[j]) >>> 0, SR[i]) + er) >>> 0; ar = er; er = dr; dr = rotl(cr, 10); cr = br; br = t;
    }
    const t = (h[1] + cl + dr) >>> 0; h[1] = (h[2] + dl + er) >>> 0; h[2] = (h[3] + el + ar) >>> 0; h[3] = (h[4] + al + br) >>> 0; h[4] = (h[0] + bl + cr) >>> 0; h[0] = t;
  }
  const out = new Uint8Array(20), ov = new DataView(out.buffer); h.forEach((y, i) => ov.setUint32(4 * i, y, true)); return out;
}

// ---- ops ----
const OPS = new Map([[0x02, ['sha1', 20]], [0x03, ['ripemd160', 20]], [0x08, ['sha256', 32]], [0x67, ['keccak256', 32]], [0xf0, ['append']], [0xf1, ['prepend']], [0xf2, ['reverse']], [0xf3, ['hexlify']]]);
const TAG = new Map([...OPS].map(([t, [n]]) => [n, t]));
const HASH = { sha1, ripemd160, sha256: (m) => Uint8Array.from(sha256(m)), keccak256: (m) => Uint8Array.from(keccak256(m)) };
export function applyOp(op, arg, msg) {
  if (!(msg instanceof Uint8Array) || msg.length > MAX_MSG) throw new OtsError('operation input too long or invalid');
  if (Object.hasOwn(HASH, op)) return HASH[op](msg);
  if (op === 'append' || op === 'prepend') {
    if (!(arg instanceof Uint8Array) || !arg.length || msg.length + arg.length > MAX_MSG) throw new OtsError('invalid append/prepend operation length');
    return op === 'append' ? cat(msg, arg) : cat(arg, msg);
  }
  if (msg.length === 0) throw new OtsError(`${op} of an empty message`);
  if (op === 'reverse') return Uint8Array.from(msg).reverse();
  if (op === 'hexlify') {
    if (msg.length * 2 > MAX_MSG) throw new OtsError('hexlify operation output too long');
    return new TextEncoder().encode(hex(msg));
  }
  throw new OtsError(`unknown op ${op}`);
}

// ---- reader / writer ----
class Reader {
  constructor(b) { this.b = b; this.at = 0; }
  get left() { return this.b.length - this.at; }
  take(n) { if (n > this.left) throw new OtsError('truncated'); const s = this.b.subarray(this.at, this.at + n); this.at += n; return s; }
  u8() { return this.take(1)[0]; }
  varuint() {
    let v = 0, m = 1;
    for (let i = 0; i < 8; i++) {
      const c = this.u8();
      v += (c & 0x7f) * m;
      if (!Number.isSafeInteger(v)) throw new OtsError('varuint exceeds the safe integer range');
      if (!(c & 0x80)) return v;
      m *= 128;
    }
    throw new OtsError('varuint too long');
  }
  varbytes(max) { const n = this.varuint(); if (n > max) throw new OtsError('field too long'); return this.take(n); }
}
function putVaruint(out, v) { if (!Number.isSafeInteger(v) || v < 0) throw new OtsError('bad varuint'); do { let c = v % 128; v = Math.floor(v / 128); if (v > 0) c |= 0x80; out.push(c); } while (v > 0); }
const putBytes = (out, b) => { for (const x of b) out.push(x); };

// A node is { msg, attestations: [...], ops: [{ op, arg, next }] }.
const newNode = (msg) => ({ msg, attestations: [], ops: [] });
function readAttestation(r) {
  const type = hex(r.take(8)), payload = r.varbytes(MAX_PAYLOAD);
  if (type === TYPE_PENDING) {
    const p = new Reader(payload), uri = new TextDecoder().decode(p.varbytes(MAX_URI));
    if (p.left) throw new OtsError('pending attestation has trailing bytes');
    if (!/^[A-Za-z0-9.\-_/:]+$/.test(uri)) throw new OtsError('pending attestation has an invalid URI');
    return { kind: 'pending', uri };
  }
  if (type === TYPE_BITCOIN || type === TYPE_LITECOIN) { const p = new Reader(payload), height = p.varuint(); if (p.left) throw new OtsError('block attestation has trailing bytes'); return { kind: type === TYPE_BITCOIN ? 'bitcoin' : 'litecoin', height }; }
  return { kind: 'unknown', type, payload: payload.slice() };
}
function writeAttestation(out, a) {
  const payload = [];
  if (a.kind === 'pending') { const u = new TextEncoder().encode(a.uri); putVaruint(payload, u.length); putBytes(payload, u); }
  else if (a.kind === 'bitcoin' || a.kind === 'litecoin') putVaruint(payload, a.height);
  else putBytes(payload, a.payload);
  putBytes(out, unhex(a.kind === 'pending' ? TYPE_PENDING : a.kind === 'bitcoin' ? TYPE_BITCOIN : a.kind === 'litecoin' ? TYPE_LITECOIN : a.type));
  putVaruint(out, payload.length); putBytes(out, payload);
}
export function readTimestamp(r, msg, depth = 0, budget = { n: 0, bytes: 0 }) {
  if (depth > MAX_DEPTH) throw new OtsError('timestamp nested too deeply');
  budget.bytes = (budget.bytes ?? 0) + msg.length;
  if (budget.bytes > MAX_TREE_MESSAGE_BYTES) throw new OtsError('timestamp messages exceed the memory limit');
  const node = newNode(msg);
  for (;;) {
    if (++budget.n > MAX_NODES) throw new OtsError('timestamp too large');
    let tag = r.u8(); const more = tag === 0xff; if (more) tag = r.u8();
    if (tag === 0x00) node.attestations.push(readAttestation(r));
    else {
      const spec = OPS.get(tag); if (!spec) throw new OtsError(`unknown op tag 0x${tag.toString(16)}`);
      const op = spec[0], arg = op === 'append' || op === 'prepend' ? r.varbytes(MAX_ARG).slice() : null;
      if (arg && arg.length === 0) throw new OtsError(`${op} with an empty argument`);
      node.ops.push({ op, arg, next: readTimestamp(r, applyOp(op, arg, msg), depth + 1, budget) });
    }
    if (!more) return node;
  }
}
// Canonical order (as the reference client writes): attestations sorted, then ops sorted by tag and argument.
const attKey = (a) => { const o = []; writeAttestation(o, a); return hex(o); };
const opKey = (o) => TAG.get(o.op).toString(16).padStart(2, '0') + (o.arg ? hex(o.arg) : '');
export function writeTimestamp(out, node) {
  const atts = [...node.attestations].sort((a, b) => (attKey(a) < attKey(b) ? -1 : 1)), ops = [...node.ops].sort((a, b) => (opKey(a) < opKey(b) ? -1 : 1));
  const total = atts.length + ops.length; if (!total) throw new OtsError('timestamp node with nothing in it');
  let i = 0;
  for (const a of atts) { if (++i < total) out.push(0xff); out.push(0x00); writeAttestation(out, a); }
  for (const o of ops) { if (++i < total) out.push(0xff); out.push(TAG.get(o.op)); if (o.arg) { putVaruint(out, o.arg.length); putBytes(out, o.arg); } writeTimestamp(out, o.next); }
}
export function parseOts(bytes) {
  const r = new Reader(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  if (r.left < MAGIC.length || !same(r.take(MAGIC.length), MAGIC)) throw new OtsError('not an OpenTimestamps proof (bad magic)');
  const version = r.varuint(); if (version !== 1) throw new OtsError(`unsupported proof version ${version}`);
  const spec = OPS.get(r.u8()); if (!spec || !spec[1]) throw new OtsError('file hash op is not a hash');
  const digest = r.take(spec[1]).slice(), timestamp = readTimestamp(r, digest);
  if (r.left) throw new OtsError(`${r.left} trailing bytes`);
  return { hashOp: spec[0], digest, timestamp };
}
export function serializeOts(d) { const out = [...MAGIC]; putVaruint(out, 1); out.push(TAG.get(d.hashOp)); putBytes(out, d.digest); writeTimestamp(out, d.timestamp); return Uint8Array.from(out); }
export function merge(into, from) {
  if (!same(into.msg, from.msg)) throw new OtsError('cannot merge timestamps for different messages');
  for (const a of from.attestations) if (!into.attestations.some((b) => attKey(a) === attKey(b))) into.attestations.push(a);
  for (const o of from.ops) { const mine = into.ops.find((p) => opKey(p) === opKey(o)); if (mine) merge(mine.next, o.next); else into.ops.push(o); }
  return into;
}
export function* walk(node, path = []) { yield { node, path }; for (const o of node.ops) yield* walk(o.next, [...path, o]); }
export const attestations = (node) => [...walk(node)].flatMap(({ node: n }) => n.attestations.map((a) => ({ ...a, msg: n.msg, node: n })));

// ---- calendar client ----
const ACCEPT = 'application/vnd.opentimestamps.v1';
async function calendar(fetchImpl, url, init, timeout) {
  const res = await fetchImpl(url, { ...init, headers: { Accept: ACCEPT, 'User-Agent': 'proofbundle-ots', ...(init.headers || {}) }, signal: AbortSignal.timeout(timeout) });
  if (res.status === 404) return null;
  if (!res.ok) throw new OtsError(`${url}: HTTP ${res.status}`);
  const body = new Uint8Array(await res.arrayBuffer());
  if (body.length > MAX_RESPONSE) throw new OtsError(`${url}: response too large`);
  return body;
}
function responseToNode(body, msg) { const r = new Reader(body), node = readTimestamp(r, msg); if (r.left) throw new OtsError('calendar response has trailing bytes'); return node; }

// Stamp one or more digests. Each file gets a private 16-byte nonce, so a calendar never sees the file digest;
// several files share one Merkle tree and one calendar submission.
export async function stampDigests(digests, { calendars = DEFAULT_CALENDARS, min = 1, timeout = 15000, fetchImpl = globalThis.fetch, nonce = () => Uint8Array.from(randomBytes(16)) } = {}) {
  if (!digests.length) throw new OtsError('nothing to stamp');
  const roots = digests.map((d) => { if (d.length !== 32) throw new OtsError('digest must be 32 bytes (SHA-256)'); return newNode(Uint8Array.from(d)); });
  let level = roots.map((root) => { const n = nonce(), a = newNode(cat(root.msg, n)), leaf = newNode(HASH.sha256(a.msg)); root.ops.push({ op: 'append', arg: n, next: a }); a.ops.push({ op: 'sha256', arg: null, next: leaf }); return leaf; });
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i + 1 < level.length; i += 2) {
      const l = level[i], r = level[i + 1], joined = newNode(cat(l.msg, r.msg)), parent = newNode(HASH.sha256(joined.msg));
      joined.ops.push({ op: 'sha256', arg: null, next: parent });
      l.ops.push({ op: 'append', arg: r.msg, next: joined }); r.ops.push({ op: 'prepend', arg: l.msg, next: joined }); next.push(parent);
    }
    if (level.length % 2) next.push(level[level.length - 1]);
    level = next;
  }
  const tip = level[0], results = [];
  await Promise.all(calendars.map(async (base) => {
    const url = base.replace(/\/+$/, '') + '/digest';
    try { const body = await calendar(fetchImpl, url, { method: 'POST', body: tip.msg, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, timeout); if (!body) throw new OtsError(`${url}: HTTP 404`); merge(tip, responseToNode(body, tip.msg)); results.push({ calendar: base, ok: true }); }
    catch (e) { results.push({ calendar: base, ok: false, error: e.message }); }
  }));
  const accepted = results.filter((r) => r.ok).length;
  if (accepted < min) throw new OtsError(`only ${accepted} of ${calendars.length} calendars accepted the digest (need ${min}): ` + results.filter((r) => !r.ok).map((r) => r.error).join('; '));
  return { proofs: roots.map((root) => ({ hashOp: 'sha256', digest: root.msg, timestamp: root })), commitment: tip.msg, results };
}

// Ask each pending calendar for the finished proof and graft it in. Returns what changed.
export async function upgrade(detached, { whitelist = DEFAULT_WHITELIST, extra = [], timeout = 15000, fetchImpl = globalThis.fetch } = {}) {
  const report = [];
  for (const a of attestations(detached.timestamp).filter((x) => x.kind === 'pending')) {
    const allowed = whitelist.some((re) => re.test(a.uri)) || extra.includes(a.uri);
    if (!allowed) { report.push({ uri: a.uri, status: 'skipped', detail: 'calendar not in the whitelist' }); continue; }
    try {
      const body = await calendar(fetchImpl, `${a.uri.replace(/\/+$/, '')}/timestamp/${hex(a.msg)}`, { method: 'GET' }, timeout);
      if (!body) { report.push({ uri: a.uri, status: 'pending', detail: 'not in a Bitcoin block yet' }); continue; }
      const got = responseToNode(body, a.msg), heights = attestations(got).filter((x) => x.kind === 'bitcoin').map((x) => x.height);
      merge(a.node, got);
      report.push({ uri: a.uri, status: heights.length ? 'upgraded' : 'pending', heights, detail: heights.length ? `Bitcoin block ${heights.join(', ')}` : 'calendar returned no block attestation yet' });
    } catch (e) { report.push({ uri: a.uri, status: 'error', detail: e.message }); }
  }
  return report;
}

// ---- Bitcoin block header check ----
export function parseHeader(header) {
  if (header.length !== 80) throw new OtsError('a Bitcoin block header is 80 bytes');
  const v = new DataView(header.buffer, header.byteOffset, 80);
  return { hash: hex(HASH.sha256(HASH.sha256(header)).reverse()), merkleRoot: header.slice(36, 68), time: v.getUint32(68, true) };
}
async function explorerHeader(base, height, { fetchImpl = globalThis.fetch, timeout = 15000 } = {}) {
  const get = async (p) => { const res = await fetchImpl(base.replace(/\/+$/, '') + p, { signal: AbortSignal.timeout(timeout) }); if (!res.ok) throw new OtsError(`${base}${p}: HTTP ${res.status}`); return (await res.text()).trim(); };
  const hash = await get(`/block-height/${height}`);
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new OtsError('explorer returned an invalid block hash');
  const header = parseHeader(unhex(await get(`/block/${hash}/header`)));
  if (header.hash !== hash) throw new OtsError(`explorer returned a header that does not hash to ${hash}`);
  return header;
}
// Checks every Bitcoin attestation against a block header. headers: Map(height -> 80-byte header) supplied by the
// caller; explorer: base URL of an Esplora-style API. The block hash is always recomputed here from the header.
export async function verify(detached, { fileDigest = null, headers = new Map(), explorer = null, fetchImpl = globalThis.fetch } = {}) {
  const out = { digestMatches: fileDigest ? same(fileDigest, detached.digest) : null, bitcoin: [], pending: [], other: [] };
  for (const a of attestations(detached.timestamp)) {
    if (a.kind === 'pending') { out.pending.push(a.uri); continue; }
    if (a.kind !== 'bitcoin') { out.other.push(a.kind); continue; }
    const row = { height: a.height, merkleRoot: hex(Uint8Array.from(a.msg).reverse()), status: 'not checked' };
    try {
      if (a.msg.length !== 32) throw new OtsError('attested message is not 32 bytes');
      const header = headers.has(a.height) ? parseHeader(headers.get(a.height)) : explorer ? await explorerHeader(explorer, a.height, { fetchImpl }) : null;
      if (header) { row.blockHash = header.hash; row.time = new Date(header.time * 1000).toISOString(); row.status = same(header.merkleRoot, a.msg) ? 'confirmed' : 'MISMATCH'; }
    } catch (e) { row.status = 'error'; row.detail = e.message; }
    out.bitcoin.push(row);
  }
  return out;
}

export function describe(detached) {
  const lines = [`File ${detached.hashOp} hash: ${hex(detached.digest)}`, 'Timestamp:'];
  const show = (node, indent) => {
    const pad = ' '.repeat(indent), fork = node.attestations.length + node.ops.length > 1;
    for (const a of node.attestations) lines.push(pad + (fork ? ' -> ' : '') + (a.kind === 'pending' ? `pending: calendar ${a.uri}` : a.kind === 'unknown' ? `unknown attestation ${a.type}` : `${a.kind} block ${a.height} (merkle root ${hex(Uint8Array.from(node.msg).reverse())})`));
    for (const o of node.ops) { lines.push(pad + (fork ? ' -> ' : '') + o.op + (o.arg ? ' ' + hex(o.arg) : '')); show(o.next, indent + (fork ? 4 : 0)); }
  };
  show(detached.timestamp, 0);
  return lines.join('\n');
}

// ---- command line ----
const HELP = `ProofBundle OpenTimestamps client (built in; no external program)

  ots stamp FILE [FILE ...] [--calendar URL]... [--min N] [--digest HEX --out FILE.ots]
      Write FILE.ots for each file. Only a salted hash leaves this machine.
  ots upgrade FILE.ots [...] [--calendar URL]... [--dry-run]
      Fetch the Bitcoin attestation once a calendar has it. The earlier proof is kept as FILE.ots.bak.
  ots info FILE.ots
  ots verify FILE.ots [--file FILE] [--explorer URL | --header HEIGHT:HEX80]... [--json]
      Checks the file hash and each Bitcoin attestation against a block header. The block hash is recomputed
      locally. Exit 0: at least one attestation confirmed. 1: nothing confirmed yet. 2: mismatch or error.`;
function options(argv) { const o = { _: [], calendar: [], header: [] }; for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (!a.startsWith('--')) o._.push(a); else if (a === '--dry-run' || a === '--json') o[a.slice(2)] = true; else { const k = a.slice(2), v = argv[++i]; if (v === undefined) throw new OtsError(`${a} needs a value`); if (Array.isArray(o[k])) o[k].push(v); else o[k] = v; } } return o; }
export async function main(argv, { log = console.log, fetchImpl = globalThis.fetch } = {}) {
  const fs = await import('node:fs');
  const [cmd, ...rest] = argv, o = options(rest);
  if (cmd === 'stamp') {
    const targets = o.digest ? [{ digest: unhex(o.digest), out: o.out }] : o._.map((f) => ({ digest: HASH.sha256(new Uint8Array(fs.readFileSync(f))), out: f + '.ots', file: f }));
    if (!targets.length || targets.some((t) => !t.out)) { log(HELP); return 2; }
    for (const t of targets) if (fs.existsSync(t.out)) throw new OtsError(`${t.out} already exists; not overwriting`);
    const r = await stampDigests(targets.map((t) => t.digest), { calendars: o.calendar.length ? o.calendar : DEFAULT_CALENDARS, min: Number(o.min || 1), fetchImpl });
    for (const c of r.results) log(`${c.ok ? 'accepted' : 'FAILED  '}  ${c.calendar}${c.ok ? '' : '  ' + c.error}`);
    r.proofs.forEach((p, i) => { fs.writeFileSync(targets[i].out, serializeOts(p), { flag: 'wx' }); log(`wrote ${targets[i].out}  (sha256 ${hex(p.digest)})`); });
    log('Pending: a calendar has the commitment. Run "ots upgrade" in a few hours to attach the Bitcoin block.');
    return 0;
  }
  if (cmd === 'upgrade') {
    if (!o._.length) { log(HELP); return 2; }
    let pending = 0;
    for (const f of o._) {
      const before = new Uint8Array(fs.readFileSync(f)), d = parseOts(before), report = await upgrade(d, { extra: o.calendar, fetchImpl }), after = serializeOts(d);
      for (const r of report) log(`${f}: ${r.status}  ${r.uri}  ${r.detail || ''}`);
      if (!report.length) log(`${f}: no pending attestations`);
      if (!attestations(d.timestamp).some((a) => a.kind === 'bitcoin')) pending++;
      if (!same(before, after) && !o['dry-run']) { if (!fs.existsSync(f + '.bak')) fs.writeFileSync(f + '.bak', before, { flag: 'wx' }); fs.writeFileSync(f, after); log(`${f}: updated (earlier proof kept as ${f}.bak)`); }
    }
    return pending ? 1 : 0;
  }
  if (cmd === 'info') { if (o._.length !== 1) { log(HELP); return 2; } log(describe(parseOts(new Uint8Array(fs.readFileSync(o._[0]))))); return 0; }
  if (cmd === 'verify') {
    if (o._.length !== 1) { log(HELP); return 2; }
    const f = o._[0], d = parseOts(new Uint8Array(fs.readFileSync(f))), target = o.file || (f.endsWith('.ots') && fs.existsSync(f.slice(0, -4)) ? f.slice(0, -4) : null);
    if (target && d.hashOp !== 'sha256') throw new OtsError(`file hash op ${d.hashOp} is not supported for --file`);
    const headers = new Map(o.header.map((h) => { const [height, hx] = h.split(':'); return [Number(height), unhex(hx || '')]; }));
    const r = await verify(d, { fileDigest: target ? HASH.sha256(new Uint8Array(fs.readFileSync(target))) : null, headers, explorer: o.explorer || null, fetchImpl });
    if (o.json) log(JSON.stringify({ proof: f, file: target, digest: hex(d.digest), ...r }, null, 2));
    else {
      log(target ? `${target}: sha256 ${r.digestMatches ? 'matches the proof' : 'DOES NOT MATCH the proof'}` : `No file checked; the proof is for sha256 ${hex(d.digest)}`);
      for (const b of r.bitcoin) log(b.status === 'confirmed' ? `Bitcoin block ${b.height} (${b.blockHash}) attests the data existed by ${b.time}` : b.status === 'not checked' ? `Bitcoin block ${b.height}: proof says its merkle root is ${b.merkleRoot}. Give --explorer URL or --header ${b.height}:HEX to check it.` : `Bitcoin block ${b.height}: ${b.status} ${b.detail || ''}`);
      if (!r.bitcoin.length) for (const u of r.pending) log(`Pending at ${u}: not in a Bitcoin block yet`);
    }
    if (r.digestMatches === false || r.bitcoin.some((b) => b.status === 'MISMATCH' || b.status === 'error')) return 2;
    return r.bitcoin.some((b) => b.status === 'confirmed') ? 0 : 1;
  }
  log(HELP); return cmd && cmd !== 'help' && cmd !== '--help' ? 2 : 0;
}

if (typeof process !== 'undefined' && process.argv?.[1]) {
  const { pathToFileURL } = await import('node:url');
  if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(`${e.name}: ${e.message}`); process.exitCode = 2; });
  }
}
