import { ReleasePlan } from "@effected/changesets";
import { WorkspaceDiscovery, WorkspaceRoot } from "@effected/workspaces";
import { Data, Effect, FileSystem, Layer, Path } from "effect";

/**
 * Package name to the version changesets would release it at. `type: "none"`
 * entries are dropped.
 *
 * @internal
 */
export type ReleasePlanMap = ReadonlyMap<string, string>;

/**
 * Typed failure raised when the release plan cannot be read. A finding, not an
 * empty plan: an empty plan would pass the ripple gate with nothing checked.
 *
 * @internal
 */
export class ReleasePlanError extends Data.TaggedError("ReleasePlanError")<{ readonly message: string }> {}

/**
 * Every package changesets would release from `rootDir`, and the version it
 * would get, ripples included.
 *
 * @remarks
 * `@effected/changesets` computes the true plan (and holds it to
 * `@changesets/get-release-plan` in its own tests), so this asks it rather than
 * reimplementing changesets' dependency resolution. A package bumped only as a
 * dependency ripple has no changeset naming it, so the catalog goes stale on
 * exactly the branch where it matters. `type: "none"` entries are listed by
 * changesets but not released; taking their version would pin the catalog to a
 * version nothing publishes.
 *
 * @internal
 */
export const readReleasePlan = Effect.fn("Sync.readReleasePlan")(function* (rootDir: string) {
	const fs = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const platform = Layer.mergeAll(Layer.succeed(FileSystem.FileSystem)(fs), Layer.succeed(Path.Path)(path));
	const discovery = WorkspaceDiscovery.layer({ cwd: rootDir }).pipe(
		Layer.provide(WorkspaceRoot.layer),
		Layer.provideMerge(platform),
	);
	const plan = yield* ReleasePlan.read(rootDir).pipe(
		Effect.provide(discovery),
		Effect.mapError((error) => new ReleasePlanError({ message: `Release plan could not be read: ${error.message}` })),
	);
	const versions = new Map<string, string>();
	for (const release of plan.releases) {
		if (release.type !== "none") versions.set(release.name, release.newVersion);
	}
	const map: ReleasePlanMap = versions;
	return map;
});
