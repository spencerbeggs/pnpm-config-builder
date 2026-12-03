---
"rolldown-pnpm-config": minor
---

## Bug Fixes

### `upgrade --family` now scopes the run to the named families

`rolldown-pnpm-config upgrade --family <name>` used to add the family on top of a plain upgrade, so it also moved entries that belong to no family (#387). It now scopes the run to the named families' members in every mode: `--yes`, `--dry-run`, `--check`, `--preview` and the interactive table.

* Entries in no family, and members of families the run does not name, are no longer moved
* They are also no longer listed in `locked`, since they are outside the run
* A plain `upgrade` without `--family` is unchanged
* An interop entry the run leaves behind is no longer reconciled with the family, so when its peers and a moved member's new version no longer agree, in either direction, the run warns about the stranded pair and names the run that fixes it: a plain `upgrade` for an entry in no family, or `--family <its family>` added to the run for a member of an unnamed family. A workspace interop entry stays pinned in its group, as before, so a disagreement with it is an interop conflict rather than a stranded pair. The warning never holds the member back or changes the exit code, and the JSON documents carry it as a `stranded` array

**Behavior change:** a run that relied on `upgrade --yes --family X` to move everything plus family X now moves only family X. To keep the old result, run a plain `upgrade --yes` as well.

```bash
# Moves only the members of the "effect" family
rolldown-pnpm-config upgrade --yes --family effect

# Moves every other entry; family members stay locked
rolldown-pnpm-config upgrade --yes
```

## Documentation

* The shipped agent skill (`SKILL.md`, `references/catalogs.md`, `references/options.md`) now says that `upgrade --family` moves nothing outside the named families
* The README and the upgrade docs describe `--family` as a scope, not an addition
