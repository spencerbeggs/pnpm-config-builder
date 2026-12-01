---
type: Glossary
title: strategy
description: A pure (base, local, ctx) => { merged, divergences } function that only detects divergence — and the unrelated PeerStrategy CLI concept that shares the word.
status: stable
generated:
  by: okfit/claude-code
  at: 2026-12-01T01:54:03Z
sources:
  - id: strategy-table
    resource: ../../package/src/runtime/strategies/table.ts
  - id: catalogs-peer-strategy
    resource: ../../package/src/catalogs.ts
x-okfit-integrity:
  generated:
    body: a15d80b0d7243b33
---

# strategy

In the runtime, a strategy is a pure function of shape
`(base, local, ctx) => { merged, divergences }`, registered by name in
`STRATEGY_TABLE`[^strategy-table]. A strategy only DETECTS divergence
between the managed `base` value and the consumer's `local` value and
produces a merged result; it never decides what to do about a
divergence — that is [enforcement](enforcement.md)'s job, applied
afterward by the caller. See
[detection-separated-from-response](../decisions/detection-separated-from-response.md)
for why the two are split.

This is a distinct concept from `PeerStrategy`
(`"lock" | "lock-minor" | "interop"`) in `package/src/catalogs.ts`[^catalogs-peer-strategy],
written as `peer: { value, strategy }` on a catalog entry. It is CLI-only
metadata governing how `upgrade` and `sync` re-derive the peer's `value`
when they move the entry's `dependency` — the runtime ignores it entirely.
A bare-string `peer` has no strategy and is never derived (see
[catalog entry outputs](../decisions/catalog-entry-outputs.md)). A derived
`lock-minor` value is always a range (`~4.1.0`, `^0.74.0`), never a bare
floor version (see
[lock pins the version verbatim](../decisions/lock-pins-version-verbatim.md)).

The two "strategy" concepts share only the word, and a third use, the
`local` directive's `strategy` (`union`, `difference`, `merge`,
`rewrite`), is unrelated to both; this collision is exactly why the term
needs its own entry.

[^strategy-table]: strategy-table
[^catalogs-peer-strategy]: catalogs-peer-strategy
