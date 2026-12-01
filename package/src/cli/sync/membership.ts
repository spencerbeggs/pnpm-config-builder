import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Document } from "@effected/cli-kit";
import { CliDoc } from "@effected/cli-kit";
import { GlobPattern } from "@effected/glob";
import { Walker } from "@effected/walker";
import { getWorkspacePackagesSync } from "@effected/workspaces";
import { nodeSyncOps } from "@effected/workspaces/node-sync";
import { Data, Effect, FileSystem, Option, Path, Result, Schema } from "effect";
import { readCatalogSource } from "../commands/upgrade.js";
import { failureDoc } from "../render/report.js";
import type { ResolvedSync, SyncPair } from "./config.js";

/**
 * Typed failure raised when the workspace cannot be discovered, or discovery
 * leaves nothing to check against. A finding, not a usage error: exit 1.
 *
 * @internal
 */
export class SyncWorkspaceError extends Data.TaggedError("SyncWorkspaceError")<{ readonly message: string }> {
	/** The failure report `CliRuntime.main` prints: the message, without the class name. */
	[CliDoc](): Document {
		return failureDoc(this.message);
	}
}

/**
 * The outcome of comparing the workspace's publishable members with the sync
 * catalog.
 *
 * @internal
 */
export interface MembershipResult {
	/** Publishable members the catalog does not name. */
	readonly missing: readonly string[];
	/**
	 * Publishable members the catalog names with a source other than
	 * `"workspace"`, sorted. Sync moves only workspace entries and `upgrade`
	 * reads such an entry from npm, so nothing would ever move it to the
	 * member's next release.
	 */
	readonly notWorkspace: readonly string[];
	/** Every publishable member, sorted. */
	readonly publishable: readonly string[];
	/** The packages the sync catalog names, in source order. */
	readonly catalogued: readonly string[];
}

const PackageName = Schema.fromJsonString(Schema.Struct({ name: Schema.String }));
const decodePackageName = Schema.decodeUnknownEffect(PackageName);

/**
 * The nearest `package.json` at or above the config file: the plugin
 * package's manifest.
 *
 * @internal
 */
export const pluginManifest = Effect.fn("Sync.pluginManifest")(function* (configFile: string) {
	const path = yield* Path.Path;
	const dirs = yield* Walker.ascend(path.dirname(path.resolve(configFile)));
	const found = yield* Walker.findUpward(dirs, (dir) => [path.join(dir, "package.json")]);
	if (Option.isNone(found)) {
		return yield* new SyncWorkspaceError({ message: `no package.json found at or above ${configFile}` });
	}
	return found.value;
});

/**
 * The name of the plugin package: the `name` of the nearest `package.json` at
 * or above the config file. Membership always excludes it.
 *
 * @internal
 */
export const pluginPackageName = Effect.fn("Sync.pluginPackageName")(function* (configFile: string) {
	const fs = yield* FileSystem.FileSystem;
	const manifest = yield* pluginManifest(configFile);
	return yield* fs.readFileString(manifest).pipe(
		Effect.flatMap(decodePackageName),
		Effect.map((m) => m.name),
		Effect.mapError(() => new SyncWorkspaceError({ message: `cannot read a package name from ${manifest}` })),
	);
});

function compile(source: string): Result.Result<GlobPattern, SyncWorkspaceError> {
	return Result.mapError(
		GlobPattern.compileResult(source),
		(error) => new SyncWorkspaceError({ message: `invalid glob "${source}": ${error.message}` }),
	);
}

/**
 * Publishable workspace packages in a pair's `scope`, sorted: `publishConfig.access`
 * is `"public"`, the name is not excluded and is not the plugin itself. A scope
 * that matches no workspace package name at all, whatever its access, fails.
 * The pair's `packages`, when set, limits discovery to members whose workspace-relative
 * path matches one of its globs. Unlike the upgrade resolver, an unreadable
 * workspace fails rather than reading as empty: an empty list would pass the
 * gate for the wrong reason.
 *
 * @internal
 */
export function publishableMembers(
	rootDir: string,
	pair: SyncPair,
	pluginName: string,
): Effect.Effect<readonly string[], SyncWorkspaceError> {
	return Effect.gen(function* () {
		if (!existsSync(join(rootDir, "pnpm-workspace.yaml"))) {
			return yield* new SyncWorkspaceError({ message: `no pnpm-workspace.yaml found in ${rootDir}` });
		}
		const scope = yield* Effect.fromResult(compile(pair.scope));
		const excludes = yield* Effect.fromResult(Result.all(pair.exclude.map(compile)));
		const paths = yield* Effect.fromResult(Result.all((pair.packages ?? []).map(compile)));
		const packages = yield* Effect.try({
			try: () => getWorkspacePackagesSync(rootDir, nodeSyncOps),
			catch: (error) =>
				new SyncWorkspaceError({
					message: `cannot discover workspace packages in ${rootDir}: ${error instanceof Error ? error.message : String(error)}`,
				}),
		});
		// A scope that names no package at all is a typo (`@amce/*`): without this,
		// `missing` stays empty and both gates report membership ok forever.
		if (!packages.some((pkg) => scope.matches(pkg.name))) {
			return yield* new SyncWorkspaceError({
				message: `members.scope "${pair.scope}" matches no workspace package in ${rootDir}: check it for a typo`,
			});
		}
		return packages
			.filter(
				(pkg) =>
					pkg.publishConfig?.access === "public" &&
					pkg.name !== pluginName &&
					scope.matches(pkg.name) &&
					!excludes.some((glob) => glob.matches(pkg.name)) &&
					(pair.packages === undefined || paths.some((glob) => glob.matches(pkg.relativePath))),
			)
			.map((pkg) => pkg.name)
			.sort();
	});
}

/**
 * Compare a pair's publishable members, already discovered, with the packages
 * its catalog names in the config at `configFile`. The span is the caller's.
 */
function compareMembership(configFile: string, pair: SyncPair, publishable: readonly string[]) {
	return Effect.gen(function* () {
		const { entries } = yield* readCatalogSource(configFile, pair.catalog);
		const catalogued = entries.map((entry) => entry.pkg);
		const scope = yield* Effect.fromResult(compile(pair.scope));
		const inScope = catalogued.filter((name) => scope.matches(name));
		if (publishable.length === 0 && inScope.length > 0) {
			return yield* new SyncWorkspaceError({
				message: `no publishable package matches ${pair.scope}, yet the \`${pair.catalog}\` catalog names ${inScope.length}: a member that is \`private\` without \`publishConfig.access: "public"\` is not publishable`,
			});
		}
		const named = new Set(catalogued);
		const workspace = new Set(entries.filter((entry) => entry.source === "workspace").map((entry) => entry.pkg));
		const result: MembershipResult = {
			missing: publishable.filter((name) => !named.has(name)),
			notWorkspace: publishable.filter((name) => named.has(name) && !workspace.has(name)),
			publishable,
			catalogued,
		};
		return result;
	});
}

/**
 * Compare one pair's publishable workspace members with the packages its
 * catalog names in the config at `configFile`.
 *
 * @internal
 */
export const checkMembership = Effect.fn("Sync.checkMembership")(function* (
	configFile: string,
	rootDir: string,
	pair: SyncPair,
) {
	const pluginName = yield* pluginPackageName(configFile);
	const publishable = yield* publishableMembers(rootDir, pair, pluginName);
	return yield* compareMembership(configFile, pair, publishable);
});

/**
 * One pair's membership outcome, named by its catalog.
 *
 * @internal
 */
export interface PairMembership {
	readonly catalog: string;
	readonly result: MembershipResult;
}

/**
 * Run the membership gate for every sync pair, in pair order. A publishable
 * package two pairs both own fails before any catalog is compared: `sync`
 * would otherwise write it into two catalogs.
 *
 * @internal
 */
export const checkSyncMembership = Effect.fn("Sync.checkSyncMembership")(function* (
	configFile: string,
	rootDir: string,
	sync: ResolvedSync,
) {
	const pluginName = yield* pluginPackageName(configFile);
	const owned = yield* Effect.forEach(sync.pairs, (pair) => publishableMembers(rootDir, pair, pluginName));
	const ownerOf = new Map<string, string>();
	for (const [i, pair] of sync.pairs.entries()) {
		for (const name of owned[i] ?? []) {
			const other = ownerOf.get(name);
			if (other !== undefined) {
				return yield* new SyncWorkspaceError({
					message: `${name} matches the members of two sync pairs, catalogs "${other}" and "${pair.catalog}": narrow one pair's scope or exclude it there`,
				});
			}
			ownerOf.set(name, pair.catalog);
		}
	}
	return yield* Effect.forEach(sync.pairs, (pair, i) =>
		compareMembership(configFile, pair, owned[i] ?? []).pipe(
			Effect.map((result): PairMembership => ({ catalog: pair.catalog, result })),
		),
	);
});

/**
 * What to do about a membership gap: the last line of {@link pairsMembershipMessage}.
 *
 * @internal
 */
export const MEMBERSHIP_REMEDY =
	'Add an entry for each at the PnpmConfigPlugin(...) call site with `source: "workspace"`.';

/**
 * What to do about a member catalogued without `source: "workspace"`: the
 * last line of {@link pairsMembershipMessage} when any pair has one.
 *
 * @internal
 */
export const NOT_WORKSPACE_REMEDY =
	'Set `source: "workspace"` on each of these entries: only sync moves a member, and sync moves only workspace entries.';

/**
 * The `--check` / `--local` row for a member catalogued without
 * `source: "workspace"`, beside the bare `  - <name>` row of a missing one.
 *
 * @internal
 */
export const notWorkspaceRow = (name: string): string => `  - ${name} (set source: "workspace")`;

/**
 * The failure text for the pairs with a membership gap: per pair, a block of
 * the publishable packages its catalog does not name, and a block of those it
 * names without `source: "workspace"`, each naming its catalog when `named`
 * (the sync owns more than one) — the second always names it — then each
 * remedy once.
 *
 * @internal
 */
export function pairsMembershipMessage(gaps: readonly PairMembership[], configFile: string, named: boolean): string {
	return [
		...gaps.flatMap((gap) => [
			...(gap.result.missing.length === 0
				? []
				: [
						`Publishable packages missing from ${named ? `catalog "${gap.catalog}"` : "the catalog"} in ${configFile}:`,
						...gap.result.missing.map((name) => `  - ${name}`),
					]),
			...(gap.result.notWorkspace.length === 0
				? []
				: [
						`Publishable packages catalog "${gap.catalog}" names without \`source: "workspace"\` in ${configFile}:`,
						...gap.result.notWorkspace.map((name) => `  - ${name}`),
					]),
		]),
		...membershipRemedies(gaps.map((gap) => gap.result)),
	].join("\n");
}

/**
 * The remedies for the gaps in `results`, each once: {@link MEMBERSHIP_REMEDY}
 * for a missing member, {@link NOT_WORKSPACE_REMEDY} for one catalogued
 * without `source: "workspace"`.
 *
 * @internal
 */
export function membershipRemedies(results: readonly MembershipResult[]): readonly string[] {
	return [
		...(results.some((result) => result.missing.length > 0) ? [MEMBERSHIP_REMEDY] : []),
		...(results.some((result) => result.notWorkspace.length > 0) ? [NOT_WORKSPACE_REMEDY] : []),
	];
}

/**
 * Whether a pair's membership has any gap: a member its catalog does not
 * name, or one it names without `source: "workspace"`.
 *
 * @internal
 */
export const hasMembershipGap = (result: MembershipResult): boolean =>
	result.missing.length > 0 || result.notWorkspace.length > 0;
