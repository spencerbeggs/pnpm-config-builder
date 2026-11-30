# Catalog rules for a rolldown-pnpm-config plugin

Follow these rules whenever you touch the `catalogs` of a
`PnpmConfigPlugin({...})` call, or a package that consumes them.

## Keep the literal inline

Write the `catalogs` object literally inside the `PnpmConfigPlugin({...})`
call. `upgrade` and `sync` read and rewrite it statically through the AST.

- Never hoist it into a variable, a spread, a helper or another module.
- Never compute a range. Write a string literal.
- Quoted keys (`"@acme/core"`) are fine.

## The default catalog

The default catalog is declared as `catalogs.default` or as the top-level
`catalog` setting, in a flat or nested form (see "`overrides` and `catalog`:
two forms each" in [options.md](options.md)); never both, which fails the
build. Either spelling ships as `catalogs.default`, and
`overridesFromCatalogs` pinning, divergence warnings and `upgrade` discovery
apply to it. The `:exact` and `:peers` variants need `catalogs.default`: the
`catalog` setting takes plain ranges, with no `exact` or `peer`. A consumer writes `catalog:` or `catalog:default`.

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

- An entry for a workspace package sets `source: "workspace"`, so `upgrade`
  and `sync` read the next release version from the workspace (manifests plus
  pending changesets) instead of the registry.
- Never edit the `dependency` of a `sync.catalog` entry by hand. `sync` owns it.
- Add every publishable workspace member in `sync.members.scope` to the sync
  catalog, or leave it out explicitly with `sync.members.exclude`. The
  membership gate fails otherwise.

## Never put the plugin in its own catalog

The plugin package must never appear in any catalog it serves. Every
catalog rewrite bumps the plugin; a catalogued plugin would then move its
own catalog, write another changeset and bump again, a release loop that
never ends. Membership already excludes the plugin; do not add it back.
Leave a comment at the catalog saying the omission is deliberate.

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
and entries only the file holds stay. Named catalogs still replace by name on
export, while an install keeps the consumer's entries; that gap is open.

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
