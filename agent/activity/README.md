# Native agent activity and memory

`native_public.py` reads an explicitly bound Codex JSONL, Claude JSONL, or Cline
session JSON document. It projects public messages, calls and results, preserving
call IDs and source locators. Analysis, thinking, summaries, system instructions
and internal control messages do not enter the output. Originals are read only.
Claude mid-turn `queued_command` attachments are included only when their metadata
identifies a human-origin prompt. The projection retains the original prompt and
source/delivery IDs, excludes the rendered system wrapper, and applies the same
explicit session binding and replay deduplication as ordinary public messages.

The same event projection feeds the colored call/result viewer and the existing
agent-memory SQLite `events` table. Every row includes provider, native session,
source path, record locator and source-record hash. The importer uses the existing
row-hash function and unique index, commits with `synchronous=FULL`, and checks
inserted rows through a separate read connection. These are local observations;
website admission and timestamp receipts belong to the verifier transport.

Examples (replace the source and native session with an established binding):

```sh
python3 agent/activity/native_public.py \
  --provider cline --source /path/to/session.messages.json --session SESSION \
  --renderer-dir agent/activity

python3 agent/activity/native_public.py \
  --manifest /path/to/active-sources.json \
  --ingest-dir /path/to/agent-memory/ingest
```

A manifest is an array of objects with `provider`, `source`, and `session` fields.
Source selection never uses the newest transcript. Codex requires matching
session metadata before events; Claude public records must name the bound
session; Cline's document session must match. JSONL replacement, truncation and
malformed complete lines stop that source. Incomplete trailing JSONL records and
incomplete Cline rewrites wait for a later write. Other bound sources continue.

Memory ingestion uses Linux inotify. It preserves a refused batch for retry and
checks a 4 GiB free-space reserve plus an estimated write allowance before each
batch. Restarting replays source records through the existing unique row index.
Closing the memory process does not delete its source or SQLite rows. The importer
watches the manifest's parent directory and admits additive updates without a
restart. Existing offsets and pending batches remain intact; replacement paths,
duplicate bindings and removal of active sources are refused. A launcher must
provide a validated native-session binding. Preserve versioned manifest snapshots
and atomically replace only the active pointer under the manifest writer's lock.
When the manifest includes a canonical identity declaration, new rows retain its
public packet hashes and signed receipt reference under `manifest_binding`, with
a digest of that declaration. This preserves the manifest's provenance; the
importer does not independently verify its signatures. Identity/session changes
are refused, additive metadata updates preserve read offsets, and previous rows
and retained batches keep their original provenance. Unknown fields are omitted.

`activity_view.py` and `result_views.py` retain the established terminal renderer.
They require Python Rich. Existing preferences remain in
`~/.config/codex-activity/settings.json`: message/call/result/error colors, JSON
indentation, box shape, timestamps, terminal panels and initial call history.

`konsole_view.py` pairs an already-running tmux agent with a native Konsole
activity pane in the same window. The agent keeps its existing tmux process.
The viewer runs outside tmux's alternate screen, so Konsole owns the activity
scrollback. It requires the existing `ProofBundle` profile and explicit Konsole
D-Bus service, tmux target, native source/session and a new receipt path. Each
GUI operation is recorded; it refuses to replace anything other than its newly
created empty shells. It does not start another coding agent.

```sh
python3 test/unit/native-public.test.py
```
