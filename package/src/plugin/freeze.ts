import { Fmt } from "@effected/cli-kit";
import { PnpmSettingsCatalog } from "@effected/pnpm/settings";
import { Data, Effect, Predicate, Schema } from "effect";
import { normalizeCatalogs } from "../catalogs.js";
import type { PluginConfig } from "../define-plugin.js";
import { FIELD_REGISTRY, FIELD_SCHEMAS } from "../registry.js";
import type { Base, Enforcement, Manifest } from "../runtime/types.js";
import { resolvePeerDependencyRules } from "./allowed-versions.js";
import { pinCatalogs, resolveOverrides } from "./overrides-from-catalogs.js";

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
const PLUGIN_KEYS: ReadonlySet<string> = new Set(["name", "catalogs", "local", "overridesFromCatalogs", "sync"]);

/** Keys recognized by the wrapped `{ value, enforcement?, excludeByRepo? }` form. */
const WRAPPED_KEYS = new Set(["value", "enforcement", "excludeByRepo"]);

/**
 * True only when `input` is the wrapped `{ value, enforcement?, excludeByRepo? }`
 * form: a `value` key and no foreign keys. This disambiguates from a
 * record-valued field that happens to contain a `value` key (e.g.
 * `overrides: { value: ">=1", lodash: ">=4" }`), which has keys outside the
 * recognized set and is therefore treated as a bare value. The single
 * definition of "wrapped" — the CLI's static readers use it too.
 *
 * @internal
 */
export function isWrappedField(input: unknown): input is { value: unknown } {
	if (!Predicate.isObject(input)) return false;
	const keys = Object.keys(input);
	return keys.includes("value") && keys.every((k) => WRAPPED_KEYS.has(k));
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
	config: PluginConfig,
): Effect.Effect<{ base: Base; manifest: Manifest; name: string }, ConfigError> {
	return Effect.gen(function* () {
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
		if (typeof config.name !== "string" || config.name.trim() === "") {
			return yield* Effect.fail(
				new ConfigError({ message: "Config `name` is required and must be a non-empty string" }),
			);
		}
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
			if (field === "catalogs") continue;
			let raw = (config as unknown as Record<string, unknown>)[field];
			// `overridesFromCatalogs` is a directive beside `overrides`, not a managed
			// field of its own: with it present, an unauthored `overrides` still
			// materializes so the derived table has somewhere to land.
			if (raw === undefined && field === "overrides" && config.overridesFromCatalogs !== undefined) raw = {};
			if (raw === undefined) continue;
			const decl = normalizeField(raw);
			const schema = FIELD_SCHEMAS[field as keyof typeof FIELD_SCHEMAS];
			// Two fields carry build-time directives that derive entries from the
			// catalogs: `peerDependencyRules.allowedVersionsFromCatalogs` folds into
			// `allowedVersions` (and is stripped so the value passes the schema), and
			// `overridesFromCatalogs` folds under `overrides`. Both are baked into
			// `base` here, so the runtime pnpmfile, `export` and `preview` all emit them.
			const value =
				field === "peerDependencyRules"
					? yield* Effect.try({
							try: () => resolvePeerDependencyRules(decl.value, config.catalogs),
							catch: directiveError,
						})
					: field === "overrides"
						? yield* Effect.try({
								try: () => resolveOverrides(decl.value, config.overridesFromCatalogs, config.catalogs),
								catch: directiveError,
							})
						: decl.value;
			base[field] = yield* validateField(field, schema, value);
			manifest[field] = {
				strategy: reg.strategy,
				enforcement: decl.enforcement ?? reg.enforcement,
				...(decl.options ? { options: decl.options } : {}),
			};
		}
		// A catalog member the overrides directive pins ships the pinned version,
		// not its authored range: pnpm never applies an override to a `catalog:`
		// specifier, so the two must name the same version. Runs after the loop so
		// it reads the final `overrides`, hand-authored winners included.
		// pinCatalogs throws when a range override wins over a member the exact catalog names.
		base.catalogs = yield* Effect.try({
			try: () =>
				pinCatalogs(
					base.catalogs as Record<string, Record<string, string>>,
					base.overrides,
					config.overridesFromCatalogs,
					config.catalogs,
				),
			catch: directiveError,
		});
		// `base.catalogs` is unconditionally decoded above; a missing/invalid
		// catalogs map already fails as `Invalid catalogs: …`, so no further guard.
		return { base, manifest, name: config.name };
	});
}
