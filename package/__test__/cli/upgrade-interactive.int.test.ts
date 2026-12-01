import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { ReleaseAgeGate } from "@effected/pnpm";
import { Effect, Option } from "effect";
import {
	applyInteropAndDecisions,
	countChangedDecisions,
	resolveGatedVersions,
	resolveTargetFile,
	runUpgrade,
} from "../../src/cli/commands/upgrade.js";
import { WorkingDirectory } from "../../src/cli/cwd.js";
import { discoverCatalogEntries } from "../../src/cli/discover.js";
import { buildEdits } from "../../src/cli/edits.js";
import type { GroupMember } from "../../src/cli/interop.js";
import { buildInteropEdits, runInterop } from "../../src/cli/interop.js";
import { summaryDoc } from "../../src/cli/summary.js";
import { validateEdits } from "../../src/cli/validate.js";
import { buildWalkItems } from "../../src/cli/walk-plan.js";
import type { Decision } from "../../src/cli/walk-types.js";
import { plainText } from "./utils/doc.js";
import { provideNodeFs } from "./utils/fs.js";
import { makeStubResolver } from "./utils/stub-resolver.js";
import { writeTmpConfig } from "./utils/tmp-config.js";

const SOURCE = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { silk: { packages: {
  typescript: "^5.9.0",
  vitest: { dependency: "^4.0.0", peer: { value: "^4.0.0", strategy: "lock-minor" } },
 } } },
});
`;

const DRIFT_SOURCE = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { silk: { packages: {
  vitest: { dependency: "^4.2.3", peer: { value: "^4.1.0", strategy: "lock-minor" } },
 } } },
});
`;

const resolver = makeStubResolver({
	versions: { typescript: ["5.9.0", "5.9.3", "7.1.0"], vitest: ["4.0.0", "4.2.3"] },
});

const driftResolver = makeStubResolver({ versions: { vitest: ["4.2.3"] } });

const ZERO_GATE = ReleaseAgeGate.combine();

describe("interactive apply (headless)", () => {
	it.effect("applies chosen decisions to the file, range + recomputed peer", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(SOURCE);
			const result = yield* Effect.gen(function* () {
				const source = readFileSync(file, "utf8");
				const { entries } = discoverCatalogEntries(source, file);
				const { gated: versions } = yield* resolveGatedVersions(entries, resolver, ZERO_GATE, Date.now());
				const items = yield* buildWalkItems(entries, versions);
				// Simulate: choose the in-range candidate for every actionable item.
				const decisions: Decision[] = items
					.filter((i) => !i.upToDate)
					.map((i) => ({ item: i, chosen: i.candidates.find((c) => c.kind === "in-range")! }));
				yield* applyInteropAndDecisions(file, source, buildEdits(decisions), []);
				return countChangedDecisions(decisions);
			});
			const out = readFileSync(file, "utf8");
			expect(out).toContain('typescript: "^5.9.3"');
			expect(out).toContain('dependency: "^4.2.3"');
			expect(out).toContain('peer: { value: "^4.2.0"');
			expect(result).toBe(2);
		}).pipe(provideNodeFs),
	);

	it.effect("rewrites an object peer's value alone when its dependency moves", () =>
		Effect.gen(function* () {
			const SOURCE = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { silk: { packages: {
  typescript: { dependency: "^5.9.0", peer: { value: "^5.8.0", strategy: "lock-minor" } },
 } } },
});
`;
			const file = writeTmpConfig(SOURCE);
			const resolver = makeStubResolver({ versions: { typescript: ["5.9.0", "5.9.3"] } });
			const out = yield* Effect.gen(function* () {
				const source = readFileSync(file, "utf8");
				const { entries } = discoverCatalogEntries(source, file);
				const { gated: versions } = yield* resolveGatedVersions(entries, resolver, ZERO_GATE, Date.now());
				const items = yield* buildWalkItems(entries, versions);
				const decisions: Decision[] = items
					.filter((i) => !i.upToDate)
					.map((i) => ({ item: i, chosen: i.candidates.find((c) => c.kind === "in-range") ?? i.candidates[0] }));
				yield* applyInteropAndDecisions(file, source, buildEdits(decisions), []);
				return countChangedDecisions(decisions);
			});
			const result = readFileSync(file, "utf8");
			// peer from in-range candidate: lock-minor(5.9.3) → ^5.9.0, its strategy kept in place
			expect(result).toContain(
				'typescript: { dependency: "^5.9.3", peer: { value: "^5.9.0", strategy: "lock-minor" } }',
			);
			expect(out).toBeGreaterThanOrEqual(1);
		}).pipe(provideNodeFs),
	);

	it.effect("resyncs drifted peer even when range is already at newest version", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(DRIFT_SOURCE);
			const result = yield* Effect.gen(function* () {
				const source = readFileSync(file, "utf8");
				const { entries } = discoverCatalogEntries(source, file);
				const { gated: versions } = yield* resolveGatedVersions(entries, driftResolver, ZERO_GATE, Date.now());
				const items = yield* buildWalkItems(entries, versions);
				// Drifted item must be actionable (not up-to-date) despite being newest.
				const vitestItem = items.find((i) => i.entry.pkg === "vitest")!;
				expect(vitestItem.upToDate).toBe(false);
				// Simulate: keep the range (only candidate available), let drift resync run.
				const decisions: Decision[] = items
					.filter((i) => !i.upToDate)
					.map((i) => ({ item: i, chosen: i.candidates.find((c) => c.kind === "keep")! }));
				yield* applyInteropAndDecisions(file, source, buildEdits(decisions), []);
				return countChangedDecisions(decisions);
			});
			const out = readFileSync(file, "utf8");
			// Range must be unchanged.
			expect(out).toContain('dependency: "^4.2.3"');
			// Peer must be resynced to lock-minor of 4.2.3.
			expect(out).toContain('peer: { value: "^4.2.0"');
			// countChangedDecisions must count the resync as a change.
			expect(result).toBe(1);
		}).pipe(provideNodeFs),
	);
});

describe("runUpgrade --yes path", () => {
	it.effect("resyncs a drifted existing peer under --yes when already at newest", () =>
		Effect.gen(function* () {
			const SOURCE = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
	name: "@test/cfg",
	catalogs: { silk: { packages: {
		vitest: { dependency: "^4.2.3", peer: { value: "^4.1.0", strategy: "lock-minor" } },
	} } },
});
`;
			const file = writeTmpConfig(SOURCE);
			const resolver = makeStubResolver({ versions: { vitest: ["4.2.3"] } }); // already newest, no upgrade
			const result = yield* runUpgrade({ file, resolver });
			const out = readFileSync(file, "utf8");
			expect(out).toContain('dependency: "^4.2.3"'); // range unchanged
			expect(out).toContain('peer: { value: "^4.2.0"'); // drifted peer ^4.1.0 resynced to lock-minor of 4.2.3
			expect(result.updated).toBe(1);
		}).pipe(provideNodeFs),
	);

	it.effect("skips a peer with no string literal under --yes, writing nothing", () =>
		Effect.gen(function* () {
			const SOURCE = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
const V = "^4.0.0";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { silk: { packages: {
  typescript: { dependency: "^5.9.0", peer: { value: \`^5.9.0\`, strategy: "lock-minor" } },
  vitest: { dependency: "^4.0.0", peer: { value: V, strategy: "lock-minor" } },
 } } },
});
`;
			const file = writeTmpConfig(SOURCE);
			const resolver = makeStubResolver({ versions: { typescript: ["5.9.0", "5.9.3"], vitest: ["4.0.0", "4.2.3"] } });
			const result = yield* runUpgrade({ file, resolver });
			// A rewrite would need the peer's literal; without one, nothing is inserted beside it.
			expect(readFileSync(file, "utf8")).toBe(SOURCE);
			expect(result.updated).toBe(0);
			expect(result.skipped).toEqual(["silk.typescript", "silk.vitest"]);
		}).pipe(provideNodeFs),
	);

	it.effect("skips an entry still written in the old shape under --yes, writing nothing", () =>
		Effect.gen(function* () {
			const SOURCE = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { silk: { packages: {
  typescript: { range: "^5.9.0", strategy: "lock-minor" },
 } } },
});
`;
			const file = writeTmpConfig(SOURCE);
			const resolver = makeStubResolver({ versions: { typescript: ["5.9.0", "5.9.3"] } });
			const result = yield* runUpgrade({ file, resolver });
			// The build refuses `range` and a top-level `strategy`; upgrade never reads them.
			expect(readFileSync(file, "utf8")).toBe(SOURCE);
			expect(result.updated).toBe(0);
			expect(result.skipped).toEqual(["silk.typescript"]);
		}).pipe(provideNodeFs),
	);
});

describe("interactive apply (rejected edits)", () => {
	// left-pad's exact-pinned lock-minor peer derives to "3.4.0", never published.
	// typescript's bump is perfectly good. Interactively the bad edit is DROPPED and
	// REPORTED — it must not block the good one (unlike --yes, which fails hard).
	const SOURCE = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { silk: { packages: {
  typescript: "^5.9.0",
  "left-pad": { dependency: "3.4.1", peer: { value: "3.4.1", strategy: "lock-minor" } },
 } } },
});
`;

	it.effect("drops a rejected edit, applies the rest, and reports it in the summary", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(SOURCE);
			const rejectResolver = makeStubResolver({
				versions: { typescript: ["5.9.0", "5.9.3"], "left-pad": ["3.4.1"] },
			});

			const summary = yield* Effect.gen(function* () {
				const source = readFileSync(file, "utf8");
				const { entries } = discoverCatalogEntries(source, file);
				const versions = yield* resolveGatedVersions(entries, rejectResolver, ZERO_GATE, Date.now());
				const items = yield* buildWalkItems(entries, versions.gated);
				// The walk: take every actionable item (typescript bumps, left-pad resyncs).
				const decisions: Decision[] = items.map((i) => ({
					item: i,
					chosen: i.candidates.find((c) => c.kind === "in-range") ?? i.candidates.find((c) => c.kind === "keep")!,
				}));
				const { accepted, rejected } = yield* validateEdits(buildEdits(decisions), versions.raw);
				yield* applyInteropAndDecisions(file, source, accepted, []);
				return plainText(summaryDoc(decisions, undefined, rejected));
			});

			const out = readFileSync(file, "utf8");
			expect(out).toContain('typescript: "^5.9.3"'); // the good bump still landed
			expect(out).toContain('peer: { value: "3.4.1"'); // the unsatisfiable "3.4.0" was NOT written
			expect(summary).toContain("Rejected");
			expect(summary).toContain("no published version of left-pad satisfies 3.4.0");
		}).pipe(provideNodeFs),
	);
});

describe("interactive apply (atomic per-package rejection)", () => {
	// left-pad is exact-pinned with no in-range candidate distinct from "keep", so
	// planEntry offers only a "latest" bump to 3.4.2 — accepting it produces BOTH a
	// range edit (3.4.1 -> 3.4.2, satisfiable) and a recomputed lock-minor peer edit
	// (floors to 3.4.0, never published, unsatisfiable). The two edits share one
	// package and must be accepted or rejected together.
	const PAIR_SOURCE = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { silk: { packages: {
  typescript: "^5.9.0",
  "left-pad": { dependency: "3.4.1", peer: { value: "3.4.1", strategy: "lock-minor" } },
  vitest: { dependency: "^4.0.0", peer: { value: "^4.0.0", strategy: "lock-minor" } },
 } } },
});
`;
	const pairResolver = makeStubResolver({
		versions: {
			typescript: ["5.9.0", "5.9.3"],
			"left-pad": ["3.4.1", "3.4.2"],
			vitest: ["4.0.0", "4.2.3"],
		},
	});

	/** Drive discover -> plan -> pick every actionable candidate -> validate, without writing. */
	const planAndValidate = (file: string) =>
		Effect.gen(function* () {
			const source = readFileSync(file, "utf8");
			const { entries } = discoverCatalogEntries(source, file);
			const versions = yield* resolveGatedVersions(entries, pairResolver, ZERO_GATE, Date.now());
			const items = yield* buildWalkItems(entries, versions.gated);
			const decisions: Decision[] = items
				.filter((i) => !i.upToDate)
				.map((i) => ({
					item: i,
					chosen:
						i.candidates.find((c) => c.kind === "in-range") ??
						i.candidates.find((c) => c.kind === "latest") ??
						i.candidates.find((c) => c.kind === "keep")!,
				}));
			const { accepted, rejected } = yield* validateEdits(buildEdits(decisions), versions.raw);
			return { source, accepted, rejected };
		});

	it.effect("drops a satisfiable range edit alongside its paired unsatisfiable peer edit — writes NEITHER", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(PAIR_SOURCE);
			const { source, accepted, rejected } = yield* planAndValidate(file);

			// Both of left-pad's edits are rejected, none accepted for it.
			expect(accepted.some((e) => e.pkg === "left-pad")).toBe(false);
			const leftPadRejected = rejected.filter((r) => r.pkg === "left-pad");
			expect(leftPadRejected).toHaveLength(2);
			expect(leftPadRejected.map((r) => r.kind).sort()).toEqual(["peer", "range"]);

			yield* applyInteropAndDecisions(file, source, accepted, []);
			const out = readFileSync(file, "utf8");
			// left-pad's range AND peer are byte-identical to the source — a half-written
			// package (new range, stale peer) is exactly the bug this test guards against.
			expect(out).toContain('"left-pad": { dependency: "3.4.1", peer: { value: "3.4.1", strategy: "lock-minor" } }');
		}).pipe(provideNodeFs),
	);

	it.effect("does not let left-pad's rejection block either of the two good packages in the same run", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(PAIR_SOURCE);
			const { source, accepted } = yield* planAndValidate(file);

			yield* applyInteropAndDecisions(file, source, accepted, []);
			const out = readFileSync(file, "utf8");
			expect(out).toContain('typescript: "^5.9.3"'); // simple package: fully applied
			expect(out).toContain('dependency: "^4.2.3"'); // vitest: range + peer both applied
			expect(out).toContain('peer: { value: "^4.2.0"');
			expect(out).toContain('"left-pad": { dependency: "3.4.1", peer: { value: "3.4.1", strategy: "lock-minor" } }'); // untouched
		}).pipe(provideNodeFs),
	);
});

describe("dry run", () => {
	// --dry-run runs the IDENTICAL flow and skips only the write. The command
	// expresses that as `if (!dryRun) applyInteropAndDecisions(...)`, so the
	// guarantee under test is: the very edits an apply would have written leave
	// the file byte-identical when the write is skipped.
	it.effect("computes real edits but leaves the file byte-identical when the write is skipped", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(SOURCE);
			const before = readFileSync(file, "utf8");

			const { accepted } = yield* Effect.gen(function* () {
				const source = readFileSync(file, "utf8");
				const { entries } = discoverCatalogEntries(source, file);
				const { gated, raw } = yield* resolveGatedVersions(entries, resolver, ZERO_GATE, Date.now());
				const items = yield* buildWalkItems(entries, gated);
				const decisions: Decision[] = items
					.filter((i) => !i.upToDate)
					.map((i) => ({ item: i, chosen: i.candidates.find((c) => c.kind === "in-range")! }));
				return yield* validateEdits(buildEdits(decisions), raw);
			});

			// The run produced real, applicable edits — this is not a vacuous no-op.
			expect(accepted.length).toBeGreaterThan(0);
			expect(accepted.some((e) => e.value === "^5.9.3")).toBe(true);

			// ...and skipping the write (what --dry-run does) leaves the source untouched.
			expect(readFileSync(file, "utf8")).toBe(before);
		}),
	);
});

describe("interactive interop apply (headless)", () => {
	const INTEROP_SOURCE = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({ name: "@test/cfg", catalogs: { effect: { packages: {
 effect: { dependency: "^3.17.0", peer: { value: "^3.17.0", strategy: "interop" } },
 "@effect/cli": { dependency: "^0.71.0", peer: { value: "^0.71.0", strategy: "interop" } },
} } } });
`;

	it.effect("holds back a dependent the user picked above the group, then materializes caret peers", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(INTEROP_SOURCE);
			const interopResolver = makeStubResolver({
				versions: { effect: ["3.17.0"], "@effect/cli": ["0.70.0", "0.71.0"] },
				peerDependencies: {
					effect: { "3.17.0": {} },
					// cli@0.71 needs effect ^3.18 (unavailable) → must drop to 0.70, which needs effect ^3.16
					"@effect/cli": { "0.70.0": { effect: "^3.16.0" }, "0.71.0": { effect: "^3.18.0" } },
				},
			});

			yield* Effect.gen(function* () {
				const source = readFileSync(file, "utf8");
				const { entries } = discoverCatalogEntries(source, file);
				const { gated: versions } = yield* resolveGatedVersions(entries, interopResolver, ZERO_GATE, Date.now());
				const items = yield* buildWalkItems(entries, versions);

				// Simulate the user's walk: keep each interop entry at its current
				// (newest) range — effect@3.17.0 and @effect/cli@0.71.0.
				const decisions: Decision[] = items.map((i) => ({
					item: i,
					chosen: i.candidates.find((c) => c.kind === "in-range") ?? i.candidates.find((c) => c.kind === "keep")!,
				}));

				// Build the group exactly as the command does: ceiling = the user's pick.
				const group = entries.filter((e) => e.strategy === "interop");
				const members: GroupMember[] = group.map((e) => ({
					pkg: e.pkg,
					ceiling: decisions.find((d) => d.item.entry.pkg === e.pkg)!.chosen.version,
					candidates: versions.get(e.pkg) ?? [],
				}));

				const result = yield* runInterop(members, interopResolver);
				// The dependent the user picked too high is held back at its resolved version.
				expect(result.resolved.get("@effect/cli")).toBe("0.70.0");
				const interopEdits = buildInteropEdits(group, result);
				// Non-interop decisions are empty here; interop edits carry the change.
				yield* applyInteropAndDecisions(file, source, [], interopEdits);
			});

			const out = readFileSync(file, "utf8");
			expect(out).toContain('effect: { dependency: "^3.17.0"'); // anchor unchanged
			expect(out).toContain('"@effect/cli": { dependency: "^0.70.0"'); // dependent held back
			expect(out).toContain('peer: { value: "^3.16.0"'); // effect peer floor from cli@0.70
			expect(out).toContain('peer: { value: "^0.70.0"'); // cli peer floor (its own resolved version)
		}).pipe(provideNodeFs),
	);

	it.effect("combines non-interop decision edits with interop edits without overlap", () =>
		Effect.gen(function* () {
			const MIXED_SOURCE = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({ name: "@test/cfg", catalogs: {
 silk: { packages: { typescript: "^5.9.0" } },
 effect: { packages: {
  effect: { dependency: "^3.17.0", peer: { value: "^3.17.0", strategy: "interop" } },
  "@effect/cli": { dependency: "^0.71.0", peer: { value: "^0.71.0", strategy: "interop" } },
 } },
} });
`;
			const file = writeTmpConfig(MIXED_SOURCE);
			const mixedResolver = makeStubResolver({
				versions: { typescript: ["5.9.0", "5.9.3"], effect: ["3.17.0"], "@effect/cli": ["0.70.0", "0.71.0"] },
				peerDependencies: {
					effect: { "3.17.0": {} },
					"@effect/cli": { "0.70.0": { effect: "^3.16.0" }, "0.71.0": { effect: "^3.18.0" } },
				},
			});

			yield* Effect.gen(function* () {
				const source = readFileSync(file, "utf8");
				const { entries } = discoverCatalogEntries(source, file);
				const { gated: versions } = yield* resolveGatedVersions(entries, mixedResolver, ZERO_GATE, Date.now());
				const items = yield* buildWalkItems(entries, versions);
				const decisions: Decision[] = items.map((i) => ({
					item: i,
					chosen: i.candidates.find((c) => c.kind === "in-range") ?? i.candidates.find((c) => c.kind === "keep")!,
				}));
				const nonInteropDecisions = decisions.filter((d) => d.item.entry.strategy !== "interop");
				const group = entries.filter((e) => e.strategy === "interop");
				const members: GroupMember[] = group.map((e) => ({
					pkg: e.pkg,
					ceiling: decisions.find((d) => d.item.entry.pkg === e.pkg)!.chosen.version,
					candidates: versions.get(e.pkg) ?? [],
				}));
				const result = yield* runInterop(members, mixedResolver);
				const interopEdits = buildInteropEdits(group, result);
				yield* applyInteropAndDecisions(file, source, buildEdits(nonInteropDecisions), interopEdits);
			});

			const out = readFileSync(file, "utf8");
			expect(out).toContain('typescript: "^5.9.3"'); // non-interop in-range bump applied
			expect(out).toContain('"@effect/cli": { dependency: "^0.70.0"'); // interop downgrade applied
			expect(out).toContain('peer: { value: "^3.16.0"');
		}).pipe(provideNodeFs),
	);
});

describe("interop reconcile across ceilings (headless)", () => {
	// effect anchor + two dependents. cli@0.71 needs a higher effect than the user
	// initially picks; platform is always satisfied.
	const loopResolver = makeStubResolver({
		peerDependencies: {
			effect: { "3.17.0": {}, "3.18.0": {} },
			"@effect/cli": { "0.70.0": { effect: "^3.16.0" }, "0.71.0": { effect: "^3.18.0" } },
			"@effect/platform": { "0.90.0": { effect: "^3.17.0" } },
		},
	});

	it.effect("raising the anchor lets the dependent stay high", () =>
		Effect.gen(function* () {
			yield* Effect.gen(function* () {
				// Round 1: user picks effect low (3.17.0); cli@0.71 must drop to 0.70.
				const members1: GroupMember[] = [
					{ pkg: "effect", ceiling: "3.17.0", candidates: ["3.17.0", "3.18.0"] },
					{ pkg: "@effect/cli", ceiling: "0.71.0", candidates: ["0.70.0", "0.71.0"] },
					{ pkg: "@effect/platform", ceiling: "0.90.0", candidates: ["0.90.0"] },
				];
				const result1 = yield* runInterop(members1, loopResolver);
				expect(result1.resolved.get("@effect/cli")).toBe("0.70.0"); // dependent downgraded
				expect(result1.conflicts).toEqual([]);

				// Round 2: simulate the user RAISING the anchor to 3.18.0 and keeping cli high.
				const members2: GroupMember[] = [
					{ pkg: "effect", ceiling: "3.18.0", candidates: ["3.17.0", "3.18.0"] },
					{ pkg: "@effect/cli", ceiling: "0.71.0", candidates: ["0.70.0", "0.71.0"] },
					{ pkg: "@effect/platform", ceiling: "0.90.0", candidates: ["0.90.0"] },
				];
				const result2 = yield* runInterop(members2, loopResolver);
				expect(result2.resolved.get("@effect/cli")).toBe("0.71.0"); // dependent stays high
				expect(result2.conflicts).toEqual([]);
			});
		}),
	);

	it.effect("reports a true conflict at the ceiling when no downgrade satisfies it", () =>
		Effect.gen(function* () {
			const conflictResolver = makeStubResolver({
				peerDependencies: {
					effect: { "3.16.0": {} },
					"@effect/cli": { "0.71.0": { effect: "^3.18.0" } }, // unsatisfiable at effect 3.16
				},
			});
			yield* Effect.gen(function* () {
				const members: GroupMember[] = [
					{ pkg: "effect", ceiling: "3.16.0", candidates: ["3.16.0"] },
					{ pkg: "@effect/cli", ceiling: "0.71.0", candidates: ["0.71.0"] },
				];
				const result = yield* runInterop(members, conflictResolver);
				expect(result.conflicts.map((c) => c.pkg)).toEqual(["@effect/cli"]);
				// The conflicted member is left at its ceiling, never silently moved.
				expect(result.resolved.get("@effect/cli")).toBe("0.71.0");
			});
		}),
	);
});

describe("resolveTargetFile autodetect", () => {
	it.effect("autodetects the single config file when no path is given", () =>
		Effect.gen(function* () {
			const dir = mkdtempSync(join(tmpdir(), "rpc-auto-"));
			writeFileSync(
				join(dir, "savvy.build.ts"),
				`import { PnpmConfigPlugin } from "rolldown-pnpm-config";\nexport const p = PnpmConfigPlugin({ name: "@test/cfg", catalogs: { silk: { packages: { typescript: "^5.9.0" } } } });\n`,
				"utf8",
			);
			// The working directory is injected (main.ts reads process.cwd() once), so
			// the test never has to chdir the whole process.
			const file = yield* resolveTargetFile(Option.none()).pipe(Effect.provideService(WorkingDirectory, dir));
			expect(file.endsWith("savvy.build.ts")).toBe(true);
		}).pipe(provideNodeFs),
	);
});
