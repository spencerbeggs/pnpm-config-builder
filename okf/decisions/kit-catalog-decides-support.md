---
type: Decision
title: The kit's settings catalog decides what the plugin supports
description: What pnpm 12 accepts, as the kit's settings catalog describes it, is what the plugin supports; a kit change that breaks the plugin's public contract ships as a major, and the nested overrides and catalog forms are desugared at build time into the shape pnpm's hook receives.
status: stable
tags:
  - architecture
  - compat
generated:
  by: okfit/claude-code
  at: 2026-12-01T01:54:03Z
sources:
  - id: freeze
    resource: ../../package/src/plugin/freeze.ts
  - id: registry
    resource: ../../package/src/registry.ts
  - id: install-test
    resource: ../../package/__test__/integration/second-forms-install.int.test.ts
  - id: owner
    resource: conversation with the repository owner
    author: human:spencer
    last_modified: 2026-11-30T00:00:00Z
  - id: scratch
    resource: scratch pnpm 12.24 workspace, run 2026-11-30
x-okfit-integrity:
  generated:
    body: efc153621e93fcec
  verified:
    by: human:spencer
    at: 2026-11-30T23:59:17Z
    content: 6e39e728b220f1e0
verified:
  - by: human:spencer
    at: 2026-11-30T23:59:17Z
---

# The kit's settings catalog decides what the plugin supports

## Context

This extends [pnpm setting facts come from the kit's settings
catalog](settings-catalog-from-the-kit.md), which moved every setting's
schema and locations to `@effected/pnpm/settings`. The kit's catalog now
describes two second forms pnpm 12 accepts in `pnpm-workspace.yaml`:
`overrides: { rules, unused }` and `catalog: { entries, mode,
defaultSaveTarget, unused }`. A scratch pnpm 12.24 workspace showed what
pnpm does with them:[^scratch]

- pnpm desugars both before `updateConfig` runs. The hook receives a flat
  `overrides` map plus `warnUnusedOverrides`, and `catalogs.default` plus
  `catalogMode`; it never sees a `catalog` key.
- From the hook, `overrides` is accepted in either form, but a returned
  `catalog` key is ignored: only `catalogs.default` applies. The plugin's
  managed `catalog` field therefore never took effect at install.
- A workspace file that holds both `catalog` and `catalogs.default` fails
  ("The 'default' catalog was defined multiple times").

## Decision

The kit's settings catalog decides what the plugin supports. When a kit
change breaks the plugin's public contract, the plugin ships a major; the
owner ruled this where correct behaviour outranks byte-identical
output.[^owner]

The nested forms are desugared at build time, in `freeze`, into the shape
pnpm's hook receives, and the runtime is unchanged.[^freeze]
`overrides.rules` becomes `overrides`, `overrides.unused` becomes
`warnUnusedOverrides`, `catalog.entries` becomes `catalogs.default`, and
`catalog.mode`, `catalog.defaultSaveTarget` and `catalog.unused` become
`catalogMode`, `saveCatalogName` and `catalogPrune`. The three settings that
carry the second-form twins (`warnUnusedOverrides`, `catalogPrune`,
`saveCatalogName`) are managed fields.[^registry]

`catalog` is the default catalog, not a shorthand: `freeze` folds it as
`{ packages: entries }` before `normalizeCatalogs`, so divergence warnings,
`upgrade` discovery and a `sync` pair naming `default` all apply to it. The
`:exact` and `:peers` variants and `families` do not: they need a
declaration's `exact: true`, `{ dependency, peer }` entries or a `families`
list, which the kit's `catalog` type does not admit, so they need
`catalogs.default` (see [catalog families](catalog-families.md)). Which form a value is comes
from the kit's `PnpmPackageMap`: the nested form exactly when `rules` or
`entries` holds a mapping. A sub-key together with its twin,
or `catalog` together with `catalogs.default`, fails the build naming both
keys.

## Alternatives considered

- Unwrap at runtime. This puts parsing in the zero-dependency runtime for a
  shape the local config never arrives in, and leaves `catalog` dead.
- Accept only `rules` and `entries`. This falls short of the policy: the
  kit's catalog describes `unused`, `mode` and `defaultSaveTarget`, and
  pnpm 12 reads them.
- Treat `catalog` as a shorthand for the default catalog only. This leaves
  two tiers of default catalog, one with variants and upgrade discovery
  and one without.

## Consequences

- A real pnpm 12.24 install proves the nested forms and the default catalog
  apply.[^install-test]
- The shipped payload never carries `catalog`, and `base.overrides` is
  always flat.
- Export writes the default catalog in the spelling the consumer's file
  already uses and merges it per package; named catalogs merge per package
  too, as install does, unless `local.catalogs` is a `rewrite` directive.

[^freeze]: freeze
[^registry]: registry
[^install-test]: install-test
[^owner]: owner
[^scratch]: scratch
