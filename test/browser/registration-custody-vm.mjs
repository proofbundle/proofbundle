// Exercises the actual embedded registration code and cryptography. Storage and faults are controlled fixtures.
// Usage: node test/browser/registration-custody-vm.mjs [PAGE.html]
import fs from 'node:fs'; import vm from 'node:vm'; import crypto from 'node:crypto'; import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const page = process.argv[2] ?? new URL('../../index.html', import.meta.url);
const t = fs.readFileSync(page, 'utf8');
const between = (a, b, from = 0) => { const i = t.indexOf(a, from), j = t.indexOf(b, i); if (i < 0 || j < 0) throw new Error('anchor ' + a); return t.slice(i, j); };
let core = between('<!-- PB NATIVE CRYPTO START -->', '<!-- PB NATIVE CRYPTO END -->'); core = core.slice(core.indexOf('<script>') + 8, core.lastIndexOf('</script>'));
const helpers = [between('function b64u_encode(buf) {', 'function b64u_decode(s) {'), between('function b64u_decode(s) {', '/* SHA-256'),
  between('function parse_native_json(text)', '/* Merkle tree'), between('async function digest_bytes(alg_id,data) {', '\n}\n') + '\n}\n',
  between('async function chain_append(action, ref, note) {', '/* ── bundle store')].join('\n');
const dialogue_src = between('window.pb_dialogue_pq=(()=>{', 'window.pb_native_basis=');
const relay = t.indexOf('<script id="pb-verifier-relay"'), fn = t.indexOf('async function register_agent_public(request){');
const baseline_block = t.slice(t.lastIndexOf(' /* 2026-12-11 claude-browser lane', fn), t.indexOf('async function register_from_file(input){', fn));
if (!baseline_block.includes('async function register_agent_public(request)')) throw new Error('Registration implementation was not found');
const BLOCK = baseline_block;

class LockManager { constructor() { this.q = new Map(); }
  request(name, cb) { const prev = this.q.get(name) ?? Promise.resolve(); const run = prev.catch(() => { }).then(() => cb()); const held = run.finally(() => { if (this.q.get(name) === held) this.q.delete(name); }); this.q.set(name, held); return run; } }
function browser() { const ls = new Map(); return { custody_ws: null, store: new Map(), misses: { n: 0 }, locks: new LockManager(), ls_fail: { on: false },
  localStorage: null, init() { const b = this; this.localStorage = { getItem: k => { if (b.ls_fail.on) throw new Error('storage blocked'); return ls.has(k) ? ls.get(k) : null; }, setItem: (k, v) => ls.set(k, String(v)) }; return this; } }.init(); }
function load(opts = {}, shared = null) {
  const br = shared ?? browser(), store = br.store, misses = br.misses, ctl = { custody: 'none', append_fail: 0, append_bogus: 0, persist: true, persist_mode: 'base', web_locks: true, slow: false, appends: 0, ...opts };
  const ctx = { __br: br, setTimeout, clearTimeout, window: {}, localStorage: br.localStorage, navigator: ctl.web_locks ? { locks: br.locks } : {}, TextEncoder, TextDecoder, Uint8Array, DataView, console: { ...console, warn() { } }, atob, btoa, crypto: globalThis.crypto,
    __store: store, __misses: misses, __ctl: ctl, __tick: () => new Promise(r => setImmediate(r)) };
  vm.createContext(ctx); vm.runInContext(core, ctx);
  vm.runInContext(`const enc=new TextEncoder(); const utf8=s=>enc.encode(s);
    const hex_of=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
    const pb_state={chain:[],sync:{enabled:false}}; function sync_push(){}
    const pb_ls_key='pb-test-state';
    if(__ctl.custody!=='none'){ window.aletheia_ready={then:(a,b)=>new Promise(()=>{}).then(a,b)}; }
    function library_db(){ const m=__ctl.custody; if(m==='locked')return new Promise(()=>{}); if(m==='error')return Promise.reject(new Error('Custody transaction failed'));
      return Promise.resolve({objectStoreNames:{contains:n=>n==='meta'},transaction(){return {objectStore(){return {get(){const q={};setTimeout(()=>{q.result=__br.custody_ws==null?undefined:{id:'workspace',state:{chain:JSON.parse(__br.custody_ws)}};q.onsuccess&&q.onsuccess();},0);return q;}};}};}}); }
    var persist_state=function(){ const m=__ctl.persist_mode;
      if(m==='throw')throw new Error('injected persist throw');
      if(__ctl.persist!==false&&m!=='resolve-false-nowrite'&&m!=='resolve-nowrite')localStorage.setItem(pb_ls_key,JSON.stringify({v:3,chain:pb_state.chain}));
      if(m==='base')return __ctl.persist;
      if(m==='custody'){if(__ctl.custody==='ok'&&__ctl.persist!==false)__br.custody_ws=JSON.stringify(pb_state.chain);const op=__ctl.persist===false?Promise.reject(new Error('injected IDB failure')):__tick().then(()=>undefined);op.catch(()=>{});return op;} /* as the custody override: op.catch(()=>{}); return op; */
      if(m==='undefined')return undefined;
      if(m==='resolve-false'){const op=Promise.resolve(false);return op;}
      if(m==='resolve-false-nowrite')return Promise.resolve(false);
      if(m==='resolve-nowrite')return Promise.resolve(undefined);
      return __ctl.persist; };
    ${helpers}
    ${dialogue_src}
    const base_chain_append=chain_append;
    chain_append=async function(a,r,n){ __ctl.appends++; if(__ctl.slow) await __tick();
      if(__ctl.append_fail>0){ __ctl.append_fail--; throw new Error('injected append failure'); }
      if(__ctl.append_bogus>0){ __ctl.append_bogus--; return {seq:999,hash:'not-in-chain',action:a,ref:r,note:n}; }
      return base_chain_append(a,r,n); };
    const pq=window.pb_dialogue_pq;
    const REGISTRATION='PB-AGENT-REGISTRATION-1', SAFE_ID=/^[A-Za-z0-9][A-Za-z0-9._@:+-]{0,159}$/;
    const ed=pb_core['crypto/ed25519.mjs'], mldsa=pb_core['crypto/mldsa.mjs'], sh=pb_core['crypto/sha256.mjs'];
    const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
    const sha_hex=bytes=>hex(sh.sha256(bytes)), chash=obj=>sha_hex(utf8(canonical_json(obj)));
    async function identity_record(id){ await __tick(); const r=__store.get(id); if(r===undefined)__misses.n++; return r===undefined?undefined:JSON.parse(r); }
    const pb_local_identity={ async keep_identity(rec){ await __tick(); if(!__store.has(rec.id)) __store.set(rec.id, JSON.stringify(rec)); return JSON.parse(__store.get(rec.id)); } };
    ${BLOCK}
    globalThis.__reg=register_agent_public; globalThis.__state=pb_state; globalThis.__verify_chain=verify_chain;`, ctx);
  const canon = (o) => Buffer.from(vm.runInContext(`canonical_json(JSON.parse(${JSON.stringify(JSON.stringify(o))}))`, ctx));
  return { ctx, br, store, ctl, misses, canon, chain: () => ctx.__state.chain, verify: () => ctx.__verify_chain(), reg: (o) => ctx.__reg(JSON.stringify(o)) };
}

// ephemeral keys: Ed25519 (node:crypto), ML-DSA-65 and ML-KEM-768 via the checkout's own modules
const tool = load(), M = vm.runInContext("pb_core['crypto/mldsa.mjs']", tool.ctx), K = vm.runInContext("pb_core['crypto/mlkem.mjs']", tool.ctx);
const b64u = b => Buffer.from(b).toString('base64url'), hx = b => Buffer.from(b).toString('hex');
const sha3 = b => crypto.createHash('sha3-384').update(b).digest(), sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
const pick = (kp, n) => kp.public_key ?? kp.publicKey ?? kp.ek ?? kp.encapsulation_key ?? kp[0] ?? Object.values(kp).find(v => v?.length === n);
function mldsa_key() { const kp = M.mldsa_keygen(new Uint8Array(crypto.randomBytes(32)), 'ML-DSA-65'); return { pk: new Uint8Array(pick(kp, 1952)), sk: new Uint8Array(kp.private_key ?? kp.secretKey ?? kp.privateKey ?? kp.sk ?? kp[1]) }; }
function dialogue() { const kp = K.mlkem_keygen(new Uint8Array(crypto.randomBytes(64)), 'ML-KEM-768'); const ek = Object.values(kp).find(v => v?.length === 1184) ?? pick(kp, 1184);
  if (ek?.length !== 1184) throw new Error('mlkem_keygen shape ' + Object.keys(kp)); return { transport: 'PB-DIALOGUE-MLKEM-2', receive_public_hex: hx(ek) }; }
let n_id = 0;
function identity() { const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519'); const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  return { id: `rev3-agent-${process.pid}-${++n_id}`, session: `s-${n_id}`, raw, privateKey }; }
function build(I, o = {}) {
  const keys = o.keys ?? [];
  const body = { schema: 'ProofBundleAgentStatePacket/v1', agent_id: I.id, session_id: I.session, public_key_raw_b64u: b64u(I.raw), registered_at: '2026-12-12T00:00:00.000Z',
    ...(o.dialogue && { dialogue: o.dialogue }) };
  if (keys.length) body.additional_signing_keys = keys.map(k => ({ algorithm: 'ML-DSA-65', registry_algorithm: 'sig.ml-dsa-65.v1', public_key_hex: hx(k.pk), public_key_sha256: sha256(k.pk) }));
  const digest = sha3(tool.canon(body));
  const sp = { body, digest_alg: 'SHA3-384', signature_algorithm: 'Ed25519', signature_b64u: b64u(crypto.sign(null, digest, I.privateKey)) };
  if (keys.length) sp.additional_signatures = keys.map(k => ({ alg: 'sig.ml-dsa-65.v1', lane: I.id, pub: hx(k.pk), value: hx(Buffer.from(M.mldsa_sign(k.sk, new Uint8Array(digest), new Uint8Array(crypto.randomBytes(32)), 'ML-DSA-65'))) }));
  if (o.sp_mut) o.sp_mut(sp);
  return { version: 'PB-AGENT-REGISTRATION-1', identity: { id: I.id, session_id: I.session, algorithm: 'Ed25519', public_key_raw_b64u: b64u(I.raw), fingerprint_sha256: sha256(I.raw) }, state_packet: sp };
}

const results = []; let failed = 0;
const gate = (name, ok, detail) => { results.push({ gate: name, pass: !!ok, ...(detail !== undefined && { detail }) }); if (!ok) failed++; };
const try_reg = async (p, req) => { try { return { ok: true, r: await p.reg(req) }; } catch (e) { return { ok: false, e: String(e.message) }; } };
const entries = (p, key) => p.chain().filter(e => e.action === 'register-agent-public' && e.ref === key);
const PENDING = 'stored; ledger receipt pending';

// ---------- L: ledger receipt ----------
{ const p = load(), I = identity(), q = build(I), x = await try_reg(p, q), r = x.r;
  const v = await p.verify();
  gate('L1 new: registered with ledger appended, entry in chain, chain verifies', x.ok && r.state === 'registered' && r.stored === 'new' && r.ledger?.state === 'appended' && r.ledger?.persisted === true
    && entries(p, r.key).length === 1 && entries(p, r.key)[0].hash === r.ledger?.hash && entries(p, r.key)[0].note === q.identity.fingerprint_sha256 && v.ok, x.ok ? r.ledger : x.e); }
{ const p = load({ append_fail: 1 }), q = build(identity());
  const a = await try_reg(p, q);
  gate('L2 append throws: stored, state pending, ledger failed, no hash, chain empty', a.ok && a.r.state === PENDING && a.r.stored === 'new' && a.r.ledger?.state === 'failed' && !('hash' in a.r.ledger) && p.store.size === 1 && p.chain().length === 0, a.ok ? a.r : a.e);
  const b = await try_reg(p, q);
  gate('L2 retry: already registered, ledger appended now, one entry', b.ok && b.r.state === 'already registered with this key' && b.r.stored === 'existing' && b.r.ledger?.state === 'appended' && entries(p, b.r.key).length === 1, b.ok ? b.r.ledger : b.e);
  const c = await try_reg(p, q);
  gate('L2 second retry: already-present, same hash, still one entry', c.ok && c.r.ledger?.state === 'already-present' && c.r.ledger?.hash === b.r.ledger?.hash && entries(p, c.r.key).length === 1 && p.ctl.appends === 2); }
{ const p = load({ append_bogus: 1 }), q = build(identity()), a = await try_reg(p, q);
  gate('L3 chain_append returns an entry not in pb_state.chain: failed, pending, no hash reported', a.ok && a.r.state === PENDING && a.r.ledger?.state === 'failed' && !('hash' in a.r.ledger), a.ok ? a.r.ledger : a.e);
  const b = await try_reg(p, q); gate('L3 retry recovers with a real entry', b.ok && b.r.ledger?.state === 'appended' && entries(p, b.r.key).length === 1); }
{ const p = load({ persist: false }), q = build(identity()), a = await try_reg(p, q);
  gate('L4 persist_state false: entry in memory but receipt pending (persisted:false)', a.ok && a.r.state === PENDING && a.r.ledger?.state === 'appended' && a.r.ledger?.persisted === false, a.ok ? a.r.ledger : a.e);
  p.ctl.persist = true; const b = await try_reg(p, q);
  gate('L4 retry with storage back: already-present, persisted, no duplicate', b.ok && b.r.state === 'already registered with this key' && b.r.ledger?.state === 'already-present' && b.r.ledger?.persisted === true && entries(p, b.r.key).length === 1); }
{ const p = load(); vm.runInContext('pb_state.chain=null', p.ctx); const a = await try_reg(p, build(identity()));
  gate('L5 no action chain: unavailable, pending, no hash', a.ok && a.r.state === PENDING && a.r.ledger?.state === 'unavailable' && !('hash' in a.r.ledger), a.ok ? a.r.ledger : a.e); }
{ const p = load({ slow: true }), q = build(identity());
  const [a, b] = await Promise.all([try_reg(p, q), try_reg(p, q)]);
  const st = [a.r?.ledger?.state, b.r?.ledger?.state].sort().join(',');
  gate('L6 concurrent identical new requests: both receipts, one ledger entry, same hash', p.misses.n >= 2 && a.ok && b.ok && entries(p, a.r.key).length === 1 && a.r.ledger?.hash === b.r.ledger?.hash && st === 'already-present,appended',
    { raced: p.misses.n >= 2, states: [a.r?.state, b.r?.state], ledger: st, entries: a.ok ? entries(p, a.r.key).length : null }); }
{ const p = load({ append_fail: 1, slow: true }), q = build(identity()); await try_reg(p, q);
  const rs = await Promise.all([try_reg(p, q), try_reg(p, q), try_reg(p, q)]);
  gate('L7 three concurrent retries after a failed append: one entry, all complete', rs.every(x => x.ok && x.r.state === 'already registered with this key') && entries(p, rs[0].r.key).length === 1 && new Set(rs.map(x => x.r.ledger?.hash)).size === 1,
    rs.map(x => x.r?.ledger?.state)); }
{ const p = load(), I = identity(), q = build(I), key0 = (await try_reg(load(), q)).r.key;
  await vm.runInContext(`chain_append('register-agent-public',${JSON.stringify(key0)},'not-this-fingerprint')`, p.ctx);
  await vm.runInContext(`chain_append('verify-relay',${JSON.stringify(key0)},${JSON.stringify(q.identity.fingerprint_sha256)})`, p.ctx);
  const a = await try_reg(p, q);
  gate('L8 entries with same key but other fingerprint or other action do not count', a.ok && a.r.ledger?.state === 'appended' && a.r.ledger?.seq === 2 && (await p.verify()).ok, a.ok ? a.r.ledger : a.e); }
// ---------- M: mixed dialogue (ML-KEM-768 policy) and ML-DSA-65 pins ----------
{ const p = load(), I = identity(), Q = mldsa_key(), D = dialogue(), D2 = dialogue(), Q2 = mldsa_key();
  const full = build(I, { keys: [Q], dialogue: D }), a = await try_reg(p, full);
  gate('M1 dual + dialogue registers, dialogue stored in state packet, ledger appended', a.ok && a.r.state === 'registered' && a.r.pq_key_sha256?.[0] === sha256(Q.pk)
    && JSON.parse([...p.store.values()][0]).state_packet.body.dialogue.receive_public_hex === D.receive_public_hex && a.r.ledger?.state === 'appended', a.ok ? a.r.state : a.e);
  const snap = JSON.stringify([...p.store]), n0 = p.chain().length;
  const cases = [
    ['M2 retry identical (fresh PQ signature) -> already registered, no new ledger entry', build(I, { keys: [Q], dialogue: D }), x => x.ok && x.r.state === 'already registered with this key' && x.r.ledger?.state === 'already-present'],
    ['M3 retry with a different dialogue key -> refused (dialogue pin)', build(I, { keys: [Q], dialogue: D2 }), x => !x.ok && x.e.includes('different dialogue policy')],
    ['M4 retry without dialogue -> refused (dialogue pin)', build(I, { keys: [Q] }), x => !x.ok && x.e.includes('different dialogue policy')],
    ['M5 retry Ed-only with same dialogue -> refused (PQ fail closed)', build(I, { dialogue: D }), x => !x.ok && x.e.includes('carries no post-quantum proof')],
    ['M6 retry with different ML-DSA key, same dialogue -> refused (PQ pin)', build(I, { keys: [Q2], dialogue: D }), x => !x.ok && x.e.includes('different post-quantum key set')],
    ['M7 retry same keys, tampered PQ signature -> refused', build(I, { keys: [Q], dialogue: D, sp_mut: sp => { const v = Buffer.from(sp.additional_signatures[0].value, 'hex'); v[9] ^= 1; sp.additional_signatures[0].value = hx(v); } }), x => !x.ok && x.e.includes('does not verify')],
  ];
  for (const [name, req, ok] of cases) { const x = await try_reg(p, req); gate(name, ok(x) && JSON.stringify([...p.store]) === snap && p.chain().length === n0, x.ok ? x.r.state : x.e.slice(0, 150)); }
}
{ const D = dialogue(), Q = mldsa_key();
  const intake = [
    ['M8 ML-KEM key with coefficients >= q (ff..ff) and valid PQ -> refused at intake', build(identity(), { keys: [Q], dialogue: { ...D, receive_public_hex: 'ff'.repeat(1184) } }), 'invalid ML-KEM dialogue policy'],
    ['M8b ML-KEM key of wrong length -> refused at intake', build(identity(), { keys: [Q], dialogue: { ...D, receive_public_hex: D.receive_public_hex.slice(2) } }), 'invalid ML-KEM dialogue policy'],
    ['M9 dialogue with extra field -> refused', build(identity(), { keys: [Q], dialogue: { ...D, extra: 'x' } }), 'invalid ML-KEM dialogue policy'],
    ['M10 dialogue wrong transport -> refused', build(identity(), { dialogue: { ...D, transport: 'PB-DIALOGUE-MLKEM-1' } }), 'invalid ML-KEM dialogue policy'],
    ['M11 valid dialogue, PQ signature stripped -> refused', build(identity(), { keys: [Q], dialogue: D, sp_mut: sp => { delete sp.additional_signatures; } }), 'must both be arrays'],
  ];
  for (const [name, req, needle] of intake) { const p = load(), x = await try_reg(p, req); gate(name, !x.ok && x.e.includes(needle) && p.store.size === 0 && p.chain().length === 0, x.ok ? x.r.state : x.e.slice(0, 150)); }
}
{ const p = load(), I = identity(), D = dialogue(); await try_reg(p, build(I, { dialogue: D })); const snap = JSON.stringify([...p.store]);
  const x = await try_reg(p, build(I, { keys: [mldsa_key()], dialogue: D }));
  gate('M12 Ed+dialogue pinned, retry adding PQ -> refused, nothing extended', !x.ok && x.e.includes('no post-quantum key') && JSON.stringify([...p.store]) === snap, x.ok ? x.r.state : x.e.slice(0, 150));
  const y = await try_reg(p, build(I, { dialogue: D }));
  gate('M13 Ed+dialogue pinned, identical retry -> already registered', y.ok && y.r.state === 'already registered with this key'); }
{ const p = load(), x = await try_reg(p, build(identity(), { dialogue: { transport: 'PB-DIALOGUE-MLKEM-2', receive_public_hex: 'ab'.repeat(1184) } }));
  gate('M8c recorded behaviour: a modulus-valid but never-generated ML-KEM key (ab..ab) passes FIPS 203 ek check and is accepted', x.ok && x.r.state === 'registered', x.ok ? x.r.state : x.e.slice(0, 120)); }
{ const p = load(), x = await try_reg(p, build(identity()));
  gate('M14 historical Ed-only, no dialogue, no PQ -> registered', x.ok && x.r.state === 'registered' && !('pq_key_sha256' in x.r)); }
async function race(name, A, B, needle) {
  const p = load({ slow: true }); const [a, b] = await Promise.all([try_reg(p, A), try_reg(p, B)]);
  const won = a.ok ? A : B, stored = JSON.parse([...p.store.values()][0]);
  const same = canon_eq(stored.state_packet.body, won.state_packet.body);
  gate(name, p.misses.n >= 2 && [a, b].filter(x => x.ok).length === 1 && same && [a, b].find(x => !x.ok).e.includes(needle) && p.chain().length === 1,
    { raced: p.misses.n >= 2, ok: [a.ok, b.ok], loser: [a, b].find(x => !x.ok)?.e?.slice(0, 110) });
}
const canon_eq = (x, y) => tool.canon(x).equals(tool.canon(y));
{ const I = identity(), Q = mldsa_key();
  await race('M15 concurrent dual+dialogue(D1) vs dual+dialogue(D2): first stands, other refused', build(I, { keys: [Q], dialogue: dialogue() }), build(I, { keys: [Q], dialogue: dialogue() }), 'stored at the same time');
  const J = identity(), D = dialogue();
  await race('M16 concurrent dual vs dual+dialogue, same Ed+PQ: first stands', build(J, { keys: [Q] }), build(J, { keys: [Q], dialogue: D }), 'stored at the same time');
  const L = identity();
  await race('M17 concurrent Ed+dialogue vs dual+dialogue: first stands', build(L, { dialogue: D }), build(L, { keys: [Q], dialogue: D }), 'stored at the same time'); }

// ---------- V: located entry must verify ----------
const eidx = (p, key) => p.chain().findIndex(e => e.action === 'register-agent-public' && e.ref === key);
const store_as_is = p => vm.runInContext(`localStorage.setItem(pb_ls_key,JSON.stringify({v:3,chain:pb_state.chain}))`, p.ctx);
const recompute = (p, k) => vm.runInContext(`(async()=>{const c=pb_state.chain,{hash,...rest}=c[${k}];c[${k}].hash=b64u_encode(await digest_bytes('SHA-256',utf8(canonical_json(rest))));})()`, p.ctx);
{ const p = load(), q = build(identity()), r0 = (await try_reg(p, q)).r, n = p.chain().length;
  vm.runInContext(`pb_state.chain[${eidx(p, r0.key)}].hash='AAAA'+pb_state.chain[${eidx(p, r0.key)}].hash.slice(4)`, p.ctx);
  const xb = await try_reg(p, q);
  gate('V1b corruption only in this tab\'s memory -> chain-diverged, pending, nothing appended', xb.ok && xb.r.state === PENDING && xb.r.ledger?.state === 'chain-diverged' && p.chain().length === n, xb.ok ? xb.r.ledger : xb.e);
  store_as_is(p); const x = await try_reg(p, q);
  gate('V1 matching entry with corrupted hash -> chain-invalid, pending, nothing appended', x.ok && x.r.state === PENDING && x.r.ledger?.state === 'chain-invalid' && !('hash' in x.r.ledger) && p.chain().length === n, x.ok ? x.r.ledger : x.e); }
{ const p = load(), q = build(identity());
  await vm.runInContext(`chain_append('other-action','x','y')`, p.ctx); await vm.runInContext(`chain_append('other-action','x2','y2')`, p.ctx);
  vm.runInContext(`pb_state.chain[1].prev='forged-prev'`, p.ctx); await recompute(p, 1); store_as_is(p);
  const x = await try_reg(p, q);
  gate('V2 earlier unrelated entry with broken prev link (hash recomputed) -> chain-invalid, no append', x.ok && x.r.ledger?.state === 'chain-invalid' && p.chain().length === 2, x.ok ? x.r.ledger : x.e); }
{ const p = load(), q = build(identity()); await vm.runInContext(`chain_append('other-action','x','y')`, p.ctx);
  const r0 = (await try_reg(p, q)).r; vm.runInContext(`pb_state.chain[${eidx(p, r0.key)}].seq=7`, p.ctx); await recompute(p, eidx(p, r0.key)); store_as_is(p);
  const x = await try_reg(p, q), v = await p.verify();
  gate('V3 matching entry with self-consistent hash but seq != position -> chain-invalid (verify_chain alone passes)', v.ok && x.ok && x.r.ledger?.state === 'chain-invalid' && /seq 7/.test(x.r.ledger.error), x.ok ? x.r.ledger : x.e); }

// ---------- P: persistence signal ----------
{ const p = load({ persist_mode: 'custody' }), x = await try_reg(p, build(identity()));
  gate('P1 custody persist_state (Promise resolves) -> registered, persisted true', x.ok && x.r.state === 'registered' && x.r.ledger?.persisted === true, x.ok ? x.r.ledger : x.e); }
{ const p = load({ persist_mode: 'custody', persist: false }), q = build(identity()), x = await try_reg(p, q);
  gate('P2 custody persist rejects -> pending, persisted false with error', x.ok && x.r.state === PENDING && x.r.ledger?.persisted === false && x.r.ledger.persist?.result === 'rejected' && /IDB/.test(x.r.ledger.persist.error), x.ok ? x.r.ledger : x.e);
  p.ctl.persist = true; const y = await try_reg(p, q);
  gate('P2 retry once IDB writes -> already registered, one entry', y.ok && y.r.state === 'already registered with this key' && y.r.ledger?.state === 'already-present' && entries(p, y.r.key).length === 1, y.ok ? y.r.ledger : y.e); }
{ const p = load({ persist_mode: 'undefined' }), x = await try_reg(p, build(identity()));
  gate('P3 rev5: persist_state returns undefined (no signal) but entry reads back from the authoritative store -> registered', x.ok && x.r.state === 'registered' && x.r.ledger?.persisted === true && x.r.ledger.stored?.local_storage === 'entry-read-back' && x.r.ledger.persist?.result === 'no-signal', x.ok ? x.r.ledger : x.e); }
{ const p = load({ persist_mode: 'throw' }), q = build(identity()), x = await try_reg(p, q);
  gate('P4 persist_state throws (base append rejects after push) -> pending', x.ok && x.r.state === PENDING, x.ok ? x.r.ledger : x.e);
  const y = await try_reg(p, q);
  gate('P4 retry while still throwing -> entry found, persisted false, pending, no duplicate', y.ok && y.r.state === PENDING && y.r.ledger?.state === 'already-present' && y.r.ledger.persisted === false && entries(p, y.r.key).length === 1, y.ok ? y.r.ledger : y.e);
  p.ctl.persist_mode = 'base'; const z = await try_reg(p, q);
  gate('P4 retry after persistence restored -> already registered', z.ok && z.r.state === 'already registered with this key' && entries(p, z.r.key).length === 1); }
{ const p = load(), q = build(identity()); await try_reg(p, q); vm.runInContext('persist_state=undefined', p.ctx);
  const x = await try_reg(p, q);
  gate('P5 persist_state missing on retry -> pending, persisted false, not available', x.ok && x.r.state === PENDING && x.r.ledger?.persisted === false && x.r.ledger.persist?.result === 'missing', x.ok ? x.r.ledger : x.e); }

// ---------- T: two tabs of one browser (shared localStorage, identity store, Web Locks; separate pb_state) ----------
const reload = p => vm.runInContext(`pb_state.chain=parse_native_json(localStorage.getItem(pb_ls_key)).chain`, p.ctx);
const shared_chain = br => JSON.parse(br.localStorage.getItem('pb-test-state') ?? '{"chain":[]}').chain;
{ const br = browser(), A = load({ persist_mode: 'custody' }, br), Bt = load({ persist_mode: 'custody' }, br), q = build(identity());
  await vm.runInContext(`chain_append('a-only','a','a')`, A.ctx); await reload(Bt);
  const a = await try_reg(A, q); const b = await try_reg(Bt, q);
  const sc = shared_chain(br);
  gate('T1 tab B (loaded before A registered) retries -> chain-stale, pending, B appends nothing', a.ok && a.r.state === 'registered' && b.ok && b.r.state === PENDING && b.r.ledger?.state === 'chain-stale' && Bt.chain().length === 1, b.ok ? b.r.ledger : b.e);
  gate('T1 shared chain keeps A\'s entries, one ledger entry', sc.length === 2 && sc[0].action === 'a-only' && sc.filter(e => e.action === 'register-agent-public').length === 1);
  await reload(Bt); const c = await try_reg(Bt, q);
  gate('T1 tab B after reload -> already registered, same hash as A', c.ok && c.r.state === 'already registered with this key' && c.r.ledger?.hash === a.r.ledger?.hash && shared_chain(br).length === 2, c.ok ? c.r.ledger : c.e); }
{ const br = browser(), A = load({ persist_mode: 'custody', slow: true }, br), Bt = load({ persist_mode: 'custody', slow: true }, br), q = build(identity());
  await vm.runInContext(`chain_append('a-only','a','a')`, A.ctx); await reload(Bt);
  const [a, b] = await Promise.all([try_reg(A, q), try_reg(Bt, q)]);
  const sc = shared_chain(br), states = [a.r?.ledger?.state, b.r?.ledger?.state].sort().join(',');
  gate('T2 concurrent same request in two tabs (Web Locks) -> one appends, other chain-stale; no lost or duplicate entry', a.ok && b.ok && states === 'appended,chain-stale'
    && sc.length === 2 && sc[0].action === 'a-only' && sc.filter(e => e.action === 'register-agent-public').length === 1 && a.r.ledger?.lock === 'web-locks', { states, shared_len: sc.length }); }
{ const br = browser(), A = load({}, br), Bt = load({}, br), q = build(identity());
  await vm.runInContext(`chain_append('a-only','a','a')`, A.ctx); await vm.runInContext(`(async()=>{const s=localStorage.getItem(pb_ls_key);await chain_append('b-only','b','b');localStorage.setItem(pb_ls_key,s);})()`, Bt.ctx);
  const b = await try_reg(Bt, q);
  gate('T3 tab B chain diverges from stored chain at 0 -> chain-diverged, no append', b.ok && b.r.ledger?.state === 'chain-diverged' && Bt.chain().length === 1, b.ok ? b.r.ledger : b.e); }
{ const p = load({ web_locks: false }), x = await try_reg(p, build(identity()));
  gate('T4 no navigator.locks -> in-page lock reported', x.ok && x.r.ledger?.lock === 'page' && x.r.state === 'registered'); }
{ const p = load(), q = build(identity()); p.br.ls_fail.on = true; const x = await try_reg(p, q);
  gate('T5 localStorage unreadable -> chain-unreadable, pending, no append', x.ok && x.r.ledger?.state === 'chain-unreadable' && p.chain().length === 0, x.ok ? x.r.ledger : x.e); }

// ---------- G: one lock for the whole chain (root review 11807) ----------
for (let attempt = 0; attempt < 3; attempt++) {
  const br = browser(), A = load({ persist_mode: 'custody', slow: true }, br), Bt = load({ persist_mode: 'custody', slow: true }, br), qa = build(identity()), qb = build(identity());
  const [a, b] = await Promise.all([try_reg(A, qa), try_reg(Bt, qb)]); const sc = shared_chain(br).map(e => e.hash);
  const claimed = [a, b].filter(x => x.ok && x.r.ledger?.persisted === true).map(x => x.r.ledger.hash);
  gate(`G1.${attempt} two tabs, DIFFERENT identities, concurrent: no persisted claim missing from the stored chain; one appended, other chain-stale`,
    claimed.length === 1 && claimed.every(h => sc.includes(h)) && [a, b].map(x => x.r?.ledger?.state).sort().join(',') === 'appended,chain-stale',
    { states: [a.r?.state, b.r?.state], ledgers: [a.r?.ledger?.state, b.r?.ledger?.state], claimed: claimed.length, stored_len: sc.length });
}
{ const p = load({ web_locks: false, slow: true }), q1 = build(identity()), q2 = build(identity());
  const [a, b] = await Promise.all([try_reg(p, q1), try_reg(p, q2)]);
  gate('G2 same tab without Web Locks, different identities concurrently: page queue serialises, both registered, two entries, chain verifies',
    a.ok && b.ok && a.r.state === 'registered' && b.r.state === 'registered' && p.chain().length === 2 && (await p.verify()).ok && a.r.ledger.lock === 'page', [a.r?.ledger?.state, b.r?.ledger?.state]); }
{ const p = load({ web_locks: false, slow: true }), q = build(identity());
  const [a, b] = await Promise.all([try_reg(p, q), try_reg(p, q)]);
  gate('G3 same tab without Web Locks, SAME request concurrently: page queue serialises, exactly one ledger entry', a.ok && b.ok && entries(p, a.r.key).length === 1 && [a.r.ledger?.state, b.r.ledger?.state].sort().join(',') === 'already-present,appended', { states: [a.r?.ledger?.state, b.r?.ledger?.state], n: a.ok ? entries(p, a.r.key).length : null }); }
// ---------- R: authoritative read-back ----------
{ const p = load({ persist_mode: 'resolve-nowrite' }), x = await try_reg(p, build(identity()));
  gate('R5 persist_state resolves (success signal) but nothing reaches storage -> pending, read-back absent', x.ok && x.r.state === PENDING && x.r.ledger?.persisted === false && x.r.ledger.persist?.result === 'resolved' && x.r.ledger.stored?.local_storage === 'absent', x.ok ? x.r.ledger : x.e); }
{ const p = load({ persist_mode: 'resolve-false-nowrite' }), x = await try_reg(p, build(identity()));
  gate('R1 persist_state resolves false and writes nothing (root case) -> pending, persisted false, read-back absent', x.ok && x.r.state === PENDING && x.r.ledger?.persisted === false && x.r.ledger.persist?.result === 'false' && x.r.ledger.stored?.local_storage === 'absent', x.ok ? x.r.ledger : x.e); }
{ const p = load({ persist_mode: 'resolve-false' }), x = await try_reg(p, build(identity()));
  gate('R2 persist_state resolves false even though a snapshot was written -> pending (a reported failure is not overridden)', x.ok && x.r.state === PENDING && x.r.ledger?.persisted === false && x.r.ledger.persist?.result === 'false', x.ok ? x.r.ledger : x.e); }
{ const p = load(), q = build(identity()); p.br.ls_fail.on = true; const x = await try_reg(p, q);
  gate('R3 localStorage unreadable and no custody layer -> chain-unreadable, nothing appended', x.ok && x.r.ledger?.state === 'chain-unreadable' && p.chain().length === 0, x.ok ? x.r.ledger : x.e); }
{ const p = load({ persist_mode: 'base' }), q = build(identity()); const x = await try_reg(p, q);
  gate('R4 base page (no custody): authority local_storage, entry read back', x.ok && x.r.state === 'registered' && x.r.ledger?.authority === 'local_storage' && x.r.ledger.stored?.local_storage === 'entry-read-back' && x.r.ledger.stored.custody === 'absent', x.ok ? x.r.ledger : x.e); }

// ---------- K: authoritative custody store must be readable before append (rev6) ----------
{ const p = load({ persist_mode: 'custody', custody: 'locked' }), q = build(identity()), x = await try_reg(p, q);
  gate('K1 custody layer present but locked -> authority-unreadable, pending, nothing appended, identity record stored', x.ok && x.r.state === PENDING && x.r.ledger?.state === 'authority-unreadable' && x.r.ledger.custody === 'locked' && p.chain().length === 0 && p.store.size === 1, x.ok ? x.r.ledger : x.e);
  p.ctl.custody = 'ok'; const y = await try_reg(p, q);
  gate('K2 same page after custody unlocks: retry appends, authority custody, entry read back from custody', y.ok && y.r.state === 'already registered with this key' && y.r.ledger?.state === 'appended' && y.r.ledger.authority === 'custody' && y.r.ledger.stored?.custody === 'entry-read-back' && y.r.ledger.persisted === true && p.chain().length === 1, y.ok ? y.r.ledger : y.e); }
{ const p = load({ persist_mode: 'custody', custody: 'error' }), x = await try_reg(p, build(identity()));
  gate('K3 custody read fails -> authority-unreadable (custody error), nothing appended', x.ok && x.r.ledger?.state === 'authority-unreadable' && x.r.ledger.custody === 'error' && p.chain().length === 0, x.ok ? x.r.ledger : x.e); }
{ const p = load({ persist_mode: 'custody', custody: 'ok' }); p.br.ls_fail.on = true; const x = await try_reg(p, build(identity()));
  gate('K4 localStorage unreadable, custody readable -> registered via custody read-back', x.ok && x.r.state === 'registered' && x.r.ledger?.authority === 'custody' && x.r.ledger.stored?.custody === 'entry-read-back' && x.r.ledger.stored.local_storage === 'unreadable', x.ok ? x.r.ledger : x.e); }
{ const br = browser(), A = load({ persist_mode: 'custody', custody: 'ok' }, br), Bt = load({ persist_mode: 'custody', custody: 'ok' }, br);
  await vm.runInContext(`chain_append('a-only','a','a')`, A.ctx); br.ls_fail.on = true; const x = await try_reg(Bt, build(identity()));
  gate('K5 custody holds an entry this tab lacks (localStorage unreadable) -> chain-stale against custody, nothing appended', x.ok && x.r.ledger?.state === 'chain-stale' && x.r.ledger.store === 'custody' && Bt.chain().length === 0, x.ok ? x.r.ledger : x.e); }

const sha = f => sha256(fs.readFileSync(f));
console.log(JSON.stringify({ page: String(page), page_sha256: sha(page), block_sha256: sha256(baseline_block),
  gates: results.length, failed, results }, null, 1));
process.exit(failed ? 1 : 0);
