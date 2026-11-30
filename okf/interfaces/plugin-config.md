---
type: Interface
title: PnpmConfigPlugin authoring surface
description: The single canonical, statically analyzable PnpmConfigPlugin({...}) call a plugin author writes against.
resource: ../../package/src/define-plugin.ts
x-okfit-kind: api
status: stable
generated:
  by: okfit/claude-code
  at: 2026-11-30T20:43:21Z
sources:
  - id: define-plugin
    resource: ../../package/src/define-plugin.ts
  - id: plugin-index
    resource: ../../package/src/plugin/index.ts
  - id: catalogs-ts
    resource: ../../package/src/catalogs.ts
  - id: drift-guard-test
    resource: ../../package/__test__/types/plugin-config.test-d.ts
tags:
  - architecture
x-okfit-integrity:
  generated:
    body: fda85f04637b517b
---

# PnpmConfigPlugin authoring surface

## What a consumer gets

An author declares catalogs plus the managed pnpm fields in one canonical,
statically analyzable call: `PnpmConfigPlugin(config)`
(`package/src/plugin/index.ts:78`), re-exported from
`package/src/index.ts`.[^plugin-index] Catalogs are inline —
`catalogs: { <name>: { exact?, packages: { <pkg>: range | { range, peer?,
strategy?, source?, exact? } } } }` — keyed by catalog name
(`package/src/catalogs.ts:29-46`).[^catalogs-ts] The catalog types and a
pure `normalizeCatalogs` live in `package/src/catalogs.ts`; the
`PluginConfig`/`FieldInput` types live in
`package/src/define-plugin.ts`.[^catalogs-ts][^define-plugin]

`PluginConfig` (`package/src/define-plugin.ts:31`) is a hand-authored
interface — one `FieldInput<T>` per field — written by hand rather than
derived, specifically so each field can carry rich per-field JSDoc for
authoring DX.[^define-plugin] `overrides` and `catalog` each accept two forms. The flat form is a map of
package to value. The nested form is an object with `rules` (overrides) or
`entries` (catalog) beside the sub-keys `unused`, and for a catalog `mode` and
`defaultSaveTarget`. A value is the nested form exactly when its `rules` or
`entries` key holds a mapping (the kit's `PnpmPackageMap` rule); otherwise it
is a flat map, so `unused`, or a `rules`/`entries` key holding a version, is a
package name. Build-time desugaring turns the
nested form into pnpm's hook-time shape (see
[managed fields](managed-pnpm-fields.md)). A sub-key together with its
twin setting, `catalog` together with `catalogs.default`, a
`value`/`enforcement`/`excludeByRepo` wrapper on `catalog`, or a section
option pnpm refuses (a key beside a mapping `rules`/`entries` that is not an
option, or an option outside its values) fails the build. `catalog` is typed
as the bare setting, so the type refuses the wrapper too. See
[kit-catalog-decides-support](../decisions/kit-catalog-decides-support.md).
`catalog` is the default catalog: `overridesFromCatalogs` pinning, divergence
warnings and `upgrade` discovery apply; `:exact`/`:peers` need
`catalogs.default`. `local.catalog` acts on the default catalog: a bare value
replaces it, and a directive's `union`/`merge`, `difference` and `rewrite`
behave as on a map field (see [local-directive](local-directive.md)). A
`pnpm-workspace.yaml` whose nested sub-key sits beside its twin is read with
the sub-key winning, as pnpm does; config and `local` refuse it.

`FieldInput<T>` (`define-plugin.ts:10`) is
either a bare `T` or `{ value, enforcement }`, letting an author override
the default enforcement per field.[^define-plugin]

## What stays stable

- Because `PluginConfig` is hand-authored rather than derived, it is kept
  in lockstep with the policy table and the pnpm settings catalog (see
  [field-policy](../models/field-policy.md)) by the compile-time
  drift guard at `package/__test__/types/plugin-config.test-d.ts`, so an
  author-visible field's shape cannot silently widen, narrow, or drop
  without `typecheck` failing.[^drift-guard-test]
- `overridesFromCatalogs` (`OverridesFromCatalogs`, exported from
  `package/src/plugin/overrides-from-catalogs.ts`) is a top-level build-time
  directive, not a pnpm field: `freeze` folds the entries it derives under
  `overrides` and it leaves no trace in `base`, `manifest` or
  `pnpm-workspace.yaml` under its own name. It does change the frozen
  catalog: every member it pins ships the exact pinned version in place of
  its authored range (the `:peers` catalog keeps the peer range), while the
  authored config keeps the range `upgrade` reads. The drift guard excludes it from key coverage
  alongside `name`, `local` and `catalogs`, and `local` does not accept it.
- A catalog declaration with `exact: true` also ships a derived
  `<name>:exact` catalog: each entry's range with its operator stripped
  (`^0.34.0` → `0.34.0`), so a dependent writing `catalog:<name>:exact`
  publishes an exact version that still follows the catalog. Only a single
  `^`, `~`, `>=`, `=` or bare comparator derives; any other range fails the
  build unless its entry sets `exact: "<version>"` (a plain version, and
  only on a range `upgrade` never rewrites; a partial like `^1.2` must be
  written in full instead) or `exact: false` (left out). An
  entry `exact` in a catalog that has not opted in also fails. Where
  `overridesFromCatalogs` pins a member, `:exact` names the pinned version,
  and a winning override that is not an exact version fails the build for
  a member `:exact` holds.
  Like `:peers`, the derived catalog is never a declaration: neither
  catalog directive accepts it, and `upgrade` never sees it. See
  [exact catalog variant](../decisions/exact-catalog-variant.md).
- `sync?: SyncConfig` is a top-level, CLI-only block: it configures
  `rolldown-pnpm-config sync` and is read statically like `local`. It is not
  a pnpm setting, so it never reaches `base`, `manifest` or the pnpmfile, and
  `local` does not accept it. See [sync config](#the-sync-block) below.
- `name: string` (`package/src/define-plugin.ts`) is a required
  top-level field — plugin metadata, never written to
  `pnpm-workspace.yaml` and not a descriptor field; see
  [{ base, manifest, name } contract](base-manifest-name.md).[^define-plugin]
  `local` does not accept it either: `local.name` is a type error.
- `local` accepts `localPatchesDir` plus every managed setting, `catalogs`
  included, each as a bare value or a [LocalDirective](local-directive.md).
  `export` and `preview` apply only the keys that are managed workspace
  settings (`WORKSPACE_FIELDS`); `localPatchesDir` steers patch discovery
  and never reaches `pnpm-workspace.yaml`, and any other non-setting key a
  config carries at run time is ignored.

### The three key-checked-only fields

Three fields are checked by the drift guard for key presence only, not
value-level type equivalence, because each carries authoring shape the
descriptor schema does not model (`plugin-config.test-d.ts:8-12`):[^drift-guard-test]

- **`catalogs`** — authored as inline declarations, not through a
  descriptor schema shape at all.
- **`publicHoistPattern`** — additionally accepts
  `{ value, excludeByRepo }` (`package/src/define-plugin.ts:78-84`), and
  the schema does not model the `excludeByRepo` refine.
- **`peerDependencyRules`** — carries the build-time
  `allowedVersionsFromCatalogs` directive (`define-plugin.ts:99-103`) that
  the schema does not model.

Each stays fully covered by the guard's *key* check
(`_AssertKeyCoverage`, `plugin-config.test-d.ts:44-49`) — dropping one from
`PluginConfig` entirely still fails `typecheck` — only the per-value
comparison (`_AssertNoValueDrift`, `plugin-config.test-d.ts:51-66`) is
skipped for these three.[^drift-guard-test]

### The sync block

`SyncConfig` (`package/src/define-plugin.ts`) holds the per-repository
settings of the [sync command](sync-command.md):[^define-plugin]

- `catalog: string` — the catalog `sync` owns; it must be declared in
  `catalogs`. `sync` moves its entries for the members to the versions the
  members' next release will publish.
- `members.scope: string` — a non-empty glob over package **names** (for
  example `"@effected/*"`) selecting the members a catalog must carry. An
  empty scope is a usage error; a scope that matches no workspace package
  fails membership (`SyncWorkspaceError`) instead of passing on an empty set.
- `members.packages?: string[]` — globs over workspace-relative package
  **paths** (for example `"packages/*"`), not names, narrowing which
  workspace packages are discovered; omitted, every workspace package in the
  scope is considered.
- `members.exclude?: string[]` — package names or globs over names left out
  of the scope. The plugin's own package is always excluded.
- `changeset?: { path?, bump? }` — the running-list changeset (default
  `.changeset/catalog-sync.md`, bump `patch`).
- `commit?: { scope?, messagePath? }` — the commit scope (default the
  catalog name) and the message file (default
  `.changeset/catalog-sync.commit.txt`).
- `floors?: boolean` — manage `.changeset/breaking-floor-*.md` (default
  `false`). `sync --check` reports a floor section only when those files
  differ from what the release plan derives; a write-mode `sync` raises them,
  writing or deleting the files, before it reads the plan.
- `local?: { pnpmfile?, catalogs? }` — for `--local`: the built pnpmfile
  (default `dist/prod/npm/pkg/pnpmfile.mjs`) and the catalogs compared with
  `pnpm-workspace.yaml` (default every served catalog except the sync
  catalog and its derived `:peers` and `:exact` twins).

Unknown keys are rejected, and a config with no `sync` block, or one the
CLI cannot read a `PnpmConfigPlugin(...)` call from, fails the command as a
usage error.

## What is not part of the promise

- How `PnpmConfigPlugin` turns the declared config into `{ base, manifest,
  name }` — the `freeze` validation step (`package/src/plugin/freeze.ts`)
  — is build-time machinery behind this authoring surface, not part of
  the contract an author writes against.
- An earlier three-entry-point authoring shape is gone; only the one
  consolidated `PnpmConfigPlugin({...})` call is current.

[^define-plugin]: define-plugin
[^plugin-index]: plugin-index
[^catalogs-ts]: catalogs-ts
[^drift-guard-test]: drift-guard-test
