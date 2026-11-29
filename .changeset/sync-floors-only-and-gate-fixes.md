---
"rolldown-pnpm-config": minor
---

## Features

### `sync --floors-only`

`sync --floors-only` raises the breaking-floor changesets (`.changeset/breaking-floor-*.md`) and stops: no registry read, no upgrade, no running list or commit message. With `--check` it gates the `floors` section alone, offline. Both need `sync.floors: true`, and `--floors-only --local` is a usage error. A repository that kept its own floors script can call `sync` instead.

```sh
rolldown-pnpm-config sync --floors-only
rolldown-pnpm-config sync --check --floors-only
```

## Bug Fixes

* `sync --local` no longer reports drift for the derived `<catalog>:exact` catalog by default; like `<catalog>` and `<catalog>:peers`, it lags `pnpm-workspace.yaml` between releases by design
* The commit message `sync` writes lists packages without inline-code backticks, so a body of many moves passes commitlint presets that reject markdown in a body
* `sync --check` remedy lines name the config relative to the working directory instead of an absolute path
* `upgrade` and `sync` keep a leading byte order mark when they rewrite the plugin config, and refuse a config that is not valid UTF-8 instead of rewriting it with replacement characters

## Documentation

* The `sync` floors, ripples and versions gates plan with the `@effected/changesets` this package bundles; the docs now name it as the planner of record
