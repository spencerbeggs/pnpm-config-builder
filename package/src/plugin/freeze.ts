import { Fmt } from "@effected/cli-kit";
import { PnpmSettingsCatalog } from "@effected/pnpm/settings";
import { Data, Effect, String as EffectString, Predicate, Schema } from "effect";
import type { CatalogDeclaration } from "../catalogs.js";
import { normalizeCatalogs, sourceOf } from "../catalogs.js";
import type { PluginConfig } from "../define-plugin.js";
import { FIELD_REGISTRY, FIELD_SCHEMAS } from "../registry.js";
import type { Base, Enforcement, Manifest } from "../runtime/types.js";
import { resolvePeerDependencyRules } from "./allowed-versions.js";
import { contradictingOverride, mergeOverrides, resolveFamilies } from "./families.js";
import { desugarSecondForms, isWrappedField } from "./second-forms.js";
import { syncedCatalogNames } from "./synced-catalogs.js";

export { isWrappedField };

/**
 * Typed failure for invalid plugin configuration, surfaced as a build error.
 *
 * @internal
 */
export class ConfigError extends Data.TaggedError("ConfigError")<{ readonly message: string }> {}

const CatalogsSchema = FIELD_SCHEMAS.catalogs;

/**
 * Validate one field's value through its pnpm settings catalog schema and
 * hand back the plain value pnpm reads.
 *
 * @remarks
 * Decoding refuses keys a closed shape does not declare (`onExcessProperty:
 * "error"`): a typo'd `auditConfig.ignoreCve` must fail the build, not vanish.
 * The decoded value is encoded again so `base` holds plain JSON (a catalog
 * schema may decode to a class instance, such as `PeerDependencyRules`), in
 * the canonical spelling: a word pnpm coerces (`yes`) becomes the boolean pnpm
 * reads.
 */
function validateField(
	field: string,
	schema: Schema.Codec<unknown, unknown>,
	value: unknown,
): Effect.Effect<unknown, ConfigError> {
	return Schema.decodeUnknownEffect(schema)(value, { onExcessProperty: "error", errors: "all" }).pipe(
		Effect.flatMap((decoded) => Schema.encodeUnknownEffect(schema)(decoded)),
		Effect.mapError((error) => {
			const hint = SUCCESSOR_HINTS[field];
			return new ConfigError({
				message: `Invalid ${field}: ${Fmt.describe(error)}${hint === undefined ? "" : ` (${hint})`}`,
			});
		}),
	);
}

interface FieldDecl {
	readonly value: unknown;
	readonly enforcement?: Enforcement;
	readonly options?: Record<string, unknown>;
}

/**
 * Settings earlier releases of this plugin offered that pnpm 12 does not read,
 * each with what to write instead. A config still naming one fails the build:
 * shipping it would change nothing in the consumer's install, silently.
 */
const REMOVED_SETTINGS: Readonly<Record<string, string>> = {
	allowNonAppliedPatches: "no pnpm reads it",
	ignorePatchFailures: "no pnpm reads it",
	ignoreDepScripts: "no pnpm reads it; use ignoreScripts or allowBuilds",
	managePackageManagerVersions: "no pnpm reads it; use pmOnFail",
	packageManagerStrict: "no pnpm reads it; use pmOnFail",
	packageManagerStrictVersion: "no pnpm reads it; use pmOnFail",
	useNodeVersion: "no pnpm reads it; declare the runtime in devEngines.runtime",
	onlyBuiltDependencies: "pnpm 12 never applies it; use allowBuilds",
	onlyBuiltDependenciesFile: "pnpm 12 never applies it; use allowBuilds",
	neverBuiltDependencies: "pnpm 12 never applies it; use allowBuilds with false",
	ignoredBuiltDependencies: "pnpm 12 never applies it; use allowBuilds with false",
	executionEnv: "pnpm 12 never applies it; declare the runtime in devEngines.runtime",
	confirmModulesPurge: "a pnpm 11 setting pnpm 12 does not read",
};

/** What to write instead when a deprecated spelling refuses a value pnpm 12 reads only under its successor. */
const SUCCESSOR_HINTS: Readonly<Record<string, string>> = {
	auditConfig: "auditConfig takes only ignoreGhsas; write the advisories under audit.ignore",
	updateConfig: "updateConfig is the deprecated spelling of update; write update",
};

/** Config keys that are not pnpm settings: the plugin's own metadata and directives. */
const PLUGIN_KEYS: ReadonlySet<string> = new Set(["name", "catalogs", "local", "sync"]);

/**
 * The first entry key an earlier release read that this one does not, as a
 * message naming what to write instead, or `undefined` when every entry is in
 * the current shape. An entry carrying `range` beside `dependency` is refused
 * too: reading `dependency` alone would ship the half-migrated entry silently.
 */
function removedEntryKey(catalogs: Record<string, CatalogDeclaration>): string | undefined {
	// A malformed `catalogs` fails later, as `Invalid catalogs`.
	if (typeof catalogs !== "object" || catalogs === null) return undefined;
	for (const [catalog, decl] of Object.entries(catalogs)) {
		// Non-declaration siblings are normalizeCatalogs' to ignore.
		if (typeof decl !== "object" || decl === null || typeof decl.packages !== "object" || decl.packages === null) {
			continue;
		}
		for (const [pkg, spec] of Object.entries(decl.packages)) {
			if (typeof spec !== "object" || spec === null) continue;
			const entry = spec as unknown as Record<string, unknown>;
			const at = `catalogs: "${pkg}" in catalog "${catalog}"`;
			if (Object.hasOwn(entry, "range")) {
				return `${at} sets range, which is now dependency; rename range to dependency`;
			}
			if (Object.hasOwn(entry, "strategy")) {
				return `${at} sets strategy on the entry, which is now peer.strategy; write peer: { value, strategy }`;
			}
			if (entry.source === "registry") {
				return `${at} sets source: "registry", which is now "npm"; write source: "npm", or omit it`;
			}
		}
	}
	return undefined;
}

/** The keys each level of a catalog declaration reads; any other key fails the build. */
const DECLARATION_KEYS = ["packages", "exact", "families"] as const;
const ENTRY_KEYS = ["dependency", "peer", "source", "exact"] as const;
const PEER_KEYS = ["value", "strategy"] as const;
const FAMILY_KEYS = ["name", "members", "exclude", "owners"] as const;

/** The first own key of `value` outside `known`, as a message naming it, where it sits and the keys to write instead. */
function unknownKeyIn(value: object, known: readonly string[], at: string): string | undefined {
	const key = Object.keys(value).find((name) => !known.includes(name));
	if (key === undefined) return undefined;
	const near = Fmt.suggest(key, known);
	const hint = near.length > 0 ? `did you mean ${near.map((name) => `"${name}"`).join(" or ")}? ` : "";
	return `${at} sets unknown key "${key}": ${hint}(valid keys: ${known.join(", ")})`;
}

/**
 * The first key a catalog declaration, entry, object peer or family does not
 * read, as a message naming the key, where it sits and the nearest valid key,
 * or `undefined` when every key is known. Runs after {@link removedEntryKey},
 * so a key an earlier release read keeps its own message. A key the build
 * ignored would ship an entry the author did not write: `soruce: "workspace"`
 * would serve an npm entry, and a peer's `stratgy` a hand-set value.
 */
function unknownCatalogKey(catalogs: Record<string, CatalogDeclaration>): string | undefined {
	if (!Predicate.isObject(catalogs)) return undefined;
	for (const [catalog, decl] of Object.entries(catalogs)) {
		// Non-declaration siblings are normalizeCatalogs' to ignore.
		if (!Predicate.isObject(decl) || !Predicate.isObject(decl.packages)) continue;
		const inDecl = unknownKeyIn(decl, DECLARATION_KEYS, `catalogs: catalog "${catalog}"`);
		if (inDecl !== undefined) return inDecl;
		for (const [pkg, spec] of Object.entries(decl.packages)) {
			if (!Predicate.isObject(spec)) continue;
			const at = `catalogs: "${pkg}" in catalog "${catalog}"`;
			const inEntry = unknownKeyIn(spec, ENTRY_KEYS, at);
			if (inEntry !== undefined) return inEntry;
			const { peer } = spec as { readonly peer?: unknown };
			const inPeer = Predicate.isObject(peer) ? unknownKeyIn(peer, PEER_KEYS, `${at}, in its peer,`) : undefined;
			if (inPeer !== undefined) return inPeer;
		}
		// A malformed `families` fails in resolveFamilies, which names the shape.
		if (!Array.isArray(decl.families)) continue;
		for (const family of decl.families as readonly unknown[]) {
			if (!Predicate.isObject(family)) continue;
			const { name } = family as { readonly name?: unknown };
			const inFamily = unknownKeyIn(family, FAMILY_KEYS, `catalogs: family "${String(name)}" in catalog "${catalog}"`);
			if (inFamily !== undefined) return inFamily;
		}
	}
	return undefined;
}

/**
 * The first `source: "workspace"` entry in a catalog no sync pair owns, as a
 * message naming the entry, its catalog and the pair to add, or `undefined`
 * when every workspace entry is owned. Only `sync` moves a workspace entry, so
 * an orphan would never move at all.
 */
function orphanedWorkspaceEntry(catalogs: Record<string, CatalogDeclaration>, sync: unknown): string | undefined {
	const owned = syncedCatalogNames(sync);
	for (const [catalog, decl] of Object.entries(catalogs)) {
		// Non-declaration siblings are normalizeCatalogs' to ignore.
		if (owned?.includes(catalog) || !Predicate.isObject(decl) || !Predicate.isObject(decl.packages)) continue;
		for (const [pkg, spec] of Object.entries(decl.packages)) {
			if (sourceOf(spec) !== "workspace") continue;
			const at = `catalogs: "${pkg}" in catalog "${catalog}" sets source: "workspace"`;
			const pair = `{ catalog: "${catalog}", members: { scope } }`;
			return owned === undefined
				? `${at}, but the config has no \`sync\` block, and only sync moves a workspace entry: add sync: { catalogs: [${pair}] }, or set source: "npm"`
				: `${at}, but no sync pair owns that catalog (sync owns ${owned.length > 0 ? owned.map((name) => `"${name}"`).join(", ") : "none"}): add ${pair} to sync.catalogs, or set source: "npm"`;
		}
	}
	return undefined;
}

/**
 * The first catalog entry naming the plugin itself, as a message naming the
 * catalog and the entry, or `undefined` when no catalog holds it. Checking the
 * declarations covers every served catalog: a `:peers` or `:exact` twin holds
 * only names its declaration holds. The entry's `source` does not matter.
 */
function selfCataloguedEntry(catalogs: Record<string, CatalogDeclaration>, name: string): string | undefined {
	for (const [catalog, decl] of Object.entries(catalogs)) {
		// Non-declaration siblings are normalizeCatalogs' to ignore.
		if (!Predicate.isObject(decl) || !Predicate.isObject(decl.packages)) continue;
		if (!Object.hasOwn(decl.packages, name)) continue;
		return `catalogs: "${name}" in catalog "${catalog}" is the plugin itself; a plugin must never serve its own name (every catalog rewrite would bump it, a release loop with no end). Remove the entry.`;
	}
	return undefined;
}

function normalizeField(input: unknown): FieldDecl {
	if (isWrappedField(input)) {
		const o = input as { value: unknown; enforcement?: Enforcement; excludeByRepo?: unknown };
		return {
			value: o.value,
			...(o.enforcement !== undefined ? { enforcement: o.enforcement } : {}),
			...(o.excludeByRepo !== undefined ? { options: { excludeByRepo: o.excludeByRepo } } : {}),
		};
	}
	return { value: input };
}

/**
 * Validate + freeze the plugin config into base data + a strategy manifest. The
 * only place Effect runs; invoked once at build time inside the plugin.
 *
 * @internal
 */
export function freeze(
	authored: PluginConfig,
): Effect.Effect<{ base: Base; manifest: Manifest; name: string }, ConfigError> {
	return Effect.gen(function* () {
		// pnpm 12's nested `overrides` and `catalog` forms are rewritten into the flat
		// settings first, so every later read sees one shape.
		const config = yield* Effect.try({
			try: () =>
				desugarSecondForms(authored as unknown as Record<string, unknown>, "config") as unknown as PluginConfig,
			catch: (error) => new ConfigError({ message: Fmt.describe(error) }),
		});
		// The directive's catalog-wide pins are gone: a family with owners scopes
		// them, and a plain override still writes anything else.
		if (Object.hasOwn(config, "overridesFromCatalogs")) {
			return yield* Effect.fail(
				new ConfigError({
					message:
						"`overridesFromCatalogs` is removed: declare a family with `owners` on the catalog (`catalogs.<name>.families`), or write `overrides`, instead",
				}),
			);
		}
		const removed = removedEntryKey(config.catalogs);
		if (removed !== undefined) return yield* Effect.fail(new ConfigError({ message: removed }));
		const unknown = unknownCatalogKey(config.catalogs);
		if (unknown !== undefined) return yield* Effect.fail(new ConfigError({ message: unknown }));
		const base: Base = {};
		const manifest: Manifest = {};
		// catalogs is always present and special: normalize the inline declarations into
		// the resolved map (incl. materialized peer catalogs), then validate the shape.
		// normalizeCatalogs throws when an exact-opted entry names no single version.
		const normalized = yield* Effect.try({
			try: () => normalizeCatalogs(config.catalogs),
			catch: (error) => new ConfigError({ message: Fmt.describe(error) }),
		});
		base.catalogs = yield* validateField("catalogs", CatalogsSchema, normalized);
		// Families lock exact entries, so nothing in the served catalogs changes:
		// they contribute only the owner-scoped overrides merged below.
		const { overrides: generated, members } = yield* Effect.try({
			try: () => resolveFamilies(config.catalogs),
			catch: (error) => new ConfigError({ message: Fmt.describe(error) }),
		});
		// After desugaring, so pnpm 12's nested `overrides` form is checked in its flat spelling.
		const authoredOverrides = normalizeField(config.overrides).value;
		if (Predicate.isObject(authoredOverrides) && !Array.isArray(authoredOverrides)) {
			const contradiction = contradictingOverride(authoredOverrides as Record<string, string>, members);
			if (contradiction !== undefined) return yield* Effect.fail(new ConfigError({ message: contradiction }));
		}
		const orphan = orphanedWorkspaceEntry(config.catalogs, config.sync);
		if (orphan !== undefined) return yield* Effect.fail(new ConfigError({ message: orphan }));
		const hasGenerated = Object.keys(generated).length > 0;
		// The runtime cannot tell a derived `<name>:exact` from an authored catalog,
		// so the names that carry one travel in the manifest options. Read them from
		// the declarations, not the `:exact` suffix, which an authored name can carry.
		const exactCatalogs = Object.entries(config.catalogs).flatMap(([name, decl]) =>
			decl?.exact === true && normalized[`${name}:exact`] !== undefined ? [name] : [],
		);
		manifest.catalogs = {
			strategy: "catalogs",
			enforcement: "warn",
			...(exactCatalogs.length > 0 ? { options: { exactCatalogs } } : {}),
		};
		if (typeof config.name !== "string" || !EffectString.hasNonWhitespace(config.name)) {
			return yield* Effect.fail(
				new ConfigError({ message: "Config `name` is required and must be a non-empty string" }),
			);
		}
		const self = selfCataloguedEntry(config.catalogs, config.name);
		if (self !== undefined) return yield* Effect.fail(new ConfigError({ message: self }));
		const declared = config as unknown as Record<string, unknown>;
		for (const [field, why] of Object.entries(REMOVED_SETTINGS)) {
			if (Object.hasOwn(declared, field) && declared[field] !== undefined) {
				return yield* Effect.fail(new ConfigError({ message: `\`${field}\` is not a pnpm 12 setting: ${why}` }));
			}
		}
		// A pnpm 12 setting the plugin has no policy for would otherwise ship nowhere,
		// silently: refuse it, the way a removed setting is refused.
		for (const [field, value] of Object.entries(declared)) {
			if (value === undefined || PLUGIN_KEYS.has(field) || Object.hasOwn(FIELD_REGISTRY, field)) continue;
			if (Object.hasOwn(PnpmSettingsCatalog.entries, field)) {
				return yield* Effect.fail(
					new ConfigError({ message: `\`${field}\` is a pnpm 12 setting this plugin does not manage` }),
				);
			}
		}
		const directiveError = (error: unknown) => new ConfigError({ message: Fmt.describe(error) });
		for (const [field, reg] of Object.entries(FIELD_REGISTRY)) {
			if (field === "catalogs" || field === "catalog") continue;
			let raw = (config as unknown as Record<string, unknown>)[field];
			// Family-generated overrides need somewhere to land: with any present, an
			// unauthored `overrides` still materializes.
			if (raw === undefined && field === "overrides" && hasGenerated) raw = {};
			if (raw === undefined) continue;
			const decl = normalizeField(raw);
			const schema = FIELD_SCHEMAS[field as keyof typeof FIELD_SCHEMAS];
			// Two fields carry entries derived from the catalogs:
			// `peerDependencyRules.allowedVersionsFromCatalogs` folds into
			// `allowedVersions` (and is stripped so the value passes the schema), and
			// the families' owner-scoped pins merge under `overrides`. Both are baked
			// into `base` here, so the runtime pnpmfile, `export` and `preview` all
			// emit them. An authored `overrides` that is not a record goes to the
			// schema untouched, which refuses it rather than losing it in a merge.
			const value =
				field === "peerDependencyRules"
					? yield* Effect.try({
							try: () => resolvePeerDependencyRules(decl.value, config.catalogs),
							catch: directiveError,
						})
					: field === "overrides" && hasGenerated && Predicate.isObject(decl.value) && !Array.isArray(decl.value)
						? mergeOverrides(decl.value as Record<string, string>, generated)
						: decl.value;
			base[field] = yield* validateField(field, schema, value);
			manifest[field] = {
				strategy: reg.strategy,
				enforcement: decl.enforcement ?? reg.enforcement,
				...(decl.options ? { options: decl.options } : {}),
			};
		}
		// `base.catalogs` is unconditionally decoded above; a missing/invalid
		// catalogs map already fails as `Invalid catalogs: …`, so no further guard.
		return { base, manifest, name: config.name };
	});
}
