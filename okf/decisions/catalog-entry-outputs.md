---
type: Decision
title: A catalog entry names its two outputs, `dependency` and `peer`, and where its version comes from
description: "A catalog entry is a bare string or `{ dependency, peer?, source?, exact? }`: `dependency` is served under `catalog:<name>`, `peer` (a hand-set string or a derived `{ value, strategy }`) under `catalog:<name>:peers`, and `source` is `npm` or `workspace`; the earlier `range`, entry-level `strategy` and `source: \"registry\"` fail the build naming their replacement."
status: stable
tags:
  - config
  - deps
generated:
  by: okfit/claude-code
  at: 2026-12-01T01:54:03Z
sources:
  - id: catalogs
    resource: ../../package/src/catalogs.ts
  - id: freeze
    resource: ../../package/src/plugin/freeze.ts
  - id: discover
    resource: ../../package/src/cli/discover.ts
  - id: owner
    resource: conversation with the repository owner
    author: human:spencer
    last_modified: 2026-11-30T00:00:00Z
x-okfit-integrity:
  generated:
    body: 3173b65077ef85bd
  verified:
    by: human:spencer
    at: 2026-11-30T23:59:11Z
    content: 5b467516ee1fa754
verified:
  - by: human:spencer
    at: 2026-11-30T23:59:11Z
---

# A catalog entry names its two outputs, `dependency` and `peer`, and where its version comes from

## Context

An entry used to be `{ range, peer, strategy, source, exact }`. `range` was
the wrong word: the value is whatever dependency specifier the author wants a
consumer to get, an exact version as often as a caret. How the entry moved
was spread over four keys, `strategy` sat beside `peer` although it governs
only the peer, and `source` read `"registry"` where the rest of the project
says npm. The owner ruled the rename part of the same breaking release as
the pnpm 12 nested-forms work (see
[the kit's catalog decides support](kit-catalog-decides-support.md)), with
no aliases and configs migrated by hand.[^owner]

## Decision

`CatalogPackageSpec` is a bare string, the dependency of an npm entry with no
peer, or an object naming what it writes:[^catalogs]

- **`dependency`** is any specifier pnpm accepts as a catalog value, served
  under `catalog:<name>`. When `upgrade` or `sync` moves it, the operator the
  author wrote is kept (`^0.21.11` → `^0.21.12`, `1.2.0` → `1.2.1`). A range
  with no single operator (`>=1 <2`) is reported as skipped, never rewritten.
- **`peer`** is served under `catalog:<name>:peers`. A bare string is a
  hand-set peer nothing derives, so neither `upgrade` nor a `sync` ripple
  touches it. `{ value, strategy }` is a peer `upgrade` and `sync` re-derive
  from `dependency` by `strategy` (`lock`, `lock-minor`, `interop`) on every
  move. `value` is required: there is no value-less derive form, so an author
  writes the initial peer. The derived peer takes `dependency`'s operator;
  beside an exact `dependency` it keeps the operator `value` already carries
  (`4.1.7` beside `~4.1.0` stays `~4.1.0`), and a `lock-minor` peer is never
  a bare floor version (see
  [lock pins the version verbatim](lock-pins-version-verbatim.md)).
- **`source`** is `"npm"` (the default) or `"workspace"`. It sits on the
  entry, not on each value, because the dependency and the peer name the same
  package. Which command moves the entry follows from it; see
  [sync owns workspace entries](sync-owns-workspace-entries.md).
- **`exact`**, the entry's `<name>:exact` value or `false`, is unchanged (see
  [exact catalog variant](exact-catalog-variant.md)). The owner kept `:exact`
  so one entry serves libraries and exact-pinning tools.[^owner]

The removed keys fail the build in `freeze`, each message naming what to
write instead: `range` (also when it sits beside `dependency`) →
`dependency`; an entry-level `strategy` → `peer.strategy`; `source:
"registry"` → `"npm"`, or omit it.[^freeze] A key the build ignored would
ship an entry the author did not write. The CLI's static discovery reads
`.dependency` and the peer's value literal, and skips an entry whose peer has
no string literal, so a `strategy` never reaches `upgrade` without a span to
rewrite.[^discover] `peerDependencyRules.allowedVersionsFromCatalogs` reads
`dependency` where it read `range`.

## Alternatives rejected

- **Call the dependency value `exact`.** It is any specifier: effected's
  catalog writes exact versions, an ordinary one writes `^` or `~`.
- **A `source` on each value.** The dependency and the peer always come from
  the same place.
- **Deprecated aliases or a codemod for the old keys.** The owner chose a
  hard break with a migration table in the changeset.[^owner]
- **Two majors, nested forms first and this next.** Two migrations back to
  back, and the old shape documented in one release only to be removed in
  the next.

## Consequences

- Every example, fixture, skill snippet and okf concept shows the new shape.
- An earlier peer-materialization path, which wrote a `peer` beside an entry
  that had only a `strategy`, is gone: no entry in the new shape can ask for
  it.
- `peer` strategies keep their semantics under the new key; interop's
  ceiling and floor reconciliation is unchanged (see
  [interop group reconcile](interop-group-reconcile.md)).

[^catalogs]: `package/src/catalogs.ts`
[^freeze]: `package/src/plugin/freeze.ts`
[^discover]: `package/src/cli/discover.ts`
[^owner]: conversation with the repository owner
