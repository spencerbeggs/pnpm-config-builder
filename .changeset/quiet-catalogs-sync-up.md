---
"rolldown-pnpm-config": minor
---

## Features

### Catalog sync command

The new `rolldown-pnpm-config sync` command keeps a plugin's catalog in step with the versions its workspace members will release. Write mode records every move in a running-list changeset and writes a commit-message file. It is configured by a new `sync` block on `PluginConfig`.

```sh
rolldown-pnpm-config sync [config] [--check | --local] [--format json]
```

* Write mode (no flag) updates the catalog, repairs entries that lag a version the release plan only publishes as a dependency ripple, then writes the changeset and commit message.
* `--check` writes nothing and exits 1 on drift, and also on any section it could not evaluate (a registry failure, for example), so an unevaluated run is never mistaken for a clean one.
* `--local` is an offline gate to run before a push. It never writes. It checks that catalog membership is complete and that the catalogs exported to `pnpm-workspace.yaml` match what the built pnpmfile serves. It skips the sync catalog and its `:peers` sibling, because checking those needs the network and is `--check`'s job. It exits 1 when either check reports a finding.
* `--format json` prints a single-line JSON document for CI and agents, including whether the run was evaluated.

### Agent skill

The package now ships an agent skill in `skills/rolldown-pnpm-config/`, with references for wiring the plugin, catalogs, `sync` and every option, plus CI workflow and pre-push templates. pnpm finds it through the consumer's devDependency on the package.

## Other

### `export` keeps existing entries for list and record fields

`rolldown-pnpm-config export` now defaults to `union` for list and record fields. The consumer's existing entries are kept and merged per key, so pruning entries that are no longer managed is now your job. Set `strategy: "difference"` or `strategy: "rewrite"` on a field to opt out. The `minor` bump is deliberate: entries are only ever kept, never dropped, so no existing config loses anything.
