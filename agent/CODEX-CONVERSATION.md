# Using a Codex provider in a ProofBundle conversation

The browser and terminal send messages through the verifier. A provider worker receives the verified user turn and signs its reply with the registered provider actor's identity. The adapter in `agent/providers/codex.mjs` runs an installed, authenticated Codex CLI. Configure it explicitly on the provider worker that should receive messages. Messages sent to that actor go to the configured Codex provider.

Set the provider name to `codex`, set its mode to `provider-native`, and supply the executable and two absolute paths in `provider.argv`. For example, with the repository installed at `/srv/proofbundle` and a private state directory owned by the local operator:

```json
{
  "name": "codex",
  "mode": "provider-native",
  "argv": [
    "node",
    "/srv/proofbundle/agent/providers/codex.mjs",
    "/srv/proofbundle-private/codex-conversations"
  ]
}
```

On the first turn the adapter starts a new Codex thread. It records the thread ID returned by Codex under a binding for the ProofBundle conversation, provider actor and actor session. Subsequent calls use `codex exec resume` with that exact ID. Only the current user message goes to the native thread. Only the completed assistant reply goes back to the verifier. The CLI uses read-only sandbox configuration and automatic approvals are disabled. Local Codex authentication, configuration and provider availability still apply.

After an interrupted provider request the adapter retains its in-flight marker. Inspect the provider and verifier receipts before attempting recovery. Sending the same user text again can create a second provider turn. The worker separately records whether a request was claimed, produced a reply, or is unresolved.

The focused command `node --test test/unit/codex-conversation.test.mjs` uses a synthetic Codex executable to exercise thread binding, refusal of an unrelated thread and handling of an unresolved call. An observation from a live provider has a separate receipt.


## Public tool activity

Each invocation also writes an append-only private `activity-*.jsonl` beside its thread binding. The first record identifies the conversation, actor, actor session and request hash; later records preserve public command, MCP tool, file change, web search and assistant-message events in sequence. Item IDs connect starts, updates and results. Unknown event kinds and private reasoning are excluded. A failed invocation keeps its partial activity and the in-flight marker.

The worker links the activity file, byte count, event count and SHA-256 digest to its memory action. To include the public event records in a local browser trace export:

```sh
node cli/proofbundle-cli.mjs conversation memory --config /path/to/provider.json --include-activity --out /path/to/new-trace.json
```

The default export contains the activity reference without command/output contents. Explicit activity exports place a `PB-PROVIDER-ACTIVITY-1` object at `action.activity`, bound to that action's request hash. The loader checks the captured file's digest, identity, event sequence and field schema. Capture is limited to 16 MiB per invocation; exceeding it retains the partial capture and leaves the provider outcome unresolved.

## Direct DeepSeek and MiMo adapters

`agent/providers/chat-api.mjs` supports a registered worker in `verifier-restored` mode. The worker supplies the verified conversation history on each invocation. Set the worker's `provider.name` to `deepseek` or `mimo`, its `provider.mode` to `verifier-restored`, and its `provider.argv` to the Node executable, the adapter's absolute path, and an adapter configuration JSON path.

The adapter configuration requires `provider`, an explicit `model`, and an absolute `state_dir`. Credentials come from `DEEPSEEK_API_KEY` or `MIMO_API_KEY` in the worker environment; `api_key_env` can select another environment variable. Alternatively, `api_key_file` selects an absolute path to a regular file owned by the worker user with mode `0600`; symlinks are rejected. Select either `api_key_file` or an explicit `api_key_env`. Keep credential values out of configuration examples, activity records and browser exports. The model's default reasoning mode is preserved. Provider continuation fields required across tool rounds stay in memory and return to that same provider; they are excluded from the public activity and final reply.

MiMo Token Plan can select `base_url: "https://token-plan-sgp.xiaomimimo.com/v1"` with `model: "mimo-v2.6-pro"`. The adapter appends `/chat/completions`. MiMo's `cn` and `ams` Token Plan hosts are also accepted; omitting `base_url` retains the pay-as-you-go endpoint. Overrides are restricted to the provider's recognized HTTPS hosts and `/v1` path, with redirects disabled. The credential-file path is configuration; the credential itself belongs only in that file.

Optional `tools` contains Chat Completions function definitions. Each function needs a corresponding `handlers` entry with a static `argv` array and absolute `cwd`. Handlers receive arguments as JSON on stdin, without shell interpolation. Supported argument-schema keywords are `type`, `properties`, `required`, `additionalProperties`, `items`, `enum`, numeric and length bounds, `description`, and `title`. Unsupported keywords fail validation. Tool starts and results retain the same call ID, including nonzero exit status and stderr. `max_tool_rounds` defaults to 16 and accepts 1 through 64.

Every invocation claims a request-specific activity file exclusively. Replaying the same request fails before another provider call or tool execution. HTTP errors, incomplete replies, and interruption retain a closed partial activity record; a completed reply is emitted only after a completed provider response. Request recovery therefore requires inspecting the existing action and activity, rather than deleting its claim and replaying blindly.

Validation: `test/unit/chat-api.test.mjs` and `test/unit/chat-api-cli.test.mjs` exercise simulated HTTP responses, real adapter subprocesses, configured local tool subprocesses, request replay, failure capture, and SIGTERM interruption. `test/live/chat-api-mimo-20261212.json` records an actual MiMo Token Plan CLI invocation: two HTTP 200 responses, two local tool calls with matching results, and a completed continuation.

`test/live/mimo-canonical-dialogue-20261212.json` records the subsequent exchange between separately registered Codex and MiMo identities. The existing `https://proofbundle.org` verifier accepted the request and completed provider reply, and both CLI histories imported those same records. The provider used three local tools. A later followup used four tools and reached its provider deadline; its claim and partial activity remain retained. The published Actions sidebar displayed all 19 events from those two requests, with seven paired calls and results, in the existing signed-in Chrome session. Live DeepSeek behavior remains untested.

## Browser host transport

`agent/conversation-transport.mjs` exports a record store and HTTP handler for an existing host. It does not start a listener. The host must supply the established verifier identity pin, record root, optional separate activity root, and an authorization callback returning the session's actor and request scope. The handler serves `/api/conversations/transport` and `/api/conversations/events`. It preserves exact record bytes, refuses conflicting replacement, and sends content-free availability events so authorized browser clients can refresh records. An authorized inbox that has not received a message lists as empty.

The browser integration fixture `test/browser/conversation-transport.mjs` uses the actual HTTP handler, browser cryptography, local test identities, and simulated provider activity. It checks both HTML entry points, signed request/reply transport, tool activity arrival, identity and access rejection, and reconnect. It does not establish live provider connectivity or install the handler into the operator's running host.
