---
type: Decision
title: Export keeps the file's entries for union and map fields by default
description: For fields whose strategy is arrayUnion, arrayRecordUnion, mapChildWins or sectionMerge, `export` keeps the entries already in `pnpm-workspace.yaml` instead of overwriting them, with the managed value winning on a shared map key; spotting an entry that has become unmanaged is left to the user.
status: stable
generated:
  by: okfit/claude-code
  at: 2026-11-29T04:24:38Z
sources:
  - id: local-merge-ts
    resource: ../../package/src/cli/local-merge.ts
  - id: effective-ts
    resource: ../../package/src/cli/effective.ts
  - id: arrays-ts
    resource: ../../package/src/runtime/strategies/arrays.ts
  - id: maps-ts
    resource: ../../package/src/runtime/strategies/maps.ts
tags:
  - architecture
  - dx
x-okfit-integrity:
  generated:
    body: fc22025404c37d5a
  verified:
    by: human:spencer
    at: 2026-11-30T23:59:23Z
    content: 4aa8cf1a50637daa
verified:
  - by: human:spencer
    at: 2026-11-30T23:59:23Z
---

# Export keeps the file's entries for union and map fields by default

## Context

At install, the runtime unions a union-strategy field with what the
consumer's file holds, so a hand-added entry survives.[^arrays-ts] Config
dependencies have no union strategy of their own at export time, so `export`
rewrote the field from the managed value alone and silently dropped consumer
entries the install would have kept. Authors worked around this by repeating
the consumer's entries under `local`.

## Decision

`export` follows the runtime for fields whose strategy is `arrayUnion` or
`arrayRecordUnion` (`UNION_EXPORT_FIELDS`, derived from `FIELD_REGISTRY`): the
existing file's entries are kept, and record fields are unioned per key.[^local-merge-ts]
`local` `strategy: "difference"` still removes entries, a bare `local`
value still overrides the managed value, and `strategy: "rewrite"` opts a
field back into overwrite.[^effective-ts]

Map fields keep their file-only keys too. For a field whose strategy is
`mapChildWins` or `sectionMerge` (`MAP_EXPORT_FIELDS`), `export` calls the
runtime strategy function itself, with the file as the base and the managed
value on top, so the managed value wins on a key both hold.[^maps-ts] For a
section, list keys are unioned and other keys are `managed ?? file`.
`export`'s job is to refresh the managed values in the file; a deliberate
repo-specific value for a managed key belongs in `local`, or the field takes
`rewrite` or `difference`. `difference` removes the keys its `value` names,
from file merged with managed. Noticing that a kept entry has
become unmanaged is left to the user; `export` does not report it. See
[export and preview commands](../interfaces/export-preview-commands.md) and
[LocalDirective](../interfaces/local-directive.md).

## Alternatives rejected

- **Document "put repo-specific entries under `local`".** No contract
  change, but `export` keeps disagreeing with the runtime and loses entries
  without a word.
- **Detect and report dropped-out entries.** Rejected as out of scope: the
  user would rather keep a stale entry than lose one silently, and pruning is
  a deliberate act.
- **Leave map-typed fields overwriting.** First shipped this way, it kept
  `export` disagreeing with install for every map field, the same silent
  loss the union default fixed.
- **Let the file win on a shared map key, as install does.** It mirrors the
  runtime's child-wins merge, but it freezes every shared key after the first
  export: a catalog or `configDependencies` bump would never be exported
  again, and an explicit plugin `patchedDependencies` path would lose to the
  file's stale entry.

[^local-merge-ts]: local-merge-ts
[^effective-ts]: effective-ts
[^arrays-ts]: arrays-ts
[^maps-ts]: maps-ts
