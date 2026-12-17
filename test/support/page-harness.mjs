// Test support (2026-12-17). Loads the real code from the built page into a node:vm context: the embedded pb_core crypto,
// the page helpers the portal uses, the agent PQ functions inserted into pb_local_identity, and the agent portal.
// Only browser plumbing is stubbed: localStorage, IndexedDB custody (an in-memory record holding the same
// fields the page stores), BroadcastChannel, location, and the OpenTimestamps network call (injectable).
import fs from 'node:fs'; import vm from 'node:vm'; import { webcrypto } from 'node:crypto';
export function load_page(html_path, { ots_submit = null, fetch = null, origin = null } = {}) {
  const html = fs.readFileSync(html_path, 'utf8');
  const between = (a, b, from = 0) => { const i = html.indexOf(a, from); if (i < 0) throw Error('missing ' + a); const j = html.indexOf(b, i + a.length); if (j < 0) throw Error('missing end for ' + a); return html.slice(i + a.length, j); };
  const fn = (head) => { const i = html.indexOf(head); if (i < 0) throw Error('missing ' + head); let d = 0, j = head.includes('({') ? html.indexOf('){', i) + 1 : html.indexOf('{', i); for (; j < html.length; j++) { const c = html[j]; if (c === '{') d++; else if (c === '}' && --d === 0) break; } return html.slice(i, j + 1); };
  const core_src = between('<!-- PB NATIVE CRYPTO START -->\n<script>', '</script>');
  const helpers = ['function b64u_encode(buf) {', 'function b64u_decode(s) {', 'function native_random(length) {', 'function canonical_json(object) {',
    'function esc(s) {'].map(fn).join('\n')
    + '\nfunction parse_native_json(text){return pb_core[\'src/canonical/canonical-json.mjs\'].parse_json(text);}\nfunction utf8(s) { return new TextEncoder().encode(s); }\n'
    + (() => { const a = html.indexOf('const ots_magic = '), f = fn('async function ots_submit_to_calendar(digest_bytes32, calendar_url) {'); return html.slice(a, html.indexOf(f) + f.length); })();
  // the inserted identity functions, verbatim from the page, plus the page's own derive_dialogue_key
  const pq_src = ' /* 2026-12-17 Agent post-quantum keys.' + between(' /* 2026-12-17 Agent post-quantum keys.', ' return {keep,identity,');
  const derive_src = fn(' function derive_dialogue_key(seed){');
  const portal_src = between('<script id="pb-agent-portal-2026-12-17">\n', '\n</script>');
  const store = new Map();
  const ctx = { console, TextEncoder, TextDecoder, Uint8Array, URL, btoa, atob, crypto: webcrypto, setTimeout, clearTimeout,
    localStorage: { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    location: { origin: 'https://proofbundle.org', pathname: '/', hash: '' }, document: { readyState: 'complete', getElementById: () => null, querySelector: () => null, addEventListener() {} }, addEventListener() {}, BroadcastChannel: undefined,
    fetch: async () => { throw Error('network disabled in test'); }, Response, flash_toast() {}, dl_text() {},
    verify_bundle: async () => ({ code: 'not-run-in-test', causes: [] }), chain_log: [] };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(core_src + '\nwindow.pb_core=pb_core;', ctx, { filename: 'pb_core' });
  vm.runInContext(helpers, ctx, { filename: 'page-helpers' });
  vm.runInContext('async function chain_append(action, ref, note){ chain_log.push({action, ref, note}); }', ctx);
  if (ots_submit) ctx.fetch = ots_submit;   // the page's own ots_submit_to_calendar runs; only fetch is replaced
  if (fetch) ctx.fetch = fetch;
  if (origin) ctx.location.origin = origin;
  // in-memory custody standing in for IndexedDB: same record fields the page keeps (identity, state_packet, seed)
  vm.runInContext(`window.pb_local_identity=(()=>{
    const records=new Map(), bytes_hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
    ${derive_src}
    async function agent_record(agent_id,session_id){const r=records.get(agent_id+'\\u0000'+session_id);if(!r)throw Error('no record');return {...r};}
    ${pq_src}
    async function register_agent({agent_id,session_id,model=null,provider=null}){
      const k=agent_id+'\\u0000'+session_id; if(records.has(k))return records.get(k);
      const seed=native_random(32),kp=pb_core['crypto/ed25519.mjs'].key_pair_from_seed(seed),created=new Date().toISOString();
      const identity={id:agent_id,session_id,algorithm:'Ed25519',public_key_raw_b64u:b64u_encode(kp.public_key),registered_at:created};
      const body={schema:'ProofBundleAgentStatePacket/v1',agent_id,session_id,model,provider,registered_at:created,public_key_raw_b64u:identity.public_key_raw_b64u};
      const state_packet={body,digest_alg:'SHA3-384',signature_algorithm:'Ed25519',signature_b64u:b64u_encode(pb_core['crypto/ed25519.mjs'].sign(pb_core['crypto/keccak.mjs'].sha3_384(utf8(canonical_json(body))),seed))};
      const r={identity,state_packet,seed_b64u:b64u_encode(seed)}; records.set(k,r); return r;
    }
    async function agent_registration(a,s){const r=await agent_record(a,s);return {identity:r.identity,state_packet:r.state_packet};}
    ${fn(' async function sign_agent_envelope({')}
    const pb_dialogue_pq={transport:'none-in-test'};
    return {register_agent,agent_registration,sign_agent_envelope,agent_pq_public,sign_agent_checkpoint,agent_kem_open,
      custody_persistent:async()=>true,keep:async()=>true,database:Promise.reject(Object.assign(Error('no IndexedDB in test'),{quiet:true}))};
  })(); window.pb_local_identity.database.catch(()=>{});`, ctx, { filename: 'identity-harness' });
  vm.runInContext(portal_src, ctx, { filename: 'agent-portal' });
  return { ctx, P: ctx.pb_agent_portal, core: ctx.pb_core, store };
}
