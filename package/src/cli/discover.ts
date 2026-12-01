import { Data } from "effect";
import { parseSync } from "oxc-parser";
import type { PeerStrategy, VersionSource } from "../catalogs.js";
import { REWRITABLE_RANGE_RE } from "../catalogs.js";
import { familyMembership } from "../plugin/families.js";
import type { Node } from "./ast.js";
import { findPluginArg, keyName, prop } from "./ast.js";
import type { CatalogEntry } from "./types.js";

/**
 * Typed failure raised when the config source cannot be parsed.
 *
 * @internal
 */
export class DiscoverError extends Data.TaggedError("DiscoverError")<{ readonly message: string }> {}

/**
 * The string literals of an array literal. `complete` is false when the list
 * is not an array literal or holds anything else (a spread, an identifier, a
 * call), since the names behind it cannot be known statically.
 */
function stringList(node: Node | undefined): { values: string[]; complete: boolean } {
	if (node === undefined) return { values: [], complete: true };
	if (node.type !== "ArrayExpression") return { values: [], complete: false };
	const elements = (node.elements as (Node | null)[]) ?? [];
	const values = elements.flatMap((el) => (el?.type === "Literal" && typeof el.value === "string" ? [el.value] : []));
	return { values, complete: values.length === elements.length };
}

/**
 * Read one catalog's `families` literal: each family whose `name` is a string
 * literal, with the string literals of its `members` and `exclude`. A family
 * written any other way is not read (the build still checks it), and
 * `complete` is false so a caller can say the list could not be read
 * statically rather than that it declares nothing.
 */
function readFamilies(decl: Node): {
	families: { name: string; members: string[]; exclude: string[] }[];
	complete: boolean;
} {
	const list = prop(decl, "families");
	if (list === undefined) return { families: [], complete: true };
	if (list.type !== "ArrayExpression") return { families: [], complete: false };
	let complete = true;
	const families = ((list.elements as (Node | null)[]) ?? []).flatMap((el) => {
		const name = el?.type === "ObjectExpression" ? prop(el, "name") : undefined;
		if (el?.type !== "ObjectExpression" || name?.type !== "Literal" || typeof name.value !== "string") {
			complete = false;
			return [];
		}
		// A half-read list is never complete: the names behind a spread may be
		// members (or exclusions) the static reading cannot see.
		const members = stringList(prop(el, "members"));
		const exclude = stringList(prop(el, "exclude"));
		if (!members.complete || !exclude.complete) complete = false;
		return [{ name: name.value, members: members.values, exclude: exclude.values }];
	});
	return { families, complete };
}

function operatorOf(range: string): "^" | "~" | "" {
	if (range.startsWith("^")) return "^";
	if (range.startsWith("~")) return "~";
	return "";
}

/**
 * Statically discover the catalog version literals in a config source. Locates
 * the single `PnpmConfigPlugin(...)` call and walks `.catalogs.<name>.packages`
 * plus the `catalog` property (flat, or under `entries`), reported as `default`.
 * Each package whose `dependency` (or bare string) is a simple-operator string
 * literal yields a CatalogEntry with byte-offset spans, reading `peer` as a
 * hand-set string or as `{ value, strategy }` (the span then covers `value`
 * alone) and the entry's `source`; anything else (computed value, complex
 * range, a peer with no string literal, an entry still written with `range`)
 * is reported in `skipped` as
 * `<catalog>.<pkg>` and never throws.
 * Each entry also carries the `family` that locks it, read statically from
 * its catalog's `families` (string literals only) and expanded over the
 * catalog's package names by `familyMembership`; `families` names every
 * family so read, in source order, so `--family` can tell a typo, and
 * `unreadFamilies` names each catalog whose `families` could not be read
 * statically: a non-literal `families`, family or name, or a `members` or
 * `exclude` list with any non-literal element.
 * `catalogs` names every declared catalog in source order, including one
 * that yields no entries, so `--catalog` can tell an empty catalog from a
 * typo. `skippedRefs` carries the same skips as `{ catalog, pkg }` pairs, so
 * a caller can scope them by catalog identity: the flattened string cannot
 * tell catalog `a` from a catalog named `a.b`.
 *
 * @internal
 */
export function discoverCatalogEntries(
	source: string,
	filename: string,
): {
	entries: CatalogEntry[];
	skipped: string[];
	skippedRefs: { catalog: string; pkg: string }[];
	catalogs: string[];
	families: string[];
	unreadFamilies: string[];
} {
	const result = parseSync(filename, source);
	if (result.errors.length > 0) {
		throw new DiscoverError({ message: result.errors.map((e) => e.message).join("; ") });
	}
	const program = result.program as unknown as Node;
	const entries: CatalogEntry[] = [];
	const skippedRefs: { catalog: string; pkg: string }[] = [];
	const declared: string[] = [];
	const declaredFamilies: string[] = [];
	const unreadFamilies: string[] = [];
	// Walk one catalog's package map. A value is a range literal or, in a
	// named catalog, a range object; anything not rewritable is skipped.
	const walkPackages = (catalog: string, packages: Node, membership: ReadonlyMap<string, string> = new Map()) => {
		for (const pkgProp of (packages.properties as Node[]) ?? []) {
			if (pkgProp.type !== "Property") continue;
			const pkg = keyName(pkgProp.key as Node);
			if (pkg === undefined) continue;
			const value = pkgProp.value as Node;

			// Resolve the dependency literal node and any peer, peer strategy and source.
			let rangeNode: Node | undefined;
			let peerNode: Node | undefined;
			let strategy: PeerStrategy | undefined;
			let source: VersionSource | undefined;

			if (value.type === "Literal" && typeof value.value === "string") {
				rangeNode = value;
			} else if (value.type === "ObjectExpression") {
				// An entry still carrying `range` is the old shape, which freeze refuses;
				// with no `dependency` read from it, it is skipped like any other.
				const r = prop(value, "dependency");
				if (r?.type === "Literal" && typeof r.value === "string") rangeNode = r;
				// A string peer is hand-set; an object peer's span is its `value`
				// literal alone, so a rewrite of the peer touches nothing else.
				const p = prop(value, "peer");
				if (p?.type === "Literal" && typeof p.value === "string") peerNode = p;
				else if (p?.type === "ObjectExpression") {
					const v = prop(p, "value");
					if (v?.type === "Literal" && typeof v.value === "string") peerNode = v;
					const s = prop(p, "strategy");
					if (s?.type === "Literal" && (s.value === "lock" || s.value === "lock-minor" || s.value === "interop")) {
						strategy = s.value as PeerStrategy;
					}
				}
				// A peer with no string literal to read (a template literal, an
				// identifier) cannot be rewritten in place, and its strategy must not
				// reach upgrade without it, so the entry is skipped whole.
				if (p !== undefined && peerNode === undefined) {
					skippedRefs.push({ catalog, pkg });
					continue;
				}
				const src = prop(value, "source");
				if (src?.type === "Literal" && (src.value === "npm" || src.value === "workspace")) {
					source = src.value as VersionSource;
				}
			}

			if (!rangeNode || !REWRITABLE_RANGE_RE.test(rangeNode.value as string)) {
				skippedRefs.push({ catalog, pkg });
				continue;
			}

			const currentRange = rangeNode.value as string;
			const family = membership.get(pkg);

			entries.push({
				catalog,
				pkg,
				currentRange,
				operator: operatorOf(currentRange),
				rangeSpan: [rangeNode.start, rangeNode.end] as [number, number],
				...(peerNode
					? { peer: { value: peerNode.value as string, span: [peerNode.start, peerNode.end] as [number, number] } }
					: {}),
				...(strategy ? { strategy } : {}),
				...(source ? { source } : {}),
				...(family !== undefined ? { family } : {}),
			});
		}
	};

	const finish = () => ({
		entries,
		skipped: skippedRefs.map((r) => `${r.catalog}.${r.pkg}`),
		skippedRefs,
		catalogs: declared,
		families: declaredFamilies,
		unreadFamilies,
	});

	const arg = findPluginArg(program);
	if (!arg) return finish();

	const catalogs = prop(arg, "catalogs");
	if (catalogs?.type === "ObjectExpression") {
		for (const catProp of (catalogs.properties as Node[]) ?? []) {
			if (catProp.type !== "Property") continue;
			const catalog = keyName(catProp.key as Node);
			if (catalog === undefined) continue;
			declared.push(catalog);
			const decl = catProp.value as Node;
			if (decl.type !== "ObjectExpression") continue;
			const packages = prop(decl, "packages");
			if (packages?.type !== "ObjectExpression") continue;
			const { families, complete } = readFamilies(decl);
			declaredFamilies.push(...families.map((f) => f.name));
			if (!complete) unreadFamilies.push(catalog);
			const names = ((packages.properties as Node[]) ?? []).flatMap((p) => {
				const name = p.type === "Property" ? keyName(p.key as Node) : undefined;
				return name === undefined ? [] : [name];
			});
			walkPackages(catalog, packages, familyMembership(families, names));
		}
	}

	// `catalog` is the default catalog in pnpm's own spelling: flat package
	// entries, or `{ entries, ... }`. It is the section exactly when `entries`
	// holds a mapping (the kit's `PnpmPackageMap` rule, here over the AST); an
	// `entries` holding a range is a package of the flat map. Freeze refuses it
	// beside `catalogs.default`; discovery just reports both.
	const defaultCatalog = prop(arg, "catalog");
	if (defaultCatalog?.type === "ObjectExpression") {
		const section = prop(defaultCatalog, "entries");
		// An `entries` that is neither a mapping nor a literal (a variable) cannot
		// be classified statically, so nothing under `catalog` is reported.
		const packages =
			section === undefined || section.type === "Literal"
				? defaultCatalog
				: section.type === "ObjectExpression"
					? section
					: undefined;
		if (packages !== undefined) {
			if (!declared.includes("default")) declared.push("default");
			walkPackages("default", packages);
		}
	}

	return finish();
}
