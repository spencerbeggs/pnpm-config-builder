import { ReleasePlan } from "@effected/changesets";
import type { Document } from "@effected/cli-kit";
import { CliDoc } from "@effected/cli-kit";
import { WorkspaceDiscovery, WorkspaceRoot } from "@effected/workspaces";
import { Data, Effect, Layer } from "effect";
import { failureDoc } from "../render/report.js";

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
export class ReleasePlanError extends Data.TaggedError("ReleasePlanError")<{ readonly message: string }> {
	/** The failure report `CliRuntime.main` prints: the message, without the class name. */
	[CliDoc](): Document {
		return failureDoc(this.message);
	}
}

/**
 * Workspace discovery rooted at `rootDir`, for the release-plan reads. Needs
 * `FileSystem` and `Path` from the caller; it exposes only `WorkspaceDiscovery`.
 *
 * @internal
 */
export const discoveryLayer = (rootDir: string) =>
	WorkspaceDiscovery.layer({ cwd: rootDir }).pipe(Layer.provide(WorkspaceRoot.layer));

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
	const plan = yield* ReleasePlan.read(rootDir).pipe(
		Effect.provide(discoveryLayer(rootDir)),
		Effect.mapError((error) => new ReleasePlanError({ message: `Release plan could not be read: ${error.message}` })),
	);
	const versions = new Map<string, string>();
	for (const release of plan.releases) {
		if (release.type !== "none") versions.set(release.name, release.newVersion);
	}
	const map: ReleasePlanMap = versions;
	return map;
});
