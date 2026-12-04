/**
 * @module-tag int
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@effect/vitest";
import { ReleaseAgeGate } from "@effected/pnpm";
import { Effect } from "effect";
import { readCatalogSource, resolveForWalk, runUpgrade, walkInteropEdits } from "../../src/cli/commands/upgrade.js";
import { withWorkspacePeers } from "../../src/cli/interop.js";
import { findWorkspaceRoot, manifestPeerReader } from "../../src/cli/workspace-resolve.js";
import { provideNodeFs } from "./utils/fs.js";
import { makeStubResolver } from "./utils/stub-resolver.js";
import { writeTmpConfig } from "./utils/tmp-config.js";
import { writeTmpWorkspaceConfig } from "./utils/tmp-workspace.js";

const FIXTURE = fileURLToPath(new URL("./fixtures/workspace-peers/", import.meta.url));

// #371: `@fix/adapter` is a workspace interop entry whose own manifest peers
// on `core` ^2.2.0. The registry knows nothing of its next release, so that
// peer is only visible in the manifest.
const config = (core: string) => `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: {
  fx: {
   packages: {
    "@fix/adapter": { dependency: "^1.0.0", peer: { value: "^1.0.0", strategy: "interop" }, source: "workspace" },
    core: { dependency: "${core}", peer: { value: "${core}", strategy: "interop" } },
    followed: { dependency: "^1.0.0", peer: { value: "^1.0.0", strategy: "interop" } },
   },
  },
 },
 sync: { catalog: "fx", members: { scope: "@fix/*" } },
});
`;

// The registry has no peers for the adapter at any version.
const resolver = makeStubResolver({
	versions: { core: ["2.1.0", "2.1.5", "3.0.0"], followed: ["1.0.0"], "@fix/adapter": ["1.0.0"] },
});

describe("interop reads a workspace member's peers from its own manifest", () => {
	it.effect("a workspace member's peer on an in-group npm entry it does not satisfy is a conflict", () =>
		Effect.gen(function* () {
			const file = writeTmpWorkspaceConfig(FIXTURE, config("^2.1.0"));
			const out = yield* runUpgrade({ file, resolver, dryRun: true });
			// `core` tops out at 2.1.5 within its range, below the adapter's ^2.2.0.
			expect(out.conflicts).toEqual([{ pkg: "@fix/adapter", ceiling: "1.0.0", blockedBy: "core@^2.2.0" }]);
		}).pipe(provideNodeFs),
	);

	it.effect("control: outside the workspace the same config reports no conflict", () =>
		Effect.gen(function* () {
			const out = yield* runUpgrade({ file: writeTmpConfig(config("^2.1.0")), resolver, dryRun: true });
			expect(out.conflicts).toEqual([]);
		}).pipe(provideNodeFs),
	);

	it.effect("a satisfied peer sets the npm entry's floor and reports nothing", () =>
		Effect.gen(function* () {
			const file = writeTmpWorkspaceConfig(FIXTURE, config("^2.3.0"));
			const satisfied = makeStubResolver({ versions: { core: ["2.3.0", "2.3.4"], followed: ["1.0.0"] } });
			const out = yield* runUpgrade({ file, resolver: satisfied });
			expect(out.conflicts).toEqual([]);
			// The floor is the lowest any in-group member declares: the adapter's 2.2.0.
			expect(readFileSync(file, "utf8")).toContain('core: { dependency: "^2.3.4", peer: { value: "^2.2.0"');
		}).pipe(provideNodeFs),
	);

	it.effect("the interactive walk shows the same conflict on the pinned workspace row", () =>
		Effect.gen(function* () {
			const file = writeTmpWorkspaceConfig(FIXTURE, config("^2.1.0"));
			const { entries } = yield* readCatalogSource(file);
			const walk = yield* resolveForWalk(
				entries,
				resolver,
				ReleaseAgeGate.combine(),
				() => Effect.void,
				manifestPeerReader(findWorkspaceRoot(FIXTURE)),
			);
			const out = walkInteropEdits(walk.interopByCatalog, walk.interopModels, [], walk.pinned);
			expect(out.conflicts).toEqual([{ pkg: "@fix/adapter", ceiling: "1.0.0", blockedBy: "core ^2.2.0" }]);
		}).pipe(provideNodeFs),
	);
});

describe("withWorkspacePeers", () => {
	const registry = { peerDependencies: () => Effect.succeed({ fromRegistry: "^1.0.0" }) };
	const peers = manifestPeerReader(FIXTURE);

	it.effect("keeps only the peers written as semver ranges", () =>
		Effect.gen(function* () {
			const routed = withWorkspacePeers(registry, new Set(["@fix/adapter"]), peers);
			// `catalog:` and `workspace:` peers follow the catalog or the workspace: no constraint.
			expect(yield* routed.peerDependencies("@fix/adapter", "9.9.9")).toEqual({ core: "^2.2.0" });
		}),
	);

	it.effect("leaves npm members, and names outside the workspace, to the registry", () =>
		Effect.gen(function* () {
			const routed = withWorkspacePeers(registry, new Set(["@fix/adapter", "@fix/gone"]), peers);
			expect(yield* routed.peerDependencies("core", "2.1.0")).toEqual({ fromRegistry: "^1.0.0" });
			expect(yield* routed.peerDependencies("@fix/gone", "1.0.0")).toEqual({ fromRegistry: "^1.0.0" });
		}),
	);
});
