import { describe, expect, it } from "vitest";
import { effectiveManaged, vanillaManaged } from "../../src/cli/effective.js";
import { respellForFile } from "../../src/cli/respell.js";
import { overlayWorkspace } from "../../src/cli/workspace-overlay.js";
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

describe("effectiveManaged second forms", () => {
	it("preserves file: entries from a nested overrides file", () => {
		const parsed = { overrides: { unused: "ignore", rules: { foo: "file:./foo" } } };
		const out = effectiveManaged({ overrides: { a: "1" } }, undefined, parsed, {}, undefined);
		expect(out.overrides).toEqual({ a: "1", foo: "file:./foo" });
	});

	it("local.catalog overrides one package and is written once", () => {
		const managed = { catalogs: { default: { a: "^1", z: "^1" }, silk: { b: "^2" } } };
		const out = effectiveManaged(managed, { catalog: { a: "^9" } }, {}, {}, undefined);
		const catalogs = out.catalogs as Record<string, Record<string, string>>;
		// local.catalog replaces the managed default by name: managed-only z is gone
		expect(catalogs.default).toEqual({ a: "^9" });
		expect(catalogs.silk).toEqual({ b: "^2" }); // only the default catalog is touched
		expect("catalog" in out).toBe(false);
	});

	it("folds local.catalog into a local catalogs directive's value", () => {
		const managed = { catalogs: { silk: { b: "^2" } } };
		const local = { catalog: { a: "^9" }, catalogs: { strategy: "union", value: { mine: { c: "^3" } } } };
		const out = effectiveManaged(managed, local, {}, {}, undefined);
		expect(out.catalogs).toEqual({ silk: { b: "^2" }, mine: { c: "^3" }, default: { a: "^9" } });
	});

	it("refuses local.catalog beside local.catalogs.default", () => {
		const local = { catalog: { a: "^9" }, catalogs: { default: { a: "^8" } } };
		expect(() => effectiveManaged({}, local, {}, {}, undefined)).toThrow(/local: catalog and catalogs\.default/);
	});

	it("desugars a nested local.overrides directive value", () => {
		const local = { overrides: { strategy: "union", value: { rules: { b: "2" } } } };
		const out = effectiveManaged({ overrides: { a: "1" } }, local, {}, {}, undefined);
		expect(out.overrides).toEqual({ a: "1", b: "2" });
	});

	it("merges a file's catalog as the default catalog", () => {
		const out = effectiveManaged(
			{ catalogs: { default: { a: "^1" } } },
			undefined,
			{ catalog: { a: "^0" } },
			{},
			undefined,
		);
		expect(out.catalogs).toEqual({ default: { a: "^1" } });
		expect("catalog" in out).toBe(false);
	});

	it("accepts a file's nested sub-key beside its twin, the nested one winning as pnpm does", () => {
		const parsed = { overrides: { rules: { foo: "file:./foo" }, unused: "ignore" }, warnUnusedOverrides: true };
		const out = effectiveManaged({ overrides: { a: "1" } }, undefined, parsed, {}, undefined);
		expect(out.overrides).toEqual({ a: "1", foo: "file:./foo" });
	});

	it("still refuses a local nested sub-key beside its twin", () => {
		const local = { overrides: { rules: { a: "1" }, unused: "ignore" }, warnUnusedOverrides: true };
		expect(() => effectiveManaged({}, local, {}, {}, undefined)).toThrow(
			/local: overrides\.unused.*warnUnusedOverrides/,
		);
	});
});

describe("local.catalog directives on the default catalog", () => {
	// What export writes: the effective fields respelled for the file.
	const exported = (local: Record<string, unknown>, parsed: Record<string, unknown> = file) =>
		respellForFile(effectiveManaged(managed, local, parsed, {}, undefined), parsed).effective;
	const managed = { catalogs: { default: { a: "^1", z: "^1" }, silk: { b: "^2" } } };
	const file = { catalogs: { default: { a: "^0", f: "^3" }, silk: { b: "^1" } } };
	const defaultOf = (out: Record<string, unknown>) => (out.catalogs as Record<string, unknown>).default;

	it("union lays the local packages over managed, keeping the file's own", () => {
		const out = exported({ catalog: { strategy: "union", value: { a: "^9", n: "^4" } } });
		expect(defaultOf(out)).toEqual({ a: "^9", f: "^3", z: "^1", n: "^4" });
		expect((out.catalogs as Record<string, unknown>).silk).toEqual({ b: "^2" });
	});

	it("keeps the default catalog where it sits among the catalogs", () => {
		const out = exported({ catalog: { strategy: "union", value: { n: "^4" } } });
		expect(Object.keys(out.catalogs as Record<string, unknown>)).toEqual(["default", "silk"]);
	});

	it("merge is union", () => {
		const out = exported({ catalog: { strategy: "merge", value: { a: "^9", n: "^4" } } });
		expect(defaultOf(out)).toEqual({ a: "^9", f: "^3", z: "^1", n: "^4" });
	});

	it("difference removes the listed packages, from the file's too", () => {
		expect(defaultOf(exported({ catalog: { strategy: "difference", value: ["z", "f"] } }))).toEqual({ a: "^1" });
		expect(defaultOf(exported({ catalog: { strategy: "difference", value: { z: "^1" } } }))).toEqual({
			a: "^1",
			f: "^3",
		});
	});

	it("rewrite writes the managed default catalog alone", () => {
		expect(defaultOf(exported({ catalog: { strategy: "rewrite" } }))).toEqual({ a: "^1", z: "^1" });
	});

	it("a preserve-only directive passes the managed catalog through", () => {
		expect(defaultOf(exported({ catalog: { preserve: ["file"] } }))).toEqual({ a: "^1", z: "^1", f: "^3" });
	});

	it("a bare value replaces the managed default catalog by name", () => {
		expect(defaultOf(exported({ catalog: { a: "^9" } }))).toEqual({ a: "^9", f: "^3" });
	});

	it("desugars a nested directive value and its twins", () => {
		const out = exported({ catalog: { strategy: "union", value: { entries: { n: "^4" }, mode: "strict" } } });
		expect(defaultOf(out)).toEqual({ a: "^1", z: "^1", f: "^3", n: "^4" });
		expect(out.catalogMode).toBe("strict");
	});

	it("writes the result under the file's own catalog key", () => {
		const out = exported({ catalog: { strategy: "difference", value: ["z"] } }, { catalog: { f: "^3" } });
		expect(out.catalog).toEqual({ a: "^1", f: "^3" });
		expect("default" in ((out.catalogs as Record<string, unknown>) ?? {})).toBe(false);
	});

	describe("beside a local.catalogs directive", () => {
		it("composes with a rewrite", () => {
			const out = exported({ catalog: { strategy: "union", value: { n: "^4" } }, catalogs: { strategy: "rewrite" } });
			expect(defaultOf(out)).toEqual({ a: "^1", z: "^1", f: "^3", n: "^4" });
			expect((out.catalogs as Record<string, unknown>).silk).toEqual({ b: "^2" });
		});

		it("composes with a difference on other catalogs", () => {
			const out = exported({ catalog: { a: "^9" }, catalogs: { strategy: "difference", value: ["silk"] } });
			expect(out.catalogs).toEqual({ default: { a: "^9", f: "^3" } });
		});

		it("composes with a union adding a catalog", () => {
			const out = exported({
				catalog: { strategy: "difference", value: ["z"] },
				catalogs: { strategy: "union", value: { mine: { c: "^3" } } },
			});
			expect(out.catalogs).toEqual({ default: { a: "^1", f: "^3" }, silk: { b: "^2" }, mine: { c: "^3" } });
		});

		it("refuses a catalogs directive that also names the default catalog", () => {
			for (const catalogs of [
				{ strategy: "union", value: { default: { a: "^8" } } },
				{ strategy: "difference", value: ["default"] },
				{ strategy: "difference", value: { default: {} } },
			]) {
				expect(() => effectiveManaged(managed, { catalog: { a: "^9" }, catalogs }, file, {}, undefined)).toThrow(
					/local: catalog and catalogs\.default/,
				);
			}
		});
	});
});

// #370: export merges a named catalog per package, as install does.
describe("effectiveManaged named catalogs", () => {
	const managed = { catalogs: { tools: { typescript: "^5.9.0" }, fresh: { a: "^1" } } };
	const file = { catalogs: { tools: { typescript: "^5.0.0", lodash: "^4" }, mine: { b: "^2" } } };

	it("keeps a file-only package in a managed named catalog, the managed value winning on a shared key", () => {
		const out = effectiveManaged(managed, undefined, file, {}, undefined);
		expect(out.catalogs).toEqual({ tools: { typescript: "^5.9.0", lodash: "^4" }, fresh: { a: "^1" } });
	});

	it("leaves a catalog only the file holds to the overlay", () => {
		const out = effectiveManaged(managed, undefined, file, {}, undefined);
		expect("mine" in (out.catalogs as Record<string, unknown>)).toBe(false);
	});

	it("local.catalogs rewrite replaces named catalogs by name", () => {
		const out = effectiveManaged(managed, { catalogs: { strategy: "rewrite" } }, file, {}, undefined);
		expect(out.catalogs).toEqual({ tools: { typescript: "^5.9.0" }, fresh: { a: "^1" } });
	});

	it("merges under a catalog a local union adds to", () => {
		const local = { catalogs: { strategy: "union", value: { mine: { c: "^3" } } } };
		const out = effectiveManaged(managed, local, file, {}, undefined);
		expect((out.catalogs as Record<string, unknown>).mine).toEqual({ b: "^2", c: "^3" });
	});

	it("through the overlay, keeps the file's own catalogs and file-only packages", () => {
		const out = overlayWorkspace(effectiveManaged(managed, undefined, file, {}, undefined), file);
		expect(out.catalogs).toEqual({
			tools: { typescript: "^5.9.0", lodash: "^4" },
			mine: { b: "^2" },
			fresh: { a: "^1" },
		});
	});
});
