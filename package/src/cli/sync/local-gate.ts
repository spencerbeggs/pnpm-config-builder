import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { Fmt } from "@effected/cli-kit";
import { Data, Effect, Predicate } from "effect";
import { desugarSecondForms } from "../../plugin/second-forms.js";
import type { ResolvedSync } from "./config.js";

/**
 * Typed failure of the offline local gate (the built pnpmfile is missing or
 * cannot be evaluated).
 *
 * @internal
 */
export class LocalGateError extends Data.TaggedError("LocalGateError")<{ readonly message: string }> {}

/** The catalogs a built pnpmfile serves to an empty consumer config. @internal */
export type ServedCatalogs = Readonly<Record<string, Readonly<Record<string, string>>>>;

/**
 * Import the built pnpmfile and ask its `updateConfig` hook what an empty
 * consumer config receives. Offline; writes nothing.
 *
 * @internal
 */
export function readServedCatalogs(pnpmfilePath: string): Effect.Effect<ServedCatalogs, LocalGateError> {
	if (!existsSync(pnpmfilePath)) {
		return Effect.fail(new LocalGateError({ message: `no built pnpmfile at ${pnpmfilePath}; build the plugin first` }));
	}
	return Effect.tryPromise({
		try: async () => {
			const mod = (await import(pathToFileURL(pnpmfilePath).href)) as {
				hooks: { updateConfig(config: object): unknown };
			};
			const config = (await mod.hooks.updateConfig({})) as { catalogs?: ServedCatalogs };
			return config.catalogs ?? {};
		},
		catch: (cause) => new LocalGateError({ message: `cannot evaluate ${pnpmfilePath}: ${Fmt.errorText(cause)}` }),
	});
}

/**
 * The catalogs the export writes into this repo's own workspace file: an
 * explicit `local.catalogs` wins, otherwise every served catalog except each
 * pair's catalog and its derived `:peers` and `:exact` siblings, which lag it
 * between releases in exactly the same way.
 *
 * @internal
 */
export function exportedCatalogNames(served: ServedCatalogs, sync: ResolvedSync): readonly string[] {
	if (sync.localCatalogs !== undefined) return sync.localCatalogs;
	const managed = new Set(sync.pairs.flatMap(({ catalog }) => [catalog, `${catalog}:peers`, `${catalog}:exact`]));
	return Object.keys(served).filter((name) => !managed.has(name));
}

/**
 * Per exported catalog, the packages whose served range differs from the
 * parsed `pnpm-workspace.yaml` mapping (its `catalogs` key holds the named
 * catalogs, and a `catalog` key, flat or nested, is the default catalog).
 * Rows are human-readable; empty means in sync.
 *
 * @throws `Error` when the workspace file declares the default catalog twice
 * or pnpm would refuse a section option. A nested sub-key beside its twin
 * setting is accepted, the sub-key winning, as pnpm reads it.
 *
 * @internal
 */
export function exportDrift(
	served: ServedCatalogs,
	names: readonly string[],
	workspace: Record<string, unknown>,
): readonly string[] {
	const flat = desugarSecondForms(workspace, "pnpm-workspace.yaml", {
		catalogShape: "map",
		twinConflict: "nestedWins",
	});
	const catalogs = Predicate.isObject(flat.catalogs) ? (flat.catalogs as Record<string, unknown>) : {};
	const rows: string[] = [];
	for (const name of names) {
		const want = served[name] ?? {};
		const raw = catalogs[name];
		if (!Predicate.isObject(raw)) {
			rows.push(`  ${name}: absent from pnpm-workspace.yaml`);
			continue;
		}
		const have = raw as Record<string, string>;
		for (const pkg of [...new Set([...Object.keys(want), ...Object.keys(have)])].sort()) {
			if (want[pkg] !== have[pkg]) {
				rows.push(
					`  ${name}.${pkg}  served ${want[pkg] ?? "(absent)"}, pnpm-workspace.yaml ${have[pkg] ?? "(absent)"}`,
				);
			}
		}
	}
	return rows;
}
