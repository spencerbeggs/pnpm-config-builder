# rolldown-pnpm-config

## 4.2.3

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/cli-kit | dependency | updated | 0.37.0 | 0.38.0 |
| @effected/files | dependency | updated | 0.10.0 | 0.11.0 |
| @effected/npm | dependency | updated | 0.37.0 | 0.37.1 |
| @effected/pnpm | dependency | updated | 0.4.0 | 0.4.1 |
| @effected/walker | dependency | updated | 0.35.0 | 0.36.0 |
| @effected/workspaces | dependency | updated | 0.51.0 | 0.51.1 |

[#397][#397]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#397]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/397

## 4.2.2

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/changesets | dependency | updated | 0.14.0 | 0.15.0 |
| @effected/cli-kit | dependency | updated | 0.36.0 | 0.37.0 |
| @effected/env | dependency | updated | 0.14.0 | 0.15.0 |
| @effected/files | dependency | updated | 0.9.0 | 0.10.0 |
| @effected/glob | dependency | updated | 0.24.0 | 0.25.0 |
| @effected/npm | dependency | updated | 0.36.0 | 0.37.0 |
| @effected/pnpm | dependency | updated | 0.3.0 | 0.4.0 |
| @effected/semver | dependency | updated | 0.25.0 | 0.26.0 |
| @effected/walker | dependency | updated | 0.34.0 | 0.35.0 |
| @effected/workspaces | dependency | updated | 0.50.0 | 0.51.0 |
| @effected/yaml | dependency | updated | 0.32.0 | 0.33.0 |

[#395][#395]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#395]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/395

## 4.2.1

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/cli-kit | dependency | updated | 0.35.0 | 0.36.0 |
| @effected/env | dependency | updated | 0.13.0 | 0.14.0 |

[#393][#393]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#393]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/393

## 4.2.0

### Bug Fixes

#### `upgrade --family` now scopes the run to the named families

- `rolldown-pnpm-config upgrade --family <name>` used to add the family on top of a plain upgrade, so it also moved entries that belong to no family (#387). It now scopes the run to the named families' members in every mode: `--yes`, `--dry-run`, `--check`, `--preview` and the interactive table.

- Entries in no family, and members of families the run does not name, are no longer moved

- They are also no longer listed in `locked`, since they are outside the run

- A plain `upgrade` without `--family` is unchanged

- An interop entry the run leaves behind is no longer reconciled with the family, so when its peers and a moved member's new version no longer agree, in either direction, the run warns about the stranded pair and names the run that fixes it: a plain `upgrade` for an entry in no family, or `--family <its family>` added to the run for a member of an unnamed family. A workspace interop entry stays pinned in its group, as before, so a disagreement with it is an interop conflict rather than a stranded pair. The warning never holds the member back or changes the exit code, and the JSON documents carry it as a `stranded` array

- **Behavior change:** a run that relied on `upgrade --yes --family X` to move everything plus family X now moves only family X. To keep the old result, run a plain `upgrade --yes` as well.

```bash
# Moves only the members of the "effect" family
rolldown-pnpm-config upgrade --yes --family effect

# Moves every other entry; family members stay locked
rolldown-pnpm-config upgrade --yes
```

### Documentation

- The shipped agent skill (`SKILL.md`, `references/catalogs.md`, `references/options.md`) now says that `upgrade --family` moves nothing outside the named families
- The README and the upgrade docs describe `--family` as a scope, not an addition

## 4.1.3

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | 4.1.7 | 4.2.0 |
| @effected/changesets | dependency | updated | 0.13.0 | 0.14.0 |
| @effected/cli-kit | dependency | updated | 0.34.1 | 0.35.0 |
| @effected/env | dependency | updated | 0.12.0 | 0.13.0 |
| @effected/files | dependency | updated | 0.8.1 | 0.9.0 |
| @effected/glob | dependency | updated | 0.23.2 | 0.24.0 |
| @effected/npm | dependency | updated | 0.35.1 | 0.36.0 |
| @effected/pnpm | dependency | updated | 0.2.0 | 0.3.0 |
| @effected/semver | dependency | updated | 0.24.0 | 0.25.0 |
| @effected/walker | dependency | updated | 0.33.0 | 0.34.0 |
| @effected/workspaces | dependency | updated | 0.49.9 | 0.50.0 |
| @effected/yaml | dependency | updated | 0.31.0 | 0.32.0 |
| effect | dependency | updated | 4.1.7 | 4.2.0 |

## 4.1.2

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/files | dependency | updated | 0.8.0 | 0.8.1 |
| @effected/glob | dependency | updated | 0.23.1 | 0.23.2 |
| @effected/workspaces | dependency | updated | 0.49.7 | 0.49.9 |

## 4.1.1

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/changesets | dependency | updated | 0.12.0 | 0.13.0 |
| @effected/cli-kit | dependency | updated | 0.34.0 | 0.34.1 |
| @effected/files | dependency | updated | 0.7.0 | 0.8.0 |
| @effected/workspaces | dependency | updated | 0.49.6 | 0.49.7 |

## 4.1.0

### Features

#### Build refuses a catalog entry that names the plugin itself

- The build now fails with a `ConfigError` when a catalog entry's name is the plugin's own `name` (the `PnpmConfigPlugin({ name })` value), in any catalog and with any `source`. A plugin serving its own name is bumped by every catalog rewrite, a release loop with no end, so the config is rejected up front instead. Remove the entry to build again. Closes #373.

### Bug Fixes

#### `export` and `preview` merge named catalogs like install does

- `export` and `preview` now merge every managed named catalog, per package, over the file's own catalog, the same way install does and the way the default catalog already did. The managed value wins on a shared key, and a package that only the file holds is kept. Previously a managed catalog replaced the file's catalog of the same name, so `export` could drop entries. Set `local.catalogs: { strategy: "rewrite" }` to restore replace-by-name. Closes #370.

#### `lock` and `lock-minor` peers keep their operator

- `upgrade` and `sync` no longer strip the operator from a `lock` or `lock-minor` peer when the dependency is exact, as every locked-family member is.

- The peer keeps the operator its own literal carries, so `4.1.7` beside `~4.1.0` stays `~4.1.0`.

- With no operator on either side, `lock-minor` writes a `~` range and `lock` stays exact.

- A peer already stripped to a bare floor such as `4.1.0` is repaired on the next run that moves the entry. For a locked family member, run `upgrade --family <name>`.

- `upgrade` no longer refuses a `lock-minor` peer whose floor version was never published, such as a member first published at 4.1.5 with floor `~4.1.0`.

- Closes #375 and #374.

#### Workspace members' peers feed interop reconciliation

- Interop reconciliation reads a `source: "workspace"` member's `peerDependencies` from its own `package.json` instead of the registry. Its peer on an in-group npm entry now sets that entry's floor, and a conflict is reported when the peer is unsatisfied. Only peers written as semver ranges count; `catalog:` and `workspace:` peers are ignored. Closes #371.

#### `upgrade --full` prints catalogs in config order

- `upgrade --preview --full` and `--dry-run --full` now print catalogs in config order, including a catalog that holds only a locked family. A family's row sits where its first member sits, as in the interactive dialog. Closes #372.

## 4.0.0

### Breaking Changes

- The plugin now follows pnpm 12's settings catalog for the nested `overrides` and `catalog` forms, which changes what a config can contain and what a build accepts.

#### The default catalog now applies at install

- A managed `catalog` was ignored by pnpm at install, because pnpm reads only `catalogs.default` from the hook. `catalog` is now a full catalog that ships as `catalogs.default`, so a config that set it will start to take effect. Check any `catalog` you declared before upgrading.

#### New build failures on conflicting keys

- The build now fails with a `ConfigError` naming both keys on:

- a sub-key together with its twin setting, such as `overrides.unused` with `warnUnusedOverrides`

- `catalog` together with `catalogs.default`

- a `value`, `enforcement` or `excludeByRepo` wrapper on `catalog`

- a key beside a mapping `rules` or `entries` that is not one of its options, or an option outside its values, such as an `unused` other than its two

- Migration: declare the default catalog in one place, and set each pnpm setting through either its nested sub-key or its own key, never both.

#### Three settings are newly managed

- `warnUnusedOverrides`, `catalogPrune` and `saveCatalogName` join the policy table, bringing the managed fields to 113. A config that already set `warnUnusedOverrides` keeps working. One that set `catalogPrune` or `saveCatalogName` used to fail as a pnpm 12 setting the plugin does not manage, and now builds and ships it.

#### Catalog entries name their outputs

- A catalog entry is now a bare dependency string or `{ dependency, peer?, source?, exact? }`. `dependency` is any specifier, served under `catalog:<name>`. `peer` is served under `catalog:<name>:peers`: a bare string is hand-set and never derived, and `{ value, strategy }` is re-derived from `dependency` on every move. `source` is `"npm"` (the default) or `"workspace"`. A config that still uses an old key fails the build with a message naming the replacement.

| Before | After |
| --- | --- |
| `range` | `dependency` |
| `strategy` on the entry | `peer.strategy`, as `peer: { value, strategy }` |
| `{ range, strategy }` with no `peer` | `{ dependency, peer: { value, strategy } }`: write the peer `value` too, since a strategy now lives only on a peer |
| `source: "registry"` | `source: "npm"`, or omit it |
| `overridesFromCatalogs` | `families` with `owners` on the catalog, or plain `overrides` |
| `sync.catalog` with `sync.members` | `sync.catalogs: [{ catalog, members }]` (the one-pair shorthand still works) |

```ts
catalogs: {
  effect: {
    packages: {
      effect: "4.1.7",
      "@effect/platform-node": { dependency: "4.1.7", peer: { value: "^4.1.0", strategy: "lock-minor" } },
      "@acme/core": { dependency: "^1.2.0", source: "workspace" },
    },
    families: [{ name: "effect", members: ["effect", "@effect/*"], owners: ["@acme/*"] }],
  },
},
sync: { catalogs: [{ catalog: "effect", members: { scope: "@acme/*" } }] },
```

#### New build refusals for catalogs, sync members and overrides

- **Unknown keys.** Each level of a catalog is a closed key set: a declaration takes `packages`, `exact` and `families`, an entry `dependency`, `peer`, `source` and `exact`, an object `peer` `value` and `strategy`, and a family `name`, `members`, `exclude` and `owners`. Any other key fails the build with a `ConfigError` naming the key, where it sits and the nearest valid key, so `{ dependency: "^1.2.0", soruce: "workspace" }` no longer ships as an npm entry, and `peer: { value, stratgy: "lock" }` no longer becomes a hand-set peer.
- **A global override that contradicts a family.** An authored `overrides` selector with no parent whose target is a family member, and whose value is not that member's exact version, fails the build. A parent-scoped selector, such as `@effect/platform-node@4.0.0-rc.118>@effect/platform-node-shared`, still builds.
- **A sync member catalogued from npm.** `sync`, `sync --check` and `sync --local` report a publishable member in a pair's `members.scope` whose entry in that pair's catalog is not `source: "workspace"` as a membership finding (exit `1`), naming the package and catalog. Set `source: "workspace"` on the entry, or add the package to `members.exclude`.

#### `overridesFromCatalogs` is removed

- A config that sets `overridesFromCatalogs` fails the build. It pinned every selected member graph-wide and rewrote the shipped catalog to the pinned version. Declare a family with `owners` instead: each owner glob pins the members on its own regular dependency edges only (`"<owner>><member>": "<version>"`), and every other package keeps its own resolution. pnpm never applies an override to a peer edge, so a member an owner reaches through a peer is fixed by the consumer's own `catalog:` dependency, which a family member's exact version already pins. Any graph-wide pin you relied on, such as a global `@effect/tsgo` pin, must now be written as a plain `overrides` entry. Served catalog values are no longer rewritten at build time.

- The public type `OverridesFromCatalogs` is no longer exported.

- `peerDependencyRules.allowedVersionsFromCatalogs` reads `dependency` and derives rules only from exact entries, so once a family's members are exact it starts emitting rules for them, for example `@effect/x@4.1.7>effect` where a `~4.1.7` entry emitted nothing before.

#### `sync` and `upgrade` divide the entries by source

- `sync` no longer moves npm (registry) entries in a synced catalog. It moves only `source: "workspace"` entries; the npm ones are now `upgrade`'s to move.
- `upgrade` no longer moves workspace entries. `--yes` and `--check` neither move nor report them, the interactive table shows them read-only, and `upgrade` no longer reads pending changesets.
- A `sync` ripple no longer moves an npm entry that names a workspace package the release plan bumps.
- A ripple no longer floors a bare-string `peer` with `lock-minor`: a string peer is hand-set, and only `{ value, strategy }` peers are re-derived.

#### A workspace entry no sync pair owns fails the build

- A `source: "workspace"` entry in a catalog that no `sync` pair owns now fails the build, and so every `pnpm install` of the plugin. With no `sync` block at all, any workspace entry fails. The message names the entry and the pair to add. Before upgrading, give every catalog that holds a workspace entry a pair in `sync.catalogs`, or set those entries to `source: "npm"`.

#### `SyncConfig` is a union

- `SyncConfig` changed from an interface to a union of its two forms, `{ catalogs }` and the `{ catalog, members }` shorthand, sharing `SyncShared`. `catalogs` is a non-empty tuple, `readonly [SyncPairConfig, ...SyncPairConfig[]]`, so an empty list is a type error. Code that extended the interface or indexed `SyncConfig["members"]` should use the new `SyncMembers`, `SyncPairConfig` and `SyncShared` exports. Setting both forms, naming one catalog in two pairs, or leaving out `commit.scope` with more than one pair is a usage error (exit `64`).

### Features

#### Nested `overrides` and `catalog`

- `overrides` takes `{ rules, unused }` as well as a flat map, and `catalog` takes `{ entries, mode, defaultSaveTarget, unused }` as well as a flat map. A value is the nested form exactly when its `rules` or `entries` key holds a mapping, as pnpm reads it; a `rules` or `entries` key holding a version is a package of the flat map. The build desugars them into the shape pnpm hands the hook, so the shipped payload never contains `catalog`.

```ts
overrides: { rules: { "left-pad": "1.3.0" }, unused: "ignore" },
catalog: { entries: { effect: "^4.0.0" }, unused: "prune" },
```

- A `catalog` gets divergence warnings, `upgrade` discovery and a `sync` pair naming `default`. The `:exact` and `:peers` variants and `families` need the default catalog declared as `catalogs.default`.

#### Export keeps the file's spelling

- `export` writes the default catalog under the key the consumer's `pnpm-workspace.yaml` already uses, flat `catalog`, nested `catalog` or `catalogs.default`, and merges it per package with the file's own entries.

#### Locked catalog families

- `catalogs.<name>.families` declares release families: `{ name, members, exclude?, owners? }`, typed by the new `CatalogFamily` export, where `members` and `exclude` are exact entry names or globs over that catalog's entries. Every member must be an exact-version npm entry, a package belongs to one family, and a family name is unique across the config. A name that is no entry, or a glob that matches none, fails the build.

- `upgrade --yes` and `--check` skip family members. `--check` lists a newer member as informational and still exits `0`, and its JSON document carries a `locked` array of those rows.

- `upgrade --family <name>` (repeatable) moves each member of that family to its own newest version within its breaking line: the major from `1.0`, the minor for `0.x`. A `0.0.x` member never moves under `--family`, because `^0.0.3` admits only `0.0.3`; pick its new version in the interactive table.

- The interactive table shows each family as one group row whose members are selectable once it is opened.

- Keep `families`, `members` and `exclude` as literal lists: `--family` refuses a list it cannot read statically.

#### `sync` owns several catalogs

- `sync.catalogs` lists one `{ catalog, members }` pair per catalog, each with its own membership gate, so one plugin can sync a catalog per adapter. A package matching two pairs' scopes fails membership. One run writes one running-list changeset, grouping its moves under one heading per catalog, and one commit message, whose headline says `catalogs` when there is more than one. `sync --local` skips every synced catalog and its `:peers` and `:exact` twins by default.

- `sync --check` reports `versions`, `membership` and `ripples` once per pair, and `sync --local` reports `membership` once per pair. Each of those JSON sections gains a `catalog` key, also with a single pair; the key is additive, and a consumer that ignores it keeps working. With more than one pair, a text heading ends `(catalog <name>)`.

#### Clearer `upgrade` and `sync` summaries

- `upgrade --dry-run` and `--preview` count every evaluated entry, whatever the display filter, and label the rows they hide: `4 up to date (hidden; --full shows them)`. Without `--full` the tally used to read `0 up to date`.
- Under `--full`, workspace entries print as dimmed `(workspace; sync moves it)` rows and locked families as their group row, in the wording the interactive table uses. JSON output is unchanged.
- `sync --check` over several catalogs prints its remedy line once, after every catalog, with a blank line between each catalog's block. A single-pair report reads as before.

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/changesets | dependency | updated | 0.11.0 | 0.12.0 |
| @effected/files | dependency | updated | 0.6.0 | 0.7.0 |
| @effected/pnpm | dependency | updated | 0.1.4 | 0.2.0 |
| @effected/workspaces | dependency | updated | 0.49.5 | 0.49.6 |
| oxc-parser | dependency | updated | ^0.160.0 | ^0.161.0 |

## 3.2.1

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/changesets | dependency | updated | 0.10.0 | 0.11.0 |
| @effected/cli-kit | dependency | updated | 0.33.1 | 0.34.0 |
| @effected/files | dependency | updated | 0.5.0 | 0.6.0 |
| @effected/pnpm | dependency | updated | 0.1.3 | 0.1.4 |
| @effected/walker | dependency | updated | 0.32.0 | 0.33.0 |
| @effected/workspaces | dependency | updated | 0.49.4 | 0.49.5 |

### Maintenance

- `sync` now writes its running-list changeset and its breaking-floor changesets with `@effected/changesets`' `ChangesetFile.render` rather than a hand-built template. The files are byte-identical to before. A plugin name the changesets parser would not read back now fails the run with a message, rather than being written into a changeset that cannot be parsed.

## 3.2.0

### Features

#### `sync --floors-only`

- `sync --floors-only` raises the breaking-floor changesets (`.changeset/breaking-floor-*.md`) and stops: no registry read, no upgrade, no running list or commit message. With `--check` it gates the `floors` section alone, offline. Both need `sync.floors: true`, and `--floors-only --local` is a usage error. A repository that kept its own floors script can call `sync` instead.

```sh
rolldown-pnpm-config sync --floors-only
rolldown-pnpm-config sync --check --floors-only
```

### Bug Fixes

- `sync --local` no longer reports drift for the derived `<catalog>:exact` catalog by default; like `<catalog>` and `<catalog>:peers`, it lags `pnpm-workspace.yaml` between releases by design
- The commit message `sync` writes lists packages without inline-code backticks, so a body of many moves passes commitlint presets that reject markdown in a body
- `sync --check` remedy lines name the config relative to the working directory instead of an absolute path
- `upgrade` and `sync` keep a leading byte order mark when they rewrite the plugin config, and refuse a config that is not valid UTF-8 instead of rewriting it with replacement characters

### Documentation

- The `sync` floors, ripples and versions gates plan with the `@effected/changesets` this package bundles; the docs now name it as the planner of record

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/changesets | dependency | updated | 0.9.0 | 0.10.0 |
| @effected/cli-kit | dependency | updated | 0.33.0 | 0.33.1 |
| @effected/files | dependency | updated | 0.4.0 | 0.5.0 |
| @effected/workspaces | dependency | updated | 0.49.3 | 0.49.4 |

## 3.1.0

### Features

#### Catalog sync command

- The new `rolldown-pnpm-config sync` command keeps a plugin's catalog in step with the versions its workspace members will release. Write mode records every move in a running-list changeset and writes a commit-message file. It is configured by a new `sync` block on `PluginConfig`.

```sh
rolldown-pnpm-config sync [config] [--check | --local] [--format json]
```

- Write mode (no flag) refuses before any write when a publishable member is missing from the catalog, raises breaking-floor changesets when `sync.floors` is on, updates the catalog, repairs entries that lag a version the release plan only publishes as a dependency ripple, then writes the changeset and commit message.
- `--check` writes nothing and exits 1 on drift, and also on any section it could not evaluate (a registry failure, for example), so an unevaluated run is never mistaken for a clean one.
- `--local` is an offline gate to run before a push. It never writes. It checks that catalog membership is complete and that the catalogs exported to `pnpm-workspace.yaml` match what the built pnpmfile serves. By default it skips the sync catalog and its `:peers` sibling, whose copy in `pnpm-workspace.yaml` lags by design; version drift is `--check`'s job. `sync.local.catalogs` overrides the list. It exits 1 when either check reports a finding or could not be evaluated.
- `--format json` prints a single-line JSON document for CI and agents, including whether the run was evaluated.

#### Agent skill

- The package now ships an agent skill in `skills/rolldown-pnpm-config/`, with references for wiring the plugin, catalogs, `sync` and every option, plus CI workflow and pre-push templates. pnpm finds it through the consumer's devDependency on the package.

### Other

#### `export` keeps existing entries for union and map fields

- `rolldown-pnpm-config export` now keeps the entries already in `pnpm-workspace.yaml` for every field whose runtime strategy is a union (`arrayUnion` or `arrayRecordUnion`) or a map merge (`mapChildWins` or `sectionMerge`). Lists are unioned and records of lists are unioned per key. Maps such as `packageExtensions`, `catalog` and `configDependencies` keep the keys only the file holds, while the managed value still wins on a key both hold, so managed bumps keep being exported; the list keys of the `audit` and `update` sections are unioned. A deliberate repo-specific value for a managed key belongs in `local`. Pruning entries that are no longer managed is now your job. Only `strategy: "rewrite"` on a field opts out. `strategy: "difference"` does not: it subtracts its values (on a map field, the keys it names) from the managed and existing entries combined, and keeps the file's other entries. The `minor` bump is deliberate: entries are only ever kept, never dropped, so no existing config loses anything.

#### `export` writes only managed settings from `local`

- `export` and `preview` now apply a `local` key only when it names a managed pnpm setting, so `local.localPatchesDir` no longer leaks into `pnpm-workspace.yaml`. `local.name`, which only ever wrote a stray `name:` entry, is now a type error.

## 3.0.7

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | 4.1.6 | 4.1.7 |
| @effected/changesets | dependency | updated | 0.7.0 | 0.9.0 |
| @effected/cli-kit | dependency | updated | 0.31.0 | 0.33.0 |
| @effected/files | dependency | updated | 0.3.0 | 0.4.0 |
| @effected/pnpm | dependency | updated | 0.1.2 | 0.1.3 |
| @effected/walker | dependency | updated | 0.31.0 | 0.32.0 |
| @effected/workspaces | dependency | updated | 0.49.2 | 0.49.3 |
| @effected/yaml | dependency | updated | 0.30.0 | 0.31.0 |
| effect | dependency | updated | 4.1.6 | 4.1.7 |

## 3.0.6

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | 4.1.5 | 4.1.6 |
| @effected/cli-kit | dependency | updated | 0.30.1 | 0.31.0 |
| @effected/pnpm | dependency | updated | 0.1.1 | 0.1.2 |
| @effected/walker | dependency | updated | 0.30.0 | 0.31.0 |
| @effected/workspaces | dependency | updated | 0.49.1 | 0.49.2 |
| effect | dependency | updated | 4.1.5 | 4.1.6 |

## 3.0.5

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/changesets | dependency | updated | 0.6.2 | 0.7.0 |
| @effected/glob | dependency | updated | 0.23.0 | 0.23.1 |
| oxc-parser | dependency | updated | ^0.159.0 | ^0.160.0 |

## 3.0.4

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/workspaces | dependency | updated | 0.49.0 | 0.49.1 |

## 3.0.3

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/changesets | dependency | updated | 0.6.1 | 0.6.2 |
| @effected/workspaces | dependency | updated | 0.48.2 | 0.49.0 |

## 3.0.2

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | 4.1.4 | 4.1.5 |
| @effected/cli-kit | dependency | updated | 0.30.0 | 0.30.1 |
| @effected/workspaces | dependency | updated | 0.48.1 | 0.48.2 |
| effect | dependency | updated | 4.1.4 | 4.1.5 |

## 3.0.1

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/changesets | dependency | updated | 0.6.0 | 0.6.1 |
| @effected/cli-kit | dependency | updated | 0.29.1 | 0.30.0 |
| @effected/glob | dependency | updated | 0.22.0 | 0.23.0 |
| @effected/npm | dependency | updated | 0.35.0 | 0.35.1 |
| @effected/pnpm | dependency | updated | 0.1.0 | 0.1.1 |
| @effected/walker | dependency | updated | 0.29.0 | 0.30.0 |
| @effected/workspaces | dependency | updated | 0.48.0 | 0.48.1 |
| oxc-parser | dependency | updated | ^0.158.0 | ^0.159.0 |

## 3.0.0

### Breaking Changes

- The plugin now models pnpm 12 settings through `@effected/pnpm` instead of its own descriptors. Configs that relied on settings or shapes pnpm 12 does not honour are refused at build time rather than shipping a value that does nothing.

#### Removed options

- Thirteen options are gone: `allowNonAppliedPatches`, `ignoreDepScripts`, `ignorePatchFailures`, `managePackageManagerVersions`, `packageManagerStrict`, `packageManagerStrictVersion`, `useNodeVersion`, `onlyBuiltDependencies`, `onlyBuiltDependenciesFile`, `neverBuiltDependencies`, `ignoredBuiltDependencies`, `executionEnv` and `confirmModulesPurge`. pnpm 12 either never reads them or never applies them.

- A config that still names one fails the build with a hint toward the replacement, for example:

```text
`onlyBuiltDependencies` is not a pnpm 12 setting: pnpm 12 never applies it; use allowBuilds
```

- Migrate built-dependency policy to `allowBuilds`, and `executionEnv` to `devEngines.runtime`.

#### Shapes follow pnpm 12

- `auditConfig` accepts only `{ ignoreGhsas }`; any other key (`ignoreCves`, `os`, and so on) is rejected, and the error points you to `audit.ignore`. A closed shape refuses excess keys, so a typo fails the build instead of vanishing.
- `updateConfig` failures point you to `update`.
- `packageExtensions` entries must be objects, `nodeDownloadMirrors` values must be strings, `overrides` keys must be selectors pnpm can parse, and `peerDependencyRules` must be well formed.
- The numeric settings reject fractional values, and negative values except `childConcurrency` and `workspaceConcurrency`.
- `supportedArchitectures` is a closed `{ os, cpu, libc }` shape.
- Newly accepted: `nodeLinker: "loaded"` (and `{ type: "loaded", excluded }`), object forms of `lockfile` and `sideEffectsCache`, non-boolean `allowBuilds` values, any string for `savePrefix`, and `"true"` / `"false"` for `verifyDepsBeforeRun`.
- `updateConfig` gains `changeset`, `githubActions` and `githubActionsServer`.
- Coerced values ship in the form pnpm reads: a word such as `yes` for a boolean setting ships as `true`, and a digit string for a numeric setting ships as a number.
- A hand-authored `overrides` selector spelled differently from a derived one now wins over it, and the catalog pin follows the authored value.

#### Unmanaged pnpm 12 settings are refused

- A pnpm 12 setting this plugin has no policy for (for example `registry`) now fails the build with "is a pnpm 12 setting this plugin does not manage" instead of being silently dropped. Keys that are not pnpm settings at all are still ignored.

#### CLI registry reads follow pnpm 12's configuration

- `upgrade` and the other registry-reading commands no longer shell out to `pnpm view`. They read the registry through `NpmRegistry` using pnpm 12's own configuration: `registry`, `registries` and proxy keys in `pnpm-workspace.yaml`, the global `config.yaml`, `pnpm_config_*` environment variables, then the npmrc proxy and TLS settings, in pnpm's precedence. `npm_config_*` settings (other than credentials) and npm's global `etc/npmrc` no longer apply, and a registry URL containing a `${VAR}` placeholder in a repository file fails the run.

- `upgrade` now fails with the real cause instead of misleading output:

- An unreadable registry configuration fails once with `Cannot read the registry configuration: <cause>` rather than listing every package as a possible typo.

- A package whose registry answer carries no publish times is reported with `publish times unavailable for <pkg>: the registry lists none`. Previously its versions were withheld silently under a release-age gate.

- An unknown package reports `<pkg> is not on the registry`, and the typo or auth advice is shown only where it applies.

- The release-age gate reads `minimumReleaseAge` through the same schema as the build, so `"1440"` gates at 1440.

### Features

#### `audit` and `update` settings

- The plugin now manages pnpm 12's `audit` and `update` settings. List keys (`audit.ignore`, `update.ignoreDeps`) are merged with the managed list, deduplicated and sorted, so a consumer's entries add to the managed ones. Scalar keys (`audit.level`, `audit.ignorePrune`, `update.changeset`, `update.githubActions`, `update.githubActionsServer`) take the consumer's value when set.

- The deprecated `updateConfig` keeps replace semantics: a consumer's value replaces the managed one. Prefer `update`, which merges.

#### Settings catalog from `@effected/pnpm`

- The catalog of managed settings, their shapes and their validation messages now come from `@effected/pnpm` (pnpm 12.20.0), and `pnpm-workspace.yaml` edits go through its workspace file editor. Rendered output for existing configs is unchanged.

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/pnpm | dependency | added | — | 0.1.0 |

- The package now depends on `@effected/pnpm` and requires the effected kit released with `pnpm-plugin-effected` 0.26.5.

## 2.5.2

### Bug Fixes

- Fix a local override of `catalogs.<name>.<pkg>` leaving the derived `<name>:exact` catalog at its managed value, so `catalog:<name>` and `catalog:<name>:exact` resolved different lines of one package. A local range that names a single version now re-derives `<name>:exact.<pkg>`, an explicit local `<name>:exact` entry still wins, and the override warning says what happened to `<name>:exact` and `<name>:peers`. Closes #319.

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/changesets | dependency | updated | 0.5.0 | 0.5.1 |
| @effected/cli-kit | dependency | updated | 0.28.2 | 0.29.0 |
| @effected/glob | dependency | updated | 0.21.0 | 0.22.0 |
| @effected/npm | dependency | updated | 0.34.0 | 0.34.1 |
| @effected/walker | dependency | updated | 0.28.0 | 0.29.0 |
| @effected/workspaces | dependency | updated | 0.47.0 | 0.47.1 |

## 2.5.1

### Build System

- The published manifest now pins every `@effected/*`, `@effect/*` and `effect` dependency to an exact version. Installing this package resolves the same kit tree it was tested against, and a newer kit patch reaches it only through a release of this package.
- Your workspace may resolve this package's own kit copies beside newer ones. That is expected; do not override them.

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | 4.1.3 | 4.1.4 |
| @effected/changesets | dependency | updated | ^0.4.1 | 0.5.0 |
| @effected/cli-kit | dependency | updated | ^0.28.1 | 0.28.2 |
| @effected/env | dependency | updated | ^0.12.0 | 0.12.0 |
| @effected/files | dependency | updated | ^0.3.0 | 0.3.0 |
| @effected/glob | dependency | updated | ^0.21.0 | 0.21.0 |
| @effected/npm | dependency | updated | ^0.34.0 | 0.34.0 |
| @effected/semver | dependency | updated | ^0.24.0 | 0.24.0 |
| @effected/walker | dependency | updated | ^0.28.0 | 0.28.0 |
| @effected/workspaces | dependency | updated | ^0.46.0 | 0.47.0 |
| @effected/yaml | dependency | updated | ^0.30.0 | 0.30.0 |
| effect | dependency | updated | 4.1.3 | 4.1.4 |

## 2.5.0

### Features

#### Exact catalog variant

- A catalog declaration can now set `exact: true` to also emit a derived `<name>:exact` catalog. Each entry's range has its operator stripped (`^0.34.0` becomes `0.34.0`, `~4.1.3` becomes `4.1.3`), so a dependent that writes `catalog:<name>:exact` publishes an exact version that still follows the catalog. This suits tools that pin their kit dependencies exactly.

```ts
catalogs: {
	kit: {
		exact: true,
		packages: {
			"@effected/cli": "^0.34.0",
			effect: { range: ">=4.0.0 <5.0.0", exact: "4.1.3" },
			"left-pad": { range: "*", exact: false },
		},
	},
},
```

- This emits `kit` unchanged, plus `kit:exact` holding `@effected/cli` at `0.34.0` and `effect` at `4.1.3`, with `left-pad` left out.

- A range that names no single version (compound, wildcard, `<` or `>`, or a tag) in an opted-in catalog fails the build with a `ConfigError`, unless its entry sets `exact` to a plain version or to `false` to leave it out of `<name>:exact`.

- An explicit `exact` on a range `upgrade` rewrites (one that already derives, or a partial like `^1.2`), or an entry `exact` in a catalog that has not set `exact: true`, also fails the build, so an `upgrade` run can never break it.

- Where `overridesFromCatalogs` pins a member, `<name>:exact` names the pinned version. A winning override that is not an exact version fails the build for a member `<name>:exact` holds, since that catalog could otherwise name a version outside the override.

- The variant is emitted everywhere catalogs go: the pnpmfile runtime, `export` and `preview`. Output for `<name>` and `<name>:peers` is unchanged.

## 2.4.8

### Bug Fixes

- `upgrade` resolves workspace-sourced entries against an unreadable or unparseable `pnpm-workspace.yaml` as a workspace with no packages, as before, instead of crashing under `@effected/workspaces` 0.46

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/changesets | dependency | updated | ^0.4.0 | ^0.4.1 |
| @effected/cli-kit | dependency | updated | ^0.28.0 | ^0.28.1 |
| @effected/npm | dependency | updated | ^0.33.0 | ^0.34.0 |
| @effected/walker | dependency | updated | ^0.27.0 | ^0.28.0 |
| @effected/workspaces | dependency | updated | ^0.45.0 | ^0.46.0 |

## 2.4.7

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | ~4.1.2 | 4.1.3 |
| @effected/changesets | dependency | updated | ^0.2.0 | ^0.4.0 |
| @effected/cli-kit | dependency | updated | ^0.27.1 | ^0.28.0 |
| @effected/env | dependency | updated | ^0.11.0 | ^0.12.0 |
| @effected/files | dependency | updated | ^0.2.0 | ^0.3.0 |
| @effected/glob | dependency | updated | ^0.20.0 | ^0.21.0 |
| @effected/npm | dependency | updated | ^0.32.0 | ^0.33.0 |
| @effected/semver | dependency | updated | ^0.22.0 | ^0.24.0 |
| @effected/walker | dependency | updated | ^0.26.0 | ^0.27.0 |
| @effected/workspaces | dependency | updated | ^0.44.1 | ^0.45.0 |
| @effected/yaml | dependency | updated | ^0.29.0 | ^0.30.0 |
| effect | dependency | updated | ~4.1.2 | 4.1.3 |
| rolldown | peerDependency | updated | ^1.2.16 | ^1.3.0 |

[#305][#305]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#305]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/305

## 2.4.6

### Bug Fixes

- A catalog member that `overridesFromCatalogs` pins now ships its catalog entry as the exact pinned version. Before, a member authored as `range: "~4.1.2"` shipped `effect: ~4.1.2` beside the override `"effect@^4.0.0": "4.1.2"`. pnpm never matches an override against a `catalog:` specifier, so once `4.1.3` was published a dependent writing `catalog:` resolved `4.1.3` while everything the override reached resolved `4.1.2`, and the graph carried two copies.

- The shipped pnpmfile, `export` and `preview` all emit the pinned version, so the catalog and the override always name the same version

- The authored range is untouched, so `upgrade` and `upgrade --check` still read and rewrite it, and an explicit `peer` is kept

- The `:peers` catalog keeps its peer range

- Members the directive skips (outside `include`, in `exclude`, prerelease or compound ranges) keep their range verbatim

- When a hand-authored override wins on the selector, the catalog takes its value if that value is an exact version and keeps the authored range otherwise [#303][#303]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#303]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/303

## 2.4.5

### Bug Fixes

- `upgrade --catalog <name>` now scopes every mode, not just the interactive table. Before, `--check`, `--yes`, `--dry-run` and `--preview` ignored the flag and went through every catalog in the config.

- `--check` reports drift only for the named catalog, and its exit code depends only on that drift

- `--yes` writes only the named catalog's entries

- The `--format json` documents (`drift`, `changed`, `skipped`) only contain rows for the named catalog

- A `--catalog` that names no declared catalog now fails in every mode, listing the declared catalogs, instead of silently matching nothing. Under `--format json` it reports `error.kind: "catalog"` [#301][#301]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#301]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/301

## 2.4.4

### Bug Fixes

- A malformed changeset no longer hides every other pending bump from the `upgrade` command's workspace resolver. It now drops only that file's bumps, and the valid changesets still set each workspace package's next version.

- When a workspace-sourced catalog entry resolves past a malformed changeset, `upgrade --check` and `upgrade --yes` now fail (exit 1, JSON `error.kind` `"changeset"`) and write nothing, because the workspace versions they read may be stale. The interactive table, the non-interactive summary and `--preview` report the file as a warning on stderr instead, naming it and why it would not parse. [#298][#298]

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/changesets | dependency | updated | ^0.1.0 | ^0.2.0 |
| @effected/npm | dependency | updated | ^0.31.0 | ^0.32.0 |
| @effected/workspaces | dependency | updated | ^0.44.0 | ^0.44.1 |
| oxc-parser | dependency | updated | ^0.157.0 | ^0.158.0 |
| rolldown | peerDependency | updated | ^1.2.0 | ^1.2.16 |

[#298][#298]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#298]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/298

## 2.4.3

### Bug Fixes

- The release-age gate reads `minimumReleaseAge` and `minimumReleaseAgeExclude` from `pnpm_config_*` variables, `pnpm-workspace.yaml` and pnpm's global `config.yaml`, in pnpm's own precedence. It no longer spawns `pnpm config get`. Registry lookups still go through `pnpm view`, so `.npmrc` registries, tokens, proxies and CA settings apply as before.
- Pending changeset bumps are read the way changesets reads them. One malformed changeset file now leaves every workspace package at its current version, where before only that file was skipped.

### Build System

- The package is built with `effected package build`. The published files are unchanged. [#294][#294]

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/cli-kit | dependency | updated | ^0.27.0 | ^0.27.1 |
| @effected/files | dependency | updated | ^0.1.0 | ^0.2.0 |
| @effected/glob | dependency | updated | ^0.19.0 | ^0.20.0 |
| @effected/npm | dependency | updated | ^0.30.1 | ^0.31.0 |
| @effected/walker | dependency | updated | ^0.25.1 | ^0.26.0 |
| @effected/workspaces | dependency | updated | ^0.43.0 | ^0.44.0 |
| @effected/changesets | dependency | added | — | ^0.1.0 |

[#294][#294]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#294]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/294

## 2.4.2

### Bug Fixes

- `export` and `upgrade` now write atomically, through a temp file and a rename, so a crash mid-write can no longer leave a truncated `pnpm-workspace.yaml` or config file. Symlinks and file modes are kept. The directory must now be writable as well as the file, and a read-only target is refused.
- `overridesFromCatalogs` and `allowedVersionsFromCatalogs` now skip a version that is not valid semver, such as `01.2.3`, instead of emitting a rule for it. `overridesFromCatalogs` also skips a range with trailing whitespace, which `allowedVersionsFromCatalogs` already skipped.

### Refactoring

- Remove the `export` scalar-splice workaround now that `@effected/yaml` keeps a scalar's quotes and comment when style options are passed. Output is unchanged. [#288][#288]

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/cli-kit | dependency | updated | ^0.26.0 | ^0.27.0 |
| @effected/env | dependency | updated | ^0.10.0 | ^0.11.0 |
| @effected/glob | dependency | updated | ^0.18.0 | ^0.19.0 |
| @effected/npm | dependency | updated | ^0.30.0 | ^0.30.1 |
| @effected/semver | dependency | updated | ^0.21.0 | ^0.22.0 |
| @effected/walker | dependency | updated | ^0.25.0 | ^0.25.1 |
| @effected/workspaces | dependency | updated | ^0.42.0 | ^0.43.0 |
| @effected/yaml | dependency | updated | ^0.28.0 | ^0.29.0 |
| @effected/files | dependency | added | — | ^0.1.0 |

[#288][#288]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#288]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/288

## 2.4.1

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/cli | dependency | removed | ^0.25.0 | — |
| @effect/platform-node | dependency | updated | ~4.1.1 | ~4.1.2 |
| @effected/env | dependency | updated | ^0.9.0 | ^0.10.0 |
| @effected/glob | dependency | updated | ^0.17.0 | ^0.18.0 |
| @effected/npm | dependency | updated | ^0.29.0 | ^0.30.0 |
| @effected/semver | dependency | updated | ^0.20.0 | ^0.21.0 |
| @effected/walker | dependency | updated | ^0.24.0 | ^0.25.0 |
| @effected/workspaces | dependency | updated | ^0.41.0 | ^0.42.0 |
| @effected/yaml | dependency | updated | ^0.27.0 | ^0.28.0 |
| effect | dependency | updated | ~4.1.1 | ~4.1.2 |
| @effected/cli-kit | dependency | added | — | ^0.26.0 |

[#285][#285]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#285]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/285

## 2.4.0

### Features

- `export` now edits an existing `pnpm-workspace.yaml` in place instead of re-rendering it. Comments, your key order, each value's quoting and every unchanged line are kept, so the diff shows only the entries that actually changed.
- Adding or removing an entry in a list changes only that entry's line, and Windows (CRLF) line endings are kept.
- Lines that `export` adds follow the file's own style: indent width, whether lists are indented under their key, and single or double quotes. A new key or list item is quoted when the entries beside it are. In a mixed file the most common style wins.
- A file that uses YAML anchors or aliases is still written correctly. When editing it in place could break an alias, `export` rewrites the whole file in its own style instead.
- A new or empty `pnpm-workspace.yaml` is written exactly as before. [#282][#282]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#282]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/282

## 2.3.0

### Features

- `overridesFromCatalogs` takes an `include` list that selects which catalog members are pinned, so one catalog can hold a release family pinned graph-wide beside packages that must not be. `{ catalog: "effected", include: ["effect", "@effect/*"] }` pins the Effect family and leaves every other member, including ones added later, unpinned.
- `include` and `exclude` both accept glob patterns such as `@effect/*` beside exact names. A `*` stays within the scope or the bare name, so `@effect*` does not match `@effect/vitest`.
- A member matched by both lists is excluded. An entry that matches no member still fails the build, as an unknown `exclude` name already did, and an empty `include` is rejected rather than pinning nothing. [#278][#278]

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | ^4.0.7 | ~4.1.1 |
| @effected/cli | dependency | updated | ^0.24.0 | ^0.25.0 |
| @effected/env | dependency | updated | ^0.7.0 | ^0.9.0 |
| @effected/glob | dependency | updated | ^0.16.0 | ^0.17.0 |
| @effected/npm | dependency | updated | ^0.28.0 | ^0.29.0 |
| @effected/semver | dependency | updated | ^0.19.0 | ^0.20.0 |
| @effected/walker | dependency | updated | ^0.22.0 | ^0.24.0 |
| @effected/workspaces | dependency | updated | ^0.40.0 | ^0.41.0 |
| @effected/yaml | dependency | updated | ^0.26.0 | ^0.27.0 |
| effect | dependency | updated | ^4.0.7 | ~4.1.1 |

[#278][#278]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#278]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/278

## 2.2.1

### Bug Fixes

- A `local` directive with `strategy: "union"` or `"difference"` on an array field now compares elements by value. Two objects with the same keys dedupe in a union and match in a difference, whatever their key order. Before, a union kept both copies, and a difference missed an object whose keys were written in another order.
- `export` and `preview` sort keys and array fields by character code instead of the machine's locale, so the written `pnpm-workspace.yaml` is the same on every machine. Uppercase now sorts before lowercase. The pnpmfile runtime's array merges use the same order.
- A `pnpm-workspace.yaml` whose top level is a list is read as an empty workspace instead of a record keyed `"0"`, `"1"`, and so on.
- An `overrides` array authored beside `overridesFromCatalogs` is ignored instead of being spread into index-keyed overrides.
- `export` and `preview` stop with a "Cannot read or parse" error when they cannot check whether `pnpm-workspace.yaml` exists (for example a permission error), instead of treating the file as absent and writing a fresh one.
- `upgrade`'s interactive table writes the same interop peer floor as `--yes`. When no in-group peer range parsed as a version (such as `"*"`), it used to write a broken `peer: "^*"` instead of falling back to `^<selected>`. [#275][#275]

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | ^4.0.6 | ^4.0.7 |
| @effected/cli | dependency | updated | ^0.23.0 | ^0.24.0 |
| @effected/env | dependency | updated | ^0.6.0 | ^0.7.0 |
| @effected/glob | dependency | updated | ^0.15.0 | ^0.16.0 |
| @effected/npm | dependency | updated | ^0.27.1 | ^0.28.0 |
| @effected/semver | dependency | updated | ^0.18.0 | ^0.19.0 |
| @effected/walker | dependency | updated | ^0.21.0 | ^0.22.0 |
| @effected/workspaces | dependency | updated | ^0.39.1 | ^0.40.0 |
| @effected/yaml | dependency | updated | ^0.25.1 | ^0.26.0 |
| effect | dependency | updated | ^4.0.6 | ^4.0.7 |

[#275][#275]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#275]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/275

## 2.2.0

### Breaking Changes

- The `upgrade` command's `--json` flag is replaced by `--format auto|json` (default `auto`). Scripts that passed `--json` must pass `--format json` instead; `--json` is now an unknown flag and exits 64. The JSON document itself is unchanged.

### Bug Fixes

- Count messages in `upgrade` now agree with the count ("1 change", "2 changes") instead of printing "change(s)".
- The interactive `upgrade` table measures package names, ranges and annotations in terminal columns, so rows containing wide characters or emoji line up and are never split.
- Config-file selection, patch discovery and pending-changeset reads skip dotfiles, ignore a directory named like a patch, and list candidates in sorted order on every filesystem.

### Refactoring

- Error messages from config loading, registry resolution, catalog freezing and patch directives no longer start with the error's class name (`NotFound: …` rather than `PlatformError: NotFound: …`). [#270][#270]

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/cli | dependency | updated | ^0.22.2 | ^0.23.0 |
| @effected/env | dependency | updated | ^0.5.0 | ^0.6.0 |
| @effected/glob | dependency | updated | ^0.14.0 | ^0.15.0 |
| @effected/npm | dependency | updated | ^0.27.0 | ^0.27.1 |
| @effected/walker | dependency | updated | ^0.20.1 | ^0.21.0 |
| @effected/workspaces | dependency | updated | ^0.39.0 | ^0.39.1 |
| oxc-parser | dependency | updated | ^0.155.0 | ^0.156.0 |

[#270][#270]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#270]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/270

## 2.1.7

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/cli | dependency | updated | ^0.22.1 | ^0.22.2 |
| @effected/npm | dependency | updated | ^0.26.2 | ^0.27.0 |
| @effected/walker | dependency | updated | ^0.20.0 | ^0.20.1 |
| @effected/workspaces | dependency | updated | ^0.38.1 | ^0.39.0 |

[#264][#264]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#264]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/264

## 2.1.6

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/cli | dependency | updated | ^0.22.0 | ^0.22.1 |
| @effected/npm | dependency | updated | ^0.26.1 | ^0.26.2 |
| @effected/semver | dependency | updated | ^0.17.0 | ^0.18.0 |
| @effected/walker | dependency | updated | ^0.19.0 | ^0.20.0 |
| @effected/workspaces | dependency | updated | ^0.38.0 | ^0.38.1 |
| @effected/yaml | dependency | updated | ^0.25.0 | ^0.25.1 |

[#262][#262]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#262]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/262

## 2.1.5

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/cli | dependency | updated | ^0.20.0 | ^0.22.0 |
| @effected/npm | dependency | updated | ^0.25.0 | ^0.26.1 |
| @effected/semver | dependency | updated | ^0.15.0 | ^0.17.0 |
| @effected/workspaces | dependency | updated | ^0.36.1 | ^0.38.0 |
| @effected/yaml | dependency | updated | ^0.23.0 | ^0.25.0 |

[#259][#259]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#259]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/259

## 2.1.4

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | ^4.0.5 | ^4.0.6 |
| @effected/cli | dependency | updated | ^0.19.0 | ^0.20.0 |
| @effected/env | dependency | updated | ^0.4.0 | ^0.5.0 |
| @effected/glob | dependency | updated | ^0.13.0 | ^0.14.0 |
| @effected/npm | dependency | updated | ^0.23.0 | ^0.25.0 |
| @effected/semver | dependency | updated | ^0.14.0 | ^0.15.0 |
| @effected/walker | dependency | updated | ^0.18.0 | ^0.19.0 |
| @effected/workspaces | dependency | updated | ^0.35.0 | ^0.36.1 |
| @effected/yaml | dependency | updated | ^0.22.0 | ^0.23.0 |
| effect | dependency | updated | ^4.0.5 | ^4.0.6 |

[#254][#254]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#254]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/254

## 2.1.3

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | ^4.0.4 | ^4.0.5 |
| @effected/cli | dependency | updated | ^0.18.0 | ^0.19.0 |
| @effected/env | dependency | updated | ^0.3.0 | ^0.4.0 |
| @effected/glob | dependency | updated | ^0.12.0 | ^0.13.0 |
| @effected/npm | dependency | updated | ^0.22.0 | ^0.23.0 |
| @effected/semver | dependency | updated | ^0.13.0 | ^0.14.0 |
| @effected/walker | dependency | updated | ^0.17.0 | ^0.18.0 |
| @effected/workspaces | dependency | updated | ^0.34.0 | ^0.35.0 |
| @effected/yaml | dependency | updated | ^0.21.0 | ^0.22.0 |
| effect | dependency | updated | ^4.0.4 | ^4.0.5 |
| oxc-parser | dependency | updated | ^0.154.0 | ^0.155.0 |
| react | dependency | updated | ^19.3.0 | ^19.3.1 |

[#248][#248]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#248]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/248

## 2.1.2

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | ^4.0.3 | ^4.0.4 |
| @effected/cli | dependency | updated | ^0.17.0 | ^0.18.0 |
| @effected/env | dependency | updated | ^0.2.0 | ^0.3.0 |
| @effected/glob | dependency | updated | ^0.11.0 | ^0.12.0 |
| @effected/npm | dependency | updated | ^0.21.0 | ^0.22.0 |
| @effected/semver | dependency | updated | ^0.12.0 | ^0.13.0 |
| @effected/walker | dependency | updated | ^0.16.0 | ^0.17.0 |
| @effected/workspaces | dependency | updated | ^0.33.0 | ^0.34.0 |
| @effected/yaml | dependency | updated | ^0.20.0 | ^0.21.0 |
| effect | dependency | updated | ^4.0.3 | ^4.0.4 |
| oxc-parser | dependency | updated | ^0.153.0 | ^0.154.0 |

[#245][#245]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#245]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/245

## 2.1.1

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | 4.0.2 | ^4.0.3 |
| @effected/cli | dependency | updated | ^0.16.2 | ^0.17.0 |
| @effected/env | dependency | updated | ^0.1.2 | ^0.2.0 |
| @effected/glob | dependency | updated | ^0.10.1 | ^0.11.0 |
| @effected/npm | dependency | updated | ^0.20.1 | ^0.21.0 |
| @effected/semver | dependency | updated | ^0.11.1 | ^0.12.0 |
| @effected/walker | dependency | updated | ^0.15.1 | ^0.16.0 |
| @effected/workspaces | dependency | updated | ^0.32.1 | ^0.33.0 |
| @effected/yaml | dependency | updated | ^0.19.2 | ^0.20.0 |
| effect | dependency | updated | 4.0.2 | ^4.0.3 |

[#239][#239]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#239]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/239

## 2.1.0

### Features

#### `overridesFromCatalogs`

- A build-time directive beside `overrides` that pins every member of a catalog to its exact catalog version across the whole consumer graph. For each member on a simple range it emits `"<name>@^X.0.0": "X.Y.Z"` (`^0.Y.0` on a 0.x line, `~0.0.0` on a 0.0.x one), so direct, transitive and peer requests on that release line all resolve to the one version the family was built against, while a tool on another line keeps its own copy. `exclude` drops members that ride the catalog without belonging to the family, `scope: "any"` emits bare selectors, prerelease and compound-range members are skipped rather than widened, and an authored `overrides` entry wins on a selector clash. Resolved in `freeze`, so the pnpmfile, `export` and `preview` all carry the result.

```ts
PnpmConfigPlugin({
	catalogs: { effect: { packages: { effect: "^4.0.3", "@effect/vitest": "^4.0.3" } } },
	overridesFromCatalogs: { catalog: "effect" },
	// → overrides: { "effect@^4.0.0": "4.0.3", "@effect/vitest@^4.0.0": "4.0.3" }
});
```

- A catalog range alone cannot give this guarantee: a caret admits a newer member, and a catalog never reaches a dependency's own dependencies. A family whose satellites publish before its core now fails loudly at resolve time instead of pairing the new satellites with the old core and dying at import. [#237][#237]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#237]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/237

## 2.0.4

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | ^4.0.2 | 4.0.2 |
| @effected/cli | dependency | updated | ^0.16.1 | ^0.16.2 |
| @effected/env | dependency | updated | ^0.1.1 | ^0.1.2 |
| @effected/glob | dependency | updated | ^0.10.0 | ^0.10.1 |
| @effected/npm | dependency | updated | ^0.20.0 | ^0.20.1 |
| @effected/semver | dependency | updated | ^0.11.0 | ^0.11.1 |
| @effected/walker | dependency | updated | ^0.15.0 | ^0.15.1 |
| @effected/workspaces | dependency | updated | ^0.32.0 | ^0.32.1 |
| @effected/yaml | dependency | updated | ^0.19.1 | ^0.19.2 |
| effect | dependency | updated | ^4.0.2 | 4.0.2 |

[#235][#235]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#235]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/235

## 2.0.3

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/cli | dependency | updated | ^0.15.0 | ^0.16.1 |
| @effected/env | dependency | updated | ^0.1.0 | ^0.1.1 |

[#232][#232]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#232]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/232

## 2.0.2

### Bug Fixes

- `upgrade`: pressing Esc on the interactive table now closes it with "cancelled; nothing written" and exits 0 instead of 130, so `pnpm run` wrappers no longer report backing out as a failure. Ctrl-C still exits 130.
- Line-oriented CLI output (diff rows, upgrade summary table rows and `upgrade --check` drift rows) no longer wraps at any terminal width. Piped, agent and CI output is unchanged.
- `preview`: over-wide explorer rows are truncated to the terminal width instead of wrapping, so a row's name is no longer hidden and the screen no longer overflows its height. The legend no longer wraps.
- `preview` no longer prints Node's `MaxListenersExceededWarning` into the terminal while the explorer is drawn. [#227][#227]

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/cli | dependency | updated | ^0.14.0 | ^0.15.0 |
| ink | dependency | updated | ^7.1.1 | ^8.0.0 |

[#227][#227]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#227]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/227

## 2.0.1

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | ^4.0.0 | ^4.0.2 |
| @effected/cli | dependency | updated | ^0.11.0 | ^0.14.0 |
| @effected/workspaces | dependency | updated | ^0.31.0 | ^0.32.0 |
| @effected/yaml | dependency | updated | ^0.19.0 | ^0.19.1 |
| effect | dependency | updated | ^4.0.0 | ^4.0.2 |
| oxc-parser | dependency | updated | ^0.152.0 | ^0.153.0 |

[#225][#225]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#225]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/225

## 2.0.0

### Breaking Changes

- The `rolldown-pnpm-config` CLI now runs on the `@effected/cli` kit. Output and exit codes follow a new, documented contract, and a few things scripts could notice have changed.

- Usage errors (an unknown flag, `--json` without `--check`, `--yes` or `--dry-run`, or two audience flags) now exit `64` instead of `1`.

- Quitting the interactive upgrade table with Esc or Ctrl-C now exits `130` instead of `0`. Nothing is written, as before.

- Failure reports are drawn as `✗ <message>`, without the error class name.

- The `Exported to …` and `Applied N change(s).` success lines now carry a status glyph.

- The `(unmanaged)` diff tag now always shows.

- Warnings moved from stdout to stderr: the unresolvable-package warning (under `--preview`, the non-interactive fallback and after the interactive table) and the `--yes` interop-conflict list. Capturing stdout alone, as in `upgrade --preview > out.txt`, no longer includes them.

#### Migration

- Scripts that treated any non-zero exit from a bad invocation as `1` should treat `64` as a usage error.
- Scripts that treated a quit of the interactive table as success should treat `130` as a user quit.
- `upgrade --check` drift still exits `1`, and the `--json` document contract is unchanged.
- Anything that matched on error class names or the exact text of success lines should be updated.
- Scripts that read the unresolvable-package or interop-conflict warnings from stdout should read stderr instead.

### Features

#### Audience-aware output

- Every command accepts `--audience human|agent|ci`, with the shorthands `--human`, `--agent` and `--ci`.
- The `ROLLDOWN_PNPM_CONFIG_AUDIENCE` and `ROLLDOWN_PNPM_CONFIG_LOG_LEVEL` environment variables set the audience and log level.
- Agent and CI output is plain and escape-free. Under GitHub Actions the output is formatted for the Actions log.

#### Interactive improvements

- The upgrade table scrolls to fit the terminal and supports vim keys (`h`, `j`, `k`, `l`).
- A live progress line shows while versions resolve.
- The preview explorer scrolls long views.

#### Help

- Flag and argument descriptions now appear in `--help`.
- Help shown after a usage error goes to stderr.

### Bug Fixes

- `upgrade --check --json` and `upgrade --yes --json` now emit the JSON document even when no config file is found. Previously stdout was empty. [#219][#219]

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| ink-tab | dependency | removed | ^5.2.0 | — |
| std-env | dependency | removed | ^4.3.0 | — |
| @effected/cli | dependency | added | — | ^0.11.0 |
| @effected/env | dependency | added | — | ^0.1.0 |
| @effected/glob | dependency | added | — | ^0.10.0 |
| @effected/walker | dependency | added | — | ^0.15.0 |

[#219][#219]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#219]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/219

## 1.0.11

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | 4.0.0-rc.118 | ^4.0.0 |
| @effected/npm | dependency | updated | ^0.19.0 | ^0.20.0 |
| @effected/semver | dependency | updated | ^0.10.1 | ^0.11.0 |
| @effected/workspaces | dependency | updated | ^0.30.3 | ^0.31.0 |
| @effected/yaml | dependency | updated | ^0.18.0 | ^0.19.0 |
| effect | dependency | updated | 4.0.0-rc.118 | ^4.0.0 |
| std-env | dependency | updated | ^4.2.0 | ^4.3.0 |

[#217][#217]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#217]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/217

## 1.0.10

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/workspaces | dependency | updated | ^0.30.2 | ^0.30.3 |

[#214][#214]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#214]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/214

## 1.0.9

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/workspaces | dependency | updated | ^0.30.1 | ^0.30.2 |
| oxc-parser | dependency | updated | ^0.151.0 | ^0.152.0 |

[#210][#210]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#210]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/210

## 1.0.8

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | 4.0.0-rc.117 | 4.0.0-rc.118 |
| @effected/npm | dependency | updated | ^0.17.0 | ^0.19.0 |
| @effected/semver | dependency | updated | ^0.9.0 | ^0.10.1 |
| @effected/workspaces | dependency | updated | ^0.28.0 | ^0.30.1 |
| @effected/yaml | dependency | updated | ^0.17.0 | ^0.18.0 |
| effect | dependency | updated | 4.0.0-rc.117 | 4.0.0-rc.118 |

[#204][#204]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#204]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/204

## 1.0.7

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/npm | dependency | updated | ^0.16.0 | ^0.17.0 |
| @effected/workspaces | dependency | updated | ^0.26.0 | ^0.28.0 |

[#200][#200]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#200]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/200

## 1.0.6

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/workspaces | dependency | updated | ^0.25.0 | ^0.26.0 |

[#195][#195]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#195]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/195

## 1.0.5

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | 4.0.0-rc.116 | 4.0.0-rc.117 |
| @effected/npm | dependency | updated | ^0.15.0 | ^0.16.0 |
| @effected/semver | dependency | updated | ^0.8.0 | ^0.9.0 |
| @effected/workspaces | dependency | updated | ^0.24.1 | ^0.25.0 |
| @effected/yaml | dependency | updated | ^0.16.0 | ^0.17.0 |
| effect | dependency | updated | 4.0.0-rc.116 | 4.0.0-rc.117 |

[#191][#191]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#191]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/191

## 1.0.4

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/workspaces | dependency | updated | ^0.24.0 | ^0.24.1 |

[#188][#188]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#188]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/188

## 1.0.3

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/workspaces | dependency | updated | ^0.23.0 | ^0.24.0 |
| oxc-parser | dependency | updated | ^0.150.0 | ^0.151.0 |

[#185][#185]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#185]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/185

## 1.0.2

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | 4.0.0-rc.115 | 4.0.0-rc.116 |
| @effected/npm | dependency | updated | ^0.14.2 | ^0.15.0 |
| @effected/semver | dependency | updated | ^0.7.1 | ^0.8.0 |
| @effected/workspaces | dependency | updated | ^0.22.1 | ^0.23.0 |
| @effected/yaml | dependency | updated | ^0.15.2 | ^0.16.0 |
| effect | dependency | updated | 4.0.0-rc.115 | 4.0.0-rc.116 |

[#181][#181]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#181]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/181

## 1.0.1

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/npm | dependency | updated | ^0.14.1 | ^0.14.2 |

[#178][#178]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#178]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/178

## 1.0.0

### Breaking Changes

- The `upgrade` CLI is now considered stable. This release bundles a correctness fix, a startup/runtime performance pass, and the removal of dead internal surface — together enough to warrant a major version.

#### Removed internal exports

- A handful of `@internal`-tagged symbols that were nonetheless reachable from the module graph have been deleted. If you imported any of these directly (unsupported, but possible), the import will now fail:

- `reentryCandidates` and `capVersions` — the old interactive re-entry loop, superseded by the live interop table

- `InteropResult.peerDepsOf` and `InteropSummary.adjustments`

- The `hyperlinks` terminal-capability flag (nothing rendered links, so it did nothing)

- The `std-osc8` dependency was dropped along with it.

- `validateEdits` and `rangeIsSatisfiable` are now synchronous — `rangeIsSatisfiable` returns `boolean` instead of an `Effect`/promise. Any direct caller awaiting these will need to drop the `await`.

### Bug Fixes

- `upgrade` misparsed `pnpm view ... --json` and `pnpm config get` output whenever pnpm printed its own `packageManager`-mismatch banner (`[WARN] This project is configured to use X of pnpm. Your current pnpm is Y`) ahead of the real output on stdout. Every registry package then looked like an unresolvable typo, and a stray banner line could corrupt the resolved `minimumReleaseAgeExclude` list. pnpm's notice lines are now stripped before parsing.

### Performance

- Ink and React are only loaded on the interactive upgrade path — `--yes`, `--check`, `--json`, and `--preview` no longer pay the interactive UI's startup cost
- Under a release-age gate, the per-package `versions` and `time` lookups now run concurrently instead of sequentially
- Workspace manifests are enumerated once per run instead of twice
- `export` runs patch discovery once instead of repeating it

### Refactoring

- Internal cleanup: consolidated semver helpers, config loading, and AST handling into shared modules; adopted Effect-native idioms throughout the CLI (`SemVer.parseResult`, `Predicate.isObject`, `Effect.promise`, `Effect.orElseSucceed`, `Yaml.parseResult`). No user-visible change.

- The runtime's `securityMin` divergence message is now field-agnostic — it reads "Lowers a managed security minimum from X to Y" instead of release-age-specific wording. Behavior is unchanged; only the phrasing. [#176][#176]

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#176]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/176

## 0.8.1

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/npm | dependency | updated | ^0.14.0 | ^0.14.1 |
| @effected/semver | dependency | updated | ^0.7.0 | ^0.7.1 |
| @effected/workspaces | dependency | updated | ^0.22.0 | ^0.22.1 |
| @effected/yaml | dependency | updated | ^0.15.1 | ^0.15.2 |

[#173][#173]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#173]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/173

## 0.8.0

### Bug Fixes

- pnpm v12 peer issues

### Thanks

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

## 0.7.17

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| oxc-parser | dependency | updated | ^0.149.0 | ^0.150.0 |

[#162][#162]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#162]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/162

## 0.7.16

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/workspaces | dependency | updated | ^0.21.1 | ^0.22.0 |

[#157][#157]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#157]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/157

## 0.7.15

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/workspaces | dependency | updated | ^0.21.0 | ^0.21.1 |
| @effected/yaml | dependency | updated | ^0.15.0 | ^0.15.1 |

[#155][#155]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#155]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/155

## 0.7.14

### Refactoring

- Port the `upgrade`, `export`, and `preview` CLI commands to the PascalCase `Argument`/`Flag` constructors introduced in Effect 4.0.0-rc.113 (`Argument.File`, `Flag.Boolean`, `Flag.String`). Flag and argument parsing is unchanged. [#153][#153]

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | 4.0.0-rc.112 | 4.0.0-rc.115 |
| @effected/npm | dependency | updated | ^0.13.0 | ^0.14.0 |
| @effected/semver | dependency | updated | ^0.6.0 | ^0.7.0 |
| @effected/workspaces | dependency | updated | ^0.20.3 | ^0.21.0 |
| @effected/yaml | dependency | updated | ^0.14.0 | ^0.15.0 |
| effect | dependency | updated | 4.0.0-rc.112 | 4.0.0-rc.115 |
| react | dependency | updated | ^19.2.8 | ^19.3.0 |

[#153][#153]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#153]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/153

## 0.7.13

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/workspaces | dependency | updated | ^0.20.1 | ^0.20.3 |

[#148][#148]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#148]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/148

## 0.7.12

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/workspaces | dependency | updated | ^0.20.0 | ^0.20.1 |
| @effected/yaml | dependency | updated | ^0.13.0 | ^0.14.0 |
| oxc-parser | dependency | updated | ^0.148.0 | ^0.149.0 |

[#142][#142]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#142]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/142

## 0.7.11

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effect/platform-node | dependency | updated | 4.0.0-rc.109 | 4.0.0-rc.112 |
| @effected/npm | dependency | updated | ^0.12.1 | ^0.13.0 |
| @effected/semver | dependency | updated | ^0.5.1 | ^0.6.0 |
| @effected/workspaces | dependency | updated | ^0.19.0 | ^0.20.0 |
| @effected/yaml | dependency | updated | ^0.12.0 | ^0.13.0 |
| effect | dependency | updated | 4.0.0-rc.109 | 4.0.0-rc.112 |

[#139][#139]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#139]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/139

## 0.7.10

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/semver | dependency | updated | ^0.5.0 | ^0.5.1 |
| @effected/workspaces | dependency | updated | ^0.18.3 | ^0.19.0 |

[#136][#136]

[#136][#136]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#136]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/136

## 0.7.9

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| oxc-parser | dependency | updated | ^0.147.0 | ^0.148.0 |

[#131][#131]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#131]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/131

## 0.7.8

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/workspaces | dependency | updated | ^0.18.2 | ^0.18.3 |

[#117][#117]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#117]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/117

## 0.7.7

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/npm | dependency | updated | ^0.12.0 | ^0.12.1 |

[#113][#113]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#113]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/113

## 0.7.6

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/workspaces | dependency | updated | ^0.18.1 | ^0.18.2 |
| @effected/yaml | dependency | updated | ^0.11.0 | ^0.12.0 |
| oxc-parser | dependency | updated | ^0.146.0 | ^0.147.0 |

[#110][#110]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#110]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/110

## 0.7.5

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/workspaces | dependency | updated | ^0.18.0 | ^0.18.1 |

[#103][#103]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#103]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/103

## 0.7.4

### Dependencies

| Dependency | Type | Action | From | To |
| --- | --- | --- | --- | --- |
| @effected/npm | dependency | updated | ^0.11.1 | ^0.12.0 |

[#101][#101]

### Thanks

Thanks to [@spencerbeggs](https://github.com/apps/spencerbeggs) for their contributions!

[#101]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/101

## 0.7.3

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effected/workspaces | dependency | updated | ^0.17.2 | ^0.18.0 | [#99][#99] Thanks [@spencerbeggs](https://github.com/apps/spencerbeggs)! |

[#99]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/99

## 0.7.2

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effected/workspaces | dependency | updated | ^0.17.1 | ^0.17.2 |  |
  | @effected/yaml | dependency | updated | ^0.10.0 | ^0.11.0 | [#97][#97] Thanks [@spencerbeggs](https://github.com/apps/spencerbeggs)! |

[#97]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/97

## 0.7.1

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effected/workspaces | dependency | updated | ^0.17.0 | ^0.17.1 | [#93][#93] Thanks [@spencerbeggs](https://github.com/apps/spencerbeggs)! |

[#93]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/93

## 0.7.0

### Features

- Add workspace-sourced catalog entries. Catalog packages can now declare
  `source: "workspace"` to resolve their version from the local next release
  (package manifests plus pending changesets) instead of the registry.
  Workspace-sourced entries are exempt from the `upgrade` command's
  release-age gate and take their sole resolved candidate automatically on
  every non-interactive path (`--yes`, `--preview`, `--check`, and the CI
  table fallback).

  Add `upgrade --check`: a pure drift gate that resolves exactly as `--yes`
  would, never writes, and exits `0` when every catalog entry is in sync or
  `1` when anything would have been rewritten — for release validation
  pipelines. Each drift row is annotated with the entry's version source
  (`(workspace)` or `(registry)`), and a resolution failure is labeled
  distinctly from drift. Builds never write: the CLI owns all source
  rewriting.

  Add `upgrade --json` for the non-interactive modes (`--check`, `--yes`,
  `--dry-run`): stdout carries exactly one single-line JSON document —
  `{"command":"check","inSync":...,"drift":[...]}` or
  `{"command":"upgrade","applied":...,"changed":[...]}` with
  `{catalog, pkg, from, to?, source}` rows — and all human-facing text moves
  to stderr, so bash consumers (a GitHub Action) can capture stdout and feed
  it straight to `jq`. A resolution failure still emits a document with the
  non-zero exit; combining `--json` with the interactive path or `--preview`
  fails fast.

### Bug Fixes

- Fix `normalizeCatalogs` so it no longer throws when the catalogs map
  contains non-declaration siblings alongside catalog packages.

  Fix workspace package enumeration to follow the `packages:` globs declared
  in the workspace's own `pnpm-workspace.yaml` (via `@effected/workspaces`),
  including exclusion patterns, instead of a hardcoded `packages/*` walk —
  repos using `libs/*` or nested layouts previously got silently wrong or
  empty enumeration for workspace-sourced entries. [#91][#91]

### Minor Changes

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#91]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/91

## 0.6.3

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effected/npm | dependency | updated | ^0.11.0 | ^0.11.1 |  |
  | rolldown | peerDependency | updated | 1.2.4 | 1.2.5 | [#86][#86] Thanks [@spencerbeggs](https://github.com/apps/spencerbeggs)! |

[#86]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/86

## 0.6.2

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effected/npm | dependency | updated | ^0.10.0 | ^0.11.0 |  |
  | oxc-parser | dependency | updated | ^0.144.0 | ^0.146.0 | [#83][#83] Thanks [@spencerbeggs](https://github.com/apps/spencerbeggs)! |

[#83]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/83

## 0.6.1

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effect/platform-node | dependency | updated | 4.0.0-beta.107 | 4.0.0-rc.109 |  |
  | @effected/npm | dependency | updated | ^0.9.0 | ^0.10.0 |  |
  | @effected/semver | dependency | updated | ^0.4.0 | ^0.5.0 |  |
  | @effected/yaml | dependency | updated | ^0.8.0 | ^0.10.0 |  |
  | effect | dependency | updated | 4.0.0-beta.107 | 4.0.0-rc.109 | Thanks [@spencerbeggs](https://github.com/spencerbeggs)! |

## 0.6.0

### Breaking Changes

- ### Legacy camelCase peers-catalog alias removed
  `normalizeCatalogs` now emits a peers catalog only under the colon-delimited name `<name>:peers`. The legacy camelCase alias `<name>Peers` — previously emitted alongside it for backward compatibility — is no longer generated.

  If a consuming repo's `pnpm-workspace.yaml` or manifests still reference `catalog:<name>Peers`, update those references to `catalog:<name>:peers`:
  ```yaml
  # before
  dependencies:
    react: "catalog:silkPeers"

  # after
  dependencies:
    react: "catalog:silk:peers"
  ```
  Any dependency still pinned to the camelCase catalog name will fail to resolve once this version is installed. [#78][#78]

### Minor Changes

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#78]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/78

## 0.5.10

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | rolldown | peerDependency | updated | 1.2.3 | 1.2.4 | [#74][#74] Thanks [@spencerbeggs](https://github.com/apps/spencerbeggs)! |

[#74]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/74

## 0.5.9

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effected/yaml | dependency | updated | ^0.7.0 | ^0.8.0 | [#71][#71] Thanks [@spencerbeggs](https://github.com/apps/spencerbeggs)! |

[#71]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/71

## 0.5.8

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effect/platform-node | dependency | updated | 4.0.0-beta.101 | 4.0.0-beta.107 |  |
  | @effected/npm | dependency | updated | ^0.8.1 | ^0.9.0 |  |
  | @effected/semver | dependency | updated | ^0.3.1 | ^0.4.0 |  |
  | @effected/yaml | dependency | updated | ^0.6.1 | ^0.7.0 |  |
  | effect | dependency | updated | 4.0.0-beta.101 | 4.0.0-beta.107 |  |
  | oxc-parser | dependency | updated | ^0.143.0 | ^0.144.0 |  |
  | rolldown | peerDependency | updated | 1.2.1 | 1.2.3 | [#66][#66] Thanks [@spencerbeggs](https://github.com/apps/spencerbeggs)! |

[#66]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/66

## 0.5.7

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effected/npm | dependency | updated | ^0.6.0 | ^0.8.1 |  |
  | @effected/semver | dependency | updated | ^0.2.1 | ^0.3.1 |  |
  | @effected/yaml | dependency | updated | ^0.6.0 | ^0.6.1 |  |
  | oxc-parser | dependency | updated | ^0.142.0 | ^0.143.0 | [#62][#62] Thanks [@spencerbeggs](https://github.com/apps/spencerbeggs)! |

[#62]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/62

## 0.5.6

### Bug Fixes

- More accurate type exports

### Documentation

- Adds tsdown example

### Patch Changes

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

## 0.5.5

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | oxc-parser | dependency | updated | ^0.141.0 | ^0.142.0 | [#58][#58] Thanks [@spencerbeggs](https://github.com/apps/spencerbeggs)! |

[#58]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/58

## 0.5.4

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effected/npm | dependency | updated | ^0.4.0 | ^0.6.0 |  |
  | react | dependency | updated | ^19.2.7 | ^19.2.8 | [#55][#55] Thanks [@spencerbeggs](https://github.com/apps/spencerbeggs)! |

[#55]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/55

## 0.5.3

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effected/npm | dependency | updated | ^0.3.1 | ^0.4.0 |  |
  | @effected/yaml | dependency | updated | ^0.5.1 | ^0.6.0 | [#53][#53] Thanks [@spencerbeggs](https://github.com/apps/spencerbeggs)! |

[#53]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/53

## 0.5.2

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effect/platform-node | dependency | updated | 4.0.0-beta.99 | 4.0.0-beta.101 |  |
  | @effected/npm | dependency | updated | ^0.3.0 | ^0.3.1 |  |
  | @effected/semver | dependency | updated | ^0.2.0 | ^0.2.1 |  |
  | @effected/yaml | dependency | updated | ^0.5.0 | ^0.5.1 |  |
  | effect | dependency | updated | 4.0.0-beta.99 | 4.0.0-beta.101 | [#51][#51] Thanks [@spencerbeggs](https://github.com/apps/spencerbeggs)! |

[#51]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/51

## 0.5.1

### Refactoring

- The upgrade CLI's release-age gate now comes from `@effected/npm`'s `ReleaseAgeGate` instead of an internal copy, so one implementation serves every consumer. Behavior is unchanged: strictest age wins, exclude patterns keep pnpm's `@pnpm/matcher` (`*` crosses `/`) semantics, and too-young or timestamp-less versions are dropped. The two config readers (`readConfigReleaseAge`, `parsePnpmGate`) stay local and feed their partial gates into `ReleaseAgeGate.combine`.

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | :-- | :-- | :-- | :-- | :-- | --- |
  | @effected/npm | dependency | added | — | ^0.3.0 | [#46][#46] Thanks [@spencerbeggs](https://github.com/spencerbeggs)! |

[#46]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/46

## 0.5.0

### Features

- ### Colon-delimited peer catalogs
  Materialized peer catalogs are now emitted under `<name>:peers` (colon-delimited, preferred) in addition to the legacy `<name>Peers` (camelCase). Both point at the same map during this transition; the camelCase form will be removed in a later release.
  ### `peerDependencyRules.allowedVersionsFromCatalogs`
  New authoring directive that derives version-qualified `peerDependencyRules.allowedVersions` rules from a catalog, resolved and baked in at build time — so it applies via both the pnpmfile and `export`. This replaces an external generator script consumers previously had to run by hand.
  ```ts
  PnpmConfigPlugin({
  	catalogs: {
  		effect: {
  			packages: {
  				effect: { range: "4.0.0-beta.99", peer: "4.0.0-beta.99", strategy: "lock" },
  				"@effect/platform-node": { range: "4.0.0-beta.99", peer: "4.0.0-beta.99", strategy: "lock" },
  			},
  		},
  	},
  	peerDependencyRules: {
  		allowedVersionsFromCatalogs: { catalog: "effect", peer: "effect", prefix: "^" },
  	},
  });
  ```
  For each exactly-pinned entry in the catalog, this emits a rule of the form `"<name>@<pin>><peer>"` valued at the peer's own catalog version (optionally re-prefixed via `prefix`), so a satellite package pinned against a fast-moving prerelease line stops warning about an unmet peer — without masking a genuinely unmet range on a different version line. A manually authored `allowedVersions` entry always wins over a derived one on a key clash.
  ### `preview` command improvements
  - Added a color legend explaining the `merge`/`overwrite`/`warn`/`error` annotations.
  - The Simulated tab now renders the calculated fresh-consumer config as a plain annotated listing (per-field `merge`/`overwrite` plus `· warn`/`· error` markers) instead of a diff; unmanaged lines get a distinct gray, and the redundant `(unmanaged)` tag is dropped when color is enabled.
  - Enter now exits the preview, in addition to the existing exit key.

  ### `upgrade` interactive table improvements
  - The table now shows every discovered catalog row, including up-to-date rows as non-selectable context — the cursor starts on the first actionable row.
  - A new `minor` upgrade tier surfaces intermediate versions for 0.x packages (e.g. `0.50.0` between a `^0.49.0` caret and the next major).
  - For interop catalogs, the peer column shows a live group-derived floor and flags conflicting picks with `⚠`; long conflict annotations are truncated to fit.

  ### Interop write path honors picks directly
  The interactive walk now applies the user's final version picks and the live-derived peer floors directly and reports any remaining conflicts, rather than running a post-walk auto-downgrade/re-prompt loop. `--yes` and CI behavior are unchanged — they still auto-reconcile.

### Bug Fixes

- The interactive Ink runners (`preview` and `upgrade`) no longer hang the Effect fiber when the renderer crashes. A rejected `waitUntilExit()` now resumes with a defect so the fiber fails cleanly instead of suspending forever. [#42][#42]

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effected/semver | dependency | updated | ^0.1.0 | ^0.2.0 |  |
  | @effected/yaml | dependency | updated | ^0.3.1 | ^0.5.0 | [#42][#42] Thanks [@spencerbeggs](https://github.com/spencerbeggs)! |

### Patch Changes

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#42]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/42

## 0.4.1

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effected/yaml | dependency | updated | ^0.3.0 | ^0.3.1 | Thanks [@spencerbeggs](https://github.com/spencerbeggs)! |

## 0.4.0

### Features

- Migrated the runtime dependency stack from Effect v3 to Effect v4 (`effect` and `@effect/platform-node` now resolve via `catalog:effect`). The entire v3 satellite closure — `@effect/cli`, `@effect/cluster`, `@effect/experimental`, `@effect/platform`, `@effect/printer`, `@effect/printer-ansi`, `@effect/rpc`, `@effect/sql`, `@effect/typeclass`, `@effect/workflow` — is no longer part of the published dependency tree, since v4 folds that functionality into `effect` itself and `@effect/platform-node` v4 peers only on `effect`. Consumers get a substantially smaller dependency tree on install.
- Replaced `yaml` with `@effected/yaml` and `semver-effect` with `@effected/semver` — drop-in replacements for the surface this package uses.

### Bug Fixes

- Fixed an `ae-wrong-input-file-type` API Extractor diagnostic by making `virtual.d.ts` self-contained — the `PnpmHooks`/`PnpmConfig` shape is now inlined instead of imported from the package's own runtime types, which previously pulled a raw `.ts` file into the declaration-file analysis pass [#35][#35]

### Refactoring

- CLI command parsing was ported from the now-unmaintained `@effect/cli` to `effect/unstable/cli`, and process spawning moved to `effect/unstable/process`. Commands, flags, and output are unchanged — this is an internal migration only.

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | @effect/cli | dependency | removed | catalog:silk | — |  |
  | @effect/cluster | dependency | removed | catalog:silk | — |  |
  | @effect/experimental | dependency | removed | catalog:silk | — |  |
  | @effect/platform | dependency | removed | catalog:silk | — |  |
  | @effect/printer | dependency | removed | catalog:silk | — |  |
  | @effect/printer-ansi | dependency | removed | catalog:silk | — |  |
  | @effect/rpc | dependency | removed | catalog:silk | — |  |
  | @effect/sql | dependency | removed | catalog:silk | — |  |
  | @effect/typeclass | dependency | removed | catalog:silk | — |  |
  | @effect/workflow | dependency | removed | catalog:silk | — |  |
  | semver-effect | dependency | removed | ^0.3.1 | — |  |
  | yaml | dependency | removed | ^2.9.0 | — |  |
  | @effect/platform-node | dependency | updated | catalog:silk | catalog:effect |  |
  | effect | dependency | updated | catalog:silk | catalog:effect |  |
  | @effected/semver | dependency | added | — | ^0.1.0 |  |
  | @effected/yaml | dependency | added | — | ^0.1.0 | [#35][#35] Thanks [@spencerbeggs](https://github.com/spencerbeggs)! |

### Patch Changes

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#35]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/35

## 0.3.0

### Features

- ### Prerelease catalog entries can upgrade again
  A catalog entry pinned to a prerelease line (for example `^3.0.0-next.8`) is no longer frozen forever. `upgrade` now offers newer prereleases on the same named track (`next.9`, `next.10`, ...) alongside the eventual stable release, so you can advance a prerelease pin without hand-editing the config. Entries on a stable range are unaffected — they never see a prerelease candidate.
  ### Interactive upgrade table
  The interactive walk is now a single table showing every catalog package at once, grouped by catalog, modelled on `pnpm up -i`. Each row is a radio group over that package's available versions with the current value preselected: `↑↓` moves between rows, `←→` selects within a row, `⏎` applies, `Esc` cancels. Up-to-date rows are hidden by default — pass `--full` to see every package, including ones with nothing to change. Because every row defaults to "keep" and there's no select-all, running the table and doing nothing is always a no-op, and a major version bump is only applied by deliberately selecting it. The confirmation summary mirrors the same table, colored to show what changed.
  ### Upgrade validation against the registry
  Before writing any range or peer, `upgrade` now checks that at least one published version actually satisfies it — satisfiability, not exact-version existence, so a `lock-minor` floor like `^3.4.0` still passes when only `3.4.1` shipped. Rejection is atomic per package: if either half of a package's range/peer pair fails validation, both are dropped rather than writing a bumped range next to a stale peer. In interactive mode a rejected change is dropped and reported in the summary so the rest of your upgrade still applies; `--yes` fails the run entirely (writing nothing) if any change would be unsatisfiable or if a peer strategy is incompatible with a pinned prerelease, since an unattended CI run has no chance to notice and fix a warning. [#32][#32]

### Bug Fixes

- ### Prerelease peers no longer rewrite to an unpublished version
  `upgrade` no longer rewrites a `peer` range on a prerelease-pinned catalog entry to a version that was never published. A `strategy: "lock"` entry pinned to `^3.0.0-next.8` previously had its peer rewritten to `^3.0.0` on every run — even when you explicitly chose *keep* — because the derivation reconstructed the version from its parsed parts and silently dropped the prerelease tag. The derived peer now reuses the pinned version verbatim, so prerelease and build identifiers survive.

  `lock-minor` on a prerelease pin (where flooring the patch would exclude the very version being catalogued) now degrades to a `lock`-style pin instead and surfaces a warning that the strategy is incompatible with the pinned line, rather than silently writing an unsatisfiable range.
  ### Unresolvable catalog packages are now surfaced instead of hidden
  A package name the registry can't resolve — a typo, a 404, an auth failure — used to be swallowed to an empty version list, silently counted as "up to date," and hidden from the upgrade table entirely. `upgrade` now reports it explicitly (`Could not resolve N package(s) from the registry — check the name(s) for typos, or your registry auth`) so a bad name doesn't go unnoticed.
  ### `--dry-run` now matches what an apply would do
  `--dry-run` runs the identical interactive flow — resolve, plan, validate, and the full radio-group table — and skips only the write. It previously short-circuited before the table and showed auto-picked defaults you never chose, skipping the same reconcile step a real run performs, so the "preview" didn't reflect what applying would actually do. `--dry-run` also now composes correctly with `--yes`: `--yes --dry-run` previously wrote the file anyway.

### Minor Changes

Thanks to [@spencerbeggs](https://github.com/spencerbeggs) for their contributions!

[#32]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/32

## 0.2.2

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | rolldown | peerDependency | updated | ^1.0.0 | ^1.1.0 | Thanks [@spencerbeggs](https://github.com/spencerbeggs)! |

## 0.2.1

### Bug Fixes

- Declared the full `effect` v3 peer closure of `@effect/platform-node` and `@effect/cli` as regular dependencies (`@effect/cluster`, `@effect/experimental`, `@effect/printer`, `@effect/printer-ansi`, `@effect/rpc`, `@effect/sql`, `@effect/typeclass`, `@effect/workflow`) instead of relying on pnpm's `autoInstallPeers` to resolve them from the consumer's workspace. Previously, a consumer with `effect` v4 installed anywhere else in their workspace could poison this package's `effect` v3 peer resolution and crash it at load. No API changes — the dependency tree is now self-contained.

### Dependencies

- | Dependency | Type | Action | From | To |  |
  | --- | --- | --- | --- | --- | --- |
  | oxc-parser | dependency | updated | ^0.137.0 | ^0.138.0 |  |
  | semver-effect | dependency | updated | ^0.2.1 | ^0.3.1 |  |
  | std-osc8 | dependency | updated | ^0.1.0 | ^0.2.0 |  |
  | @effect/cluster | dependency | added | — | ^0.59.0 |  |
  | @effect/experimental | dependency | added | — | ^0.60.0 |  |
  | @effect/printer | dependency | added | — | ^0.49.0 |  |
  | @effect/printer-ansi | dependency | added | — | ^0.49.0 |  |
  | @effect/rpc | dependency | added | — | ^0.75.1 |  |
  | @effect/sql | dependency | added | — | ^0.51.1 |  |
  | @effect/typeclass | dependency | added | — | ^0.40.0 |  |
  | @effect/workflow | dependency | added | — | ^0.18.2 | [#23][#23] Thanks [@spencerbeggs](https://github.com/spencerbeggs)! |

[#23]: https://github.com/spencerbeggs/rolldown-pnpm-config/pull/23

## 0.2.0

### Features

- [`5dcc988`](https://github.com/spencerbeggs/rolldown-pnpm-config/commit/5dcc988974b23b657b5a071baab4a0dddc49d67b) ### Distributed Dependency Patches

Plugin authors can now bundle `.patch` files with their config-dependency plugin and have them applied automatically in every consumer project — no per-consumer `patchedDependencies` registration required.

Place patch files under `public/patches/` in the plugin source tree. At build time, the plugin discovers those files, rewrites each path to `node_modules/.pnpm-config/<name>/patches/<file>.patch` in the consumer's project, and injects the registrations into the shipped pnpmfile via `updateConfig`. Consumers receive the patches on install without any manual configuration.

```ts
// rolldown.config.ts (plugin author)
import { PnpmConfigPlugin } from "rolldown-pnpm-config";

export default PnpmConfigPlugin({
  name: "my-config-plugin",

  // Distribute patches from public/patches/ (auto-detected when the folder exists)
  patchedDependencies: {
    strategy: "rewrite",
  },

  // Control how the local export merges distributed patches with the repo's own
  local: {
    patchedDependencies: {
      strategy: "merge", // default — sibling plugins and repo patches are preserved
    },
    localPatchesDir: "custom-patches/", // override source root (default: public/patches/)
  },
});
```

Ownership is scoped by plugin `name`, so multiple config-dependency plugins and the consuming repo's own `patchedDependencies` coexist without key collisions. `mapChildWins` reconciles local-vs-distributed entries at install time.

### Folder Convention

Two directories establish clear ownership boundaries:

- `public/patches/` — patches to distribute; discovered at build time and bundled into the shipped pnpmfile
- `patches/` — local-only patches; never discovered or distributed

Projects with no `public/patches/` directory are unaffected — build-time discovery is a no-op and the plugin config passes through unchanged.

### Export Warnings

`rolldown-pnpm-config export` now emits stale-entry and key-mismatch diagnostics for `patchedDependencies` to stderr when the local merge state diverges from the distributed set.

### Type Changes

`LocalDirective.strategy` gains `"merge"` and `"rewrite"` as valid values (additive widening, backward compatible).

## 0.1.0

### Breaking Changes

- [`56cc7e3`](https://github.com/spencerbeggs/rolldown-pnpm-config/commit/56cc7e37f92a85e644dea5826db3ef4320a00d75) `PnpmConfigPlugin({...})` now requires a top-level `name` — a string identifying the config, conventionally its package name. A missing `name` fails the build.
- The `createHooks(base, manifest)` runtime export now takes a third argument: `createHooks(base, manifest, name)`.

### Features

- [`56cc7e3`](https://github.com/spencerbeggs/rolldown-pnpm-config/commit/56cc7e37f92a85e644dea5826db3ef4320a00d75) New `rolldown-pnpm-config preview` command: an interactive explorer of how `pnpm-workspace.yaml` would change, with Changes, Full, and Simulated (fresh-consumer) tabs. Falls back to a static colored diff in a non-interactive terminal.
- `rolldown-pnpm-config export --dry-run [--full]` prints a colored, canonical diff without writing (this replaces the removed `export --preview` flag).
- `local.<field>` accepts a merge directive — `{ preserve?, value?, strategy?: "union" | "difference" }` — for `overrides` and `publicHoistPattern`, alongside the bare-value (overwrite) form. A new `LocalDirective<T>` type is exported, and `publicHoistPattern.excludeByRepo` (keyed by the consuming repo's `package.json` name) is now applied automatically on export.
- `rolldown-pnpm-config upgrade` gained colorized output, `--preview` (a non-interactive projection) and `--full`, plus a non-interactive fallback so it never hangs.
- Runtime override and security warnings are now generic and tagged with the emitting config's `[name]`.

```ts
PnpmConfigPlugin({
  name: "@acme/pnpm-config",
  catalogs: { default: { packages: { typescript: "^5.9.0" } } },
  local: {
    // drop an internal override locally; keep everything else managed
    overrides: { strategy: "difference", value: { "@acme/internal": "*" } },
  },
});
```

- [`d128a68`](https://github.com/spencerbeggs/rolldown-pnpm-config/commit/d128a68aa5d2c082546d807f56cfd06a147b24d7) ### `interop` catalog peer strategy

A third `strategy` value for catalog package entries. Where `"lock"` and `"lock-minor"` freeze ranges, `"interop"` is designed for groups of interrelated packages that declare each other as peers — the `@effect` ecosystem is the primary motivating case.

- [`e7594a6`](https://github.com/spencerbeggs/rolldown-pnpm-config/commit/e7594a6df54c699fefe3f703e33d6a82de846d1e) Fixed interactive `upgrade` with `interop` catalog strategy hanging at the peer-reconcile step. `runInterop` previously eagerly prefetched `peerDependencies` for the full published-version history of every interop member (up to \~10 000 registry calls for a large `@effect` group). Peer-dependency data is now fetched lazily — only the chosen ceiling version up front, with lower versions fetched on demand during a downgrade search — making the common case approximately one registry call per member. Interop resolution results are unchanged.

When `strategy: "interop"` is set on catalog members, `upgrade` reconciles the chosen versions against their cross-`peerDependencies`:

- Dependents are downgraded to satisfy a peer target's declared floor; peer targets are never raised to satisfy a dependent.
- Each member's materialized `peer` range is set to `^<lowest floor any member declares>`.
- With `--yes`, reconciliation applies automatically and unresolvable conflicts are reported without interrupting the run.
- In interactive mode, adjusted members re-enter the walk so the author can accept a downgrade or raise the anchor version instead.

```ts
// savvy.build.ts
PnpmConfigPlugin({
  catalogs: {
    effect: {
      packages: {
        effect: { range: "^3.15.0", strategy: "interop" },
        "@effect/platform": { range: "^0.80.0", strategy: "interop" },
      },
    },
  },
});
```

The public `PeerStrategy` type is widened from `"lock" | "lock-minor"` to `"lock" | "lock-minor" | "interop"`. Existing configs are unaffected.

- [`1b6093a`](https://github.com/spencerbeggs/rolldown-pnpm-config/commit/1b6093a106470edf279f2374e32a7bc24dfa7ed1) Declarative pnpm config through a single `PnpmConfigPlugin({...})` entry point. Author your catalogs and pnpm-workspace settings as one object and the build emits a self-contained `pnpmfile`. Catalogs are inline and keyed by name, with each package given a bare range or an object carrying a materialized `peer` range and an optional `strategy` (`"lock"` / `"lock-minor"`). The build reads peer ranges from source verbatim and never derives them; a `<name>Peers` catalog is generated only for packages that declare a `peer`. This replaces the former `defineCatalogs`, `definePlugin`, and catalog-level `peers: true` shape, which are removed in favor of the single inline form.

A new `rolldown-pnpm-config upgrade` command keeps catalog versions current by rewriting the version ranges in your config file in place. It locates the version literals statically (the config is never executed), resolves available versions from the registry through `pnpm` (reusing your `.npmrc`, scoped registries, and auth), and rewrites them while preserving each range's operator and never crossing a major version non-interactively.

- An interactive per-package walk (the default) to choose the latest in-range version, the latest overall version, or to keep the current one.
- `--yes` applies the latest in-range version to every package non-interactively.
- `--dry-run` prints the pending diff and writes nothing.
- `--catalog <name>` limits the run to a single catalog.
- Strategy-managed `peer` ranges are recomputed when a package is upgraded and resynced when a hand-edited range leaves them stale, and a `peer` literal is materialized for packages that declare a `strategy` but have no `peer` yet.
- The config file is autodetected when no path is given.

* [`1b6093a`](https://github.com/spencerbeggs/rolldown-pnpm-config/commit/1b6093a106470edf279f2374e32a7bc24dfa7ed1) Added a `rolldown-pnpm-config export [path]` command that materializes the
  plugin's managed config into the local `pnpm-workspace.yaml` — the catalogs and
  pnpm settings the plugin would otherwise inject at install time, written
  directly into the workspace file. The plugin is authoritative for the fields it
  manages (config-only fields like `confirmModulesPurge` are skipped); unknown
  keys and local-only catalogs are preserved; and a new export-only `local` key on
  `PnpmConfigPlugin` overrides settings for the local export. Pass `--preview` to
  print the result without writing. This lets a repo that develops the plugin (and
  cannot consume it as a config dependency) test the exact catalogs and ranges
  downstream consumers will receive.

### Bug Fixes

- [`56cc7e3`](https://github.com/spencerbeggs/rolldown-pnpm-config/commit/56cc7e37f92a85e644dea5826db3ef4320a00d75) `export` no longer deletes local-protocol overrides (`file:` / `link:` / `workspace:` / `portal:`) that already exist in `pnpm-workspace.yaml`.
- `excludeByRepo` resolves the consuming repo from the `pnpm-workspace.yaml` directory, so it works even when `export` is run from a subdirectory.

The effective gate is the strictest of the `minimumReleaseAge` declared in your `PnpmConfigPlugin` config and the value pnpm resolves from its own settings. Exempt-package patterns from both sources are unioned, so a package listed in either set bypasses the gate.

- [`2079125`](https://github.com/spencerbeggs/rolldown-pnpm-config/commit/2079125044d977bd6b0bd649459cacda8a515d06) Shared peerDeps cache across interactive `upgrade` re-entry rounds; later rounds reuse immutable `(package, version)` lookups fetched by earlier rounds instead of re-issuing `pnpm view` calls.
- Cuts re-entry latency for large interop groups — the `@effect` ecosystem in particular, where a single member can publish dozens of versions.

* [`e7594a6`](https://github.com/spencerbeggs/rolldown-pnpm-config/commit/e7594a6df54c699fefe3f703e33d6a82de846d1e) Fixed interactive `upgrade` with `interop` catalog strategy hanging at the peer-reconcile step. `runInterop` previously eagerly prefetched `peerDependencies` for the full published-version history of every interop member (up to \~10 000 registry calls for a large `@effect` group). Peer-dependency data is now fetched lazily — only the chosen ceiling version up front, with lower versions fetched on demand during a downgrade search — making the common case approximately one registry call per member. Interop resolution results are unchanged.

### Performance

- [`e7594a6`](https://github.com/spencerbeggs/rolldown-pnpm-config/commit/e7594a6df54c699fefe3f703e33d6a82de846d1e) Concurrent version resolution in `upgrade`: packages are now resolved in parallel (bounded concurrency) rather than one `pnpm view` call at a time. A \~50-package config drops from \~44 s to \~7 s.
- Live progress (`Resolved X/N`) is printed to stderr in interactive terminals so the command no longer appears to hang during resolution.

* [`2079125`](https://github.com/spencerbeggs/rolldown-pnpm-config/commit/2079125044d977bd6b0bd649459cacda8a515d06) Shared peerDeps cache across interactive `upgrade` re-entry rounds; later rounds reuse immutable `(package, version)` lookups fetched by earlier rounds instead of re-issuing `pnpm view` calls.
* Cuts re-entry latency for large interop groups — the `@effect` ecosystem in particular, where a single member can publish dozens of versions.
