/**
 * @module-tag int
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { failureOf } from "../utils/run-upgrade.js";
import { untouchableResolverLayer } from "../utils/stub-resolver.js";
import { SYNC_CONFIG_PATH, configSource, scratch, syncCli } from "../utils/sync.js";

// `@x/b` is a 0.x dependent with a `workspace:^` peer on `@x/a`, so its patch crosses a breaking floor.
const FLOORS_FIXTURE = fileURLToPath(new URL("../fixtures/sync/write-floors/", import.meta.url));
const FLOOR_FILE = ".changeset/breaking-floor-x-b.md";

const floorsRoot = (floors = true) =>
	scratch(configSource({ floors, bRange: "^0.5.0", bFromRegistry: true }), FLOORS_FIXTURE);

describe("sync --floors-only", () => {
	it.effect("raises the breaking floors offline and touches nothing else", () =>
		Effect.gen(function* () {
			const root = floorsRoot();
			const config = join(root, SYNC_CONFIG_PATH);
			const before = readFileSync(config, "utf8");
			const { exit, stdout } = yield* syncCli([config, "--floors-only"], untouchableResolverLayer, root);
			expect(Exit.isSuccess(exit)).toBe(true);
			expect(readFileSync(join(root, FLOOR_FILE), "utf8")).toContain('"@x/b": minor');
			expect(readFileSync(config, "utf8")).toBe(before);
			expect(existsSync(join(root, ".changeset", "catalog-sync.md"))).toBe(false);
			expect(existsSync(join(root, ".changeset", "catalog-sync.commit.txt"))).toBe(false);
			expect(stdout).toContain(FLOOR_FILE);
		}),
	);

	it.effect("reports a settled tree as current and writes nothing the second time", () =>
		Effect.gen(function* () {
			const root = floorsRoot();
			const config = join(root, SYNC_CONFIG_PATH);
			yield* syncCli([config, "--floors-only"], untouchableResolverLayer, root);
			const { stdout } = yield* syncCli([config, "--floors-only", "--format", "json"], untouchableResolverLayer, root);
			expect(JSON.parse(stdout)).toEqual({ command: "sync", mode: "floors", wrote: false, edits: [] });
		}),
	);

	it.effect("with --check gates the floors section alone, offline, and goes green once raised", () =>
		Effect.gen(function* () {
			const root = floorsRoot();
			const config = join(root, SYNC_CONFIG_PATH);
			const red = yield* syncCli(
				[config, "--check", "--floors-only", "--format", "json"],
				untouchableResolverLayer,
				root,
			);
			expect(red.code).toBe(1);
			const doc = JSON.parse(red.stdout) as { sections: { section: string; status: string; remedy?: string }[] };
			expect(doc.sections.map((s) => [s.section, s.status])).toEqual([["floors", "findings"]]);
			expect(doc.sections[0]?.remedy).toBe(`Run \`rolldown-pnpm-config sync --floors-only ${SYNC_CONFIG_PATH}\`.`);
			expect(existsSync(join(root, FLOOR_FILE))).toBe(false);

			yield* syncCli([config, "--floors-only"], untouchableResolverLayer, root);
			const green = yield* syncCli([config, "--check", "--floors-only"], untouchableResolverLayer, root);
			expect(green.code).toBe(0);
			expect(green.stdout).toContain("Catalogs are in sync.");
		}),
	);

	it.effect("refuses a config whose sync block does not manage floors", () =>
		Effect.gen(function* () {
			const root = floorsRoot(false);
			const { exit } = yield* syncCli([join(root, SYNC_CONFIG_PATH), "--floors-only"], untouchableResolverLayer, root);
			expect(failureOf(exit)).toMatchObject({ _tag: "SyncConfigError" });
			expect(String((failureOf(exit) as { message: string }).message)).toContain("sync.floors: true");
			expect(existsSync(join(root, FLOOR_FILE))).toBe(false);
		}),
	);

	it.effect("refuses --local", () =>
		Effect.gen(function* () {
			const root = floorsRoot();
			const { exit } = yield* syncCli(
				[join(root, SYNC_CONFIG_PATH), "--floors-only", "--local"],
				untouchableResolverLayer,
				root,
			);
			expect(failureOf(exit)).toMatchObject({ _tag: "SyncUsageError" });
		}),
	);
});
