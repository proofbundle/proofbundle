# Using a Codex provider in a ProofBundle conversation

The browser and terminal send messages through the verifier. A provider worker receives the verified user turn and signs its reply with the registered provider actor's identity. The adapter in `agent/bin/codex-conversation.mjs` runs an installed, authenticated Codex CLI. Configure it explicitly on the provider worker that should receive messages. Messages sent to that actor go to the configured Codex provider.

Set the provider name to `codex`, set its mode to `provider-native`, and supply the executable and two absolute paths in `provider.argv`. For example, with the repository installed at `/srv/proofbundle` and a private state directory owned by the local operator:

```json
{
  "name": "codex",
  "mode": "provider-native",
  "argv": [
    "node",
    "/srv/proofbundle/agent/bin/codex-conversation.mjs",
    "/srv/proofbundle-private/codex-conversations"
  ]
}
```

On the first turn the adapter starts a new Codex thread. It records the thread ID returned by Codex under a binding for the ProofBundle conversation, provider actor and actor session. Subsequent calls use `codex exec resume` with that exact ID. Only the current user message goes to the native thread. Only the completed assistant reply goes back to the verifier. The CLI uses read-only sandbox configuration and automatic approvals are disabled. Local Codex authentication, configuration and provider availability still apply.

After an interrupted provider request the adapter retains its in-flight marker. Inspect the provider and verifier receipts before attempting recovery. Sending the same user text again can create a second provider turn. The worker separately records whether a request was claimed, produced a reply, or is unresolved.

The focused command `node --test test/unit/codex-conversation.test.mjs` uses a synthetic Codex executable to exercise thread binding, refusal of an unrelated thread and handling of an unresolved call. An observation from a live provider has a separate receipt.
