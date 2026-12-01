# Operating `rolldown-pnpm-config sync`

`sync` keeps the plugin's own catalogs (each pair of `sync.catalogs`, or the
one-pair `sync.catalog` shorthand) at the versions the next release will
publish, and records every move in a running-list changeset. It moves only
`source: "workspace"` entries: npm entries in a synced catalog are
`upgrade`'s. It reads the `sync` block of the config; the wiring reference
lists the fields.

```sh
rolldown-pnpm-config sync [config] [--check | --local] [--floors-only] [--format json]
```

`config` defaults to the single top-level `.ts` file in the current directory
that calls `PnpmConfigPlugin(...)`.

## Modes

| Mode | Writes | Network | Sections, in report order | Run by |
| --- | --- | --- | --- | --- |
| `sync` | yes | registry | membership refusal, then the write | the Catalog Sync workflow; you only when the user asks |
| `sync --check` | never | registry | `versions`, `membership`, `floors` (only with `sync.floors: true`), `running-list`, `ripples`; `versions`, `membership` and `ripples` once per pair | the Catalog Sync workflow, as its gate |
| `sync --local` | never | none | `membership`, `export` | the pre-push hook; safe for you to run |
| `sync --floors-only` | yes | none | the floors step alone: write or delete `.changeset/breaking-floor-*.md` | a floors script or hook; needs `sync.floors: true` |
| `sync --check --floors-only` | never | none | `floors` | a floors gate; safe for you to run |

`--check` and `--local` together are a usage error, and so is
`--floors-only` with `--local`. Every gate section is
evaluated; none stops the others.

What plain `sync` does, in order: refuse if a publishable member is missing
from its pair's catalog (before any write); raise breaking floors when
`sync.floors` is on; read the release plan; run one `upgrade --yes` over
every pair's catalog, moving workspace entries only; repair ripples
(workspace entries behind a version the plan releases only as a dependency
ripple; a hand-set string `peer` is never derived); merge this run's moves
into the running list, one heading per catalog (or rewrite a stale list
when nothing moved); write the commit message to `sync.commit.messagePath`.
With more than one pair the headline says `sync catalogs`.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | every section ok, or the write succeeded |
| 1 | a finding, a section that could not be evaluated, or a failed write (membership, release plan, upgrade, workspace) |
| 64 | usage: `--check --local` or `--floors-only --local`; `--floors-only` with `sync.floors` off; a config that does not parse or has no `PnpmConfigPlugin(...)` call; or no or an invalid `sync` block (both `sync.catalogs` and the shorthand, two pairs naming one catalog, several pairs without `commit.scope`) |

Exit 1 does not mean drift. Read the report or the JSON before acting.

## Reading `--format json`

The gates print one single-line JSON document on stdout in every outcome
but one: `--check --local` is a usage error (exit 64) that prints nothing on
stdout. The document, wrapped here:

```json
{"command":"sync","mode":"check","evaluated":true,"sections":[
  {"section":"versions","catalog":"acme","status":"ok"},
  {"section":"membership","catalog":"acme","status":"findings","rows":["  - @acme/new"],"remedy":"..."},
  {"section":"ripples","status":"error","kind":"ReleasePlanError","message":"..."}
]}
```

- `versions`, `membership` and `ripples` come once per pair, each carrying
  `catalog`, also with one pair. A failure no one pair owns (an unreadable
  workspace or release plan) is one `error` section with no `catalog`. In
  the text view, with more than one pair, a heading ends
  `(catalog <name>)`.

- `status: "findings"` is an answer: the tree is out of sync, and `remedy`
  says what clears it.
- `status: "error"` is not an answer: the section could not be evaluated
  (registry or auth failure, a malformed pending changeset, an unreadable
  release plan, an unreadable workspace). `kind` names the cause.
- `evaluated` is `false` when any section is `error`. Branch on it first:
  never report drift, and never run a remedy, for an unevaluated run. Fix the
  cause and rerun.
- A config that cannot be found, read or decoded prints
  `{"command":"sync","mode":"check","evaluated":false,"sections":[],"error":{"kind":"...","message":"..."}}`
  (`mode` is `"check"` or `"local"`). `kind` is the failure's tag, such as
  `SyncConfigError` (a config that does not parse, has no
  `PnpmConfigPlugin(...)` call, or has no or an invalid `sync` block; exit 64) or
  `UpgradeError` (the config file cannot be read, exit 1).
- Plain `sync --format json` prints
  `{"command":"sync","mode":"write","moves":[...],"ripples":[...],"membership":{...},"wrote":true,"listWritten":true}`.
  Branch on the presence of `error` first. With `error` the run failed, and
  `wrote` and `listWritten` are always `false`: they say the running list and
  commit message were not written, not that nothing was. A run that fails
  after its floors step or its upgrade may already have written
  breaking-floor changesets or the config; check `git status` before
  rerunning. `wrote: false` without `error` means the catalog was already
  current and nothing needed writing.

The text view prints only failing sections: a heading, the rows, then the
remedy. An `error` section is headed "could not be evaluated (`<kind>`, not a
finding)"; the versions section uses "Catalog check failed before drift
could be evaluated (resolution error, not drift)".

## Remedies

| Section | Finding means | Do |
| --- | --- | --- |
| `versions` | A workspace entry of the section's `catalog` is behind its next release version | Expected on any branch with a changeset. The workflow runs `sync` on the release PR. Run `pnpm catalog:sync` only if the user asks |
| `membership` | A publishable member in a pair's `members.scope` is not in that pair's catalog, or is there without `source: "workspace"` (a row ending `(set source: "workspace")`) | Set `source: "workspace"` on that entry, or add an entry to that catalog at the `PnpmConfigPlugin(...)` call site with `source: "workspace"`, or add it to the pair's `members.exclude` if it must not be catalogued |
| `floors` | The `.changeset/breaking-floor-*.md` files differ from what the plan derives | Run `sync` (the workflow does) |
| `running-list` | `.changeset/catalog-sync.md` disagrees with the catalog (hand-edited, or carried over a merge) | Run `sync`; it rewrites the list. Do not hand-edit the list |
| `ripples` | An entry is behind a version the plan releases only as a dependency bump | Run `sync` (the workflow does) |
| `export`, `not built` | The built pnpmfile is missing | Build the plugin (`pnpm exec turbo run build --filter=<plugin>`), then rerun `--local` |
| `export`, served vs yaml rows | `pnpm-workspace.yaml` does not match what the built plugin serves | Ask the user to run `pnpm pnpm:export`, then rebuild. Never run `pnpm:export` yourself |

The `rows` of each section name the packages; copy them into your report to
the user.

Error kinds you will meet: `resolution` (a registry lookup failed: network,
auth, or a package that does not exist), `catalog` (a sync pair names a
catalog the config does not declare), `changeset` (a pending changeset will
not parse), `peer-strategy`, `ReleasePlanError`, `SyncWorkspaceError` (no
`pnpm-workspace.yaml`, a bad glob, a `members.scope` that matches no workspace
package (a typo), a package two pairs' scopes both match, or no publishable
member while the catalog names some: check `publishConfig.access`), `LocalGateError` (the built
pnpmfile cannot be evaluated), `UpgradeError` (the running list or the config
cannot be read, in `running-list` or `ripples`). Any other kind in `export`
(a `PlatformError`, a YAML parse failure) means `pnpm-workspace.yaml` or the
plugin's `package.json` cannot be read or parsed.

## Why `--local` skips the synced catalogs

By default `--local` compares every catalog the built pnpmfile serves except
each synced catalog and its derived `<catalog>:peers` and `<catalog>:exact`
twins. The workflow's sync commits only
the config literal and the changesets; it never re-exports
`pnpm-workspace.yaml`, because `pnpm:export` is run by the user only. The
yaml's copy of a synced catalog therefore lags by design, and comparing it
would block every push. Version drift is `--check`'s question, and needs the
network. Override the list with `sync.local.catalogs` only when the user asks.

## Why a repaired Catalog Sync check stays red

On the release PR the workflow runs `catalog:check` first, then `sync`, then
commits the repair, then writes the `Catalog Sync` check run once, at the end,
with its conclusion already decided. A check that found drift reports
failure even when the repair commit landed ("Catalog was out of date,
synced"): the run is never updated after it is written, and the drift was
real at that ref.

- Do not try to fix a red check whose summary says it synced. Confirm the
  sync commit landed (the summary links it).
- The next run on a ref that contains the sync commit goes green. When the
  sync commit went to `main`, the release PR's next update reruns the check;
  otherwise rerun the workflow.
- A red check whose summary says the check and sync disagree, or that the
  sync did not complete, is a real failure. Read the run log.
