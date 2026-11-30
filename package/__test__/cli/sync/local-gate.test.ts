import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assert, describe, it } from "@effect/vitest";
import { PnpmWorkspaceFile } from "@effected/pnpm";
import { Effect } from "effect";
import type { ResolvedSync } from "../../../src/cli/sync/config.js";
import { exportDrift, exportedCatalogNames, readServedCatalogs } from "../../../src/cli/sync/local-gate.js";

const sync = (over: Partial<ResolvedSync> = {}): ResolvedSync => ({
	pairs: [{ catalog: "effected", scope: "@x/*", packages: undefined, exclude: [] }],
	changesetPath: ".changeset/catalog-sync.md",
	bump: "patch",
	commitScope: "effected",
	messagePath: ".changeset/catalog-sync.commit.txt",
	floors: false,
	pnpmfile: "dist/prod/npm/pkg/pnpmfile.mjs",
	localCatalogs: undefined,
	...over,
});

const served = {
	effected: { a: "^1.0.0" },
	"effected:peers": { a: "^1.0.0" },
	"effected:exact": { a: "1.0.0" },
	"effected:build": { tsdown: "^0.17.0", only: "^1.0.0" },
};

describe("exportedCatalogNames", () => {
	it("defaults to every served catalog except the sync catalog and its :peers and :exact twins", () => {
		assert.deepStrictEqual(exportedCatalogNames(served, sync()), ["effected:build"]);
	});
	it("exportedCatalogNames excludes every pair and its :peers/:exact twins", () => {
		const two = {
			...served,
			vitepress: { v: "^1.0.0" },
			"vitepress:peers": { v: "^1.0.0" },
			"vitepress:exact": { v: "1.0.0" },
			vitepressish: { w: "^1.0.0" },
		};
		const pairs = [
			{ catalog: "effected", scope: "@x/*", packages: undefined, exclude: [] },
			{ catalog: "vitepress", scope: "v-*", packages: undefined, exclude: [] },
		];
		assert.deepStrictEqual(exportedCatalogNames(two, sync({ pairs })), ["effected:build", "vitepressish"]);
	});
	it("lets an explicit localCatalogs win", () => {
		assert.deepStrictEqual(exportedCatalogNames(served, sync({ localCatalogs: ["effected"] })), ["effected"]);
	});
});

describe("exportDrift", () => {
	it.effect("reports version drift, absent catalogs and one-sided packages", () =>
		Effect.gen(function* () {
			const file = yield* PnpmWorkspaceFile.parse(
				["catalogs:", '  "effected:build":', "    tsdown: ^0.16.0", "    extra: ^2.0.0"].join("\n"),
			);
			const rows = exportDrift(served, ["effected:build", "effected:gone"], { ...file.value });
			assert.deepStrictEqual(rows, [
				"  effected:build.extra  served (absent), pnpm-workspace.yaml ^2.0.0",
				"  effected:build.only  served ^1.0.0, pnpm-workspace.yaml (absent)",
				"  effected:build.tsdown  served ^0.17.0, pnpm-workspace.yaml ^0.16.0",
				"  effected:gone: absent from pnpm-workspace.yaml",
			]);
		}),
	);
	it("is empty when in sync", () => {
		assert.deepStrictEqual(
			exportDrift(served, ["effected:build"], {
				catalogs: { "effected:build": { tsdown: "^0.17.0", only: "^1.0.0" } },
			}),
			[],
		);
	});
	it("finds the default catalog under catalog", () => {
		assert.deepStrictEqual(exportDrift({ default: { a: "1" } }, ["default"], { catalog: { a: "1" } }), []);
		assert.deepStrictEqual(exportDrift({ default: { a: "1" } }, ["default"], { catalog: { entries: { a: "2" } } }), [
			"  default.a  served 1, pnpm-workspace.yaml 2",
		]);
	});
	it("reads a file whose nested sub-key sits beside its twin", () => {
		assert.deepStrictEqual(
			exportDrift({ default: { a: "1" } }, ["default"], {
				catalog: { entries: { a: "1" }, mode: "strict" },
				catalogMode: "prefer",
			}),
			[],
		);
	});
	it("throws on catalog beside catalogs.default", () => {
		assert.throws(
			() =>
				exportDrift({ default: { a: "1" } }, ["default"], { catalog: { a: "1" }, catalogs: { default: { a: "1" } } }),
			/catalog and catalogs.default/,
		);
	});
});

describe("readServedCatalogs", () => {
	it.effect("fails naming the path and build when the pnpmfile is missing", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(readServedCatalogs("/nope/pnpmfile.mjs"));
			assert.strictEqual(error._tag, "LocalGateError");
			assert.include(error.message, "/nope/pnpmfile.mjs");
			assert.include(error.message, "build");
		}),
	);
	it.effect("returns the catalogs updateConfig serves", () =>
		Effect.gen(function* () {
			const dir = mkdtempSync(join(tmpdir(), "local-gate-"));
			const file = join(dir, "pnpmfile.mjs");
			writeFileSync(
				file,
				'export const hooks = { updateConfig: (c) => ({ ...c, catalogs: { x: { a: "^1.0.0" } } }) };\n',
			);
			assert.deepStrictEqual(yield* readServedCatalogs(file), { x: { a: "^1.0.0" } });
		}),
	);
});
