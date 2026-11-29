---
"rolldown-pnpm-config": patch
---

## Maintenance

- `sync` now writes its running-list changeset and its breaking-floor changesets with `@effected/changesets`' `ChangesetFile.render` rather than a hand-built template. The files are byte-identical to before. A plugin name the changesets parser would not read back now fails the run with a message, rather than being written into a changeset that cannot be parsed.
