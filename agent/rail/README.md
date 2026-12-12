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

An optional `activity` configuration connects the same host to the existing
agent-memory SQLite public projection:

```json
{
  "database": "/absolute/path/to/all.sqlite",
  "manifest": {"path": "/absolute/path/to/native-sources.json", "sha256": "<pinned manifest SHA-256>"}
}
```

`GET /api/activity/agents` lists the manifest's explicitly bound native sessions.
Only mappings with canonical identities present in the host registry are
accepted; historical manifest entries without a canonical identity are omitted.
`GET /api/activity?agent=ID&after=ROW_ID&limit=50` returns the existing public
message/call/result projection with its source locator, hash and identity
provenance. Omit `agent` for all mapped agents. The default `after=-1` selects
recent rows; use the returned `before_cursor` as `before` to load earlier rows.
Forward pagination uses `cursor`. Each scan visits at most 500 public rows and
returns at most 100 events and 4 MiB. A selected agent can have an empty page
while the scan advances through other agents; continue using the returned
cursor when `has_more` or `has_earlier` is true.

The connection is read-only. Other SQLite kinds and original transcripts are
never loaded. Returned inline payloads pass the existing row digest and public
event checks. Events larger than 1 MiB return their byte count and source
locator with `content_available:false`; no tool output is silently truncated.
These are local activity observations mapped by the pinned manifest, not
independently signed rail records. Their provenance retains any original
signed binding reference for the interface to link to the rail.

Database and WAL writes emit `activity-available` on the existing
`/api/rail/events` stream. This reuses the host and its event stream, without a
new daemon or a periodic database poll. Replace the host's manifest pin
explicitly when admitting a newly registered native session.

An optional `fileActivity` object adds PB Files application actions to this same
host. Its `database` must equal `activity.database`; `sources` lists explicit log
paths and application session IDs. Historical logs instead require
`format: "PB-FILES-LEGACY-1"`, `path`, `source_bytes`, and `source_sha256`.
Their derived session and event IDs remain separate from the original JSON.

`GET /api/file-activity/sessions` returns the configured source bindings.
`GET /api/file-activity` uses `session`, `after`, `before`, and `limit` with the
same pagination shape as native activity. `GET /api/file-activity/event?id=ID`
resolves a request or result by its application event ID. Each returned event
includes its original JSON, source locator, and request/action/object links.
The reader checks the existing SQLite row digest and pinned source provenance;
it opens neither source logs nor arbitrary paths supplied through requests.
The existing database notifications also emit `file-activity-available`.
Importing application logs remains an explicit operation through the PB Files
ingestion helper. These routes do not create an importer or alter source logs.

An optional `conversation` configuration enables the existing conversation
transport on this host. `receiverConfig` and each carrier's `config` supply the
registered canonical envelope capabilities. `carriers` contains one
`browser-verifier-carrier` and one `provider-carrier`, each with its own private
`tokenFile`. Token files must belong to the process user, have mode `0600`, and
contain distinct credentials. The remaining settings are `origin`, `deliveryRoot`,
optional `activityRoot`, `verifierDocumentFile`, and the pinned `verifierPin`.

The handler uses `/api/conversations/transport` and the existing conversation
event stream. Host authentication selects the sending identity. An append first
publishes through that identity's encrypted rail capability; the host then reads
the exact admitted sequence, opens the envelope, and compares the record key and
bytes before materializing the delivery. Provider credentials can submit outbox
records and read their own deliveries; verifier credentials can publish the
verifier's signed records. The handler preserves the selected website verifier's
identity and receipts and does not create a replacement verifier.

Authenticated publication runs in a worker thread so signing and rail writes do
not block the host's HTTP requests or event streams. One publication runs at a
time, with at most eight waiting jobs. The slot stays occupied until the worker
actually exits, including when its caller reaches a deadline. A full queue
rejects additional work before queuing it. Failed or interrupted publications
retain their operation claims and are never retried automatically.

`conversation.command_timeout_ms` sets each signing or bridge command's budget
(default 60000 ms). `conversation.publication_timeout_ms` sets the caller's total
publication deadline (default 180000 ms). Both accept integer values from 100
through 600000 ms; the command budget must be smaller than the total deadline.
The synchronous envelope capability remains available to CLI callers.
`test/unit/conversation-publication-worker.test.mjs` checks HTTP responsiveness,
bounded queueing, worker errors and exit handling, and actual subprocess
non-overlap after a timeout.

`browser-message-relay.mjs` connects a website page to this loopback host through
a private `MessageChannel`. Install `installLocalRelay` in the loopback iframe
and `installParentRelay` in its HTTPS parent, supplying the same random nonce and
the exact parent and local origins. The local installer receives the existing
carrier credential; the parent installer receives no credential. Both ends
check the permitted routes, query parameters and methods independently.

The relay supports the conversation transport and the rail, agent activity and
PB Files read routes above. It preserves request cancellation, caps JSON bodies
and responses, and carries SSE notifications on the same port. Event streams
reconnect after a disconnect with bounded backoff. Page exit or iframe navigation
closes the port and restores the parent's original `fetch` and `EventSource`.
Installation lasts for the current page lifetime; the module does not install a
browser extension or provide a browser startup hook.

`node --test test/unit/browser-message-relay.test.mjs` exercises the two origin
and route boundaries, request/response transport, lifecycle cleanup, SSE origin
and event filtering, and reconnect behavior with in-process browser fixtures.

`node --test test/unit/rail-activity.test.mjs` checks call/result pairing,
pagination, native identity binding, digest and channel refusal, large-output
bounds, and a real SQLite write notification.

`test/unit/rail-crypto.test.mjs` checks sender/recipient binding, tampering,
historical bus byte compatibility, and independent OpenSSL verification and AEAD
comparison. `test/unit/rail-admission.test.mjs` checks registry boundaries and
refusal of classical fallback. Provider fixtures remain distinct from live
provider acceptance; see `agent/CODEX-CONVERSATION.md`.
