---
"rolldown-pnpm-config": minor
---

## Features

### Catalog sync command

The new `rolldown-pnpm-config sync` command keeps a plugin's catalog in step with the versions its workspace members will release. Write mode records every move in a running-list changeset and writes a commit-message file. It is configured by a new `sync` block on `PluginConfig`.

```sh
rolldown-pnpm-config sync [config] [--check | --local] [--format json]
```

* Write mode (no flag) refuses before any write when a publishable member is missing from the catalog, raises breaking-floor changesets when `sync.floors` is on, updates the catalog, repairs entries that lag a version the release plan only publishes as a dependency ripple, then writes the changeset and commit message.
* `--check` writes nothing and exits 1 on drift, and also on any section it could not evaluate (a registry failure, for example), so an unevaluated run is never mistaken for a clean one.
* `--local` is an offline gate to run before a push. It never writes. It checks that catalog membership is complete and that the catalogs exported to `pnpm-workspace.yaml` match what the built pnpmfile serves. By default it skips the sync catalog and its `:peers` sibling, whose copy in `pnpm-workspace.yaml` lags by design; version drift is `--check`'s job. `sync.local.catalogs` overrides the list. It exits 1 when either check reports a finding or could not be evaluated.
* `--format json` prints a single-line JSON document for CI and agents, including whether the run was evaluated.

### Agent skill

The package now ships an agent skill in `skills/rolldown-pnpm-config/`, with references for wiring the plugin, catalogs, `sync` and every option, plus CI workflow and pre-push templates. pnpm finds it through the consumer's devDependency on the package.

## Other

### `export` keeps existing entries for union and map fields

`rolldown-pnpm-config export` now keeps the entries already in `pnpm-workspace.yaml` for every field whose runtime strategy is a union (`arrayUnion` or `arrayRecordUnion`) or a map merge (`mapChildWins` or `sectionMerge`). Lists are unioned and records of lists are unioned per key. Maps such as `packageExtensions`, `catalog` and `configDependencies` keep the keys only the file holds, while the managed value still wins on a key both hold, so managed bumps keep being exported; the list keys of the `audit` and `update` sections are unioned. A deliberate repo-specific value for a managed key belongs in `local`. Pruning entries that are no longer managed is now your job. Only `strategy: "rewrite"` on a field opts out. `strategy: "difference"` does not: it subtracts its values (on a map field, the keys it names) from the managed and existing entries combined, and keeps the file's other entries. The `minor` bump is deliberate: entries are only ever kept, never dropped, so no existing config loses anything.

### `export` writes only managed settings from `local`

`export` and `preview` now apply a `local` key only when it names a managed pnpm setting, so `local.localPatchesDir` no longer leaks into `pnpm-workspace.yaml`. `local.name`, which only ever wrote a stray `name:` entry, is now a type error.
