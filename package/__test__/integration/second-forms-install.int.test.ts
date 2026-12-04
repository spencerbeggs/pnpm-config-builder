/**
 * @module-tag int
 */
import { rmSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import type { PluginConfig } from "../../src/define-plugin.js";
import { createHookWorkspace, writeLocalPackage } from "./utils/hook-workspace.js";

describe("pnpm 12 nested forms under a real install", () => {
	let root = "";
	afterAll(() => {
		if (root) rmSync(root, { recursive: true, force: true });
	});

	it("applies the default catalog and the overrides rules", async () => {
		const config = {
			name: "probe",
			catalogs: {},
			catalog: { entries: { foo: "file:./vendor/foo" }, mode: "prefer" },
			overrides: { rules: { bar: "file:./vendor/bar2" }, unused: "ignore" },
		} as unknown as PluginConfig;
		const ws = await createHookWorkspace(
			config,
			{ dependencies: { foo: "catalog:", bar: "file:./vendor/bar" } },
			"12.24.0",
		);
		root = ws.root;
		writeLocalPackage(ws.root, "vendor/foo", "foo", "1.0.0");
		writeLocalPackage(ws.root, "vendor/bar", "bar", "1.0.0");
		writeLocalPackage(ws.root, "vendor/bar2", "bar", "2.0.0");

		const { status, output } = ws.install();
		expect(output).not.toContain("ERR_PNPM_CATALOG_ENTRY_NOT_FOUND_FOR_SPEC");
		expect(status).toBe(0);
		const lock = ws.lockfile();
		expect(lock).toMatch(/catalogs:\s+default:\s+foo:\s+specifier: file:\.\/vendor\/foo/);
		expect(lock).toMatch(/overrides:\s+bar: file:\.\/vendor\/bar2/);
	}, 60_000);
});
