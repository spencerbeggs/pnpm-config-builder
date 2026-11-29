import type { BreakingFloor } from "@effected/changesets";
import {
	ChangesetConfig,
	ChangesetFile,
	PendingChangeset,
	PendingChangesets,
	PreState,
	ReleasePlan,
} from "@effected/changesets";
import { WorkspaceDiscovery } from "@effected/workspaces";
import type { PlatformError } from "effect";
import { Effect, FileSystem, Option, Path } from "effect";
import { ReleasePlanError, discoveryLayer } from "./release-plan.js";

/**
 * Every file the floor pass owns starts with this, under `.changeset/`.
 *
 * @internal
 */
export const FLOOR_PREFIX = "breaking-floor-";

/**
 * The bump and the reasons one package is raised.
 *
 * @internal
 */
export type RaisedRelease = Pick<BreakingFloor, "name" | "required" | "causes">;

/**
 * One file the floor pass would change, `path` relative to the workspace
 * root: written with `content`, or deleted when `content` is `null`.
 *
 * @internal
 */
export interface FloorEdit {
	readonly path: string;
	readonly content: string | null;
}

const floorFile = (name: string): string => `${FLOOR_PREFIX}${name.replace(/^@/, "").replace(/\//g, "-")}.md`;

const isFloorFile = (file: string): boolean => file.startsWith(FLOOR_PREFIX) && file.endsWith(".md");

/** The changeset raising one package, with a line per dependency whose floor it crosses. */
const renderFloorChangeset = (raised: RaisedRelease) => {
	const lines = raised.causes.map(
		(cause) =>
			`- Requires \`${cause.dependency}\` ${cause.newVersion} (\`${cause.kind}\`: \`${cause.range}\`), a breaking release from ${cause.oldVersion}. A consumer still on ${cause.oldVersion} cannot install this version beside it, so this release leaves its own version line too.`,
	);
	const upgrade = raised.causes.map((cause) => `\`${cause.dependency}\` to ${cause.newVersion}`).join(", ");
	return ChangesetFile.render({
		releases: { [raised.name]: raised.required },
		summary: `## Breaking Changes\n\n${lines.join("\n")}\n\nTo upgrade, move ${upgrade} in the same install as this release.`,
	});
};

/**
 * Raise every release whose published floor crosses a dependency's breaking
 * line, then plan again until none does.
 *
 * @remarks
 * `@changesets/assemble-release-plan` bumps a dependent `patch` however far its
 * dependency moves. Under `workspace:^` a dependent released beside a breaking
 * 0.x minor publishes a floor on the new minor, so a consumer holding the old
 * line of both resolves the patch and gets a dependency it cannot satisfy.
 * `ReleasePlan.breakingFloors` finds those releases. A raised package can cross
 * its own dependents' floors, so each pass feeds the raises back in as synthetic
 * changesets; the package count bounds the passes.
 *
 * Our own files are read out of the base before any plan is made: an obsolete
 * one naming a removed package would fail the plan instead of being deleted, and
 * a raise must never be its own evidence.
 */
const planFloors = Effect.fn("Sync.planFloors")(function* (rootDir: string) {
	const discovered = yield* (yield* WorkspaceDiscovery).listPackagesIn(rootDir);
	const config = yield* ChangesetConfig.read(rootDir);
	const pending = yield* PendingChangesets.read(rootDir);
	const pre = yield* PreState.read(rootDir);
	const base = pending.filter((changeset) => !isFloorFile(changeset.file));
	const members = discovered.filter((pkg) => !pkg.isRootWorkspace);
	const packages = members.length > 0 ? members : discovered;
	const raised = new Map<string, RaisedRelease>();
	for (let pass = 0; pass <= packages.length; pass++) {
		const synthetic = [...raised.values()].map((r) =>
			PendingChangeset.make({ file: floorFile(r.name), releases: new Map([[r.name, r.required]]), summary: "" }),
		);
		const plan = yield* Effect.fromResult(
			ReleasePlan.assemble({
				packages,
				changesets: [...base, ...synthetic],
				config,
				...(Option.isSome(pre) ? { pre: pre.value } : {}),
			}),
		);
		const floors = yield* Effect.fromResult(ReleasePlan.breakingFloors(plan, { packages: discovered, config }));
		if (floors.length === 0) {
			return [...raised.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
		}
		for (const floor of floors) {
			raised.set(floor.name, { name: floor.name, required: floor.required, causes: floor.causes });
		}
	}
	return yield* Effect.die(new Error("breaking floors did not settle; a raise should never undo another"));
});

/**
 * Plan the breaking-floor changesets for the workspace at `rootDir`: the raised
 * releases, and the edits that make `.changeset/` hold exactly those and none
 * other of ours. Writes nothing.
 *
 * @remarks
 * The files are derived. Every run recomputes them from the other changesets,
 * rewrites those still needed and deletes the rest, so a floor that stops
 * crossing takes its file with it. A plan that cannot be read fails
 * {@link ReleasePlanError} rather than reporting "nothing crosses".
 *
 * @internal
 */
export const planFloorEdits = Effect.fn("Sync.planFloorEdits")(function* (rootDir: string) {
	const fs = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const raised = yield* planFloors(rootDir).pipe(
		Effect.provide(discoveryLayer(rootDir)),
		Effect.mapError((error) => new ReleasePlanError({ message: `Release plan could not be read: ${error.message}` })),
	);
	const dir = path.join(rootDir, ".changeset");
	const edits: FloorEdit[] = [];
	const wanted = new Set<string>();
	for (const r of raised) {
		const file = floorFile(r.name);
		wanted.add(file);
		const content = yield* renderFloorChangeset(r).pipe(
			Effect.mapError(
				(error) =>
					new ReleasePlanError({ message: `Floor changeset for ${r.name} could not be rendered: ${error.message}` }),
			),
		);
		const target = path.join(dir, file);
		const current = yield* fs.readFileString(target).pipe(Effect.option);
		if (Option.isNone(current) || current.value !== content) edits.push({ path: `.changeset/${file}`, content });
	}
	const present = (yield* fs.readDirectory(dir).pipe(
		Effect.catchTag("PlatformError", (error) =>
			error.reason._tag === "NotFound" ? Effect.succeed([] as string[]) : Effect.fail(error),
		),
		Effect.mapError((error) => new ReleasePlanError({ message: `Release plan could not be read: ${error.message}` })),
	))
		.filter(isFloorFile)
		.sort();
	for (const file of present) {
		if (!wanted.has(file)) edits.push({ path: `.changeset/${file}`, content: null });
	}
	return { raised: raised as readonly RaisedRelease[], edits: edits as readonly FloorEdit[] };
});

/**
 * Apply `edits` under `rootDir`. Parent directories are created; deleting a
 * file that is already gone is not an error.
 *
 * @internal
 */
export const applyFloorEdits = Effect.fn("Sync.applyFloorEdits")(function* (
	rootDir: string,
	edits: readonly FloorEdit[],
): Effect.fn.Return<void, PlatformError.PlatformError, FileSystem.FileSystem | Path.Path> {
	const fs = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	for (const { path: relative, content } of edits) {
		const target = path.join(rootDir, relative);
		if (content === null) {
			yield* fs.remove(target, { force: true });
		} else {
			yield* fs.makeDirectory(path.dirname(target), { recursive: true });
			yield* fs.writeFileString(target, content);
		}
	}
});

/**
 * One line per edit, for a person reading a log or a red check.
 *
 * @internal
 */
export function describeFloorEdits(raised: readonly RaisedRelease[], edits: readonly FloorEdit[]): string {
	const byPath = new Map(raised.map((r) => [`.changeset/${floorFile(r.name)}`, r]));
	return edits
		.map(({ path, content }) => {
			const r = byPath.get(path);
			if (content === null || r === undefined) return `  ${path}  (no longer needed)\n`;
			const deps = r.causes.map((c) => `${c.dependency} ${c.oldVersion} -> ${c.newVersion}`).join(", ");
			return `  ${r.name}  -> ${r.required}  (crosses ${deps})\n`;
		})
		.join("");
}
