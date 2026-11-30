import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@effect/vitest";
import { CliDoc } from "@effected/cli-kit";
import { Effect, Runtime } from "effect";
import { CheckFailedError, checkOutcome, runUpgrade } from "../../src/cli/commands/upgrade.js";
import { makeWorkspaceResolver } from "../../src/cli/workspace-resolve.js";
import { plainText } from "./utils/doc.js";
import { provideNodeFs } from "./utils/fs.js";
import { makeStubResolver } from "./utils/stub-resolver.js";
import { writeTmpConfig } from "./utils/tmp-config.js";

const FIXTURE = fileURLToPath(new URL("./fixtures/workspace-next/", import.meta.url));

const config = (range: string, peer: string) => `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: {
  effected: {
   packages: {
    "@fix/bumped": { dependency: "${range}", peer: { value: "${peer}", strategy: "lock-minor" }, source: "workspace" },
   },
  },
 },
});
`;

const registry = makeStubResolver({ versions: {} });

// `owns: "workspace"` is sync's route: upgrade itself never moves these entries.
describe("workspace-sourced entries on the non-interactive path (owns: workspace)", () => {
	it.effect("applies the workspace next version even when it falls outside the caret range", () =>
		Effect.gen(function* () {
			// ^0.2.0 does NOT contain 0.3.0 (0.x caret) — a registry entry would be
			// held to in-range-only, but a workspace entry tracks the workspace.
			const file = writeTmpConfig(config("^0.2.0", "^0.2.0"));
			const out = yield* runUpgrade({
				file,
				resolver: registry,
				workspaceResolver: makeWorkspaceResolver(FIXTURE),
				owns: "workspace",
			});
			const result = readFileSync(file, "utf8");
			expect(result).toContain('dependency: "^0.3.0"');
			expect(result).toContain('peer: { value: "^0.3.0"');
			expect(out.changed).toEqual([
				{
					name: "effected.@fix/bumped",
					catalog: "effected",
					pkg: "@fix/bumped",
					from: "^0.2.0",
					to: "^0.3.0",
					source: "workspace",
				},
			]);
		}).pipe(provideNodeFs),
	);

	it.effect("reports drift without writing under dryRun", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(config("^0.2.0", "^0.2.0"));
			const before = readFileSync(file, "utf8");
			const out = yield* runUpgrade({
				file,
				resolver: registry,
				workspaceResolver: makeWorkspaceResolver(FIXTURE),
				owns: "workspace",
				dryRun: true,
			});
			expect(readFileSync(file, "utf8")).toBe(before);
			expect(out.changed).toEqual([
				{
					name: "effected.@fix/bumped",
					catalog: "effected",
					pkg: "@fix/bumped",
					from: "^0.2.0",
					to: "^0.3.0",
					source: "workspace",
				},
			]);
		}).pipe(provideNodeFs),
	);

	it.effect("reports no change when the entry already matches the workspace next version", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(config("^0.3.0", "^0.3.0"));
			const before = readFileSync(file, "utf8");
			const out = yield* runUpgrade({
				file,
				resolver: registry,
				workspaceResolver: makeWorkspaceResolver(FIXTURE),
				owns: "workspace",
				dryRun: true,
			});
			expect(readFileSync(file, "utf8")).toBe(before);
			expect(out.changed).toEqual([]);
		}).pipe(provideNodeFs),
	);
});

describe("checkOutcome", () => {
	it("exits 1 and lists the drifted packages annotated with their version source", () => {
		// PIN: in a mixed catalog a human reading the gate's output must see which
		// rows track the workspace and which track the registry.
		const out = checkOutcome([
			{ name: "effected.@fix/bumped", catalog: "effected", pkg: "@fix/bumped", from: "^0.2.0", source: "workspace" },
			{ name: "silk.typescript", catalog: "silk", pkg: "typescript", from: "^5.9.0", source: "npm" },
		]);
		expect(out.exitCode).toBe(1);
		expect(plainText(out.doc)).toContain("  effected.@fix/bumped  (workspace)");
		expect(plainText(out.doc)).toContain("  silk.typescript  (npm)");
	});

	it("exits 0 when nothing drifted", () => {
		const out = checkOutcome([]);
		expect(out.exitCode).toBe(0);
	});

	it("never labels a drift result as a resolution error", () => {
		const out = checkOutcome([
			{ name: "effected.@fix/bumped", catalog: "effected", pkg: "@fix/bumped", from: "^0.2.0", source: "workspace" },
		]);
		expect(plainText(out.doc)).toContain("Catalog drift detected");
		expect(plainText(out.doc)).not.toContain("resolution error");
	});
});

describe("CheckFailedError", () => {
	// PIN: --check exits non-zero on drift AND on resolution/peer failures, and
	// the consuming gate treats any non-zero as "drifted". The OUTPUT must name
	// the failure family so a human reading the CI log is not lied to.
	it("reports the failure as a resolution error, never as drift", () => {
		const error = new CheckFailedError({
			message: "Could not resolve 1 package(s) from the registry:\n  @fix/typo",
		});
		const report = plainText(error[CliDoc]());
		expect(report).toContain("resolution error, not drift");
		expect(report).toContain("    @fix/typo");
		expect(report).not.toContain("Catalog drift detected");
	});

	it("carries no exit-code marker, so it exits with --check's 1 like drift", () => {
		const error = new CheckFailedError({ message: "boom" });
		expect(Runtime.errorExitCode in error).toBe(false);
	});
});
