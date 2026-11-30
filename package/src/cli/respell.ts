/**
 * Export's last step before the overlay: write the default catalog and the
 * nested `overrides` / `catalog` forms back in the spelling the consumer's
 * `pnpm-workspace.yaml` already uses. Pure.
 *
 * @packageDocumentation
 */

import { SUB_KEYS, secondFormOf } from "../plugin/second-forms.js";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * The file's nested object with its container replaced by `container` and each
 * sub-key the managed side sets (its twin setting in `effective`) written back
 * in the file's spelling. Each twin written is deleted from `effective`; a
 * sub-key the managed side does not set keeps the file's value.
 */
function nest(
	field: "overrides" | "catalog",
	effective: Record<string, unknown>,
	file: Record<string, unknown>,
	container: unknown,
): Record<string, unknown> {
	const table = SUB_KEYS[field];
	const out: Record<string, unknown> = { ...file, [table.container]: container };
	for (const [sub, spec] of Object.entries(table)) {
		if (sub === "container" || typeof spec !== "object" || !(spec.setting in effective)) continue;
		const value = effective[spec.setting];
		if ("map" in spec) {
			const spelled = Object.entries(spec.map).find(([, v]) => v === value)?.[0];
			if (spelled === undefined) continue;
			out[sub] = spelled;
		} else {
			out[sub] = value;
		}
		delete effective[spec.setting];
	}
	return out;
}

/**
 * Respell the effective managed fields for the file they are written into.
 * `parsed` is the raw, un-desugared file; `effectiveManaged` has already laid
 * the managed default catalog over the file's own. When the file declares
 * `catalog`, the managed `catalogs.default` moves to `catalog` (flat, or nested
 * with `mode`/`defaultSaveTarget`/`unused` taken from `catalogMode`,
 * `saveCatalogName` and `catalogPrune`), and `default` is stripped from the
 * returned file's `catalogs` so the overlay never writes the default catalog
 * twice (pnpm refuses a file that sets both). When the file's `overrides` is
 * nested, the managed `overrides` is written as `{ rules, unused }`, with
 * `unused` from `warnUnusedOverrides`. Otherwise the inputs come back as they
 * are. Neither input is mutated.
 *
 * @internal
 */
export function respellForFile(
	effective: Record<string, unknown>,
	parsed: Record<string, unknown>,
): { effective: Record<string, unknown>; parsed: Record<string, unknown> } {
	const fileCatalog = parsed.catalog;
	const fileOverrides = parsed.overrides;
	const catalogForm = secondFormOf(fileCatalog, "catalog");
	const nestedOverrides = secondFormOf(fileOverrides, "overrides") === "nested";
	if (catalogForm === undefined && !nestedOverrides) return { effective, parsed };

	const out: Record<string, unknown> = { ...effective };
	let base = parsed;

	if (isRecord(fileCatalog)) {
		const entries = isRecord(out.catalogs) ? out.catalogs.default : undefined;
		if (isRecord(out.catalogs) && "default" in out.catalogs) {
			const { default: _, ...named } = out.catalogs;
			if (Object.keys(named).length > 0) out.catalogs = named;
			else delete out.catalogs;
		}
		if (catalogForm === "nested") {
			out.catalog = nest("catalog", out, fileCatalog, entries ?? fileCatalog.entries);
		} else if (entries !== undefined) {
			out.catalog = entries;
		}
		if (isRecord(parsed.catalogs) && "default" in parsed.catalogs) {
			const { default: _, ...named } = parsed.catalogs;
			base = { ...parsed, catalogs: named };
		}
	}

	if (nestedOverrides && isRecord(fileOverrides) && ("overrides" in out || "warnUnusedOverrides" in out)) {
		out.overrides = nest("overrides", out, fileOverrides, out.overrides ?? fileOverrides.rules);
	}

	return { effective: out, parsed: base };
}
