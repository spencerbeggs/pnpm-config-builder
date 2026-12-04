/**
 * @module-tag int
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { runSyncLocal, syncCheckExit } from "../../../src/cli/commands/sync.js";
import { provideNodeFs } from "../utils/fs.js";
import { untouchableResolverLayer } from "../utils/stub-resolver.js";
import { SYNC_CONFIG_PATH, configSource, scratch, syncCli, treeHash, writeBuiltPnpmfile } from "../utils/sync.js";

/** What the built plugin serves: the sync catalog `x`, its peers, and the exported `x:build`. */
const SERVED = {
	x: { "@x/a": "^0.24.0" },
	"x:peers": { "@x/a": "^0.24.0" },
	"x:build": { tsdown: "^0.17.0" },
};

/** The root workspace file, with a sync catalog lagging the build and `x:build` at `tsdown`'s range. */
function writeWorkspace(root: string, tsdown: string): void {
	writeFileSync(
		join(root, "pnpm-workspace.yaml"),
		[
			"packages:",
			'  - "packages/*"',
			"catalogs:",
			"  x:",
			'    "@x/a": ^0.1.0',
			'  "x:build":',
			`    tsdown: ${tsdown}`,
			"",
		].join("\n"),
		"utf8",
	);
}

const local = (root: string) => runSyncLocal({ configFile: join(root, SYNC_CONFIG_PATH) });

describe("sync --local", () => {
	it.effect(
		"checks membership and export parity offline: the registry is never read, a lagging sync catalog is not reported",
		() =>
			Effect.gen(function* () {
				const root = scratch(configSource());
				writeBuiltPnpmfile(root, SERVED);
				writeWorkspace(root, "^0.17.0");
				const before = treeHash(root);
				const { exit, code, stdout } = yield* syncCli(
					[join(root, SYNC_CONFIG_PATH), "--local"],
					untouchableResolverLayer,
				);
				expect(Exit.isSuccess(exit)).toBe(true);
				expect(code).toBe(0);
				expect(stdout).toContain("in sync");
				const doc = yield* local(root);
				expect(doc).toMatchObject({ command: "sync", mode: "local", evaluated: true });
				expect(doc.sections.map((s) => [s.section, s.status])).toEqual([
					["membership", "ok"],
					["export", "ok"],
				]);
				expect(treeHash(root)).toBe(before);
			}).pipe(provideNodeFs),
	);

	it.effect("export drift is a finding whose remedy is the export, then a rebuild", () =>
		Effect.gen(function* () {
			const root = scratch(configSource());
			writeBuiltPnpmfile(root, SERVED);
			writeWorkspace(root, "^0.16.0");
			const doc = yield* local(root);
			expect(doc.sections[1]).toEqual({
				section: "export",
				status: "findings",
				rows: ["  x:build.tsdown  served ^0.17.0, pnpm-workspace.yaml ^0.16.0"],
				remedy: "Run `pnpm pnpm:export`, then rebuild the plugin.",
			});
			expect(syncCheckExit(doc)).toBe(1);
		}).pipe(provideNodeFs),
	);

	it.effect("a missing build is a finding whose remedy says to build the plugin", () =>
		Effect.gen(function* () {
			const root = scratch(configSource());
			writeWorkspace(root, "^0.17.0");
			const doc = yield* local(root);
			const exported = doc.sections[1];
			expect(exported).toMatchObject({ section: "export", status: "findings" });
			expect(exported?.status === "findings" && exported.remedy).toContain("build the plugin");
			expect(doc.evaluated).toBe(true);
			const { code } = yield* syncCli([join(root, SYNC_CONFIG_PATH), "--local"], untouchableResolverLayer);
			expect(code).toBe(1);
		}).pipe(provideNodeFs),
	);

	it.effect("a membership gap is a finding beside a clean export", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ withB: false }));
			writeBuiltPnpmfile(root, SERVED);
			writeWorkspace(root, "^0.17.0");
			const doc = yield* local(root);
			expect(doc.sections.map((s) => [s.section, s.status])).toEqual([
				["membership", "findings"],
				["export", "ok"],
			]);
		}).pipe(provideNodeFs),
	);
});
