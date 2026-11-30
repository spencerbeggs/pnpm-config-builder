---
type: Glossary
title: materialize
description: normalizeCatalogs materializing a `<name>:peers` (or `<name>:exact`) catalog from the values a catalog declaration carries.
status: stable
generated:
  by: okfit/claude-code
  at: 2026-11-30T23:49:44Z
sources:
  - id: catalogs-impl
    resource: ../../package/src/catalogs.ts
x-okfit-integrity:
  generated:
    body: d4aa89977d34f05a
---

# materialize

`normalizeCatalogs` materializes a `<name>:peers` catalog: for every
package in a catalog declaration that carries a `peer` value, it emits that
value verbatim into a sibling catalog named `<name>:peers`, skipping
packages with no `peer`[^catalogs-impl]. A declaration with `exact: true`
likewise materializes `<name>:exact`, each range with its operator
stripped. This is what [freeze](freeze.md) validates into
[base](base.md).catalogs: a value the build derives becomes a catalog
entry that actually appears.

An earlier sense, the `upgrade` CLI inserting a missing `peer` literal into
the config source, is retired: `upgrade` no longer inserts a peer an entry
does not declare. An entry with no `peer` stays out of `<name>:peers`.

[^catalogs-impl]: catalogs-impl
