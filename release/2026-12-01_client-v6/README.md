# Client build of 2026-12-01 (v6)

This build is the published client of 2026-11-16 (sha256 c1d85fd6225f09dd92f531916f9e9fb5e28c622f30df6a4560792ee3445c7a9e) with four additions. The EU AI Act patch of 2026-11-21 adds the Article 11 and Article 12 mapping and the control map. The conformance panel embeds the run of 2026-11-20/21: 376,711 results, 365,214 pass, 6,723 fail and 4,774 error across 2,409 scheme rows. The external-reference panel embeds the run of 2026-12-01 of 68 implementation files against Python hashlib, the BLAKE3 official vectors, Wycheproof and NIST ACVP FIPS 203/204: 16,521 pass, 365 fail and 8 error. The memory layer records agent registrations, signed envelopes, signed messages, seals and every action-chain entry in the browser's own IndexedDB, offline, with BM25 search and JSONL/SQL export.

The memory layer was checked in headless Chrome over the DevTools pipe: the hooks attached, a chain entry was recorded, the panel rendered and the export produced. Its tables do not yet match the column set of the reference memory.sqlite3; that correction is in progress.

Host paths in embedded result tables are replaced by neutral labels; the replacements and their counts are in 2026-12-01_public-build_path-map.tsv. The source build's sha256 is 85e75ac5af909f455e7f088705a0b20a2f3b41de7d27d458efe70c25939239cb; the public build's is 845f84bfaf39e8b13144323cabb2b928e47774f60f2e4e98b36ec6c031191ca9.

Drafting: prepared by Claude Opus 5.5 for FalseAlias.
