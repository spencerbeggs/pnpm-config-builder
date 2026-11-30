---
type: Glossary
title: family
description: A named, locked group of exact-version entries in one catalog, declared under `catalogs.<name>.families`, that `upgrade` moves only when `--family` names it.
status: draft
resource: ../../package/src/plugin/families.ts
generated:
  by: okfit/claude-code
  at: 2026-11-30T23:24:43Z
sources:
  - id: families
    resource: ../../package/src/plugin/families.ts
  - id: catalogs
    resource: ../../package/src/catalogs.ts
x-okfit-integrity:
  generated:
    body: 78257264f5b587bd
---

# family

A family is one entry of a catalog declaration's `families` list:
`{ name, members, exclude?, owners? }`.[^catalogs] Its members are the
catalog entries `members` selects (exact names or globs) less those
`exclude` selects. Membership is explicit: a family is never inferred from
shared versions, a shared scope or the dependency graph, which is where it
differs from the looser "release family" of the wider ecosystem (all the
packages a project publishes together).

Every member is **locked**:[^families]

- its `dependency` is one exact version, and it is an npm entry, never
  `source: "workspace"`;
- `upgrade --yes` and `--check` leave it alone unless `--family <name>`
  names its family, and the interactive table shows the family as one group
  row to open;
- a package belongs to at most one family, and a family `name` is unique
  across the whole config, not only within its catalog.

Members need not share a version. A family of one locks a standalone tool.
A family's [owners](owner.md) add owner-scoped `overrides` for its members.
See [catalog families](../decisions/catalog-families.md) for why.

[^catalogs]: `package/src/catalogs.ts`
[^families]: `package/src/plugin/families.ts`
