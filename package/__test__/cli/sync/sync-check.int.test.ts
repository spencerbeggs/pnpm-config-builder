/**
 * @module-tag int
 */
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
import {
	PAIRS_FIXTURE,
	SYNC_CONFIG_PATH,
	addPublishableMember,
	configSource,
	failingWorkspaceResolver,
	pairsConfigSource,
	scratch,
	syncCli,
	treeHash,
} from "../utils/sync.js";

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

	// `@x/a` has a changeset (an upgrade move); `@x/b` is bumped only by the plan
	// (a genuine ripple); `@x/c` is publishable and uncatalogued (a membership gap).
	it.effect("drift, a membership gap and a ripple: all findings, exit 1, reported in section order", () =>
		Effect.gen(function* () {
			const root = scratch(configSource());
			addPublishableMember(root, "c", "@x/c");
			const doc = yield* check(root);
			expect(doc.evaluated).toBe(true);
			expect(doc.sections.map((s) => s.section)).toEqual(["versions", "membership", "running-list", "ripples"]);
			const versions = sectionOf(doc.sections, "versions");
			expect(versions).toMatchObject({ status: "findings", rows: ["  x.@x/a  ^0.23.1 -> ^0.24.0  (workspace)"] });
			expect(versions?.status === "findings" && versions.remedy).toContain(
				`rolldown-pnpm-config sync ${join(root, SYNC_CONFIG_PATH)}`,
			);
			const membership = sectionOf(doc.sections, "membership");
			expect(membership).toMatchObject({ status: "findings", rows: ["  - @x/c"] });
			expect(membership?.status === "findings" && membership.remedy).toContain('`source: "workspace"`');
			// The upgrade's move is a versions row only, never a ripple too.
			expect(sectionOf(doc.sections, "ripples")).toMatchObject({
				status: "findings",
				rows: ["  x.@x/b  ^1.0.0 -> ^1.0.1"],
			});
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

	it.effect("the CLI's remedy names the config relative to the working directory, never the absolute path", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ withB: false }));
			const { code, stdout } = yield* syncCli(
				[join(root, SYNC_CONFIG_PATH), "--check", "--format", "json"],
				stubResolverLayer({}),
				root,
			);
			expect(code).toBe(1);
			const doc = JSON.parse(stdout) as { sections: SectionResult[] };
			const versions = sectionOf(doc.sections, "versions");
			expect(versions?.status === "findings" && versions.remedy).toBe(
				`Run \`rolldown-pnpm-config sync ${SYNC_CONFIG_PATH}\`.`,
			);
			expect(stdout).not.toContain(root);
		}).pipe(provideNodeFs),
	);

	it.effect("a workspace move alone is a versions row and no ripple", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ withB: false }));
			const doc = yield* check(root);
			expect(sectionOf(doc.sections, "versions")).toMatchObject({ status: "findings" });
			expect(sectionOf(doc.sections, "ripples")).toEqual({ section: "ripples", catalog: "x", status: "ok" });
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

	// The failing read is a real workspace member through the workspace
	// resolver, the one path sync resolves; the registry failing an npm entry
	// in the same catalog is the control, since sync never resolves it.
	it.effect("a resolver failure is an error section, not drift; the other sections are still evaluated", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ bFromRegistry: true }));
			const doc = yield* runSyncCheck({
				...resolvers(root, { failVersions: ["@x/b"] }),
				workspaceResolver: failingWorkspaceResolver(root, "@x/a"),
			});
			expect(doc.evaluated).toBe(false);
			const versions = sectionOf(doc.sections, "versions");
			expect(versions).toMatchObject({ status: "error", kind: "resolution", catalog: "x" });
			expect(versions?.status === "error" && versions.message).toContain("@x/a");
			expect(versions?.status === "error" && versions.message).not.toContain("@x/b");
			expect(sectionOf(doc.sections, "membership")).toMatchObject({ status: "ok" });
			expect(syncCheckExit(doc)).toBe(1);
		}).pipe(provideNodeFs),
	);

	it.effect("the control: a registry failure on an npm entry is no error, since sync never resolves it", () =>
		Effect.gen(function* () {
			const root = scratch(configSource({ bFromRegistry: true }));
			const doc = yield* check(root, { failVersions: ["@x/b"] });
			expect(sectionOf(doc.sections, "versions")).toMatchObject({ status: "findings" });
			expect(doc.evaluated).toBe(true);
		}).pipe(provideNodeFs),
	);

	// Through the command, the workspace resolver is the real one: a workspace
	// entry naming a package outside the workspace is what fails it.
	it.effect("the command prints a workspace resolver failure as a check failure, never as drift", () =>
		Effect.gen(function* () {
			const missing = '   "@x/missing": { dependency: "^1.0.0", source: "workspace" },\n';
			const root = scratch(configSource().replace('   "@x/a":', `${missing}   "@x/a":`));
			const { exit, code, stdout } = yield* syncCli([join(root, SYNC_CONFIG_PATH), "--check"]);
			expect(Exit.isSuccess(exit)).toBe(true);
			expect(code).toBe(1);
			expect(stdout).toContain(CHECK_FAILED_LABEL);
			expect(stdout).toContain("@x/missing");
			expect(stdout).not.toContain("drift detected");
		}).pipe(provideNodeFs),
	);

	// `@x/a`/`@x/b` move in `x` (an upgrade move and a ripple), `@y/c` in `y`;
	// `@z/e` is publishable and uncatalogued in `z`.
	it.effect("--check reports versions, membership and ripples per catalog", () =>
		Effect.gen(function* () {
			const root = scratch(pairsConfigSource(), PAIRS_FIXTURE);
			addPublishableMember(root, "e", "@z/e");
			const doc = yield* check(root, { versions: { "@rspress/core": ["2.0.0", "2.1.0"] } });
			expect(doc.evaluated).toBe(true);
			expect(doc.sections.map((s) => [s.section, "catalog" in s ? s.catalog : undefined, s.status])).toEqual([
				["versions", "x", "findings"],
				["versions", "y", "findings"],
				["versions", "z", "ok"],
				["membership", "x", "ok"],
				["membership", "y", "ok"],
				["membership", "z", "findings"],
				["running-list", undefined, "ok"],
				["ripples", "x", "findings"],
				["ripples", "y", "ok"],
				["ripples", "z", "ok"],
			]);
			const versionsY = doc.sections.find((s) => s.section === "versions" && s.catalog === "y");
			expect(versionsY).toMatchObject({ rows: ["  y.@y/c  ^2.0.0 -> ^2.0.1  (workspace)"] });
			const membershipZ = doc.sections.find((s) => s.section === "membership" && s.catalog === "z");
			expect(membershipZ).toMatchObject({ rows: ["  - @z/e"] });

			const { code, stdout } = yield* syncCli(
				[join(root, SYNC_CONFIG_PATH), "--check"],
				stubResolverLayer({ versions: { "@rspress/core": ["2.0.0", "2.1.0"] } }),
			);
			expect(code).toBe(1);
			expect(stdout).toContain("Catalog drift detected in 1 package (catalog x):");
			expect(stdout).toContain("Catalog drift detected in 1 package (catalog y):");
			expect(stdout).toContain("Publishable packages missing from the catalog (catalog z):");
			expect(stdout).toContain("Catalog is behind on 1 dependency-ripple bump (catalog x):");
			expect(stdout).not.toContain("@rspress/core");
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
