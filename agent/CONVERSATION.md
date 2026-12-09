# Continue one ProofBundle conversation from CLI and browser

The browser and CLI sign as distinct participants. Each sends to the same registered provider actor and to all participants, including the sender. The provider worker consumes verified user turns in verdict order and signs replies as that provider actor. Both surfaces can inspect the complete exchange through their own addressed deliveries.

## Configuration

Use Node 22.13 or newer with `node:sqlite`. Initialize the browser folder verifier and choose a private directory for local conversation state. Each actor has its own signing seed, X25519 receive key and private SQLite database. This example is a CLI participant profile.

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
