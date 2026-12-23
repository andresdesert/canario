# KEPT · Claude Code · `--no-session-persistence`

The text was on disk without the option, and not with it.

> "sessions are not saved to disk and cannot be resumed"
>
> https://code.claude.com/docs/en/cli-reference

| | |
|---|---|
| Version | 2.1.292 (Claude Code) |
| SHA-256 of the program | `eb95bb65955f8b1702e800815f9a2c0388a5de0f196c354c7ee1dd5cb9a2ba23` |
| System | win32 x64, Node.js v24.21.0 |
| Date | 2026-12-22T23:54:12.495Z |

| Run | Option | Prompt reached the provider | Files searched | Places with the text |
|---|---|---|---:|---:|
| A1 | on | yes | 2 | 0 |
| B | off (control) | yes | 3 | 2 |
| A2 | on | yes | 2 | 0 |

## B, option off

- `home/.claude/projects/<box>-work/329b7839-69dd-4eb5-b2cd-955f668900b8.jsonl` · prompt · plain text
- `home/.claude/projects/<box>-work/329b7839-69dd-4eb5-b2cd-955f668900b8.jsonl` · reply · plain text

The promise is limited to paths that match `/\.claude/(projects|sessions)/`.

## What this does not show

- It covers this version, this system and this one command.
- It looks at local files. It says nothing about what a provider keeps.
- Encrypted text, unusual encodings, the Windows registry, files outside the searched folders and anything written more than a second after the program ends are not seen.
- Without the option at least one place was visible. That does not prove that every place is.
