---
type: Glossary
title: freeze
description: The single build-time step where Effect runs, validating a plugin author's declared config and emitting `{ base, manifest, name }`.
status: stable
generated:
  by: okfit/claude-code
  at: 2026-11-30T23:24:43Z
sources:
  - id: freeze-impl
    resource: ../../package/src/plugin/freeze.ts
x-okfit-integrity:
  generated:
    body: d9d6ccf5df5d9d8a
---

# freeze

`freeze` is the one function in this repository that runs Effect[^freeze-impl].
It takes the plugin author's `PluginConfig`, validates `name` and each
declared field against its pnpm settings catalog Schema, resolves the
`peerDependencyRules.allowedVersionsFromCatalogs` directive and the
catalogs' `families` into concrete entries, refuses the configuration
errors that would otherwise ship silently (removed entry keys,
`overridesFromCatalogs`, a workspace entry no `sync` pair owns), and
returns
`{ base, manifest, name }` — the three values that cross into the bundled,
zero-dependency runtime[^freeze-impl].

Nothing to do with `Object.freeze` or JavaScript's object-freezing
semantics — the name refers to fixing a config in place at build time so
the runtime never needs to revalidate it.

See also [base](base.md) and [manifest](manifest.md), the two halves of
`freeze`'s output.

[^freeze-impl]: freeze-impl
