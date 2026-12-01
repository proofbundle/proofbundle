# Client build of 2026-12-01 (v12)

This build is v11 with external time attestation restored. The application writes an anchor request, signed with both of its verifier keys, into the bus folder for each verdict-chain head, each action-chain head, each identity at assignment and each EU AI Act evidence record. A helper, 2026-12-01_pb-bus-anchor.mjs in this folder, checks both signatures and submits the digest to the four public OpenTimestamps calendars with the reference `ots` client. It then writes the proof back, and the application parses it, checks that it commits to the requested digest, and marks the record anchored-pending until a Bitcoin attestation is present (anchored-confirmed). `node 2026-12-01_pb-bus-anchor.mjs upgrade <bus>` completes pending proofs later.

The page could not submit to the calendars before: it sent a content type that triggers a CORS preflight, which the calendars do not answer. It now uses a type that needs no preflight, and in-page submission remains as a fallback when no bus folder is attached.

With the anchor witness exercised, the structural statuses for the 482 operator units of the EU AI Act basis are COVERED 96 and PARTIAL 386 (eu-ai-act/basis/2026-12-01/2026-12-01_AI_ACT_BASIS.v12-status.json). The 72 units of the action family moved to COVERED. Checks on this build: anchoring end to end 20/20 with real calendar submissions, structural check 42/42, verifier-relay 54/54 (also on this public build), IDE 40/40, agent hold 20/20, EU AI Act panel 39/39. Source build sha256 99e5b586d9188b9febcf7bc7deaa50bccce8c28b564855d8a333640622051280; public build sha256 df9e143bb23ea6eeb37648be98564602d89a96d023acb7f5427c7978295ab007.

Drafting: prepared by Claude Opus 5.5 for FalseAlias.
