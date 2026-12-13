import { parseJSON } from '../src/canonical/canonical-json.mjs';
import { verifySnapshot, createInclusionProof, verifyInclusionProof, encodeCheckpoint } from '../src/ledger/public-ledger.mjs';
import { importCheckpointProof, verifyCheckpointProof } from '../src/ledger/checkpoint-ots.mjs';

const by = id => document.getElementById(id);
let revision = 0;
let current;

function reset() {
  revision++;
  current = null;
  by('entries').replaceChildren();
  by('state').textContent = '';
  by('anchor').textContent = '';
  by('ots').value = '';
  by('headers').value = '';
  by('save').disabled = by('ots').disabled = true;
}
function download(name, bytes) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function read(id) {
  const file = by(id).files[0];
  if (!file) return null;
  if (!file.size || file.size > 32 * 1024 * 1024) throw Error('Select a nonempty file of at most 32 MiB.');
  return parseJSON(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
}
function render(snapshot, trust, previous) {
  const verified = verifySnapshot(snapshot, trust, { previous });
  const lineage = verified.previous_checkpoint_verified;
  by('state').textContent = verified.size+' verified records · '+trust.ledger_id+' · '+(lineage===null?'Genesis checkpoint':lineage?'Previous checkpoint verified':'Previous checkpoint required for lineage')+'\nCheckpoint SHA-256 '+verified.checkpoint_sha256;
  current = { snapshot, trust };
  by('save').disabled = by('ots').disabled = false;
  for (const entry of snapshot.entries) {
    const body = entry.record.body;
    const row = document.createElement('li');
    const title=document.createElement('div'); title.className='record-title';
    const seq=document.createElement('span');seq.className='record-seq';seq.textContent='#'+entry.seq;
    const kind=document.createElement('span');kind.textContent=body.kind||'Attestation';title.append(seq,kind);row.append(title);
    const fields=document.createElement('dl');fields.className='record-fields';
    for(const [name,value] of [['Issuer',body.issuer],['Subject',body.subject],['Predicate',body.predicate],['Artifact SHA-256',body.artifact_sha256]]){if(value==null)continue;const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=name;dd.textContent=typeof value==='string'?value:JSON.stringify(value);fields.append(dt,dd);}row.append(fields);
    const details=document.createElement('details'),summary=document.createElement('summary'),source=document.createElement('pre');summary.textContent='Inspect signed record';source.textContent=JSON.stringify(entry,null,2);details.append(summary,source);row.append(details);
    const button = document.createElement('button');
    button.textContent = 'Save inclusion proof';
    button.onclick = () => {
      const proof = createInclusionProof(snapshot, trust, entry.seq);
      verifyInclusionProof(proof, trust);
      download('inclusion-'+entry.seq+'.json', JSON.stringify(proof));
    };
    row.append(button);
    by('entries').append(row);
  }
}
by('files').addEventListener('change', reset);
by('files').addEventListener('submit', async event => {
  event.preventDefault();
  reset();
  const run = revision;
  try {
    const [snapshot, trust, previous] = await Promise.all(['snapshot', 'trust', 'previous'].map(read));
    if (run !== revision) return;
    render(snapshot,trust,previous);
  } catch (error) { if (run === revision) {reset();by('state').textContent = error.message;} }
});
by('save').onclick = () => download('checkpoint.json', encodeCheckpoint(current.snapshot.checkpoint));
let lastProof = 0;
async function checkProof() {
  const run = revision, proofId = ++lastProof, file = by('ots').files[0];
  by('anchor').textContent = '';
  if (!current || !file) return;
  try {
    if (file.size > 262144) throw Error('Proof exceeds the supported size.');
    const {snapshot,trust} = current;
    const bundle = importCheckpointProof(snapshot.checkpoint,new Uint8Array(await file.arrayBuffer()),trust);
    const headers = new Map();
    for (const line of by('headers').value.split(/\r?\n/).map(line => line.trim()).filter(Boolean)) {
      const match = /^(0|[1-9][0-9]{0,9}):([0-9a-fA-F]{160})$/.exec(line);
      if (!match || headers.has(Number(match[1]))) throw Error('Supply each block height once with 80 bytes of header hex.');
      headers.set(Number(match[1]),Uint8Array.from(match[2].match(/../g), byte => parseInt(byte,16)));
    }
    const result = await verifyCheckpointProof(bundle,trust,{headers});
    if (revision===run && lastProof===proofId) by('anchor').textContent = result.status+' · '+result.checkpoint_sha256;
  } catch (error) { if (revision===run && lastProof===proofId) by('anchor').textContent = error.message; }
}
by('ots').onchange = checkProof;
by('headers').oninput = checkProof;

by('open-review').onclick = async () => {
  by('files').reset();
  reset();
  const run = revision;
  const base = './review-20261209/';
  try {
    const responses = await Promise.all(['operator-trust.json','snapshot.json','checkpoint.json.ots'].map(name=>fetch(base+name)));
    if (responses.some(response=>!response.ok)) throw Error('Review ledger download failed.');
    const [keys, snapshotBytes, proofBytes] = await Promise.all(responses.map(response=>response.arrayBuffer()));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',keys));
    if (Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('') !== '5b22178400c1c2f6c1f40b4867006825cab995cc7acd6bbfcb4603f8981579f7') throw Error('Review authority file differs from the pinned digest.');
    const decoder = new TextDecoder('utf-8',{fatal:true});
    const trust = parseJSON(decoder.decode(keys)), snapshot = parseJSON(decoder.decode(snapshotBytes));
    const proof = importCheckpointProof(snapshot.checkpoint,new Uint8Array(proofBytes),trust);
    const anchor = await verifyCheckpointProof(proof,trust);
    if (revision!==run) return;
    render(snapshot,trust,null);
    by('anchor').textContent = anchor.status+' · '+anchor.checkpoint_sha256;
  } catch (error) { if (revision===run) {reset();by('state').textContent=error.message;} }
};
