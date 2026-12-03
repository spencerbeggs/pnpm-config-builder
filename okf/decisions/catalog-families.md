---
type: Decision
title: A catalog declares locked families whose overrides are scoped to their owners
description: "`catalogs.<name>.families` lists release families by name; every member is an exact npm entry that `upgrade` moves only under `--family`, and each owner glob pins the members on its regular dependency edges with `<owner>><member>` overrides, never graph-wide. It replaces `overridesFromCatalogs`, which now fails the build."
status: stable
tags:
  - deps
  - config
  - release
generated:
  by: okfit/claude-code
  at: 2026-12-03T19:13:05Z
sources:
  - id: families
    resource: ../../package/src/plugin/families.ts
  - id: catalogs
    resource: ../../package/src/catalogs.ts
  - id: freeze
    resource: ../../package/src/plugin/freeze.ts
  - id: install-test
    resource: ../../package/__test__/integration/families-install.int.test.ts
  - id: families-test
    resource: ../../package/__test__/plugin/families.test.ts
  - id: upgrade-families
    resource: ../../package/__test__/cli/upgrade-families.int.test.ts
  - id: plan
    resource: ../../package/src/cli/plan.ts
  - id: owner
    resource: conversation with the repository owner
    author: human:spencer
    last_modified: 2026-11-30T00:00:00Z
x-okfit-integrity:
  generated:
    body: 352d5c19bdd07f79
  verified:
    by: human:spencer
    at: 2026-12-03T19:16:36Z
    content: 32bee825961b37cf
verified:
  - by: human:spencer
    at: 2026-11-30T23:59:13Z
  - by: human:spencer
    at: 2026-12-03T19:16:36Z
---

# A catalog declares locked families whose overrides are scoped to their owners

## Context

The most common need was locking a release family against itself, and it
took three mechanisms: the `:exact` catalog, `~minor` peers, and a global
`overridesFromCatalogs` block plus hand-written parent-scoped pins for
prereleases. The Effect family is the case that keeps coming back:
`@effect/platform-node@4.1.7` depends on `@effect/platform-node-shared` at
exactly `4.1.7`, both peer on `effect: ^4.1.7`, which admits a newer
`effect`, and on that line patches have broken code built against earlier
ones. The owner wants to fix the version their own packages use, not to
force one `effect` on the whole graph: "it's better to end up with two
versions in a graph than dedupe".[^owner] `overridesFromCatalogs` pinned
graph-wide and rewrote the shipped catalog to the pinned version; no
earlier Decision recorded it, so this one stands alone rather than
superseding one.

Two pnpm 12.24 facts were measured in a real install:

- **pnpm does not apply a parent-scoped override to a peer edge.**
  `own>is-number: 6.0.0` rewrote `own`'s declared peer range, but `own`
  still resolved the consumer's `is-number@7.0.0` and printed a peer
  warning. A regular dependency edge (`dep>is-number`) was pinned.[^install-test]
- **pnpm accepts a glob parent selector.** An owner of `ow*` pinned the
  `own` edge to the member's version and left `other`, which the glob
  misses, on the consumer's 7.0.0; with the owner removed the `own` edge
  takes 7.0.0 too.[^install-test]

## Decision

`CatalogDeclaration.families` is a list of `{ name, members, exclude?,
owners? }`, resolved at build time by `resolveFamilies`:[^families][^catalogs]

- **Membership is explicit, and may use globs.** `members` and `exclude`
  take exact names or globs over the same catalog's entries, and `exclude`
  wins (`members: ["effect", "@effect/*"], exclude: ["@effect/tsgo"]`). An
  exact name that is no entry, or a glob that matches none, fails the build,
  so a typo cannot silently shrink the family. A new entry matching a
  family's glob joins it, and so is locked. After expansion a package belongs
  to at most one family in the config.
- **Names are unique across the config, not per catalog**, because
  `upgrade --family <name>` selects by name alone. `members`, `exclude` and
  `owners` must be lists: a string would be iterated character by character,
  and an `owners` of `"own-*"` would emit `*>member`, a graph-wide pin.
- **Locked means exact.** Every member's `dependency` must be one exact
  version, or the build fails. Every `@effected/*` package reaches `effect`
  through a peer, and the peer limitation above means the only thing that
  fixes the `effect` they run against is the consumer's own direct
  dependency, the served `catalog:<name>` value. A `~4.1.7` member would
  drift to 4.1.9 under every owner. Members need not share one version.
- **No workspace members.** A member with `source: "workspace"` fails the
  build: a locked entry cannot be one `sync` moves (see
  [sync owns workspace entries](sync-owns-workspace-entries.md)).
- **Owner-scoped overrides.** Each owner glob emits one `overrides` entry
  per member, `"<owner>><member>": "<member's exact version>"`, written as
  authored: pnpm accepts the glob parent, so nothing is expanded. These pin
  regular `dependencies` edges only, such as a kit tool that depends on the
  kit exactly. They cannot pin a peer. No override ever pins a member
  graph-wide. A family of one locks a standalone tool and emits nothing
  unless it has owners.
- **Plain `overrides` stay.** The generated entries merge under the authored
  `overrides`, and an authored selector wins over a generated one with the
  same canonical spelling (`OverrideKey` format), so pnpm never sees one
  selector twice.[^families] With only generated entries, `overrides` still
  materializes.[^freeze] An authored override cannot contradict a family,
  though: a global selector (no parent) whose target is a member and whose
  value is not the member's exact version fails the build, because it would
  serve every edge, the consumer's own `catalog:` one included, a version
  the family does not lock. A parent-scoped selector, such as
  `@effect/platform-node@4.0.0-rc.118>@effect/platform-node-shared`, is the
  author's exception for one parent and always builds.[^families]
- **Every key is a known key.** A family takes `name`, `members`, `exclude`
  and `owners` only; any other key (`owner`) fails the build, naming the
  nearest valid key, as an unknown key on a catalog declaration, an entry
  or an object peer does.[^freeze]
- **`upgrade` moves a member only when asked.** `--yes` and `--check` skip
  members unless `--family <name>` (repeatable) names the family; `--check`
  lists a newer version for a locked member as informational, never drift.
  `--family` scopes the run to the named families' members: an entry in no
  family moves only on a plain `upgrade`, so advancing a release line never
  carries unrelated catalog moves with it. It was additive at first, moving
  the family on top of a plain run; that let an Effect advance move the
  build chain as well (#387).
  Interactively a family is one group row whose members are selectable only
  once it is opened.[^upgrade-families]
- **`overridesFromCatalogs` is removed.** A config that sets it fails the
  build: "declare a family with `owners` on the catalog, or write
  `overrides`, instead". `pinCatalogs` goes with it: members are exact by
  rule, so the served catalogs are never rewritten.[^freeze]

## Alternatives rejected

- **A global override of a family member.** It replaces an unrelated
  package's own copy of `effect`, the dedupe the owner refuses.
- **A per-entry `override: true` or `lock` flag.** Locking is a property of
  a group, and `@effect/tsgo` shows membership must be explicit rather than
  inferred from versions or edges. A family of one locks a standalone tool.
- **Requiring members to share one version.** Effect happens to link its
  versions; the rule would not hold for other families.
- **A ceiling range as the override value.** The owner said patches break
  and two copies beat a forced dedupe, so inside the owners' edges only the
  exact version is acceptable.[^owner]
- **Expanding a glob owner over the catalog's entries.** Planned as the
  fallback if pnpm refused a glob parent; the measurement showed pnpm
  accepts it, so the selector is written as authored.

## Consequences

- **Losing the global `@effect/tsgo` pin is accepted** (owner): the
  consumer's direct `catalog:<name>` value stays exact.[^owner]
- **A satellite shipping ahead of core is out of scope.** An override would
  only rewrite that satellite's declared peer range and would not change
  resolution.
- **`allowedVersionsFromCatalogs` starts emitting rules for members.** It
  derives rules only from exact entries, so once a family's members are exact
  it emits, for effected's satellites, `@effect/x@4.1.7>effect`. That is the
  directive working as written.
- **`--family` is an exception to the in-range rule, inside the breaking
  line.** An exact member's own range admits nothing newer, so `planEntry`
  computes an unlocked member's in-range tier over what a caret on its
  current version admits: the major from 1.0, the minor for 0.x, so a 0.74
  member never moves to 0.9x unattended, and a stable member never takes a
  prerelease.[^plan] A 0.0.x member never moves under `--family`: `^0.0.3`
  admits only `0.0.3`, so moving it is an interactive choice. That keeps "never a major unattended" from
  [major bumps are interactive-only](major-bumps-interactive-only.md), and
  narrows it further on 0.x.
- **`--family` reads families statically and literally.** When any
  catalog's `families`, or a family's `members` or `exclude`, holds a
  spread, identifier or call, the families are unreadable and any
  `--family` fails as a usage error ("could not read families statically"),
  never trusting a half-read list. A name no family carries is a usage error
  that lists the declared names. See
  [no execution of the config](static-config-discovery.md).
- **A locked member stays in its interop group** at its current version with
  no edits, so a dependent is never moved past the lock's peer.
- **The default catalog takes families only through `catalogs.default`**,
  because pnpm's `catalog` setting has no `families` key.
- The runtime gets no new strategy: families compile to ordinary `overrides`
  at build time.

[^families]: `package/src/plugin/families.ts`
[^catalogs]: `package/src/catalogs.ts`
[^freeze]: `package/src/plugin/freeze.ts`
[^install-test]: `package/__test__/integration/families-install.int.test.ts`
[^upgrade-families]: `package/__test__/cli/upgrade-families.int.test.ts`
[^plan]: `package/src/cli/plan.ts`
[^owner]: conversation with the repository owner
