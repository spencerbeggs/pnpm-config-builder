import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { freeze } from "../../src/plugin/freeze.js";
import { createHooks } from "../../src/runtime/index.js";

const catalogsManifest = { catalogs: { strategy: "catalogs", enforcement: "warn" as const } };

afterEach(() => vi.restoreAllMocks());

describe("createHooks", () => {
	it("merges frozen catalogs into config; local entries win per package", () => {
		const hooks = createHooks({ catalogs: { default: { a: "1.0.0", b: "2.0.0" } } }, catalogsManifest, "@acme/cfg");
		const result = hooks.updateConfig({ catalogs: { default: { b: "9.9.9", c: "3.0.0" } } });
		expect(result.catalogs).toEqual({ default: { a: "1.0.0", b: "9.9.9", c: "3.0.0" } });
	});

	it("adds a frozen catalog absent from local config", () => {
		const hooks = createHooks({ catalogs: { default: { a: "1.0.0" } } }, catalogsManifest, "@acme/cfg");
		const result = hooks.updateConfig({});
		expect(result.catalogs).toEqual({ default: { a: "1.0.0" } });
	});

	it("preserves unrelated config fields", () => {
		const hooks = createHooks({ catalogs: {} }, catalogsManifest, "@acme/cfg");
		const result = hooks.updateConfig({ minimumReleaseAge: 1440 });
		expect(result.minimumReleaseAge).toBe(1440);
	});

	it("merges a folded default catalog with pnpm's catalogs.default", () => {
		const { base, manifest, name } = Effect.runSync(freeze({ name: "@acme/cfg", catalogs: {}, catalog: { a: "^1" } }));
		const out = createHooks(base, manifest, name).updateConfig({ catalogs: { default: { b: "^2" } } });
		expect(out.catalogs?.default).toEqual({ a: "^1", b: "^2" });
		expect(out.catalog).toBeUndefined();
	});

	it("local divergence on the default catalog warns", () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const { base, manifest, name } = Effect.runSync(freeze({ name: "@acme/cfg", catalogs: {}, catalog: { a: "^1" } }));
		createHooks(base, manifest, name).updateConfig({ catalogs: { default: { a: "^9" } } });
		const printed = warn.mock.calls.map((c) => String(c[0])).join("\n");
		expect(printed).toContain("catalogs.default.a");
	});

	it("overrides from the nested form merge flat", () => {
		const { base, manifest, name } = Effect.runSync(
			freeze({ name: "@acme/cfg", catalogs: {}, overrides: { rules: { a: "1" } } }),
		);
		const out = createHooks(base, manifest, name).updateConfig({ overrides: { b: "2" } });
		expect(out.overrides).toEqual({ a: "1", b: "2" });
	});
});
