#!/usr/bin/env node
// Successor of release/2026-12-01_client-v12/2026-12-01_pb-bus-anchor.mjs.
// Original release remains unchanged. Host executes these pinned bytes via stdin.
// 2026-12-01 claude-opus-5-5 (lane swarm-anchor). Anchor helper for the ProofBundle bus folder (client v12 and later).
// The client writes anchors/requests/<sha256 hex>.json (PB-ANCHOR-REQUEST-1), signed by the verifier keys published in verifier.json:
// Ed25519 (custody) and ML-DSA-65, each over UTF-8('PB-ANCHOR-REQUEST-1' || 0x00 || canonical_json(request without signatures)).
// For each request this helper checks the name, the version, both signatures against verifier.json (and verifier.json's own two
// signatures, and that verifier.json is the file first seen in this bus: helper/verifier-pin.json), then retains exactly the 32 digest bytes and feeds those bytes to the reference
// client `ots stamp` on stdin, collecting its binary proof from stdout. The client never reopens the retained input pathname. That proof's file digest is SHA-256(digest). The helper writes anchors/proofs/<digest>.ots with
// the header digest set to the requested digest followed by one sha256 op and the CLI's timestamp, which is the same proof the CLI
// would give for the original preimage (`ots verify -d <digest>` accepts it). Nothing is overwritten (O_EXCL) or deleted; refused
// requests are recorded in anchors/refused/. Every step is printed and appended to anchors/helper/helper-log.jsonl.
// usage: node 2026-12-01_pb-bus-anchor.mjs watch <bus> [--exit-after-idle <s>] [--max-runtime <s>] [--batch-ms <ms>] [-m <n>]
//        node 2026-12-01_pb-bus-anchor.mjs once <bus>        (process what is there, then exit)
//        node 2026-12-01_pb-bus-anchor.mjs upgrade <bus>     (ots upgrade on a copy of each proof; a changed proof is written as a new file)
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { spawn } from 'node:child_process'; import { pathToFileURL } from 'node:url';
const MAIN = process.argv[1] === '-' || (!!process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href);   // imported (for ots_parse): no side effects
const [MODE, BUS_ARG, ...rest] = MAIN ? process.argv.slice(2) : ['import', '.'];
const opt = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d; };
if (MAIN && (!['watch', 'once', 'upgrade'].includes(MODE) || !BUS_ARG)) { console.error('usage: watch|once|upgrade <bus> [--exit-after-idle s] [--max-runtime s] [--batch-ms ms] [-m n]'); process.exit(2); }
// Preserve the v12 signed-request and OTS formats. Bind directory handles so
// later pathname replacement cannot redirect helper reads, logs or proof writes.
const held = [], logicalPaths = new Map();
function bindRoot(value) {
  const fd = fs.openSync(value, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY);
  if (!fs.fstatSync(fd).isDirectory()) {fs.closeSync(fd); throw Error('Anchor root must be a directory');}
  held.push(fd); const bound='/proc/' + process.pid + '/fd/' + fd;
  logicalPaths.set(bound,''); return bound;
}
function childDir(parent, name) {
  const p = path.join(parent, name);
  try {fs.mkdirSync(p, {mode:0o700});} catch(e) {if(e.code !== 'EEXIST')throw e;}
  const fd = fs.openSync(p, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW);
  held.push(fd); const bound='/proc/' + process.pid + '/fd/' + fd;
  logicalPaths.set(bound,path.join(logicalPaths.get(parent) || '',name)); return bound;
}
function relativeBus(file) {
  for(const [bound,logical] of logicalPaths)if(file===bound||file.startsWith(bound+'/'))
    return path.join(logical,path.relative(bound,file));
  throw Error('Anchor artifact is outside its bound directories');
}
function readRegular(file, encoding) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.size > 16*1024*1024)throw Error('Anchor input must be a bounded regular file');
    return fs.readFileSync(fd, encoding);
  } finally {fs.closeSync(fd);}
}
function appendLog(file, line) {
  const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,0o600);
  try {if(!fs.fstatSync(fd).isFile())throw Error('Anchor log must be a regular file');fs.writeFileSync(fd,line);fs.fsyncSync(fd);}
  finally {fs.closeSync(fd);}
}
const BUS = MAIN ? bindRoot(BUS_ARG) : path.resolve(BUS_ARG);
const A = MAIN ? childDir(BUS,'anchors') : path.join(BUS,'anchors');
const REQ = MAIN ? childDir(A,'requests') : path.join(A,'requests');
const PRF = MAIN ? childDir(A,'proofs') : path.join(A,'proofs');
const REF = MAIN ? childDir(A,'refused') : path.join(A,'refused');
const HLP = MAIN ? childDir(A,'helper') : path.join(A,'helper');
const OTS = process.env.PB_OTS, TMP = process.env.TMPDIR, VERIFIER_PIN = process.env.PB_VERIFIER_SHA256;
if(MAIN && (!path.isAbsolute(OTS || '') || !path.isAbsolute(TMP || '')))throw Error('Explicit OTS executable and temporary directory required');
if(MAIN && !/^[0-9a-f]{64}$/.test(VERIFIER_PIN || ''))throw Error('Existing transport verifier pin required');
const CALENDARS = ['https://alice.btc.calendar.opentimestamps.org', 'https://bob.btc.calendar.opentimestamps.org', 'https://finney.calendar.eternitywall.com', 'https://btc.calendar.catallaxy.com'];
const M = Number(opt('-m', '4')), IDLE = Number(opt('--exit-after-idle', '0')), MAXRT = Number(opt('--max-runtime', '0')), BATCH_MS = Number(opt('--batch-ms', '1500'));
const DOMAIN = 'PB-ANCHOR-REQUEST-1', HEX64 = /^[0-9a-f]{64}$/;
const MAGIC = Buffer.from('004f70656e54696d657374616d7073000050726f6f6600bf89e2e884e89294', 'hex');
const sha = (b) => crypto.createHash('sha256').update(b).digest();
const canon = (x) => x === null || typeof x !== 'object' ? JSON.stringify(x) : Array.isArray(x) ? '[' + x.map(canon).join(',') + ']' : '{' + Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canon(x[k])).join(',') + '}';
const b64 = (s) => Buffer.from(String(s || ''), 'base64url');
const edKey = (raw) => crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), raw]), format: 'der', type: 'spki' });
const mlKey = (raw) => crypto.createPublicKey({ key: Buffer.concat([Buffer.from('308207b2300b0609608648016503040312038207a100', 'hex'), raw]), format: 'der', type: 'spki' });
const vrf = (key, msg, sig) => { try { return crypto.verify(null, msg, key, sig); } catch { return false; } };
const stamp = () => new Date().toISOString();
const say = (s) => console.log('[pb-bus-anchor ' + stamp().slice(11, 19) + 'Z] ' + s);
// Directory creation is descriptor-relative above; originals are never replaced.
const LOG = path.join(HLP, 'helper-log.jsonl');
const log = (o) => { const line = JSON.stringify(Object.assign({ ts: stamp(), helper: 'claude-opus-5-5 pb-bus-anchor', mode: MODE }, o)); appendLog(LOG, line + '\n'); say(line.slice(0, 900)); };
const write_new = (p, data) => {
  const fd=fs.openSync(p,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);
  try{fs.writeFileSync(fd,data);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  return sha(Buffer.isBuffer(data) ? data : Buffer.from(data)).toString('hex');
};

// ---- OpenTimestamps parser (sha256, append, prepend, reverse, hexlify; pending, bitcoin, litecoin attestations) ----
export function ots_parse(bytes) {
  const out = { ok: false, file_digest_hex: null, attestations: [], errors: [] }; let o = 0;
  if (bytes.length < 33 || !bytes.subarray(0, 31).equals(MAGIC)) { out.errors.push('magic'); return out; } o = 31;
  if (bytes[o++] !== 1) { out.errors.push('version'); return out; } if (bytes[o++] !== 0x08) { out.errors.push('file hash op is not sha256'); return out; }
  const d = bytes.subarray(o, o + 32); o += 32; if (d.length !== 32) { out.errors.push('truncated digest'); return out; } out.file_digest_hex = d.toString('hex');
  const need = (n) => { if (o + n > bytes.length) throw Error('truncated at ' + o); };
  const vu = () => { let n = 0, s = 0, b; do { need(1); b = bytes[o++]; n += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80); return n; };
  const vb = () => { const n = vu(); need(n); const v = bytes.subarray(o, o + n); o += n; return v; };
  const walk = (msg, depth) => { if (depth > 256) throw Error('depth'); for (;;) { need(1); const t = bytes[o++];
    if (t === 0xff) { walk(msg, depth + 1); continue; }
    if (t === 0x00) { need(8); const tag = bytes.subarray(o, o + 8).toString('hex'); o += 8; const p = vb(); let q = 0; const pv = () => { let n = 0, s = 0, b; do { b = p[q++]; n += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80); return n; };
      const a = { tag, commitment_hex: msg.toString('hex') };
      if (tag === '83dfe30d2ef90c8e') { const n = pv(); a.type = 'pending'; a.uri = p.subarray(q, q + n).toString('utf8'); } else if (tag === '0588960d73d71901') { a.type = 'bitcoin'; a.height = pv(); } else if (tag === '06869a0d73d71b45') { a.type = 'litecoin'; a.height = pv(); } else a.type = 'unknown';
      out.attestations.push(a); return; }
    if (t === 0xf0) msg = Buffer.concat([msg, vb()]); else if (t === 0xf1) msg = Buffer.concat([vb(), msg]); else if (t === 0x08) msg = sha(msg); else if (t === 0xf2) msg = Buffer.from(msg).reverse(); else if (t === 0xf3) msg = Buffer.from(msg.toString('hex')); else throw Error('op 0x' + t.toString(16)); } };
  try { walk(Buffer.from(d), 0); if (o !== bytes.length) out.errors.push('trailing bytes'); } catch (e) { out.errors.push(e.message); }
  out.ok = !out.errors.length && out.attestations.length > 0; return out;
}

// ---- verifier.json, pinned at first sight in this bus ----
function verifier_for(x25519) {
  const files = fs.readdirSync(BUS).filter((n) => /^verifier(-[0-9a-f]{16})?\.json$/.test(n));
  for (const n of files) { let text,v; try {text=readRegular(path.join(BUS,n));v=JSON.parse(text);} catch {continue;}
    if (!v || typeof v!=='object' || Array.isArray(v) || v.x25519_public_hex !== x25519) continue;
    const { signatures, ...body } = v, msg = Buffer.from('PB-VERIFIER-1\0' + canon(body));
    if(sha(Buffer.from(canon(body))).toString('hex')!==VERIFIER_PIN)continue;
    const self_ok = vrf(edKey(b64(v.ed25519_custody_public_key_raw_b64u)), msg, b64(signatures?.ed25519?.signature_b64u)) && vrf(mlKey(b64(v.mldsa65_public_b64u)), msg, b64(signatures?.mldsa65?.signature_b64u));
    const pinf = path.join(HLP, 'verifier-pin.json'), file_sha256 = sha(text).toString('hex');
    let pin = null; try { pin = JSON.parse(readRegular(pinf, 'utf8')); } catch {}
    if (!pin && self_ok) { const p = { pinned_at: stamp(), file: n, file_sha256, x25519_public_hex: v.x25519_public_hex, ed25519_custody_public_key_raw_b64u: v.ed25519_custody_public_key_raw_b64u, mldsa65_public_sha256: sha(b64(v.mldsa65_public_b64u)).toString('hex'), basis: 'self-signed verifier identity matches the existing transport verifier digest', transport_verifier_sha256: VERIFIER_PIN };
      try { write_new(pinf, JSON.stringify(p, null, 1) + '\n'); log({ event: 'verifier pinned', ...p }); pin = p; } catch (e) { pin = JSON.parse(readRegular(pinf, 'utf8')); } }
    return { file: n, v, self_ok, file_sha256, pin_ok: !!pin && pin.x25519_public_hex === v.x25519_public_hex && pin.ed25519_custody_public_key_raw_b64u === v.ed25519_custody_public_key_raw_b64u && pin.mldsa65_public_sha256 === sha(b64(v.mldsa65_public_b64u)).toString('hex') };
  }
  return null;
}
function check_request(name) {
  const why = [], f = path.join(REQ, name), text = readRegular(f), d = name.slice(0, 64); let q;
  try { q = JSON.parse(text.toString('utf8')); } catch (e) { return { retry: true, why: ['not JSON yet: ' + e.message] }; }
  if(!q || typeof q!=='object' || Array.isArray(q))return {ok:false,why:['Request must be a JSON object'],request_sha256:sha(text).toString('hex')};
  if (q.version !== DOMAIN) why.push('version ' + JSON.stringify(q.version) + ' is not ' + DOMAIN);
  if (q.digest_alg !== 'SHA-256') why.push('digest_alg is not SHA-256');
  if (q.digest_hex !== d) why.push('digest_hex ' + String(q.digest_hex).slice(0, 70) + ' differs from the file name');
  if (!q.covers || typeof q.covers.kind !== 'string') why.push('covers.kind missing');
  const ver = typeof q.verifier_x25519_public_hex === 'string' ? verifier_for(q.verifier_x25519_public_hex) : null;
  let ed_ok = false, ml_ok = false;
  if (!ver) why.push('no verifier.json in the bus folder holds verifier_x25519_public_hex ' + String(q.verifier_x25519_public_hex).slice(0, 70));
  else {
    if (!ver.self_ok) why.push(ver.file + ' self-signatures do not verify'); if (!ver.pin_ok) why.push(ver.file + ' is not the verifier pinned in anchors/helper/verifier-pin.json');
    const { signatures, ...body } = q, msg = Buffer.from(DOMAIN + '\0' + canon(body));
    ed_ok = signatures?.ed25519?.public_key_raw_b64u === ver.v.ed25519_custody_public_key_raw_b64u && vrf(edKey(b64(ver.v.ed25519_custody_public_key_raw_b64u)), msg, b64(signatures?.ed25519?.signature_b64u));
    ml_ok = signatures?.mldsa65?.public_key_sha256 === sha(b64(ver.v.mldsa65_public_b64u)).toString('hex') && vrf(mlKey(b64(ver.v.mldsa65_public_b64u)), msg, b64(signatures?.mldsa65?.signature_b64u));
    if (!ed_ok) why.push('Ed25519 custody signature does not verify under verifier.json'); if (!ml_ok) why.push('ML-DSA-65 signature does not verify under verifier.json');
  }
  return { ok: !why.length, why, q, digest_hex: d, request_sha256: sha(text).toString('hex'), verifier: ver && { file: ver.file, file_sha256: ver.file_sha256 }, ed25519_ok: ed_ok, mldsa65_ok: ml_ok };
}
const answered = (d) => fs.existsSync(path.join(PRF, d + '.ots')) || fs.readdirSync(REF).some((n) => n.startsWith(d + '.'));
function run_ots(args,input) {
  return new Promise((resolve) => { say('$ ' + OTS + ' ' + args.join(' '));
    const p=spawn(OTS,args,{env:{...process.env,TMPDIR:TMP},stdio:[input?'pipe':'ignore','pipe','pipe']});
    const chunks=[];let size=0,err='',overflow=false;
    p.stdout.on('data',x=>{size+=x.length;if(size>16*1024*1024){overflow=true;p.kill('SIGTERM');return;}chunks.push(x);});
    p.stderr.on('data',x=>{err=(err+x).slice(-65536);for(const l of String(x).split('\n'))if(l.trim())say('  [ots stderr] '+l);});
    p.on('error',error=>resolve({code:1,stdout:Buffer.alloc(0),stderr:error.message}));
    p.on('close',code=>resolve({code:overflow?1:code,stdout:Buffer.concat(chunks),stderr:err}));
    if(input){p.stdin.on('error',()=>{});p.stdin.end(input);}
  });
}
const inflight = new Set(); let busy = null, again = false, last_activity = Date.now(), handled = 0;
async function process_requests() {
  const names = fs.readdirSync(REQ).filter((n) => /^[0-9a-f]{64}\.json$/.test(n) && !inflight.has(n.slice(0, 64)) && !answered(n.slice(0, 64))).sort();
  const batch = [];
  for (const n of names) { const d = n.slice(0, 64);try {let c;
    try{c=check_request(n);}catch(error){c={ok:false,why:['Request read or validation failed: '+error.message]};}
    if (c.retry) { const age = Date.now() - fs.statSync(path.join(REQ, n)).mtimeMs; if (age < 5000) { say('request ' + n + ' not complete yet (' + c.why[0] + '); read again on the next change or in 2 s'); setTimeout(kick, 2000); continue; } c.ok = false; }
    if (!c.ok) { const rf = path.join(REF, d + '.' + stamp().replace(/[^0-9]/g, '').slice(0, 17) + '.json'); write_new(rf, JSON.stringify({ refused_at: stamp(), request_file: 'anchors/requests/' + n, request_sha256: c.request_sha256, why: c.why, ed25519_ok: c.ed25519_ok, mldsa65_ok: c.mldsa65_ok }, null, 1) + '\n');
      log({ event: 'request refused', digest_hex: d, why: c.why, refused_file: relativeBus(rf) }); handled++; continue; }
    log({ event: 'request accepted', digest_hex: d, covers: c.q.covers.kind, request_sha256: c.request_sha256, verifier: c.verifier, ed25519_ok: c.ed25519_ok, mldsa65_ok: c.mldsa65_ok });
    batch.push({ d, c }); inflight.add(d);
    }catch(error){say('request '+n+' could not be processed: '+error.message);}
  }
  if (!batch.length) return;
  last_activity = Date.now();
  for (const { d, c } of batch) {
    try {
    const digest=Buffer.from(d,'hex'), f=path.join(HLP,d+'.digest');
    try{write_new(f,digest);}catch(error){if(error.code!=='EEXIST')throw error;}
    if(!readRegular(f).equals(digest))throw Error('Retained input differs from the exact 32 digest bytes');
    const raw_f = path.join(HLP, d + '.digest.ots');
    let r={code:0,stderr:''},m_used=M;
    if(!fs.existsSync(raw_f)){
      // The reference CLI supports stdin -> stdout. Feed the exact admitted
      // digest bytes; it never reopens the retained input or output pathname.
      const args=m=>['--no-cache','-v','stamp',...CALENDARS.flatMap(c=>['-c',c]),'-m',String(m),'--timeout','20'];
      r=await run_ots(args(M),digest);
      const first=ots_parse(r.stdout);
      const firstValid=first.ok && first.file_digest_hex===sha(digest).toString('hex');
      if(r.code!==0 && !firstValid && M>2){log({event:'ots stamp with -m '+M+' failed without a valid proof; retrying once with -m 2',exit:r.code});m_used=2;r=await run_ots(args(2),digest);}
      if(r.stdout.length){const parsed=ots_parse(r.stdout);
        if(!parsed.ok||parsed.file_digest_hex!==sha(digest).toString('hex'))throw Error('OTS stdout does not commit to the submitted digest bytes');
        write_new(raw_f,r.stdout);
      }
    }
    if (!fs.existsSync(raw_f)) { log({ event: 'no proof', digest_hex: d, ots_exit: r.code, stderr_tail: r.stderr.slice(-600) }); inflight.delete(d); continue; }
    const raw = readRegular(raw_f), rp = ots_parse(raw);
    if (!rp.ok || rp.file_digest_hex !== sha(Buffer.from(d, 'hex')).toString('hex')) { log({ event: 'raw proof does not parse or does not commit to SHA-256(digest)', digest_hex: d, parse: rp }); inflight.delete(d); continue; }
    const proof = Buffer.concat([MAGIC, Buffer.from([0x01, 0x08]), Buffer.from(d, 'hex'), Buffer.from([0x08]), raw.subarray(31 + 2 + 32)]), pp = ots_parse(proof);
    if (!pp.ok || pp.file_digest_hex !== d) { log({ event: 'derived proof failed its own parse', digest_hex: d, parse: pp }); inflight.delete(d); continue; }
    const out = path.join(PRF, d + '.ots'); let h;
    try { h = write_new(out, proof); } catch (e) { log({ event: 'proof not written', digest_hex: d, error: e.message }); inflight.delete(d); continue; }
    handled++; last_activity = Date.now();
    log({ event: 'proof written', digest_hex: d, covers: c.q.covers.kind, proof_file: relativeBus(out), proof_sha256: h, proof_bytes: proof.length, raw_proof_file: relativeBus(raw_f), raw_proof_sha256: sha(raw).toString('hex'), ots_m: m_used,
      calendars_replied: pp.attestations.filter((a) => a.type === 'pending').map((a) => a.uri), calendars_asked: CALENDARS });
    inflight.delete(d);
    }catch(error){log({event:'request processing failed',digest_hex:d,error:error.message});}
    finally{inflight.delete(d);}
  }
}
function kick() { if (busy) { again = true; return busy; } busy = (async () => { do { again = false; await new Promise((r) => setTimeout(r, BATCH_MS)); try { await process_requests(); } catch (e) { log({ event: 'error', error: String(e.stack || e) }); } } while (again); })().finally(() => { busy = null; }); return busy; }

async function upgrade() {
  const UPW = childDir(HLP, 'upgrade');
  const ts = stamp().replace(/[^0-9]/g, '').slice(0, 14) + '-' + crypto.randomUUID();
  const results = [];
  for (const n of fs.readdirSync(PRF).filter((x) => /^[0-9a-f]{64}\.ots$/.test(x)).sort()) {
    const d = n.slice(0, 64), src = readRegular(path.join(PRF, n)), copy = path.join(UPW, d + '.' + ts + '.ots'); write_new(copy, src);
    const r = await run_ots(['--no-cache', '-v', 'upgrade', copy]); const now = readRegular(copy), changed = !now.equals(src), pp = ots_parse(now);
    const ent = { event: 'upgrade', digest_hex: d, source: 'anchors/proofs/' + n, ots_exit: r.code, changed, complete: /Success! Timestamp complete/.test(r.stderr), bitcoin: pp.attestations.filter((a) => a.type === 'bitcoin').map((a) => ({ height: a.height })), pending: pp.attestations.filter((a) => a.type === 'pending').map((a) => a.uri) };
    if (changed) { const out = path.join(PRF, d + '.upgraded-' + ts + '.ots'); ent.upgraded_file = relativeBus(out); ent.upgraded_sha256 = write_new(out, now); }
    log(ent); results.push(ent);
  }
  return results;
}

if (MAIN) {
say('bus ' + BUS + ' · mode ' + MODE + ' · ots ' + OTS + ' · calendars ' + CALENDARS.join(' ') + ' · -m ' + M);
log({ event: 'start', bus: BUS, pid: process.pid, exit_after_idle_s: IDLE, max_runtime_s: MAXRT });
if (MODE === 'upgrade') { const r = await upgrade(); log({ event: 'upgrade done', proofs: r.length, changed: r.filter((x) => x.changed).length }); process.exit(0); }
if (MODE === 'once') { await process_requests(); log({ event: 'once done', handled }); process.exit(0); }
const w = fs.watch(REQ, () => { last_activity = Date.now(); void kick(); });
let stopping = false; const stop = async (why) => { if (stopping) return; stopping = true; w.close(); if (busy) await busy; log({ event: 'stop', why, handled }); process.exit(0); };
process.on('SIGTERM', () => void stop('SIGTERM')); process.on('SIGINT', () => void stop('SIGINT'));
const t0 = Date.now();
const tick = setInterval(() => { if (MAXRT && Date.now() - t0 > MAXRT * 1000) void stop('max runtime ' + MAXRT + ' s'); else if (IDLE && handled && !busy && !inflight.size && Date.now() - last_activity > IDLE * 1000) void stop('idle ' + IDLE + ' s after the last request'); }, 1000);
tick.unref?.();
void kick();
say('watching ' + REQ + ' with fs.watch (no polling of the folder); Ctrl-C or SIGTERM stops');
}
