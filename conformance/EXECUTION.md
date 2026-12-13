# Run ProofBundle conformance

The archive runner re-executes the 376,711 recorded implementation-case
outcomes, using 142 provider jobs and the original archive input bytes. The
historical counters stay in the result matrix beside the new counters.
The browser verdict definition has 17,822 cases. It exercises a different
entry point and uses its own Run control and receipt.

## Archive integration

```js
import { runArchiveConformance } from './conformance/archive-execution.mjs';

const summary = await runArchiveConformance({
  archive,
  output,
  keyfileIndex,
  workers: 4,
  signal: abortController.signal,
  onProgress(event) {
    publishProgress(event);
  },
});
```

Set the archive and protected-file index on the host. The options can also be
supplied as `PROOFBUNDLE_CONFORMANCE_ARCHIVE` and
`PROOFBUNDLE_KEYFILE_INDEX`. The output directory must be fresh. Neither the
archive paths nor the output directory should be browser inputs.

The archive executes in an isolated process and interrupts its own workers on
cancellation. A `start` event carries completed and total job counts.
Each `provider` event carries those counts, the provider identity,
the digest or signature kind, and the measured disposition. The resolved
result includes the elapsed milliseconds. The output directory holds
`matrix.tsv`, `provider-results.ndjson`, and `summary.json`. A cancelled
run can retain partial provider records. The finalized summary is written
after every queued provider job has returned a disposition.

## Individual algorithm integration

```js
import { listRoundtripAlgorithms } from './conformance/individual-roundtrip.mjs';
import { runRoundtripInWorker } from './conformance/individual-roundtrip-worker.mjs';

const choices = listRoundtripAlgorithms();
const result = await runRoundtripInWorker({
  algorithm: 'AES-256-GCM',
  signal: abortController.signal,
});
```

Each selection runs its own operation. Report the checks and measured time
with the provider and registry disposition. Digests use known-answer or
independent differential checks. Key agreement, signing, authenticated
encryption, and encapsulation have paired operations. Hybrid rows exercise
generic combinations and retain their registry profile disposition.

| Individual status | Meaning |
| --- | --- |
| `PASS` | Every executed check passed. |
| `FAIL` | At least one executed check disagreed with its oracle. |
| `UNAVAILABLE` | A configured provider or fixture could not be loaded. |
| `ERROR` | The provider or runner raised an unexpected error. |

Configure `PROOFBUNDLE_RECOVERED_ECDH_REPO` and
`PROOFBUNDLE_RECOVERED_SUBKEY_REPO` for separately recovered source trees.
The repository's own paths are attempted when no override is configured.
Optional external vectors can be supplied through
`PROOFBUNDLE_CONFORMANCE_VECTORS`.

## Custody and timestamps

```js
import { attestConformanceResult } from './conformance/conformance-custody.mjs';

const custody = await attestConformanceResult({ output, signal });
// For an individual selection, also pass its `result` object.
```

Finalized source results stay separate from timestamp metadata. The custody
manifest binds each file's relative name, byte length and SHA-256. The built-in
OpenTimestamps implementation blinds every file digest with a per-leaf nonce.
It combines adjacent blinded leaf hashes into a binary SHA-256 Merkle tree
and submits the common commitment to configured calendars. The
`result-ots-tree.json` receipt retains per-member inclusion proofs, and each
member has its own detached `.ots` file. Verification checks that every
detached proof commits that member's SHA-256 and reaches the same Merkle node.
The same exact tree can recreate a missing detached sidecar without changing
the result files.

Custody status `PENDING` means a calendar receipt was obtained and the
proof carries pending attestations. `BITCOIN_ATTESTATION_PRESENT` means the
proof contains a Bitcoin attestation. Verification against a block header
uses the existing ProofBundle OTS verify command. Calendar delays or errors
leave the retained result bytes available for a later attestation attempt.
