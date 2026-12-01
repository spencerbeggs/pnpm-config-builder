# Wiring a rolldown-pnpm-config plugin

A config-dependency plugin is one workspace package that builds a
self-contained `pnpmfile.mjs`. pnpm installs it as a config dependency and
calls its `updateConfig` hook. The CLI (`rolldown-pnpm-config`) edits the
plugin's config in place and gates the catalog in CI and on push.

The rules for the catalogs themselves are in the catalogs reference; running
and reading `sync` is in the sync reference.

## Package layout

Lay the plugin package out like this (built with `effected package build`):

| Path | Holds |
| --- | --- |
| `lib/configs/pnpm-config.plugin.ts` | The `PnpmConfigPlugin({...})` call, `export default` |
| `src/pnpmfile.ts` | `export { hooks } from "rolldown-pnpm-config/virtual/pnpmfile";` |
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
        "@acme/core": { dependency: "^1.2.0", peer: { value: "^1.2.0", strategy: "lock-minor" }, source: "workspace" },
      },
    },
  },
  sync: { catalogs: [{ catalog: "acme", members: { scope: "@acme/*" } }] },
});

export default plugin;
```

The plugin's own `name` never goes in `packages`: the build fails on it.

`src/pnpmfile.ts` re-exports the generated hook, nothing more:

```ts
export { hooks } from "rolldown-pnpm-config/virtual/pnpmfile";
```

Wrap it only when the package also exports its own typed `hooks` (a
`PnpmConfig` interface for `catalogs` as a plain record); the wrapper must
still call the generated `updateConfig` unchanged.

Rules:

- Keep `private: true` in source. Publishability is
  `publishConfig.access: "public"`; the build sets `private` from it.
- Add `rolldown-pnpm-config` as a devDependency of the plugin package. That
  is also what links this skill: during install pnpm looks for skills in the
  direct dependencies of every workspace project, counting only the
  dependency groups the install includes, so `pnpm install --prod` skips a
  devDependency's skills. Packages whose skills await approval are listed
  after the install.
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
| `catalogs` | one of `catalogs` or `catalog` | A non-empty list of `{ catalog, members }` pairs, one per catalog `sync` owns |
| `catalog` | one of `catalogs` or `catalog` | Shorthand for one pair, beside `members`; never with `catalogs` |
| `members.scope` | required in each pair | Package-name glob, e.g. `"@acme/*"`; membership counts these names |
| `members.packages` | every workspace package | Globs over workspace-relative paths (`"packages/*"`), narrowing discovery |
| `members.exclude` | `[]` | Package names or name globs left out, e.g. `"@acme/sidecar-*"` |
| `changeset.path` | `.changeset/catalog-sync.md` | The running-list changeset |
| `changeset.bump` | `"patch"` | The running list's bump for the plugin, `"patch"` or `"minor"` |
| `commit.scope` | the catalog name with one pair; required with more | Scope of the headline `chore(<scope>): sync catalog to the next release versions` |
| `commit.messagePath` | `.changeset/catalog-sync.commit.txt` | Where the commit message is written |
| `floors` | `false` | Also raise and check breaking-floor changesets (`.changeset/breaking-floor-*.md`) |
| `local.pnpmfile` | `dist/prod/npm/pkg/pnpmfile.mjs` | The built pnpmfile `--local` imports, relative to the plugin package |
| `local.catalogs` | every served catalog except each synced `<catalog>`, `<catalog>:peers` and `<catalog>:exact` | The catalogs `--local` compares with `pnpm-workspace.yaml` |

- A member is publishable when its `publishConfig.access` is `"public"`;
  `private` is never read.
- The plugin package (the nearest `package.json` above the config) is always
  excluded from membership, whatever the block says.
- `sync` moves only `source: "workspace"` entries; `upgrade` moves the rest.
  Every workspace entry's catalog needs a pair, or the build fails.
- `sync` never reaches the pnpmfile, and `local.sync` is not allowed.

## Workflow and hook templates

Two templates live in the skill's `assets/` directory. Copy each into the
repository and replace every placeholder; the comments at the top of each
file list them.

| Template | Copy to | Placeholders |
| --- | --- | --- |
| [catalog-sync.yml](../assets/catalog-sync.yml) | `.github/workflows/catalog-sync.yml` | `<PLUGIN_DIR>`, `<CONFIG_PATH>` (relative to the plugin package), `<PLUGIN_PACKAGE>`, `<OWNER>`/`<REPO>`, `<APP_ID_SECRET>` (the variable holding the App's client id), `<APP_KEY_SECRET>` (the secret holding its private key) |
| [pre-push.sh](../assets/pre-push.sh) | `.husky/pre-push` (or your hook runner's equivalent) | `<PLUGIN_PACKAGE>`, `<PLUGIN_DIR>`, `<CONFIG_PATH>` |

- **Catalog Sync workflow.** Runs on the changesets release PR
  (`changeset-release/main`). Order: `sync --check --format json` with
  `continue-on-error` (the gate, before anything mutates), a step that reads
  the JSON `evaluated` field, `sync`, detect changes with
  `git status --porcelain` (not `git diff`, which misses an untracked first
  changeset), build, commit through the GraphQL `createCommitOnBranch`
  mutation with an App token so the commit is signed, then write the
  `Catalog Sync` check run once, in an `if: ${{ !cancelled() }}` step, with its conclusion
  already decided. The workflow branches on the JSON `evaluated` and `drift`
  outputs (drift is any section with status `findings`), not on the check's
  exit: exit 1 means either a finding or a section that could not be
  evaluated, and only an evaluated run with drift runs the sync. A run that
  repaired drift reports failure ("Catalog was out of date, synced"): the
  drift was real at that ref, and a rerun once the sync commit is in the
  branch goes green. The check calls the CLI through `pnpm exec` so stdout is
  exactly the JSON document. If you set `sync.commit.messagePath`, change
  `COMMIT_MESSAGE_PATH` in the commit step to match. The job is triggered by
  the release PR but checks out `main` and commits the sync to `main`. The App
  needs `contents: write` on the repository, and if `main` has branch
  protection or a ruleset the App must be on its bypass list, or
  `createCommitOnBranch` is refused. Both staged-file diffs pass
  `--no-renames`, so a replaced breaking-floor changeset is deleted, not kept; add your own runtime setup and test
  steps where the template marks them.
- **Pre-push gate.** Skips in CI, builds the plugin through turbo (the gate
  reads the built pnpmfile), then runs
  `pnpm exec rolldown-pnpm-config sync --local <CONFIG_PATH>` in the plugin
  package. It calls the CLI directly, never `catalog:check --local`. Put it
  outside any section a tool manages in `.husky/pre-push` (a block a tool
  regenerates would drop it).
