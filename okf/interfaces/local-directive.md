---
type: Interface
title: LocalDirective
description: The per-field export-time override contract authors write under `local` in a `PnpmConfigPlugin({...})` call.
x-okfit-kind: api
resource: ../../package/src/define-plugin.ts
status: stable
generated:
  by: okfit/claude-code
  at: 2026-12-01T01:54:03Z
sources:
  - id: define-plugin-ts
    resource: ../../package/src/define-plugin.ts
  - id: local-merge-ts
    resource: ../../package/src/cli/local-merge.ts
x-okfit-integrity:
  generated:
    body: 4d5153c600d81ac0
---

# LocalDirective

## Shape

`LocalDirective<T>` (`package/src/define-plugin.ts:25-29`) is:

```ts
interface LocalDirective<T> {
 readonly preserve?: readonly string[];
 readonly value?: T;
 readonly strategy?: "union" | "difference" | "merge" | "rewrite";
}
```

Every key is optional.[^define-plugin-ts] The `local` field of
`PluginConfig` accepts, per key, either a raw value or a `LocalDirective`
wrapping one, for every config key except `name`, `local` and `sync`, plus the plugin-only
`localPatchesDir`.[^define-plugin-ts] `export` applies only the keys that
are managed workspace settings; the rest never reach
`pnpm-workspace.yaml` (see
[export and preview commands](export-preview-commands.md)). This is
export-time only: the `local` field is documented as "Export-only
overrides ... Ignored by the build and the shipped pnpmfile"
(`define-plugin.ts:94-99`).[^define-plugin-ts]

## Merge semantics

Applied by `applyLocalDirective(managed, raw, parsed, field)`
(`package/src/cli/local-merge.ts`). It first computes a base value from the
directive, then, for a union or map field, merges in what the existing file
holds, then applies `preserve` for `overrides`:

| Form | Effect on the base value |
| --- | --- |
| Bare value (no directive wrapper) | Overwrite the managed value. |
| `{ value }` | Overwrite the managed value. |
| `{ strategy: "union", value }` | Record merge — `{ ...managed, ...value }`, `value` wins on key clash — or array set-union, deduped with elements compared structurally. |
| `{ strategy: "difference", value }` | Remove `value`'s keys from a managed record, or remove `value`'s elements from a managed array, matching elements structurally so an object matches whatever its key order. On a map field (below), `value` is a list of key names or a map whose keys are removed. |
| `{ strategy: "merge", value }` | Treated as `union` semantics. Used by `local.patchedDependencies` to upsert this plugin's owned keys while preserving unowned ones. |
| `{ strategy: "rewrite" }` | Passthrough at this layer — carries no `value`, so the result is the managed value; the actual rewrite happens in the patch pipeline (see [patch-distribution](patch-distribution.md)). |

Further steps follow:

- **Union fields keep the file.** For a field in `UNION_EXPORT_FIELDS`
  (every field whose runtime strategy is `arrayUnion` or
  `arrayRecordUnion`), and unless the directive is `strategy: "rewrite"`,
  the existing file's value is unioned into the result. Records of string
  arrays union per key (`unionFile`). With `strategy: "difference"` the
  `value` is subtracted from managed-plus-file, so a subtracted entry does
  not come back from the file. `rewrite` is the opt-out: the managed value
  wins and the file's entries are dropped. See
  [export and preview commands](export-preview-commands.md).
- **Map fields keep the file.** For a field in `MAP_EXPORT_FIELDS` (every
  field whose runtime strategy is `mapChildWins` or `sectionMerge`), and
  unless the directive is `rewrite`, the result is merged with the file
  through the runtime strategy function, the file as the base and the result
  on top: keys only the file holds are kept, the result wins on a key both
  hold, and a section's list keys are unioned. `local` is the route for a
  deliberate repo-specific value on a managed key. With
  `strategy: "difference"` the named keys are removed from file merged with
  managed, so a removed key does not come back from the file; with nothing
  managed and nothing in the file the field stays absent.
- **`local.catalog` acts on the default catalog.** `catalog` is folded into
  `catalogs.default`, so `effectiveManaged` applies `local.catalog` there
  after `local.catalogs`, with the map-field results: a bare value replaces
  the managed default catalog, `union`/`merge` lays its packages over it,
  `difference` removes the listed packages from managed-plus-file, `rewrite`
  writes the managed catalog alone, and the file's own entries are otherwise
  kept under the result. A `local.catalogs` that also names `default` (a key
  of its value, or an element of a difference list) beside `local.catalog`
  fails naming both keys.
- **Named catalogs keep the file's packages.** After `local.catalogs`
  applies, each named catalog is laid over the file's catalog of the same
  name per package, the result winning on a shared key.
  `local.catalogs: { strategy: "rewrite" }` opts out: each managed catalog
  replaces the file's by name.
- **`preserve`** (`overrides` field only, applied last) copies back any
  entry from the existing file's `overrides` whose value string starts with
  `<proto>:` for a proto in the preserve list. It defaults to
  `DEFAULT_PRESERVE = ["file", "link", "workspace", "portal"]` when
  absent.[^local-merge-ts]

## `isLocalDirective` detection rule

`isLocalDirective(v)` (`package/src/cli/local-merge.ts`) treats `v`
as the directive form when it is a non-array object whose keys are a
**non-empty subset** of `DIRECTIVE_KEYS = {"preserve", "value",
"strategy"}`. A real override record that happens to
use foreign keys — for example a hand-written `overrides` map with a
package named `preserve` or `value` mixed with other keys — is not
mistaken for a directive as long as it carries at least one key outside
that set; it is instead treated as a bare value.[^local-merge-ts]

[^define-plugin-ts]: define-plugin-ts
[^local-merge-ts]: local-merge-ts
