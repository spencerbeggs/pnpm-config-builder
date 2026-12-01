---
type: Decision
title: An opt-in `<name>:exact` catalog derived from each range
description: Tools that must pin the kit exactly get a derived `<name>:exact` catalog (operator stripped from each entry's dependency), opted into per declaration and failing loudly on a dependency with no single version.
status: stable
sources:
  - id: catalogs
    resource: ../../package/src/catalogs.ts
  - id: freeze
    resource: ../../package/src/plugin/freeze.ts
tags:
  - deps
  - release
generated:
  by: okfit/claude-code
  at: 2026-11-30T23:24:43Z
x-okfit-integrity:
  generated:
    body: ef005e08d4b6dc74
  verified:
    by: human:spencer
    at: 2026-11-30T23:59:09Z
    content: 284c3c5ebaaa8b3c
verified:
  - by: human:spencer
    at: 2026-11-25T19:24:34Z
  - by: human:spencer
    at: 2026-11-30T23:56:39Z
  - by: human:spencer
    at: 2026-11-30T23:59:09Z
---

# An opt-in `<name>:exact` catalog derived from each range

## Context

A `catalog:` specifier publishes whatever range the catalog holds, which is
usually a caret. A library wants that, so a host dedupes onto one copy. A
tool (a CLI, an MCP server, a bundler plugin) shares no values with its
host and should pin its kit dependencies exactly, so a kit patch never
reaches an installed tool without a release of the tool (effected#1333:
a tool published `@effected/lockfiles@^0.24.0` beside `@effected/npm@^0.33.0`,
and a `lockfiles` patch requiring `npm@0.34` broke it). Before this, such a
tool's only option was hand-writing exact versions, which left the catalog
and stopped moving when the catalog's plugin was bumped.

## Decision

`CatalogDeclaration.exact: true` makes `normalizeCatalogs` emit a third
catalog, `<name>:exact`, beside `<name>` and `<name>:peers`. Each entry is
the entry's `dependency` with its operator stripped. The rules:

- **Opt-in per declaration.** A catalog that does not set `exact: true`
  emits nothing new, and an entry-level `exact` there is an error rather
  than silently ignored.
- **Derivable means one comparator on one version**: `^`, `~`, `>=`, `=`
  or none (`EXACT_OPERATORS`). A prerelease derives (`^1.0.0-rc.1` → `1.0.0-rc.1`). Compound ranges,
  wildcards, tags, `<`/`>`, `X.x`, partial versions and protocol specifiers
  do not.
- **A non-derivable range fails the build** with the catalog, package and
  range named, unless its entry sets `exact: "<plain version>"` or
  `exact: false`. An explicit value is accepted only on a range `upgrade`
  never rewrites. The build and `upgrade` share one predicate for that,
  `REWRITABLE_RANGE_RE`, so a derivable range and a partial one `upgrade`
  completes (`^1.2`, `1.x`) both reject an explicit value. Otherwise the
  next `upgrade` would turn `^1.2` into `^1.5.0`, which derives, and the
  upgrade itself would break the build. A partial range is asked to be
  written as a full version instead.
- **Nothing rewrites the served catalogs.** A locked family member is an
  exact `dependency` by rule (see [catalog families](catalog-families.md)),
  so its `<name>:exact` value is that same version and no override is ever
  folded back into either catalog.
- **It is derived, never declared.** `allowedVersionsFromCatalogs` rejects
  `<name>:exact` as undeclared, as it does `<name>:peers`, and `upgrade`
  reads only the authored declaration, so the variant cannot drift: it
  re-derives from `dependency` on every build.

- **A local override re-derives it at install.** `freeze` records the
  catalogs carrying a derived variant in the `catalogs` manifest entry's
  `options.exactCatalogs`. When the consumer's `catalogs.<name>.<pkg>` names
  a single version, the runtime sets `<name>:exact.<pkg>` to it (only for a
  package the managed exact catalog carries; an explicit local
  `<name>:exact` entry wins), so `catalog:<name>` and `catalog:<name>:exact`
  never resolve two lines of one package. A range naming no single version
  leaves the exact entry at its managed value without failing the install,
  and the override warning says so. `<name>:peers` is authored separately
  and is never re-derived; the warning only notes it kept its managed value.
  The runtime's single-version parser is a zero-dependency mirror of the
  build's, pinned to it by a test; an older frozen base without the option
  re-derives nothing.

Because it lands in `base.catalogs`, the pnpmfile runtime, `export` and
`preview` carry it with no further change.

## Alternatives rejected

- **Always emit `:exact` for every catalog.** Doubles every consumer's
  catalog list and makes a non-derivable range in any catalog a build
  failure. Opt-in keeps it to the catalogs a tool family pins.
- **Skip a non-derivable range silently.** A `catalog:<name>:exact`
  dependent would then fail at install with "not in catalog", far from the
  cause. Failing at build names the entry.
- **Let an explicit `exact` override any range.** It would go stale on the
  next `upgrade`; restricting it to ranges `upgrade` cannot rewrite keeps
  both moving together.
