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
  return file ? JSON.parse(await file.text()) : null;
}
by('files').addEventListener('change', reset);
by('files').addEventListener('submit', async event => {
  event.preventDefault();
  reset();
  const run = revision;
  try {
    const [snapshot, trust, previous] = await Promise.all(['snapshot', 'trust', 'previous'].map(read));
    if (run !== revision) return;
    const verified = verifySnapshot(snapshot, trust, { previous });
    const lineage = verified.previous_checkpoint_verified;
    by('state').textContent = verified.size+' verified records · '+trust.ledger_id+' · '+(lineage===null?'Genesis checkpoint':lineage?'Previous checkpoint verified':'Previous checkpoint required for lineage')+'\nCheckpoint SHA-256 '+verified.checkpoint_sha256;
    current = { snapshot, trust };
    by('save').disabled = by('ots').disabled = false;
    for (const entry of snapshot.entries) {
      const body = entry.record.body;
      const row = document.createElement('li');
      row.textContent = [body.kind,body.issuer,body.subject,body.predicate,body.artifact_sha256].filter(Boolean).join(' · ')+' ';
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
  } catch (error) { if (run === revision) {reset();by('state').textContent = error.message;} }
});
by('save').onclick = () => download('checkpoint.json', encodeCheckpoint(current.snapshot.checkpoint));
let lastProof = 0;
by('ots').onchange = async () => {
  const run = revision, proofId = ++lastProof, file = by('ots').files[0];
  by('anchor').textContent = '';
  if (!current || !file) return;
  try {
    if (file.size > 262144) throw Error('Proof exceeds the supported size.');
    const {snapshot,trust} = current;
    const bundle = importCheckpointProof(snapshot.checkpoint,new Uint8Array(await file.arrayBuffer()),trust);
    const result = await verifyCheckpointProof(bundle,trust);
    if (revision===run && lastProof===proofId) by('anchor').textContent = result.status+' · '+result.checkpoint_sha256;
  } catch (error) { if (revision===run && lastProof===proofId) by('anchor').textContent = error.message; }
};
