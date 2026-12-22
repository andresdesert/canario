# Canario

**A program says it will not store what you type. Canario checks.**

[Español](README.es.md)

Many command-line tools have an option for leaving no history: `--no-session`, `--ephemeral`, `--no-session-persistence`. People use them for prompts with customer data, keys or things they would rather not keep. If the option stops working, nothing looks different.

Canario types a unique word into the program, lets it finish, and then searches the disk for that word.

```sh
node canario.mjs codex
```

You need Node.js 22.15 or later and the program you want to test. There are no packages to install, and AI tools run against a fake model on your own computer, with no account and no cost.

## How it decides

Each test is three runs. Every run gets an empty home folder and a new word.

| Run | Option | What it is for |
|---|---|---|
| A1 | on | Does the word stay on disk? |
| B | off | Can this test see where the program writes? The word **must** appear here |
| A2 | on | Does A1 happen again? |

| Result | Exit code | Meaning |
|---|---:|---|
| `KEPT` | 0 | The word was on disk without the option, and in neither run with it |
| `BROKEN` | 2 | The word was on disk in A1, in A2 or in both |
| `INCONCLUSIVE` | 3 | The test could not tell, and says why |
| Error | 1 | The program or the recipe could not be used |

None of these can end in `KEPT`: run B finds nothing, the program crashes or runs out of time, the prompt never reaches the fake model, or a file cannot be opened, such as a zip. If the word did turn up with the option on, the result is `BROKEN` all the same.

The exit codes make it usable in CI, so a promise that worked last month does not break quietly in an update.

## Results so far

| Recipe | Option | Result |
|---|---|---|
| `codex` | `--ephemeral` | Kept · 0.180.0-alpha.5 on Windows · 2026-12-22 |
| `claude-code` | `--no-session-persistence` | Kept · 2.1.292 on Windows · 2026-12-22 |
| `gcloud` | `CLOUDSDK_CORE_DISABLE_FILE_LOGGING` | Kept · SDK 594.0.0 on Linux · 2026-12-22 |
| `goose` | `--no-session` | Not run yet with this recipe |

## Where it looks

In every file of the temporary home, the working folder and the temporary folder:

- plain text, capitals, UTF-16, hex, base64 and Unicode escapes
- inside gzip, zlib, zstd and brotli
- in SQLite, row by row, and in deleted rows that are still in the file
- words cut short, as in a title, and words split across lines, as in a streaming log

The program under test gets its own `HOME`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA`, `XDG_*` and temporary folders. From your environment it receives only what the system needs to start a program, such as `PATH`, so API keys stay out.

## Options

| Option | Use |
|---|---|
| `--report file.md` | Save the report |
| `--json file.json` | Save the data |
| `--command path` | Program to run, if it is not on the PATH |
| `--also folder` | Search a real folder too. It is only read, and only files changed during the run count |
| `--timeout seconds` | Time for each run, 60 by default |
| `--list` | Show the recipes |

## Your own recipe

```json
{
  "name": "My tool",
  "command": "mytool",
  "args": ["ask", "{{option}}", "{{prompt}}"],
  "env": { "OPENAI_BASE_URL": "{{url}}/v1", "OPENAI_API_KEY": "not-a-key" },
  "promise": {
    "args": ["--no-history"],
    "text": "\"history is not saved\"",
    "source": "https://example.com/docs"
  }
}
```

Run it with `node canario.mjs my-tool.json`. For a program that does not call a model, add `"provider": false`.

Two optional fields keep the judgement fair. `"covers": "/sessions/"` limits the test to what the promise really says. `"documented": { "paths": "/logs/", "source": "…" }` lists places where the project openly says it stores data. Both are regular expressions tested against the path. Whatever falls outside `covers` or inside `documented` is shown in the report and does not count.

**A recipe runs a program on your computer.** Read it before running one that somebody else wrote.

## Limits

- One result covers one version, one system and one command.
- Run B proves that Canario sees **one** place where the program writes, not all of them. A second place outside the searched folders would be missed.
- It does not see encrypted text, encodings that are not listed above, the Windows registry, or what a program writes more than a second after it ends.
- It redirects the model, not the network. The program can still make other connections, and it says nothing about what a provider keeps on its servers.

## Tests

```sh
npm test
```

The tests use a small assistant that breaks its promise in seventeen ways, and others that crash, hang or write out of sight. They pass on Linux with Node.js 22 and on Windows with Node.js 24. macOS has not been tried.

A second AI agent also reviewed Canario blind. It read only this page, wrote its own programs and predicted each result before running them. Of eight leaks, three got through version 0.1; those are now part of the tests. In the next round, version 0.2 caught six out of six new leaks and raised no alarm on four honest programs.

## Related work

[gstack](https://github.com/garrytan/gstack) has a `secret-sink-harness` in its own tests that plants a secret and looks for it in files and output. [PrivacyTests.org](https://privacytests.org/) does something similar for web browsers.

---

Directed by [Andrés Simahan](https://andres-simahan.web.app/en.html) and built with AI agents · Apache-2.0
