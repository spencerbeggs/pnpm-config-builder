---
"rolldown-pnpm-config": minor
---

## Features

### Build refuses a catalog entry that names the plugin itself

The build now fails with a `ConfigError` when a catalog entry's name is the plugin's own `name` (the `PnpmConfigPlugin({ name })` value), in any catalog and with any `source`. A plugin serving its own name is bumped by every catalog rewrite, a release loop with no end, so the config is rejected up front instead. Remove the entry to build again. Closes #373.

## Bug Fixes

### `export` and `preview` merge named catalogs like install does

`export` and `preview` now merge every managed named catalog, per package, over the file's own catalog, the same way install does and the way the default catalog already did. The managed value wins on a shared key, and a package that only the file holds is kept. Previously a managed catalog replaced the file's catalog of the same name, so `export` could drop entries. Set `local.catalogs: { strategy: "rewrite" }` to restore replace-by-name. Closes #370.

### `lock` and `lock-minor` peers keep their operator

`upgrade` and `sync` no longer strip the operator from a `lock` or `lock-minor` peer when the dependency is exact, as every locked-family member is.

* The peer keeps the operator its own literal carries, so `4.1.7` beside `~4.1.0` stays `~4.1.0`.
* With no operator on either side, `lock-minor` writes a range (`~` from 1.0, `^` on 0.x) and `lock` stays exact.
* A peer already stripped to a bare floor such as `4.1.0` is repaired on the next run that moves the entry. For a locked family member, run `upgrade --family <name>`.
* `upgrade` no longer refuses a `lock-minor` peer whose floor version was never published, such as a member first published at 4.1.5 with floor `~4.1.0`.

Closes #375 and #374.

### Workspace members' peers feed interop reconciliation

Interop reconciliation reads a `source: "workspace"` member's `peerDependencies` from its own `package.json` instead of the registry. Its peer on an in-group npm entry now sets that entry's floor, and a conflict is reported when the peer is unsatisfied. Only peers written as semver ranges count; `catalog:` and `workspace:` peers are ignored. Closes #371.

### `upgrade --full` prints catalogs in config order

`upgrade --preview --full` and `--dry-run --full` now print catalogs in config order, including a catalog that holds only a locked family. A family's row sits where its first member sits, as in the interactive dialog. Closes #372.
