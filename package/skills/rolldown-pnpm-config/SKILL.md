---
name: rolldown-pnpm-config
description: Use when working on a pnpm config-dependency plugin built with rolldown-pnpm-config, including adding one to a repository, laying out its package, writing the PnpmConfigPlugin call or its sync block, adding the pnpm:up, pnpm:preview, pnpm:export, catalog:sync and catalog:check aliases, wiring the Catalog Sync workflow or the pre-push gate, adding or editing a served catalog, writing catalog specifiers in a package.json, adding imports to the plugin, explaining entries pnpm:export keeps in pnpm-workspace.yaml, running or reading rolldown-pnpm-config sync, sync --check or sync --local, a pre-push catalog gate that blocks a push, or a red Catalog Sync check on a release PR.
---

# rolldown-pnpm-config

A config-dependency plugin is one workspace package whose build emits a
self-contained `pnpmfile.mjs`. pnpm installs it as a config dependency and
calls its `updateConfig` hook. The `rolldown-pnpm-config` CLI edits the
plugin's config in place (`upgrade`, `sync`), writes the repository's own
`pnpm-workspace.yaml` (`export`), and gates the catalog in CI and on push
(`sync --check`, `sync --local`).

## Rules for every task

- Keep the `catalogs` literal inline in the `PnpmConfigPlugin({...})` call.
  The CLI reads and rewrites it statically; never hoist, spread or compute it.
- The default catalog is `catalogs.default` or the nested/flat `catalog`
  setting, never both; `overrides` also has a nested `{ rules, unused }` form.
  See [references/options.md](references/options.md).
- Dependencies use `catalog:<name>`; peers use `catalog:<name>:peers`.
- Never run `pnpm:up` or `pnpm:export` (or `upgrade` / `export` without
  `--dry-run`). They are the user's; tell the user which to run.
- Never put the plugin package in any catalog it serves.
- A config dependency installs without its dependencies. Bundle every
  import of the pnpmfile and never declare one as a dependency.
- Write each catalog entry as `{ dependency, peer?, source? }`, never the
  old `range`, entry-level `strategy` or `source: "registry"`, which fail the
  build.
- `sync` moves `source: "workspace"` entries and `upgrade` moves npm
  entries. Every workspace entry's catalog needs a pair in `sync.catalogs`,
  or the build fails. Never edit a workspace entry's `dependency` or
  `.changeset/catalog-sync.md` by hand.
- A family member (`catalogs.<name>.families`) is locked: an exact version,
  moved only by `upgrade --family <name>`, which is the user's to run and
  moves nothing outside the named families.
- Keep `private: true` in source; publishability is
  `publishConfig.access: "public"`.
- A gate's exit 1 is not proof of drift. Read `evaluated` and each
  section's `status` before acting.

## References

Load the reference that matches the task. Each stands alone.

| Reference | Load when |
| --- | --- |
| [references/wiring.md](references/wiring.md) | Adding the plugin to a repository: package layout, `effected.toml`, scripts and root aliases, every `sync` block field and default, the workflow and pre-push shapes |
| [references/catalogs.md](references/catalogs.md) | Adding or editing catalog entries or families, choosing a specifier, adding imports to the plugin, or entries `export` keeps in `pnpm-workspace.yaml` (union and map fields) |
| [references/options.md](references/options.md) | Writing or editing a plugin config, or looking up what a top-level key, `sync` field, value form, strategy or managed pnpm setting does |
| [references/sync.md](references/sync.md) | Running `sync`, `sync --check` or `sync --local`, reading their text or JSON report, applying a remedy, or a red Catalog Sync check |

## Assets

The skill's `assets/` directory holds the Catalog Sync workflow
(`catalog-sync.yml`) and the pre-push gate (`pre-push.sh`) to copy into a
repository. The wiring reference says how to adapt them.
