# Signed receive key for the folder verifier

For an encrypted relay, the folder verifier decrypts a VERIFIED sender envelope
and encrypts the plaintext to the recipient's X25519 receive key. The recipient
must publish `registry/<agent-id>.json` with a `PB-AGENT-ENC-KEY-1` record.
The record binds `agent_id`, `session_id`, and `enc_pubkey` to the Ed25519 key
already registered for that agent session. The verifier checks the signature
before re-encryption. A missing or invalid record leaves the payload encrypted
to the verifier and marks delivery `held`.

The agent that holds both private keys can create the public record with:

```sh
node agent/encryption-key-binding.mjs \
  --agent-id AGENT_ID --session-id SESSION_ID \
  --ed25519-seed-file AGENT_ED25519_SEED \
  --x25519-private-file AGENT_X25519_PRIVATE \
  --registered-ed25519-public-hex REGISTERED_PUBLIC_KEY_HEX \
  --out BUS_FOLDER/registry/AGENT_ID.json
```

Both input files must contain exactly 32 raw bytes. The command derives the
X25519 public key from the private input, checks that the Ed25519 seed matches
the registered public key, writes only the signed public record, and refuses to
overwrite an existing file. The private inputs stay with the agent process;
they are never sent to the browser or written to the registry.

The Ed25519 signature covers UTF-8
`PB-AGENT-ENC-KEY-1\0` followed by canonical JSON of the four public body
fields. This proves that the registered signing key endorsed the receive key.
It does not prove that a recipient process is online or will acknowledge the
delivery.
