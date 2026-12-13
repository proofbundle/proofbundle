import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { promisify } from 'node:util';

const ARCHIVE = '2026-08-16_proofbundle_crypto_registry_full_surface.zip';
const MEMBER = 'proofbundle_crypto_registry/registry/registry.json';
const ARCHIVE_SHA256 = 'aec5354ba7d2ed97c5a7807a8b35d4e62502bdf1f2a700aa146687a7fd2cf266';
const ESTATE_SHA256 = 'a0bab2901cdac44c814538e7772fc2048e83c79bee8f99dbaa66e62b0cd4f405';
const ESTATE_URL = new URL('./2026-12-01/2026-12-01_algorithm-registry.json', import.meta.url);
const readZipMember = promisify(execFile);

function checkedJson(bytes, expected, source) {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (sha256 !== expected) throw Error(`Registry source digest mismatch: ${source}`);
  return JSON.parse(bytes.toString('utf8'));
}

export async function readRegistryCatalog({ source = 'archive', archive } = {}) {
  if (source === 'estate') {
    const snapshot = checkedJson(await readFile(ESTATE_URL), ESTATE_SHA256, 'December 1 estate snapshot');
    return {
      source: { id: source, date: '2026-12-01', sha256: ESTATE_SHA256 },
      entries: snapshot.algorithms,
      namespaceBindings: [],
      relationships: [],
      references: snapshot.inputs,
      evidenceCounts: snapshot.counts,
    };
  }
  if (source !== 'archive') throw Error('Registry source must be archive or estate.');

  const path = resolve(archive ?? process.env.PROOFBUNDLE_REGISTRY_ARCHIVE ?? resolve(homedir(), 'Downloads', ARCHIVE));
  let bytes;
  try {
    ({ stdout: bytes } = await readZipMember('unzip', ['-p', path, MEMBER], {
      encoding: 'buffer', maxBuffer: 5 * 1024 * 1024, timeout: 15000,
    }));
  } catch (error) {
    if (error.code === 'ENOENT') throw Error('The unzip command is required to read the registry archive.');
    throw Error(`Cannot read the registry ZIP member from ${path}. Supply the original ZIP with --archive.`, { cause: error });
  }
  const snapshot = checkedJson(bytes, ARCHIVE_SHA256, MEMBER);
  return {
    source: { id: source, date: '2026-08-16', member: MEMBER, sha256: ARCHIVE_SHA256 },
    entries: snapshot.algorithms,
    namespaceBindings: snapshot.namespaceBindings,
    relationships: snapshot.relationships,
    references: snapshot.sources,
  };
}

function matchText(value, expected) {
  return typeof value === 'string' && value.toLowerCase().includes(expected);
}

export function searchRegistryCatalog(catalog, { query = '', kind, family, status } = {}) {
  const term = query.toLowerCase();
  return catalog.entries.filter(entry => {
    if (kind && entry.kind?.toLowerCase() !== kind.toLowerCase()) return false;
    if (family && !matchText(entry.family, family.toLowerCase())) return false;
    const recordedStatus = entry.implementationStatus ?? entry.status;
    if (status && recordedStatus?.toLowerCase() !== status.toLowerCase()) return false;
    return !term || [entry.id, entry.name ?? entry.canonical_name, ...(entry.aliases ?? [])]
      .some(value => matchText(value, term));
  });
}

export function getRegistryCatalogRecord(catalog, id) {
  const record = catalog.entries.find(entry => entry.id === id)
    ?? catalog.namespaceBindings.find(binding => binding.id === id);
  if (!record) throw Error(`No exact registry ID matches ${id}. Use registry search to find IDs.`);
  const relationships = catalog.relationships.filter(edge => edge.source === id || edge.target === id);
  const relatedIds = new Set(relationships.flatMap(edge => [edge.source, edge.target]));
  return {
    source: catalog.source,
    record,
    relationships,
    namespaceBindings: catalog.namespaceBindings.filter(binding => relatedIds.has(binding.id)),
    references: catalog.references,
  };
}
