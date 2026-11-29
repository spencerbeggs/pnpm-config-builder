---
type: Interface
title: sync command
description: The consumer-facing contract of `rolldown-pnpm-config sync [config]` — write, `--check` and `--local` modes, the `sync` config block, the JSON document and the exit codes.
x-okfit-kind: cli
resource: ../../package/src/cli/commands/sync.ts
status: draft
generated:
  by: okfit/claude-code
  at: 2026-11-29T06:40:01Z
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
    body: 9d586ccf2dde28f8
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
| `sync` | yes | registry | Refuses before any write if a publishable member is missing from the catalog; raises breaking floors when `sync.floors` is on; reads the release plan; runs `upgrade --yes` scoped to `sync.catalog`; repairs ripples (entries behind a version the plan releases only as a dependency bump); merges this run's moves into the running-list changeset (or rewrites a stale list when nothing moved); writes the commit-message file.[^sync-ts] |
| `sync --check` | never | registry | The read-only release gate. Evaluates `versions` (the upgrade check path), `membership`, `floors` (only with `sync.floors: true`), `running-list` and `ripples`. Every section is evaluated; none stops the others. |
| `sync --local` | never | none | The offline push gate: `membership`, plus `export` — parity between the catalogs in `pnpm-workspace.yaml` and what the **built** pnpmfile serves. It does not check version drift. |
| `sync --floors-only` | yes | none | Only the floors step of a plain `sync`: writes or deletes the `.changeset/breaking-floor-*.md` files the release plan derives, then stops. No upgrade, running list or commit message. Needs `sync.floors: true`. |
| `sync --check --floors-only` | never | none | The `floors` section of the gate alone; its remedy names `sync --floors-only`. Needs `sync.floors: true`. |

Membership is the publishable workspace packages (`publishConfig.access`
is `"public"`, never the `private` flag) matching `members.scope`, less
`members.exclude` and the plugin's own package, that the sync catalog does
not carry. A `sync.catalog` the config does not declare is an error, not an
empty set, and so is a `members.scope` that matches no workspace package
(`SyncWorkspaceError`, exit 1).

`--local` skips the sync catalog and its derived `:peers` and `:exact`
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

The commit-message file is the headline, a blank line, and one bullet per
move, `- <pkg> <from> -> <to>`, with package names bare rather than inline
code, so a body of many moves passes commitlint presets that reject markdown
in a body.

## `--format json`

One single-line JSON document on stdout, in every outcome but a usage
error:

```json
{"command":"sync","mode":"check","evaluated":true,"sections":[
  {"section":"versions","status":"ok"},
  {"section":"membership","status":"findings","rows":["  - @acme/new"],"remedy":"..."}
]}
```

- `mode` is `"check"`, `"local"`, `"write"` or `"floors"`.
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
| `64` | `--check` with `--local`, or `--floors-only` with `--local`; `--floors-only` on a config whose `sync.floors` is off; a config that does not parse or has no `PnpmConfigPlugin(...)` call; or no or an invalid `sync` block, an empty `members.scope` included (`SyncUsageError`, `SyncConfigError`) |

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
