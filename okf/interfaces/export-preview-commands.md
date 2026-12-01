---
type: Interface
title: export and preview commands
description: The consumer-facing contract of `rolldown-pnpm-config export [path]` and `rolldown-pnpm-config preview [path]`.
x-okfit-kind: cli
resource: ../../package/src/cli/commands/export.ts
status: stable
generated:
  by: okfit/claude-code
  at: 2026-12-01T01:54:03Z
sources:
  - id: export-ts
    resource: ../../package/src/cli/commands/export.ts
  - id: preview-ts
    resource: ../../package/src/cli/commands/preview.ts
  - id: local-merge-ts
    resource: ../../package/src/cli/local-merge.ts
  - id: effective-ts
    resource: ../../package/src/cli/effective.ts
x-okfit-integrity:
  generated:
    body: 8f175e612ad0a5cd
---

# export and preview commands

## `export [path]`

Runs the effective pipeline — freeze, filter to workspace fields,
`excludeByRepo`, local directives, overlay, write — and materializes the
result into the consuming repo's `pnpm-workspace.yaml`
(`runExport`, `package/src/cli/commands/export.ts`). Prints a success
line, `✓ Exported to <path>`, on stdout.[^export-ts] It also prints
stale-entry and key-mismatch warnings to stderr from the patch reconcile
report.[^export-ts]

An existing `pnpm-workspace.yaml` is edited in place rather than
re-rendered. Comments, the author's key order, each scalar's quoting, line
endings and every unchanged line are kept, and a list gains or loses only
the items that changed. Inserted content follows the file's own indent width,
sequence indentation and quote style, including quoting new keys, values or
list items where their siblings quote by choice; new keys append to their
mapping. A file whose edits would not parse back to the intended result
(anchors, merge keys, colliding keys) is re-rendered whole in its own style.
A new or empty file is rendered from scratch with sorted keys, 2-space
indent, unindented sequences and single quotes. See
[the write-path decision](../decisions/workspace-write-path.md).[^export-ts]

The write is atomic: a temp file beside the target, then a rename over it, so a
crash leaves the old content or the new content, whole. A symlinked target keeps
its link and a file keeps its mode. The directory must be writable as well as
the file, and a read-only target is refused rather than overwritten; either
fails with `Cannot write <path>` and leaves the file untouched.[^export-ts]

## Only managed settings are written

`export` applies a `local` key only when it names a managed workspace
setting (`WORKSPACE_FIELDS`, `package/src/cli/effective.ts`). Plugin-only
keys such as `localPatchesDir`, which steers patch discovery, and any other
key that is not a pnpm setting never reach `pnpm-workspace.yaml`, in the
write or in the dry-run diff. `overrides` still always runs, so its
file-protocol entries are preserved with no `local` at all.[^effective-ts]

## Union fields keep the file's entries

For a field whose runtime strategy is `arrayUnion` or `arrayRecordUnion`
(the set is derived from `FIELD_REGISTRY` as `UNION_EXPORT_FIELDS`),
`export` writes the union of the managed value and what the file already
holds, as install does. Entries a person added to `pnpm-workspace.yaml` are
kept; deleting an entry that has since dropped out of management is the
user's job, and `export` does not report it.[^local-merge-ts] Rules:

- Record fields of string arrays are unioned per key and the keys sorted,
  the same merge the runtime strategy uses (`unionRecord`).
- A `local` directive of `strategy: "difference"` subtracts its `value` from
  the union of managed and file, so a removed entry does not return from the
  file.
- A `local` bare value, or `{ value }`, overwrites the managed value first,
  and the file's entries are then unioned onto that result.
- `strategy: "rewrite"` opts the field out: the managed value wins and the
  file's entries are dropped (see [LocalDirective](local-directive.md)).
- Scalar fields, and map fields with another strategy (`overrides`,
  `allowBuilds`, `peerDependencyRules`), are unchanged: the managed value
  replaces the file's.

## Map fields keep the file-only keys

For a field whose runtime strategy is `mapChildWins` or `sectionMerge`
(`MAP_EXPORT_FIELDS`, derived from `FIELD_REGISTRY`), `export` merges the
file's value through the runtime strategy function, with the file as the
base and the managed value on top: for `mapChildWins`,
`{ ...file, ...managed }`; for `sectionMerge`, list keys unioned and every
other key `managed ?? file`.[^local-merge-ts] Keys only the file holds are
kept, and the managed value wins on a key both hold, so a managed change
(a catalog or `configDependencies` bump) is exported. A deliberate
repo-specific value for a managed key goes in `local`. The `local` rules
match the union fields: a bare value or `union` applies first and the
file-only keys are kept under it, `rewrite` returns the managed value, and
`difference` removes the keys its `value` names (a list of key names, or a
map whose keys are removed) from file merged with managed. `export`'s
own `patchedDependencies` step still lays this plugin's discovered patches,
at their local paths, over the result.[^export-ts]

`preview` shows the same result for union and map fields, since it is built
from the same pipeline.

## The default catalog and nested forms

`export` writes the default catalog under the key the consumer's
`pnpm-workspace.yaml` already uses: flat `catalog`, nested `catalog` with
sub-keys, or `catalogs.default`; when the file has neither it writes
`catalogs.default`, and it never writes both. Nested `overrides` in the file
stays nested (`rules`, `unused`). The default catalog merges per package with
the file's own entries: the managed value wins on a shared key and entries only
the file holds are kept. Preview and the sync export gate read either spelling,
and a second-form conflict surfaces as `PreviewError`, `LocalGateError` or
`ExportError`.

## Named catalogs

Every managed named catalog merges per package with the file's catalog of
the same name, as the default catalog does and as install does: the managed
value wins on a shared key, and a package only the file holds is kept.
`local.catalogs: { strategy: "rewrite" }` opts the named catalogs out: each
managed catalog then replaces the file's by name. A catalog only the file
holds, including one the plugin has stopped serving, is never deleted by
`export`. A package the plugin stops serving inside a catalog it still
serves likewise stays in the file until it is removed by hand or by a
`rewrite`. `preview` shows the same result.[^effective-ts]

## `export [path] --dry-run [--full]`

Runs the same pipeline but skips the write. Prints the canonical diff to
stdout, headed `<path> (dry run — not written)`; for a person at a colour
level the diff is coloured and a legend precedes it, and for an agent or a
pipe it is plain text whose gutters (`+`/`-`/`~`) and tags (`(local)`,
`(unmanaged)`) carry the meaning (see [CLI output](cli-output.md)).
`--full` emits the entire canonical tree rather than changed lines plus
surrounding context.[^export-ts]

## `preview [path]`

An interactive tabbed explorer over three views — Changes, Full, and
Simulated (`buildPreviewViews`, `package/src/cli/preview-views.ts`) — each
scrolling to fit the terminal. Tab and Shift-Tab switch views; `q`,
Enter, Esc and Ctrl-C all close it with exit `0`, since it is read-only.
When the run cannot prompt (`CliInteractive` is false), `preview` prints
the Changes view instead and exits.[^preview-ts]

## File argument

The file arg is optional on both commands (`pathArg` in `export.ts` and
`preview.ts`); when the workspace path is not passed explicitly,
`resolveWorkspacePath` locates the nearest `pnpm-workspace.yaml` upward
from the directory the CLI was invoked in.[^export-ts][^preview-ts]

[^export-ts]: export-ts
[^preview-ts]: preview-ts
[^local-merge-ts]: local-merge-ts
[^effective-ts]: effective-ts
