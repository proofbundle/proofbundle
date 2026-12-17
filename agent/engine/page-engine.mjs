// ProofBundle page engine (2026-12-17). Runs the code of the proofbundle.org page itself, outside a browser:
// the embedded pb_core crypto, the page helpers the agent portal uses (OpenTimestamps submit, canonical JSON,
// base64url, random), the agent post-quantum key functions from pb_local_identity, and the agent portal.
// Nothing here re-implements the protocol. Only the browser plumbing is replaced: localStorage (a Map the caller
// persists), IndexedDB custody (a record per agent holding the same fields the page keeps: identity, state packet
// and the 32-byte seed every key is derived from), location, and fetch (passed through, or injected).
// Used by the agent kit (keys stay on the agent's own machine), by the hosted route on the ProofBundle server
// (seed sealed at rest, opened only for a request that carries the agent secret), and by the tests.
import fs from 'node:fs'; import vm from 'node:vm'; import { webcrypto } from 'node:crypto';

const cache = new Map();
/* The slices of the page this engine runs, read once per page file and compiled once. */
export function page_sources(html_path) {
  const st = fs.statSync(html_path), ck = html_path + '\0' + st.size + '\0' + st.mtimeMs;
  if (cache.has(ck)) return cache.get(ck);
  const html = fs.readFileSync(html_path, 'utf8');
  const between = (a, b, from = 0) => { const i = html.indexOf(a, from); if (i < 0) throw Error('page is missing ' + a); const j = html.indexOf(b, i + a.length); if (j < 0) throw Error('page is missing the end of ' + a); return html.slice(i + a.length, j); };
  const fn = (head) => { const i = html.indexOf(head); if (i < 0) throw Error('page is missing ' + head); let d = 0, j = head.includes('({') ? html.indexOf('){', i) + 1 : html.indexOf('{', i); for (; j < html.length; j++) { const c = html[j]; if (c === '{') d++; else if (c === '}' && --d === 0) break; } return html.slice(i, j + 1); };
  const core_src = between('<!-- PB NATIVE CRYPTO START -->\n<script>', '</script>');
  const helpers = ['function b64u_encode(buf) {', 'function b64u_decode(s) {', 'function native_random(length) {', 'function canonical_json(object) {',
    'function esc(s) {'].map(fn).join('\n')
    + '\nfunction parse_native_json(text){return pb_core[\'src/canonical/canonical-json.mjs\'].parse_json(text);}\nfunction utf8(s) { return new TextEncoder().encode(s); }\n'
    + (() => { const a = html.indexOf('const ots_magic = '), f = fn('async function ots_submit_to_calendar(digest_bytes32, calendar_url) {'); return html.slice(a, html.indexOf(f) + f.length); })();
  const pq_src = ' /* 2026-12-17 Agent post-quantum keys.' + between(' /* 2026-12-17 Agent post-quantum keys.', ' return {keep,identity,');
  const derive_src = fn(' function derive_dialogue_key(seed){');
  const envelope_src = fn(' async function sign_agent_envelope({');
  const portal_src = between('<script id="pb-agent-portal-2026-12-17">\n', '\n</script>');
  const identity_src = `window.pb_local_identity=(()=>{
    const records=__pb_records, bytes_hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
    ${derive_src}
    async function agent_record(agent_id,session_id){const r=records.get(agent_id+'\\u0000'+session_id);if(!r)throw Error('no keys for that agent in this custody');return {...r};}
    ${pq_src}
    async function register_agent({agent_id,session_id,model=null,provider=null}){
      const k=agent_id+'\\u0000'+session_id; if(records.has(k))return records.get(k);
      const seed=native_random(32),kp=pb_core['crypto/ed25519.mjs'].key_pair_from_seed(seed),created=new Date().toISOString();
      const identity={id:agent_id,session_id,algorithm:'Ed25519',public_key_raw_b64u:b64u_encode(kp.public_key),registered_at:created};
      const body={schema:'ProofBundleAgentStatePacket/v1',agent_id,session_id,model,provider,registered_at:created,public_key_raw_b64u:identity.public_key_raw_b64u};
      const state_packet={body,digest_alg:'SHA3-384',signature_algorithm:'Ed25519',signature_b64u:b64u_encode(pb_core['crypto/ed25519.mjs'].sign(pb_core['crypto/keccak.mjs'].sha3_384(utf8(canonical_json(body))),seed))};
      const r={identity,state_packet,seed_b64u:b64u_encode(seed)}; records.set(k,r); __pb_on_record(k,r); return r;
    }
    async function agent_registration(a,s){const r=await agent_record(a,s);return {identity:r.identity,state_packet:r.state_packet};}
    ${envelope_src}
    const pb_dialogue_pq={transport:'none-outside-the-page'};
    return {register_agent,agent_registration,sign_agent_envelope,agent_pq_public,sign_agent_checkpoint,agent_kem_open,
      custody_persistent:async()=>true,keep:async()=>true,database:Promise.reject(Object.assign(Error('custody is outside a browser'),{quiet:true}))};
  })(); window.pb_local_identity.database.catch(()=>{});`;
  const out = {
    sha256_of_page: null, size: st.size,
    core: new vm.Script(core_src + '\nwindow.pb_core=pb_core;', { filename: 'pb_core' }),
    helpers: new vm.Script(helpers + '\nasync function chain_append(action, ref, note){ chain_log.push({action, ref, note}); if (chain_log.length > 1000) chain_log.splice(0, 500); }', { filename: 'page-helpers' }),
    identity: new vm.Script(identity_src, { filename: 'pb_local_identity' }),
    portal: new vm.Script(portal_src, { filename: 'agent-portal' }),
    sources: { core_src, helpers, pq_src, derive_src, envelope_src, portal_src },
  };
  cache.set(ck, out);
  return out;
}

/* records: Map of agent_id + '\u0000' + session_id -> { identity, state_packet, seed_b64u } (the custody record).
   storage: Map standing in for localStorage; the portal keeps its public state there under one key.
   on_record(k, r): called when a new custody record is made, so the caller can keep it (kit: a 0600 file;
   hosted: sealed under the agent secret). */
export function load_engine(html_path, { records = new Map(), storage = new Map(), fetch = null, origin = 'https://proofbundle.org',
  registry_base = null, custody = 'browser', on_record = () => {}, verify_bundle = null } = {}) {
  const S = page_sources(html_path);
  const ctx = { console, TextEncoder, TextDecoder, Uint8Array, URL, btoa, atob, crypto: webcrypto, setTimeout, clearTimeout,
    localStorage: { getItem: (k) => storage.has(k) ? storage.get(k) : null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) },
    location: { origin, pathname: '/', hash: '' }, document: { readyState: 'complete', getElementById: () => null, querySelector: () => null, addEventListener() {} }, addEventListener() {}, BroadcastChannel: undefined,
    fetch: fetch || (async () => { throw Error('no network in this engine'); }), Response, flash_toast() {}, dl_text() {},
    verify_bundle: verify_bundle || (async () => ({ code: 'not-run-outside-the-page', causes: [] })), chain_log: [],
    __pb_records: records, __pb_on_record: (k, r) => on_record(k, r), PB_AGENT_CUSTODY: custody };
  if (registry_base) ctx.PB_REGISTRY_BASE = registry_base;
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  S.core.runInContext(ctx); S.helpers.runInContext(ctx); S.identity.runInContext(ctx); S.portal.runInContext(ctx);
  return { ctx, P: ctx.pb_agent_portal, core: ctx.pb_core, records, storage };
}
