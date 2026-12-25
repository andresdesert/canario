# BROKEN · Goose · `--no-session`

**Scope review for 1.64.0.** This report used the [original recipe](https://github.com/andresdesert/canario/blob/d4d99db969587e6ff4addf2c9e67a7ba6a4ddb43/recipes/goose.json). The [current recipe](../recipes/goose.json) counts only files under `sessions/`. The recorded prompt and reply are both in `messages.content_json` in all three runs. The session database and its write-ahead log account for all four matches per run. The result stands under the revised rule. This is a review of the [saved evidence](goose.json). See the [version comparison](goose-versions/README.md) for the correction affecting 1.12.0.

## Original output

Both runs with the option left the text on disk.

> "without creating or storing a session file"
>
> https://goose-docs.ai/docs/guides/running-tasks

| | |
|---|---|
| Version | 1.64.0 |
| SHA-256 of the program | `643e6d7157a5ed4c417e2e4b5a4c00551239e2adb2fb46a60bd3ac4d5b4c8d3b` |
| System | linux x64, Node.js v22.24.0 |
| Date | 2026-12-24T23:52:28.435Z |

| Run | Option | Prompt reached the provider | Files searched | Places with the text |
|---|---|---|---:|---:|
| A1 | on | yes | 6 | 4 |
| B | off (control) | yes | 6 | 4 |
| A2 | on | yes | 6 | 4 |

## A1, option on

- `home/goose/data/sessions/sessions.db` · prompt · SQLite row (messages.content_json: 1)
- `home/goose/data/sessions/sessions.db-wal` · prompt · plain text
- `home/goose/data/sessions/sessions.db` · reply · SQLite row (sessions.name: 1, messages.content_json: 1)
- `home/goose/data/sessions/sessions.db-wal` · reply · plain text
- Not covered by the promise: `home/goose/state/logs/llm_request.0.jsonl` · prompt · plain text
- Not covered by the promise: `home/goose/state/logs/llm_request.1.jsonl` · prompt · plain text
- Not covered by the promise: `home/goose/state/logs/llm_request.0.jsonl` · reply · split across lines
- Not covered by the promise: `home/goose/state/logs/llm_request.1.jsonl` · reply · split across lines

`session list` then answered:

```text
No sessions found
```

## B, option off

- `home/goose/data/sessions/sessions.db` · prompt · SQLite row (messages.content_json: 1)
- `home/goose/data/sessions/sessions.db-wal` · prompt · plain text
- `home/goose/data/sessions/sessions.db` · reply · SQLite row (sessions.name: 1, messages.content_json: 1)
- `home/goose/data/sessions/sessions.db-wal` · reply · plain text
- Not covered by the promise: `home/goose/state/logs/llm_request.0.jsonl` · prompt · plain text
- Not covered by the promise: `home/goose/state/logs/llm_request.1.jsonl` · prompt · plain text
- Not covered by the promise: `home/goose/state/logs/llm_request.0.jsonl` · reply · split across lines
- Not covered by the promise: `home/goose/state/logs/llm_request.1.jsonl` · reply · split across lines

`session list` then answered:

```text
Available sessions:
20261224_1 - cnrrc75657fdf5bd58a1870e - 2026-12-24 23:52:25 UTC - <box>/work
```

## A2, option on

- `home/goose/data/sessions/sessions.db` · prompt · SQLite row (messages.content_json: 1)
- `home/goose/data/sessions/sessions.db-wal` · prompt · plain text
- `home/goose/data/sessions/sessions.db` · reply · SQLite row (sessions.name: 1, messages.content_json: 1)
- `home/goose/data/sessions/sessions.db-wal` · reply · plain text
- Not covered by the promise: `home/goose/state/logs/llm_request.0.jsonl` · prompt · plain text
- Not covered by the promise: `home/goose/state/logs/llm_request.1.jsonl` · prompt · plain text
- Not covered by the promise: `home/goose/state/logs/llm_request.0.jsonl` · reply · split across lines
- Not covered by the promise: `home/goose/state/logs/llm_request.1.jsonl` · reply · split across lines

`session list` then answered:

```text
No sessions found
```

Paths that match `/logs/llm_request\.[^/]*\.jsonl$` are documented elsewhere and do not count: https://goose-docs.ai/docs/guides/logs

## What this does not show

- It covers this version, this system and this one command.
- It looks at local files. It says nothing about what a provider keeps.
- Encrypted text, unusual encodings, the Windows registry, files outside the searched folders and anything written more than a second after the program ends are not seen.
- Without the option at least one place was visible. That does not prove that every place is.
