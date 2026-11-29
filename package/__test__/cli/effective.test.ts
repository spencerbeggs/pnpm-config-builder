import { describe, expect, it } from "vitest";
import { effectiveManaged, vanillaManaged } from "../../src/cli/effective.js";
import type { Manifest } from "../../src/runtime/types.js";

const manifestWith = (byRepo?: Record<string, string[]>): Manifest => ({
	publicHoistPattern: {
		strategy: "arrayUnion",
		enforcement: "absent",
		...(byRepo ? { options: { excludeByRepo: byRepo } } : {}),
	},
});

describe("effectiveManaged", () => {
	it("drops repo-assigned packages from publicHoistPattern", () => {
		const managed = { publicHoistPattern: ["@x/cli", "@x/keep"] };
		const out = effectiveManaged(managed, undefined, {}, manifestWith({ "my-repo": ["@x/cli"] }), "my-repo");
		expect(out.publicHoistPattern).toEqual(["@x/keep"]);
	});

	it("no-ops excludeByRepo when the repo is unresolved", () => {
		const managed = { publicHoistPattern: ["@x/cli"] };
		const out = effectiveManaged(managed, undefined, {}, manifestWith({ "my-repo": ["@x/cli"] }), undefined);
		expect(out.publicHoistPattern).toEqual(["@x/cli"]);
	});

	it("applies excludeByRepo BEFORE a local difference", () => {
		const managed = { publicHoistPattern: ["@x/cli", "@x/a", "@x/b"] };
		const local = { publicHoistPattern: { strategy: "difference", value: ["@x/a"] } };
		const out = effectiveManaged(managed, local, {}, manifestWith({ "my-repo": ["@x/cli"] }), "my-repo");
		expect(out.publicHoistPattern).toEqual(["@x/b"]); // @x/cli by repo, @x/a by local
	});

	it("preserves file: overrides by default with no local config", () => {
		const managed = { overrides: { "@isaacs/x": "^5" } };
		const parsed = { overrides: { link: "file:/abs" } };
		const out = effectiveManaged(managed, undefined, parsed, {}, "my-repo") as { overrides: Record<string, string> };
		expect(out.overrides).toEqual({ "@isaacs/x": "^5", link: "file:/abs" });
	});
});

describe("effectiveManaged local keys", () => {
	it("never writes a plugin-only local key such as localPatchesDir", () => {
		const out = effectiveManaged({}, { localPatchesDir: "x" }, {}, {}, undefined);
		expect("localPatchesDir" in out).toBe(false);
	});

	it("never writes a local key that is not a managed setting", () => {
		const out = effectiveManaged({}, { name: "@x/cfg", notASetting: true }, {}, {}, undefined);
		expect(out).toEqual({});
	});

	it("still applies a local catalogs entry", () => {
		const out = effectiveManaged(
			{ catalogs: { silk: { a: "^1" } } },
			{ catalogs: { strategy: "union", value: { mine: { b: "^2" } } } },
			{},
			{},
			undefined,
		);
		expect(out.catalogs).toEqual({ silk: { a: "^1" }, mine: { b: "^2" } });
	});
});

describe("vanillaManaged", () => {
	it("applies excludeByRepo but no local/preserve", () => {
		const managed = { publicHoistPattern: ["@x/cli", "@x/keep"], overrides: { a: "^1" } };
		const _parsed = { overrides: { link: "file:/abs" } };
		const out = vanillaManaged(managed, manifestWith({ "my-repo": ["@x/cli"] }), "my-repo") as Record<string, unknown>;
		expect(out.publicHoistPattern).toEqual(["@x/keep"]);
		expect(out.overrides).toEqual({ a: "^1" }); // NOT preserving parsed file: link
	});
});

describe("effectiveManaged union default", () => {
	it("keeps file entries of a union field that has no local entry", () => {
		const out = effectiveManaged(
			{ minimumReleaseAgeExclude: ["a"] },
			undefined,
			{ minimumReleaseAgeExclude: ["b", "a"] },
			{},
			undefined,
		);
		expect(out.minimumReleaseAgeExclude).toEqual(["a", "b"]);
	});

	it("keeps a file-only union field the plugin does not manage", () => {
		const out = effectiveManaged({}, undefined, { minimumReleaseAgeExclude: ["b"] }, {}, undefined);
		expect(out.minimumReleaseAgeExclude).toEqual(["b"]);
	});
});

describe("effectiveManaged map default", () => {
	it("keeps a file-only entry of a map field that has no local entry", () => {
		const out = effectiveManaged(
			{ packageExtensions: { foo: { dependencies: { x: "1" } } } },
			undefined,
			{ packageExtensions: { bar: { dependencies: { y: "2" } } } },
			{},
			undefined,
		);
		expect(out.packageExtensions).toEqual({
			foo: { dependencies: { x: "1" } },
			bar: { dependencies: { y: "2" } },
		});
	});

	it("keeps a file-only map field the plugin does not manage", () => {
		const out = effectiveManaged({}, undefined, { allowedDeprecatedVersions: { a: "1" } }, {}, undefined);
		expect(out.allowedDeprecatedVersions).toEqual({ a: "1" });
	});
});
