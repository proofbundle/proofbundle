const endpoint = '/api/conformance/registry';

export function mountRegistryBrowser(after, fetchRegistry = fetch) {
  const doc = after.ownerDocument;
  const panel = doc.createElement('details');
  panel.className = 'card';
  panel.id = 'pb-source-registry';
  panel.innerHTML = `
    <summary>Browse the algorithm registry</summary>
    <p>Search recorded algorithms and standards, inspect their sources and follow namespace relationships.</p>
    <form>
      <div class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(12rem,1fr))">
        <label>Source <select name="source"><option value="archive">August 16 full registry</option><option value="estate">December 1 implementation evidence</option></select></label>
        <label>View <select name="view"><option value="search">Algorithm records</option><option value="bindings">Namespace bindings</option></select></label>
        <label>Algorithm or alias <input name="q" type="search" maxlength="160" placeholder="SHA-256"></label>
      </div>
      <div class="btn-row">
        <button type="submit" class="btn btn-primary">Search registry</button>
        <button type="button" class="btn btn-secondary" data-page="-1" disabled>Previous page</button>
        <button type="button" class="btn btn-secondary" data-page="1" disabled>Next page</button>
      </div>
    </form>
    <p data-registry-status role="status"></p>
    <p data-registry-retained hidden><a href="#algorithm-synthesis">Browse the evidence already retained on this page</a>.</p>
    <div class="vec-scroll">
      <table class="vec-table" hidden>
        <thead><tr><th scope="col">Record</th><th scope="col">Kind</th><th scope="col">Family or namespace</th><th scope="col">Recorded status</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <section data-registry-record hidden>
      <h3></h3>
      <p>Related records</p>
      <ul></ul>
      <details><summary>Source record and provenance</summary><pre class="code-block" style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:26em;overflow:auto"></pre></details>
    </section>`;
  after.after(panel);

  const form = panel.querySelector('form');
  const { source, view, q } = form.elements;
  const status = panel.querySelector('[data-registry-status]');
  const retained = panel.querySelector('[data-registry-retained]');
  const table = panel.querySelector('table');
  const body = table.tBodies[0];
  const record = panel.querySelector('[data-registry-record]');
  const previous = panel.querySelector('[data-page="-1"]');
  const next = panel.querySelector('[data-page="1"]');
  const pageSize = 25;
  let offset = 0;
  let pageRequest;
  let recordRequest;

  async function get(mode, params, signal) {
    const query = new URLSearchParams({ mode, source: source.value, ...params });
    const result = await fetchRegistry(`${endpoint}?${query}`, { cache: 'no-store', signal });
    let data;
    try { data = await result.json(); }
    catch { throw Error('Connect the ProofBundle browser bridge to browse the local registry.'); }
    if (!result.ok) throw Error(data.error || 'Registry request failed.');
    return data;
  }

  function link(id, name) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-secondary btn-sm';
    button.textContent = name;
    button.addEventListener('click', () => loadRecord(id));
    return button;
  }

  async function loadRecord(id) {
    recordRequest?.abort();
    const request = recordRequest = new AbortController();
    record.hidden = true;
    status.textContent = 'Loading registry record…';
    try {
      const detail = await get('record', { id }, request.signal);
      if (request.signal.aborted) return;
      record.querySelector('h3').textContent = detail.record.name ?? detail.record.canonical_name ?? id;
      const links = detail.relationships.map(edge => {
        const li = doc.createElement('li');
        const other = edge.source === id ? edge.target : edge.source;
        li.append(`${edge.relation.replaceAll('_', ' ').toLowerCase()} `, link(other, other));
        return li;
      });
      const list = record.querySelector('ul');
      list.replaceChildren(...links);
      list.hidden = !links.length;
      record.querySelector('p').hidden = !links.length;
      record.querySelector('pre').textContent = JSON.stringify(detail, null, 2);
      record.hidden = false;
      status.textContent = `Opened ${id}.`;
    } catch (error) {
      if (!request.signal.aborted) status.textContent = error.message;
    }
  }

  async function loadPage(requestedOffset) {
    pageRequest?.abort();
    recordRequest?.abort();
    const request = pageRequest = new AbortController();
    record.hidden = true;
    table.hidden = true;
    retained.hidden = true;
    previous.disabled = next.disabled = true;
    status.textContent = 'Loading registry…';
    try {
      const params = { offset: requestedOffset, limit: pageSize };
      if (view.value === 'search' && q.value.trim()) params.q = q.value.trim();
      const page = await get(view.value, params, request.signal);
      if (request.signal.aborted) return;
      offset = page.offset;
      body.replaceChildren(...page.records.map(item => {
        const tr = doc.createElement('tr');
        tr.insertCell().append(link(item.id, item.name ?? item.id));
        tr.insertCell().textContent = item.kind ?? (view.value === 'bindings' ? 'Namespace binding' : 'Evidence record');
        tr.insertCell().textContent = item.family ?? item.source ?? '';
        tr.insertCell().textContent = item.implementationStatus ?? item.assignmentStatus ?? '';
        return tr;
      }));
      table.hidden = !page.records.length;
      previous.disabled = offset === 0;
      next.disabled = offset + page.records.length >= page.total;
      status.textContent = page.records.length
        ? `Showing ${offset + 1}–${offset + page.records.length} of ${page.total.toLocaleString()} records.`
        : 'No matching registry records.';
    } catch (error) {
      if (!request.signal.aborted) {
        status.textContent = error.message;
        retained.hidden = !doc.getElementById('algorithm-synthesis');
      }
    }
  }

  form.addEventListener('submit', event => { event.preventDefault(); loadPage(0); });
  view.addEventListener('change', () => { q.disabled = view.value === 'bindings'; loadPage(0); });
  source.addEventListener('change', () => {
    view.options[1].disabled = source.value === 'estate';
    if (view.options[1].disabled) view.value = 'search';
    q.disabled = view.value === 'bindings';
    loadPage(0);
  });
  previous.addEventListener('click', () => loadPage(Math.max(0, offset - pageSize)));
  next.addEventListener('click', () => loadPage(offset + pageSize));
  panel.addEventListener('toggle', () => { if (panel.open && !pageRequest) loadPage(0); });
  return panel;
}

const testPanel = globalThis.document?.getElementById('pb-native-roundtrips');
if (testPanel) mountRegistryBrowser(testPanel);
