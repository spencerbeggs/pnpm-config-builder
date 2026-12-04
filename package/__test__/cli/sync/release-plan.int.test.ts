/**
 * @module-tag int
 */
import { fileURLToPath } from "node:url";
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { readReleasePlan } from "../../../src/cli/sync/release-plan.js";

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/sync/${name}/`, import.meta.url));
const platform = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer);
const read = (dir: string) => readReleasePlan(dir).pipe(Effect.provide(platform));

describe("readReleasePlan", () => {
	it.effect("includes the ripple-bumped dependent of a 0.x minor", () =>
		Effect.gen(function* () {
			const plan = yield* read(fixture("minor-ripple-0x"));
			expect(plan.get("@x/a")).toBe("0.24.0");
			expect(plan.get("@x/b")).toBe("1.0.1");
		}),
	);

	it.effect("drops a type: none entry", () =>
		Effect.gen(function* () {
			const plan = yield* read(fixture("dev-dependent-none"));
			expect(plan.get("@x/a")).toBe("1.2.1");
			expect(plan.has("@x/b")).toBe(false);
			expect(plan.has("@x/c")).toBe(false);
		}),
	);

	it.effect("fails ReleasePlanError for a changeset naming an unknown package", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(read(fixture("unknown-package")));
			expect(error._tag).toBe("ReleasePlanError");
			expect(error.message).toContain("Release plan could not be read");
		}),
	);

	it.effect("fails ReleasePlanError for a malformed changeset, never an empty plan", () =>
		Effect.gen(function* () {
			const bad = fileURLToPath(new URL("../fixtures/workspace-bad-changeset/", import.meta.url));
			const error = yield* Effect.flip(read(bad));
			expect(error._tag).toBe("ReleasePlanError");
		}),
	);
});
