---
type: Decision
title: sync owns workspace entries across several catalogs, upgrade owns npm entries, and an unowned workspace entry fails the build
description: "Ownership of a catalog entry follows its `source`: `sync` moves only `source: \"workspace\"` entries, over every pair of `sync.catalogs`, and `upgrade` moves only npm entries, showing workspace rows read-only; a workspace entry in a catalog no sync pair owns fails every build and install."
status: stable
tags:
  - release
  - config
  - dx
generated:
  by: okfit/claude-code
  at: 2026-12-01T01:54:03Z
sources:
  - id: sync-config
    resource: ../../package/src/cli/sync/config.ts
  - id: sync-command
    resource: ../../package/src/cli/commands/sync.ts
  - id: upgrade-command
    resource: ../../package/src/cli/commands/upgrade.ts
  - id: freeze
    resource: ../../package/src/plugin/freeze.ts
  - id: define-plugin
    resource: ../../package/src/define-plugin.ts
  - id: issue
    resource: https://github.com/spencerbeggs/rolldown-pnpm-config/issues/367
  - id: owner
    resource: conversation with the repository owner
    author: human:spencer
    last_modified: 2026-11-30T00:00:00Z
x-okfit-integrity:
  generated:
    body: 327e4ebcfc52a553
  verified:
    by: human:spencer
    at: 2026-11-30T23:59:14Z
    content: 0bdd73cadeb0ba86
verified:
  - by: human:spencer
    at: 2026-11-30T23:59:14Z
---

# sync owns workspace entries across several catalogs, upgrade owns npm entries, and an unowned workspace entry fails the build

## Context

`sync` owned one catalog (`sync.catalog` with `sync.members`) and ran
`upgrade --yes` over all of it, so it moved the catalog's registry entries
too, while `upgrade` moved workspace entries from pending changesets. Issue
367 asked for two things:[^issue] `sync` must own more than one catalog,
because tsdoctor serves one catalog per adapter (`rspress`, `vitepress`), and
the two commands must divide the work by where an entry's version comes
from. A workspace entry nothing moves, or one both commands move, was the
failure the owner wanted ruled out.[^owner]

## Decision

- **Ownership follows `source`.** `runUpgrade` takes the source it owns:
  `upgrade` owns `"npm"` and `sync` passes `"workspace"`. An entry of the
  other source is neither moved nor reported.[^upgrade-command] `upgrade
  --yes` and `--check` never move or report a workspace entry; the
  interactive table shows it read-only, with its current version only
  (`workspace; sync moves it`), and navigation skips it. `upgrade` therefore
  no longer reads pending changesets. `sync` leaves a synced catalog's npm
  entries to `upgrade`, in its write path, its `--check` versions section
  and its ripples alike: a ripple that moved an npm entry would be `sync`
  moving an npm entry.[^sync-command]
- **An entry of the other source still joins its interop group**, pinned at
  its current version with no edits, so in-group peers reconcile against it
  and a pick it cannot satisfy shows as a conflict. A workspace member's
  own peers are read from its `package.json`, not the registry (see
  [interop group reconcile](interop-group-reconcile.md)).
- **`sync.catalogs` lists pairs.** A non-empty array of `{ catalog, members
  }`, each pair with its own membership. The one-pair `sync.catalog` +
  `sync.members` form stays as shorthand, as the issue asked; setting both
  forms fails, two pairs naming one catalog fail, and with more than one pair
  `commit.scope` is required, since no one catalog names the commit.
  `SyncConfig` is a union of the two forms, the list a non-empty
  tuple.[^sync-config][^define-plugin]
- **The membership gate runs per pair.** Every publishable package matching
  a pair's `members.scope` (and `packages`) must be catalogued in that
  pair's catalog, as a `source: "workspace"` entry: one catalogued from npm
  is a finding too, naming the package and its catalog, since sync would
  never move it and `upgrade` would read it from the registry. A package
  matching two pairs' scopes fails as a
  `SyncWorkspaceError` (exit 1), like other membership failures found by
  reading the workspace. Packages no scope matches are not sync's concern.
- **One run, one changeset, one commit.** A plain `sync` runs one upgrade
  over every pair's catalog, so it writes all or nothing; the running list
  groups its moves under one heading per catalog, and the commit headline
  says `catalogs` when there is more than one. `--check` reports
  `versions`, `membership` and `ripples` per catalog, each JSON section
  carrying `catalog`, and with several pairs a text heading ends
  `(catalog <name>)`.[^sync-command]
- **Orphans fail the build.** A `source: "workspace"` entry in a catalog no
  sync pair owns fails `freeze`, naming the entry and the pair to add, or
  `source: "npm"`; with no `sync` block at all, any workspace entry fails.
  `freeze` already reads `sync` as a plugin key, so every build and every
  `pnpm install` enforces it.[^freeze] Beside it, `freeze` refuses an
  unknown key on a catalog declaration, entry, object peer or family
  (`soruce: "workspace"` would otherwise ship an npm entry no one moves),
  and an authored global override that contradicts a family member's exact
  version (see [catalog families](catalog-families.md)).
- **`sync --local`** excludes every synced catalog and its `:peers` and
  `:exact` twins by default.

## Alternatives rejected

- **Keep `sync` moving every entry of its catalog.** Two writers for one
  npm entry, and a registry move hidden in the catalog-sync commit.
- **Let an orphaned workspace entry pass, or warn.** It would never move at
  all; the owner ruled it fails.[^owner]
- **Drop the single-catalog form.** The issue asks for it to keep working,
  and it is the common case.
- **A global membership gate over every pair.** Packages a plugin does not
  catalog (tsdoctor's other `@tsdoctor/*` packages) would fail it; the gate
  is per pair.

## Consequences

- Every config with a workspace entry needs a sync pair for its catalog
  before it builds; tsdoctor and effected migrate by hand in the dogfood
  loop.
- A family member cannot be a workspace entry (see
  [catalog families](catalog-families.md)), so no entry is both locked and
  moved by `sync`.
- The [major bumps are interactive-only](major-bumps-interactive-only.md)
  workspace exception now applies under `sync` only, since `upgrade` never
  resolves a workspace entry.
- The command still lives in the CLI, per
  [catalog sync in the CLI](catalog-sync-in-the-cli.md).

[^issue]: <https://github.com/spencerbeggs/rolldown-pnpm-config/issues/367>
[^owner]: conversation with the repository owner
[^upgrade-command]: `package/src/cli/commands/upgrade.ts`
[^sync-command]: `package/src/cli/commands/sync.ts`
[^sync-config]: `package/src/cli/sync/config.ts`
[^define-plugin]: `package/src/define-plugin.ts`
[^freeze]: `package/src/plugin/freeze.ts`
