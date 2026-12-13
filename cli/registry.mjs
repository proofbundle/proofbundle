import { parseArgs } from 'node:util';
import { getRegistryCatalogRecord, readRegistryCatalog, searchRegistryCatalog } from '../registry/catalog.mjs';

const help = `ProofBundle source registry

  proofbundle registry summary [--source archive|estate] [--archive ZIP]
  proofbundle registry search [QUERY] [--source archive|estate] [--archive ZIP]
                             [--kind KIND] [--family FAMILY] [--status STATUS] [--limit N]
  proofbundle registry show ID [--source archive|estate] [--archive ZIP]
  proofbundle registry bindings [--archive ZIP]

The archive source reads the original August 16 full-surface ZIP from Downloads or
PROOFBUNDLE_REGISTRY_ARCHIVE. The estate source is the December 1 conformance
evidence snapshot. Use proofbundle conformance list for executable round trips.`;

export async function main(args, { log = console.log } = {}) {
  const [command = 'help', ...rest] = args;
  if (['help', '--help', '-h'].includes(command)) {
    log(help);
    return 0;
  }
  if (!['summary', 'search', 'show', 'bindings'].includes(command)) throw Error(help);
  const common = { source: { type: 'string' }, archive: { type: 'string' }, help: { type: 'boolean', short: 'h' } };
  const search = { limit: { type: 'string' }, kind: { type: 'string' }, family: { type: 'string' }, status: { type: 'string' } };
  const { positionals, values } = parseArgs({
    args: rest, allowPositionals: true,
    options: command === 'search' ? { ...common, ...search } : common,
  });
  if (values.help) {
    log(help);
    return 0;
  }
  const [value] = positionals;
  if (positionals.length > (command === 'search' || command === 'show' ? 1 : 0) || (command === 'show' && !value)) {
    throw Error(help);
  }
  if (values.source === 'estate' && (values.archive || command === 'bindings')) {
    throw Error('ZIP inputs and namespace bindings belong to the archive source.');
  }
  const catalog = await readRegistryCatalog(values);
  let result;
  switch (command) {
    case 'summary':
      result = {
        source: catalog.source,
        records: catalog.entries.length,
        namespaceBindings: catalog.namespaceBindings.length,
        relationships: catalog.relationships.length,
        references: catalog.references,
        evidenceCounts: catalog.evidenceCounts,
      };
      break;
    case 'search': {
      const limit = Number(values.limit ?? 50);
      if (!Number.isSafeInteger(limit) || limit < 1) throw Error('--limit must be a positive integer.');
      const matches = searchRegistryCatalog(catalog, { ...values, query: value });
      result = { source: catalog.source, total: matches.length, records: matches.slice(0, limit) };
      break;
    }
    case 'show':
      result = getRegistryCatalogRecord(catalog, value);
      break;
    case 'bindings':
      result = { source: catalog.source, namespaceBindings: catalog.namespaceBindings };
      break;
  }
  log(JSON.stringify(result, null, 2));
  return 0;
}
