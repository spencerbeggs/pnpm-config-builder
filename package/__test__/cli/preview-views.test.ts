import { describe, expect, it } from "vitest";
import { buildPreviewViews } from "../../src/cli/preview-views.js";
import type { Manifest } from "../../src/runtime/types.js";
import { plainText } from "./utils/doc.js";

// buildPreviewViews uses WORKSPACE_FIELDS internally for diff tagging.
const manifest: Manifest = { publicHoistPattern: { strategy: "arrayUnion", enforcement: "absent" } };

describe("buildPreviewViews", () => {
	it("previews a file whose nested sub-key sits beside its twin", () => {
		const parsed = { overrides: { rules: { a: "^1" }, unused: "ignore" }, warnUnusedOverrides: true };
		const v = buildPreviewViews({ managed: { overrides: { a: "^1" } }, parsed, manifest, rootName: "r" });
		expect(plainText(v.full)).toContain("overrides:");
	});

	it("changes view shows preserved file: override as unchanged-or-kept, not removed", () => {
		const managed = { overrides: { a: "^1" } };
		const parsed = { overrides: { link: "file:/abs", a: "^1" }, packages: ["p/*"] };
		const v = buildPreviewViews({ managed, parsed, manifest, rootName: "r" });
		const text = plainText(v.changes);
		// file: link is preserved into merged, so it is NOT a removal line
		expect(text).not.toContain("- "); // no removed overrides line for the link
	});

	it("simulated view renders the calculated file with no diff removals", () => {
		const managed = { overrides: { a: "^1" } };
		const parsed = { overrides: { link: "file:/abs", a: "^1" }, packages: ["p/*"] };
		const v = buildPreviewViews({ managed, parsed, manifest, rootName: "r" });
		const text = plainText(v.simulated);
		// The calculated managed field is shown as a plain listing...
		expect(text).toContain("overrides:");
		expect(text).toContain("a: ^1");
		// ...and local-only / unmanaged keys are NOT shown as removals (the old
		// confusing behavior): they simply aren't part of the fresh-consumer file.
		expect(text).not.toContain("packages");
		expect(text).not.toContain("link");
		expect(text).not.toMatch(/^- /m);
	});

	it("full view emits more lines than changes for the same input", () => {
		const managed = { overrides: { a: "^1" }, publicHoistPattern: ["@x/keep"] };
		const parsed = { overrides: { a: "^2" }, b1: "x", b2: "x", b3: "x", b4: "x" } as Record<string, unknown>;
		const v = buildPreviewViews({ managed, parsed, manifest, rootName: "r" });
		expect(v.full.lines.length).toBeGreaterThanOrEqual(v.changes.lines.length);
	});

	it("changes view keeps a file-only entry of a map field instead of removing it", () => {
		const managed = { packageExtensions: { foo: { dependencies: { x: "1" } } } };
		const parsed = { packageExtensions: { bar: { dependencies: { y: "2" } } } };
		const v = buildPreviewViews({ managed, parsed, manifest, rootName: "r" });
		const text = plainText(v.changes);
		expect(text).toContain("bar");
		expect(text).toContain("foo");
		expect(text).not.toMatch(/^- .*bar/m);
	});

	it("simulated view shows a nested overrides file's managed overrides flat, and the default catalog as catalogs.default", () => {
		const managed = { overrides: { a: "^1" }, catalogs: { default: { typescript: "^5" } } };
		const parsed = { overrides: { rules: { a: "^2" }, unused: "warn" }, catalog: { typescript: "^4" } };
		const v = buildPreviewViews({ managed, parsed, manifest, rootName: "r" });
		const text = plainText(v.simulated);
		expect(text).toContain("a: ^1");
		expect(text).toContain("catalogs:");
		expect(text).not.toContain("rules");
		expect(text).not.toMatch(/^catalog:/m);
	});

	it("changes view previews a catalog: file with exactly one default-catalog key", () => {
		const managed = { catalogs: { default: { typescript: "^5" } } };
		const parsed = { catalog: { typescript: "^4" } };
		const v = buildPreviewViews({ managed, parsed, manifest, rootName: "r" });
		const text = plainText(v.changes);
		expect(text).toContain("catalog:");
		expect(text).toContain("typescript: ^4 → ^5");
		expect(text).not.toContain("catalogs:");
		expect(text).not.toContain("default:");
	});

	it("throws on a second-form conflict in the file", () => {
		const parsed = { catalog: { a: "1" }, catalogs: { default: { a: "1" } } };
		expect(() => buildPreviewViews({ managed: {}, parsed, manifest, rootName: "r" })).toThrow(
			/catalog and catalogs.default/,
		);
	});
});
