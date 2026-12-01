import { describe, expect, it } from "vitest";
import type { SyncCheckDoc } from "../../../src/cli/commands/sync.js";
import { syncCheckView } from "../../../src/cli/commands/sync.js";
import { plainText } from "../utils/doc.js";

const REMEDY = "Run `rolldown-pnpm-config sync pnpm-config.ts`.";

const report = (catalogs: readonly string[]): SyncCheckDoc => ({
	command: "sync",
	mode: "check",
	evaluated: true,
	sections: catalogs.map((catalog) => ({
		section: "versions" as const,
		catalog,
		status: "findings" as const,
		rows: [`  ${catalog}.pkg  ^1.0.0 -> ^1.0.1  (workspace)`],
		remedy: REMEDY,
	})),
});

const count = (text: string, needle: string): number => text.split(needle).length - 1;

describe("syncCheckView remedy", () => {
	it("prints the remedy once, after every pair, when the report covers several catalogs", () => {
		const text = plainText(syncCheckView(report(["rspress", "vitepress"])));
		expect(count(text, REMEDY)).toBe(1);
		expect(text.trimEnd().endsWith(REMEDY)).toBe(true);
		expect(text).toContain("(catalog rspress)");
		expect(text).toContain("(catalog vitepress)");
	});

	it("separates each catalog's block from the next with a blank line", () => {
		const text = plainText(syncCheckView(report(["rspress", "vitepress"])));
		expect(text).toContain("rspress.pkg  ^1.0.0 -> ^1.0.1  (workspace)\n\nCatalog drift detected");
		expect(text).toContain(`vitepress.pkg  ^1.0.0 -> ^1.0.1  (workspace)\n\n${REMEDY}`);
	});

	it("leaves a single-pair report as it was: the remedy under its findings", () => {
		const text = plainText(syncCheckView(report(["rspress"])));
		expect(text).toBe(
			["Catalog drift detected in 1 package:", "", "  rspress.pkg  ^1.0.0 -> ^1.0.1  (workspace)", "", REMEDY].join(
				"\n",
			),
		);
	});
});
