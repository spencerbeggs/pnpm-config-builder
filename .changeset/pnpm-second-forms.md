---
"rolldown-pnpm-config": major
---

## Breaking Changes

The plugin now follows pnpm 12's settings catalog for the nested `overrides` and `catalog` forms, which changes what a config can contain and what a build accepts.

### The default catalog now applies at install

A managed `catalog` was ignored by pnpm at install, because pnpm reads only `catalogs.default` from the hook. `catalog` is now a full catalog that ships as `catalogs.default`, so a config that set it will start to take effect. Check any `catalog` you declared before upgrading.

### New build failures on conflicting keys

The build now fails with a `ConfigError` naming both keys on:

* a sub-key together with its twin setting, such as `overrides.unused` with `warnUnusedOverrides`
* `catalog` together with `catalogs.default`
* a `value`, `enforcement` or `excludeByRepo` wrapper on `catalog`
* a key beside a mapping `rules` or `entries` that is not one of its options, or an option outside its values, such as an `unused` other than its two

Migration: declare the default catalog in one place, and set each pnpm setting through either its nested sub-key or its own key, never both.

### Three settings are newly managed

`warnUnusedOverrides`, `catalogPrune` and `saveCatalogName` join the policy table, bringing the managed fields to 113. A config that already set `warnUnusedOverrides` keeps working. One that set `catalogPrune` or `saveCatalogName` used to fail as a pnpm 12 setting the plugin does not manage, and now builds and ships it.

### Catalog entries name their outputs

A catalog entry is now a bare dependency string or `{ dependency, peer?, source?, exact? }`. `dependency` is any specifier, served under `catalog:<name>`. `peer` is served under `catalog:<name>:peers`: a bare string is hand-set and never derived, and `{ value, strategy }` is re-derived from `dependency` on every move. `source` is `"npm"` (the default) or `"workspace"`. A config that still uses an old key fails the build with a message naming the replacement.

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

### New build refusals for catalogs, sync members and overrides

* **Unknown keys.** Each level of a catalog is a closed key set: a declaration takes `packages`, `exact` and `families`, an entry `dependency`, `peer`, `source` and `exact`, an object `peer` `value` and `strategy`, and a family `name`, `members`, `exclude` and `owners`. Any other key fails the build with a `ConfigError` naming the key, where it sits and the nearest valid key, so `{ dependency: "^1.2.0", soruce: "workspace" }` no longer ships as an npm entry, and `peer: { value, stratgy: "lock" }` no longer becomes a hand-set peer.
* **A global override that contradicts a family.** An authored `overrides` selector with no parent whose target is a family member, and whose value is not that member's exact version, fails the build. A parent-scoped selector, such as `@effect/platform-node@4.0.0-rc.118>@effect/platform-node-shared`, still builds.
* **A sync member catalogued from npm.** `sync`, `sync --check` and `sync --local` report a publishable member in a pair's `members.scope` whose entry in that pair's catalog is not `source: "workspace"` as a membership finding (exit `1`), naming the package and catalog. Set `source: "workspace"` on the entry, or add the package to `members.exclude`.

### `overridesFromCatalogs` is removed

A config that sets `overridesFromCatalogs` fails the build. It pinned every selected member graph-wide and rewrote the shipped catalog to the pinned version. Declare a family with `owners` instead: each owner glob pins the members on its own regular dependency edges only (`"<owner>><member>": "<version>"`), and every other package keeps its own resolution. pnpm never applies an override to a peer edge, so a member an owner reaches through a peer is fixed by the consumer's own `catalog:` dependency, which a family member's exact version already pins. Any graph-wide pin you relied on, such as a global `@effect/tsgo` pin, must now be written as a plain `overrides` entry. Served catalog values are no longer rewritten at build time.

The public type `OverridesFromCatalogs` is no longer exported.

`peerDependencyRules.allowedVersionsFromCatalogs` reads `dependency` and derives rules only from exact entries, so once a family's members are exact it starts emitting rules for them, for example `@effect/x@4.1.7>effect` where a `~4.1.7` entry emitted nothing before.

### `sync` and `upgrade` divide the entries by source

* `sync` no longer moves npm (registry) entries in a synced catalog. It moves only `source: "workspace"` entries; the npm ones are now `upgrade`'s to move.
* `upgrade` no longer moves workspace entries. `--yes` and `--check` neither move nor report them, the interactive table shows them read-only, and `upgrade` no longer reads pending changesets.
* A `sync` ripple no longer moves an npm entry that names a workspace package the release plan bumps.
* A ripple no longer floors a bare-string `peer` with `lock-minor`: a string peer is hand-set, and only `{ value, strategy }` peers are re-derived.

### A workspace entry no sync pair owns fails the build

A `source: "workspace"` entry in a catalog that no `sync` pair owns now fails the build, and so every `pnpm install` of the plugin. With no `sync` block at all, any workspace entry fails. The message names the entry and the pair to add. Before upgrading, give every catalog that holds a workspace entry a pair in `sync.catalogs`, or set those entries to `source: "npm"`.

### `SyncConfig` is a union

`SyncConfig` changed from an interface to a union of its two forms, `{ catalogs }` and the `{ catalog, members }` shorthand, sharing `SyncShared`. `catalogs` is a non-empty tuple, `readonly [SyncPairConfig, ...SyncPairConfig[]]`, so an empty list is a type error. Code that extended the interface or indexed `SyncConfig["members"]` should use the new `SyncMembers`, `SyncPairConfig` and `SyncShared` exports. Setting both forms, naming one catalog in two pairs, or leaving out `commit.scope` with more than one pair is a usage error (exit `64`).

## Features

### Nested `overrides` and `catalog`

`overrides` takes `{ rules, unused }` as well as a flat map, and `catalog` takes `{ entries, mode, defaultSaveTarget, unused }` as well as a flat map. A value is the nested form exactly when its `rules` or `entries` key holds a mapping, as pnpm reads it; a `rules` or `entries` key holding a version is a package of the flat map. The build desugars them into the shape pnpm hands the hook, so the shipped payload never contains `catalog`.

```ts
overrides: { rules: { "left-pad": "1.3.0" }, unused: "ignore" },
catalog: { entries: { effect: "^4.0.0" }, unused: "prune" },
```

A `catalog` gets divergence warnings, `upgrade` discovery and a `sync` pair naming `default`. The `:exact` and `:peers` variants and `families` need the default catalog declared as `catalogs.default`.

### Export keeps the file's spelling

`export` writes the default catalog under the key the consumer's `pnpm-workspace.yaml` already uses, flat `catalog`, nested `catalog` or `catalogs.default`, and merges it per package with the file's own entries.

### Locked catalog families

`catalogs.<name>.families` declares release families: `{ name, members, exclude?, owners? }`, typed by the new `CatalogFamily` export, where `members` and `exclude` are exact entry names or globs over that catalog's entries. Every member must be an exact-version npm entry, a package belongs to one family, and a family name is unique across the config. A name that is no entry, or a glob that matches none, fails the build.

* `upgrade --yes` and `--check` skip family members. `--check` lists a newer member as informational and still exits `0`, and its JSON document carries a `locked` array of those rows.
* `upgrade --family <name>` (repeatable) moves each member of that family to its own newest version within its breaking line: the major from `1.0`, the minor for `0.x`. A `0.0.x` member never moves under `--family`, because `^0.0.3` admits only `0.0.3`; pick its new version in the interactive table.
* The interactive table shows each family as one group row whose members are selectable once it is opened.
* Keep `families`, `members` and `exclude` as literal lists: `--family` refuses a list it cannot read statically.

### `sync` owns several catalogs

`sync.catalogs` lists one `{ catalog, members }` pair per catalog, each with its own membership gate, so one plugin can sync a catalog per adapter. A package matching two pairs' scopes fails membership. One run writes one running-list changeset, grouping its moves under one heading per catalog, and one commit message, whose headline says `catalogs` when there is more than one. `sync --local` skips every synced catalog and its `:peers` and `:exact` twins by default.

`sync --check` reports `versions`, `membership` and `ripples` once per pair, and `sync --local` reports `membership` once per pair. Each of those JSON sections gains a `catalog` key, also with a single pair; the key is additive, and a consumer that ignores it keeps working. With more than one pair, a text heading ends `(catalog <name>)`.

### Clearer `upgrade` and `sync` summaries

* `upgrade --dry-run` and `--preview` count every evaluated entry, whatever the display filter, and label the rows they hide: `4 up to date (hidden; --full shows them)`. Without `--full` the tally used to read `0 up to date`.
* Under `--full`, workspace entries print as dimmed `(workspace; sync moves it)` rows and locked families as their group row, in the wording the interactive table uses. JSON output is unchanged.
* `sync --check` over several catalogs prints its remedy line once, after every catalog, with a blank line between each catalog's block. A single-pair report reads as before.
