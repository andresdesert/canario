# KEPT · Google Cloud CLI · `CLOUDSDK_CORE_DISABLE_FILE_LOGGING=true`

The text was on disk without the option, and not with it.

> "If True, gcloud will not store logs to a file."
>
> https://cloud.google.com/sdk/gcloud/reference/config/set

| | |
|---|---|
| Version | Google Cloud SDK 594.0.0 |
| SHA-256 of the program | `03d163265c038e9a67b0760ed98de9b5970c4c9d172dbfec03384939d02d4800` |
| System | linux x64, Node.js v22.24.0 |
| Date | 2026-12-23T00:07:53.165Z |

| Run | Option | Prompt reached the provider | Files searched | Places with the text |
|---|---|---|---:|---:|
| A1 | on | no provider | 4 | 0 |
| B | off (control) | no provider | 5 | 1 |
| A2 | on | no provider | 4 | 0 |

## B, option off

- `home/.config/gcloud/logs/2026.12.23/00.07.50.435300.log` · prompt · plain text

## What this does not show

- It covers this version, this system and this one command.
- It looks at local files. It says nothing about what a provider keeps.
- Encrypted text, unusual encodings, the Windows registry, files outside the searched folders and anything written more than a second after the program ends are not seen.
- Without the option at least one place was visible. That does not prove that every place is.
