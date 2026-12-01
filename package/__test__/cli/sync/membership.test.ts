import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import type { FileSystem, Path } from "effect";
import { Effect, Layer } from "effect";
import type { ResolvedSync, SyncPair } from "../../../src/cli/sync/config.js";
import {
	checkMembership,
	checkSyncMembership,
	pairsMembershipMessage,
	pluginPackageName,
	publishableMembers,
} from "../../../src/cli/sync/membership.js";

const ROOT = fileURLToPath(new URL("../fixtures/sync/membership/", import.meta.url));
const platform = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer);

const sync = (over: Partial<SyncPair> = {}): SyncPair => ({
	catalog: "x-y",
	scope: "@x/*",
	packages: undefined,
	exclude: ["@x/sidecar-*"],
	...over,
});

const resolved = (pairs: readonly SyncPair[]): ResolvedSync => ({
	pairs,
	changesetPath: ".changeset/catalog-sync.md",
	bump: "patch",
	commitScope: "x-y",
	messagePath: ".changeset/catalog-sync.commit.txt",
	floors: false,
	pnpmfile: "dist/prod/npm/pkg/pnpmfile.mjs",
	localCatalogs: undefined,
});

/**
 * A plugin package dir (package.json named `@x/plugin`) holding a config whose
 * `x-y` catalog has `catalogBody`, and an `x-z` catalog with `otherBody`.
 */
function configWith(catalogBody: string, otherBody = ""): string {
	const dir = mkdtempSync(join(tmpdir(), "membership-"));
	mkdirSync(join(dir, "src"));
	writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "@x/plugin" }));
	const file = join(dir, "src", "config.ts");
	writeFileSync(
		file,
		`import { PnpmConfigPlugin } from "rolldown-pnpm-config";\nexport const plugin = PnpmConfigPlugin({ name: "@x/plugin", catalogs: { "x-y": { packages: { ${catalogBody} } }, "x-z": { packages: { ${otherBody} } } } });\n`,
	);
	return file;
}

const run = <A, E>(effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>) =>
	effect.pipe(Effect.provide(platform));

describe("publishableMembers", () => {
	it.effect("keeps public, in-scope members, excluding the plugin and excluded globs", () =>
		Effect.gen(function* () {
			expect(yield* publishableMembers(ROOT, sync(), "@x/plugin")).toEqual(["@x/a", "@x/b"]);
		}),
	);

	it.effect("does not treat private: false without publishConfig.access as publishable", () =>
		Effect.gen(function* () {
			const names = yield* publishableMembers(ROOT, sync(), "@x/plugin");
			expect(names).not.toContain("@x/open");
			expect(names).not.toContain("@x/priv");
		}),
	);

	it.effect("limits discovery to a members.packages override", () =>
		Effect.gen(function* () {
			expect(yield* publishableMembers(ROOT, sync({ packages: ["packages/a"] }), "@x/plugin")).toEqual(["@x/a"]);
		}),
	);

	it.effect("fails SyncWorkspaceError naming the scope when it matches no workspace package", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(publishableMembers(ROOT, sync({ scope: "@amce/*" }), "@x/plugin"));
			expect(error._tag).toBe("SyncWorkspaceError");
			expect(error.message).toContain("@amce/*");
			expect(error.message).toContain("matches no workspace package");
		}),
	);

	it.effect("accepts a scope that matches only non-publishable packages", () =>
		Effect.gen(function* () {
			expect(yield* publishableMembers(ROOT, sync({ scope: "@x/priv" }), "@x/plugin")).toEqual([]);
		}),
	);

	it.effect("fails SyncWorkspaceError when pnpm-workspace.yaml is absent", () =>
		Effect.gen(function* () {
			const dir = mkdtempSync(join(tmpdir(), "membership-empty-"));
			const error = yield* Effect.flip(publishableMembers(dir, sync(), "@x/plugin"));
			expect(error._tag).toBe("SyncWorkspaceError");
		}),
	);
});

describe("pluginPackageName", () => {
	it.effect("reads the name of the nearest package.json above the config file", () =>
		run(
			Effect.gen(function* () {
				expect(yield* pluginPackageName(configWith('"@x/a": "^1.0.0"'))).toBe("@x/plugin");
			}),
		),
	);

	it.effect("fails SyncWorkspaceError when no package.json is found", () =>
		run(
			Effect.gen(function* () {
				const error = yield* Effect.flip(pluginPackageName("/nonexistent-dir-xyz/config.ts"));
				expect(error._tag).toBe("SyncWorkspaceError");
			}),
		),
	);
});

describe("checkMembership", () => {
	it.effect("reports a publishable package the catalog does not name", () =>
		run(
			Effect.gen(function* () {
				const result = yield* checkMembership(configWith('"@x/a": "^1.0.0"'), ROOT, sync());
				expect(result.missing).toEqual(["@x/b"]);
				expect(result.publishable).toEqual(["@x/a", "@x/b"]);
				expect(result.catalogued).toEqual(["@x/a"]);
			}),
		),
	);

	it.effect("counts a quoted catalog key under a quoted catalog name as a member", () =>
		run(
			Effect.gen(function* () {
				const result = yield* checkMembership(
					configWith('"@x/a": "^1.0.0", "@x/b": { dependency: "^1.0.0", source: "workspace" }'),
					ROOT,
					sync(),
				);
				expect(result.missing).toEqual([]);
			}),
		),
	);

	it.effect("reports an in-scope publishable member catalogued as an npm entry", () =>
		run(
			Effect.gen(function* () {
				const result = yield* checkMembership(
					configWith('"@x/a": "^1.0.0", "@x/b": { dependency: "^1.0.0", source: "npm" }, "left-pad": "^1.0.0"'),
					ROOT,
					sync(),
				);
				expect(result.missing).toEqual([]);
				expect(result.notWorkspace).toEqual(["@x/a", "@x/b"]);
			}),
		),
	);

	it.effect("passes a member catalogued with source workspace", () =>
		run(
			Effect.gen(function* () {
				const result = yield* checkMembership(
					configWith(
						'"@x/a": { dependency: "^1.0.0", source: "workspace" }, "@x/b": { dependency: "^1.0.0", source: "workspace" }',
					),
					ROOT,
					sync(),
				);
				expect(result.missing).toEqual([]);
				expect(result.notWorkspace).toEqual([]);
			}),
		),
	);

	it.effect("fails SyncWorkspaceError when nothing is publishable but the catalog names scope packages", () =>
		run(
			Effect.gen(function* () {
				const error = yield* Effect.flip(
					checkMembership(configWith('"@x/a": "^1.0.0"'), ROOT, sync({ exclude: ["@x/*"] })),
				);
				expect(error._tag).toBe("SyncWorkspaceError");
				expect(error.message).toContain("no publishable package");
				expect(error.message).toContain("publishConfig.access");
			}),
		),
	);

	it.effect("fails SyncWorkspaceError when the scope is a typo, even with nothing missing", () =>
		run(
			Effect.gen(function* () {
				const error = yield* Effect.flip(
					checkMembership(configWith('"@x/a": "^1.0.0"'), ROOT, sync({ scope: "@amce/*" })),
				);
				expect(error._tag).toBe("SyncWorkspaceError");
				expect(error.message).toContain("@amce/*");
			}),
		),
	);

	it.effect("ignores non-scope catalog entries when nothing is publishable", () =>
		run(
			Effect.gen(function* () {
				const result = yield* checkMembership(configWith('"left-pad": "^1.0.0"'), ROOT, sync({ exclude: ["@x/*"] }));
				expect(result.missing).toEqual([]);
				expect(result.publishable).toEqual([]);
				expect(result.catalogued).toEqual(["left-pad"]);
			}),
		),
	);
});

describe("checkSyncMembership", () => {
	it.effect("a package matching two pairs' scopes fails, naming both catalogs", () =>
		run(
			Effect.gen(function* () {
				const error = yield* Effect.flip(
					checkSyncMembership(
						configWith('"@x/a": "^1.0.0", "@x/b": "^1.0.0"'),
						ROOT,
						resolved([sync(), sync({ catalog: "x-z", scope: "@x/a", exclude: [] })]),
					),
				);
				expect(error._tag).toBe("SyncWorkspaceError");
				expect(error.message).toContain("@x/a");
				expect(error.message).toContain('"x-y"');
				expect(error.message).toContain('"x-z"');
			}),
		),
	);

	it.effect("checks each pair against its own catalog", () =>
		run(
			Effect.gen(function* () {
				const results = yield* checkSyncMembership(
					configWith('"@x/a": "^1.0.0"'),
					ROOT,
					resolved([sync({ scope: "@x/a" }), sync({ catalog: "x-z", scope: "@x/b", exclude: [] })]),
				);
				expect(results.map((r) => [r.catalog, r.result.missing])).toEqual([
					["x-y", []],
					["x-z", ["@x/b"]],
				]);
			}),
		),
	);
});

describe("pairsMembershipMessage", () => {
	const gap = (catalog: string, missing: readonly string[], notWorkspace: readonly string[] = []) => ({
		catalog,
		result: { missing, notWorkspace, publishable: [...missing, ...notWorkspace], catalogued: notWorkspace },
	});

	it("names each missing package, the config and the workspace source instruction", () => {
		const message = pairsMembershipMessage([gap("x", ["@x/b", "@x/c"])], "/repo/src/config.ts", false);
		expect(message).toContain("Publishable packages missing from the catalog in /repo/src/config.ts:");
		expect(message).toContain("@x/b");
		expect(message).toContain("@x/c");
		expect(message).toContain("PnpmConfigPlugin(");
		expect(message).toContain('source: "workspace"');
	});

	it("names each pair's catalog when the sync owns several, with the remedy once", () => {
		const message = pairsMembershipMessage([gap("x", ["@x/b"]), gap("z", ["@z/e"])], "/repo/c.ts", true);
		expect(message.split("\n")).toEqual([
			'Publishable packages missing from catalog "x" in /repo/c.ts:',
			"  - @x/b",
			'Publishable packages missing from catalog "z" in /repo/c.ts:',
			"  - @z/e",
			'Add an entry for each at the PnpmConfigPlugin(...) call site with `source: "workspace"`.',
		]);
	});

	it("names a member catalogued without source workspace, with its catalog, and tells the author to set it", () => {
		const message = pairsMembershipMessage([gap("x", [], ["@x/a"])], "/repo/c.ts", false);
		expect(message.split("\n")).toEqual([
			'Publishable packages catalog "x" names without `source: "workspace"` in /repo/c.ts:',
			"  - @x/a",
			'Set `source: "workspace"` on each of these entries: only sync moves a member, and sync moves only workspace entries.',
		]);
	});
});
