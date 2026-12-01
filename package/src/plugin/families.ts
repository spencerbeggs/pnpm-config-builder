import { GlobPattern } from "@effected/glob";
import { OverrideKey } from "@effected/pnpm";
import { Range, SemVer, VersionSpecifier } from "@effected/semver";
import { Option, Result } from "effect";
import type { CatalogDeclaration, CatalogFamily } from "../catalogs.js";
import { dependencyOf, sourceOf } from "../catalogs.js";

/**
 * Every family in a config, resolved: each member package with the catalog
 * and family that lock it and its exact version, and the owner-scoped
 * `overrides` the families generate.
 *
 * @internal
 */
export interface FamilyResolution {
	/** Each family member by package name; a package belongs to at most one family. */
	readonly members: ReadonlyMap<
		string,
		{ readonly catalog: string; readonly family: string; readonly version: string }
	>;
	/** `"<owner>><member>": "<version>"` for every owner glob and member, before authored overrides merge in. */
	readonly overrides: Readonly<Record<string, string>>;
}

/**
 * The entries one `members` or `exclude` list selects. Each problem (an
 * invalid glob, an exact name that is no entry, a glob that matches none) is
 * handed to `problem`: the build throws on it, so a typo fails instead of
 * silently shrinking the family, while the CLI's static reading skips it.
 */
function select(
	patterns: readonly string[],
	entries: readonly string[],
	catalog: string,
	problem: (message: string) => void,
	list: "member" | "exclude",
): Set<string> {
	const selected = new Set<string>();
	for (const pattern of patterns) {
		const compiled = GlobPattern.compileResult(pattern);
		if (Result.isFailure(compiled)) {
			problem(`${list} "${pattern}" is not a valid glob: ${compiled.failure.message}`);
			continue;
		}
		const glob = compiled.success;
		if (!glob.hasMagic) {
			if (entries.includes(pattern)) selected.add(pattern);
			else problem(`${list} "${pattern}" is not an entry of catalog "${catalog}"`);
			continue;
		}
		const matched = entries.filter((name) => glob.matches(name));
		if (matched.length === 0) problem(`${list} glob "${pattern}" matches no entry of catalog "${catalog}"`);
		for (const name of matched) selected.add(name);
	}
	return selected;
}

/**
 * The package names of one catalog that each family claims, keyed by package:
 * `members` expanded over `entries`, less `exclude`. Tolerant by design: an
 * invalid glob or a name that is no entry selects nothing, because the CLI
 * reads `families` statically and the build, not the CLI, reports the
 * mistake. A package claimed twice keeps the first family; the build refuses
 * that config anyway.
 *
 * @internal
 */
export function familyMembership(
	families: ReadonlyArray<Pick<CatalogFamily, "name" | "members" | "exclude">>,
	entries: readonly string[],
): Map<string, string> {
	const out = new Map<string, string>();
	const ignore = () => {};
	for (const family of families) {
		const excluded = select(family.exclude ?? [], entries, "", ignore, "exclude");
		for (const name of select(family.members, entries, "", ignore, "member")) {
			if (!excluded.has(name) && !out.has(name)) out.set(name, family.name);
		}
	}
	return out;
}

/** The plain version an exact dependency names, or `null` for any range, tag or operator. */
function exactVersionOf(dependency: string): string | null {
	const parsed = Result.getOrNull(VersionSpecifier.parseResult(dependency));
	return parsed === null || parsed.operator !== "" ? null : parsed.version.toString();
}

/**
 * Resolve every catalog's `families`: expand `members` and `exclude` over the
 * catalog's entries, check each member is locked (exact, not a workspace
 * entry, in one family only), and generate one owner-scoped override per
 * owner glob and member. Pure; throws an `Error` naming the catalog and
 * family on any violation, which freeze reports as a `ConfigError`.
 *
 * @remarks
 * Owners are emitted as pnpm parent selectors written as authored, globs
 * included: pnpm 12.24 matches `own-*>is-number` against a parent named
 * `own-a` (measured), so no expansion is needed. The override pins regular
 * dependency edges only; pnpm never applies one to a peer edge.
 *
 * @internal
 */
export function resolveFamilies(catalogs: Readonly<Record<string, CatalogDeclaration>>): FamilyResolution {
	const members = new Map<string, { catalog: string; family: string; version: string }>();
	const overrides: Record<string, string> = {};
	// Names are unique across the config, not per catalog: `upgrade --family`
	// selects by name alone.
	const names = new Map<string, string>();
	for (const [catalog, decl] of Object.entries(catalogs)) {
		// Non-declaration siblings are normalizeCatalogs' to ignore.
		if (typeof decl !== "object" || decl === null || typeof decl.packages !== "object" || decl.packages === null) {
			continue;
		}
		if (decl.families === undefined) continue;
		if (!Array.isArray(decl.families)) throw new Error(`catalogs: families of catalog "${catalog}" is not a list`);
		const entries = Object.keys(decl.packages);
		for (const family of decl.families as readonly CatalogFamily[]) {
			const at = `catalogs: family "${family?.name}" in catalog "${catalog}"`;
			if (typeof family?.name !== "string" || family.name === "") {
				throw new Error(`catalogs: a family in catalog "${catalog}" has no name`);
			}
			const declaredIn = names.get(family.name);
			if (declaredIn === catalog) throw new Error(`${at}: family "${family.name}" is declared twice`);
			if (declaredIn !== undefined) {
				throw new Error(
					`catalogs: family "${family.name}" is declared in catalog "${declaredIn}" and catalog "${catalog}"; a family name is unique across the config`,
				);
			}
			names.set(family.name, catalog);
			// A string here would be iterated character by character: an `owners`
			// of "own-*" would emit `*>member`, a graph-wide pin.
			for (const key of ["members", "exclude", "owners"] as const) {
				if (key !== "members" && family[key] === undefined) continue;
				if (!Array.isArray(family[key])) throw new Error(`${at}: ${key} is not a list`);
			}
			const fail = (message: string): never => {
				throw new Error(`${at}: ${message}`);
			};
			const excluded = select(family.exclude ?? [], entries, catalog, fail, "exclude");
			const chosen = [...select(family.members, entries, catalog, fail, "member")].filter(
				(name) => !excluded.has(name),
			);
			if (chosen.length === 0) throw new Error(`${at}: the family has no members once exclude applies`);
			const locked: Array<readonly [string, string]> = [];
			for (const name of chosen) {
				const spec = decl.packages[name] as CatalogDeclaration["packages"][string];
				const prior = members.get(name);
				if (prior !== undefined) {
					throw new Error(
						`catalogs: "${name}" is in family "${prior.family}" (catalog "${prior.catalog}") and family "${family.name}" (catalog "${catalog}"); a package belongs to one family`,
					);
				}
				if (sourceOf(spec) === "workspace") {
					throw new Error(
						`${at}: member "${name}" in catalog "${catalog}" has source "workspace", which sync moves; a locked family member cannot be a workspace entry`,
					);
				}
				const dependency = dependencyOf(spec);
				const version = exactVersionOf(dependency);
				if (version === null) {
					throw new Error(
						`${at}: member "${name}" has dependency "${dependency}", which is not an exact version; a family member must be exact`,
					);
				}
				members.set(name, { catalog, family: family.name, version });
				locked.push([name, version]);
			}
			for (const owner of family.owners ?? []) {
				for (const [name, version] of locked) overrides[`${owner}>${name}`] = version;
			}
		}
	}
	return { members, overrides };
}

/**
 * The canonical spelling of an `overrides` key, so `" own>effect"` and
 * `"own>effect"` are recognised as one selector; a key pnpm cannot parse is
 * kept as written (the settings schema refuses it later).
 */
function canonicalSelector(key: string): string {
	const parsed = OverrideKey.parseResult(key);
	return Result.isSuccess(parsed) ? parsed.success.format() : key;
}

/**
 * Merge the family-generated overrides under the authored ones. An authored
 * selector wins even when it spells a generated one differently: the
 * generated entry is dropped, so pnpm never sees one selector twice.
 *
 * @internal
 */
export function mergeOverrides(
	authored: Readonly<Record<string, string>>,
	generated: Readonly<Record<string, string>>,
): Record<string, string> {
	const authoredSelectors = new Set(Object.keys(authored).map(canonicalSelector));
	const kept = Object.entries(generated).filter(([key]) => !authoredSelectors.has(canonicalSelector(key)));
	return { ...Object.fromEntries(kept), ...authored };
}

/** Whether a selector's range admits the version; a range or version that does not parse is assumed to. */
function reaches(range: string, version: string): boolean {
	const parsedRange = Range.parseResult(range);
	const parsedVersion = SemVer.parseResult(version);
	if (Result.isFailure(parsedRange) || Result.isFailure(parsedVersion)) return true;
	return Range.satisfies(parsedVersion.success, parsedRange.success);
}

/**
 * The first authored `overrides` entry that contradicts a family: a global
 * selector (no parent) whose target is a family member and whose value is not
 * that member's exact version, as a message naming the selector, the family
 * and the version, or `undefined` when there is none. A global override
 * applies to every edge, the consumer's own `catalog:` dependency included, so
 * it would serve a version the family does not lock. A parent-scoped selector
 * (`@effect/platform-node@4.0.0-rc.118>@effect/platform-node-shared`) is the
 * author's deliberate exception for one parent and is never refused; a key
 * pnpm cannot parse is left to the settings schema. A target whose version
 * range excludes the member's locked version (`effect@3` over 4.1.7) can never
 * reach the locked copy and is not refused.
 *
 * @internal
 */
export function contradictingOverride(
	authored: Readonly<Record<string, string>>,
	members: FamilyResolution["members"],
): string | undefined {
	for (const [key, value] of Object.entries(authored)) {
		const parsed = OverrideKey.parseResult(key);
		if (Result.isFailure(parsed) || Option.isSome(parsed.success.parent)) continue;
		const member = members.get(parsed.success.target.name);
		if (member === undefined || value === member.version) continue;
		// A range that excludes the locked version never reaches the locked copy.
		const range = Option.getOrUndefined(parsed.success.target.range);
		if (range !== undefined && !reaches(range, member.version)) continue;
		return `overrides: "${key}": "${value}" pins family member "${parsed.success.target.name}" on every edge, but family "${member.family}" (catalog "${member.catalog}") locks it at ${member.version}: write "${member.version}", or scope the override to a parent (\`<parent>>${parsed.success.target.name}\`)`;
	}
	return undefined;
}
