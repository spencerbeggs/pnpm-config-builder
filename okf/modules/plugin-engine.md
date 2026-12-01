---
type: Module
title: Plugin engine
description: The build-time engine — PnpmConfigPlugin, the memoized freeze step, and virtual-module serialization.
resource: ../../package/src/plugin
x-okfit-kind: package
status: stable
generated:
  by: okfit/claude-code
  at: 2026-12-01T01:54:03Z
sources:
  - id: plugin-index
    resource: ../../package/src/plugin/index.ts
  - id: freeze
    resource: ../../package/src/plugin/freeze.ts
  - id: serialize
    resource: ../../package/src/plugin/serialize.ts
  - id: families
    resource: ../../package/src/plugin/families.ts
x-okfit-integrity:
  generated:
    body: b7777c62bf83b5c9
---

# Plugin engine

## Boundary

`PnpmConfigPlugin(config)` (`package/src/plugin/index.ts`) is constructed
with the inline `PluginConfig` object and serves two virtual modules to the
bundler: the pnpmfile and a standalone catalogs module. It is a standard
tsdown/rolldown plugin with no hard dependency on `@savvy-web/bundler`. This
is the only place Effect runs (`freeze`, `@internal`,
`package/src/plugin/freeze.ts:56`); the runtime it serializes into is
zero-dependency (see [runtime](runtime.md)). The Effect freeze runs once and
is memoized on the plugin closure, because the bundler invokes the plugin
across several passes and the validate-freeze-manifest work must not repeat
(`package/src/plugin/index.ts:31`).[^plugin-index]

## What crosses the boundary

`freeze` validates `config.name` (non-empty, else a `ConfigError`,
`package/src/plugin/freeze.ts:14,70`), refuses a catalog declaration whose
`packages` holds that `name` (`selfCataloguedEntry`: a plugin never serves
itself, whatever the entry's `source`, which also covers the `:peers` and
`:exact` twins and the default catalog) and validates each declared field against its
pnpm 12 catalog schema (`@effected/pnpm/settings`), and emits three plain-data values: `base` (field
to frozen value), `manifest` (field to `{ strategy, enforcement, options?
}`) and `name` (the validated string, `package/src/plugin/freeze.ts:58`).[^freeze]
`catalogs` is special-cased — `freeze` runs `normalizeCatalogs` (imported at
`package/src/plugin/freeze.ts:2` from `package/src/catalogs.ts`) to resolve
inline catalog declarations, including materialized `<name>:peers`
catalogs and opted-in `<name>:exact` catalogs, before validating; a
`normalizeCatalogs` throw (an exact-opted range naming no single version)
surfaces as a `ConfigError` (`package/src/plugin/freeze.ts:64`).[^freeze]
Before any of that, `freeze` desugars the nested forms: `overrides:
{ rules, unused }` becomes `overrides` plus `warnUnusedOverrides`, and
`catalog: { entries, mode, defaultSaveTarget, unused }` (or a flat `catalog`
map) is folded as `{ packages: entries }` into `catalogs.default`, with
`catalogMode`, `saveCatalogName` and `catalogPrune` for its other sub-keys.
An empty catalog ships no `catalogs.default`. A sub-key and its twin, `catalog`
and `catalogs.default`, a wrapper option on `catalog`, a foreign key beside
`rules` or `entries`, or an `unused` outside its two values fails the build as
a `ConfigError` naming both keys; `local` goes through the same desugar. See
[kit-catalog-decides-support](../decisions/kit-catalog-decides-support.md).
`peerDependencyRules` is likewise special-cased:
`resolvePeerDependencyRules` (`package/src/plugin/allowed-versions.ts`,
imported at `package/src/plugin/freeze.ts:7`, called at
`package/src/plugin/freeze.ts:86`) resolves an optional
`allowedVersionsFromCatalogs` directive against the declared catalogs into
concrete `allowedVersions` rules and strips the directive before
validating, baking the result into `base`.[^freeze] `overrides` takes the families' output:
`resolveFamilies` (`package/src/plugin/families.ts`) expands each catalog's
`families` (`members` and `exclude`, exact names or globs, compiled with
`@effected/glob`), checks every member is an exact-version npm entry in one
family only, with family names unique across the config, and emits one
`"<owner>><member>": "<version>"` entry per owner glob and member.
`mergeOverrides` lays the authored `overrides` over them, dropping a
generated selector an authored one spells canonically the same, and
materializes the field when none was authored. The served catalogs are
never rewritten: members are exact by rule. `freeze` refuses
`overridesFromCatalogs` and the earlier entry keys (`range`, an entry-level
`strategy`, `source: "registry"`), each naming its replacement, and refuses
a `source: "workspace"` entry in a catalog no `sync` pair owns, reading
`sync` (a plugin key that never reaches `base`) for that one check. After
the earlier keys it refuses any key a level does not read: a catalog
declaration takes `packages`, `exact` and `families`, an entry
`dependency`, `peer`, `source` and `exact`, an object peer `value` and
`strategy`, and a family `name`, `members`, `exclude` and `owners`; the
message names the key, where it sits and the nearest valid key
(`Fmt.suggest`). It also refuses an authored global `overrides` selector
(no parent, parsed with `OverrideKey`) whose target is a family member and
whose value is not the member's exact version (`contradictingOverride`); a
parent-scoped selector always builds. The CLI's static reader stays
tolerant of all three: the build is the gate. See
[catalog families](../decisions/catalog-families.md),
[catalog entry outputs](../decisions/catalog-entry-outputs.md) and
[sync owns workspace entries](../decisions/sync-owns-workspace-entries.md).[^freeze]

`serialize.ts` turns `{ base, manifest, name }` into the two virtual
modules: the pnpmfile is `import { createHooks }` plus deterministically
key-sorted `base`/`manifest` literals and the `name` string literal as the
third argument (`package/src/plugin/serialize.ts:30,36-40`); the catalogs
module is a standalone sorted `Map` literal (`package/src/plugin/serialize.ts:18`).
Its recursive `sortKeys` (`package/src/plugin/serialize.ts:2`) keeps
emitted artifacts diff-stable.[^serialize] The `{ base, manifest, name }`
contract is the only thing crossing from this module into the bundled
runtime.

## What lives inside

Field schemas (`FIELD_SCHEMAS`) are the pnpm settings catalog's, selected by
the policy table (see [settings policy](settings-policy.md)), not owned here. `ConfigError` and the
`freeze` validation logic are `@internal`; the build step **never writes**
to a consumer's files — that responsibility belongs solely to the `upgrade`
CLI (see [cli](cli.md)).

See [effect-at-build-time-only](../decisions/effect-at-build-time-only.md)
and [standard-rolldown-plugin](../decisions/standard-rolldown-plugin.md).

[^plugin-index]: plugin-index
[^freeze]: freeze
[^serialize]: serialize
