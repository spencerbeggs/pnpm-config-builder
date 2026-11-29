# Plugin options

Every key `PnpmConfigPlugin({...})` accepts, and what each does. The
config is read statically by the CLI and frozen at build time into a
`{ base, manifest, name }` payload for the pnpmfile. Types come from
`PluginConfig` in `define-plugin.ts`; where its TSDoc and the code disagree,
this file follows the code.

## Top-level keys

Besides the managed pnpm settings (see "Managed settings" below), the config
takes five keys. Any other key that is a pnpm 12 setting the plugin does not
manage fails the build.

| Key | Type | Meaning |
| --- | --- | --- |
| `name` | `string`, required | Identifier for the config dependency; tags runtime warnings as `[name]`. Conventionally the package's npm name. Never written to `pnpm-workspace.yaml` |
| `catalogs` | `Record<string, CatalogDeclaration>`, required | The catalogs served to consumers, keyed by catalog name. Keep the literal inline |
| `sync` | `SyncConfig` | Settings for `rolldown-pnpm-config sync`. CLI-only: never reaches `base` or the pnpmfile |
| `local` | object | Export-only overrides for `pnpm:export`. Ignored by the build and the pnpmfile |
| `overridesFromCatalogs` | directive or array | Derive `overrides` from a catalog. Build-time only; `local` does not accept it |

### `catalogs`

Each catalog is `{ exact?, packages: { <pkg>: spec } }`. A `spec` is a bare
range string, or an object:

| Spec field | Meaning |
| --- | --- |
| `range` | The install range (required in the object form) |
| `peer` | A materialized peer range. Emitted verbatim into the `<name>:peers` twin (colon-delimited), which exists only when at least one entry sets it |
| `strategy` | `"lock"`, `"lock-minor"` or `"interop"`: how `upgrade` recomputes `peer` when `range` moves. CLI-only |
| `source` | `"registry"` (default) or `"workspace"`: where `upgrade` and `sync` read the next version. `"workspace"` uses current manifest versions overlaid with pending changesets. CLI-only |
| `exact` | The entry's value in `<name>:exact`, or `false` to leave it out. Valid only when the catalog sets `exact: true`; a plain version is rejected where one derives from `range` |

Catalog field `exact: true` also emits `<name>:exact`: each range with its
operator stripped (`^0.34.0` becomes `0.34.0`). Only one comparator (`^`, `~`,
`>=`, `=` or none) on one version derives; any other range fails the build
unless the entry sets `exact`. A consumer writes `catalog:<name>:exact`. The
`:peers` and `:exact` twins are never declarations: neither directive nor
`upgrade` accepts them as a catalog name.

### `sync`

Unknown keys are rejected, and `sync` with no block is a usage error (exit 64)
when the CLI needs it. `members.scope` and `members.exclude` match package
names. `members.packages` matches workspace-relative paths (not names, despite
its TSDoc). A member counts when its `publishConfig.access` is `"public"`; the
plugin package is always excluded.

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `catalog` | `string`, required | none | The catalog `sync` owns and rewrites |
| `members` | object, required | none | Which workspace packages are synced |
| `members.scope` | `string`, required | none | Package-name glob selecting members, e.g. `"@acme/*"` |
| `members.packages` | `string[]` | every workspace package | Globs over workspace-relative paths (`"packages/*"`) narrowing discovery |
| `members.exclude` | `string[]` | `[]` | Package names or name globs left out of the scope |
| `changeset` | object | see below | The running-list changeset |
| `changeset.path` | `string` | `.changeset/catalog-sync.md` | Where the running list is written |
| `changeset.bump` | `"patch" \| "minor"` | `"patch"` | The plugin's bump in the running list |
| `commit` | object | see below | The commit message `sync` writes |
| `commit.scope` | `string` | the `catalog` name | Scope of `chore(<scope>): sync catalog to the next release versions` |
| `commit.messagePath` | `string` | `.changeset/catalog-sync.commit.txt` | Where the message file is written |
| `floors` | `boolean` | `false` | Check breaking-floor changesets (`.changeset/breaking-floor-*.md`). A write-mode `sync` also raises them, not only reports |
| `local` | object | see below | The `sync --local` gate |
| `local.pnpmfile` | `string` | `dist/prod/npm/pkg/pnpmfile.mjs` | The built pnpmfile `--local` imports, relative to the plugin package |
| `local.catalogs` | `string[]` | every served catalog except `<catalog>` and `<catalog>:peers` | The catalogs `--local` compares with `pnpm-workspace.yaml` |

### `local`

Export-only. Keys are `localPatchesDir` plus any other config key except
`overridesFromCatalogs` and `sync`. A value is a bare value, which replaces the
generated one, or a `LocalDirective` (see below).

| Key | Meaning |
| --- | --- |
| `local.localPatchesDir` | Root searched for distributed patches. Default `public/patches/` beside the build file. The local-only `patches/` folder detection is independent |

### `overridesFromCatalogs`

One directive or an array. Pins every selected member of a catalog to its exact
catalog version across the whole consumer graph, merged under `overrides` at
build time. An authored `overrides` entry wins on a selector clash. A pinned
member's catalog value is frozen to the pinned version in the shipped output;
the authored range stays what `upgrade` rewrites.

| Field | Default | Meaning |
| --- | --- | --- |
| `catalog` | required | The catalog whose members are pinned |
| `include` | every member | Names or globs (`@effect/*`) to pin; the rest are skipped. Empty list is rejected |
| `exclude` | none | Names or globs left out; wins over `include` |
| `scope` | `"line"` | `"line"` selects `name@^X.0.0` (the member's release line); `"any"` emits the bare name, pinning every request |

Every `include` or `exclude` entry must match a member, or the build throws.
Prerelease and compound-range members are skipped rather than widened.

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
| `error` | Throws on the first divergence and fails the install |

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
| `{ strategy: "difference", value }` | Removes `value`'s keys or elements from the managed record or array |
| `{ strategy: "merge", value }` | Same as `union`; used for `patchedDependencies` to upsert owned keys |
| `{ strategy: "rewrite" }` | No value: keeps the managed value, and opts a union field out of keeping the file's entries |
| `preserve` | `overrides` only. Protocols whose existing file entries are kept (default `file`, `link`, `workspace`, `portal`) |

Fields whose strategy is `arrayUnion` or `arrayRecordUnion` also keep the
existing `pnpm-workspace.yaml` entries on export, as install does, unless the
directive is `rewrite`. A directive is recognized only when its keys are a
non-empty subset of `value`, `strategy`, `preserve`.

## Specially shaped settings

| Setting | Extra shape |
| --- | --- |
| `publicHoistPattern` | Wrapped form adds `excludeByRepo: { [consumingRepoName]: patterns[] }`. The key is the consuming repo's root `package.json` name; its patterns are dropped from the merged list in that repo only |
| `overrides` | A plain `Record<string, string>`. Fed by `overridesFromCatalogs`; setting only the directive still creates `overrides` |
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
| `packageExtensions` | `mapChildWins` | `absent` | The `packageExtensions` fields offer a way to extend the existing package definitions with additional information. |
| `allowedDeprecatedVersions` | `mapChildWins` | `absent` | This setting allows muting deprecation warnings of specific packages. |
| `publicHoistPattern` | `arrayUnion` | `absent` | Patterns hoisted to the root `node_modules` (unlike `hoistPattern`, which hoists inside the virtual store). |
| `minimumReleaseAgeExclude` | `arrayUnion` | `absent` | Dependencies that always install the newest version, exempt from `minimumReleaseAge`. |
| `supportedArchitectures` | `arrayRecordUnion` | `absent` | Architectures (`os`, `cpu`, `libc`) to install optional dependencies for, whatever the host is. |
| `audit` | `sectionMerge` | `absent` | The `pnpm audit` section: the minimum `level` to report, the advisories to `ignore`, and whether to prune stale ignores. |
| `auditConfig` | `arrayRecordUnion` | `absent` | The deprecated spelling of `audit.ignore`: the GitHub advisory IDs (`ignoreGhsas`) `pnpm audit` ignores. |
| `overrides` | `overrides` | `warn` | This field allows you to instruct pnpm to override any dependency in the dependency graph, including peer dependencies. |
| `peerDependencyRules` | `peerDependencyRules` | `warn` | Deprecated: `peerDependencyRules` only suppresses peer dependency warnings after resolution without changing `peerDependencies`. |
| `strictDepBuilds` | `securityFlag` | `warn` | Exit non-zero when any dependency has an unreviewed build script. |
| `blockExoticSubdeps` | `securityFlag` | `warn` | Only direct dependencies may use exotic sources (git repositories, tarball URLs). |
| `minimumReleaseAge` | `securityMin` | `warn` | To reduce the risk of installing compromised or defective packages, you can delay the installation of newly published versions. |
| `allowBuilds` | `allowBuilds` | `warn` | Packages whose build scripts are allowed (`true`) or refused (`false`), by name or `name@version`. |
| `ignoredOptionalDependencies` | `arrayUnion` | `absent` | Deprecated: use `overrides` with `:optional` and `"-"` instead (for example, `"fsevents:optional": "-"` and `"@esbuild/*:optional": "-"`). |
| `update` | `sectionMerge` | `absent` | Settings in this section tune the `pnpm update` and `pnpm outdated` commands. |
| `updateConfig` | `mapChildWins` | `absent` | Deprecated spelling of `update`; use `update`. |
| `catalog` | `mapChildWins` | `warn` | The default catalog: dependency names and the version ranges the `catalog:` protocol resolves to. |
| `minimumReleaseAgeStrict` | `scalar` | `warn` | Controls how pnpm behaves when no version of a dependency satisfies the `minimumReleaseAge` constraint within the requested range. |
| `minimumReleaseAgeIgnoreMissingTime` | `scalar` | `warn` | Skip the `minimumReleaseAge` check for a package whose registry metadata has no `time` field. |
| `trustPolicy` | `scalar` | `warn` | When set to `no-downgrade`, pnpm will fail if a package's trust level has decreased compared to previous releases. |
| `trustPolicyExclude` | `arrayUnion` | `warn` | A list of package selectors that should be excluded from the trust policy check. |
| `trustPolicyIgnoreAfter` | `scalar` | `warn` | Allows ignoring the trust policy check for packages published more than the specified number of minutes ago. |
| `trustLockfile` | `scalar` | `warn` | Skip the supply-chain pass that re-applies `minimumReleaseAge` and `trustPolicy` to the loaded lockfile. |
| `hoist` | `scalar` | `absent` | When `true`, all dependencies are hoisted to `node_modules/.pnpm/node_modules`. |
| `hoistWorkspacePackages` | `scalar` | `absent` | When `true`, the projects of the workspace are hoisting candidates too, not only the packages that come from a registry. |
| `hoistPattern` | `arrayUnion` | `absent` | Tells pnpm which packages should be hoisted to `node_modules/.pnpm/node_modules`. |
| `shamefullyHoist` | `scalar` | `absent` | Hoist every dependency to the root `node_modules` (a flat layout). |
| `hoistingLimits` | `scalar` | `absent` | Controls how far dependencies are hoisted when using `nodeLinker: hoisted`. |
| `modulesDir` | `scalar` | `absent` | The directory in which dependencies will be installed (instead of `node_modules`). |
| `nodeLinker` | `scalar` | `absent` | Defines what linker installs Node packages: `isolated`, `hoisted`, `pnp`, `loaded`, or the loaded-linker object `{ type: loaded, excluded }`. |
| `symlink` | `scalar` | `absent` | When `symlink` is set to `false`, pnpm creates a virtual store directory without any symlinks. |
| `enableModulesDir` | `scalar` | `absent` | When `false`, pnpm will not write any files to the modules directory (`node_modules`). |
| `virtualStoreDir` | `scalar` | `absent` | The directory with links to the store. |
| `virtualStoreDirMaxLength` | `scalar` | `absent` | Sets the maximum allowed length of directory names inside the virtual store directory (`node_modules/.pnpm`). |
| `virtualStoreOnly` | `scalar` | `absent` | When set to `true`, pnpm populates the virtual store without creating importer symlinks, hoisting, bin links, or running lifecycle scripts. |
| `packageImportMethod` | `scalar` | `absent` | Controls the way packages are imported from the store (if you want to disable symlinks inside `node_modules`, then you need to change the [nodeLinker] setting, not this one). |
| `modulesCacheMaxAge` | `scalar` | `absent` | The time in minutes after which orphan packages from the modules directory should be removed. |
| `dlxCacheMaxAge` | `scalar` | `absent` | The time in minutes after which dlx cache expires. |
| `verifyStoreIntegrity` | `scalar` | `warn` | By default, if a file in the store has been modified, the content of this file is checked before linking it to a project's `node_modules`. |
| `strictStorePkgContentCheck` | `scalar` | `warn` | Some registries allow the exact same content to be published under different package names and/or versions. |
| `lockfile` | `scalar` | `absent` | When `false`, pnpm neither reads nor writes `pnpm-lock.yaml`. |
| `preferFrozenLockfile` | `scalar` | `absent` | When set to `true` and the available `pnpm-lock.yaml` satisfies the `package.json` dependencies directive, a headless installation is performed. |
| `lockfileIncludeTarballUrl` | `scalar` | `absent` | Add the full URL to the package's tarball to every entry in `pnpm-lock.yaml`. |
| `gitBranchLockfile` | `scalar` | `absent` | When set to `true`, the generated lockfile name after installation will be named based on the current branch name to completely avoid merge conflicts. |
| `mergeGitBranchLockfilesBranchPattern` | `arrayUnion` | `absent` | This configuration matches the current branch name to determine whether to merge all git branch lockfile files. |
| `peersSuffixMaxLength` | `scalar` | `absent` | Max length of the peer IDs suffix added to dependency keys in the lockfile. |
| `sharedWorkspaceLockfile` | `scalar` | `absent` | Whether the workspace uses a single root `pnpm-lock.yaml`. |
| `autoInstallPeers` | `scalar` | `absent` | When `true`, any missing non-optional peer dependencies are automatically installed. |
| `dedupePeerDependents` | `scalar` | `absent` | When this setting is set to `true`, packages with peer dependencies will be deduplicated after peers resolution. |
| `dedupePeers` | `scalar` | `absent` | When enabled, peer dependency suffixes use version-only identifiers (`name@version`) instead of full dep paths, eliminating nested suffixes like `(foo@1.0.0(bar@2.0.0))`. |
| `strictPeerDependencies` | `scalar` | `absent` | If this is enabled, commands will fail if there is a missing or invalid peer dependency in the tree. |
| `resolvePeersFromWorkspaceRoot` | `scalar` | `absent` | When enabled, dependencies of the root workspace project are used to resolve peer dependencies of any projects in the workspace. |
| `dangerouslyAllowAllBuilds` | `scalar` | `warn` | If set to `true`, all build scripts (e.g. |
| `ignoreScripts` | `scalar` | `absent` | Do not execute any scripts defined in the project `package.json` and its dependencies. |
| `childConcurrency` | `scalar` | `absent` | The maximum number of child processes to allocate simultaneously to build node_modules. |
| `sideEffectsCache` | `scalar` | `absent` | Use and cache the results of (pre/post)install hooks. |
| `sideEffectsCacheReadonly` | `scalar` | `absent` | Only use the side effects cache if present, do not create it for new packages. |
| `nodeOptions` | `scalar` | `absent` | Options to pass through to Node.js via the `NODE_OPTIONS` environment variable. |
| `verifyDepsBeforeRun` | `scalar` | `absent` | Whether `pnpm run` and `pnpm exec` check the state of dependencies first, and what they do when it is stale: `install`, `warn`, `error`, `prompt`, `true` (check only) or `false`. |
| `enablePrePostScripts` | `scalar` | `absent` | When `true`, pnpm will run any pre/post scripts automatically. |
| `scriptShell` | `scalar` | `absent` | The shell to use for scripts run with the `pnpm run` command. |
| `shellEmulator` | `scalar` | `absent` | When `true`, pnpm will use its built-in cross-platform, bash-like shell to execute scripts. |
| `requiredScripts` | `arrayUnion` | `absent` | Scripts that must exist in every project selected by `pnpm -r run <script>`. |
| `patchedDependencies` | `mapChildWins` | `warn` | Patches to apply to dependencies: keys are `name` or `name@version`, values are patch file paths, relative to the workspace root or absolute. |
| `allowUnusedPatches` | `scalar` | `absent` | When `true`, configured patches that don't match any installed dependency produce a warning instead of failing the install with `ERR_PNPM_UNUSED_PATCH`. |
| `patchesDir` | `scalar` | `absent` | The directory `pnpm patch-commit` writes generated patch files to; `patches` when unset. |
| `configDependencies` | `mapChildWins` | `absent` | Packages pnpm installs before reading the rest of the configuration, keyed by name, each value a version with its integrity. |
| `injectWorkspacePackages` | `scalar` | `absent` | When `true`, workspace-package resolutions materialize as `file:` (hard-linked copies into the virtual store) instead of `link:` symlinks back to the source. |
| `syncInjectedDepsAfterScripts` | `arrayUnion` | `absent` | The scripts after which pnpm re-syncs injected workspace dependencies into the projects that inject them. |
| `dedupeInjectedDeps` | `scalar` | `absent` | When `true`, injected workspace dependencies whose materialised children turn out to be a subset of the target workspace project's own direct dependencies get rewritten back to symlinks. |
| `pmOnFail` | `scalar` | `absent` | Overrides the `onFail` behavior of both the `packageManager` field and `devEngines.packageManager` when the running pnpm version does not match the declared one. |
| `runtimeOnFail` | `scalar` | `absent` | Overrides the `onFail` field of `devEngines.runtime` (and `engines.runtime`) in the root project's `package.json`. |
| `nodeVersion` | `scalar` | `absent` | The Node.js version to use when checking a package's `engines` setting. |
| `nodeDownloadMirrors` | `mapChildWins` | `absent` | Custom Node.js download mirrors, keyed by release channel (`release`, `rc`, `nightly`, ...), each value the complete base URL for its channel. |
| `catalogMode` | `scalar` | `absent` | Controls if and how dependencies are added to the default catalog, when running `pnpm add`. |
| `cleanupUnusedCatalogs` | `scalar` | `absent` | The former name of `catalogPrune`; `catalogPrune` wins when a file sets both. |
| `linkWorkspacePackages` | `scalar` | `absent` | Whether a bare version range resolves to a matching workspace package: `true`, `false`, or `deep` to link in dependencies of dependencies too. |
| `preferWorkspacePackages` | `scalar` | `absent` | When `true`, prefer a workspace package over a registry pick even when the registry version is newer than the workspace one. |
| `saveWorkspaceProtocol` | `scalar` | `absent` | How `pnpm add` and `pnpm update` write a dependency linked to a workspace package: `true` saves `workspace:` with the range, `false` saves the range alone, `rolling` saves `workspace:^`/`workspace:~`. |
| `includeWorkspaceRoot` | `scalar` | `absent` | Whether a recursive command also runs on the workspace root project. |
| `ignoreWorkspaceCycles` | `scalar` | `absent` | Suppress the report a recursive install makes when the selected workspace projects depend on each other in a cycle. |
| `disallowWorkspaceCycles` | `scalar` | `absent` | Make a cycle among the selected workspace projects an error (`ERR_PNPM_DISALLOW_WORKSPACE_CYCLES`) rather than a warning. |
| `workspaceConcurrency` | `scalar` | `absent` | How many projects a recursive command processes at once; a zero or negative value is subtracted from the available parallelism. |
| `auditLevel` | `scalar` | `absent` | The deprecated spelling of `audit.level`: the lowest advisory severity `pnpm audit` reports. |
| `resolutionMode` | `scalar` | `absent` | When `resolutionMode` is set to `time-based`, dependencies will be resolved the following way. |
| `savePrefix` | `scalar` | `absent` | Configure how versions of packages installed to a `package.json` file get prefixed. |
| `saveExact` | `scalar` | `absent` | When set to `true`, `pnpm add` saves the resolved version without a range operator, as the `--save-exact` CLI option does. |
| `tag` | `scalar` | `absent` | If you `pnpm add` a package and you don't provide a specific version, pnpm saves the first of these that exists. |
| `preferOffline` | `scalar` | `absent` | Prefer the local store on read, fall back to the network on a cache miss. |
| `dedupeDirectDeps` | `scalar` | `absent` | When set to `true`, dependencies that are already symlinked to the root `node_modules` directory of the workspace will not be symlinked to subproject `node_modules` directories. |
| `deployAllFiles` | `scalar` | `absent` | When deploying a package or installing a local package, all files of the package are copied. |
| `forceLegacyDeploy` | `scalar` | `absent` | Force `pnpm deploy` to use the legacy install-based implementation even when a shared workspace lockfile is available. |
| `extendNodePath` | `scalar` | `absent` | When `true`, pnpm sets the `NODE_PATH` environment variable in command shims (the wrapper scripts created in `node_modules/.bin`). |
| `preferSymlinkedExecutables` | `scalar` | `absent` | Create symlinks to executables in `node_modules/.bin` instead of command shims. |
| `ignoreCompatibilityDb` | `scalar` | `absent` | During installation the dependencies of some packages are automatically patched. |
| `optimisticRepeatInstall` | `scalar` | `absent` | When enabled, a fast check will be performed before proceeding to installation. |
| `recursiveInstall` | `scalar` | `absent` | If this is enabled, the primary behaviour of `pnpm install` becomes that of `pnpm install -r`, meaning the install is performed on all workspace or subdirectory packages. |
| `engineStrict` | `scalar` | `absent` | If this is enabled, installation fails when the project or a dependency declares an `engines.node` range that does not accept the current Node.js version. |
| `networkConcurrency` | `scalar` | `absent` | Controls the maximum number of HTTP(S) requests to process simultaneously. |
| `fetchRetries` | `scalar` | `absent` | How many times to retry if pnpm fails to fetch from the registry. |
| `fetchRetryFactor` | `scalar` | `absent` | The exponential factor for retry backoff. |
| `fetchRetryMintimeout` | `scalar` | `absent` | The lower bound (in milliseconds) of the retry exponential backoff. |
| `fetchRetryMaxtimeout` | `scalar` | `absent` | The upper bound (in milliseconds) of the retry exponential backoff. |
| `fetchTimeout` | `scalar` | `absent` | How long an HTTP request may go without making progress. |
| `gitShallowHosts` | `arrayUnion` | `absent` | When fetching dependencies that are Git repositories, if the host is listed in this setting, pnpm will use shallow cloning to fetch only the needed commit, not all the history. |
| `provenance` | `scalar` | `absent` | Whether `pnpm publish` attaches a provenance attestation. |
| `gitChecks` | `scalar` | `absent` | When `true` (the default), `pnpm publish` verifies the git working tree is clean, on the expected branch, and up to date with the remote before publishing. |
| `embedReadme` | `scalar` | `absent` | When set to `true`, `pnpm pack` and `pnpm publish` add the content of the package's README file to the `readme` field of the packed `package.json`, unless that field is already set. |
| `publishBranch` | `scalar` | `absent` | The branch `pnpm publish` allows when git checks run. |
