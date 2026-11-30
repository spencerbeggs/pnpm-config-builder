---
type: Glossary
title: owner
description: A package-name glob on a family whose regular dependency edges into the family's members are pinned by a generated `<owner>><member>` override; it never pins a peer edge.
status: draft
resource: ../../package/src/plugin/families.ts
generated:
  by: okfit/claude-code
  at: 2026-11-30T23:30:13Z
sources:
  - id: families
    resource: ../../package/src/plugin/families.ts
  - id: install-test
    resource: ../../package/__test__/integration/families-install.int.test.ts
  - id: glob-scratch
    resource: scratch pnpm 12.24 workspace, run 2026-11-30
x-okfit-integrity:
  generated:
    body: 0934c44471b1cc5a
---

# owner

An owner is one glob in a [family](family.md)'s `owners` list, such as
`@effected/*`. It does not mean a package's maintainer or a code owner, and
it has nothing to do with which command "owns" an entry (`upgrade` npm
entries, `sync` workspace ones).

For each owner and each member, the build emits one pnpm override,
`"<owner>><member>": "<member's exact version>"`, written with the glob as
authored (pnpm 12.24 accepts a glob parent selector).[^families][^glob-scratch] It pins the
edges from packages matching the owner into the member, and nothing else:

- **Dependency edges only.** pnpm never applies such an override to a peer
  edge: the owner's declared peer range is rewritten, but it still resolves
  the consumer's copy. A member an owner reaches through a peer is fixed by
  the consumer's own `catalog:<name>` dependency, which a family member's
  exact version already pins.[^install-test]
- **Never graph-wide.** A package that matches no owner keeps its own
  resolution of the member, so a graph may hold two copies.

The owner side carries no version, so it follows whatever version `sync`
moves the owner to. An authored `overrides` selector wins over a generated
one with the same spelling. See
[catalog families](../decisions/catalog-families.md).

[^families]: `package/src/plugin/families.ts`
[^install-test]: `package/__test__/integration/families-install.int.test.ts`
[^glob-scratch]: scratch pnpm 12.24 workspace, run 2026-11-30
