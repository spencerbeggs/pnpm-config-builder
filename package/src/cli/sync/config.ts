import type { Document } from "@effected/cli-kit";
import { CliDoc } from "@effected/cli-kit";
import { Data, Effect, Result, Schema } from "effect";
import { syncedCatalogNames } from "../../plugin/synced-catalogs.js";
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
 * One sync pair with its defaults applied: a catalog and the workspace
 * packages whose entries in it `sync` moves.
 *
 * @internal
 */
export interface SyncPair {
	readonly catalog: string;
	readonly scope: string;
	readonly packages: readonly string[] | undefined;
	readonly exclude: readonly string[];
}

/**
 * The `sync` block with every default applied. Either authored form resolves
 * to `pairs`; the rest is shared by every pair.
 *
 * @internal
 */
export interface ResolvedSync {
	readonly pairs: readonly SyncPair[];
	readonly changesetPath: string;
	readonly bump: "patch" | "minor";
	readonly commitScope: string;
	readonly messagePath: string;
	readonly floors: boolean;
	readonly pnpmfile: string;
	readonly localCatalogs: readonly string[] | undefined;
}

const Names = Schema.Array(Schema.String);

const Members = Schema.Struct({
	scope: Schema.NonEmptyString,
	packages: Schema.optionalKey(Names),
	exclude: Schema.optionalKey(Names),
});

const SyncSchema = Schema.Struct({
	catalogs: Schema.optionalKey(Schema.NonEmptyArray(Schema.Struct({ catalog: Schema.String, members: Members }))),
	catalog: Schema.optionalKey(Schema.String),
	members: Schema.optionalKey(Members),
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

type DecodedSync = typeof SyncSchema.Type;

const NO_SYNC = "add `sync: { catalogs: [{ catalog, members: { scope } }] }` to the PnpmConfigPlugin config";

/** The pairs of either authored form, or the message naming why there are none. */
function pairsOf(sync: DecodedSync): Result.Result<readonly SyncPair[], string> {
	const shorthand = sync.catalog !== undefined || sync.members !== undefined;
	if (sync.catalogs !== undefined && shorthand) {
		return Result.fail(
			"`sync` sets both sync.catalogs and the sync.catalog/sync.members shorthand: keep one of them, moving the shorthand pair into sync.catalogs",
		);
	}
	const authored =
		sync.catalogs ??
		(sync.catalog !== undefined && sync.members !== undefined
			? [{ catalog: sync.catalog, members: sync.members }]
			: undefined);
	if (authored === undefined) {
		return Result.fail(
			sync.catalog === undefined
				? `\`sync\` names no catalog: ${NO_SYNC}`
				: "`sync.catalog` needs `members: { scope }` beside it",
		);
	}
	return Result.succeed(
		authored.map((pair) => ({
			catalog: pair.catalog,
			scope: pair.members.scope,
			packages: pair.members.packages,
			exclude: pair.members.exclude ?? [],
		})),
	);
}

/**
 * Decode the statically evaluated `sync` block of a plugin config and apply
 * its defaults. Unknown keys are rejected so a typo cannot pass for an absent
 * setting.
 *
 * @remarks
 * `sync.catalogs` and the one-pair `sync.catalog` + `sync.members` shorthand
 * both resolve to `pairs`; setting both fails. Two pairs naming one catalog
 * fail, and with more than one pair `commit.scope` is required, since the
 * single-pair default (the catalog name) no longer names one thing.
 *
 * @internal
 */
export function resolveSyncConfig(config: Record<string, unknown>): Effect.Effect<ResolvedSync, SyncConfigError> {
	if (config.sync === undefined) {
		return Effect.fail(new SyncConfigError({ message: `no \`sync\` block: ${NO_SYNC}` }));
	}
	return Effect.gen(function* () {
		const sync = yield* decodeSync(config.sync, { onExcessProperty: "error", errors: "all" }).pipe(
			Effect.mapError((error) => new SyncConfigError({ message: `invalid \`sync\` block: ${error.message}` })),
		);
		const pairs = yield* Effect.fromResult(pairsOf(sync)).pipe(
			Effect.mapError((message) => new SyncConfigError({ message })),
		);
		// The build reads the same names to refuse orphaned workspace entries.
		const names = syncedCatalogNames(config.sync) ?? [];
		const twice = names.find((name, i) => names.indexOf(name) !== i);
		if (twice !== undefined) {
			return yield* new SyncConfigError({
				message: `two sync pairs name the catalog "${twice}": merge their members into one pair`,
			});
		}
		const [first] = pairs;
		const commitScope = sync.commit?.scope ?? (pairs.length === 1 ? first?.catalog : undefined);
		if (commitScope === undefined) {
			return yield* new SyncConfigError({
				message: `\`sync\` has ${pairs.length} pairs, so commit.scope is required: no one catalog names the commit`,
			});
		}
		const resolved: ResolvedSync = {
			pairs,
			changesetPath: sync.changeset?.path ?? ".changeset/catalog-sync.md",
			bump: sync.changeset?.bump ?? "patch",
			commitScope,
			messagePath: sync.commit?.messagePath ?? ".changeset/catalog-sync.commit.txt",
			floors: sync.floors ?? false,
			pnpmfile: sync.local?.pnpmfile ?? "dist/prod/npm/pkg/pnpmfile.mjs",
			localCatalogs: sync.local?.catalogs,
		};
		return resolved;
	});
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
