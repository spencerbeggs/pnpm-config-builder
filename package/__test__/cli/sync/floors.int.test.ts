/**
 * @module-tag int
 */
import { cp, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { applyFloorEdits, describeFloorEdits, planFloorEdits } from "../../../src/cli/sync/floors.js";

const fixture = fileURLToPath(new URL("../fixtures/sync/floors-0x/", import.meta.url));
const platform = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer);

/** A scratch copy of the fixture, so applying edits never touches it. */
const scratch = Effect.acquireRelease(
	Effect.promise(async () => {
		const dir = await mkdtemp(join(tmpdir(), "floors-0x-"));
		await cp(fixture, dir, { recursive: true });
		return dir;
	}),
	(dir) => Effect.promise(() => rm(dir, { recursive: true, force: true })),
);

describe("breaking floors", () => {
	it.effect("plans one raised release and one create edit", () =>
		Effect.scoped(
			Effect.gen(function* () {
				const dir = yield* scratch;
				const { raised, edits } = yield* planFloorEdits(dir);
				expect(raised.map((r) => r.name)).toEqual(["@x/b"]);
				expect(raised[0]?.required).toBe("minor");
				expect(edits.map((e) => e.path)).toEqual([".changeset/breaking-floor-x-b.md"]);
				expect(edits[0]?.content).toContain('"@x/b": minor');
				// The exact text the pre-ChangesetFile template wrote: the render must stay byte-identical.
				expect(edits[0]?.content).toBe(
					[
						"---",
						'"@x/b": minor',
						"---",
						"",
						"## Breaking Changes",
						"",
						"- Requires `@x/a` 0.24.0 (`peerDependencies`: `^0.24.0`), a breaking release from 0.23.1. A consumer still on 0.23.1 cannot install this version beside it, so this release leaves its own version line too.",
						"",
						"To upgrade, move `@x/a` to 0.24.0 in the same install as this release.",
						"",
					].join("\n"),
				);
				expect(describeFloorEdits(raised, edits)).toContain("@x/b");
			}),
		).pipe(Effect.provide(platform)),
	);

	it.effect("settles: applying then planning again yields no edits", () =>
		Effect.scoped(
			Effect.gen(function* () {
				const dir = yield* scratch;
				const first = yield* planFloorEdits(dir);
				yield* applyFloorEdits(dir, first.edits);
				const again = yield* planFloorEdits(dir);
				expect(again.edits).toEqual([]);
				expect(again.raised.map((r) => r.name)).toEqual(["@x/b"]);
			}),
		).pipe(Effect.provide(platform)),
	);

	it.effect("plans deletion of a stale breaking-floor file", () =>
		Effect.scoped(
			Effect.gen(function* () {
				const dir = yield* scratch;
				yield* Effect.promise(() =>
					writeFile(
						join(dir, ".changeset", "breaking-floor-x-gone.md"),
						'---\n"@x/removed": minor\n---\n\nObsolete.\n',
					),
				);
				const { edits } = yield* planFloorEdits(dir);
				expect(edits.find((e) => e.path === ".changeset/breaking-floor-x-gone.md")?.content).toBeNull();
				yield* applyFloorEdits(dir, edits);
				const files = yield* Effect.promise(() => readdir(join(dir, ".changeset")));
				expect(files).not.toContain("breaking-floor-x-gone.md");
				expect(files).toContain("breaking-floor-x-b.md");
			}),
		).pipe(Effect.provide(platform)),
	);
});
