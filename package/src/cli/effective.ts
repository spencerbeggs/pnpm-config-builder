import { desugarSecondForms } from "../plugin/second-forms.js";
import { WORKSPACE_FIELDS } from "../registry.js";
import { excludeByRepo } from "../runtime/ctx.js";
import type { Manifest } from "../runtime/types.js";
import { MAP_EXPORT_FIELDS, UNION_EXPORT_FIELDS, applyLocalDirective, isLocalDirective } from "./local-merge.js";

/** Apply the manifest's excludeByRepo refine to publicHoistPattern, if present. */
function applyExcludeByRepo(out: Record<string, unknown>, manifest: Manifest, rootName: string | undefined): void {
	const byRepo = manifest.publicHoistPattern?.options?.excludeByRepo as Record<string, string[]> | undefined;
	const phl = out.publicHoistPattern;
	if (byRepo && typeof byRepo === "object" && Array.isArray(phl)) {
		out.publicHoistPattern = excludeByRepo(phl as string[], { rootName }, byRepo);
	}
}

type Directive = Record<string, unknown> & { value?: unknown };

/**
 * Desugar `local`'s second forms in the plain-map shape `local.catalogs`
 * already has. A `{ value, strategy, preserve }` directive on `overrides` or
 * `catalogs` is desugared inside its `value`. A `local.catalog` with no
 * `local.catalogs` joins the catalogs as a `union` directive, so it replaces
 * the managed default catalog by name and leaves the other catalogs alone, as
 * it only ever touched the default catalog before.
 */
function desugarLocal(local: Record<string, unknown>): Record<string, unknown> {
	const directives: Record<string, Directive> = {};
	const unwrapped: Record<string, unknown> = { ...local };
	for (const field of ["overrides", "catalogs"]) {
		if (isLocalDirective(local[field])) {
			const directive = local[field] as Directive;
			directives[field] = directive;
			if ("value" in directive) unwrapped[field] = directive.value;
			else delete unwrapped[field];
		}
	}
	const out = desugarSecondForms(unwrapped, "local", { catalogShape: "map" });
	for (const [field, directive] of Object.entries(directives)) {
		out[field] = out[field] === undefined ? directive : { ...directive, value: out[field] };
	}
	if ("catalog" in local && !("catalogs" in local) && out.catalogs !== undefined) {
		out.catalogs = { strategy: "union", value: out.catalogs };
	}
	return out;
}

/**
 * Compute the effective workspace fields for THIS repo: managed base, then
 * excludeByRepo on publicHoistPattern, then per-field local directives.
 * `overrides` always runs (default file-protocol preserve), even with no local.
 * Union- and map-strategy fields also keep the existing file's entries unless `rewrite`.
 * Only `local` keys that are managed workspace settings apply: a plugin-only
 * key (`localPatchesDir`) or any other non-setting never reaches the yaml.
 * pnpm 12's nested `overrides` and `catalog` forms in `local` and in the file
 * are desugared first, so every merge sees flat maps and the default catalog
 * as `catalogs.default`; `respellForFile` writes them back in the file's form.
 *
 * @throws `Error` when `local` or the file sets a nested sub-key beside its
 * twin setting, or `catalog` beside `catalogs.default`.
 *
 * @internal
 */
export function effectiveManaged(
	managed: Record<string, unknown>,
	local: Record<string, unknown> | undefined,
	parsed: Record<string, unknown>,
	manifest: Manifest,
	rootName: string | undefined,
): Record<string, unknown> {
	const out: Record<string, unknown> = { ...managed };
	applyExcludeByRepo(out, manifest, rootName);
	const flatLocal = local === undefined ? undefined : desugarLocal(local);
	const flatParsed = desugarSecondForms(parsed, "pnpm-workspace.yaml", {
		catalogShape: "map",
		twinConflict: "nestedWins",
	});

	const keepFileFields = [...UNION_EXPORT_FIELDS, ...MAP_EXPORT_FIELDS].filter((f) => f in out || f in flatParsed);
	const localFields = Object.keys(flatLocal ?? {}).filter((f) => WORKSPACE_FIELDS.has(f));
	const fields = new Set<string>(["overrides", ...keepFileFields, ...localFields]);
	for (const field of fields) {
		const next = applyLocalDirective(out[field], flatLocal?.[field], flatParsed[field], field);
		if (next === undefined) delete out[field];
		else out[field] = next;
	}
	return out;
}

/**
 * The fresh-consumer ("vanilla") workspace fields: managed base + excludeByRepo
 * only — no local overlay and no preserve.
 *
 * @internal
 */
export function vanillaManaged(
	managed: Record<string, unknown>,
	manifest: Manifest,
	rootName: string | undefined,
): Record<string, unknown> {
	const out: Record<string, unknown> = { ...managed };
	applyExcludeByRepo(out, manifest, rootName);
	return out;
}
