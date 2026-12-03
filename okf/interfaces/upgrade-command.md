---
type: Interface
title: upgrade command
description: The consumer-facing contract of `rolldown-pnpm-config upgrade [file]`.
x-okfit-kind: cli
resource: ../../package/src/cli/commands/upgrade.ts
status: stable
generated:
  by: okfit/claude-code
  at: 2026-12-03T19:52:18Z
sources:
  - id: upgrade-ts
    resource: ../../package/src/cli/commands/upgrade.ts
  - id: bin-ts
    resource: ../../package/src/cli/bin.ts
x-okfit-integrity:
  generated:
    body: 4eaf5b2219856f7e
---

# upgrade command

## File argument and autodetect

`rolldown-pnpm-config upgrade [file]` takes an optional file argument
(`fileArg`, `package/src/cli/commands/upgrade.ts:779`). When omitted,
`resolveTargetFile` scans the current working directory via
`findConfigFiles`/`pickConfigCandidate` and fails when it finds zero or
more than one candidate. Candidates are the directory's top-level `.ts`
files (no `.d.ts`, no dotfiles), listed in sorted order by
`@effected/walker`'s `descendSync`, so the "Multiple config files found"
message names them in the same order on every filesystem.[^upgrade-ts]

## Flags

Declared at `package/src/cli/commands/upgrade.ts:780-786`:

- `--yes` / `-y` — resolve non-interactively, taking latest-in-range for
  every npm entry (`runUpgrade`). Never applies a major bump.[^upgrade-ts]
- `--dry-run` — runs the identical flow as an unflagged (or `--yes`) run
  — discover, resolve, plan, interop reconcile, validate, render the
  summary — and skips only the final file write; it is not a separate
  code path (`upgrade.ts:915-919`, `upgrade.ts:446-451`).[^upgrade-ts]
- `--catalog <name>` — scopes every mode alike (the interactive table,
  `--preview`, `--check`, `--yes`, `--dry-run`, and both JSON documents)
  to the entries of one named catalog: `--check` reports drift and picks
  its exit code from that catalog alone, and `--yes` writes only its
  entries. Every path reads through `readCatalogSource(file, catalog)`, which
  applies the scope. A name the config does not declare fails in every
  mode with `UpgradeError` `kind: "catalog"`, which names the declared
  catalogs; under `--format json` that is `error.kind: "catalog"`.
  The run never silently matches nothing. A declared catalog with no
  rewritable entries is not an error.[^upgrade-ts]
- `--preview` — a non-interactive projection: discover → resolve → plan
  → take the default picks → print a colored summary → exit; no walk, no
  write (`runUpgradePreview`, `upgrade.ts:567-601`).[^upgrade-ts]
- `--full` — includes up-to-date packages, workspace rows (dimmed,
  `(workspace; sync moves it)`) and locked family rows (`▸ family: <name>
  (N members, locked, K newer)`) in the non-interactive projection printed
  by `--preview` and by the non-TTY fallback (`projectPreview`). Rows print
  in config order, as in the interactive table: a catalog whose only rows
  are a locked family keeps its place, and a family's row sits where the
  family's first member does (`SummaryScope.order`). It has no
  effect on the interactive table, which always shows every discovered row.
  Without `--full` those rows stay hidden, but the summary tally counts every
  evaluated entry and marks the hidden counts `(hidden; --full shows them)`,
  so `0 up to date` never means "nothing was evaluated". The JSON documents
  are unchanged.[^upgrade-ts]
- `--check` — a pure drift gate; see below.
- `--family <name>` (repeatable) — scope the run to the members of this
  locked family: `--yes`, `--dry-run`, `--check`, `--preview` and the
  interactive table move or report only those members, and the table opens
  its group. Entries in no family, and members of a family the run does not
  name, are neither moved nor reported, so the run never moves anything a
  plain `upgrade` owns ([#387](https://github.com/spencerbeggs/rolldown-pnpm-config/issues/387)).
  An interop entry the run leaves behind is not reconciled, so the run
  warns about each **stranded pair**: a moved member and a left-behind
  interop entry in the same catalog where either side's peer range no
  longer admits the other's version. The warning names the pair and the run
  that moves the left-behind entry: a plain `upgrade` for an entry in no
  family, or the same run with `--family <its family>` added for a member of
  a family the run did not name, since a plain `upgrade` keeps that member
  locked. A `source: "workspace"` interop entry is never left behind: it
  stays pinned in its group under `--yes`, `--check` and the interactive
  table alike, so a disagreement with it is an interop conflict, never a
  stranded pair. The warning never holds the
  member back, never counts as drift and never moves the exit code. It goes
  to stderr under `--yes`, `--dry-run` and the interactive table, and into the
  report under `--check`. The JSON documents carry it as a `stranded` array,
  only when non-empty, of `{ catalog, pkg, version, member, memberVersion,
  declaredBy, range, family? }`: `pkg` is the left-behind entry at `version`,
  `member` the moved one at `memberVersion`, `declaredBy` (`"pkg"` or
  `"member"`) the side whose peer `range` fails, and `family`, present only
  when `pkg` is a member of an unnamed family, that family's name.
  Each member moves to its own newest version within its
  breaking line: the major from 1.0, the minor for 0.x, never a prerelease
  from a stable pin. A 0.0.x member never moves under `--family`, because
  `^0.0.3` admits only `0.0.3`; move it interactively. Without it, `--yes` and `--check` skip every family
  member, its peer included: a family's peers re-derive only on a `--family`
  run, so a member's peer that drifted from its strategy is resynced there
  and nowhere else. A name no family carries is a usage error (exit `64`) listing the
  declared names; so is any `--family` when a catalog's `families`, or a
  family's `members` or `exclude`, is not a literal list ("could not read
  families statically"). See
  [catalog families](../decisions/catalog-families.md).[^upgrade-ts]
- `--format auto|json` — the kit's `CliFormat.flag`, default `auto` (the
  rendering the audience gets). `json` is machine-readable single-line JSON
  output; `validateFormatMode` rejects it unless combined with `--check`,
  `--yes`, or `--dry-run` — never with `--preview` or the bare interactive
  default.[^upgrade-ts] There is no `--json`: it was retired for
  `--format json` and is now an unknown flag (exit `64`).

Whichever flags reach the final write, it is atomic: a temp file beside the
config, then a rename over it. A symlinked config keeps its link and a file
keeps its mode. The directory must be writable as well as the file, and a
read-only config is refused with `Cannot write <file>`.[^upgrade-ts]

## What `upgrade` moves

`upgrade` owns npm entries. A `source: "workspace"` entry is `sync`'s:
`--yes` and `--check` never move or report it, and the interactive table
shows it read-only, with only its current version (`workspace; sync moves
it`), and the cursor skips it. `upgrade` reads no pending changesets. A
locked family member is moved only under `--family`; in the table a family
is one group row, opened with space (or right) and closed with left, whose
members are selectable only while it is open. Closing a group resets its
members to keep. A workspace entry marked `interop` still constrains its
group: its `peerDependencies` are read from its own `package.json` in the
workspace holding the config file, not the registry, and only peers written
as semver ranges count (see
[interop group reconcile](../decisions/interop-group-reconcile.md)). See
[sync owns workspace entries](../decisions/sync-owns-workspace-entries.md).[^upgrade-ts]

## Interactive default and non-interactive fallback

The default (no `--yes`/`--check`/`--preview`/`--format json`) path enters an
interactive table showing every discovered row, up-to-date rows included
as non-selectable context, with the cursor starting on the first
actionable row.[^upgrade-ts] Enter applies the picks (or, under
`--dry-run`, reports them). Esc closes the table, prints `cancelled; nothing
written`, writes nothing, and exits `0`; Ctrl-C interrupts, writes nothing,
and exits `130`. While versions resolve, an interactive run draws a live progress
line.

When the run cannot prompt — `CliInteractive` is false for a pipe, an agent
or CI audience, or `TERM=dumb` (see [CLI output](cli-output.md)) — the
command skips the table and prints the non-interactive projection instead of
entering raw mode and hanging.[^upgrade-ts]

## The `minimumReleaseAge` gate

`computeGate` (`upgrade.ts:88-108`) combines the config-declared and
pnpm-resolved release-age gates, and every version list `resolveGatedVersions`
returns is filtered through it before `plan` or interop ever see it
(`upgrade.ts:130-204`). This runs on every invocation regardless of flag.
(A workspace-sourced entry, which only `sync` resolves, is exempt from the
gate: its version is unpublished.)[^upgrade-ts]

## `--check` exit-code contract

`--check` resolves exactly as `--yes` would (same `runUpgrade` call),
forces dry-run regardless of other flags, and never writes. The exit code
is the contract:

- `0` — every entry is in sync (`checkOutcome`).
- `1` — a `--yes` run would rewrite something (a finding: the command
  succeeds and records the code with `CliExit.set`), **or** the run failed
  to resolve (`CheckFailedError` — a typo'd package name, a registry auth
  failure, or a peer-strategy warning). Both share the single
  non-zero exit code, so the output must distinguish the two families.

A locked family member with a newer version, on a run without `--family`,
is informational: it never counts as drift and never moves the
exit code. The human report lists it under `Locked family members with a
newer version (not drift)` with the `upgrade --yes --family <name>` command
that would move it.

Two distinguished output families:

- Drift and in-sync go to **stdout**: `Catalog drift detected in 1
  package: ...` / `in N packages: ...` (`Fmt.plural`) or `Catalogs are in
  sync.`
- A resolution failure is the failure report on **stderr**, headed
  `Catalog check failed before drift could be evaluated (resolution
  error, not drift):`.

Each drift row is annotated with its version source,
`<catalog>.<pkg>  (npm)` — **two spaces** before the paren.[^upgrade-ts]

## `--format json`

`--format json` combines only with `--check`, `--yes` or `--dry-run`;
anything else is a usage error (exit `64`, mapped by tag through
`CliRuntime.main`'s `exitCodes`). stdout then carries exactly one
single-line JSON document in every case, failure included (`{ "command",
"inSync" | "applied", ..., "error": { "kind", "message" } }`, where `kind`
is `"peer-strategy"`, `"catalog"` or `"resolution"`), printed by
`CliFormat.print` with `indent: 0`, and the human failure report goes to
stderr. A drift or `changed` row is `{ catalog, pkg, from, to?, source,
family? }`. Both documents carry a `locked` array, in the same row shape,
only when a locked member has a newer version the run left alone; it never
affects `inSync` or the exit code. Under GitHub Actions a `##[` inside the document is written as the
JSON escape `#\u0023[`, which decodes to the same text.[^upgrade-ts]

## No `up` alias, no `-i`/`--interactive` flag

The command is registered under the single name `"upgrade"`
(`Command.make("upgrade", ...)`, `upgrade.ts:796-797`) and is wired into
the root command's subcommand list with no alias
(`bin.ts:9`).[^upgrade-ts][^bin-ts] The flag set declared at
`upgrade.ts:780-786` has no `-i`/`--interactive` entry; interactive is
simply the behavior when none of `--yes`/`--check`/`--preview`/`--format
json` is passed.

[^upgrade-ts]: upgrade-ts
[^bin-ts]: bin-ts
