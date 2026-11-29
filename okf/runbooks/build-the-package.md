---
type: Runbook
title: Build the package
description: "Produce the single prod build of `package/` into `dist/prod/` via Turbo and `effected package build`."
resource: ../../package/effected.toml
status: stable
generated:
  by: okfit/claude-code
  at: 2026-11-29T03:41:48Z
sources:
  - id: effected-toml
    resource: ../../package/effected.toml
  - id: turbo-json
    resource: ../../turbo.json
  - id: root-package-json
    resource: ../../package.json
  - id: package-package-json
    resource: ../../package/package.json
  - id: manifest-transform
    resource: npm:@effected/bundler/manifest/transform.js
tags:
  - release
  - architecture
x-okfit-integrity:
  generated:
    body: 8c5e42b330e27cae
---

# Build the package

## Trigger

Any change under `package/src/` (or the other files Turbo's `build` task
lists as inputs — `package.json`, `tsconfig.json`, `effected.toml`,
`README.md`, `LICENSE`, `public/**`, `lib/**`, and the root
`pnpm-workspace.yaml`, `pnpm-lock.yaml` and `.changeset/**`).[^turbo-json]

There is one build of `package/` and no dev build. Workspace consumers
(`examples/*`) link the package's TypeScript source, not a build output; see
[workspace source links](/decisions/workspace-source-links.md).

## Procedure

1. Turbo runs `types:check` first. It depends on `^types:check` of upstream
   workspace packages, and the package's `build` task depends on
   it.[^turbo-json]
2. `build` runs the package script `effected package build` (the `effected`
   bin comes from the root devDependency `@effected/plugin`). It reads
   `package/effected.toml`, whose `[package.build]` table sets
   `dtsExternals = ["rolldown"]` so rolldown's types are not inlined into the
   emitted declarations, and writes `dist/prod/`.[^package-package-json][^effected-toml]
3. At the root, `pnpm run build` runs `turbo run build build:dev build:prod`.
   The package answers to `build`; `build:dev` and `build:prod` are the
   example consumers' own tasks. They do not depend on `^build`, since they
   load the package's source, and they hash `package/src/**` as an input
   instead.[^root-package-json][^turbo-json]

4. `package/effected.toml` also sets `copy = ["skills"]`, so the agent skill
   under `package/skills/rolldown-pnpm-config/` (`SKILL.md`, `references/`,
   `assets/`) is copied into `dist/prod/npm/pkg/skills/`. pnpm discovers it
   through a consumer's devDependency on the package.[^effected-toml]

## What the emitted manifest transform does

The build emits `dist/prod/npm/pkg/package.json`, which differs from the
source `package/package.json`:

- `private` is set from `publishConfig.access` — `false` here, because access
  is `public` (the source manifest stays `"private": true`; see the
  [never-unset-private convention](/conventions/never-unset-private-in-source.md)).
- `exports` and `bin` are rewritten to point at the compiled `.js`/`.d.ts`
  files instead of `src/*.ts`.
- `devDependencies`, `scripts`, `publishConfig`, `devEngines` and
  `packageManager` are stripped.[^manifest-transform]

This is the default manifest transform of the bundler behind
`effected package build`; this repository supplies no `transform()` of its
own.[^manifest-transform]

## Success

`package/dist/prod/` holds `npm/pkg/` (the publishable package, whose
`package.json` carries `"private": false` and a rewritten `exports` map, and
which includes `skills/`),
plus `targets.json` and `issues.json`. No
`package/dist/dev/` is produced.

[^turbo-json]: turbo-json
[^package-package-json]: package-package-json
[^root-package-json]: root-package-json
[^effected-toml]: effected-toml
[^manifest-transform]: manifest-transform
