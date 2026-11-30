/**
 * Desugaring of pnpm 12's second forms: the nested `overrides` and `catalog`
 * objects. Pure TypeScript with no Effect dependency, so the CLI's static
 * paths can use it as well as `freeze`.
 *
 * @packageDocumentation
 */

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
 * Classify an `overrides` or `catalog` value: `"nested"` when it carries the
 * container key (`rules` or `entries`), `"flat"` for a plain package map, and
 * `undefined` when it is not an object.
 *
 * @internal
 */
export function secondFormOf(value: unknown, field: "overrides" | "catalog"): "nested" | "flat" | undefined {
	if (!isRecord(value)) return undefined;
	return SUB_KEYS[field].container in value ? "nested" : "flat";
}

function foreignKeys(where: string, field: "overrides" | "catalog", obj: Record<string, unknown>): void {
	const allowed = new Set<string>(Object.keys(SUB_KEYS[field]));
	allowed.delete("container");
	allowed.add(SUB_KEYS[field].container);
	const foreign = Object.keys(obj).filter((k) => !allowed.has(k));
	if (foreign.length > 0) {
		throw new Error(
			`${where}: ${field}.${SUB_KEYS[field].container} cannot sit beside ${foreign.map((k) => `${field}.${k}`).join(", ")}; ` +
				`keep ${field}.${SUB_KEYS[field].container} and move those packages inside it, or drop ${field}.${SUB_KEYS[field].container} to use a plain map.`,
		);
	}
}

function setTwin(
	out: Record<string, unknown>,
	input: Readonly<Record<string, unknown>>,
	where: string,
	field: "overrides" | "catalog",
	sub: string,
	setting: string,
	value: unknown,
): void {
	if (setting in input) {
		throw new Error(`${where}: ${field}.${sub} and ${setting} both set ${setting}; keep one of them.`);
	}
	out[setting] = value;
}

function mapUnused(where: string, field: string, value: unknown, map: Record<string, boolean>): boolean {
	if (typeof value === "string" && Object.hasOwn(map, value)) return map[value] as boolean;
	throw new Error(
		`${where}: ${field}.unused must be one of ${Object.keys(map)
			.map((k) => `"${k}"`)
			.join(", ")}.`,
	);
}

function flattenOverrides(
	input: Readonly<Record<string, unknown>>,
	where: string,
	value: unknown,
	out: Record<string, unknown>,
): unknown {
	if (secondFormOf(value, "overrides") !== "nested") return value;
	const obj = value as Record<string, unknown>;
	foreignKeys(where, "overrides", obj);
	if ("unused" in obj) {
		const spec = SUB_KEYS.overrides.unused;
		setTwin(
			out,
			input,
			where,
			"overrides",
			"unused",
			spec.setting,
			mapUnused(where, "overrides", obj.unused, spec.map),
		);
	}
	if (!isRecord(obj.rules)) throw new Error(`${where}: overrides.rules must be an object of override selectors.`);
	return obj.rules;
}

/**
 * Rewrite pnpm 12's nested `overrides: { rules, unused }` and
 * `catalog: { entries, mode, defaultSaveTarget, unused }` forms into the
 * settings the plugin manages: `overrides` becomes its flat map, `catalog` folds
 * into `catalogs.default` (shaped by `catalogShape`), and the sub-keys set
 * `warnUnusedOverrides`, `catalogMode`, `saveCatalogName` and `catalogPrune`.
 * Returns a new object; the input is untouched.
 *
 * @param input - The authored config or parsed workspace settings.
 * @param where - Error prefix: `"config"`, `"local"` or `"pnpm-workspace.yaml"`.
 * @param catalogShape - `"declaration"` (default) writes `{ packages }`; `"map"` writes the plain entries.
 * @throws `Error` when a sub-key and its twin setting are both authored, when
 * `catalog` and `catalogs.default` both are, when `catalog` carries a wrapper
 * option, or when a foreign key sits beside `rules` or `entries`.
 *
 * @internal
 */
export function desugarSecondForms(
	input: Readonly<Record<string, unknown>>,
	where: string,
	catalogShape: CatalogShape = "declaration",
): Record<string, unknown> {
	const out: Record<string, unknown> = { ...input };
	const twins: Record<string, unknown> = {};

	if ("overrides" in out && out.overrides !== undefined) {
		const raw = out.overrides;
		if (isWrappedField(raw)) {
			out.overrides = { ...raw, value: flattenOverrides(input, where, raw.value, twins) };
		} else {
			out.overrides = flattenOverrides(input, where, raw, twins);
		}
	}

	if ("catalog" in out) {
		const raw = out.catalog;
		delete out.catalog;
		if (raw !== undefined) {
			if (!isRecord(raw)) throw new Error(`${where}: catalog must be an object of package ranges.`);
			if (isWrappedField(raw)) {
				throw new Error(
					`${where}: catalog does not take value, enforcement or excludeByRepo; declare the entries under catalogs.default to use them.`,
				);
			}
			const existing = out.catalogs;
			if (isRecord(existing) && "default" in existing) {
				throw new Error(`${where}: catalog and catalogs.default both declare the default catalog; keep one of them.`);
			}
			let entries: unknown = raw;
			if (secondFormOf(raw, "catalog") === "nested") {
				foreignKeys(where, "catalog", raw);
				entries = raw.entries;
				if (!isRecord(entries)) throw new Error(`${where}: catalog.entries must be an object of package ranges.`);
				const spec = SUB_KEYS.catalog;
				if ("mode" in raw) setTwin(twins, input, where, "catalog", "mode", spec.mode.setting, raw.mode);
				if ("defaultSaveTarget" in raw) {
					setTwin(
						twins,
						input,
						where,
						"catalog",
						"defaultSaveTarget",
						spec.defaultSaveTarget.setting,
						raw.defaultSaveTarget,
					);
				}
				if ("unused" in raw) {
					setTwin(
						twins,
						input,
						where,
						"catalog",
						"unused",
						spec.unused.setting,
						mapUnused(where, "catalog", raw.unused, spec.unused.map),
					);
				}
			}
			if (isRecord(entries) && Object.keys(entries).length > 0) {
				const base = isRecord(existing) ? existing : {};
				out.catalogs = { ...base, default: catalogShape === "map" ? entries : { packages: entries } };
			}
		}
	}

	Object.assign(out, twins);
	return out;
}
