import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@effect/vitest";
import { ReleaseAgeGate } from "@effected/pnpm";
import { Effect } from "effect";
import { projectDecisions, resolveGatedVersions } from "../../src/cli/commands/upgrade.js";
import { discoverCatalogEntries } from "../../src/cli/discover.js";
import type { CatalogEntry } from "../../src/cli/types.js";
import { versionKeyOf } from "../../src/cli/version-key.js";
import { buildWalkItems } from "../../src/cli/walk-plan.js";
import { makeWorkspaceResolver } from "../../src/cli/workspace-resolve.js";

const FIXTURE = fileURLToPath(new URL("./fixtures/workspace-next/", import.meta.url));

/** A registry resolver that records calls and fails everything — proving it is never consulted. */
function trackingRegistry() {
	const calls: string[] = [];
	return {
		calls,
		versions: (pkg: string) => {
			calls.push(`versions:${pkg}`);
			return Effect.fail(new Error("registry must not be consulted"));
		},
		times: (pkg: string) => {
			calls.push(`times:${pkg}`);
			return Effect.fail(new Error("registry must not be consulted"));
		},
		peerDependencies: () => Effect.succeed({}),
		pnpmReleaseAge: () => Effect.succeed(null),
	};
}

function entry(pkg: string, range: string, source?: "npm" | "workspace", catalog = "effected"): CatalogEntry {
	return {
		catalog,
		pkg,
		currentRange: range,
		operator: "^",
		rangeSpan: [0, 0] as const,
		...(source ? { source } : {}),
	};
}

describe("source routing in resolveGatedVersions", () => {
	it.effect("resolves a workspace-sourced entry without touching the registry", () =>
		Effect.gen(function* () {
			const registry = trackingRegistry();
			const out = yield* resolveGatedVersions(
				[entry("@fix/bumped", "^0.2.0", "workspace")],
				registry,
				ReleaseAgeGate.combine(),
				Date.now(),
				undefined,
				makeWorkspaceResolver(FIXTURE),
			);
			expect(out.gated.get(versionKeyOf(entry("@fix/bumped", "^0.2.0", "workspace")))).toEqual(["0.3.0"]);
			expect(out.unresolved).toEqual([]);
			expect(registry.calls).toEqual([]);
		}),
	);

	it.effect("does not hold a workspace entry for release age even though times are empty", () =>
		Effect.gen(function* () {
			const registry = trackingRegistry();
			const out = yield* resolveGatedVersions(
				[entry("@fix/bumped", "^0.2.0", "workspace")],
				registry,
				ReleaseAgeGate.combine({ ageMinutes: 1440 }),
				Date.now(),
				undefined,
				makeWorkspaceResolver(FIXTURE),
			);
			expect(out.gated.get(versionKeyOf(entry("@fix/bumped", "^0.2.0", "workspace")))).toEqual(["0.3.0"]);
		}),
	);

	it.effect("routes registry-sourced entries to the registry resolver untouched", () =>
		Effect.gen(function* () {
			const out = yield* resolveGatedVersions(
				[entry("left-pad", "^1.0.0")],
				{
					versions: () => Effect.succeed(["1.0.0", "1.1.0"]),
					times: () => Effect.succeed({}),
					peerDependencies: () => Effect.succeed({}),
					pnpmReleaseAge: () => Effect.succeed(null),
				},
				ReleaseAgeGate.combine(),
				Date.now(),
				undefined,
				makeWorkspaceResolver(FIXTURE),
			);
			expect(out.gated.get("left-pad")).toEqual(["1.0.0", "1.1.0"]);
		}),
	);

	it.effect(
		"resolves each (pkg × route) pair separately when one name is workspace-sourced in one catalog and registry-sourced in another",
		() =>
			Effect.gen(function* () {
				// The SAME package name appears twice: workspace-sourced in catalog A,
				// registry-sourced (no `source`) in catalog B. The registry entry must get
				// the REGISTRY version list AND stay subject to the release-age gate; the
				// workspace entry must get the workspace next version, gate-exempt. Routing
				// by name alone would hand both entries the workspace list and exemption.
				const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
				const registry = {
					versions: (_pkg: string) => Effect.succeed(["0.1.0", "0.2.5"]),
					times: (_pkg: string) =>
						Effect.succeed<Record<string, string>>({ "0.1.0": iso(30 * 86_400_000), "0.2.5": iso(60_000) }),
					pnpmReleaseAge: () => Effect.succeed(null),
					peerDependencies: () => Effect.succeed<Record<string, string>>({}),
				};
				const workspaceEntry = entry("@fix/bumped", "^0.2.0", "workspace", "effected");
				const registryEntry = entry("@fix/bumped", "^0.1.0", undefined, "npm");
				const out = yield* resolveGatedVersions(
					[workspaceEntry, registryEntry],
					registry,
					ReleaseAgeGate.combine({ ageMinutes: 1440 }),
					Date.now(),
					undefined,
					makeWorkspaceResolver(FIXTURE),
				);
				// Workspace route: the workspace next version, exempt from the age gate.
				expect(out.gated.get(versionKeyOf(workspaceEntry))).toEqual(["0.3.0"]);
				// Registry route: the registry list, with the young 0.2.5 age-gated out.
				expect(out.gated.get(versionKeyOf(registryEntry))).toEqual(["0.1.0"]);
				expect(out.raw.get(versionKeyOf(registryEntry))).toEqual(["0.1.0", "0.2.5"]);
				expect(out.unresolved).toEqual([]);
			}),
	);

	it.effect("reports a workspace-sourced entry naming a package outside the workspace as unresolved", () =>
		Effect.gen(function* () {
			const out = yield* resolveGatedVersions(
				[entry("@fix/missing", "^0.1.0", "workspace")],
				trackingRegistry(),
				ReleaseAgeGate.combine(),
				Date.now(),
				undefined,
				makeWorkspaceResolver(FIXTURE),
			);
			expect(out.unresolved).toEqual(["@fix/missing"]);
		}),
	);
});

describe("projectDecisions for workspace entries", () => {
	it.effect("projects nothing for a workspace entry: upgrade never moves it, sync does", () =>
		Effect.gen(function* () {
			// The projection behind --preview and the non-interactive fallback must
			// match --yes, which leaves workspace entries to sync.
			const e = entry("@fix/bumped", "^0.2.0", "workspace");
			const items = yield* buildWalkItems([e], new Map([[versionKeyOf(e), ["0.3.0"]]]));
			expect(projectDecisions(items, false)).toEqual([]);
		}),
	);

	it.effect("still never crosses the range for a registry entry", () =>
		Effect.gen(function* () {
			const e = entry("left-pad", "^0.2.0");
			const items = yield* buildWalkItems([e], new Map([["left-pad", ["0.3.0"]]]));
			expect(projectDecisions(items, false)).toEqual([]);
		}),
	);
});

describe("discover picks up the source field", () => {
	it("carries source through to the CatalogEntry", () => {
		const src = `
import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export default PnpmConfigPlugin({
	catalogs: {
		effected: {
			packages: {
				"@fix/bumped": { dependency: "^0.2.0", peer: { value: "^0.2.0", strategy: "lock-minor" }, source: "workspace" },
				"@fix/other": { dependency: "^0.1.0" },
			},
		},
	},
});
`;
		const { entries } = discoverCatalogEntries(src, "config.ts");
		expect(entries.find((e) => e.pkg === "@fix/bumped")?.source).toBe("workspace");
		expect(entries.find((e) => e.pkg === "@fix/other")?.source).toBeUndefined();
	});

	it("ignores a non-catalog sibling key inside catalogs without losing the real catalogs", () => {
		// PIN: a function-valued or packages-less sibling inside `catalogs` must
		// not break the walk — the failure mode ("catalog silently not found") is
		// indistinguishable from "nothing to update".
		const src = `
import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export default PnpmConfigPlugin({
	catalogs: {
		onUpdate: () => {},
		broken: {},
		effected: { packages: { "@fix/bumped": { dependency: "^0.2.0", source: "workspace" } } },
	},
});
`;
		const { entries, skipped } = discoverCatalogEntries(src, "config.ts");
		expect(entries).toHaveLength(1);
		expect(entries[0]?.pkg).toBe("@fix/bumped");
		expect(skipped).toEqual([]);
	});
});
