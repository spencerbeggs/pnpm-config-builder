import type { Document } from "@effected/cli-kit";
import { CliDoc } from "@effected/cli-kit";
import { Data, Effect, Schema } from "effect";
import { failureDoc } from "../render/report.js";

/**
 * Typed failure raised when the `sync` block is absent or malformed. A usage
 * error: the CLI maps it to exit 64.
 *
 * @internal
 */
export class SyncConfigError extends Data.TaggedError("SyncConfigError")<{ readonly message: string }> {
	/** The failure report `CliRuntime.main` prints: the message, without the class name. */
	[CliDoc](): Document {
		return failureDoc(this.message);
	}
}

/**
 * The `sync` block with every default applied.
 *
 * @internal
 */
export interface ResolvedSync {
	readonly catalog: string;
	readonly scope: string;
	readonly packages: readonly string[] | undefined;
	readonly exclude: readonly string[];
	readonly changesetPath: string;
	readonly bump: "patch" | "minor";
	readonly commitScope: string;
	readonly messagePath: string;
	readonly floors: boolean;
	readonly pnpmfile: string;
	readonly localCatalogs: readonly string[] | undefined;
}

const Names = Schema.Array(Schema.String);

const SyncSchema = Schema.Struct({
	catalog: Schema.String,
	members: Schema.Struct({
		scope: Schema.NonEmptyString,
		packages: Schema.optionalKey(Names),
		exclude: Schema.optionalKey(Names),
	}),
	changeset: Schema.optionalKey(
		Schema.Struct({
			path: Schema.optionalKey(Schema.String),
			bump: Schema.optionalKey(Schema.Literals(["patch", "minor"])),
		}),
	),
	commit: Schema.optionalKey(
		Schema.Struct({ scope: Schema.optionalKey(Schema.String), messagePath: Schema.optionalKey(Schema.String) }),
	),
	floors: Schema.optionalKey(Schema.Boolean),
	local: Schema.optionalKey(
		Schema.Struct({ pnpmfile: Schema.optionalKey(Schema.String), catalogs: Schema.optionalKey(Names) }),
	),
});

const decodeSync = Schema.decodeUnknownEffect(SyncSchema);

/**
 * Decode the statically evaluated `sync` block of a plugin config and apply
 * its defaults. Unknown keys are rejected so a typo cannot pass for an absent
 * setting.
 *
 * @internal
 */
export function resolveSyncConfig(config: Record<string, unknown>): Effect.Effect<ResolvedSync, SyncConfigError> {
	if (config.sync === undefined) {
		return Effect.fail(
			new SyncConfigError({
				message: "no `sync` block: add `sync: { catalog, members: { scope } }` to the PnpmConfigPlugin config",
			}),
		);
	}
	return decodeSync(config.sync, { onExcessProperty: "error", errors: "all" }).pipe(
		Effect.mapError((error) => new SyncConfigError({ message: `invalid \`sync\` block: ${error.message}` })),
		Effect.map(
			(sync): ResolvedSync => ({
				catalog: sync.catalog,
				scope: sync.members.scope,
				packages: sync.members.packages,
				exclude: sync.members.exclude ?? [],
				changesetPath: sync.changeset?.path ?? ".changeset/catalog-sync.md",
				bump: sync.changeset?.bump ?? "patch",
				commitScope: sync.commit?.scope ?? sync.catalog,
				messagePath: sync.commit?.messagePath ?? ".changeset/catalog-sync.commit.txt",
				floors: sync.floors ?? false,
				pnpmfile: sync.local?.pnpmfile ?? "dist/prod/npm/pkg/pnpmfile.mjs",
				localCatalogs: sync.local?.catalogs,
			}),
		),
	);
}

/**
 * Decode the `sync` block from what `evaluatePluginConfig` read out of
 * `configFile`, naming the real problem when there is no config to read: a
 * file that does not parse, or one with no `PnpmConfigPlugin(...)` call, is not
 * a config with a missing `sync` block. Each is a usage error (exit 64).
 *
 * @internal
 */
export function resolveEvaluatedSync(
	evaluated: { readonly config: Record<string, unknown> | null; readonly errors: readonly string[] },
	configFile: string,
): Effect.Effect<ResolvedSync, SyncConfigError> {
	if (evaluated.config === null) {
		const message =
			evaluated.errors.length > 0
				? `cannot parse ${configFile}:\n${evaluated.errors.map((e) => `  ${e}`).join("\n")}`
				: `no PnpmConfigPlugin(...) call found in ${configFile}: sync reads its \`sync\` block from that call's config`;
		return Effect.fail(new SyncConfigError({ message }));
	}
	return resolveSyncConfig(evaluated.config);
}
