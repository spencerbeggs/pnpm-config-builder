/**
 * Desugaring of pnpm 12's second forms: the nested `overrides` and `catalog`
 * objects. Pure and synchronous, so the CLI's static paths can use it as well
 * as `freeze`; the map-or-section rule is the kit's `PnpmPackageMap`.
 *
 * @packageDocumentation
 */

import type { PnpmPackageMapRead, PnpmPackageMapSetting } from "@effected/pnpm";
import { PnpmPackageMap } from "@effected/pnpm";
import { Result } from "effect";

/** Keys recognized by the wrapped `{ value, enforcement?, excludeByRepo? }` form. */
const WRAPPED_KEYS = new Set(["value", "enforcement", "excludeByRepo"]);

const isRecord = (input: unknown): input is Record<string, unknown> =>
	typeof input === "object" && input !== null && !Array.isArray(input);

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
	if (!isRecord(input)) return false;
	const keys = Object.keys(input);
	return keys.includes("value") && keys.every((k) => WRAPPED_KEYS.has(k));
}

/**
 * How a folded `catalog` is written into `catalogs.default`: a plugin
 * declaration (`{ packages }`) or a plain map, as a workspace file has.
 *
 * @internal
 */
export type CatalogShape = "declaration" | "map";

/**
 * Options for {@link desugarSecondForms}.
 *
 * @internal
 */
export interface DesugarOptions {
	/** `"declaration"` (default) folds `catalog` as `{ packages }`; `"map"` writes the plain entries. */
	readonly catalogShape?: CatalogShape;
	/**
	 * What a nested sub-key beside its twin setting does: `"error"` (default)
	 * refuses it; `"nestedWins"` lets the sub-key set the twin, as pnpm does.
	 */
	readonly twinConflict?: "error" | "nestedWins";
}

/**
 * The nested sub-key to managed-setting table, the one source for the desugar
 * and for export's respelling back into the file's nested form.
 *
 * @internal
 */
export const SUB_KEYS = {
	overrides: { container: "rules", unused: { setting: "warnUnusedOverrides", map: { warn: true, ignore: false } } },
	catalog: {
		container: "entries",
		mode: { setting: "catalogMode" },
		defaultSaveTarget: { setting: "saveCatalogName" },
		unused: { setting: "catalogPrune", map: { prune: true, ignore: false } },
	},
} as const;

/**
 * Split a `catalog` or `overrides` value into its package map and section
 * options through the kit's `PnpmPackageMap.readResult`: the value is the
 * section exactly when `entries` / `rules` holds a mapping, so a key holding a
 * specifier string is a package of the plain map. A refused option (a key
 * beside the map that is not an option, or an option outside its values) is
 * thrown with the `where` prefix.
 */
function readSection(where: string, field: PnpmPackageMapSetting, value: unknown): PnpmPackageMapRead {
	const read = PnpmPackageMap.readResult(value, field);
	if (Result.isFailure(read)) throw new Error(`${where}: ${read.failure.message}`);
	return read.success;
}

/**
 * Classify an `overrides` or `catalog` value by the kit's rule: `"nested"`
 * when its `rules` / `entries` key holds a mapping, `"flat"` for a plain
 * package map, and `undefined` when it is not an object.
 *
 * @internal
 */
export function secondFormOf(value: unknown, field: PnpmPackageMapSetting): "nested" | "flat" | undefined {
	if (!isRecord(value)) return undefined;
	return PnpmPackageMap.read(value, field).section ? "nested" : "flat";
}

/** Twin settings collected from the sub-keys, checked against the input's own. */
interface Twins {
	readonly input: Readonly<Record<string, unknown>>;
	readonly where: string;
	readonly conflict: "error" | "nestedWins";
	readonly out: Record<string, unknown>;
}

function setTwin(twins: Twins, field: PnpmPackageMapSetting, sub: string, setting: string, value: unknown): void {
	if (twins.conflict === "error" && twins.input[setting] !== undefined) {
		throw new Error(`${twins.where}: ${field}.${sub} and ${setting} both set ${setting}; keep one of them.`);
	}
	twins.out[setting] = value;
}

/** Set every twin a section's options name; the kit already checked their values. */
function setTwins(twins: Twins, field: PnpmPackageMapSetting, options: Readonly<Record<string, unknown>>): void {
	for (const [sub, spec] of Object.entries(SUB_KEYS[field])) {
		if (sub === "container" || typeof spec !== "object" || options[sub] === undefined) continue;
		const value = options[sub];
		setTwin(
			twins,
			field,
			sub,
			spec.setting,
			"map" in spec ? (spec.map as Record<string, boolean>)[value as string] : value,
		);
	}
}

function flattenOverrides(value: unknown, twins: Twins): unknown {
	const read = readSection(twins.where, "overrides", value);
	if (!read.section) return value;
	setTwins(twins, "overrides", read.options);
	return read.map;
}

/**
 * Rewrite pnpm 12's nested `overrides: { rules, unused }` and
 * `catalog: { entries, mode, defaultSaveTarget, unused }` forms into the
 * settings the plugin manages: `overrides` becomes its flat map, `catalog` folds
 * into `catalogs.default` (shaped by `catalogShape`), and the sub-keys set
 * `warnUnusedOverrides`, `catalogMode`, `saveCatalogName` and `catalogPrune`.
 * Which form a value is, and which section options pnpm accepts, is the kit's
 * `PnpmPackageMap.readResult`; the twin table, the conflict checks, the fold and
 * the wrapper are this module's. Returns a new object; the input is untouched.
 *
 * @param input - The authored config or parsed workspace settings.
 * @param where - Error prefix: `"config"`, `"local"` or `"pnpm-workspace.yaml"`.
 * @param options - See {@link DesugarOptions}.
 * @throws `Error` when a sub-key and its twin setting are both authored (under
 * `twinConflict: "error"`), when `catalog` and `catalogs.default` both are, when
 * `catalog` carries a wrapper option, or when the kit refuses a section option.
 *
 * @internal
 */
export function desugarSecondForms(
	input: Readonly<Record<string, unknown>>,
	where: string,
	options: DesugarOptions = {},
): Record<string, unknown> {
	const catalogShape = options.catalogShape ?? "declaration";
	const out: Record<string, unknown> = { ...input };
	const twins: Twins = { input, where, conflict: options.twinConflict ?? "error", out: {} };

	if (out.overrides !== undefined) {
		const raw = out.overrides;
		out.overrides = isWrappedField(raw)
			? { ...raw, value: flattenOverrides(raw.value, twins) }
			: flattenOverrides(raw, twins);
	}

	if ("catalog" in out) {
		const raw = out.catalog;
		delete out.catalog;
		// A workspace file's bare `catalog:` parses to null: nothing declared.
		const absent = raw === undefined || (raw === null && catalogShape === "map");
		if (!absent) {
			if (!isRecord(raw)) throw new Error(`${where}: catalog must be an object of package ranges.`);
			if (isWrappedField(raw)) {
				throw new Error(
					`${where}: catalog does not take value, enforcement or excludeByRepo; declare the entries under catalogs.default to use them.`,
				);
			}
			const existing = out.catalogs;
			if (isRecord(existing) && existing.default !== undefined) {
				throw new Error(`${where}: catalog and catalogs.default both declare the default catalog; keep one of them.`);
			}
			const read = readSection(where, "catalog", raw);
			setTwins(twins, "catalog", read.options);
			const entries = read.map;
			if (isRecord(entries) && Object.keys(entries).length > 0) {
				const base = isRecord(existing) ? existing : {};
				out.catalogs = { ...base, default: catalogShape === "map" ? entries : { packages: entries } };
			}
		}
	}

	Object.assign(out, twins.out);
	return out;
}
