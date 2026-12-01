---
type: Decision
title: Catalog sync lives in the CLI
description: The catalog-sync workflow is one `sync` command driven by a `sync` config block, not a script copied into each plugin repository and not a separate package.
status: stable
generated:
  by: okfit/claude-code
  at: 2026-11-29T03:41:48Z
sources:
  - id: sync-ts
    resource: ../../package/src/cli/commands/sync.ts
  - id: define-plugin-ts
    resource: ../../package/src/define-plugin.ts
  - id: issue-352
    resource: https://github.com/spencerbeggs/rolldown-pnpm-config/issues/352
tags:
  - architecture
  - dx
  - release
x-okfit-integrity:
  generated:
    body: a37b1068d22fae94
  verified:
    by: human:spencer
    at: 2026-11-30T23:59:21Z
    content: 665922a238d93e6f
verified:
  - by: human:spencer
    at: 2026-11-30T23:59:21Z
---

# Catalog sync lives in the CLI

## Context

Two plugin repositories — effected and vitest-agent — each carried a copy of
an ~850-line catalog-sync script (the latter adding a local gate), and the
copies were already drifting.[^issue-352] Porting one turned up a bug: its
regex literal reader missed quoted catalog keys. The script's hard part —
resolving and rewriting catalog versions — already lived in this CLI as
`upgrade`, and a third config-dependency repository would have meant a third
copy.

## Decision

Move the generic parts into the CLI as `rolldown-pnpm-config sync`, and move
what varies per repository into a top-level `sync` block on
`PnpmConfigPlugin({...})`, read statically like `local`.[^define-plugin-ts]
Write mode reuses the `upgrade` pipeline in-process, scoped to the sync
catalog; `--check` and `--local` are the two read-only gates. Membership,
ripple repair and the running-list check read and edit the catalog literal
through the CLI's existing oxc layer, so the quoted-key bug is gone by
construction. Templates for the workflow and pre-push hook ship in the
agent skill rather than in a scaffolding command.

See [sync command](../interfaces/sync-command.md).

## Alternatives rejected

- **Keep a hand-copied script in each repository.** This is the status quo
  the issue set out to end: the copies drift, each carries its own
  regex-based reader, and each new repository pays the cost again.
- **A separate package for the sync tooling.** The logic depends on
  `upgrade`'s planning and rewrite code and on the plugin's config shape;
  splitting it would need a published seam over both and a second release
  train, for code every plugin author already installs this package to run.
- **A separate `catalog-sync.toml`, or a `sync` key on each catalog
  declaration.** A second file drifts from the catalog it describes, and a
  per-catalog key spreads one repository-wide policy across catalogs when
  only one is synced.
- **An `init` scaffolder.** It would have to merge into a hook file that
  other tooling owns and guess each repository's secret names.

[^issue-352]: `issue 352`
[^define-plugin-ts]: define-plugin-ts
