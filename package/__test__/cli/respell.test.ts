import { describe, expect, it } from "vitest";
import { effectiveManaged } from "../../src/cli/effective.js";
import { respellForFile } from "../../src/cli/respell.js";

describe("respellForFile", () => {
	it("keeps catalogs.default when the file uses it", () => {
		const out = respellForFile({ catalogs: { default: { a: "1" } } }, { catalogs: { default: { x: "1" } } });
		// the per-package merge with the file is effectiveManaged's, not respell's
		expect((out.effective.catalogs as Record<string, unknown>).default).toEqual({ a: "1" });
		expect("catalog" in out.effective).toBe(false);
		expect("catalog" in out.parsed).toBe(false);
	});

	it("writes catalogs.default when the file has no default catalog", () => {
		const out = respellForFile({ catalogs: { default: { a: "1" }, silk: { b: "2" } } }, {});
		expect(out.effective.catalogs).toEqual({ default: { a: "1" }, silk: { b: "2" } });
		expect("catalog" in out.effective).toBe(false);
	});

	it("writes a flat catalog when the file has one", () => {
		const out = respellForFile(
			{ catalogs: { default: { a: "1", x: "2" }, silk: { b: "2" } } },
			{ catalog: { x: "1" }, catalogs: { silk: { b: "1" } } },
		);
		expect(out.effective.catalog).toEqual({ a: "1", x: "2" });
		expect(out.effective.catalogs).toEqual({ silk: { b: "2" } }); // named catalogs still replace by name
		expect("default" in (out.parsed.catalogs as Record<string, unknown>)).toBe(false);
	});

	it("keeps the top-level catalog settings beside a flat catalog", () => {
		const out = respellForFile({ catalogs: { default: { a: "1" } }, catalogMode: "strict" }, { catalog: { x: "1" } });
		expect(out.effective.catalog).toEqual({ a: "1" });
		expect(out.effective.catalogMode).toBe("strict");
	});

	it("writes a nested catalog with its sub-keys", () => {
		const out = respellForFile(
			{ catalogs: { default: { a: "1" } }, catalogMode: "strict", saveCatalogName: "default", catalogPrune: true },
			{ catalog: { entries: {}, mode: "prefer" } },
		);
		expect(out.effective.catalog).toEqual({
			entries: { a: "1" },
			mode: "strict",
			defaultSaveTarget: "default",
			unused: "prune",
		});
		expect("catalogMode" in out.effective).toBe(false);
		expect("saveCatalogName" in out.effective).toBe(false);
		expect("catalogPrune" in out.effective).toBe(false);
		expect("catalogs" in out.effective).toBe(false);
	});

	it("keeps the file's nested sub-keys the managed side does not set", () => {
		const out = respellForFile(
			{ catalogs: { default: { a: "1" } }, catalogPrune: false },
			{ catalog: { entries: { x: "1" }, mode: "prefer" } },
		);
		expect(out.effective.catalog).toEqual({ entries: { a: "1" }, mode: "prefer", unused: "ignore" });
	});

	it("writes nested overrides with unused", () => {
		const out = respellForFile(
			{ overrides: { foo: "file:./foo", a: "1" }, warnUnusedOverrides: false },
			{ overrides: { unused: "ignore", rules: { foo: "file:./foo" } } },
		);
		expect(out.effective.overrides).toEqual({ rules: { foo: "file:./foo", a: "1" }, unused: "ignore" });
		expect("warnUnusedOverrides" in out.effective).toBe(false);
	});

	it("keeps the file's overrides.unused when the managed side does not set it", () => {
		const out = respellForFile({ overrides: { a: "1" } }, { overrides: { unused: "warn", rules: {} } });
		expect(out.effective.overrides).toEqual({ rules: { a: "1" }, unused: "warn" });
	});

	it("writes flat overrides and the top-level setting when the file is flat", () => {
		const effective = { overrides: { a: "1" }, warnUnusedOverrides: true };
		const parsed = { overrides: { b: "2" } };
		const out = respellForFile(effective, parsed);
		expect(out.effective).toBe(effective);
		expect(out.parsed).toBe(parsed);
	});

	describe("keeps the file's own default-catalog entries under the managed ones", () => {
		const managed = { catalogs: { default: { typescript: "^5.9.0" }, silk: { b: "2" } } };
		const own = { typescript: "^5.0.0", lodash: "^4" };
		const merged = { typescript: "^5.9.0", lodash: "^4" };

		// What export writes: effectiveManaged lays the managed entries over the
		// file's own, and respell writes them under the file's key.
		const exported = (parsed: Record<string, unknown>) =>
			respellForFile(effectiveManaged(managed, undefined, parsed, {}, undefined), parsed);

		it("flat catalog", () => {
			const out = exported({ catalog: own });
			expect(out.effective.catalog).toEqual(merged);
			expect("default" in (out.effective.catalogs as Record<string, unknown>)).toBe(false);
		});

		it("nested catalog", () => {
			const out = exported({ catalog: { entries: own } });
			expect(out.effective.catalog).toEqual({ entries: merged });
			expect("default" in (out.effective.catalogs as Record<string, unknown>)).toBe(false);
		});

		it("catalogs.default", () => {
			const out = exported({ catalogs: { default: own } });
			expect(out.effective.catalogs).toEqual({ default: merged, silk: { b: "2" } });
			expect("catalog" in out.effective).toBe(false);
		});
	});
});
