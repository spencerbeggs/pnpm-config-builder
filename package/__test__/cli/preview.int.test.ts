/**
 * @module-tag int
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { runPreviewViews } from "../../src/cli/commands/preview.js";
import { plainText } from "./utils/doc.js";
import { provideNodeFs } from "./utils/fs.js";

const CONFIG = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: { silk: { packages: { typescript: "^5.9.0" } } },
 overrides: { "tar@<6.2.1": ">=6.2.1" },
});
`;

function setup(workspaceContent: string): { configFile: string; workspacePath: string } {
	const dir = mkdtempSync(join(tmpdir(), "rpc-preview-"));
	const configFile = join(dir, "savvy.build.ts");
	writeFileSync(configFile, CONFIG, "utf8");
	const workspacePath = join(dir, "pnpm-workspace.yaml");
	writeFileSync(workspacePath, workspaceContent, "utf8");
	return { configFile, workspacePath };
}

describe("runPreviewViews", () => {
	it.effect("returns three views; simulated is the calculated fresh-consumer file (not a diff)", () =>
		Effect.gen(function* () {
			const { configFile, workspacePath } = setup(
				'overrides:\n  "rolldown-pnpm-config": "file:/abs/pkg"\npackages:\n  - pkg/*\n',
			);
			const views = yield* runPreviewViews({ configFile, workspacePath });
			expect(views.changes.lines.length).toBeGreaterThan(0);
			expect(views.full.lines.length).toBeGreaterThanOrEqual(views.changes.lines.length);
			// changes view preserves the file: link (no removal gutter).
			// NOTE: check that no LINE starts with "- " (the removal gutter); YAML array
			// items ("- pkg/*") also contain "- " so a bare .not.toContain would misfire.
			expect(plainText(views.changes)).not.toMatch(/^- /m);
			// Simulated is the plugin's own calculated config with rule annotations — it
			// does NOT surface the local file: override as a removal (the old behavior).
			const sim = plainText(views.simulated);
			expect(sim).toContain("(merge");
			expect(sim).not.toContain("rolldown-pnpm-config");
			expect(sim).not.toMatch(/^[-+~] /m);
		}).pipe(provideNodeFs),
	);

	it.effect("fails with PreviewError on a second-form conflict in the workspace file", () =>
		Effect.gen(function* () {
			const { configFile, workspacePath } = setup("catalog:\n  a: 1.0.0\ncatalogs:\n  default:\n    a: 1.0.0\n");
			const error = yield* Effect.flip(runPreviewViews({ configFile, workspacePath }));
			expect(error._tag).toBe("PreviewError");
			expect(error.message).toContain("catalog and catalogs.default");
		}).pipe(provideNodeFs),
	);
});
