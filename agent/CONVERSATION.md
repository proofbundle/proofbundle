# Continue one ProofBundle conversation from CLI and browser

The browser and CLI sign as distinct participants. Each sends to the same registered provider actor and to all participants, including the sender. The provider worker consumes verified user turns in verdict order and signs replies as that provider actor. Both surfaces can inspect the complete exchange through their own addressed deliveries.

## Configuration

Use Node 22.13 or newer with `node:sqlite`. Initialize the browser folder verifier and choose a private directory for local conversation state. Each actor has its own signing seed, receive key and private SQLite database. This example shows the existing X25519 v1 CLI profile.

```json
{
  "bus": "bus",
  "database": "cli.sqlite",
  "conversation_id": "my-conversation",
  "actor_id": "cli-user",
  "actor_session_id": "cli-registration",
  "agent_id": "provider-agent",
  "agent_session_id": "provider-registration",
  "verifier_pin": "<64-hex SHA-256 of the canonical verifier identity without signatures>",
  "actors": {
    "cli-user": "<32-byte raw Ed25519 public key in lowercase hex>",
    "browser-user": "<32-byte raw Ed25519 public key in lowercase hex>",
    "provider-agent": "<32-byte raw Ed25519 public key in lowercase hex>"
  },
  "signing_seed_file": "cli.ed25519",
  "receive_key_file": "cli.x25519"
}
```

Paths in the profile are relative to the configuration file. Each private key file contains 32 raw bytes or 64 hex digits. Pin the public verifier document from the selected browser. To compute its pin using the repository's canonical encoder, run from the checkout root.

```sh
node --input-type=module -e '
  import {readRecord, hash} from "./agent/conversation-wire.mjs";
  const {signatures, ...identity} = readRecord(process.argv[1]).value;
  console.log(hash(identity));
' /path/to/bus/verifier.json
```

Get the browser's public registration from the browser conversation interface. For CLI-held actors, generate the public request with `proofbundle conversation registration --config actor.json` and import it into the folder verifier. Generate the public X25519 binding with `proofbundle conversation receive-key --config actor.json` and publish it once to `registry/<actor_id>.json` inside the bus. Use the same participant list in both surfaces. Each actor ID has one sequence writer per verifier.

## ML-KEM dialogue

Choose **ML-KEM-768 required (v2)** when initializing a new browser actor. Give every CLI participant, including the provider, the following configuration fields. Use the public registration for each exact actor and session.

```json
{
  "dialogue_transport": "PB-DIALOGUE-MLKEM-2",
  "mlkem_receive_key_file": "cli.mlkem768"
}
```

The ML-KEM file contains a raw 64-byte FIPS 203 seed or the raw 2,400-byte ML-KEM-768 decapsulation key. An operator holding a public-ledger identity's matching ML-KEM-768 secret can register the same receive key for dialogue. The v2 configuration uses the ML-KEM file in place of `receive_key_file`. Both `conversation registration` and `conversation receive-key` return the same public, Ed25519-signed registration with its `body.dialogue` policy and key. Import it through the browser's public registration control. The browser keeps its verifier ML-KEM key under the existing browser custody wrap and derives its per-actor ML-KEM key from the wrapped actor seed with a separate HKDF label.

Process the folder after registering the participants. The verifier publishes `verifier-transport-v2.json` with the profile, its public ML-KEM key and the hash of the pinned `verifier.json` identity. Ed25519 and ML-DSA-65 both sign that capability under `PB-VERIFIER-TRANSPORT-2`. The verifier mirrors each unique PQ actor's signed state packet to `dialogue-registry-v2/<actor-id>.json`. The CLI verifies these packets against its configured Ed25519 pins and checks that its secret corresponds to its own registered receive key. The browser verifies registrations against the folder verifier's local registry. Use one PQ session per participating actor ID.

`PB-AGENT-2` signs the profile, sender session, recipients and ingress ciphertext. The existing `PB-ENCRYPTED-1` profile uses ML-KEM-768, HKDF-SHA-256 and ChaCha20-Poly1305 with the canonical header as associated data. The verifier opens the ingress ciphertext, checks the canonical dialogue body, then encrypts it separately for each registered recipient. Both verifier signatures cover the selected profile, the ingress key fingerprint, the plaintext hash, and each route's recipient session, public key and ciphertext hash. The verifier sees plaintext in this trust model. Actor envelope signatures remain Ed25519.

For a participant already published in the public ledger, pin that identity independently. Set `public_ledger_recipients` to a map keyed by actor ID. Each entry has `identity_proof` and `trust` file paths and the independently selected `checkpoint_sha256` from the public checkpoint. The CLI uses the ledger’s existing relay identity verifier, requires its Ed25519 key to agree with the actor pin, and checks its ML-KEM key against the dialogue registration and receipt. Select the existing private decapsulation key, checking its format against the registrar that created it; filenames alone do not establish whether a file is public or private.

The registered PQ policy rejects X25519 and plaintext envelopes involving a PQ-required actor, including envelopes relabeled as another payload type. Missing or mixed capabilities, altered keys, wrong sessions and authentication failures fail closed. Rejected v2 attempts leave the sender sequence available for a valid retry. Existing v1 folders still support legacy participants. To verify historical v1 receipts and exact text in the CLI, add `"dialogue_transport": "historical"` to the original v1 profile and use `conversation history`. This mode can update its private verification cache and cannot publish to the folder or dispatch a provider.

## Existing canonical session identities

An actor admitted through the host registrar can use its existing signing capability instead of a raw Ed25519 seed. This mode requires ML-KEM dialogue and replaces `signing_seed_file` with a `canonical` block:

```json
{
  "dialogue_transport": "PB-DIALOGUE-MLKEM-2",
  "mlkem_receive_key_file": "/existing/custody/actor/pq.priv.key",
  "canonical": {
    "identity": "<exact actor_id>",
    "session_id": "<exact actor_session_id>",
    "state_packet": "/existing/admitted-state-packet.json",
    "state_packet_sha256": "<admitted state packet file SHA-256>",
    "public_binding": "/existing/dual-signed-public-binding.json",
    "public_binding_sha256": "<admitted public binding file SHA-256>",
    "ed25519_pub": "<same Ed25519 public pin as actors[actor_id]>"
  }
}
```

The default signing command is `~/pb/bin/pb-canonical-sign`, with optional `PB_ROOT` or `PB_CANONICAL_SIGN_BIN` overrides; `canonical.signer_bin` can explicitly select another compatible local capability. It must return the pinned identity, session, state-packet digest and public key. Every returned Ed25519 signature is verified before use. No Ed25519 seed is exported into the CLI. The public binding is byte-pinned and its identity, admitted packet digest and ML-KEM receive key must agree with the configuration. Both registration commands return that existing rich binding, preserving its model/provider fields and additional signing proofs.

Canonical mode also accepts the registrar's existing 4,800-character lowercase-hex ML-KEM-768 private key. It decodes it in memory and checks the embedded receive public key against the admitted binding. The custody file stays in place. A 2,368-character public-key file is not a private receive key.

Registration and signing checks do not start a provider. `run` and `watch` still require the actual pinned verifier document, signed transport capability, participant registrations and verified incoming delivery. A transport fixture or a direct provider API check does not establish that live path.

## Exchange and restore

Keep `proofbundle conversation watch --config provider.json` running in a terminal for a continuous conversation. It waits for verified turns, calls the configured provider and publishes signed replies. The website verifier processes the shared folder. Its automatic folder controls or the conversation refresh button trigger processing. Ctrl+C stops the foreground worker. The one-shot `run` command is also available.

```sh
proofbundle conversation send --config cli.json < message.txt
proofbundle conversation run --config provider.json
proofbundle conversation history --config cli.json
proofbundle conversation send --config cli.json --reply-to "$verified_envelope_hash" < follow-up.txt
```

Let the browser verifier process each staged outbox file. Run the provider worker once per unanswered request. `history` and `sync` import new signed verdicts and addressed deliveries. An awaiting-verdict result means the signed envelope has been published. The history shows accepted turns and links replies to the request envelope hash. A missing delivery stalls the cursor at that receipt until the delivery appears. The CLI retains original receipt and delivery bytes, outgoing signed envelope bytes, and decrypted text in private SQLite. A fresh database can restore from the same signed bus and actor credentials.

Use a separate provider profile with `actor_id` and `actor_session_id` equal to the registered provider agent and session, plus a `provider` entry. Example for a native Claude Code session:

```json
{
  "name": "claude-code",
  "mode": "provider-native",
  "conversation_ref": "<optional existing Claude Code session UUID>",
  "argv": [
    "node",
    "/path/to/proofbundle/agent/providers/claude-code.mjs",
    "/absolute/path/to/claude",
    "/absolute/path/to/provider/workspace"
  ]
}
```

The Claude Code adapter uses the returned native session UUID for subsequent calls. This is a Claude Code session reference. To use verifier-mediated context restoration, set `mode` to `verifier-restored` and omit `conversation_ref`. The adapter supplies history from the verified conversation to a fresh Claude Code call. The agent keys, registration and conversation ID continue to identify the same ProofBundle actor in both modes.

A custom `argv` resolves to one locally configured process. It receives one JSON value on stdin with `schema`, `conversation_id`, `agent_id`, `agent_session_id`, `mode`, `conversation_ref`, `request` and `context`. Request and context turns include the exact UTF-8 text along with signed verdict order, sender, recipients, envelope and receipt hashes, and reply target. The context consists of the earlier user requests and their verified provider replies in provider call order. The process returns one JSON object with `text`, `provider`, `mode` and `conversation_ref`. Mode and provider must match the profile. A native adapter must return the same session reference when resuming. A timed-out or interrupted provider call is shown as unresolved and needs reconciliation with the adapter or provider before resubmission.

## Isolated test

Run `test/browser/conversation-continuation.mjs` with `PB_QA_ROOT` set to isolated scratch space, `PB_CHROME` pointing to Chrome, and an installed `playwright-core` or its module path in `PB_PLAYWRIGHT_MODULE`. This exercises the shipped browser verifier offline with an OS-backed test directory handle. Set `PB_FIXTURE_MODE=provider-native` to exercise the native-reference contract with the fixture adapter. The native browser picker and live provider continuity have separate acceptance tests.

The [Codex CLI provider adapter](CODEX-CONVERSATION.md) also supports a provider-native thread with a local binding to the registered actor and conversation.
