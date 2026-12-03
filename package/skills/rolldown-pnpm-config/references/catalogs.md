# Catalog rules for a rolldown-pnpm-config plugin

Follow these rules whenever you touch the `catalogs` of a
`PnpmConfigPlugin({...})` call, or a package that consumes them.

## Keep the literal inline

Write the `catalogs` object literally inside the `PnpmConfigPlugin({...})`
call. `upgrade` and `sync` read and rewrite it statically through the AST.

- Never hoist it into a variable, a spread, a helper or another module.
- Never compute a version. Write a string literal, and keep `families`,
  `members` and `exclude` literal lists: `upgrade --family` refuses a
  spread, an identifier or a call there.
- Quoted keys (`"@acme/core"`) are fine.

## The default catalog

The default catalog is declared as `catalogs.default` or as the top-level
`catalog` setting, in a flat or nested form (see "`overrides` and `catalog`:
two forms each" in [options.md](options.md)); never both, which fails the
build. Either spelling ships as `catalogs.default`, and divergence warnings,
`upgrade` discovery and a `sync` pair naming `default` apply to it. The
`:exact` and `:peers` variants and `families` need `catalogs.default`: the
`catalog` setting takes plain dependency strings, with no `exact`, `peer`
or `families`. A consumer writes `catalog:` or `catalog:default`.

## Specifiers

| Field | Write | Why |
| --- | --- | --- |
| `dependencies`, `devDependencies` | `catalog:<name>` | The entry's `dependency` |
| `peerDependencies` | `catalog:<name>:peers` | The entry's `peer` floor |
| An exact pin | `catalog:<name>:exact` | Only when the declaration sets `exact: true` |

`pnpm pack` writes a `catalog:` specifier as the catalog's value, so a peer
spelled `catalog:<name>` publishes the dependency range instead of the peer
floor. The `:peers` twin holds only entries that declare a `peer`. Write such
a peer as `{ value, strategy }` (`"lock"`, `"lock-minor"` or `"interop"`) so
`upgrade` and `sync` re-derive it whenever they move `dependency`.

## Entries

An entry is a bare dependency string (an npm entry with no peer), or an
object naming what it writes:

```ts
catalogs: {
  acme: {
    packages: {
      typescript: "^5.9.0",
      effect: { dependency: "^4.1.7", peer: { value: "^4.1.0", strategy: "lock-minor" } },
      "@acme/core": { dependency: "^1.2.0", peer: { value: "^1.2.0", strategy: "lock-minor" }, source: "workspace" },
      "left-pad": { dependency: "^1.3.0", peer: "*" },
    },
  },
},
```

- `dependency` is any specifier, served under `catalog:<name>`. A move keeps
  its operator.
- `peer` is served under `catalog:<name>:peers`. `{ value, strategy }` is
  re-derived on every move; a bare string is hand-set and never touched.
  The derived peer takes `dependency`'s operator; beside an exact
  `dependency` (every locked family member) it keeps the operator `value`
  already carries, so write the floor as a range (`~4.1.0`, `^0.74.0`). A
  bare floor version (`4.1.0`) under `lock-minor` is drift, and the next run
  that moves the entry rewrites it to `~4.1.0`.
- An `interop` member with `source: "workspace"` constrains its group
  through the `peerDependencies` in its own `package.json`, not the
  registry's. Only peers written as semver ranges count; `catalog:` and
  `workspace:` peers are ignored.
- `source: "workspace"` marks a package of this monorepo. `sync` moves it,
  reading the next release version from manifests plus pending changesets.
  `"npm"` (the default) is `upgrade`'s.
- Never write `range`, an entry-level `strategy` or `source: "registry"`:
  the build fails naming `dependency`, `peer.strategy` and `"npm"`.

## Who moves an entry

- `upgrade` moves npm entries. It shows a workspace entry read-only and
  never moves it.
- `sync` moves workspace entries, in every catalog of `sync.catalogs`, and
  leaves npm entries alone, ripples included.
- Every workspace entry's catalog needs a `sync` pair. A workspace entry in a
  catalog no pair owns, or any workspace entry with no `sync` block, fails the
  build and every install. Add `{ catalog, members: { scope } }` to
  `sync.catalogs`, or set `source: "npm"`.
- Never edit a workspace entry's `dependency` by hand. `sync` owns it.
- Add every publishable workspace member in a pair's `members.scope` to that
  pair's catalog with `source: "workspace"`, or leave it out explicitly with
  `members.exclude`. The membership gate fails otherwise, an npm entry for a
  member included, and so does a package two pairs' scopes both match.

## Families lock a release line

A family locks entries of one catalog that move together, only when asked:

```ts
catalogs: {
  effect: {
    packages: {
      effect: "4.1.7",
      "@effect/platform-node": "4.1.7",
      "@effect/tsgo": "0.6.0",
    },
    families: [
      { name: "effect", members: ["effect", "@effect/*"], exclude: ["@effect/tsgo"], owners: ["@acme/*"] },
      { name: "tsgo", members: ["@effect/tsgo"] },
    ],
  },
},
```

- `members` and `exclude` are exact names or globs over that catalog's
  entries; `exclude` wins. A name that is no entry, or a glob that matches
  none, fails the build. A new entry matching a glob joins the family.
- Every member's `dependency` is one exact version (`4.1.7`, not `^4.1.7`),
  and never `source: "workspace"`. Members need not share a version.
- A package belongs to one family. A family `name` is unique across the
  whole config, not only within its catalog.
- Each owner glob adds `"<owner>><member>": "<version>"` to `overrides`.
  It pins the owner's regular dependency edges only: pnpm never overrides a
  peer edge, so a member the owner reaches as a peer is fixed by the
  consumer's own `catalog:<name>` dependency. Nothing is pinned graph-wide.
  An authored `overrides` selector wins over a generated one.
- `upgrade --yes` and `--check` skip members; `--check` lists a newer member
  as informational and still exits 0. A member's peer is skipped with it: a
  family's peers re-derive only on a `--family` run. `upgrade --yes --family <name>`
  (repeatable) moves each member to its newest version in its breaking line
  (the major, or the minor on 0.x), and nothing else: entries in no family
  move only on a plain `upgrade`. A stranded-pair warning on such a run means an
  interop entry it left behind no longer agrees with a moved member: run the
  command the warning names (a plain `upgrade`, or `--family <its family>`
  added when the entry is in another family). That moves versions, so it is the user's
  to run. A 0.0.x member never moves under `--family` (`^0.0.3` admits only
  `0.0.3`); it moves only when the user picks a version in the interactive
  table.
- `overridesFromCatalogs` no longer exists and fails the build. Declare a
  family with `owners`, or write `overrides`.

## Never put the plugin in its own catalog

The plugin package must never appear in any catalog it serves. Every
catalog rewrite bumps the plugin; a catalogued plugin would then move its
own catalog, write another changeset and bump again, a release loop that
never ends. The build enforces it: an entry under the plugin's own `name`
in any catalog's `packages`, whatever its `source`, fails with
`catalogs: "<name>" in catalog "<catalog>" is the plugin itself`. Remove the
entry, and leave a comment at the catalog saying the omission is deliberate.

## Bundle every import; declare none

A config dependency installs without its dependencies: pnpm loads the
pnpmfile before anything else is installed.

- Bundle everything the pnpmfile imports (`bundleNodeModules = true` under
  `effected package build`; the bundler's own inlining under rolldown or
  tsdown). The output may import only `node:` builtins.
- Never add a runtime import to `dependencies` or `peerDependencies` of the
  plugin. Keep what the build needs in `devDependencies`.

## `pnpm:up` and `pnpm:export` are the user's

Never run `pnpm:up` or `pnpm:export` yourself, and never the underlying
`rolldown-pnpm-config upgrade` or `export` without `--dry-run`. They change
versions and the repository's own `pnpm-workspace.yaml` on the user's
judgement. When a change needs one, stop and tell the user which to run.
Read-only forms are fine: `pnpm:preview`, `upgrade --check`,
`upgrade --dry-run`, `export --dry-run`.

## Union and map fields keep unmanaged entries on export

`export` writes the default catalog under the key the consumer's
`pnpm-workspace.yaml` already uses (flat `catalog`, nested `catalog` with
sub-keys, or `catalogs.default`; neither: `catalogs.default`), never both.
Nested `overrides` in the file stays nested. The default catalog merges per
package with the file's own entries: the managed value wins on a shared key,
and entries only the file holds stay. Named catalogs merge the same way, as
an install does; `local: { catalogs: { strategy: "rewrite" } }` makes each
managed named catalog replace the file's by name instead. `export` never
deletes a catalog only the file holds, and a package the plugin stops
serving inside a catalog it still serves stays in the file until it is
removed by hand or by a `rewrite`.

For fields whose runtime strategy is a union (`publicHoistPattern`,
`hoistPattern`, `minimumReleaseAgeExclude`, `trustPolicyExclude`,
`supportedArchitectures`, `auditConfig`, `ignoredOptionalDependencies`,
`requiredScripts`, `syncInjectedDepsAfterScripts`,
`mergeGitBranchLockfilesBranchPattern`, `gitShallowHosts`), `export` writes
the managed value plus every entry already in `pnpm-workspace.yaml`, as an
install does. An entry the plugin stops managing therefore stays in the file.

Map fields do the same (`packageExtensions`, `allowedDeprecatedVersions`,
`updateConfig`, `catalog`, `patchedDependencies`, `configDependencies`,
`nodeDownloadMirrors`, and the `audit` and `update` sections). `export`
keeps every key only the file holds, but on a key both hold the managed value
wins, so a managed change (a catalog or `configDependencies` bump) is written
to `pnpm-workspace.yaml`. Section list keys (`audit.ignore`) are unioned. A
repo that needs its own value for a managed key sets it under `local`.

- Pruning those entries is the user's job. Point them out; do not delete
  them from `pnpm-workspace.yaml` by hand.
- To make export overwrite a field again, set it under `local` with
  `{ strategy: "rewrite" }`, e.g.
  `local: { publicHoistPattern: { strategy: "rewrite" } }`.
- `{ strategy: "difference", value }` under `local` removes entries from the
  kept file entries too, so a removed entry does not come back. On a map
  field, `value` names keys to remove: a list of key names, or a map whose
  keys are removed.
- A bare `local` value replaces the managed value, and the file's entries are
  still kept on top.
