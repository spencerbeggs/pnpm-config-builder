import { describe, expect, it } from "vitest";
import {
	MAP_EXPORT_FIELDS,
	UNION_EXPORT_FIELDS,
	applyLocalDirective,
	isLocalDirective,
} from "../../src/cli/local-merge.js";
import { FIELD_REGISTRY } from "../../src/registry.js";
import { STRATEGY_TABLE } from "../../src/runtime/strategies/table.js";

describe("isLocalDirective", () => {
	it("recognizes directive objects and rejects bare values", () => {
		expect(isLocalDirective({ strategy: "union", value: {} })).toBe(true);
		expect(isLocalDirective({ value: [] })).toBe(true);
		expect(isLocalDirective({ preserve: ["file"] })).toBe(true);
		expect(isLocalDirective(["@x/*"])).toBe(false); // bare array
		expect(isLocalDirective({ lodash: "^4" })).toBe(false); // bare record (foreign key)
		expect(isLocalDirective({ value: ">=1", lodash: "^4" })).toBe(false); // foreign key present
		expect(isLocalDirective(undefined)).toBe(false);
	});
});

describe("applyLocalDirective", () => {
	it("overwrites with a bare value", () => {
		expect(applyLocalDirective({ a: "1" }, { b: "2" }, undefined, "overrides")).toEqual({ b: "2" });
	});

	it("unions record values (value wins on clash)", () => {
		const out = applyLocalDirective(
			{ a: "1", b: "1" },
			{ strategy: "union", value: { b: "2", c: "3" } },
			undefined,
			"overrides",
		);
		expect(out).toEqual({ a: "1", b: "2", c: "3" });
	});

	it("differences record values (removes listed keys)", () => {
		const out = applyLocalDirective(
			{ a: "1", b: "1", c: "1" },
			{ strategy: "difference", value: { b: "x", c: "x" } },
			undefined,
			"overrides",
		);
		expect(out).toEqual({ a: "1" });
	});

	it("unions and differences array values", () => {
		expect(
			applyLocalDirective(["a", "b"], { strategy: "union", value: ["b", "c"] }, undefined, "publicHoistPattern"),
		).toEqual(["a", "b", "c"]);
		expect(
			applyLocalDirective(
				["@x/cli", "@x/mcp", "@y/z"],
				{ strategy: "difference", value: ["@x/cli", "@x/mcp"] },
				undefined,
				"publicHoistPattern",
			),
		).toEqual(["@y/z"]);
	});

	it("preserves file:/link:/workspace:/portal: overrides from the parsed file by default", () => {
		const managed = { "@isaacs/brace-expansion": "^5.0.1" };
		const parsed = { "rolldown-pnpm-config": "file:/abs/pkg", lodash: "^4.0.0" };
		const out = applyLocalDirective(managed, undefined, parsed, "overrides") as Record<string, string>;
		expect(out["@isaacs/brace-expansion"]).toBe("^5.0.1"); // managed kept
		expect(out["rolldown-pnpm-config"]).toBe("file:/abs/pkg"); // file: preserved
		expect("lodash" in out).toBe(false); // non-protocol entry NOT preserved
	});

	it("an explicit preserve list replaces the default", () => {
		const parsed = { gitdep: "git+ssh://x", filedep: "file:/x" };
		const out = applyLocalDirective({}, { preserve: ["git+ssh"] }, parsed, "overrides") as Record<string, string>;
		expect(out.gitdep).toBe("git+ssh://x"); // explicitly preserved
		expect("filedep" in out).toBe(false); // file: no longer in the list
	});

	it("does not preserve for non-overrides fields", () => {
		const out = applyLocalDirective({ a: "1" }, undefined, { x: "file:x" }, "allowBuilds");
		expect(out).toEqual({ a: "1" });
	});
});

describe("applyLocalDirective array strategies compare elements structurally", () => {
	it("unions arrays, deduping structurally equal objects regardless of key order", () => {
		const out = applyLocalDirective(
			[{ p: 1, q: 2 }, "a"],
			{ strategy: "union", value: [{ q: 2, p: 1 }, "a", "b"] },
			undefined,
			"x",
		);
		expect(out).toEqual([{ p: 1, q: 2 }, "a", "b"]);
	});

	it("dedupes the managed side of a union even when the value adds nothing", () => {
		expect(applyLocalDirective(["a", "a"], { strategy: "union", value: [] }, undefined, "x")).toEqual(["a"]);
	});

	it("subtracts structurally equal objects regardless of key order", () => {
		const out = applyLocalDirective(
			[{ p: 1, q: 2 }, "a", "b"],
			{ strategy: "difference", value: [{ q: 2, p: 1 }, "b"] },
			undefined,
			"x",
		);
		expect(out).toEqual(["a"]);
	});
});

describe("UNION_EXPORT_FIELDS", () => {
	it("is derived from the registry's union strategies", () => {
		expect(UNION_EXPORT_FIELDS.size).toBe(11);
		for (const f of ["minimumReleaseAgeExclude", "supportedArchitectures", "auditConfig"]) {
			expect(UNION_EXPORT_FIELDS.has(f)).toBe(true);
		}
		expect(UNION_EXPORT_FIELDS.has("minimumReleaseAge")).toBe(false);
	});
});

describe("applyLocalDirective union default", () => {
	it("keeps existing file entries of a union field by default", () => {
		expect(applyLocalDirective(["a"], undefined, ["b", "a"], "minimumReleaseAgeExclude")).toEqual(["a", "b"]);
	});

	it("rewrite gives back overwrite", () => {
		expect(applyLocalDirective(["a"], { strategy: "rewrite" }, ["b", "a"], "minimumReleaseAgeExclude")).toEqual(["a"]);
	});

	it("unions managed, then the directive, then the file", () => {
		expect(
			applyLocalDirective(["a"], { value: ["c"], strategy: "union" }, ["b", "a"], "minimumReleaseAgeExclude"),
		).toEqual(["a", "c", "b"]);
	});

	it("unions record fields per key in the runtime's ordering", () => {
		expect(applyLocalDirective({ os: ["a"] }, undefined, { os: ["b"] }, "supportedArchitectures")).toEqual({
			os: ["a", "b"],
		});
		expect(
			applyLocalDirective(
				{ os: ["current", "linux"] },
				undefined,
				{ os: ["darwin"], cpu: ["x64"] },
				"supportedArchitectures",
			),
		).toEqual({ cpu: ["x64"], os: ["current", "darwin", "linux"] });
	});

	it("difference removes the entry from the kept file entries too", () => {
		const d = { strategy: "difference", value: ["X"] };
		expect(applyLocalDirective(["a"], d, ["X", "b"], "minimumReleaseAgeExclude")).toEqual(["a", "b"]);
		expect(applyLocalDirective(["a", "X"], d, ["X"], "minimumReleaseAgeExclude")).toEqual(["a"]);
	});

	it("unions a bare local value with the file (managed, directive, file)", () => {
		expect(applyLocalDirective(["a"], ["c"], ["b"], "minimumReleaseAgeExclude")).toEqual(["c", "b"]);
	});

	it("leaves a scalar field unaffected", () => {
		expect(applyLocalDirective(1440, undefined, 10, "minimumReleaseAge")).toBe(1440);
	});
});

describe("MAP_EXPORT_FIELDS", () => {
	it("is derived from the registry's mapChildWins and sectionMerge strategies", () => {
		const expected = [
			"packageExtensions",
			"allowedDeprecatedVersions",
			"updateConfig",
			"patchedDependencies",
			"configDependencies",
			"nodeDownloadMirrors",
			"audit",
			"update",
		];
		expect([...MAP_EXPORT_FIELDS].sort()).toEqual([...expected].sort());
		expect(MAP_EXPORT_FIELDS.has("allowBuilds")).toBe(false);
		expect(MAP_EXPORT_FIELDS.has("overrides")).toBe(false);
		// catalog is desugared into catalogs.default and merges by name in the overlay
		expect(MAP_EXPORT_FIELDS.has("catalog")).toBe(false);
	});
});

describe("applyLocalDirective map default (mapChildWins)", () => {
	const managed = { a: "^1", shared: "^1" };
	const file = { b: "^2", shared: "^9" };

	it("keeps a file-only key and lets the managed value win on a shared key", () => {
		expect(applyLocalDirective(managed, undefined, file, "allowedDeprecatedVersions")).toEqual({
			a: "^1",
			b: "^2",
			shared: "^1",
		});
	});

	it("keeps a file-only map field the plugin does not manage", () => {
		expect(applyLocalDirective(undefined, undefined, file, "allowedDeprecatedVersions")).toEqual(file);
	});

	it("rewrite gives back the managed value", () => {
		expect(applyLocalDirective(managed, { strategy: "rewrite" }, file, "allowedDeprecatedVersions")).toEqual(managed);
	});

	it("difference removes the named keys from managed and file, by key list or by map", () => {
		expect(
			applyLocalDirective(
				managed,
				{ strategy: "difference", value: ["shared", "b"] },
				file,
				"allowedDeprecatedVersions",
			),
		).toEqual({
			a: "^1",
		});
		expect(
			applyLocalDirective(
				managed,
				{ strategy: "difference", value: { shared: "x" } },
				file,
				"allowedDeprecatedVersions",
			),
		).toEqual({
			a: "^1",
			b: "^2",
		});
	});

	it("difference on a map field with neither a managed nor a file value leaves the field absent", () => {
		expect(
			applyLocalDirective(undefined, { strategy: "difference", value: ["a"] }, undefined, "allowedDeprecatedVersions"),
		).toBe(undefined);
	});

	it("a bare value overwrites managed, then keeps the file-only keys under it", () => {
		expect(applyLocalDirective(managed, { c: "^3", shared: "^5" }, file, "allowedDeprecatedVersions")).toEqual({
			b: "^2",
			c: "^3",
			shared: "^5",
		});
	});

	it("a union directive merges into managed, then keeps the file-only keys under it", () => {
		expect(
			applyLocalDirective(managed, { strategy: "union", value: { c: "^3" } }, file, "allowedDeprecatedVersions"),
		).toEqual({
			a: "^1",
			b: "^2",
			c: "^3",
			shared: "^1",
		});
	});

	it("leaves the managed value untouched when the file has no entry", () => {
		expect(applyLocalDirective(managed, undefined, undefined, "allowedDeprecatedVersions")).toEqual(managed);
	});
});

describe("applyLocalDirective map default (sectionMerge)", () => {
	const managed = { ignore: ["GHSA-a"], level: "high", shared: "managed" };
	const file = { ignore: ["GHSA-b"], extra: true, shared: "file" };

	it("unions list keys, keeps a file-only key and lets the managed value win on a shared scalar", () => {
		expect(applyLocalDirective(managed, undefined, file, "audit")).toEqual({
			extra: true,
			ignore: ["GHSA-a", "GHSA-b"],
			level: "high",
			shared: "managed",
		});
	});

	it("rewrite gives back the managed value", () => {
		expect(applyLocalDirective(managed, { strategy: "rewrite" }, file, "audit")).toEqual(managed);
	});

	it("difference removes the named keys from managed and file", () => {
		expect(applyLocalDirective(managed, { strategy: "difference", value: ["ignore", "extra"] }, file, "audit")).toEqual(
			{
				level: "high",
				shared: "managed",
			},
		);
	});

	it("a bare value overwrites managed, then keeps the file-only keys under it", () => {
		expect(applyLocalDirective(managed, { ignore: ["GHSA-c"], shared: "local" }, file, "audit")).toEqual({
			extra: true,
			ignore: ["GHSA-b", "GHSA-c"],
			shared: "local",
		});
	});
});

describe("export map merge reuses the runtime strategy with the managed value on top", () => {
	// one field of each strategy kind, and a second mapChildWins and sectionMerge field
	const cases: ReadonlyArray<readonly [string, unknown, unknown]> = [
		["allowedDeprecatedVersions", { a: "^1", shared: "^1" }, { b: "^2", shared: "^9" }],
		["packageExtensions", { foo: { dependencies: { x: "1" } } }, { bar: { peerDependencies: { y: "2" } } }],
		["audit", { ignore: ["GHSA-a"], level: "high" }, { ignore: ["GHSA-b"], level: "low" }],
		["update", { ignoreDependencies: ["a"] }, { ignoreDependencies: ["b"], extra: 1 }],
	];
	for (const [field, managed, file] of cases) {
		it(`${field}: export equals the runtime strategy with the file as base and managed as the local value`, () => {
			const name = FIELD_REGISTRY[field as keyof typeof FIELD_REGISTRY].strategy;
			const strategy = STRATEGY_TABLE[name];
			if (strategy === undefined) throw new Error(`no runtime strategy ${name}`);
			expect(applyLocalDirective(managed, undefined, file, field)).toEqual(
				strategy(file, managed, { rootName: undefined }).merged,
			);
		});
	}
});
