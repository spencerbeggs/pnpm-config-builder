# Concepts

This package has two layers. At build time you author a config and the plugin emits a pnpmfile. At install time that emitted pnpmfile runs inside the consuming repo. Knowing which layer you are in explains every other behavior below.

## The two layers

The build layer is where you and the plugin work: you declare the managed config as a `PluginConfig` object, `PnpmConfigPlugin` validates it and serializes it into a virtual pnpmfile module, and your bundler writes that module out as `pnpmfile.mjs`. Everything heavy lives here.

The runtime layer is the emitted `pnpmfile.mjs`. It carries a small zero-dependency runtime and nothing else — no build tooling, no external imports. That constraint exists because a pnpm config dependency cannot bring its own `node_modules`, so the shipped file has to be self-contained.

## Config-dependency pnpmfiles and updateConfig

A pnpm config dependency is a package pnpm fetches before it resolves the rest of the install. It can contribute a `pnpmfile`, which pnpm loads and whose hooks run during install. The hook this package emits is `updateConfig`: pnpm hands it the consuming repo's local pnpm config, and the hook returns a merged config with your centrally-managed settings folded in.

This is how one published package can govern pnpm settings across many repos. Update the config once, republish and every consumer picks up the change on its next install. See pnpm's [config dependencies](https://pnpm.io/config-dependencies) and [pnpmfile](https://pnpm.io/pnpmfile) docs for the loading mechanics.

## Catalogs

A catalog is a named set of version specifiers managed in one place. The `catalogs` field of your `PnpmConfigPlugin` config declares them, and each consuming repo references a catalog entry instead of pinning a version itself. Bumping a version in the catalog updates every repo that points at it. This is the version-management half of what the emitted pnpmfile carries. The pnpm settings are the other half.

Each package is a bare dependency string, or an object naming what it writes: `{ dependency, peer?, source?, exact? }`. `dependency` is any specifier pnpm accepts, served under `catalog:<name>`. `peer` is served under the separate peers catalog: a bare string is a hand-set value nothing touches, and `{ value, strategy }` tells the [`upgrade` CLI](./05-upgrading-catalogs.md) and `sync` how to re-derive that peer whenever they move the dependency. `source` says where the next version comes from: `"npm"` (the default) for a package on the registry, which `upgrade` moves, or `"workspace"` for a package of the plugin's own monorepo, which only `rolldown-pnpm-config sync` moves. Every workspace entry needs a `sync` pair for its catalog, or the build fails. The plugin's own `name` must never be an entry in any catalog, whatever its `source`: every catalog rewrite would bump the plugin, a release loop with no end, so the build fails on it. The keys earlier releases read, `range`, an entry-level `strategy` and `source: "registry"`, fail the build and name `dependency`, `peer.strategy` and `"npm"` instead.

The peers catalog is emitted under the colon-delimited name `<name>:peers`. Earlier releases also emitted a legacy camelCase alias (`<name>Peers`); that name is no longer generated, so a repo still referencing `catalog:<name>Peers` must switch to `catalog:<name>:peers`.

## Deriving peer allowedVersions from a catalog

`peerDependencyRules.allowedVersionsFromCatalogs` derives version-qualified `peerDependencyRules.allowedVersions` rules from a catalog, so you do not hand-maintain a rule per package. It is a build-time directive: the plugin resolves it, folds the result into `allowedVersions` and bakes it into the emitted pnpmfile, so it applies through both the runtime hook and `rolldown-pnpm-config export`.

```ts
peerDependencyRules: {
  allowedVersionsFromCatalogs: { catalog: "effect", peer: "effect", prefix: null },
  // or an array of directives to merge rules from several catalogs
}
```

For every exact-pinned entry in `catalog` (other than `peer` itself) it emits a qualified rule `"<name>@<pin>><peer>": <peerValue>`, where `<peerValue>` is the `peer` package's own catalog range. pnpm applies each qualified rule only when the parent instance's version matches the exact pin, so a same-named satellite on a different version line keeps its real unmet-peer complaint. `prefix` transforms the value: omit it to use the peer range verbatim, set `"^"` / `">="` (etc.) to re-prefix, or set `null` / `""` to strip to an exact version. Non-exact entries are skipped rather than widened, and a manually authored `allowedVersions` entry wins on a key clash.

## Locked families and owner-scoped overrides

A catalog can declare `families`: release families whose members are locked against each other. Each family names its members explicitly, as exact entry names or globs over the same catalog's entries, minus an optional `exclude`, and optionally names the `owners` whose dependencies on the members must be pinned:

```ts
catalogs: {
  effect: {
    packages: {
      effect: "4.1.7",
      "@effect/platform-node": "4.1.7",
      "@effect/tsgo": "0.6.0",
    },
    families: [
      { name: "effect", members: ["effect", "@effect/*"], exclude: ["@effect/tsgo"], owners: ["@acme/*"] },
      { name: "tsgo", members: ["@effect/tsgo"] },
    ],
  },
},
```

Every member is locked: its `dependency` must be one exact version (a family of one locks a standalone tool), it cannot be a `source: "workspace"` entry, and `upgrade` moves it only when `--family <name>` names its family. A `--family` run moves only the named families' members; an entry in no family moves only on a plain `upgrade`. A package belongs to one family at most, and a family name is unique across the whole config. An exact name that is no entry, or a glob that matches none, fails the build, so a typo cannot silently shrink the family.

Each owner glob adds one pnpm override per member, `"<owner>><member>": "<version>"`, so a package matching `@acme/*` that depends on `effect` resolves exactly `4.1.7`. The override is baked into the emitted pnpmfile at build time and applies through the runtime hook, `rolldown-pnpm-config export` and `preview`. It is scoped, never global: a package that matches no owner keeps its own resolution, so the graph may hold two copies rather than force a dedupe. It also pins regular dependency edges only. pnpm does not apply an override to a peer edge (it rewrites the declared peer range, but the package still resolves the consumer's copy), so a member an owner reaches through a peer is fixed by the consumer's own `catalog:` dependency, which the exact rule already pins. Authored `overrides` merge with the generated ones, and an authored selector wins over a generated one.

The earlier `overridesFromCatalogs` directive is gone; a config that sets it fails the build. Declare a family with `owners`, or write `overrides`, instead.

## Enforcement: absent, warn, error

When the hook merges your config into a consuming repo, the repo may already declare a value that diverges from yours. Each managed field decides what happens when it does, through one of three enforcement levels:

- `absent` — merge silently. The divergence is allowed and nothing is printed.
- `warn` — merge but print a warning box describing the divergence.
- `error` — fail the install. The divergence is rejected and pnpm stops.

The base rule is that the child config wins: a consuming repo can override a managed value. Enforcement governs how loud that override is. A repo on `warn` keeps its own value and sees a notice; a repo on `error` cannot diverge at all.

Divergences come in two kinds, which drive two separate warning boxes. An override divergence is a plain value mismatch — the repo set something different from the managed default. A security divergence is a value mismatch on a security-relevant field, such as a weakened `minimumReleaseAge` or a loosened build allowlist; it gets its own box so it stands out from routine overrides.

## Where to go deeper

For the internals — the strategy engine, the field registry, the build-time `freeze` step and the build-to-runtime emit pipeline — see the knowledge bundle at [`okf/`](../okf): [`okf/modules/`](../okf/modules) for each subsystem's boundary, [`okf/decisions/`](../okf/decisions) for why it is shaped that way, and [`okf/glossary/`](../okf/glossary) for the vocabulary used throughout.
