import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@effect/vitest";
import { CliUiTest } from "@effected/cli-kit/ui/testing";
import { ReleaseAgeGate } from "@effected/pnpm";
import { Effect, Exit } from "effect";
import {
	UpgradeUsageError,
	checkOutcome,
	readCatalogSource,
	resolveForWalk,
	runUpgrade,
	walkInteropEdits,
} from "../../src/cli/commands/upgrade.js";
import { EXIT_CODES } from "../../src/cli/exit-codes.js";
import { makeWorkspaceResolver } from "../../src/cli/workspace-resolve.js";
import { plainText } from "./utils/doc.js";
import { provideNodeFs } from "./utils/fs.js";
import { failureOf, runUpgradeCommand } from "./utils/run-upgrade.js";
import { makeStubResolver, stubResolverLayer } from "./utils/stub-resolver.js";
import { writeTmpConfig } from "./utils/tmp-config.js";

const FIXTURE = fileURLToPath(new URL("./fixtures/workspace-next/", import.meta.url));

// One catalog holding a locked family (two exact members at different
// versions), a plain npm entry and a workspace entry sync owns.
const config = (ts: string) => `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: {
  fx: {
   packages: {
    effect: "4.1.7",
    "@effect/platform-node": "4.1.5",
    typescript: "${ts}",
    "@fix/bumped": { dependency: "^0.2.0", source: "workspace" },
   },
   families: [{ name: "effect", members: ["effect", "@effect/*"] }],
  },
 },
});
`;

const versions = {
	// A newer prerelease and a newer major sit beside the member's own latest:
	// a stable member moves to 4.1.9, never to the beta or across to 5.
	effect: ["4.1.7", "4.1.9", "4.2.0-beta.1", "5.0.0"],
	"@effect/platform-node": ["4.1.5", "4.1.8"],
	typescript: ["5.9.0", "5.9.3"],
	// Were the workspace entry read from the registry, this would move it.
	"@fix/bumped": ["0.2.0", "0.2.5"],
};
const resolver = makeStubResolver({ versions });
const workspaceResolver = makeWorkspaceResolver(FIXTURE);

describe("runUpgrade owns npm entries by default", () => {
	it.effect("--yes skips workspace entries", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(config("^5.9.0"));
			yield* runUpgrade({ file, resolver, workspaceResolver });
			const written = readFileSync(file, "utf8");
			expect(written).toContain('typescript: "^5.9.3"');
			expect(written).toContain('"@fix/bumped": { dependency: "^0.2.0", source: "workspace" }');
		}).pipe(provideNodeFs),
	);

	it.effect("--check does not report them", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(config("^5.9.3"));
			const out = yield* runUpgrade({ file, resolver, workspaceResolver, dryRun: true });
			expect(out.changed).toEqual([]);
		}).pipe(provideNodeFs),
	);

	it.effect("runUpgrade with owns: workspace moves only workspace entries", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(config("^5.9.0"));
			const out = yield* runUpgrade({ file, resolver, workspaceResolver, owns: "workspace" });
			const written = readFileSync(file, "utf8");
			expect(written).toContain('"@fix/bumped": { dependency: "^0.3.0", source: "workspace" }');
			expect(written).toContain('typescript: "^5.9.0"');
			expect(written).toContain('effect: "4.1.7"');
			expect(out.changed.map((r) => r.pkg)).toEqual(["@fix/bumped"]);
			expect(out.locked).toEqual([]);
		}).pipe(provideNodeFs),
	);
});

describe("locked families", () => {
	it.effect("--yes skips family members", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(config("^5.9.0"));
			const out = yield* runUpgrade({ file, resolver, workspaceResolver });
			const written = readFileSync(file, "utf8");
			expect(written).toContain('effect: "4.1.7"');
			expect(written).toContain('"@effect/platform-node": "4.1.5"');
			expect(out.changed.map((r) => r.pkg)).toEqual(["typescript"]);
		}).pipe(provideNodeFs),
	);

	it.effect("--check reports a newer member as informational and exits 0", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(config("^5.9.3"));
			const out = yield* runUpgrade({ file, resolver, workspaceResolver, dryRun: true });
			expect(out.changed).toEqual([]);
			expect(out.locked.map((r) => [r.pkg, r.to, r.family])).toEqual([
				["effect", "4.1.9", "effect"],
				["@effect/platform-node", "4.1.8", "effect"],
			]);
			const outcome = checkOutcome(out.changed, out.locked);
			expect(outcome.exitCode).toBe(0);
			const text = plainText(outcome.doc);
			expect(text).toContain("Catalogs are in sync.");
			expect(text).toContain("fx.effect");
			expect(text).toContain("--family effect");
		}).pipe(provideNodeFs),
	);

	it.effect("--family effect moves each member to its own latest", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(config("^5.9.3"));
			const out = yield* runUpgrade({ file, resolver, workspaceResolver, families: ["effect"] });
			const written = readFileSync(file, "utf8");
			// Each member by the existing tier rules: never a prerelease for a
			// stable member, never a major unattended.
			expect(written).toContain('effect: "4.1.9"');
			expect(written).toContain('"@effect/platform-node": "4.1.8"');
			expect(written).not.toContain("4.2.0-beta.1");
			expect(written).not.toContain('"5.0.0"');
			expect(out.changed.map((r) => [r.pkg, r.to])).toEqual([
				["effect", "4.1.9"],
				["@effect/platform-node", "4.1.8"],
			]);
			expect(out.locked).toEqual([]);
		}).pipe(provideNodeFs),
	);
});

const session = CliUiTest.session({ color: "none", interactive: false });
const layer = stubResolverLayer({ versions });

describe("upgrade --family", () => {
	it.effect("--family with an unknown name exits 64", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(config("^5.9.0"));
			const s = yield* session;
			const exit = yield* runUpgradeCommand(s, layer, ["--yes", "--family", "efect", file]);
			expect(Exit.isFailure(exit)).toBe(true);
			const failure = failureOf(exit);
			expect(failure).toBeInstanceOf(UpgradeUsageError);
			expect(EXIT_CODES[(failure as UpgradeUsageError)._tag]).toBe(64);
			expect((failure as UpgradeUsageError).message).toContain('"efect"');
			expect((failure as UpgradeUsageError).message).toContain("declared: effect");
			// A usage error writes nothing.
			expect(readFileSync(file, "utf8")).toContain('typescript: "^5.9.0"');
		}),
	);

	it.effect("--yes --family effect writes the members", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(config("^5.9.3"));
			const s = yield* session;
			const exit = yield* runUpgradeCommand(s, layer, ["--yes", "--family", "effect", file]);
			expect(Exit.isSuccess(exit)).toBe(true);
			expect(readFileSync(file, "utf8")).toContain('effect: "4.1.9"');
		}),
	);

	it.effect("--check --format json lists locked members apart from drift and stays in sync", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(config("^5.9.3"));
			const s = yield* session;
			const exit = yield* runUpgradeCommand(s, layer, ["--check", "--format", "json", file]);
			expect(Exit.isSuccess(exit)).toBe(true);
			const doc = JSON.parse((yield* s.stdout).trim());
			expect(doc.inSync).toBe(true);
			expect(doc.drift).toEqual([]);
			expect(doc.locked.map((r: { pkg: string; family: string }) => [r.pkg, r.family])).toEqual([
				["effect", "effect"],
				["@effect/platform-node", "effect"],
			]);
		}),
	);
});

// An interop catalog: `effect` is a locked exact member, and @effect/vitest
// 4.1.5 peers on effect ^4.1.9, so it is only installable once effect moves.
const INTEROP = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: {
  fx: {
   packages: {
    effect: { dependency: "4.1.7", peer: { value: "^4.1.7", strategy: "interop" } },
    "@effect/vitest": { dependency: "^4.1.0", peer: { value: "^4.1.0", strategy: "interop" } },
   },
   families: [{ name: "effect", members: ["effect"] }],
  },
 },
});
`;
const interopResolver = makeStubResolver({
	versions: { effect: ["4.1.7", "4.1.9"], "@effect/vitest": ["4.1.0", "4.1.5"] },
	peerDependencies: { "@effect/vitest": { "4.1.5": { effect: "^4.1.9" } } },
});

describe("interop groups with a locked member", () => {
	it.effect("control: with the family locked, a dependent is held to what the locked member satisfies", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(INTEROP);
			const out = yield* runUpgrade({ file, resolver: interopResolver });
			const written = readFileSync(file, "utf8");
			expect(written).toContain('effect: { dependency: "4.1.7", peer: { value: "^4.1.7"');
			expect(written).toContain('"@effect/vitest": { dependency: "^4.1.0"');
			expect(out.changed.map((r) => r.pkg)).not.toContain("effect");
			expect(out.locked.map((r) => [r.pkg, r.to])).toEqual([["effect", "4.1.9"]]);
		}).pipe(provideNodeFs),
	);

	it.effect(
		"--family moves the locked interop member to the version its report advertised, and the dependent with it",
		() =>
			Effect.gen(function* () {
				const file = writeTmpConfig(INTEROP);
				const out = yield* runUpgrade({ file, resolver: interopResolver, families: ["effect"] });
				const written = readFileSync(file, "utf8");
				expect(written).toContain('effect: { dependency: "4.1.9"');
				expect(written).toContain('"@effect/vitest": { dependency: "^4.1.5"');
				expect(out.conflicts).toEqual([]);
				expect(out.locked).toEqual([]);
			}).pipe(provideNodeFs),
	);
});

// `@fix/bumped` is a workspace interop entry upgrade never moves; `peerdep`
// 1.1.0 peers on `@fix/bumped` ^0.3.0, which its current 0.2.0 does not satisfy.
const WORKSPACE_INTEROP = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: {
  fx: {
   packages: {
    "@fix/bumped": { dependency: "^0.2.0", peer: { value: "^0.2.0", strategy: "interop" }, source: "workspace" },
    peerdep: { dependency: "^1.0.0", peer: { value: "^1.0.0", strategy: "interop" } },
   },
  },
 },
});
`;
const workspaceInteropResolver = makeStubResolver({
	versions: { peerdep: ["1.0.0", "1.1.0"], "@fix/bumped": ["0.2.0", "0.3.0"] },
	peerDependencies: { peerdep: { "1.1.0": { "@fix/bumped": "^0.3.0" } } },
});

describe("interop groups with an entry the run does not own", () => {
	it.effect("upgrade holds an npm entry to what the workspace interop peer it never moves satisfies", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(WORKSPACE_INTEROP);
			const out = yield* runUpgrade({ file, resolver: workspaceInteropResolver, workspaceResolver });
			const written = readFileSync(file, "utf8");
			expect(written).toContain('peerdep: { dependency: "^1.0.0"');
			expect(written).toContain('"@fix/bumped": { dependency: "^0.2.0", peer: { value: "^0.2.0"');
			expect(out.changed.map((r) => r.pkg)).not.toContain("@fix/bumped");
		}).pipe(provideNodeFs),
	);

	it.effect(
		"the interactive walk keeps the workspace entry in the group: an npm pick it cannot satisfy is a conflict",
		() =>
			Effect.gen(function* () {
				const file = writeTmpConfig(WORKSPACE_INTEROP);
				const { entries } = yield* readCatalogSource(file);
				const walk = yield* resolveForWalk(
					entries,
					workspaceInteropResolver,
					ReleaseAgeGate.combine(),
					() => Effect.void,
				);
				expect(walk.interopModels.get("fx")?.members.has("@fix/bumped")).toBe(true);
				const item = walk.items.find((i) => i.entry.pkg === "peerdep");
				const chosen = item?.candidates.find((c) => c.version === "1.1.0");
				if (item === undefined || chosen === undefined) return yield* Effect.die("no peerdep 1.1.0 candidate");
				const out = walkInteropEdits(walk.interopByCatalog, walk.interopModels, [{ item, chosen }], walk.pinned);
				expect(out.conflicts).toEqual([{ pkg: "peerdep", ceiling: "1.1.0", blockedBy: "@fix/bumped ^0.3.0" }]);
				// The pinned workspace entry is read in, never written or counted.
				const bumped = entries.find((e) => e.pkg === "@fix/bumped");
				const bumpedSpans = [bumped?.rangeSpan[0], bumped?.peer?.span[0]];
				expect(bumpedSpans.every((at) => at !== undefined)).toBe(true);
				expect(out.edits.filter((e) => bumpedSpans.includes(e.span[0]))).toEqual([]);
				expect(out.edits.length).toBeGreaterThan(0);
				expect(out.changed).toBe(1);
			}).pipe(provideNodeFs),
	);
});

describe("--family stays within the breaking line", () => {
	it.effect("a 0.x member stays within its minor", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(`import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { fx: { packages: { oxc: "0.74.1" }, families: [{ name: "oxc", members: ["oxc"] }] } },
});
`);
			const out = yield* runUpgrade({
				file,
				resolver: makeStubResolver({ versions: { oxc: ["0.74.1", "0.74.3", "0.75.0", "0.96.0"] } }),
				families: ["oxc"],
			});
			expect(readFileSync(file, "utf8")).toContain('oxc: "0.74.3"');
			expect(out.changed.map((r) => r.to)).toEqual(["0.74.3"]);
		}).pipe(provideNodeFs),
	);
});

describe("upgrade --check (human)", () => {
	it.effect("prints the informational block for locked members and exits 0", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(config("^5.9.3"));
			const s = yield* session;
			const exit = yield* runUpgradeCommand(s, layer, ["--check", file]);
			expect(Exit.isSuccess(exit)).toBe(true);
			const stdout = yield* s.stdout;
			expect(stdout).toContain("Catalogs are in sync.");
			expect(stdout).toContain("Locked family members with a newer version");
			expect(stdout).toContain("fx.effect");
			expect(stdout).toContain("--family effect");
		}),
	);
});

describe("--family over families that cannot be read statically", () => {
	it.effect("says the families could not be read, not that none are declared", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(`import { PnpmConfigPlugin } from "rolldown-pnpm-config";
const FAMILIES = [{ name: "effect", members: ["effect"] }];
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { fx: { packages: { effect: "4.1.7" }, families: FAMILIES } },
});
`);
			const s = yield* session;
			const exit = yield* runUpgradeCommand(s, layer, ["--yes", "--family", "effect", file]);
			const failure = failureOf(exit);
			expect(failure).toBeInstanceOf(UpgradeUsageError);
			const message = (failure as UpgradeUsageError).message;
			expect(message).toContain("could not read families statically");
			expect(message).toContain('"fx"');
			expect(message).not.toContain("declares no families");
		}),
	);

	it.effect("treats a partly literal members list as unreadable", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(`import { PnpmConfigPlugin } from "rolldown-pnpm-config";
const OTHERS = ["@effect/sql"];
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: {
  fx: {
   packages: { effect: "4.1.7", "@effect/sql": "4.1.7" },
   families: [{ name: "effect", members: ["effect", ...OTHERS] }],
  },
 },
});
`);
			const s = yield* session;
			const exit = yield* runUpgradeCommand(s, layer, ["--yes", "--family", "effect", file]);
			const failure = failureOf(exit);
			expect(failure).toBeInstanceOf(UpgradeUsageError);
			const message = (failure as UpgradeUsageError).message;
			expect(message).toContain("could not read families statically");
			expect(message).toContain('"fx"');
		}),
	);
});

// #375 and #374: a family member is exact, so its lock-minor peer has no
// operator to inherit from the dependency. It keeps its own, and the floor is
// validated as a range even when the floor version itself was never published.
describe("lock-minor peers on exact family members", () => {
	const peerConfig = (chatPeer: string, tsgoPeer: string) => `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: {
  fx: {
   packages: {
    effect: { dependency: "4.1.7", peer: { value: "~4.1.0", strategy: "lock-minor" } },
    "@effect/chat-discord": { dependency: "4.1.7", peer: { value: "${chatPeer}", strategy: "lock-minor" } },
    "@effect/tsgo": { dependency: "0.74.1", peer: { value: "${tsgoPeer}", strategy: "lock-minor" } },
   },
   families: [
    { name: "effect", members: ["effect", "@effect/chat-*"] },
    { name: "tsgo", members: ["@effect/tsgo"] },
   ],
  },
 },
});
`;
	const peerResolver = makeStubResolver({
		versions: {
			effect: ["4.1.0", "4.1.7"],
			// First published at 4.1.5: the floor version 4.1.0 does not exist.
			"@effect/chat-discord": ["0.0.0", "4.1.5", "4.1.6", "4.1.7"],
			"@effect/tsgo": ["0.74.0", "0.74.1"],
		},
	});
	const unlock = { resolver: peerResolver, workspaceResolver, families: ["effect", "tsgo"] };

	it.effect("an in-sync family stays untouched: the peers keep their operators", () =>
		Effect.gen(function* () {
			const source = peerConfig("~4.1.0", "^0.74.0");
			const file = writeTmpConfig(source);
			const out = yield* runUpgrade({ file, ...unlock });
			expect(out.changed).toEqual([]);
			expect(readFileSync(file, "utf8")).toBe(source);
		}).pipe(provideNodeFs),
	);

	it.effect("a peer already stripped to the bare floor is repaired to a range", () =>
		Effect.gen(function* () {
			const file = writeTmpConfig(peerConfig("4.1.0", "0.74.0"));
			const out = yield* runUpgrade({ file, ...unlock });
			const written = readFileSync(file, "utf8");
			expect(written).toContain('"@effect/chat-discord": { dependency: "4.1.7", peer: { value: "~4.1.0"');
			expect(written).toContain('"@effect/tsgo": { dependency: "0.74.1", peer: { value: "~0.74.0"');
			expect(out.changed.map((r) => r.pkg)).toEqual(["@effect/chat-discord", "@effect/tsgo"]);
		}).pipe(provideNodeFs),
	);

	it.effect("moving the family carries each peer's operator to the new floor", () =>
		Effect.gen(function* () {
			const moving = makeStubResolver({
				versions: {
					effect: ["4.1.7", "4.2.3"],
					"@effect/chat-discord": ["4.1.7", "4.2.3"],
					"@effect/tsgo": ["0.74.1"],
				},
			});
			const file = writeTmpConfig(peerConfig("~4.1.0", "^0.74.0"));
			yield* runUpgrade({ file, resolver: moving, workspaceResolver, families: ["effect"] });
			const written = readFileSync(file, "utf8");
			expect(written).toContain('effect: { dependency: "4.2.3", peer: { value: "~4.2.0"');
			expect(written).toContain('"@effect/chat-discord": { dependency: "4.2.3", peer: { value: "~4.2.0"');
		}).pipe(provideNodeFs),
	);
});
