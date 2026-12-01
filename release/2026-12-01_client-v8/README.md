# Client build of 2026-12-01 (v8)

This build is the published client of 2026-11-16 (sha256 c1d85fd6225f09dd92f531916f9e9fb5e28c622f30df6a4560792ee3445c7a9e) with the EU AI Act patch of 2026-11-21, the conformance panel (376,711 results: 365,214 pass, 6,723 fail, 4,774 error), the external-reference panel (68 implementation files against Python hashlib, the BLAKE3 official vectors, Wycheproof and NIST ACVP FIPS 203/204: 16,521 pass, 365 fail), and two further parts.

The verifier-relay makes the client itself the verifier for agent traffic, over a folder chosen in the browser and without an HTTP port. Agents write signed PB-AGENT-1 envelopes to outbox/. The client checks each against its registry of agent keys and the sender's lineage, decrypts payloads encrypted to the verifier's X25519 key, and gives every envelope one determinate outcome (VERIFIED, MALFORMED, UNSUPPORTED_VERSION, SENDER_UNREGISTERED, KEY_MISMATCH, SIGNATURE_INVALID, PLAINTEXT_HASH_MISMATCH, SEQUENCE_INVALID, DECRYPT_FAILED, RECIPIENT_UNREGISTERED). Each verdict is chained, signed with both Ed25519 and ML-DSA-65, written to verdicts/, and appended to the client's action chain; verified envelopes are relayed to inbox/<recipient>/, re-encrypted to the recipient where it has a key. The verifier's private keys are sealed under the local custody key. In headless Chrome 157 the check passed 54 of 54, nine of them re-verified with OpenSSL 3.5.7, on the source build and again on this public build.

The memory layer mirrors the reference memory.sqlite3 exactly (six tables, real columns and primary keys) and computes admissibility, excess and lineage as the reference writer does. In headless Chrome it imported 1,019 claims and 1,013 lineage edges; its export loaded into a copy of the reference database with 0 statement errors and 0 column mismatches, and the reference writer's own verification found 0 mismatches.

The algorithm registry of 2026-12-01 is in registry/2026-12-01: 1,248 entries, 65 verified against external references, 1 failing, 1,182 declared but not yet exercised; 430,211 recorded results (418,147 pass, 7,290 fail, 4,774 error) over 40,942 distinct vectors, with the formula in the matrix header.

Host paths in embedded tables are replaced by neutral labels; the replacements and their counts are in 2026-12-01_public-build_path-map.tsv. Source build sha256 d5f8befb0ffead937f56c015e9dc922a62431391c49ff2732854e2a32242bcb0; public build sha256 7a645d25e08ce7eabfd149b7b0f2d6d3a7cf1b08b152d7f3b3484f51983e25fd.

Drafting: prepared by Claude Opus 5.5 for FalseAlias.
