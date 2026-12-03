# Plugin options

Every key `PnpmConfigPlugin({...})` accepts, and what each does. The
config is read statically by the CLI and frozen at build time into a
`{ base, manifest, name }` payload for the pnpmfile. Types come from
`PluginConfig` in `define-plugin.ts`; where its TSDoc and the code disagree,
this file follows the code.

## Top-level keys

Besides the managed pnpm settings (see "Managed settings" below), the config
takes four keys. Any other key that is a pnpm 12 setting the plugin does not
manage fails the build.

| Key | Type | Meaning |
| --- | --- | --- |
| `name` | `string`, required | Identifier for the config dependency; tags runtime warnings as `[name]`. Conventionally the package's npm name. Never written to `pnpm-workspace.yaml` |
| `catalogs` | `Record<string, CatalogDeclaration>`, required | The catalogs served to consumers, keyed by catalog name. Keep the literal inline |
| `sync` | `SyncConfig` | Settings for `rolldown-pnpm-config sync`, which moves the `source: "workspace"` entries of one or more catalogs to their packages' next release versions. Never reaches `base` or the pnpmfile; the build reads it only to refuse a workspace entry no pair owns |
| `local` | object | Export-only overrides for `pnpm:export`. Ignored by the build and the pnpmfile |

### `catalogs`

Each catalog is `{ exact?, families?, packages: { <pkg>: spec } }`. A `spec` is a bare
dependency string (sourced from npm, no peer), or an object:

| Spec field | Meaning |
| --- | --- |
| `dependency` | The value served under `catalog:<name>`: any specifier pnpm accepts (required in the object form) |
| `peer` | The value served under the `<name>:peers` twin (colon-delimited), which exists only when at least one entry sets it. A string is hand-set; `{ value, strategy }` lets `upgrade` re-derive `value` from `dependency` by `strategy` (`"lock"`, `"lock-minor"` or `"interop"`). The derived value takes `dependency`'s operator, or keeps its own beside an exact `dependency`; a `lock-minor` value is always a range (`~4.1.0`, `^0.74.0`), never a bare floor version. CLI-only strategy |
| `source` | `"npm"` (default) or `"workspace"`: where the next version comes from, and so who moves the entry. `upgrade` moves npm entries; `sync` moves workspace entries, reading current manifest versions overlaid with pending changesets. A workspace entry in a catalog no `sync` pair owns fails the build |
| `exact` | The entry's value in `<name>:exact`, or `false` to leave it out. Valid only when the catalog sets `exact: true`; a plain version is rejected where one derives from `dependency` |

The keys `range`, an entry-level `strategy` and `source: "registry"` fail the
build, naming `dependency`, `peer.strategy` and `"npm"` instead. The removed
top-level `overridesFromCatalogs` also fails the build, naming `families`
with `owners`, or `overrides`. Any other key outside a level's set fails the
build too, naming the nearest valid key: a catalog takes `packages`, `exact`
and `families`, an entry `dependency`, `peer`, `source` and `exact`, an
object `peer` `value` and `strategy`, and a family `name`, `members`,
`exclude` and `owners`.

Catalog field `exact: true` also emits `<name>:exact`: each dependency with its
operator stripped (`^0.34.0` becomes `0.34.0`). Only one comparator (`^`, `~`,
`>=`, `=` or none) on one version derives; any other dependency fails the build
unless the entry sets `exact`. A consumer writes `catalog:<name>:exact`. The
`:peers` and `:exact` twins are never declarations: neither
`allowedVersionsFromCatalogs` nor `upgrade` accepts them as a catalog name.

#### `families`

Catalog field `families` is a list of locked release families over that
catalog's entries:

| Family field | Meaning |
| --- | --- |
| `name` | Required. Unique across the whole config, not per catalog; `upgrade --family <name>` selects by it |
| `members` | Required list of exact entry names or globs (`effect`, `@effect/*`). A name that is no entry, or a glob matching none, fails the build |
| `exclude` | List of names or globs removed from `members`; wins over `members` |
| `owners` | List of package-name globs (`@acme/*`). Each adds `"<owner>><member>": "<version>"` to `overrides` for every member |

Every member's `dependency` must be one exact version, and its `source` must
not be `"workspace"`. A package belongs to at most one family. `members`,
`exclude` and `owners` must be lists, never strings. An owner override pins
regular dependency edges only: pnpm never applies it to a peer edge, and no
family override is graph-wide. An authored `overrides` selector wins over a
generated one, but a global authored selector (no parent) on a member must
equal the member's exact version, or the build fails; a parent-scoped one
(`<parent>><member>`) always builds. `upgrade --yes` and `--check` skip members unless
`--family <name>` names their family, and a `--family` run moves only the
named families' members; `--check` reports a newer member as
informational. A family of one locks a standalone tool. Keep the lists
literal: `upgrade --family` refuses a list it cannot read statically.

### `overrides` and `catalog`: two forms each

pnpm 12 accepts a flat form and a nested form of both settings, and so does
the plugin. The flat form is a map of package to value. The nested form is an
object whose `rules` (overrides) or `entries` (catalog) key holds a mapping,
beside the sub-keys. Anything else is a flat map, so a package named `unused`,
or a `rules` or `entries` key holding a version, is a package.

```ts
overrides: { rules: { "left-pad": "1.3.0" }, unused: "ignore" },
catalog: { entries: { effect: "^4.0.0" }, mode: "strict", unused: "prune" },
```

`freeze` desugars the nested form at build time into pnpm's hook-time shape, so
`base` always holds flat `overrides` and never a `catalog` key:

| Sub-key | Setting it becomes |
| --- | --- |
| `overrides.rules` | `overrides` |
| `overrides.unused` `warn` / `ignore` | `warnUnusedOverrides` `true` / `false` |
| `catalog.entries` | `catalogs.default` |
| `catalog.mode` | `catalogMode` |
| `catalog.defaultSaveTarget` | `saveCatalogName` |
| `catalog.unused` `prune` / `ignore` | `catalogPrune` `true` / `false` |

`catalog` is the default catalog, not a shorthand: it ships as
`catalogs.default`, with divergence warnings, `upgrade` discovery and a
`sync` pair naming `default`. The `:exact` and `:peers` variants and
`families` need `catalogs.default`. A bare `local.catalog` replaces the managed default
catalog, like `local.catalogs.<name>`; a directive's `union`/`merge` lays its
packages over the managed ones, `difference` removes the listed packages and
`rewrite` drops the file's own entries. A named catalog keeps the file's own
packages under the managed ones on export unless `local.catalogs` is
`{ strategy: "rewrite" }`. `local.catalog` beside a
`local.catalogs` that also names `default` fails. An empty catalog (`entries: {}`) ships no
`catalogs.default`.

A catalog entry under the plugin's own `name` fails the build, in any
catalog and whatever its `source`: a plugin never serves itself.

These fail the build with a `ConfigError` naming both keys: a sub-key together
with its twin setting (`overrides.unused` and `warnUnusedOverrides`);
`catalog` together with `catalogs.default`; a `value`, `enforcement` or
`excludeByRepo` wrapper on `catalog`; a key beside a mapping `rules` or
`entries` that is not one of its options; an option outside its values, such
as an `unused` other than its two. `local` goes through the same checks. A
`pnpm-workspace.yaml` that sets a sub-key beside its twin is accepted on
export, preview and `sync --check`, the sub-key winning as pnpm reads it.

### `sync`

Unknown keys are rejected, and `sync` with no block is a usage error (exit 64)
when the CLI needs it. `sync` takes its pairs in one of two forms, never
both: `catalogs`, a non-empty list of `{ catalog, members }` pairs, or
`catalog` with `members`, shorthand for a one-pair list. `sync` moves each
pair's `source: "workspace"` entries to the members' next release versions
and leaves npm entries to `upgrade`. Two pairs naming one catalog fail, and
with more than one pair `commit.scope` is required. Every workspace entry's
catalog needs a pair, or the build fails. `members.scope` and
`members.exclude` match package names; an empty `members.scope` is a usage
error (exit 64), and one that matches no workspace package, or a package two
pairs' scopes both match, fails membership as a `SyncWorkspaceError`. A
member its pair's catalog names without `source: "workspace"` is a
membership finding.
`members.packages` matches workspace-relative paths. A member counts when
its `publishConfig.access` is `"public"`; the plugin package is always
excluded.

```ts
sync: {
  catalogs: [
    { catalog: "rspress", members: { scope: "rspress-plugin-*" } },
    { catalog: "vitepress", members: { scope: "vitepress-plugin-*" } },
  ],
  commit: { scope: "pnpm-plugin-acme" },
},
```

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `catalogs` | `{ catalog, members }[]`, non-empty | none | The sync pairs, one per catalog; `catalog` names a declared catalog (`"default"` for the default one) |
| `catalog` | `string` | none | Shorthand: the one pair's catalog, beside `members` |
| `members` | object | none | Which workspace packages a pair syncs (in each pair, or beside the shorthand `catalog`) |
| `members.scope` | `string`, required | none | Package-name glob selecting members, e.g. `"@acme/*"` |
| `members.packages` | `string[]` | every workspace package | Globs over workspace-relative paths (`"packages/*"`) narrowing discovery |
| `members.exclude` | `string[]` | `[]` | Package names or globs over names left out of the scope |
| `changeset` | object | see below | The running-list changeset, shared by every pair |
| `changeset.path` | `string` | `.changeset/catalog-sync.md` | Where the running list is written; moves are grouped under one heading per catalog |
| `changeset.bump` | `"patch" \| "minor"` | `"patch"` | The plugin's bump in the running list |
| `commit` | object | see below | The commit message `sync` writes |
| `commit.scope` | `string` | the catalog name with one pair; required with more | Scope of `chore(<scope>): sync catalog to the next release versions` (`catalogs` with more than one pair) |
| `commit.messagePath` | `string` | `.changeset/catalog-sync.commit.txt` | Where the message file is written |
| `floors` | `boolean` | `false` | Manage breaking-floor changesets (`.changeset/breaking-floor-*.md`). `sync --check` reports a `floors` section when they differ from the release plan; a write-mode `sync` raises them (writes or deletes the files) before reading the plan |
| `local` | object | see below | The `sync --local` gate |
| `local.pnpmfile` | `string` | `dist/prod/npm/pkg/pnpmfile.mjs` | The built pnpmfile `--local` imports, relative to the plugin package |
| `local.catalogs` | `string[]` | every served catalog except each synced catalog and its `:peers` and `:exact` twins | The catalogs `--local` compares with `pnpm-workspace.yaml` |

### `local`

Export-only (`export` and `preview`). Typed as `localPatchesDir` plus any
managed setting, `catalogs` included (not `name`, `local` or `sync`). A value is a bare value, which replaces
the generated one, or a `LocalDirective` (see below). Only managed settings
reach `pnpm-workspace.yaml`: `localPatchesDir` steers patch discovery and is
never written, and any other key that is not a setting is ignored.

| Key | Meaning |
| --- | --- |
| `local.localPatchesDir` | Root searched for distributed patches. Default `public/patches/` beside the build file. The local-only `patches/` folder detection is independent |
| `local.catalogs` | Replaces the managed `catalogs` map before it is overlaid on the file; the overlay then replaces each catalog it names and keeps the file's other catalogs |
| `local.<setting>` | A managed setting's override; see "Value forms" |

## Value forms

Every managed setting takes a bare value, or `{ value, enforcement }`. The
wrapper is recognized only when the object has a `value` key and no keys
beyond `value`, `enforcement` and (for `publicHoistPattern`) `excludeByRepo`;
anything else is a bare value, so a record that merely contains a `value` key
is safe.

### Enforcement

How a divergence between the managed value and the consumer's local one is
reported at install time. The default per setting is in the table below.

| Level | Meaning |
| --- | --- |
| `absent` | Silent. The merge result is used and nothing is printed |
| `warn` | Prints each divergence; the merge result is still used |
| `error` | Throws once if any divergence is found, naming every divergent setting, and fails the install |

Only strategies that detect divergence ever report: `catalogs`, `overrides`,
`peerDependencyRules`, `securityFlag`, `securityMin` and `allowBuilds`. For
the rest, enforcement has no effect.

### `LocalDirective` (consumer-side, in `local`)

`{ value?, strategy?, preserve? }`, every key optional. Applied only by
`export`.

| Form | Effect |
| --- | --- |
| bare value, or `{ value }` | Replaces the managed value |
| `{ strategy: "union", value }` | Records: `{ ...managed, ...value }`. Arrays: set union |
| `{ strategy: "difference", value }` | Removes `value`'s keys or elements from the managed record or array. On a map field (`mapChildWins`, `sectionMerge`), `value` is a list of key names or a map whose keys are removed, from the managed and kept file entries alike |
| `{ strategy: "merge", value }` | Same as `union`; used for `patchedDependencies` to upsert owned keys |
| `{ strategy: "rewrite" }` | No value: keeps the managed value, and opts a union field out of keeping the file's entries |
| `preserve` | `overrides` only. Protocols whose existing file entries are kept (default `file`, `link`, `workspace`, `portal`) |

Fields whose strategy is `arrayUnion` or `arrayRecordUnion` also keep the
existing `pnpm-workspace.yaml` entries on export, as install does, unless the
directive is `rewrite`. Fields whose strategy is `mapChildWins` or
`sectionMerge` keep the keys only the file holds; on a key both hold the
managed value wins, so a managed change is exported. A section's list keys
are unioned, and its other keys are `managed ?? file`. A bare value or a
`union` directive applies first, and the file-only keys are kept under the
result. A deliberate repo-specific value for a managed key goes in `local`.
A directive is recognized only when its keys are a non-empty subset of
`value`, `strategy`, `preserve`.

## Specially shaped settings

| Setting | Extra shape |
| --- | --- |
| `publicHoistPattern` | Wrapped form adds `excludeByRepo: { [consumingRepoName]: patterns[] }`. The key is the consuming repo's root `package.json` name; its patterns are dropped from the merged list in that repo only |
| `overrides` | A flat `Record<string, string>` or `{ rules, unused }` (see "`overrides` and `catalog`: two forms each"). Fed by the catalogs' `families` owners; a family with owners still creates `overrides` when none is authored |
| `catalog` | A flat map or `{ entries, mode, defaultSaveTarget, unused }`, folded into `catalogs.default` at build time; never in the shipped payload |
| `peerDependencyRules` | Adds `allowedVersionsFromCatalogs` beside `allowedVersions`, `ignoreMissing`, `allowAny` (see below) |
| `patchedDependencies` | Also accepts `{ strategy: "rewrite" }`, the default when `public/patches/` has files: discovers patches and rewrites their paths to `node_modules/.pnpm-config/<name>/` |
| `audit`, `update` | Sections. List keys union with the consumer's; other keys are the consumer's when set |
| `catalogs` | Not a settings value: built from the top-level `catalogs` key; enforcement `warn` |

### `peerDependencyRules.allowedVersionsFromCatalogs`

One directive or an array. For each catalog entry with an exact pinned
version, emits `"<name>@<pin>><peer>"` valued at the peer package's catalog
version. Merged into `allowedVersions` at build time, then stripped; an
authored entry wins on a clash.

| Field | Default | Meaning |
| --- | --- | --- |
| `catalog` | required | The catalog supplying the rules |
| `peer` | required | The peer package each rule targets; it gets no rule of its own |
| `prefix` | verbatim | Operator applied to the peer value: `"^"`, `"~"`, `">="`; `null` or `""` strips to exact |

## Strategies

How the pnpmfile merges the managed value with the consumer's local one.
`local` below is the consumer's `pnpm-workspace.yaml` value.

| Strategy | Merge |
| --- | --- |
| `scalar` | `local ?? managed`. Quiet |
| `mapChildWins` | `{ ...managed, ...local }`. Quiet |
| `arrayUnion` | Union of both lists, deduped and sorted. Quiet |
| `arrayRecordUnion` | Per-key union of string-array records, sorted, empty keys dropped. Quiet |
| `sectionMerge` | List-valued keys union like `arrayUnion`; any other key is `local ?? managed`. Quiet |
| `overrides` | Local wins per key; a differing key is an override divergence |
| `peerDependencyRules` | `allowedVersions` like `overrides`; `ignoreMissing` and `allowAny` union |
| `catalogs` | Each catalog merged, local wins per package, with override divergences. A local change that names one version re-derives `<name>:exact`; `<name>:peers` keeps its managed value |
| `securityFlag` | `local ?? managed`; diverges when local sets `false` over a managed `true` |
| `securityMin` | `local ?? managed`; diverges when local lowers a managed number |
| `allowBuilds` | `{ ...managed, ...local }`; diverges when local enables a build the managed config blocked |

## Managed settings

One row per managed setting: its strategy, its default enforcement, and what it
means (from the pnpm settings catalog). Each takes a bare value or
`{ value, enforcement }`. The `catalogs` row is built from the top-level
`catalogs` key, not set directly.

| Setting | Strategy | Enforcement | Meaning |
| --- | --- | --- | --- |
| `catalogs` | `catalogs` | `warn` | The named catalogs, each mapping dependency names to the ranges `catalog:<name>` resolves to. |
| `packageExtensions` | `mapChildWins` | `absent` | Extra manifest fields (dependencies, peerDependencies and so on) merged into matching packages' definitions, keyed by package selector. |
| `allowedDeprecatedVersions` | `mapChildWins` | `absent` | Deprecated package versions whose deprecation warning is muted, keyed by package. |
| `publicHoistPattern` | `arrayUnion` | `absent` | Patterns hoisted to the root `node_modules` (unlike `hoistPattern`, which hoists inside the virtual store). |
| `minimumReleaseAgeExclude` | `arrayUnion` | `absent` | Dependencies that always install the newest version, exempt from `minimumReleaseAge`. |
| `supportedArchitectures` | `arrayRecordUnion` | `absent` | Architectures (`os`, `cpu`, `libc`) to install optional dependencies for, whatever the host is. |
| `audit` | `sectionMerge` | `absent` | The `pnpm audit` section: the minimum `level` to report, the advisories to `ignore`, and whether to prune stale ignores. |
| `auditConfig` | `arrayRecordUnion` | `absent` | The deprecated spelling of `audit.ignore`: the GitHub advisory IDs (`ignoreGhsas`) `pnpm audit` ignores. |
| `overrides` | `overrides` | `warn` | This field allows you to instruct pnpm to override any dependency in the dependency graph, including peer dependencies. |
| `peerDependencyRules` | `peerDependencyRules` | `warn` | Deprecated: `peerDependencyRules` only suppresses peer dependency warnings after resolution without changing `peerDependencies`. |
| `strictDepBuilds` | `securityFlag` | `warn` | Exit non-zero when any dependency has an unreviewed build script. |
| `blockExoticSubdeps` | `securityFlag` | `warn` | Only direct dependencies may use exotic sources (git repositories, tarball URLs). |
| `minimumReleaseAge` | `securityMin` | `warn` | Minutes a release must age before pnpm installs it, delaying newly published versions. |
| `allowBuilds` | `allowBuilds` | `warn` | Packages whose build scripts are allowed (`true`) or refused (`false`), by name or `name@version`. |
| `ignoredOptionalDependencies` | `arrayUnion` | `absent` | Deprecated: use `overrides` with `:optional` and `"-"` instead (for example, `"fsevents:optional": "-"` and `"@esbuild/*:optional": "-"`). |
| `update` | `sectionMerge` | `absent` | The `pnpm update` and `pnpm outdated` section: patterns to skip, change intent, GitHub Actions updates. |
| `updateConfig` | `mapChildWins` | `absent` | Deprecated spelling of `update`; use `update`. |
| `catalog` | `mapChildWins` | `warn` | The default catalog: dependency names and the version ranges the `catalog:` protocol resolves to. |
| `minimumReleaseAgeStrict` | `scalar` | `warn` | Whether resolution fails when no version in the requested range satisfies `minimumReleaseAge`. |
| `minimumReleaseAgeIgnoreMissingTime` | `scalar` | `warn` | Skip the `minimumReleaseAge` check for a package whose registry metadata has no `time` field. |
| `trustPolicy` | `scalar` | `warn` | `no-downgrade` makes pnpm fail when a package's trust level dropped compared with earlier releases. |
| `trustPolicyExclude` | `arrayUnion` | `warn` | Package selectors excluded from the trust policy check. |
| `trustPolicyIgnoreAfter` | `scalar` | `warn` | Skip the trust policy check for releases published more than this many minutes ago. |
| `trustLockfile` | `scalar` | `warn` | Skip the supply-chain pass that re-applies `minimumReleaseAge` and `trustPolicy` to the loaded lockfile. |
| `hoist` | `scalar` | `absent` | When `true`, all dependencies are hoisted to `node_modules/.pnpm/node_modules`. |
| `hoistWorkspacePackages` | `scalar` | `absent` | When `true`, workspace projects are hoisting candidates too, not only registry packages. |
| `hoistPattern` | `arrayUnion` | `absent` | Packages hoisted to `node_modules/.pnpm/node_modules`. |
| `shamefullyHoist` | `scalar` | `absent` | Hoist every dependency to the root `node_modules` (a flat layout). |
| `hoistingLimits` | `scalar` | `absent` | How far dependencies are hoisted under `nodeLinker: hoisted`. |
| `modulesDir` | `scalar` | `absent` | Directory dependencies install into instead of `node_modules`. |
| `nodeLinker` | `scalar` | `absent` | Which linker installs packages: `isolated`, `hoisted`, `pnp`, `loaded`, or `{ type: loaded, excluded }`. |
| `symlink` | `scalar` | `absent` | When `false`, pnpm creates the virtual store directory without any symlinks. |
| `enableModulesDir` | `scalar` | `absent` | When `false`, pnpm writes no files to the modules directory (`node_modules`). |
| `virtualStoreDir` | `scalar` | `absent` | Directory of links to the store; every direct and indirect dependency is linked into it. |
| `virtualStoreDirMaxLength` | `scalar` | `absent` | Maximum length of directory names inside the virtual store (`node_modules/.pnpm`). |
| `virtualStoreOnly` | `scalar` | `absent` | Populate the virtual store only: no importer symlinks, hoisting, bin links or lifecycle scripts. |
| `packageImportMethod` | `scalar` | `absent` | How packages are imported from the store into `node_modules`. To disable symlinks change `nodeLinker`, not this. |
| `modulesCacheMaxAge` | `scalar` | `absent` | Minutes after which orphan packages are removed from the modules directory. |
| `dlxCacheMaxAge` | `scalar` | `absent` | Minutes after which the `pnpm dlx` cache expires; until then a repeated dlx call skips installation. |
| `verifyStoreIntegrity` | `scalar` | `warn` | Check a store file's content before linking it into a project's `node_modules`, in case it was modified. |
| `strictStorePkgContentCheck` | `scalar` | `warn` | Verify package content against its name and version, since some registries serve identical content under several names or versions. |
| `lockfile` | `scalar` | `absent` | When `false`, pnpm neither reads nor writes `pnpm-lock.yaml`. |
| `preferFrozenLockfile` | `scalar` | `absent` | When `pnpm-lock.yaml` satisfies the `package.json` dependencies, perform a headless install. |
| `lockfileIncludeTarballUrl` | `scalar` | `absent` | Add the full tarball URL to every `pnpm-lock.yaml` entry. |
| `gitBranchLockfile` | `scalar` | `absent` | Name the generated lockfile after the current branch, to avoid merge conflicts. |
| `mergeGitBranchLockfilesBranchPattern` | `arrayUnion` | `absent` | Branch name patterns whose git-branch lockfiles are merged into the main lockfile on install. |
| `peersSuffixMaxLength` | `scalar` | `absent` | Maximum length of the peer-ID suffix on dependency keys in the lockfile. |
| `sharedWorkspaceLockfile` | `scalar` | `absent` | Whether the workspace uses a single root `pnpm-lock.yaml` (default `true`). |
| `autoInstallPeers` | `scalar` | `absent` | Automatically install missing non-optional peer dependencies. |
| `dedupePeerDependents` | `scalar` | `absent` | Deduplicate packages with peer dependencies after peers are resolved. |
| `dedupePeers` | `scalar` | `absent` | Peer suffixes use `name@version` instead of full dep paths, removing nested suffixes like `(foo@1.0.0(bar@2.0.0))`. |
| `strictPeerDependencies` | `scalar` | `absent` | Commands fail when a peer dependency is missing or invalid in the tree. |
| `resolvePeersFromWorkspaceRoot` | `scalar` | `absent` | Resolve any workspace project's peer dependencies from the root project's dependencies. |
| `dangerouslyAllowAllBuilds` | `scalar` | `warn` | Run every dependency build script (`preinstall`, `install`, `postinstall`) automatically, without approval. |
| `ignoreScripts` | `scalar` | `absent` | Run no scripts defined in the project `package.json` or its dependencies. |
| `childConcurrency` | `scalar` | `absent` | Maximum child processes allocated at once to build `node_modules`. |
| `sideEffectsCache` | `scalar` | `absent` | Use and cache (pre/post)install hook results: a boolean, or `{ read, write, remote, exclude }`. |
| `sideEffectsCacheReadonly` | `scalar` | `absent` | Use the side effects cache when present but never create it for new packages. |
| `nodeOptions` | `scalar` | `absent` | Options passed to Node.js through `NODE_OPTIONS` when running scripts. |
| `verifyDepsBeforeRun` | `scalar` | `absent` | Whether `pnpm run` and `pnpm exec` check the state of dependencies first, and what they do when it is stale: `install`, `warn`, `error`, `prompt`, `true` (check only) or `false`. |
| `enablePrePostScripts` | `scalar` | `absent` | Run `pre` and `post` scripts automatically around the main script. |
| `scriptShell` | `scalar` | `absent` | Shell used to run scripts with `pnpm run`. |
| `shellEmulator` | `scalar` | `absent` | Run scripts in pnpm's built-in cross-platform, bash-like shell. |
| `requiredScripts` | `arrayUnion` | `absent` | Scripts that must exist in every project selected by `pnpm -r run <script>`. |
| `patchedDependencies` | `mapChildWins` | `warn` | Patches to apply to dependencies: keys are `name` or `name@version`, values are patch file paths, relative to the workspace root or absolute. |
| `allowUnusedPatches` | `scalar` | `absent` | When `true`, patches matching no installed dependency warn instead of failing with `ERR_PNPM_UNUSED_PATCH`. |
| `patchesDir` | `scalar` | `absent` | Directory `pnpm patch-commit` writes patch files to; `patches` when unset. |
| `configDependencies` | `mapChildWins` | `absent` | Packages pnpm installs before reading the rest of the configuration, keyed by name, each value a version with its integrity. |
| `injectWorkspacePackages` | `scalar` | `absent` | When `true`, workspace-package resolutions materialize as `file:` (hard-linked copies into the virtual store) instead of `link:` symlinks back to the source. |
| `syncInjectedDepsAfterScripts` | `arrayUnion` | `absent` | The scripts after which pnpm re-syncs injected workspace dependencies into the projects that inject them. |
| `dedupeInjectedDeps` | `scalar` | `absent` | Rewrite injected workspace dependencies back to symlinks when their children are a subset of the target project's direct dependencies. |
| `pmOnFail` | `scalar` | `absent` | Overrides `onFail` of the `packageManager` field and `devEngines.packageManager` when the running pnpm version differs from the declared one. |
| `runtimeOnFail` | `scalar` | `absent` | Overrides `onFail` of `devEngines.runtime` (and `engines.runtime`) in the root `package.json`. |
| `nodeVersion` | `scalar` | `absent` | Node.js version used when checking a package's `engines` field. |
| `nodeDownloadMirrors` | `mapChildWins` | `absent` | Custom Node.js download mirrors, keyed by release channel (`release`, `rc`, `nightly`, ...), each value the complete base URL for its channel. |
| `catalogMode` | `scalar` | `absent` | Whether and how `pnpm add` adds dependencies to the default catalog. |
| `catalogPrune` | `scalar` | `absent` | Whether pnpm prunes catalog entries no project uses; also written as `catalog.unused`. |
| `saveCatalogName` | `scalar` | `absent` | The catalog a newly saved dependency goes into; also written as `catalog.defaultSaveTarget`. |
| `warnUnusedOverrides` | `scalar` | `absent` | Whether pnpm warns about overrides no dependency matches; also written as `overrides.unused`. |
| `cleanupUnusedCatalogs` | `scalar` | `absent` | Former name of `catalogPrune`, which removes catalog entries no project uses; `catalogPrune` wins when both are set. |
| `linkWorkspacePackages` | `scalar` | `absent` | Whether a bare version range resolves to a matching workspace package: `true`, `false`, or `deep` to link in dependencies of dependencies too. |
| `preferWorkspacePackages` | `scalar` | `absent` | When `true`, prefer a workspace package over a registry pick even when the registry version is newer than the workspace one. |
| `saveWorkspaceProtocol` | `scalar` | `absent` | How `pnpm add` and `pnpm update` write a dependency linked to a workspace package: `true` saves `workspace:` with the range, `false` saves the range alone, `rolling` saves `workspace:^`/`workspace:~`. |
| `includeWorkspaceRoot` | `scalar` | `absent` | Whether a recursive command also runs on the workspace root project. |
| `ignoreWorkspaceCycles` | `scalar` | `absent` | Suppress the report a recursive install makes when the selected workspace projects depend on each other in a cycle. |
| `disallowWorkspaceCycles` | `scalar` | `absent` | Make a cycle among the selected workspace projects an error (`ERR_PNPM_DISALLOW_WORKSPACE_CYCLES`) rather than a warning. |
| `workspaceConcurrency` | `scalar` | `absent` | How many projects a recursive command processes at once; a zero or negative value is subtracted from the available parallelism. |
| `auditLevel` | `scalar` | `absent` | The deprecated spelling of `audit.level`: the lowest advisory severity `pnpm audit` reports. |
| `resolutionMode` | `scalar` | `absent` | Resolution algorithm: `highest` (default), `time-based` or `lowest-direct`. |
| `savePrefix` | `scalar` | `absent` | Prefix on versions `pnpm add` saves to `package.json` (`^`, `~` or empty). |
| `saveExact` | `scalar` | `absent` | When set to `true`, `pnpm add` saves the resolved version without a range operator, as the `--save-exact` CLI option does. |
| `tag` | `scalar` | `absent` | Dist-tag `pnpm add` resolves when no version is given. |
| `preferOffline` | `scalar` | `absent` | Prefer the local store on read, falling back to the network on a cache miss. |
| `dedupeDirectDeps` | `scalar` | `absent` | Skip symlinking a dependency into a project's `node_modules` when it is already symlinked in the workspace root's. |
| `deployAllFiles` | `scalar` | `absent` | Copy every file of a deployed or locally installed package, not only the published set. |
| `forceLegacyDeploy` | `scalar` | `absent` | Force `pnpm deploy` to use the legacy install-based implementation even when a shared workspace lockfile is available. |
| `extendNodePath` | `scalar` | `absent` | Set `NODE_PATH` in command shims (the wrapper scripts in `node_modules/.bin`). |
| `preferSymlinkedExecutables` | `scalar` | `absent` | Symlink executables in `node_modules/.bin` instead of writing command shims. |
| `ignoreCompatibilityDb` | `scalar` | `absent` | Skip the built-in compatibility database that automatically patches some packages' dependencies on install. |
| `optimisticRepeatInstall` | `scalar` | `absent` | Run a fast up-to-date check before installing and skip the install when nothing changed. |
| `recursiveInstall` | `scalar` | `absent` | Make `pnpm install` behave like `pnpm install -r`, installing every workspace project. |
| `engineStrict` | `scalar` | `absent` | Fail installation when the project or a dependency's `engines.node` rejects the current Node.js version. |
| `networkConcurrency` | `scalar` | `absent` | Maximum HTTP(S) requests processed at once. |
| `fetchRetries` | `scalar` | `absent` | Times pnpm retries a failed registry fetch. |
| `fetchRetryFactor` | `scalar` | `absent` | Exponential factor of the retry backoff. |
| `fetchRetryMintimeout` | `scalar` | `absent` | Lower bound, in milliseconds, of the retry backoff. |
| `fetchRetryMaxtimeout` | `scalar` | `absent` | Upper bound, in milliseconds, of the retry backoff. |
| `fetchTimeout` | `scalar` | `absent` | Milliseconds an HTTP request may stall without receiving data; the clock resets on every chunk. |
| `gitShallowHosts` | `arrayUnion` | `absent` | Git hosts from which dependencies are cloned shallowly, fetching only the needed commit. |
| `provenance` | `scalar` | `absent` | Whether `pnpm publish` attaches a provenance attestation; unset lets trusted publishing decide. |
| `gitChecks` | `scalar` | `absent` | Before `pnpm publish`, verify the git tree is clean, on the expected branch and up to date (default `true`). |
| `embedReadme` | `scalar` | `absent` | Add the package README to the `readme` field of the packed `package.json` on `pnpm pack` and `pnpm publish`, unless already set. |
| `publishBranch` | `scalar` | `absent` | Branch `pnpm publish` allows when git checks run; unset allows `master` or `main`. |
