import { describe, expect, it } from "vitest";
import { desugarSecondForms, secondFormOf } from "../../src/plugin/second-forms.js";

describe("desugarSecondForms", () => {
	it("flattens overrides rules and maps unused", () => {
		expect(desugarSecondForms({ overrides: { rules: { a: "1" }, unused: "ignore" } }, "config")).toEqual({
			overrides: { a: "1" },
			warnUnusedOverrides: false,
		});
		expect(desugarSecondForms({ overrides: { rules: { a: "1" }, unused: "warn" } }, "config")).toEqual({
			overrides: { a: "1" },
			warnUnusedOverrides: true,
		});
	});

	it("treats unused without rules as a package", () => {
		const input = { overrides: { unused: "1.0.0" } };
		expect(desugarSecondForms(input, "config")).toEqual(input);
	});

	it("flattens inside a wrapper", () => {
		expect(desugarSecondForms({ overrides: { value: { rules: { a: "1" } }, enforcement: "error" } }, "config")).toEqual(
			{ overrides: { value: { a: "1" }, enforcement: "error" } },
		);
	});

	it("folds a flat catalog into catalogs.default as a declaration", () => {
		const out = desugarSecondForms({ catalog: { a: "^1" }, catalogs: { x: { packages: {} } } }, "config");
		expect(out.catalogs).toEqual({ x: { packages: {} }, default: { packages: { a: "^1" } } });
		expect(out).not.toHaveProperty("catalog");
	});

	const nested = {
		catalog: { entries: { a: "^1" }, mode: "prefer", defaultSaveTarget: "tools", unused: "prune" },
	};

	it("folds a nested catalog and its sub-keys", () => {
		const out = desugarSecondForms(nested, "config") as Record<string, any>;
		expect(out.catalogs.default.packages).toEqual({ a: "^1" });
		expect(out.catalogMode).toBe("prefer");
		expect(out.saveCatalogName).toBe("tools");
		expect(out.catalogPrune).toBe(true);
		expect(out).not.toHaveProperty("catalog");
	});

	it("folds as a plain map for a workspace file", () => {
		const out = desugarSecondForms(nested, "pnpm-workspace.yaml", "map") as Record<string, any>;
		expect(out.catalogs.default).toEqual({ a: "^1" });
	});

	it("drops an empty catalog", () => {
		const out = desugarSecondForms({ catalog: { entries: {}, mode: "strict" } }, "config");
		expect(out).toEqual({ catalogMode: "strict" });
	});

	it("refuses a sub-key beside its twin", () => {
		expect(() =>
			desugarSecondForms({ overrides: { rules: {}, unused: "warn" }, warnUnusedOverrides: false }, "config"),
		).toThrow(/config: .*overrides\.unused.*warnUnusedOverrides/);
		expect(() =>
			desugarSecondForms({ catalog: { entries: {}, mode: "strict" }, catalogMode: "prefer" }, "config"),
		).toThrow(/config: .*catalog\.mode.*catalogMode/);
		expect(() =>
			desugarSecondForms({ catalog: { entries: {}, defaultSaveTarget: "x" }, saveCatalogName: "y" }, "config"),
		).toThrow(/config: .*catalog\.defaultSaveTarget.*saveCatalogName/);
		expect(() =>
			desugarSecondForms({ catalog: { entries: {}, unused: "prune" }, catalogPrune: false }, "config"),
		).toThrow(/config: .*catalog\.unused.*catalogPrune/);
	});

	it("refuses catalog beside catalogs.default", () => {
		expect(() =>
			desugarSecondForms({ catalog: { a: "1" }, catalogs: { default: { packages: {} } } }, "config"),
		).toThrow(/catalog.*catalogs\.default/);
	});

	it("refuses a wrapper on catalog", () => {
		expect(() => desugarSecondForms({ catalog: { value: { a: "1" }, enforcement: "error" } }, "config")).toThrow(
			/catalog.*catalogs/,
		);
	});

	it("refuses a non-object rules or entries", () => {
		for (const bad of ["x", null, []]) {
			expect(() => desugarSecondForms({ overrides: { rules: bad } }, "config")).toThrow(/overrides\.rules/);
			expect(() => desugarSecondForms({ catalog: { entries: bad } }, "config")).toThrow(/catalog\.entries/);
		}
	});

	it("refuses a foreign key beside rules", () => {
		expect(() => desugarSecondForms({ overrides: { rules: {}, lodash: "1" } }, "config")).toThrow(/overrides.*lodash/);
		expect(() => desugarSecondForms({ catalog: { entries: {}, x: "1" } }, "config")).toThrow(/catalog.*x/);
	});
});

describe("secondFormOf", () => {
	it("classifies the shape", () => {
		expect(secondFormOf({ rules: {} }, "overrides")).toBe("nested");
		expect(secondFormOf({ a: "1" }, "overrides")).toBe("flat");
		expect(secondFormOf({ entries: {} }, "catalog")).toBe("nested");
		expect(secondFormOf("x", "overrides")).toBeUndefined();
	});
});
