import { getRegistryCatalogRecord, readRegistryCatalog, searchRegistryCatalog } from '../../registry/catalog.mjs';

const parameters = {
  summary: ['mode', 'source'],
  search: ['mode', 'source', 'q', 'kind', 'family', 'status', 'offset', 'limit'],
  record: ['mode', 'source', 'id'],
  bindings: ['mode', 'source', 'offset', 'limit'],
};

const fail = (status, message) => { throw Object.assign(Error(message), { status }); };

function number(value, fallback, min, max) {
  if (value === null) return fallback;
  const parsed = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    fail(400, 'Invalid registry pagination');
  }
  return parsed;
}

function paginate(catalog, records, {offset, limit}) {
  return { source: catalog.source, total: records.length, offset, limit, records: records.slice(offset, offset + limit) };
}

export function makeRegistryCatalogQuery({ archive, load = readRegistryCatalog } = {}) {
  const snapshots = new Map();
  return async query => {
    const mode = query.get('mode') ?? 'summary';
    const source = query.get('source') ?? 'archive';
    if (!Object.hasOwn(parameters, mode) || !['archive', 'estate'].includes(source)) {
      fail(400, 'Invalid registry operation or source');
    }
    const seen = new Set();
    for (const [key, value] of query) {
      if (!parameters[mode].includes(key) || seen.has(key) || value.length > 160 || /[\x00-\x1f\x7f]/.test(value)) {
        fail(400, 'Invalid registry query');
      }
      seen.add(key);
    }
    if (mode === 'record' && !query.get('id')) fail(400, 'A registry record ID is required');
    if (mode === 'bindings' && source !== 'archive') fail(400, 'Namespace bindings belong to the archive source');
    const page = {
      offset: number(query.get('offset'), 0, 0, Number.MAX_SAFE_INTEGER),
      limit: number(query.get('limit'), 30, 1, 100),
    };

    if (!snapshots.has(source)) {
      snapshots.set(source, Promise.resolve().then(() => load({ source, archive })).catch(() => {
        snapshots.delete(source);
        fail(503, 'The configured registry snapshot is unavailable');
      }));
    }
    const catalog = await snapshots.get(source);
    if (mode === 'summary') return {
      source: catalog.source,
      records: catalog.entries.length,
      namespaceBindings: catalog.namespaceBindings.length,
      relationships: catalog.relationships.length,
      evidenceWithResults: catalog.evidenceCounts?.algorithm_entries_with_evidence,
      references: catalog.references.length,
    };
    if (mode === 'record') {
      try { return getRegistryCatalogRecord(catalog, query.get('id')); }
      catch { fail(404, 'No registry record matches that ID'); }
    }
    if (mode === 'bindings') return paginate(catalog, catalog.namespaceBindings, page);
    const matches = searchRegistryCatalog(catalog, {
      query: query.get('q') ?? '', kind: query.get('kind'),
      family: query.get('family'), status: query.get('status'),
    });
    return paginate(catalog, matches.map(entry => ({
      id: entry.id, name: entry.name ?? entry.canonical_name,
      family: entry.family, kind: entry.kind,
      implementationStatus: entry.implementationStatus ?? entry.status,
      specificationStatus: entry.specificationStatus,
    })), page);
  };
}
