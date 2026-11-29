---
type: Interface
title: LocalDirective
description: The per-field export-time override contract authors write under `local` in a `PnpmConfigPlugin({...})` call.
x-okfit-kind: api
resource: ../../package/src/define-plugin.ts
status: stable
generated:
  by: okfit/claude-code
  at: 2026-11-29T04:10:41Z
sources:
  - id: define-plugin-ts
    resource: ../../package/src/define-plugin.ts
  - id: local-merge-ts
    resource: ../../package/src/cli/local-merge.ts
x-okfit-integrity:
  generated:
    body: 8cc5cbb4759bc57a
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
wrapping one, for every config key except `name`, `local`,
`overridesFromCatalogs` and `sync`, plus the plugin-only
`localPatchesDir`.[^define-plugin-ts] `export` applies only the keys that
are managed workspace settings; the rest never reach
`pnpm-workspace.yaml` (see
[export and preview commands](export-preview-commands.md)). This is
export-time only: the `local` field is documented as "Export-only
overrides ... Ignored by the build and the shipped pnpmfile"
(`define-plugin.ts:94-99`).[^define-plugin-ts]

## Merge semantics

Applied by `applyLocalDirective(managed, raw, parsed, field)`
(`package/src/cli/local-merge.ts:72-116`). It first computes a base value
from the directive, then — for a union-strategy field — unions in what the
existing file holds, then applies `preserve` for `overrides`:

| Form | Effect on the base value |
| --- | --- |
| Bare value (no directive wrapper) | Overwrite the managed value (`local-merge.ts:73-79`, `local-merge.ts:86-87`). |
| `{ value }` | Overwrite the managed value (`local-merge.ts:86-87`). |
| `{ strategy: "union", value }` | Record merge — `{ ...managed, ...value }`, `value` wins on key clash — or array set-union, deduped with elements compared structurally (`local-merge.ts:37-50`, `local-merge.ts:83-85`). |
| `{ strategy: "difference", value }` | Remove `value`'s keys from a managed record, or remove `value`'s elements from a managed array, matching elements structurally so an object matches whatever its key order (`local-merge.ts:37-50`). |
| `{ strategy: "merge", value }` | Treated as `union` semantics (`local-merge.ts:83`). Used by `local.patchedDependencies` to upsert this plugin's owned keys while preserving unowned ones. |
| `{ strategy: "rewrite" }` | Passthrough at this layer — carries no `value`, so `result = managed` (`local-merge.ts:88-90`); the actual rewrite happens in the patch pipeline (see [patch-distribution](patch-distribution.md)). |

Two further steps follow:

- **Union fields keep the file.** For a field in `UNION_EXPORT_FIELDS`
  (`local-merge.ts:15-19`: every field whose runtime strategy is
  `arrayUnion` or `arrayRecordUnion`), and unless the directive is
  `strategy: "rewrite"`, the existing file's value is unioned into the
  result (`local-merge.ts:92-100`). Records of string arrays union per key
  (`unionFile`, `local-merge.ts:53-62`). With `strategy: "difference"` the
  `value` is subtracted from managed-plus-file, so a subtracted entry does
  not come back from the file (`local-merge.ts:95-96`). `rewrite` is the
  opt-out: the managed value wins and the file's entries are dropped. See
  [export and preview commands](export-preview-commands.md).
- **`preserve`** (`overrides` field only, applied last) copies back any
  entry from the existing file's `overrides` whose value string starts with
  `<proto>:` for a proto in the preserve list. It defaults to
  `DEFAULT_PRESERVE = ["file", "link", "workspace", "portal"]` when absent
  (`local-merge.ts:6`, `local-merge.ts:102-113`).[^local-merge-ts]

## `isLocalDirective` detection rule

`isLocalDirective(v)` (`package/src/cli/local-merge.ts:30-34`) treats `v`
as the directive form when it is a non-array object whose keys are a
**non-empty subset** of `DIRECTIVE_KEYS = {"preserve", "value",
"strategy"}` (`local-merge.ts:21`). A real override record that happens to
use foreign keys — for example a hand-written `overrides` map with a
package named `preserve` or `value` mixed with other keys — is not
mistaken for a directive as long as it carries at least one key outside
that set; it is instead treated as a bare value.[^local-merge-ts]

[^define-plugin-ts]: define-plugin-ts
[^local-merge-ts]: local-merge-ts
