import { VersionSpecifier } from "@effected/semver";
import { Result } from "effect";

/**
 * How the `upgrade` CLI recomputes a derived peer from an entry's
 * `dependency` when the dependency moves. CLI-only metadata; the runtime
 * ignores it.
 *
 * @public
 */
export type PeerStrategy = "lock" | "lock-minor" | "interop";

/**
 * Where a catalog entry's next `dependency` comes from. `"npm"` (the default
 * when omitted) queries the registry's published versions; `"workspace"`
 * reads the local workspace's next release versions (current manifest
 * versions overlaid with pending changeset bumps), for a package that lives
 * in this monorepo. It sits on the entry, not on `dependency` or `peer`,
 * because both name the same package. CLI-only metadata; the runtime ignores
 * it.
 *
 * @public
 */
export type VersionSource = "workspace" | "npm";

/**
 * A catalog entry, named by what it writes. A bare string is the entry's
 * `dependency`, sourced from npm, with no peer.
 *
 * @remarks
 * The object form names its two outputs: `dependency`, served under
 * `catalog:<name>`, and `peer`, served under `catalog:<name>:peers`. The keys
 * an earlier release read (`range`, a top-level `strategy`, and
 * `source: "registry"`) fail the build with the key to write instead: a key
 * the build ignored would ship an entry the author did not write.
 *
 * @public
 */
export type CatalogPackageSpec =
	| string
	| {
			/** Any specifier pnpm accepts as a catalog value: an exact version, a `^` or `~` range, or a wider range. */
			readonly dependency: string;
			/**
			 * The entry's value in `<name>:peers`, absent to leave the entry out of
			 * that catalog. A bare string is a hand-set value nothing derives;
			 * `{ value, strategy }` is a value `upgrade` derives from `dependency` by
			 * `strategy` on every move.
			 */
			readonly peer?: string | { readonly value: string; readonly strategy?: PeerStrategy };
			/** Where `upgrade` and `sync` read the next `dependency` from; defaults to `"npm"`. */
			readonly source?: VersionSource;
			/**
			 * The entry's value in the `<name>:exact` catalog, for a dependency that
			 * names no single version (`">=1.2.0 <2.0.0"`), or `false` to leave the
			 * entry out of that catalog. Only valid when the declaration sets
			 * `exact: true`, and a plain version is rejected on a dependency the exact
			 * value already derives from, since `upgrade` rewrites `dependency` and
			 * would leave a hand-written value stale.
			 */
			readonly exact?: string | false;
	  };

/**
 * One catalog's declaration: a map of package name to version spec.
 *
 * @public
 */
export interface CatalogDeclaration {
	/** Map of package name to a dependency string or an entry object. */
	readonly packages: Record<string, CatalogPackageSpec>;
	/**
	 * Also emit `<name>:exact`, holding each entry's dependency with its
	 * operator stripped (`^0.34.0` becomes `0.34.0`), so a dependent writing
	 * `catalog:<name>:exact` publishes an exact version that still follows the
	 * catalog. Only a single comparator (`^`, `~`, `>=`, `=` or none) on one
	 * version derives; any other dependency fails the build unless its entry
	 * sets `exact` (a value only where `upgrade` never rewrites the
	 * dependency).
	 */
	readonly exact?: boolean;
	/**
	 * Locked release families over this catalog's entries. A member must be an
	 * exact version, `upgrade` moves it only when asked, and each owner glob
	 * pins the member on its regular dependency edges through `overrides`.
	 */
	readonly families?: readonly CatalogFamily[];
}

/**
 * A locked release family: catalog entries that move together, only when
 * asked, each pinned to its exact version on the dependency edges of the
 * family's owners.
 *
 * @remarks
 * `members` and `exclude` take exact names or globs over the same catalog's
 * entries, and `exclude` wins. An exact name that is no entry, or a glob that
 * matches none, fails the build, so a typo cannot silently shrink the family.
 * After expansion a package belongs to at most one family in a config. Every
 * member's `dependency` must be one exact version and its `source` must not
 * be `"workspace"`: a locked entry is one `sync` never moves.
 *
 * Each owner glob emits one `overrides` entry per member,
 * `"<owner>><member>": "<version>"`. pnpm applies such an override to a
 * regular dependency edge only; it never changes what a peer edge resolves,
 * so a member an owner reaches through a peer is fixed by the consumer's own
 * `catalog:` dependency, which the exact rule already pins. No override ever
 * pins a member graph-wide.
 *
 * @public
 */
export interface CatalogFamily {
	/** The family's name, unique across every catalog in the config; `upgrade --family` selects by it. */
	readonly name: string;
	/** Exact entry names or globs over this catalog's entries (`effect`, `@effect/*`). */
	readonly members: readonly string[];
	/** Exact entry names or globs removed from `members`; wins over `members`. */
	readonly exclude?: readonly string[];
	/** Package-name globs (`@effected/*`) whose regular dependency edges into the members are pinned. */
	readonly owners?: readonly string[];
}

/**
 * The dependency specifier of a catalog spec (bare string or `{ dependency }` object).
 *
 * @internal
 */
export const dependencyOf = (spec: CatalogPackageSpec): string => (typeof spec === "string" ? spec : spec.dependency);

/**
 * The peer of a catalog spec as `{ value, strategy }`, `strategy` absent for
 * a hand-set string peer, or `undefined` when the entry has no peer.
 *
 * @internal
 */
export function peerOf(
	spec: CatalogPackageSpec,
): { readonly value: string; readonly strategy?: PeerStrategy } | undefined {
	if (typeof spec === "string" || spec.peer === undefined) return undefined;
	return typeof spec.peer === "string" ? { value: spec.peer } : spec.peer;
}

/**
 * Where a catalog spec's next dependency comes from: its `source`, or `"npm"`.
 *
 * @internal
 */
export const sourceOf = (spec: CatalogPackageSpec): VersionSource =>
	typeof spec === "string" ? "npm" : (spec.source ?? "npm");

/**
 * Matches a range the `upgrade` CLI discovers and rewrites: a simple operator
 * (`^`, `~` or none) on a version, partials like `^1.2` and `1.x` included.
 * Shared so the build and `upgrade` agree on which ranges move under an
 * upgrade.
 *
 * @internal
 */
export const REWRITABLE_RANGE_RE = /^(\^|~|)(\d[\w.+-]*)$/;

/** The operators whose single version an exact pin can be read from. */
const EXACT_OPERATORS: ReadonlySet<string> = new Set(["^", "~", ">=", "=", ""]);

/** The single version a range names, or `null` when it names none (compound, wildcard, tag, `<`, `>`). */
function singleVersionOf(range: string): string | null {
	const parsed = Result.getOrNull(VersionSpecifier.parseResult(range));
	if (parsed === null || !EXACT_OPERATORS.has(parsed.operator)) return null;
	return parsed.version.toString();
}

/** The `<name>:exact` value of one entry, `undefined` to leave it out; throws on an entry with no single version. */
function exactEntry(catalog: string, pkg: string, spec: CatalogPackageSpec): string | undefined {
	const range = dependencyOf(spec);
	const derived = singleVersionOf(range);
	const explicit = typeof spec === "object" ? spec.exact : undefined;
	if (explicit === false) return undefined;
	const rewritable = REWRITABLE_RANGE_RE.test(range);
	if (explicit !== undefined) {
		if (derived !== null) {
			throw new Error(
				`catalogs: "${pkg}" in catalog "${catalog}" derives its exact version ${derived} from "${range}"; remove its exact value, which upgrade would leave stale`,
			);
		}
		// An explicit value is only safe on a dependency upgrade never rewrites: once
		// upgrade turns `^1.2` into `^1.5.0`, the dependency derives and the explicit
		// value becomes the error above, so the upgrade itself would break the build.
		if (rewritable) {
			throw new Error(
				`catalogs: "${pkg}" in catalog "${catalog}" has dependency "${range}", which upgrade rewrites; an exact value would go stale, so write the dependency as a full version, or set exact: false`,
			);
		}
		const parsed = Result.getOrNull(VersionSpecifier.parseResult(explicit));
		if (parsed === null || parsed.operator !== "") {
			throw new Error(
				`catalogs: exact value "${explicit}" for "${pkg}" in catalog "${catalog}" is not a plain version`,
			);
		}
		return explicit;
	}
	if (derived === null && rewritable) {
		throw new Error(
			`catalogs: catalog "${catalog}" sets exact: true, but "${pkg}" has dependency "${range}", which names no single version; write the dependency as a full version, or set exact: false to leave it out`,
		);
	}
	if (derived === null) {
		throw new Error(
			`catalogs: catalog "${catalog}" sets exact: true, but "${pkg}" has dependency "${range}", which names no single version; set exact to a version, or exact: false to leave it out`,
		);
	}
	return derived;
}

/**
 * Normalize declarative catalog input into the resolved `{ catalog → pkg → specifier }`
 * map consumed by the runtime. Pure: the base catalog uses each package's
 * `dependency` (or bare string); a peers catalog is emitted only for packages
 * carrying a `peer`, using its value verbatim, under the `<name>:peers`
 * colon-delimited name. A declaration with `exact: true` also emits
 * `<name>:exact`, each dependency with its operator stripped. A peer's
 * `strategy` and the entry's `source` are CLI-only and ignored here. Throws when an exact-opted entry names no single
 * version, or when an entry sets `exact` in a catalog that has not opted in.
 *
 * @internal
 */
export function normalizeCatalogs(input: Record<string, CatalogDeclaration>): Record<string, Record<string, string>> {
	const out: Record<string, Record<string, string>> = {};
	for (const [name, decl] of Object.entries(input)) {
		// Defensive: an untyped JS consumer (or a future reserved key) may place a
		// non-declaration sibling inside `catalogs` — a function, or an object with
		// no `packages` map. It must be IGNORED, not thrown on: the failure mode
		// "catalog silently not found" is already indistinguishable from "nothing
		// to update", so crashing here would be strictly worse. The discover walk
		// in the upgrade CLI skips such siblings the same way.
		if (typeof decl !== "object" || decl === null || typeof decl.packages !== "object" || decl.packages === null) {
			continue;
		}
		const base: Record<string, string> = {};
		const peers: Record<string, string> = {};
		const exact: Record<string, string> = {};
		for (const [pkg, spec] of Object.entries(decl.packages)) {
			base[pkg] = dependencyOf(spec);
			const peer = peerOf(spec);
			if (peer !== undefined) peers[pkg] = peer.value;
			if (decl.exact === true) {
				const value = exactEntry(name, pkg, spec);
				if (value !== undefined) exact[pkg] = value;
			} else if (typeof spec === "object" && spec.exact !== undefined) {
				throw new Error(
					`catalogs: "${pkg}" sets exact, but catalog "${name}" does not set exact: true, so it would be ignored`,
				);
			}
		}
		out[name] = base;
		if (Object.keys(peers).length > 0) {
			out[`${name}:peers`] = peers;
		}
		if (Object.keys(exact).length > 0) {
			out[`${name}:exact`] = exact;
		}
	}
	return out;
}
