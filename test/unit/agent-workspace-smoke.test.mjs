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
