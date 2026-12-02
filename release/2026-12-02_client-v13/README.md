# Client build of 2026-12-02 (v13)

This build is the v12 public build with three more path-map rules applied. Nothing else changed: no code, no conformance definition, no result, no count.

The v12 public build still carried a Windows profile name in 310 places and a workstation hostname in 2. The four v12 path-map rules covered the Linux home, media and work prefixes but not the Windows profile directory, not the flattened form of it used in offloaded path names, and not the hostname. All 310 profile-name occurrences were in the path column of the embedded 2026-11-21 conformance results table; both hostname occurrences were in a comment in the client memory layer.

Pre-image (v12 public build, index.html and proofbundle.html): sha256 df9e143bb23ea6eeb37648be98564602d89a96d023acb7f5427c7978295ab007, 21,863,950 bytes.
Post-image (this build, index.html and proofbundle.html): sha256 b8548b1369b57e8b74f1cdef4c5b89ebda0069fa367c652b179cb337971569c1, 21,863,948 bytes.

The rules are in 2026-12-02_public-build_path-map.tsv. Unlike earlier path maps, the first column is the SHA-256 of the replaced source token rather than the token, so that this file does not republish what it removes. The holder of the source build can confirm each token by hashing it.

Checks made on the result:

- A byte walk of pre-image against post-image: every difference is one of the 312 rule matches (246 + 64 + 2); all other bytes are identical.
- No occurrence of either token remains.
- The 2026-11-21 results table has the same 2,409 rows and the same totals before and after: 376,711 cases, 365,214 pass, 6,723 fail, 4,774 error. Every column other than path and detail is identical.
- The 2026-12-01 external reference table is identical: 170 rows, 16,521 pass, 365 fail, 8 error.
- The embedded conformance definition and quick slice are identical (embedded text sha256 96cf9e15…37d1 and e6c32657…cf1e).

What this build does not have:

- It was produced by applying the rules to the v12 public build, not by rebuilding from the source build (sha256 99e5b586…1280). The source-side path map must gain the same three rules, or the next build from source will carry the tokens again.
- OpenTimestamps proofs for index.html, this README and the path map are in ots/. They were submitted on 2026-12-02 to four public calendars and are pending Bitcoin confirmation; `ots upgrade` completes them. They were made with the reference client directly, not through an anchor request signed by the two verifier keys, and the build itself is unsigned. Both need the release holder's keys.
- The built-in test suite cannot load its embedded 17,822-case definition: the definition (sha256 256de0b9…177f) contains a value nested 605 levels deep and the client's parser stops at 512 ("canonical-json parse error at offset 77367572: maximum nesting depth exceeded (limit 512)"). This was observed on the unmodified v12 bytes in headless Chromium and is unchanged in v13. No in-browser pass count exists for this definition on either build.
- The tokens remain in the git history of this repository and in the v12 release, which is preserved unmodified apart from index.html and proofbundle.html being superseded.
- Three other files in the repository carry the hostname (not the profile name) and were left unmodified because two of them are pinned by hash in earlier manifests: conformance/external-vectors/2026-11-15_claude-fable-5-2/2026-11-15_report_client-crypto-wycheproof_claude-fable-5-2.md, registry/2026-12-01/2026-12-01_registry-README.md, reports/environment-report.txt.

Drafting: prepared by Claude for FalseAlias.
