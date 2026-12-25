![Canario. A program says it will not store what you type. Canario checks. Behind the text, the bytes of a database with one word highlighted.](assets/cover.png)

# Canario

[Español](README.es.md)

Many command-line tools have an option for leaving no history: `--no-session`, `--ephemeral`, `--no-session-persistence`. People use them for prompts with customer data, keys or things they would rather not keep. If the option stops working, nothing looks different.

Canario types a unique word into the program, lets it finish, and then searches the disk for that word.

**A case you can repeat:** on Linux, with `--no-session`, Goose 1.64.0 kept the prompt and the reply in a hidden session that `goose session list` did not show. [See the evidence](results/goose-versions/README.md).

## Try it in one line

With Node.js 22.15 or later and Git installed:

```sh
npx --yes github:andresdesert/canario --demo
```

It tests two small assistants that come with Canario. One keeps its promise. The other ends like this:

```text
  An assistant that only says so  --no-save
  demo assistant 1.0 · linux x64

  A1  option on            text found in 1 file (1 searched)
  B   option off, control  text found in 1 file (1 searched)
  A2  option on            text found in 1 file (1 searched)

  > home/.assistant/sessions.json, as plain text

  And yet, asked for its sessions, it answers:
  No sessions found

  BROKEN  Both runs with the option left the text on disk.
```

To test a real program that you have installed, name its recipe:

```sh
npx --yes github:andresdesert/canario codex
```

You can also clone the repository and run `node canario.mjs codex`. There are no other packages, and AI tools run against a fake model on your own computer, with no account and no cost.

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

Each result links to its evidence: version, hash of the program, and what was found in each run.

| Recipe | Option | Result |
|---|---|---|
| `codex` | `--ephemeral` | [Kept · 0.180.0-alpha.5 on Windows · 2026-12-22](results/codex.md) |
| `claude-code` | `--no-session-persistence` | [Kept · 2.1.292 on Windows · 2026-12-22](results/claude-code.md) |
| `gcloud` | `CLOUDSDK_CORE_DISABLE_FILE_LOGGING` | [Kept · SDK 594.0.0 on Linux · 2026-12-23](results/gcloud.md) |
| `goose` | `--no-session` | [Broken · 1.64.0 on Linux · 2026-12-24](results/goose.md) |

Codex also keeps the prompt in two SQLite databases when `--ephemeral` is off. Its documentation only promises not to store session files, so those places appear in the report without counting. With the option on, they were clean too.

With `--no-session`, Goose 1.12.0 did not create `sessions.db`, and 1.13.0 did. [The comparison](results/goose-versions/README.md) shows the three versions tested and what each one left in its logs.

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
| `--demo` | Try it on the two assistants that come with it |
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

Run it with `npx --yes github:andresdesert/canario my-tool.json`. For a program that does not call a model, add `"provider": false`.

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

Canario was also evaluated from the outside. An AI tool wrote its own programs without reading the source code, and noted what it expected before running them. Of eight leaks, version 0.1 caught four, called one inconclusive and missed three. Those three are now part of the tests. Version 0.2 caught six out of six new leaks and raised no alarm on four honest programs.

## Related work

[gstack](https://github.com/garrytan/gstack) has a `secret-sink-harness` in its own tests that plants a secret and looks for it in files and output. [PrivacyTests.org](https://privacytests.org/) does something similar for web browsers.

---

A project by [Andrés Simahan](https://andres-simahan.web.app/en.html), developed with AI tools · Apache-2.0
