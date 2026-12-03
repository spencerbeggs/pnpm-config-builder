---
type: Module
title: CLI
description: The developer-facing rolldown-pnpm-config binary — upgrade, export, preview and sync commands plus the shared diff/render layer.
resource: ../../package/src/cli
x-okfit-kind: package
status: stable
generated:
  by: okfit/claude-code
  at: 2026-12-03T19:13:05Z
sources:
  - id: bin
    resource: ../../package/src/cli/bin.ts
  - id: main
    resource: ../../package/src/cli/main.ts
  - id: tone
    resource: ../../package/src/cli/render/tone.ts
  - id: screens
    resource: ../../package/src/cli/ui/screens.ts
  - id: diff-build
    resource: ../../package/src/cli/diff/build.ts
  - id: local-merge
    resource: ../../package/src/cli/local-merge.ts
  - id: effective
    resource: ../../package/src/cli/effective.ts
x-okfit-integrity:
  generated:
    body: 8abd645ae4565309
---

# CLI

## Boundary

`package/src/cli/` is published via the `bin` entry `rolldown-pnpm-config`
and holds four subcommands registered on the root command in `root.ts` —
`upgrade`, `export`, `preview` and `sync` (`commands/upgrade.ts`,
`commands/export.ts`, `commands/preview.ts`, `commands/sync.ts`).[^bin] `bin.ts` only calls
`main()`; `main.ts` runs the tree through `@effected/cli-kit`'s
`CliRuntime.main`, which decides the audience, colour and interactivity,
reports failures, and maps exit codes (see [CLI
output](../interfaces/cli-output.md)).[^main] It is a developer-facing
subsystem separate from the build-to-runtime engine (see
[plugin-engine](plugin-engine.md)); the CLI and the engine share only the
authoring shape (`PnpmConfigPlugin`'s inline `catalogs`) that `upgrade`
statically reads and rewrites. Discovery and rewrite are 100% static,
through `oxc-parser` byte spans — the config source is never executed. The
CLI is the sole writer for a plugin author's config file and for
workspace-sourced catalog entries — through `upgrade` and write-mode `sync`
— and the build path never writes (see [plugin-engine](plugin-engine.md)).

## What crosses the boundary

`upgrade [file]` discovers catalog version literals in a
`PnpmConfigPlugin(...)` call (each entry's `dependency` and a derived peer's
`value`), resolves candidate versions from the registry, lets the author
choose interactively or applies latest-in-range non-interactively, and
rewrites the accepted edits' byte spans in place. It moves npm entries only:
a `source: "workspace"` entry is a read-only row, and a locked family member
moves only under `--family <name>`, which scopes the run to the named
families' members (see
[upgrade command](../interfaces/upgrade-command.md) and
[catalog families](../decisions/catalog-families.md)). The shared
`runUpgrade` core takes the source it owns, so `sync` reuses it for
workspace entries. The CLI owns all peer-range recomputation (`lock`,
`lock-minor`, `interop` strategies) — the runtime engine never derives a
peer range, and a hand-set string peer is never derived. `derivePeerRange`
(`peer-range.ts`) takes the entry's current peer value, so a peer beside an
exact dependency keeps its own operator and a `lock-minor` result is never
a bare floor version (see
[lock pins the version verbatim](../decisions/lock-pins-version-verbatim.md)).
Interop reconciliation reads a `source: "workspace"` member's
`peerDependencies` from its own `package.json` rather than the registry
(see [interop group reconcile](../decisions/interop-group-reconcile.md)).

`export [path]` runs `evaluatePluginConfig` → `freeze` → filters to
`WORKSPACE_FIELDS` → applies `excludeByRepo` and per-field `local`
directives (`effectiveManaged`, `vanillaManaged`,
`package/src/cli/effective.ts`)[^effective] → overlays onto the
parsed `pnpm-workspace.yaml` → writes (or, under `--dry-run`, prints a
colored diff and writes nothing). `preview [path]` is a read-only tabbed
explorer over three views (Changes, Full, Simulated) built from the same
pipeline. For a field whose strategy is `arrayUnion` or `arrayRecordUnion`,
`export` keeps the entries already in the file, and every managed catalog,
default or named, is laid over the file's own per package (see
[export and preview commands](../interfaces/export-preview-commands.md)).

`sync [config]` keeps the plugin's own catalogs at the versions the next
release publishes. It reads the `sync` block of the config statically
(`sync.catalogs` pairs, or the one-pair `sync.catalog` shorthand), and in
write mode reuses the `upgrade` pipeline in-process over every pair's
catalog, moving only `source: "workspace"` entries, then repairs dependency
ripples of workspace entries, merges a running-list
changeset and writes a commit-message file. `--check` is the read-only
release gate and `--local` the offline push gate. The pipeline lives in
`package/src/cli/sync/` (`config`, `membership`, `release-plan`, `ripples`,
`running-list`, `commit-message`, `floors`, `local-gate`); the contract is in
[sync command](../interfaces/sync-command.md) and the reasoning in
[catalog sync in the CLI](../decisions/catalog-sync-in-the-cli.md) and
[sync owns workspace entries](../decisions/sync-owns-workspace-entries.md).

## What lives inside

`render/`, `diff/` and `ui/` are the presentation layer. `render/tone.ts`
maps a `Tone` (added, removed, unmanaged, merge, …) to a theme token and
builds diff-shaped rows of `@effected/cli-kit` `Doc` inlines; the producers —
`diff/render.ts` (`renderExportDiff`), `simulated-view.ts`, `summary.ts`
and `render/legend.ts` — emit `Doc` blocks directly, and the renderer the
audience picks decides whether they become colour.[^tone] Rows reach stdout
as `Doc.lines(rows, { wrap: false })` blocks (`render/print.ts`, `summary.ts`,
the `--check` drift list), so no row ever wraps; the kit already gives piped, agent and CI output an
unbounded width, and prose around the rows wraps at a person's terminal. `diff/` also holds
the structured diff tree (`DiffNode`, `DiffMeta`) over canonicalized
before/after data.[^diff-build] `ui/` holds the kit screens — the upgrade
table (`walk-screen.tsx`, over the pure reducer in `walk-reducer.ts`), the
preview explorer (`preview-screen.tsx`) and the resolve progress live view
(`progress-view.tsx`) — loaded only on mount through `ui/screens.ts`, the
one module commands import, so a non-interactive run never loads
React.[^screens] The screens load through `CliUi.lazy`, the progress view
through `CliUi.lazyView` with an empty `final` document, so a run that
cannot draw prints nothing for it and never imports its module. No module under `cli/` reads `process` except `bin.ts`,
`main.ts` and `version.ts`; the working directory reaches commands as the
`WorkingDirectory` service (`cwd.ts`).
`local-merge.ts` (`isLocalDirective`, `applyLocalDirective`,
`package/src/cli/local-merge.ts:30,72`) and `effective.ts` implement the
export-time-only `local` directive semantics (`preserve`, `union`,
`difference`, `merge`, `rewrite`) — this layer never touches the bundled
runtime or `base`.[^local-merge] The interactive `upgrade` table
(`walk-reducer.ts`, `ui/walk-screen.tsx`), the live interop reconcile
(`interop-live.ts`), and the release-age gate readers (`release-age.ts`)
are internal to the `upgrade` pipeline; `resolve.ts`/`workspace-resolve.ts`
are the two `RegistryResolver` implementations behind one
`Context.Service` seam. The live one (`RegistryResolverLive`) reads the
registry through `@effected/npm`'s `NpmRegistry` over `NpmHttpClient` from
`@effected/npm/node`, with the configuration pnpm 12 connects with
(`@effected/pnpm`'s `PnpmNpmConfig.load`: `PNPM_CONFIG_*`, `pnpm-workspace.yaml`,
the global `config.yaml` and the npmrc files, in pnpm's precedence): every read
is routed by `targetFor`, so a workspace-file `registry:`, scoped registries,
tokens, proxy, CA and `strict-ssl` apply by pnpm's rules, and no subprocess is
spawned. A configuration that cannot be read fails the run once, with its
cause; a per-package failure is listed with its own cause. It reads
pnpm's release-age settings through `@effected/pnpm`'s `PnpmSettings`. It is provided once in `main.ts`, at
the edge, so a test drives the real command tree against a stub resolver.
Pending changeset bumps are read, for `sync` only, by
`@effected/changesets`' `PendingChangesets.readSettledSync`: a malformed
changeset drops only its own bumps, and the valid ones still apply. Only a
`.changeset/` directory that cannot be listed leaves every package at its
current version. The workspace resolver hands the skipped files back to
`runUpgrade`, which fails on them with error kind `changeset` before
writing. `upgrade` resolves no workspace entry, so it reads no pending
changesets; reading a workspace interop member's peers from its manifest
(`manifestPeerReader`) reads none either. The release-age gate reads
the time from Effect's `Clock`, never `Date.now()`.

See [static-config-discovery](../decisions/static-config-discovery.md) and
[cli-presentation-on-effected-cli](../decisions/cli-presentation-on-effected-cli.md).

[^bin]: bin
[^main]: main
[^tone]: tone
[^screens]: screens
[^diff-build]: diff-build
[^local-merge]: local-merge
[^effective]: effective
