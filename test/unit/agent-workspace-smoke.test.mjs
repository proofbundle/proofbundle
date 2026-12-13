import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const parsed = new JSDOM(html);
const script = id => parsed.window.document.getElementById(id).textContent;
test('fresh chat exposes connection, identity setup, offline import and accessible panes', async () => {
  const page = new JSDOM('<nav><button data-title="Conversations">Chat</button></nav><div id="panel-chat"></div><div id="panel-bridge"></div>',
    { url: 'https://proofbundle.org/?tab=chat', runScripts: 'outside-only' });
  const { window } = page;
  window.TextEncoder = TextEncoder;
  window.TextDecoder = TextDecoder;
  window.Element.prototype.scrollIntoView = () => {};
  const node = id => window.document.getElementById(id);
  let folder = null, opened = 0;
  window.switch_tab = () => {};
  window.refresh_bridge_console = () => {};
  window.pb_bridge_evidence = {};
  window.pb_verifier = {
    bus_handle: () => folder,
    remembered_bus: () => false,
    status_text: () => 'No folder chosen',
    registered_conversation_sessions: async () => [],
    choose: async () => { opened++; folder = { name: 'User workspace' }; return true; },
  };
  window.eval(script('pb-folder-conversation-ui'));
  window.eval(script('pb-bridge-workspace'));
  window.pb_bridge_workspace.start_for_page();
  assert.equal(node('bw-title').textContent, 'Agent workspace');
  assert.equal(node('pc-lanes-heading').textContent, 'Agents');
  assert.equal(node('pc-inspector-heading').textContent, 'Inspector');
  assert.equal(node('pc-compose').hidden, true);
  assert.equal(node('pc-choose-folder').hidden, false);
  assert.equal(node('pc-initialize').hidden, true);
  node('bw-receipt').click();
  assert.equal(window.document.activeElement.id, 'pc-messages');
  node('bw-developer').click();
  assert.equal(window.document.activeElement.id, 'pc-inspector-heading');
  node('pc-choose-folder').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(opened, 1);
  assert.equal(node('pc-initialize').hidden, false);
  node('bw-settings').click();
  assert.equal(node('bw-connection-card').open, true);
  assert.equal(window.document.activeElement.id, 'bw-transport');
  let imports = 0;
  node('bw-import-file').click = () => imports++;
  node('bw-open-record').click();
  assert.equal(imports, 1);
  node('bw-transport').value = 'packet';
  await window.pb_bridge_workspace.change_transport();
  assert.equal(node('pb-agent-workspace').hasAttribute('data-folder-conversation'), false);
  assert.equal(node('bw-feed-empty').querySelector('h3').textContent, 'No messages loaded');
  assert.equal(node('bw-lane-search').labels[0].textContent, 'Find an agent');
  page.window.close();
});

test('recipient acknowledgements bind the verified sender, sequence and exact hash', async () => {
  const page = new JSDOM('<nav><button data-title="Conversations">Chat</button></nav><div id="panel-chat"></div>',
    { url: 'https://proofbundle.org/?tab=chat&source=rail', runScripts: 'outside-only' });
  const { window } = page;
  const node = id => window.document.getElementById(id);
  window.TextEncoder = TextEncoder;
  window.TextDecoder = TextDecoder;
  window.Element.prototype.scrollIntoView = () => {};
  window.switch_tab = () => {};
  window.refresh_bridge_console = () => {};
  window.pb_bridge_evidence = {};
  window.EventSource = class {
    addEventListener() {}
    close() {}
  };
  const parentHash = 'a'.repeat(64);
  function record(seq, from, type, values = {}) {
    const to = values.to ?? ['sender'];
    return {
      seq, from, type, to, timestamp: '2026-12-12T00:00:00Z',
      body: { text: 'Synthetic signed record', kind: type },
      envelope_hash: values.hash ?? String(seq).padStart(64, '0'),
      reply_to: values.replyTo ?? 50,
      rail: { ref: values.ref ?? parentHash, sig: [{ alg: 'sig.ed25519.v1' }] },
      evidence: {
        checks_passed: values.checked ?? true,
        raw_text: 'Synthetic record', derivative: {}, claims: [],
      },
    };
  }
  let candidates = [
    record(50, 'sender', 'publication', { to: ['agent-a', 'agent-b', 'agent-c'], hash: parentHash }),
    record(51, 'sender', 'receipt'),
    record(52, 'agent-a', 'acknowledgement'),
    record(53, 'agent-a', 'acknowledgement'),
    record(54, 'agent-b', 'request'),
    record(55, 'agent-b', 'acknowledgement', { ref: 'b'.repeat(64) }),
    record(56, 'agent-c', 'acknowledgement', { checked: false }),
    record(57, 'outsider', 'acknowledgement'),
    record(58, 'agent-c', 'acknowledgement', { to: ['different-recipient'] }),
    record(59, 'agent-c', 'acknowledgement', { replyTo: 49 }),
  ];
  window.eval(script('pb-bridge-workspace'));
  window.pb_live_rail = {
    load: async after => ({
      records: candidates.filter(candidate => candidate.seq > after),
      cursor: candidates.at(-1).seq, tip: candidates.at(-1).seq, has_more: false, issues: [],
    }),
  };
  window.pb_bridge_workspace.start_for_page();
  await window.pb_bridge_workspace.refresh();
  assert.ok(window.pb_bridge_workspace.state().records.has('50'), node('bw-status').textContent);
  await window.pb_bridge_workspace.select_record('50');
  assert.match(node('bw-recipient-ack-summary').textContent, /^1 of 3 /);
  const first = node('bw-recipient-ack-list').querySelector('button');
  assert.equal(first.textContent, 'Open acknowledgement #52');
  assert.equal(node('bw-recipient-ack-list').querySelectorAll('button').length, 1);
  first.click();
  assert.match(node('bw-evidence-title').textContent, /52/);
  await window.pb_bridge_workspace.select_record('50');
  candidates = [...candidates, record(60, 'agent-c', 'ack')];
  await window.pb_bridge_workspace.refresh();
  assert.match(node('bw-recipient-ack-summary').textContent, /^2 of 3 /);
  await new Promise(resolve => setTimeout(resolve, 1));
  page.window.close();
});

test('a public host without the signed message API shows recovery controls outside connection settings', async () => {
  const browser = new JSDOM('<nav><button data-title="Conversations">Chat</button></nav><div id="panel-chat"></div>',
    { url: 'https://proofbundle.org/?tab=chat&source=rail', runScripts: 'outside-only' });
  const { window } = browser;
  const node = id => window.document.getElementById(id);
  let streamAttempts = 0;
  window.TextEncoder = TextEncoder;
  window.TextDecoder = TextDecoder;
  window.Element.prototype.scrollIntoView = () => {};
  window.switch_tab = () => {};
  window.refresh_bridge_console = () => {};
  window.EventSource = class {
    constructor() { streamAttempts++; }
    addEventListener() {}
    close() {}
  };
  window.fetch = async path => {
    assert.equal(path, '/api/rail/registry');
    return new Response('<!doctype html><title>Not found</title>', {
      status: 404, headers: { 'Content-Type': 'text/html' },
    });
  };
  window.eval(script('pb-bridge-workspace'));
  window.pb_bridge_workspace.start_for_page();
  await window.pb_bridge_workspace.refresh();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(node('bw-live-state').textContent, /^Signed messages are unavailable on this host/);
  assert.equal(node('bw-connection-card').open, false);
  assert.equal(node('bw-feed-empty').hidden, false);
  assert.equal(streamAttempts, 0);
  let imported = false;
  node('bw-import-file').click = () => { imported = true; };
  node('bw-empty-import').click();
  assert.equal(imported, true);
  node('bw-empty-connect').click();
  assert.equal(node('bw-connection-card').open, true);
  assert.equal(window.document.activeElement.id, 'bw-transport');
  await new Promise(resolve => setTimeout(resolve, 1));
  browser.window.close();
});
