# Upgrading catalogs

The `rolldown-pnpm-config upgrade` command rewrites the version ranges in your config file in place. It reads the catalog packages you authored, resolves what is published, lets you pick new ranges and writes the file back — preserving the surrounding formatting and leaving everything outside the catalogs untouched.

`upgrade` moves the catalog entries that come from npm. An entry with `source: "workspace"` belongs to `rolldown-pnpm-config sync`, which moves it to the version its package's next release will publish (see [Workspace-sourced entries](#workspace-sourced-entries)). The members of a locked family move only when you ask (see [Locked families](#locked-families)).

## The command

```bash
npx rolldown-pnpm-config upgrade [file]
```

With no `file` argument the command autodetects the config: it scans the top-level `.ts` files in the current directory and picks the single one that calls `PnpmConfigPlugin(...)` with at least one catalog package. If zero or more than one file matches, it asks you to pass a path explicitly.

```bash
npx rolldown-pnpm-config upgrade pnpm-config.ts
```

Only simple ranges are touched — a bare version or a `^`/`~` range (`5.9.0`, `^5.9.0`, `~4.0.0`). Computed values or complex ranges are skipped and reported so the command never silently rewrites something it cannot parse back.

## Interactive table (default)

Run with no flags and the command shows every discovered catalog package at once as a table, one row per package, modeled on `pnpm up -i`. Each row is a radio group over that package's candidates with `●`/`○` bubbles — keep is preselected on every row, so the table starts as a no-op. Candidates appear in order: keep, then the latest in-range version, then `minor`, then latest. `↑`/`↓` (or `k`/`j`) move the cursor between rows, `←`/`→` (or `h`/`l`) move the selection within the row under the cursor, and `⏎` applies from wherever the cursor sits. `Esc` closes the table without writing anything and exits `0`; `Ctrl-C` interrupts it, writes nothing and exits `130`. The table scrolls to fit the terminal, and while versions resolve a live progress line shows how far along the run is.

Every discovered row is shown, including packages already at their newest version — those appear as non-selectable context so a fully up-to-date catalog is never hidden. The cursor starts on the first actionable row, skipping past any leading up-to-date ones. A workspace-sourced entry is a read-only row showing only its current version (`workspace; sync moves it`), and the cursor skips it. A locked family is one group row: `space` (or `→`) opens it to list its members, which are selectable only while it is open, and `←` closes it again, resetting its members to keep. When the run cannot prompt — piped output, a CI or agent audience, or `TERM=dumb` (see [Output, audience and exit codes](#output-audience-and-exit-codes)) — the command automatically falls back to the same projection `--preview` prints, since there is nobody to drive the table.

The `minor` candidate is the latest version within the package's current major line that sits beyond its caret range but below the next major — the meaningful intermediate for a `0.x` package whose caret locks the minor. It offers, say, `0.50.0` rather than forcing a jump straight from `0.49.x` to the `1.0` major. The tier is omitted when it would coincide with the in-range pick or the overall latest.

For an interop catalog the peer column shows a live group-derived floor recomputed from the current picks, so changing one member's version instantly updates every dependent's peer. A pick that no longer satisfies an in-group peer is flagged inline with `⚠`. A `source: "workspace"` member of the group constrains it through the `peerDependencies` in its own `package.json`, since its next release is usually not on the registry yet. Only peers written as semver ranges count; `catalog:` and `workspace:` peers are ignored.

```bash
npx rolldown-pnpm-config upgrade
# opens the radio-group table, then on <Enter>:
# Applied <n> changes.
```

## Flags

| Flag | Effect |
| ---- | ------ |
| `--yes` | Non-interactive. Takes the latest in-range version for every package without prompting. Never crosses a major bump, and fails hard — nothing written — on any warning, unsatisfiable range or package name the registry could not resolve at all. |
| `--dry-run` | Runs the identical table, picks, and interop reconciliation as an unflagged run, and skips only the final write. Composes with `--yes` for a non-interactive dry run. |
| `--catalog <name>` | Scopes the run to a single named catalog, in every mode: the interactive table, `--preview`, `--check` (drift and exit code come from that catalog alone), `--yes` (writes only its entries), `--dry-run` and both `--format json` documents. A name the config does not declare fails the run (exit `1`, nothing written) with a message listing the declared catalogs. A declared catalog with no rewritable entries is not an error. |
| `--preview` | Non-interactive projection: resolves every package, takes the default picks and prints the colorized summary — no table, no write. |
| `--full` | Applies to the non-interactive projection (`--preview` and the CI fallback): includes up-to-date entries, workspace rows and locked family rows the projection would otherwise omit. Rows print in config order, with a family's row where its first member sits, as in the table. The interactive table already shows every entry, so the flag is a no-op there. |
| `--family <name>` | Scopes the run to the members of this locked family: every mode moves or reports only them, never an entry in no family or a member of a family not named. Each member moves to its newest version within its breaking line (the major from `1.0`, the minor for `0.x`; never a prerelease from a stable version); the table opens its group. An interop entry left outside the run is not reconciled: when its peers and a moved member's version no longer agree, in either direction, the run prints a stranded-pair warning naming both and moves the member anyway. The warning names the run that moves the left-behind entry: a plain `upgrade` for an entry in no family, or `--family <its family>` added to the run for a member of an unnamed family. A workspace interop entry is never left behind: it stays pinned in its group, so a disagreement with it is an interop conflict. A `0.0.x` member never moves this way, because `^0.0.3` admits only `0.0.3`: pick its new version in the interactive table. Repeatable. A name no family carries is a usage error (exit `64`) listing the declared families, and so is any `--family` while a catalog's `families`, `members` or `exclude` is not a literal list. |
| `--check` | Pure drift gate: resolves exactly as `--yes` would, writes nothing (even combined with `--yes`), and exits `0` when every entry is in sync or `1` when anything would have been rewritten. A resolution failure also exits `1`, with a report on stderr labelled as a resolution error rather than drift. The exit code is the contract — release validation phases call this. |
| `--format <auto\|json>` | `auto` (the default) renders for whoever is reading. `json` is machine-readable output for the non-interactive modes (`--check`, `--yes`, `--dry-run`): stdout carries exactly one single-line JSON document; all human-facing text moves to stderr or is suppressed. Exit codes are unchanged. `--format json` is rejected as a usage error (exit `64`) with the interactive path and with `--preview`. This replaces the old `--json` flag, which is now an unknown flag. |

`--yes` is the unattended path — useful in scripts or a scheduled job:

```bash
npx rolldown-pnpm-config upgrade --yes
# Updated <n> packages; skipped <m>.
```

`--dry-run` runs the real table interactively and prints what would have been written, without touching the file. Its header carries a `DRY RUN` banner and the closing line reads `Dry run — no changes written.` instead of `Applied <n> changes.`:

```bash
npx rolldown-pnpm-config upgrade --dry-run
# example output (varies by environment)
```

`--preview` runs the full resolution and prints the colorized summary without entering the table — useful for inspecting what an upgrade would do before committing to it:

```bash
npx rolldown-pnpm-config upgrade --preview
# example output (varies by environment)
```

### `--format json` output

`--format json` is for scripts and CI (a GitHub Action parsing the CLI from bash): stdout is exactly one single-line JSON document — nothing else — so a captured `$(...)` feeds straight to `jq`:

```bash
out=$(npx rolldown-pnpm-config upgrade --check --format json) || echo "catalogs drifted or check failed"
echo "$out" | jq -r '.drift[] | "\(.catalog).\(.pkg): \(.from) -> \(.to // "?") (\(.source))"'
```

`upgrade --check --format json` emits `{"command":"check","inSync":true|false,"drift":[...]}` where each drift row is `{"catalog":"effect","pkg":"effect","from":"^4.1.0","to":"^4.1.7","source":"npm"}` (`to` is omitted for a peer-only resync; `family` is added for a family member moved by `--family`). When a locked family member has a newer version the run left alone, the document also carries a `locked` array in the same row shape; it never affects `inSync` or the exit code. A `--family` run that leaves an interop entry behind whose peers no longer agree with a moved member also carries a `stranded` array of `{"catalog","pkg","version","member","memberVersion","declaredBy","range"}` rows (`pkg` is the left-behind entry, `declaredBy` is `"pkg"` or `"member"`, whichever side's peer `range` fails, and a `family` key names `pkg`'s family when it is a member of one the run did not name); it too never affects `inSync` or the exit code. A failure keeps the non-zero exit but still emits a document — `{"command":"check","inSync":false,"error":{"kind":"resolution","message":"..."}}` — so a bash gate never sees exit `1` with an empty stdout; the human-readable failure label goes to stderr. `error.kind` is `"peer-strategy"` when the run refused to apply with an incompatible peer strategy, `"catalog"` when `--catalog` names no catalog the config declares, and `"resolution"` for every other failure. `upgrade --yes --format json` and `upgrade --dry-run --format json` emit `{"command":"upgrade","applied":true|false,"updated":n,"changed":[...],"skipped":[...],"conflicts":[...]}` (plus `locked` when it applies) with `changed` rows in the same shape as `drift`; `applied` is `true` only when the run wrote at least one change — it is `false` under `--dry-run` and on an already-in-sync run, so keying on it never mistakes a no-op for a real apply. Without one of those modes, `--format json` fails fast as a usage error (exit `64`) — JSON mode never enters the interactive table.

A prerelease-pinned package (for example `^3.0.0-next.8`) is offered same-track prerelease candidates (`next.9` and beyond) alongside the usual stable ones, instead of being frozen until a stable release ships. A package name the registry cannot resolve at all — a typo, a removed package, an auth failure — is surfaced as its own warning rather than silently treated as up to date: the table banners it, `--preview` appends it to the projection and `--yes` fails the run outright.

## Output, audience and exit codes

Every `rolldown-pnpm-config` command decides who its output is for. Pass `--human`, `--agent` or `--ci` (or `--audience <human|agent|ci>`), or set `ROLLDOWN_PNPM_CONFIG_AUDIENCE`; otherwise the CLI detects a coding agent or a CI job and falls back to a person. A person gets colour (when the terminal supports it) and the interactive table; an agent gets plain text with no escape sequences and never a prompt; a CI run gets plain text, rendered as a GitHub Actions log under Actions. Colour follows Node: `FORCE_COLOR` wins over `NO_COLOR`, and `NO_COLOR`, `NODE_DISABLE_COLORS` and `TERM=dumb` turn it off.

The product — summaries, `--check`'s report, `--format json` documents — goes to stdout. Warnings (such as a package the registry could not resolve) and failure reports go to stderr. `--log-level debug` (or `ROLLDOWN_PNPM_CONFIG_LOG_LEVEL`) adds diagnostics on stderr.

| Exit code | Meaning |
| --------- | ------- |
| `0` | Success, including `--check` with every catalog in sync. |
| `1` | `--check` found drift, or the run failed (no config file, a `--catalog` naming no declared catalog, a registry or resolution failure, an unsatisfiable range). |
| `64` | Usage error: an unknown flag (including the retired `--json`), a bad `--format` value, more than one audience flag, `--format json` without `--check`/`--yes`/`--dry-run` or with `--preview`, or a `--family` naming no declared family or used while families cannot be read statically. |
| `130` | You interrupted the interactive table with `Ctrl-C`; nothing was written. (`Esc` closes it with `cancelled; nothing written` and exits `0`.) |

## Peer values

A catalog package is usually a bare dependency string. It can also be the object form, which names its two outputs, `dependency` and `peer`:

```ts
catalogs: {
  default: {
    packages: {
      typescript: "^5.9.0",
      effect: { dependency: "^3.18.0", peer: { value: "^3.18.0", strategy: "lock" } },
      "left-pad": { dependency: "^1.3.0", peer: "*" },
    },
  },
}
```

The runtime emits each `peer` value verbatim as a separate peers catalog named `<name>:peers`, so consuming repos can reference a peer-compatible range distinct from the main one. (The legacy camelCase `<name>Peers` alias from earlier releases is no longer emitted.) A bare-string `peer` is hand-set: nothing derives it. `{ value, strategy }` tells the command how to recompute `value` whenever `dependency` moves:

- `lock` pins the peer to the exact resolved version **as published**, with `dependency`'s operator (`^6.5.1`) — including any prerelease identifier (`^3.0.0-next.8` stays `^3.0.0-next.8`, never rebuilt into an unpublished `^3.0.0`).
- `lock-minor` floors a stable version's patch to `.0`, with `dependency`'s operator (`^6.5.0`). On a prerelease version, flooring would exclude the very version being catalogued, so `lock-minor` degrades to `lock` behavior and reports a warning instead.
- `interop` reconciles the peers of the whole catalog group against each other's `peerDependencies`, and always writes a caret floor.

When `dependency` is an exact version, as every locked family member is, it has no operator to hand on, so the peer keeps the one its own `value` carries: `4.1.7` beside `~4.1.0` stays `~4.1.0`. When neither carries one, `lock` stays exact and `lock-minor` takes `~`. A `lock-minor` peer is therefore always a range. A bare floor version such as `4.1.0` or `0.74.0` is drift, and the next run that moves the entry rewrites it to `~4.1.0` or `~0.74.0`; for a locked family member that run is `upgrade --family <name>`. The floor does not have to be a published version: `~4.1.0` is accepted for a package first published at `4.1.5`.

`value` is required: write the initial peer yourself. Entries without a derived peer keep their `peer` exactly as written, even when you keep the current range for one that has one. The keys earlier releases read — `range`, a `strategy` beside `peer`, and `source: "registry"` — fail the build, naming `dependency`, `peer.strategy` and `"npm"`.

## Locked families

A catalog's `families` lock release families (see [Concepts](./03-concepts.md#locked-families-and-owner-scoped-overrides)). Every member is an exact version, and `upgrade` treats it as locked:

- `--yes` and `--check` skip it unless `--family <name>` names its family. `--check` still lists a member with a newer version, under `Locked family members with a newer version (not drift)`, with the `upgrade --yes --family <name>` command that would move it; that list never fails the gate.
- With `--family`, each member moves to its own newest version within its breaking line. Members need not share a version. A `0.0.x` member stays put, since its breaking line holds only its current version.
- In the table the family is one group row you open to pick members.
- A locked member that uses the `interop` strategy stays in its group at its current version, so a dependent is never moved past it.

`upgrade` reads `families` statically, like the rest of the catalog: keep each family, its `members` and its `exclude` as literal lists, or `--family` refuses to run.

## Workspace-sourced entries

An object-form entry can declare `source: "workspace"` for a package of the plugin's own monorepo. Its next version is the workspace's **next release version** — each package's current manifest version overlaid with any pending changeset bump — and only `rolldown-pnpm-config sync` moves it. `upgrade` never does: `--yes` and `--check` neither move nor report it, the table shows it read-only, and `upgrade` reads no pending changesets. `source` is orthogonal to the peer strategy: `source` decides where the version comes from, `peer.strategy` still decides how `peer` is derived from it.

```ts
catalogs: {
  effected: {
    packages: {
      "@effected/semver": { dependency: "^0.5.0", peer: { value: "^0.5.0", strategy: "lock-minor" }, source: "workspace" },
    },
  },
},
sync: { catalogs: [{ catalog: "effected", members: { scope: "@effected/*" } }] },
```

The value is `"workspace"`, never `"workspace:^"` — the colon form reads as the pnpm workspace protocol, which cannot resolve for consumers of a published config dependency. Every workspace entry's catalog needs a pair in `sync.catalogs` (or the one-pair `sync: { catalog, members }` shorthand): a workspace entry in a catalog no pair owns, or any workspace entry with no `sync` block, fails the build and every install, since nothing would ever move it. `sync`, in turn, moves only workspace entries and leaves a synced catalog's npm entries to `upgrade`.

When `sync` resolves a workspace entry:

- **The release-age gate exempts it.** An unpublished next version has no publish timestamp, so the gate would otherwise hold every workspace entry forever.
- **It takes the workspace version even outside the caret range.** `^0.2.0` does not contain `0.3.0`, but the workspace version is this repo's own declared next release, not a surprise registry major.
- **A malformed pending changeset fails the run.** It drops only its own bumps, so the packages it names would resolve to their current version rather than their next; `sync` fails before writing (`error.kind` `"changeset"`) rather than write a range one release behind.

Builds never write. The `PnpmConfigPlugin` build reads the config exactly as authored — the CLI owns all source rewriting: `upgrade --yes` applies npm drift, `sync` applies workspace drift, and `upgrade --check` and `sync --check` are the CI drift gates. A sync workflow runs the CLI, not the build.
