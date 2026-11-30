---
"rolldown-pnpm-config": major
---

## Breaking Changes

The plugin now follows pnpm 12's settings catalog for the nested `overrides` and `catalog` forms, which changes what a config can contain and what a build accepts.

### The default catalog now applies at install

A managed `catalog` was ignored by pnpm at install, because pnpm reads only `catalogs.default` from the hook. `catalog` is now a full catalog that ships as `catalogs.default`, so a config that set it will start to take effect. Check any `catalog` you declared before upgrading.

### New build failures on conflicting keys

The build now fails with a `ConfigError` naming both keys on:

* a sub-key together with its twin setting, such as `overrides.unused` with `warnUnusedOverrides`
* `catalog` together with `catalogs.default`
* a `value`, `enforcement` or `excludeByRepo` wrapper on `catalog`
* a foreign key beside `rules` or `entries`, a non-object `rules` or `entries`, or an `unused` outside its two values

Migration: declare the default catalog in one place, and set each pnpm setting through either its nested sub-key or its own key, never both.

### Three settings are newly managed

`warnUnusedOverrides`, `catalogPrune` and `saveCatalogName` join the policy table, bringing the managed fields to 113. A config that already named one of them as a plain setting keeps working.

## Features

### Nested `overrides` and `catalog`

`overrides` takes `{ rules, unused }` as well as a flat map, and `catalog` takes `{ entries, mode, defaultSaveTarget, unused }` as well as a flat map. The build desugars them into the shape pnpm hands the hook, so the shipped payload never contains `catalog`.

```ts
overrides: { rules: { "left-pad": "1.3.0" }, unused: "ignore" },
catalog: { entries: { effect: "^4.0.0" }, unused: "prune" },
```

`catalog` supports `:exact` and `:peers` variants, `overridesFromCatalogs` pinning with `catalog: "default"`, and `upgrade` discovery.

### Export keeps the file's spelling

`export` writes the default catalog under the key the consumer's `pnpm-workspace.yaml` already uses, flat `catalog`, nested `catalog` or `catalogs.default`, and merges it per package with the file's own entries.
