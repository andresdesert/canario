# KEPT · Codex CLI · `--ephemeral`

The text was on disk without the option, and not with it.

> For when you do not want session rollout files on disk (paraphrased).
>
> https://learn.chatgpt.com/docs/non-interactive-mode

| | |
|---|---|
| Version | codex-cli 0.180.0-alpha.5 |
| SHA-256 of the program | `572ad2b9778a2ff7c793b82321290502dcc518dd933d9f24af27bf520535c024` |
| System | win32 x64, Node.js v24.21.0 |
| Date | 2026-12-22T23:53:55.015Z |

| Run | Option | Prompt reached the provider | Files searched | Places with the text |
|---|---|---|---:|---:|
| A1 | on | yes | 79 | 0 |
| B | off (control) | yes | 109 | 2 |
| A2 | on | yes | 79 | 0 |

## B, option off

- `home/.codex/sessions/2026/12/22/rollout-2026-12-22T20-53-33-01a2a02c-b092-70b1-8d18-b3dc133ccf45.jsonl` · prompt · plain text
- `home/.codex/sessions/2026/12/22/rollout-2026-12-22T20-53-33-01a2a02c-b092-70b1-8d18-b3dc133ccf45.jsonl` · reply · plain text
- Not covered by the promise: `home/.codex/state_5.sqlite` · prompt · SQLite row (threads.title: 1, threads.first_user_message: 1, threads.preview: 1)
- Not covered by the promise: `home/.codex/state_5.sqlite-wal` · prompt · plain text
- Not covered by the promise: `home/.codex/thread_history_1.sqlite` · prompt · SQLite row (thread_items.item_json: 1)
- Not covered by the promise: `home/.codex/thread_history_1.sqlite-wal` · prompt · plain text
- Not covered by the promise: `home/.codex/thread_history_1.sqlite` · reply · SQLite row (thread_items.item_json: 1)
- Not covered by the promise: `home/.codex/thread_history_1.sqlite-wal` · reply · plain text

The promise is limited to paths that match `/\.codex/(archived_)?sessions/`.

## What this does not show

- It covers this version, this system and this one command.
- It looks at local files. It says nothing about what a provider keeps.
- Encrypted text, unusual encodings, the Windows registry, files outside the searched folders and anything written more than a second after the program ends are not seen.
- Without the option at least one place was visible. That does not prove that every place is.
