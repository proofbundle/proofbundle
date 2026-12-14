#!/usr/bin/env node
import {parseJSON} from '../src/canonical/canonical-json.mjs';
/* ProofBundle CLI — runs the exact same engine that ships in the browser,
   headlessly via jsdom. Cryptographic computations use embedded scratch providers. No reimplementation,
   no drift: this calls the same sealCore/verifyCore/runSelfTests functions
   that the HTML page calls, so CLI-sealed and browser-sealed bundles are
   byte-for-byte interchangeable.

   Usage:
     proofbundle selftest
     proofbundle seal <input.json> --digest SHA-256 --sig Ed25519 [--key keyfile.json] [--out sealed.json]
     proofbundle verify <bundle.json> [--context ctx.json]
     proofbundle keygen --sig Ed25519 [--out keyfile.json]
     proofbundle ots stamp|upgrade|info|verify ...
*/
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import {randomBytes,randomUUID} from '../crypto/random.mjs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ENGINE_PATH = process.env.PROOFBUNDLE_ENGINE
  || (existsSync(join(__dirname, '..', 'proofbundle.html')) && join(__dirname, '..', 'proofbundle.html'))
  || join(__dirname, '..', 'pwa', 'proofbundle.html');

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) args[a.slice(2)] = true;
      else { args[a.slice(2)] = next; i++; }
    }
    else args._.push(a);
  }
  return args;
}

async function bootEngine() {
  const { JSDOM, VirtualConsole } = await import('jsdom');
  if (!existsSync(ENGINE_PATH)) {
    console.error(`Engine file not found: ${ENGINE_PATH}`);
    console.error(`Set PROOFBUNDLE_ENGINE=/path/to/proofbundle.html or run from the repo root.`);
    process.exit(2);
  }
  const html = readFileSync(ENGINE_PATH, 'utf-8');
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/canvas|clearRect/i.test(e.message)) console.error('[engine]', e.message); });

  const dom = new JSDOM(html, {
    url: 'https://localhost/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(window) {
      const PageU8 = window.Uint8Array;
      const ne = new TextEncoder(), nd = new TextDecoder();
      if (!window.TextEncoder) window.TextEncoder = class { encode(s) { const b = ne.encode(s); const o = new PageU8(b.length); o.set(b); return o; } };
      if (!window.TextDecoder) window.TextDecoder = class { decode(b) { return nd.decode(b); } };
      const grv = (a) => { const t = randomBytes(a.length); a.set(t); return a; };
      try { Object.defineProperty(window, 'crypto', { configurable: true, value: { getRandomValues: grv, randomUUID } }); } catch {}
      if (!window.matchMedia) window.matchMedia = () => ({ matches: false, media: '', addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent() { return false; } });
      window.HTMLCanvasElement.prototype.getContext = () => null;
      if (!window.CryptoKey) window.CryptoKey = globalThis.CryptoKey;
    }
  });
  await new Promise((r) => dom.window.addEventListener('load', r));
  return dom.window;
}

async function closeEngine(win) {
  // The page starts its boot self-tests asynchronously. Closing the JSDOM
  // window while that task is still running leaves it executing against a
  // dismantled document and can turn a successful CLI operation into a late
  // uncaught exception. Let the boot task settle before releasing the window.
  // Client v14 and later do not start the self-tests at load (pb_selftest_at_load === false), so there is nothing to wait for.
  for (let i = 0; win.pb_selftest_at_load !== false && i < 120 && !(win.pb_selftest || win.PB_SELFTEST); i++) {
    await new Promise((r) => setTimeout(r, 250));
  }
  win.close();
}

async function cmdSelftest() {
  const win = await bootEngine();
  let st = null;
  // Client v14 and later: the page no longer runs its self-tests at load, so this command runs them.
  if (win.pb_selftest_at_load === false && typeof win.run_self_tests === 'function') await win.run_self_tests();
  for (let i = 0; i < 120 && !(st = (win.pb_selftest || win.PB_SELFTEST)); i++) await new Promise((r) => setTimeout(r, 250));
  if (!st) { console.error('FAIL: self-tests never completed'); process.exit(1); }
  const pass = st.filter((r) => r.ok).length;
  console.log(`self-test: ${pass}/${st.length} pass`);
  for (const r of st.filter((r) => !r.ok)) console.log(`  FAIL: ${r.name} ${r.note || ''}`);
  process.exit(pass === st.length ? 0 : 1);
}

async function cmdKeygen(args) {
  const sigAlg = args.sig || 'Ed25519';
  const win = await bootEngine();
  const key = await win.eval(`sig_keygen(${JSON.stringify(sigAlg)})`);
  const out = JSON.stringify(key, null, 2);
  if (args.out) { writeFileSync(args.out, out); console.log(`Key written to ${args.out}`); }
  else console.log(out);
  await closeEngine(win);
  process.exit(0);
}

async function cmdSeal(args) {
  const inputPath = args._[0];
  if (!inputPath) { console.error('usage: proofbundle seal <input.json> --digest SHA-256 --sig Ed25519 [--profile PB-INTEGRITY-1] [--key keyfile.json] [--out sealed.json]'); process.exit(2); }
  const digestAlg = args.digest || 'SHA-256';
  const sigAlg = args.sig || 'Ed25519';
  const bundleJson = readFileSync(inputPath, 'utf-8');
  const win = await bootEngine();

  // verifyCore rejects a bundle with no hdr.profile as MALFORMED, and sealCore
  // does not supply one. Without this, `seal` then `verify` — the sequence this
  // CLI's own usage string documents — produces an unverifiable bundle and no
  // error at seal time. Default to the base integrity profile and say so.
  const parsedBundle = parseJSON(bundleJson);
  parsedBundle.hdr = parsedBundle.hdr || {};
  if (args.profile) {
    parsedBundle.hdr.profile = args.profile;
  } else if (!parsedBundle.hdr.profile) {
    parsedBundle.hdr.profile = 'PB-INTEGRITY-1';
    console.error('No hdr.profile in input — defaulting to PB-INTEGRITY-1. ' +
                  'Override with --profile (e.g. --profile PB-EUAIA-A50-1).');
  }

  let key;
  if (args.key && existsSync(args.key)) {
    key = parseJSON(readFileSync(args.key, 'utf-8'));
  } else {
    key = await win.eval(`sig_keygen(${JSON.stringify(sigAlg)})`);
    const keyOut = args.key || 'proofbundle-key.json';
    writeFileSync(keyOut, JSON.stringify(key, null, 2));
    console.error(`No key supplied — generated new ${sigAlg} keypair, saved to ${keyOut}`);
  }

  win.__PB_CLI_BUNDLE__ = win.eval(`parse_native_json(${JSON.stringify(JSON.stringify(parsedBundle))})`);
  win.__PB_CLI_KEY__ = win.eval(`parse_native_json(${JSON.stringify(JSON.stringify(key))})`);
  const sealed = await win.eval(`seal_core(window.__PB_CLI_BUNDLE__, ${JSON.stringify(digestAlg)}, ${JSON.stringify(sigAlg)}, window.__PB_CLI_KEY__)`);
  const out = JSON.stringify(sealed, null, 2);
  if (args.out) { writeFileSync(args.out, out); console.log(`Sealed bundle written to ${args.out}`); }
  else console.log(out);
  await closeEngine(win);
  process.exit(0);
}

async function cmdVerify(args) {
  const bundlePath = args._[0];
  if (!bundlePath) { console.error('usage: proofbundle verify <bundle.json> [--context ctx.json] [--expected-signer pub_b64u]'); process.exit(2); }
  const bundle = parseJSON(readFileSync(bundlePath, 'utf-8'));
  const context = args.context && existsSync(args.context) ? parseJSON(readFileSync(args.context, 'utf-8')) : {};
  const win = await bootEngine();
  win.__PB_CLI_BUNDLE__ = win.eval(`parse_native_json(${JSON.stringify(JSON.stringify(bundle))})`);
  win.__PB_CLI_CTX__ = win.eval(`parse_native_json(${JSON.stringify(JSON.stringify(context))})`);
  win.__PB_CLI_SIGNER__ = args['expected-signer'] || null;
  const result = await win.eval(`verify_bundle(window.__PB_CLI_BUNDLE__, Object.assign({ context: window.__PB_CLI_CTX__ }, window.__PB_CLI_SIGNER__ ? { expected_signer: window.__PB_CLI_SIGNER__ } : {}))`);
  console.log(JSON.stringify(result, null, 2));
  // 1.0.0 verdicts: VERIFIED, or VERIFIED_WITH_WARNINGS when e.g. the signer key is carried in the bundle and no --expected-signer was given.
  const code = result.code || result.outcome;
  if (code === 'VERIFIED_WITH_WARNINGS') console.error('verified with warnings: ' + (result.warnings || []).map((w) => w.predicate || w.message).join(', '));
  process.exit(code === 'VERIFIED' || code === 'VERIFIED_WITH_WARNINGS' ? 0 : 1);
}

async function cmdBridgeWatch(rest) {
  const { runBridgeWatch } = await import(join(__dirname, '..', 'agent', 'bin', 'bridge-watch.mjs'));
  return runBridgeWatch(rest);
}

async function main() {
  const [, , cmd, ...rest] = process.argv;
  const args = parseArgs(rest);
  switch (cmd) {
    case 'selftest': return cmdSelftest();
    case 'seal': return cmdSeal(args);
    case 'verify': return cmdVerify(args);
    case 'keygen': return cmdKeygen(args);
    case 'bridge-watch': return cmdBridgeWatch(rest);
    case 'console': {
      const { cmdConsole } = await import('./proofbundle-unified.mjs');
      process.exitCode = await cmdConsole(args);
      return;
    }
    case 'itinerary': {
      const { buildItinerary } = await import('./proofbundle-unified.mjs');
      process.exitCode = await buildItinerary(args);
      return;
    }
    case 'registry': {
      const { main: registryMain } = await import('./registry.mjs');
      process.exitCode = await registryMain(rest);
      return;
    }
    case 'conformance':
    case 'roundtrip': {
      const { main: conformanceMain } = await import('./conformance.mjs');
      process.exitCode = await conformanceMain(cmd === 'roundtrip' ? ['roundtrip', ...rest] : rest);
      return;
    }
    case 'conversation': {
      const { main: conversationMain } = await import('../agent/conversation.mjs');
      process.exitCode = await conversationMain(rest);
      return;
    }
    case 'ots': { const { main: otsMain } = await import('./ots.mjs'); process.exitCode = await otsMain(rest); return; }
    case 'relay': {
      const { relayMain } = await import('./relay.mjs');
      try {
        process.exitCode = await relayMain(rest);
      } catch (error) {
        console.error(error.message);
        process.exitCode = 2;
      }
      return;
    }
    case 'swarm': {
      const { swarmMain } = await import('./relay.mjs');
      try {
        process.exitCode = await swarmMain(rest);
      } catch (error) {
        console.error(error.message);
        process.exitCode = 2;
      }
      return;
    }
    case 'ledger': {
      const { main: ledgerMain } = await import('./ledger.mjs');
      try {
        process.exitCode = await ledgerMain(rest);
      } catch (error) {
        console.error(error.message);
        process.exitCode = 2;
      }
      return;
    }
    default:
      console.log(`ProofBundle CLI

Usage:
  proofbundle selftest
  proofbundle console [--no-tty]
  proofbundle itinerary --actions FILE [--out FILE]
  proofbundle registry summary|search|show|bindings
  proofbundle conformance list|run [--output DIRECTORY] [--workers N]
  proofbundle roundtrip ALGORITHM [--output DIRECTORY] [--offline]
  proofbundle keygen --sig Ed25519 [--out keyfile.json]
  proofbundle seal <input.json> --digest SHA-256 --sig Ed25519 [--key keyfile.json] [--out sealed.json]
  proofbundle verify <bundle.json> [--context ctx.json]
  proofbundle bridge-watch [--from SEQ] [--agent ID] [--json]
  proofbundle conversation send|sync|history|run --config FILE
  proofbundle ledger help   (public signed identities, attestations and checkpoint proofs)
  proofbundle relay status|register|submit|inbox|ack|memory|anchor|verify   (dual-PQC verifier-governed agent bus)
  proofbundle swarm run --tasks FILE [--concurrency N] [--model mimo-v2.6-flash] [--pro]
  proofbundle ots stamp|upgrade|info|verify ...   (built-in OpenTimestamps client; run "proofbundle ots help")`);
      process.exit(!cmd || ['help', '--help', '-h'].includes(cmd) ? 0 : 2);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
