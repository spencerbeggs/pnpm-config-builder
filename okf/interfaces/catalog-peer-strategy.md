---
type: Interface
title: Catalog entry, peer strategy, and version source
description: The catalog entry shape an author writes ({ dependency, peer, source, exact }), the PeerStrategy/VersionSource authoring fields, and the colon-only <name>:peers catalog naming.
resource: ../../package/src/catalogs.ts
x-okfit-kind: api
status: stable
generated:
  by: okfit/claude-code
  at: 2026-12-01T01:54:03Z
sources:
  - id: discover-ts
    resource: ../../package/src/cli/discover.ts
  - id: catalogs-ts
    resource: ../../package/src/catalogs.ts
  - id: peer-range-ts
    resource: ../../package/src/cli/peer-range.ts
  - id: changelog
    resource: ../../package/CHANGELOG.md
tags:
  - architecture
x-okfit-integrity:
  generated:
    body: e36e8171ea23989a
---

# Catalog entry, peer strategy, and version source

## What a consumer gets

A catalog entry is a bare dependency string (an npm entry with no peer), or
an object naming its two outputs and where its version comes
from:[^catalogs-ts]

```ts
type CatalogPackageSpec =
  | string
  | {
      dependency: string;
      peer?: string | { value: string; strategy?: PeerStrategy };
      source?: VersionSource;
      exact?: string | false;
    };
```

`dependency` is any specifier pnpm accepts, served under `catalog:<name>`.
`peer` is served under `catalog:<name>:peers`: a bare string is hand-set and
nothing derives it; `{ value, strategy }` is re-derived from `dependency` by
`strategy` whenever `upgrade` or `sync` moves the dependency. `PeerStrategy`
is `"lock" | "lock-minor" | "interop"`. `VersionSource` is
`"npm" | "workspace"` (absent = `"npm"`): where the next `dependency` is
read from, and so which command moves the entry (`upgrade` npm entries,
`sync` workspace ones). Both are CLI-only metadata the runtime
ignores.[^catalogs-ts] The earlier keys `range`, an entry-level `strategy`
and `source: "registry"` fail the build, naming their replacement; see
[catalog entry outputs](../decisions/catalog-entry-outputs.md).

## The operator a derived peer carries

A `lock` or `lock-minor` peer takes its operator from `dependency` when that
has one (`^` or `~`). An exact `dependency`, which every locked family member
is, has none to give, so the peer keeps the operator its own `value` already
carries: `4.1.7` beside `~4.1.0` stays `~4.1.0`. When neither carries one,
`lock` stays exact and `lock-minor` takes `~` from 1.0 and `^` on 0.x. A
`lock-minor` result is therefore always a range, never a bare floor version
such as `4.1.0`: a `value` written that way is drift, repaired to `~4.1.0`
(or `^0.74.0`) by the next run that moves the entry, which for a locked
family member is `upgrade --family <name>`. An `interop` peer is always a
caret floor.[^peer-range-ts]

## Why `source` is orthogonal to `strategy`

`source` governs *where* a version is resolved from; `peer.strategy`
governs *how* `peer` is derived from `dependency`. A workspace-sourced entry
still needs a peer strategy to derive its peer, and an npm entry can equally
use any of the three strategies. `source` sits on the entry, not on each
value, because the dependency and the peer name the same
package.[^catalogs-ts]

## The `<name>:peers` materialized catalog naming

`normalizeCatalogs` emits a peers catalog only for packages carrying a
materialized `peer`, under the `<name>:peers` colon-delimited name — using
the `peer` value verbatim.[^catalogs-ts] This naming is colon-only. A
legacy camelCase alias (`<name>Peers`) was emitted alongside the
colon-delimited form for a transition period and then removed — a
breaking change shipped as a **minor** version by design, since the
compatibility window was intentional and brief.[^changelog]

## `normalizeCatalogs` skips, never throws, on non-declaration siblings

An untyped JS consumer (or a future reserved key) may place a
non-declaration sibling inside the `catalogs` map — a function, or an
object with no `packages` map. `normalizeCatalogs` ignores it rather than
throwing: the failure mode "catalog silently not found" is already
indistinguishable from "nothing to update", so crashing here would be
strictly worse.[^catalogs-ts] The `upgrade` CLI's static discovery walk
(`package/src/cli/discover.ts:103-105`) skips such siblings
identically.[^discover-ts]

## What stays stable

- `normalizeCatalogs` is pure: the base catalog uses each package's
  `dependency` (or the bare string); the peers catalog, when emitted, uses
  the peer's value verbatim.[^catalogs-ts]
- `peer.strategy` and `source` never reach the runtime — they exist purely for
  the `upgrade` CLI's discover → plan → rewrite pipeline (see
  [field-policy](../models/field-policy.md) for the maintainer
  side of the descriptor this authoring shape ultimately feeds through
  `peerDependencyRules`/`catalogs` special-casing at freeze time).

## What is not part of the promise

- Beyond the operator rule above, how `peer.strategy` (`lock`, `lock-minor`,
  `interop`) recomputes a `peer` value, how interop group reconciliation
  resolves cross-peer conflicts, and how `source: "workspace"` resolves a next-release
  version are `upgrade`-CLI-side pipeline mechanics, not part of this
  authoring contract.
- The `PeerDerivation`/`PeerWarning`/`InteropConflict` types the CLI
  produces internally while planning an edit are CLI-internal, not
  authoring-surface types.

[^discover-ts]: discover-ts
[^catalogs-ts]: catalogs-ts
[^peer-range-ts]: peer-range-ts
[^changelog]: changelog
