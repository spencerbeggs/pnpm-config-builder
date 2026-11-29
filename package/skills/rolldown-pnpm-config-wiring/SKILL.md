---
name: rolldown-pnpm-config-wiring
description: Use when adding a pnpm config-dependency plugin built with rolldown-pnpm-config to a repository, laying out its package, adding the pnpm:up, pnpm:preview, pnpm:export, catalog:sync and catalog:check aliases, writing the sync block of PnpmConfigPlugin, or wiring the Catalog Sync workflow and the pre-push gate.
---

# Wiring a rolldown-pnpm-config plugin

A config-dependency plugin is one workspace package that builds a
self-contained `pnpmfile.mjs`. pnpm installs it as a config dependency and
calls its `updateConfig` hook. The CLI (`rolldown-pnpm-config`) edits the
plugin's config in place and gates the catalog in CI and on push.

For the rules that govern the catalogs themselves, load
`rolldown-pnpm-config-catalogs`. For running and reading `sync`, load
`rolldown-pnpm-config-sync`.

## Package layout

Lay the plugin package out like this (built with `effected package build`):

| Path | Holds |
| --- | --- |
| `lib/configs/pnpm-config.plugin.ts` | The `PnpmConfigPlugin({...})` call, `export default` |
| `src/pnpmfile.ts` | Re-exports `hooks` from `rolldown-pnpm-config/virtual/pnpmfile` |
| `src/index.ts` | Optional programmatic reads over `rolldown-pnpm-config/virtual/catalogs` |
| `types/refs.d.ts` | `/// <reference types="rolldown-pnpm-config/virtual" />` |
| `effected.toml` | The build, below |
| `package.json` | `private: true`, `publishConfig.access: "public"` |

`effected.toml`:

```toml
[package.build]
# Inline every import: pnpm loads the pnpmfile before anything is installed.
bundleNodeModules = true
# Holds the catalog literal at its PnpmConfigPlugin(...) call, which the CLI walks statically.
plugins = ["./lib/configs/pnpm-config.plugin.ts"]

[package.build.looseFiles]
"pnpmfile.mjs" = "./src/pnpmfile.ts"
```

`lib/configs/pnpm-config.plugin.ts`:

```ts
import { PnpmConfigPlugin } from "rolldown-pnpm-config";

// The annotation names the return type, which inference would reach through rolldown.
const plugin: ReturnType<typeof PnpmConfigPlugin> = PnpmConfigPlugin({
  name: "@acme/pnpm-plugin-acme",
  catalogs: {
    acme: {
      packages: {
        "@acme/core": { range: "^1.2.0", peer: "^1.2.0", strategy: "lock-minor", source: "workspace" },
      },
    },
  },
  sync: { catalog: "acme", members: { scope: "@acme/*" } },
});

export default plugin;
```

`src/pnpmfile.ts` passes the generated hook through:

```ts
import { hooks as generated } from "rolldown-pnpm-config/virtual/pnpmfile";

export const hooks = {
  updateConfig(config: Record<string, unknown>) {
    return generated.updateConfig(config as never);
  },
};
```

Rules:

- Keep `private: true` in source. Publishability is
  `publishConfig.access: "public"`; the build sets `private` from it.
- Add `rolldown-pnpm-config` as a devDependency of the plugin package. That
  is also what links these skills: pnpm finds skills in every workspace
  project's direct dependencies.
- The build is `dist/prod/npm/pkg/`; the loose `pnpmfile.mjs` lands at
  `dist/prod/npm/pkg/pnpmfile.mjs`, which is the default `sync.local.pnpmfile`.
- Under plain rolldown or tsdown the `PnpmConfigPlugin(...)` call sits in the
  bundler config's `plugins` instead, and the output must still bundle every
  import.

## Scripts and root aliases

The CLI's bin belongs to the plugin package, so define the scripts there and
alias them from the root.

Plugin package `package.json`:

```json
{
  "scripts": {
    "build": "effected package build",
    "pnpm:up": "rolldown-pnpm-config upgrade lib/configs/pnpm-config.plugin.ts",
    "pnpm:preview": "cd lib/configs && rolldown-pnpm-config preview",
    "pnpm:export": "cd lib/configs && rolldown-pnpm-config export",
    "catalog:sync": "rolldown-pnpm-config sync lib/configs/pnpm-config.plugin.ts",
    "catalog:check": "rolldown-pnpm-config sync lib/configs/pnpm-config.plugin.ts --check"
  }
}
```

Root `package.json`, one alias per script:

```json
{
  "scripts": {
    "pnpm:up": "pnpm --filter '@acme/pnpm-plugin-acme' run pnpm:up",
    "pnpm:preview": "pnpm --filter '@acme/pnpm-plugin-acme' run pnpm:preview",
    "pnpm:export": "pnpm --filter '@acme/pnpm-plugin-acme' run pnpm:export",
    "catalog:sync": "pnpm --filter '@acme/pnpm-plugin-acme' run catalog:sync",
    "catalog:check": "pnpm --filter '@acme/pnpm-plugin-acme' run catalog:check"
  }
}
```

- `export` and `preview` autodetect the config in the current directory,
  hence the `cd`. `upgrade` and `sync` take the path.
- `sync` resolves the workspace root from the config file, so the running
  list, the commit message and the floor changesets land at the root
  whatever the cwd.
- Never run `pnpm catalog:check --local`: the extra flag reaches
  `sync --check --local`, a usage error (exit 64). Call `sync --local`
  directly.
- Add `.changeset/catalog-sync.commit.txt` (or `sync.commit.messagePath`) to
  `.gitignore`. The workflow reads it; it is never committed.

## The `sync` block

Every field the CLI reads. Unknown keys are rejected, and a config with no
`sync` block is a usage error (exit 64).

| Field | Default | Meaning |
| --- | --- | --- |
| `catalog` | required | The catalog `sync` owns and rewrites |
| `members.scope` | required | Package-name glob, e.g. `"@acme/*"`; membership counts these names |
| `members.packages` | every workspace package | Globs over workspace-relative paths (`"packages/*"`), narrowing discovery |
| `members.exclude` | `[]` | Package names or name globs left out, e.g. `"@acme/sidecar-*"` |
| `changeset.path` | `.changeset/catalog-sync.md` | The running-list changeset |
| `changeset.bump` | `"patch"` | The running list's bump for the plugin, `"patch"` or `"minor"` |
| `commit.scope` | the `catalog` name | Scope of the headline `chore(<scope>): sync catalog to the next release versions` |
| `commit.messagePath` | `.changeset/catalog-sync.commit.txt` | Where the commit message is written |
| `floors` | `false` | Also raise and check breaking-floor changesets (`.changeset/breaking-floor-*.md`) |
| `local.pnpmfile` | `dist/prod/npm/pkg/pnpmfile.mjs` | The built pnpmfile `--local` imports, relative to the plugin package |
| `local.catalogs` | every served catalog except `<catalog>` and `<catalog>:peers` | The catalogs `--local` compares with `pnpm-workspace.yaml` |

- A member is publishable when its `publishConfig.access` is `"public"`;
  `private` is never read.
- The plugin package (the nearest `package.json` above the config) is always
  excluded from membership, whatever the block says.
- `sync` is CLI-only. It never reaches the pnpmfile, and `local.sync` is not
  allowed.

## Templates

The wiring skill ships a `templates/` directory beside this file with the
Catalog Sync workflow (`catalog-sync.yml`) and the pre-push gate
(`pre-push.sh`). Copy each into the repository and replace every placeholder
(the plugin's package name, the config path, the App's client id and key
secret names). If `templates/` is not there, the installed
`rolldown-pnpm-config` predates them; follow the shape below.

- **Catalog Sync workflow.** Runs on the changesets release PR
  (`changeset-release/main`). Order: `catalog:check` with
  `continue-on-error` (the gate, before anything mutates), `catalog:sync`,
  detect changes with `git status --porcelain` (not `git diff`, which misses
  an untracked first changeset), build and test, commit through the GraphQL
  `createCommitOnBranch` mutation with an App token so the commit is signed,
  then write the `Catalog Sync` check run once, in an `always()` step, with
  its conclusion already decided. Branch on the check's JSON `evaluated` so
  an unevaluated section is not reported as drift.
- **Pre-push gate.** Skip in CI. Build the plugin through turbo (the gate
  reads the built pnpmfile), then run
  `rolldown-pnpm-config sync <config> --local` in the plugin package. Put it
  outside any section a tool manages in `.husky/pre-push`, never inside one.
