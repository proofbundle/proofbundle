// Read existing signed records using the operator's already configured custody.
// This reader never publishes, changes a source record, or invokes a provider.
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {createCanonicalEnvelopeCapability} from './canonical-envelope.mjs';
import {unpackConversationRecord} from './conversation-codec.mjs';
import {loadConfig} from '../conversation.mjs';
import {loadActor, readRecord, hash, verifyVerifier, verifyVerdict, verifyDelivery,
  verifyPQCapability} from '../conversation-wire.mjs';
import {PQ_DIALOGUE, PQ_VERIFIER_FILE} from '../pq-dialogue.mjs';

export function readableRequestAllowed(req, port) {
  const origins = new Set(['http://127.0.0.1:' + port, 'http://localhost:' + port]);
  return req.headers['sec-fetch-site'] !== 'cross-site' &&
    (req.headers.origin === undefined || origins.has(req.headers.origin));
}

export function createReadableRecordReader({canonicalConfigurations, conversationConfigs = [], openRecord, loadRecordActor = loadActor}) {
  if (!Array.isArray(canonicalConfigurations) || !Array.isArray(conversationConfigs))
    throw Error('Explicit existing custody and conversation configurations required');
  const capabilities = new Map();
  const contexts = conversationConfigs.map(file => {
    if (typeof file !== 'string' || !path.isAbsolute(file)) throw Error('Absolute conversation config required');
    return {file, config: loadConfig(file)};
  });
  const configurations = new Map(canonicalConfigurations.map(c => [c.own.identity_id, c]));
  if (configurations.size !== canonicalConfigurations.length) throw Error('Duplicate custody identity');
  const getCapability = id => {
    if (capabilities.has(id)) return capabilities.get(id);
    const c = configurations.get(id);
    if (!c) throw Error('Recipient has no configured local custody');
    const capability = createCanonicalEnvelopeCapability({...c,
      peers: canonicalConfigurations.filter(other => other.own.identity_id !== id).map(other => other.own)});
    capabilities.set(id, capability);
    return capability;
  };

  function verifiedBody(envelopeHash, selection) {
    const errors = [];
    for (const {file, config: c} of contexts) {
      if (selection && selection.recipient !== c.actor_id) continue;
      const folder = path.join(c.bus, 'verdicts');
      if (!fs.existsSync(folder)) continue;
      try {
        const names = fs.readdirSync(folder).filter(name => /^(0|[1-9][0-9]*)\.json$/.test(name))
          .sort((a, b) => Number(a.slice(0, -5)) - Number(b.slice(0, -5)));
        const verifier = readRecord(path.join(c.bus, 'verifier.json')).value;
        verifyVerifier(verifier, c.verifier_pin);
        let previous = 'genesis', expectedSeq = 0;
        for (const name of names) {
          // Read only the required prefix. A later damaged receipt cannot hide an earlier message.
          if (selection && expectedSeq > selection.seq) break;
          if (Number(name.slice(0, -5)) !== expectedSeq) throw Error('Missing verifier receipt ' + expectedSeq);
          const verdict = readRecord(path.join(folder, name)).value;
          verifyVerdict(verifier, verdict, expectedSeq++, previous);
          previous = hash(verdict);
          if (verdict.envelope_hash !== envelopeHash) continue;
          if (selection && verdict.seq !== selection.seq) throw Error('Delivery sequence differs from the transport key');
          const route = verdict.relay.find(value => value.recipient === c.actor_id && value.status === 'delivered');
          if (!route) break;
          const expected = 'inbox/' + c.actor_id + '/' + verdict.seq + '.json';
          if (route.file !== expected) throw Error('Signed delivery locator differs from recipient');
          const actor = loadRecordActor(c);
          try {
            const pq = c.dialogue_transport === PQ_DIALOGUE ? verifyPQCapability(verifier,
              readRecord(path.join(c.bus, PQ_VERIFIER_FILE)).value, c.verifier_pin) : undefined;
            const delivery = readRecord(path.join(c.bus, expected)).value;
            if (selection && hash(delivery) !== selection.hash) throw Error('Stored delivery differs from the signed rail payload');
            const body = verifyDelivery(c, actor, verdict, delivery, route, pq);
            return {content: body, conversation: body,
              verdict: {seq: verdict.seq, hash: hash(verdict), outcome: verdict.outcome,
                plaintext_sha256: verdict.plaintext_sha256},
              source: {config: file, delivery: path.join(c.bus, expected), envelope_hash: envelopeHash}};
          } finally {actor.seed?.fill(0); actor.receiveKey?.fill(0);}
        }
      } catch (error) {errors.push(error.message);}
    }
    if (errors.length) throw Error('Existing delivery failed verification: ' + errors.join('; '));
    return null;
  }

  function queuedBody(envelopeHash) {
    for (const {config: c} of contexts) {
      if (!fs.existsSync(c.database)) continue;
      const db = new DatabaseSync(c.database, {readOnly: true});
      try {
        const row = db.prepare('SELECT id,body,envelope,verdict_seq,outcome FROM outgoing WHERE envelope_hash=?').get(envelopeHash);
        if (!row || !row.envelope || hash(JSON.parse(Buffer.from(row.envelope))) !== envelopeHash) continue;
        const body = JSON.parse(row.body);
        return {content: body, conversation: body, status: 'local_outgoing_copy',
          recorded_outcome: row.outcome ?? null, recorded_verdict_seq: row.verdict_seq ?? null,
          source: {database: c.database, table: 'outgoing', id: row.id, envelope_hash: envelopeHash}};
      } finally {db.close();}
    }
    throw Error('Message body is not available in the configured conversation records');
  }

  return Object.freeze({read(record) {
    if (!record || !Number.isSafeInteger(record.seq) || record.seq < 1 ||
      !/^[a-f0-9]{64}$/.test(record.hash ?? '') || typeof record.body !== 'string')
      throw Error('An admitted source record is required');
    const result = {seq: record.seq, hash: record.hash, sender: record.src,
      recipients: record.to, kind: record.kind, source: {rail_seq: record.seq, rail_hash: record.hash}};
    if (record.kind !== 'sealed-envelope') {
      try {result.content = JSON.parse(record.body);} catch {result.content = record.body;}
      return result;
    }
    const opened = openRecord ? openRecord(record) : getCapability(record.to?.[0]).openRecord(record);
    const payload = JSON.parse(Buffer.from(opened.payload).toString('utf8'));
    if (payload.subject !== 'PB-CONVERSATION-TRANSPORT-1') return {...result, content: payload};
    const decoded = unpackConversationRecord(payload);
    const value = JSON.parse(decoded.bytes);
    if (!['outbox', 'delivery'].includes(decoded.key.kind))
      return {...result, transport_key: decoded.key, content: value};
    const envelopeHash = hash(decoded.key.kind === 'outbox' ? value : value.envelope);
    const selection = decoded.key.kind === 'delivery' ? {...decoded.key, hash: hash(value)} : undefined;
    let readable = verifiedBody(envelopeHash, selection);
    if (!readable && selection) throw Error('The exact delivery is not available in the configured conversation records');
    readable ??= queuedBody(envelopeHash);
    return {...result, transport_key: decoded.key, ...readable,
      source: {...result.source, ...readable.source}};
  }});
}
