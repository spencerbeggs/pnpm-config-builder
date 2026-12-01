---
type: Interface
title: sync command
description: The consumer-facing contract of `rolldown-pnpm-config sync [config]` — write, `--check` and `--local` modes, the `sync` config block, the JSON document and the exit codes.
x-okfit-kind: cli
resource: ../../package/src/cli/commands/sync.ts
status: draft
generated:
  by: okfit/claude-code
  at: 2026-12-01T01:54:03Z
sources:
  - id: sync-ts
    resource: ../../package/src/cli/commands/sync.ts
  - id: sync-config-ts
    resource: ../../package/src/cli/sync/config.ts
  - id: local-gate-ts
    resource: ../../package/src/cli/sync/local-gate.ts
  - id: exit-codes-ts
    resource: ../../package/src/cli/exit-codes.ts
  - id: define-plugin-ts
    resource: ../../package/src/define-plugin.ts
tags:
  - dx
  - release
  - config
x-okfit-integrity:
  generated:
    body: 16434c6baa97779e
---

# sync command

## Shape

```sh
rolldown-pnpm-config sync [config] [--check | --local] [--format json]
```

`config` defaults to the single top-level `.ts` file in the working
directory that calls `PnpmConfigPlugin(...)`. The command reads the `sync`
block of that config statically (see
[the authoring surface](plugin-config.md#the-sync-block)); the config is
never executed.[^sync-config-ts] It runs under the shared audience and stream
rules of [CLI output](cli-output.md).

## Modes

| Mode | Writes | Network | What it does |
| --- | --- | --- | --- |
| `sync` | yes | registry | Refuses before any write if a publishable member is missing from the catalog; raises breaking floors when `sync.floors` is on; reads the release plan; runs one `upgrade --yes` over every pair's catalog, moving only `source: "workspace"` entries; repairs ripples (workspace entries behind a version the plan releases only as a dependency bump); merges this run's moves into the running-list changeset, one heading per moved catalog, (or rewrites a stale list when nothing moved); writes the commit-message file.[^sync-ts] |
| `sync --check` | never | registry | The read-only release gate. Evaluates `versions` (the upgrade check path, workspace entries only), `membership`, `floors` (only with `sync.floors: true`), `running-list` and `ripples`; `versions`, `membership` and `ripples` once per sync pair. Every section is evaluated; none stops the others. |
| `sync --local` | never | none | The offline push gate: `membership`, plus `export` — parity between the catalogs in `pnpm-workspace.yaml` and what the **built** pnpmfile serves. It does not check version drift. |
| `sync --floors-only` | yes | none | Only the floors step of a plain `sync`: writes or deletes the `.changeset/breaking-floor-*.md` files the release plan derives, then stops. No upgrade, running list or commit message. Needs `sync.floors: true`. |
| `sync --check --floors-only` | never | none | The `floors` section of the gate alone; its remedy names `sync --floors-only`. Needs `sync.floors: true`. |

`sync` reads its pairs from `sync.catalogs`, or from the one-pair
`sync.catalog` + `sync.members` shorthand. It owns only the workspace
entries of those catalogs: npm entries in a synced catalog are `upgrade`'s,
and a ripple never moves one, even when it names a workspace package the
plan bumps. A hand-set string `peer` is never derived on a ripple. An npm
interop entry still joins its group, pinned at its current version, and a
workspace member's own `peerDependencies` are read from its `package.json`
(semver ranges only; `catalog:` and `workspace:` peers are no constraint),
so its peer on an in-group npm entry sets that entry's floor and is a
conflict when unsatisfied. See
[sync owns workspace entries](../decisions/sync-owns-workspace-entries.md).

Membership is checked per pair: the publishable workspace packages
(`publishConfig.access` is `"public"`, never the `private` flag) matching
the pair's `members.scope`, less `members.exclude` and the plugin's own
package, that the pair's catalog does not carry, or carries without
`source: "workspace"` (a finding naming the package and catalog; `--check`
and `--local` show it as a `- <name> (set source: "workspace")` row, and
a write-mode `MembershipError` lists it in `notWorkspace`). A pair's catalog the config
does not declare is an error, not an empty set; so is a `members.scope`
that matches no workspace package, and so is a package matching two pairs'
scopes (`SyncWorkspaceError`, exit 1).

The build enforces the other half: a `source: "workspace"` entry in a
catalog no pair owns fails `freeze`, so every build and install of the
plugin refuses it.

`--local` skips every synced catalog and its derived `:peers` and `:exact`
twins by default:
the workflow's sync commits only the config literal and the changesets and
never re-exports `pnpm-workspace.yaml`, so the yaml's copy of that catalog
lags by design and comparing it would block every push.
`sync.local.catalogs` overrides the list.[^local-gate-ts] A missing build is
a finding that says to build first.

Remedy lines name the config path relative to the working directory, never
the absolute path, so a CI log neither leaks the runner's layout nor shows a
command a contributor cannot paste.

The floors, ripples and versions gates plan with the `@effected/changesets`
this package bundles (pinned exactly, per
[kit dependency pins](../decisions/kit-dependency-pins.md)), not a copy the
consuming workspace installs: the bundled copy is the planner of record.

The commit-message file is the headline (`chore(<scope>): sync catalog to
the next release versions`, `catalogs` with more than one pair; `scope`
defaults to the catalog name with one pair and is required with more), a
blank line, and one bullet per move, `- <pkg> <from> -> <to>`, with package names bare rather than inline
code, so a body of many moves passes commitlint presets that reject markdown
in a body.

## `--format json`

One single-line JSON document on stdout, in every outcome but a usage
error:

```json
{"command":"sync","mode":"check","evaluated":true,"sections":[
  {"section":"versions","catalog":"acme","status":"ok"},
  {"section":"membership","catalog":"acme","status":"findings","rows":["  - @acme/new"],"remedy":"..."}
]}
```

- `mode` is `"check"`, `"local"`, `"write"` or `"floors"`.
- A section reported per pair (`versions`, `membership`, `ripples`) carries
  `catalog`, also with a single pair; a failure no one pair owns (an
  unreadable workspace or release plan) is one `error` section with no
  `catalog`. With more than one pair, a text heading ends
  `(catalog <name>)`, and the text view prints each distinct remedy once,
  after every section, instead of under each one. A one-pair text view keeps
  the remedy under its findings. The JSON `remedy` stays on every section.
- Each section is `ok`, `findings` (an answer: the tree is out of sync) or
  `error` (the section could not be evaluated; `kind` names the cause).
- `evaluated` is `false` when any section is `error`; branch on it before
  reporting drift.
- A config that cannot be found, read or decoded prints the document with
  `sections: []` and an `error: { kind, message }` object.
- Write mode prints `moves`, `ripples`, `membership`, `wrote` and
  `listWritten`; `wrote: false` without `error` means the catalog was already
  current. A failed write prints `error` with `wrote: false` and
  `listWritten: false`, which say only that the running list and commit
  message were not written: a run that fails after its floors step or its
  upgrade may already have written breaking-floor changesets or the config.
- `--floors-only` prints `{"command":"sync","mode":"floors","wrote":…,"edits":[{"path":…,"deleted":…}]}`,
  or `wrote: false` with `error` on failure.

## Exit codes

No new code: `sync` uses the table in [CLI output](cli-output.md).[^exit-codes-ts]

| Code | When |
| --- | --- |
| `0` | every section ok, or the write succeeded |
| `1` | a finding, a section that could not be evaluated, or a failed write (membership, release plan, upgrade, workspace) |
| `64` | `--check` with `--local`, or `--floors-only` with `--local`; `--floors-only` on a config whose `sync.floors` is off; a config that does not parse or has no `PnpmConfigPlugin(...)` call; or no or an invalid `sync` block: an empty `members.scope`, both `sync.catalogs` and the shorthand, two pairs naming one catalog, or several pairs without `commit.scope` (`SyncUsageError`, `SyncConfigError`) |

Exit `1` does not mean drift; read the report or the JSON first.

## What stays out of scope

`sync` never exports: `pnpm-workspace.yaml` is rewritten only by
[export](export-preview-commands.md), run by the user. The build still never
writes (see [builds never write](../decisions/builds-never-write.md)). The
reasoning for the command living in the CLI is in
[catalog sync in the CLI](../decisions/catalog-sync-in-the-cli.md).

[^sync-ts]: sync-ts
[^sync-config-ts]: sync-config-ts
[^local-gate-ts]: local-gate-ts
[^exit-codes-ts]: exit-codes-ts
