// Test support (2026-12-17). Loads the real code from the built page through the shared page engine
// (agent/engine/page-engine.mjs): pb_core crypto, page helpers, the agent PQ functions from pb_local_identity,
// and the agent portal. Only browser plumbing is replaced; the OpenTimestamps network call is injectable.
import { load_engine } from '../../agent/engine/page-engine.mjs';
export function load_page(html_path, { ots_submit = null, fetch = null, origin = null, registry_base = null, custody = 'browser' } = {}) {
  const e = load_engine(html_path, { fetch: fetch || ots_submit || null, origin: origin || 'https://proofbundle.org', registry_base, custody });
  return { ctx: e.ctx, P: e.P, core: e.core, store: e.storage, records: e.records };
}
