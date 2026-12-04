# Test Directory

This project uses `@vitest-agent/plugin` for test discovery. Tests live here in `__test__/`, not co-located in `src/`.

See `okf/conventions/test-layout.md` for the canonical statement of this
rule (why it's enforced, what breaks if it drifts). This file restates the
directory shape and rules for quick reference while working here.

## Directory Structure

```text
__test__/
  utils/              # Shared mocks, helpers, and type utilities for unit tests
  fixtures/           # Static test data and fixture files for unit tests
  *.test.ts           # Unit tests (may be grouped in topic subdirs, e.g. cli/, plugin/, runtime/)
  *.test-d.ts         # Compile-time type tests (typecheck only, e.g. types/plugin-config.test-d.ts)

  e2e/
    utils/            # Shared mocks, helpers, and type utilities for e2e tests
    fixtures/         # Static test data and fixture files for e2e tests
    *.e2e.test.ts     # End-to-end tests

  integration/
    utils/            # Shared mocks, helpers, and type utilities for integration tests
    fixtures/         # Static test data and fixture files for integration tests
    *.int.test.ts     # Integration tests
```

## Rules

- **Name by category, and tag the file to match.** `*.e2e.test.ts` is an e2e
  test and `*.int.test.ts` an integration test, regardless of which directory
  it sits in. The filename no longer applies the tag: open each such file
  with a `/** @module-tag e2e */` or `/** @module-tag int */` comment, or it
  runs with Vitest's five-second timeout and no retries. Unit tests
  (`*.test.ts`) carry no tag and may be grouped into topic subdirectories
  such as `cli/`, `plugin/`, or `runtime/`.
- **A new package's tests run only once it is a project.** The root
  `vitest.config.ts` lists one project per package with tests; add an entry
  there for a new one.
- **`*.test-d.ts` are compile-time type tests.** They assert types (e.g. the
  `PluginConfig` ↔ settings-catalog drift guard) and run under the typecheck
  pass, not the runtime test pass.
- **`utils/` and `fixtures/` are excluded from test discovery.** Put shared
  mocks, test helpers, builder functions, and type utilities in `utils/`. Put
  static data (JSON, fixtures, sample files) in `fixtures/`.
- **Each test category has its own `utils/` and `fixtures/`.** Unit test
  helpers go in `__test__/utils/`, e2e helpers go in `__test__/e2e/utils/`,
  etc. Do not share helpers across categories — their setup needs differ.
- **Never put test files in `src/`.** All tests belong in `__test__/`.
- **Never inline large test data in test files.** Extract it to `fixtures/`.
- **Never define shared mocks or helper functions in test files.** Extract them
  to the appropriate `utils/` directory so other tests can reuse them.
