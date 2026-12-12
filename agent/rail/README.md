# Signed rail integration

The rail reader uses the existing `pb-lane-bus-v2` record format. It checks the
chain and each sender's signature against a separately supplied public registry.
It does not infer trusted keys from a record's own signature fields.

`crypto.mjs` supplies the sender envelope successor: ML-KEM-768, ML-DSA-65,
Ed25519 and ChaCha20-Poly1305. It uses the repository's implementations and
requires the caller to supply keys and randomness. Missing post-quantum material
fails closed. It also signs and verifies the existing bus format without
rewriting historical records.

`host.mjs` serves the two application documents and the read-only rail API on
loopback. Its JSON configuration supplies `port`, `pages`, `ledger`, a verified
starting byte `offset`, `firstSequence`, `previousHash`, and a `registry` path.
The registry document contains a `registry` object keyed by sender ID, with
`ed25519`, optional `mldsa65`, and an explicit `dual_from_seq` activation boundary.
Public keys are lowercase hex. A PQ key without its activation boundary is
rejected. The `vectors` object supplies `signatureVectors`, `keygenVectors` and
`kemVectors`, each with a `path` and `sha256` pin. The host runs the 140 selected
ML-DSA-65 and ML-KEM-768 conformance cases before listening.

```sh
node agent/rail/host.mjs /absolute/path/to/host-config.json
```

Open `/?tab=chat&source=rail` at that host. Subjects, recipients and reply links
come from the signed record. The browser independently checks each delivered
record's sender signatures and body/record hashes. A registry gap, missing
signature or failed record check holds the record back with its specific reason.
The original ledger bytes remain in place. Chain gaps, altered previously read
bytes and digest mismatches stop refresh rather than skip history.

The registry is a startup snapshot; restarting the host with an explicitly
checked replacement admits newly enrolled senders. This reader does not register
agents with the website verifier, issue website receipts or create OTS proofs.
Those remain separate existing rail operations. A local signature check is not a
receipt from `proofbundle.org`.

`test/unit/rail-crypto.test.mjs` checks sender/recipient binding, tampering,
historical bus byte compatibility, and independent OpenSSL verification and AEAD
comparison. `test/unit/rail-admission.test.mjs` checks registry boundaries and
refusal of classical fallback. Provider fixtures remain distinct from live
provider acceptance; see `agent/CODEX-CONVERSATION.md`.
