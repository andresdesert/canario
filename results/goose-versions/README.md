# Goose · what three versions stored with `--no-session`

Same command, same system (Linux x64), on three official releases. Date: 2026-12-25 UTC.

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

**What the reports also show.** Canario says `BROKEN` for 1.12.0 too, because that version left the prompt in a file under `logs/cli/`. That is a log, not the session store. This table is only about `sessions.db`. The reports also set `llm_request` logs apart as documented. That comes from the current guide: the guides of 1.12.0 and 1.13.0 do not mention them.

**Not tested:** 1.12.1, the versions between 1.13.0 and 1.64.0, Windows and macOS.

The code points the same way: [#5548](https://github.com/aaif-goose/goose/pull/5548) made the command line create a `Hidden` session where it had used no session. That is a reading of the code, not a measurement.

To repeat it, with [this recipe](recipe.json). It leaves out `--no-profile`, which the older versions do not have:

```sh
node canario.mjs results/goose-versions/recipe.json --command path/to/goose --report goose.md
```

Investigation initiated and led by Andrés Simahan. The tests were run with an AI agent on Linux, in a network namespace without external access and against a local test provider.
