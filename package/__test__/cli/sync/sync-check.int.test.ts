import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import type { SectionResult } from "../../../src/cli/commands/sync.js";
import { runSyncCheck, runSyncWrite, syncCheckExit } from "../../../src/cli/commands/sync.js";
import { CHECK_FAILED_LABEL } from "../../../src/cli/commands/upgrade.js";
import { makeWorkspaceResolver } from "../../../src/cli/workspace-resolve.js";
import { provideNodeFs } from "../utils/fs.js";
import type { StubSpec } from "../utils/stub-resolver.js";
import { makeStubResolver, stubResolverLayer } from "../utils/stub-resolver.js";
import { SYNC_CONFIG_PATH, configSource, scratch, syncCli, treeHash } from "../utils/sync.js";

// `@x/b` is a 0.x dependent with a `workspace:^` peer on `@x/a`, so its patch crosses a breaking floor.
const FLOORS_FIXTURE = fileURLToPath(new URL("../fixtures/sync/write-floors/", import.meta.url));

const resolvers = (root: string, spec: StubSpec = {}) => ({
	configFile: join(root, SYNC_CONFIG_PATH),
	resolver: makeStubResolver(spec),
	workspaceResolver: makeWorkspaceResolver(root),
});

const check = (root: string, spec?: StubSpec) => runSyncCheck(resolvers(root, spec));

const sectionOf = (sections: readonly SectionResult[], name: SectionResult["section"]) =>
	sections.find((s) => s.section === name);

describe("sync --check", () => {
	it.effect("a clean tree: every section ok, exit 0, and `Catalogs are in sync.`", () =>
		Effect.gen(function* () {
			const root = scratch(configSource());
			yield* runSyncWrite(resolvers(root));
			const doc = yield* check(root);
			expect(doc).toMatchObject({ command: "sync", mode: "check", evaluated: true });
			expect(doc.sections.map((s) => [s.section, s.status])).toEqual([
				["versions", "ok"],
				["membership", "ok"],
				["running-list", "ok"],
				["ripples", "ok"],
			]);
			expect(syncCheckExit(doc)).toBe(0);
			const { exit, code, stdout } = yield* syncCli([join(root, SYNC_CONFIG_PATH), "--check"]);
			expect(Exit.isSuccess(exit)).toBe(true);
			expect(code).toBe(0);
			expect(stdout).toContain("Catalogs are in sync.");
		}).pipe(provideNodeFs),
	);

	it.effect("drift plus a membership gap: both are findings, exit 1, reported in section order", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ withB: false }));
			const doc = yield* check(root);
			expect(doc.evaluated).toBe(true);
			expect(doc.sections.map((s) => s.section)).toEqual(["versions", "membership", "running-list", "ripples"]);
			const versions = sectionOf(doc.sections, "versions");
			expect(versions).toMatchObject({ status: "findings", rows: ["  x.@x/a  ^0.23.1 -> ^0.24.0  (workspace)"] });
			expect(versions?.status === "findings" && versions.remedy).toContain(
				`rolldown-pnpm-config sync ${join(root, SYNC_CONFIG_PATH)}`,
			);
			const membership = sectionOf(doc.sections, "membership");
			expect(membership).toMatchObject({ status: "findings", rows: ["  - @x/b"] });
			expect(membership?.status === "findings" && membership.remedy).toContain('`source: "workspace"`');
			expect(syncCheckExit(doc)).toBe(1);

			const { exit, code, stdout } = yield* syncCli([join(root, SYNC_CONFIG_PATH), "--check"]);
			expect(Exit.isSuccess(exit)).toBe(true);
			expect(code).toBe(1);
			const order = ["Catalog drift detected", "Publishable packages missing", "dependency-ripple"].map((text) =>
				stdout.indexOf(text),
			);
			expect(order.every((at) => at >= 0)).toBe(true);
			expect([...order].sort((a, b) => a - b)).toEqual(order);
		}).pipe(provideNodeFs),
	);

	it.effect("floors: true adds the floors section between membership and the running list", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ floors: true, bRange: "^0.5.0", bFromRegistry: true }), FLOORS_FIXTURE);
			const doc = yield* check(root, { versions: { "@x/b": ["0.5.0"] } });
			expect(doc.sections.map((s) => s.section)).toEqual([
				"versions",
				"membership",
				"floors",
				"running-list",
				"ripples",
			]);
			expect(sectionOf(doc.sections, "floors")).toMatchObject({ status: "findings" });
		}).pipe(provideNodeFs),
	);

	it.effect("a resolver failure is an error section, not drift; the other sections are still evaluated", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ bFromRegistry: true }));
			const doc = yield* check(root, { failVersions: ["@x/b"] });
			expect(doc.evaluated).toBe(false);
			const versions = sectionOf(doc.sections, "versions");
			expect(versions).toMatchObject({ status: "error", kind: "resolution" });
			expect(sectionOf(doc.sections, "membership")).toMatchObject({ status: "ok" });
			expect(sectionOf(doc.sections, "ripples")).toMatchObject({ status: "findings" });
			expect(syncCheckExit(doc)).toBe(1);

			const { exit, code, stdout } = yield* syncCli(
				[join(root, SYNC_CONFIG_PATH), "--check"],
				stubResolverLayer({ failVersions: ["@x/b"] }),
			);
			expect(Exit.isSuccess(exit)).toBe(true);
			expect(code).toBe(1);
			expect(stdout).toContain(CHECK_FAILED_LABEL);
			expect(stdout).not.toContain("drift detected");
		}).pipe(provideNodeFs),
	);

	it.effect("writes nothing, even with floors, drift, ripples and a membership gap to report", () =>
		Effect.gen(function* () {
			const plain = scratch(configSource({ withB: false }));
			const floors = scratch(configSource({ floors: true, bRange: "^0.5.0", bFromRegistry: true }), FLOORS_FIXTURE);
			const before = [treeHash(plain), treeHash(floors)];
			yield* check(plain);
			yield* check(floors, { versions: { "@x/b": ["0.5.0"] } });
			yield* syncCli([join(plain, SYNC_CONFIG_PATH), "--check"]);
			expect([treeHash(plain), treeHash(floors)]).toEqual(before);
		}).pipe(provideNodeFs),
	);

	it.effect("--format json prints the check document on stdout", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ withB: false }));
			const { code, stdout } = yield* syncCli([join(root, SYNC_CONFIG_PATH), "--check", "--format", "json"]);
			expect(code).toBe(1);
			const doc = JSON.parse(stdout) as Record<string, unknown>;
			expect(doc).toMatchObject({ command: "sync", mode: "check", evaluated: true });
			expect(doc.sections).toHaveLength(4);
		}).pipe(provideNodeFs),
	);
});
