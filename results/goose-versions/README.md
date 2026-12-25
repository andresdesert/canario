# Goose · what three versions stored with `--no-session`

We compared three releases on Linux x64 on 2026-12-25 UTC. This table concerns the session database. Logs are reported separately.

**Correction.** Our [original recipe](https://github.com/andresdesert/canario/blob/d4d99db969587e6ff4addf2c9e67a7ba6a4ddb43/results/goose-versions/recipe.json) counted CLI logs against a promise about session files. We withdraw its `BROKEN` label for **1.12.0**. The [corrected recipe](recipe.json) counts files under a `sessions/` directory. We checked this rule against the archived evidence. We did not rerun Goose for this correction. The three original JSON files remain unchanged.

| Goose | Released | Prompt in `sessions.db` with `--no-session` | Without it (control) |
|---|---|---|---|
| [1.12.0](1.12.0.md) | 2025-10-24 | No. The file is not created | Yes |
| [1.13.0](1.13.0.md) | 2025-11-06 | **Yes**, in a session of type `hidden` | Yes |
| [1.64.0](1.64.0.md) | 2026-12-17 | **Yes**, in a session of type `hidden` | Yes |

The linked reports come from Canario, which runs Goose with `-q`. That the file is not created, and the type `hidden`, come from a separate check without `-q`, each run in a new empty home: [direct.txt](direct.txt). It looks for `~/.local/share/goose/sessions/sessions.db` and, if it exists, runs:

```sql
SELECT count(*) FROM messages WHERE content_json LIKE '%<marker>%';
-- Run the next query only if sessions has a session_type column. Goose 1.12.0 lacks it.
SELECT session_type FROM sessions;
```

**What was in the logs.** With the flag, the prompt also appeared in `logs/llm_request.*.jsonl` in all three releases and in `logs/cli/` in 1.12.0 and 1.13.0. The [current logging guide](https://goose-docs.ai/docs/guides/logs/) describes the request logs. The guides for 1.12.0 and 1.13.0 did not mention them. A log entry alone cannot establish that a session was saved.

**How to audit the correction.** Open the archived JSON for [1.12.0](1.12.0.json), [1.13.0](1.13.0.json) or [1.64.0](1.64.0.json). In each run, combine `inside` and `outside` and check paths under `sessions/` for both the prompt and the reply. In 1.12.0 only B has either there. In 1.13.0 and 1.64.0 all three runs have both. The original control listings include a generated reply marker. All test text is synthetic.

**Independent database check.** The [original script](directo.py) and [original output in Spanish](directo-salida.txt) accompany the [English translation](direct.txt). The script checks the prompt marker and session type. The reply evidence comes from the Canario reports. The script used a separate temporary home for each run and opened SQLite in read-only mode.

The script is an archive of the Linux experiment. It expects three local binaries under `v/1.12.0/goose`, `v/1.13.0/goose` and `bin/goose`, an existing `extra/` directory, and the path to a file containing a local test provider URL as its first argument. The provider and binaries are not bundled. The original runner isolated external networking separately. The script does not do that and leaves the test homes in `extra/`.

**Not tested** in this comparison were 1.12.1, intervening releases between 1.13.0 and 1.64.0, Windows and macOS.

The code points the same way: [#5548](https://github.com/aaif-goose/goose/pull/5548) made the command line create a `Hidden` session where it had used no session. That is a reading of the code, not a measurement.

To repeat the Canario check, use the [session-scoped recipe](recipe.json). It leaves out `--no-profile`, which the older versions lacked. The separate database check used a local provider, a fresh home and the same flag sequence without `-q`. Its output and SQL are above. The command below runs only the Canario check.

```sh
node canario.mjs results/goose-versions/recipe.json --command path/to/goose --report goose.md
```

Investigation initiated and led by Andrés Simahan. The tests were run with an AI agent on Linux, in a network namespace without external access and against a local test provider.
