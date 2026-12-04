---
type: Convention
title: Test file layout
description: Tests live in package/__test__/, never co-located in src/; a file's category is named by its suffix and tagged by a @module-tag comment, and utils/fixtures are per-category and excluded from discovery.
stale_after: 2026-12-08T00:00:00Z
status: stable
generated:
  by: okfit/claude-code
  at: 2026-12-04T23:33:16Z
sources:
  - id: test-claude-md
    resource: ../../package/__test__/CLAUDE.md
x-okfit-integrity:
  generated:
    body: f3ade3d0a56be693
---

# Test file layout

Put every test in `package/__test__/`. Never put a test file in `src/`.[^test-claude-md]

## Name by category, and tag the file to match

A file's category follows its filename suffix, not the directory it sits
in:[^test-claude-md]

- `*.test.ts` — a unit test. May be grouped into topic subdirectories such
  as `cli/`, `plugin/`, or `runtime/`.[^test-claude-md]
- `*.e2e.test.ts` — always an end-to-end test, regardless of which
  directory it sits in.[^test-claude-md]
- `*.int.test.ts` — always an integration test, regardless of which
  directory it sits in.[^test-claude-md]

The suffix does not apply the tag. Since `@vitest-agent/plugin` 7 dropped
filename discovery, each `*.e2e.test.ts` file opens with a
`/** @module-tag e2e */` comment and each `*.int.test.ts` with
`/** @module-tag int */`; without it the file runs with Vitest's
five-second timeout and no retries. A package's tests run only once the root
`vitest.config.ts` lists it as a project.[^test-claude-md]

- `*.test-d.ts` — a compile-time type test, asserted under the typecheck
  pass, not the runtime test pass (e.g. the `PluginConfig`-to-settings-catalog
  drift guard).[^test-claude-md]

## `utils/` and `fixtures/` are per-category and excluded from discovery

Each test category owns its own `utils/` and `fixtures/` —
`__test__/utils/` and `__test__/fixtures/` for unit tests,
`__test__/e2e/utils/` and `__test__/e2e/fixtures/` for e2e,
`__test__/integration/utils/` and `__test__/integration/fixtures/` for
integration. Do not share helpers across categories; their setup needs
differ.[^test-claude-md] Both directories are excluded from test
discovery.[^test-claude-md]

- Put shared mocks, test helpers, builder functions, and type utilities in
  the category's `utils/`. Never define a shared mock or helper function
  inline in a test file — extract it.[^test-claude-md]
- Put static data (JSON, fixtures, sample files) in the category's
  `fixtures/`. Never inline large test data in a test file — extract it to
  `fixtures/`.[^test-claude-md]

`package/__test__/CLAUDE.md` is the authoritative source for these rules;
follow it over any other summary, including this one, where they
differ.[^test-claude-md]

[^test-claude-md]: test-claude-md
