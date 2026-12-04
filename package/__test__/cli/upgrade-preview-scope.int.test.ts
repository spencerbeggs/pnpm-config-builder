/**
 * @module-tag int
 */
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { runUpgradePreview } from "../../src/cli/commands/upgrade.js";
import { plainText } from "./utils/doc.js";
import { provideNodeFs } from "./utils/fs.js";
import { makeStubResolver } from "./utils/stub-resolver.js";
import { writeTmpConfig } from "./utils/tmp-config.js";

// One catalog: two up-to-date npm entries, a workspace entry sync owns, and a
// locked family of two members with newer versions on offer.
const SOURCE = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: {
  fx: {
   packages: {
    effect: "4.1.7",
    "@effect/platform-node": "4.1.5",
    typescript: "^5.9.3",
    vitest: "^4.2.3",
    "@fix/bumped": { dependency: "^0.2.0", source: "workspace" },
   },
   families: [{ name: "effect", members: ["effect", "@effect/*"] }],
  },
 },
});
`;

const resolver = makeStubResolver({
	versions: {
		effect: ["4.1.7", "4.1.9"],
		"@effect/platform-node": ["4.1.5", "4.1.8"],
		typescript: ["5.9.3"],
		vitest: ["4.2.3"],
	},
});

const preview = (full: boolean) =>
	Effect.gen(function* () {
		const file = writeTmpConfig(SOURCE);
		return plainText((yield* runUpgradePreview({ file, resolver, full })).doc);
	}).pipe(provideNodeFs);

describe("runUpgradePreview counts every evaluated entry", () => {
	it.effect("without --full: hidden rows are counted and the summary says they are hidden", () =>
		Effect.gen(function* () {
			const text = yield* preview(false);
			expect(text).toContain("2 up to date (hidden; --full shows them)");
			expect(text).toContain("1 workspace (hidden; --full shows them)");
			expect(text).toContain("1 locked family (2 members) (hidden; --full shows them)");
			expect(text).not.toContain("(workspace; sync moves it)");
			expect(text).not.toContain("family: effect");
		}),
	);

	it.effect("with --full: the workspace row and the locked family row are printed as the dialog prints them", () =>
		Effect.gen(function* () {
			const text = yield* preview(true);
			expect(text).toMatch(/@fix\/bumped\s+\^0\.2\.0\s+\(workspace; sync moves it\)/);
			expect(text).toContain("family: effect");
			expect(text).toContain("(2 members, locked, 2 newer)");
			expect(text).toContain("2 up to date");
			expect(text).not.toContain("hidden");
		}),
	);
});

// #372: `kit` holds only a locked family and is declared first; `tools` puts
// its family between two plain entries.
const TWO_CATALOGS = `import { PnpmConfigPlugin } from "rolldown-pnpm-config";
export const plugin = PnpmConfigPlugin({
 name: "@test/cfg",
 catalogs: {
  kit: {
   packages: { effect: "4.1.7", "@effect/platform-node": "4.1.5" },
   families: [{ name: "effect", members: ["effect", "@effect/*"] }],
  },
  tools: {
   packages: {
    typescript: "^5.9.3",
    "@swc/core": "1.2.0",
    "@swc/helpers": "1.2.0",
    vitest: "^4.2.3",
   },
   families: [{ name: "swc", members: ["@swc/*"] }],
  },
 },
});
`;

describe("runUpgradePreview --full orders rows as the dialog does", () => {
	const lines = Effect.gen(function* () {
		const file = writeTmpConfig(TWO_CATALOGS);
		const doc = (yield* runUpgradePreview({ file, resolver, full: true })).doc;
		return plainText(doc)
			.split("\n")
			.map((line) => line.trim());
	}).pipe(provideNodeFs);
	const at = (rows: readonly string[], start: string) => rows.findIndex((row) => row.startsWith(start));

	it.effect("a family-only catalog keeps its place in config order", () =>
		Effect.gen(function* () {
			const rows = yield* lines;
			const kit = at(rows, "── catalog: kit ──");
			expect(kit).toBeGreaterThanOrEqual(0);
			expect(rows[kit + 1]).toMatch(/^▸ family: effect/);
			expect(at(rows, "── catalog: tools ──")).toBe(kit + 2);
			// Each header is printed once.
			expect(rows.filter((row) => row.startsWith("── catalog:"))).toHaveLength(2);
		}),
	);

	it.effect("a family row sits where the family's first member does", () =>
		Effect.gen(function* () {
			const rows = yield* lines;
			const typescript = at(rows, "typescript");
			expect(at(rows, "▸ family: swc")).toBe(typescript + 1);
			expect(at(rows, "vitest")).toBe(typescript + 2);
		}),
	);
});

// #387: under --family the projection lists only the named family's rows.
describe("runUpgradePreview with families scopes to them", () => {
	it.effect("should list only the family's rows and count nothing else", () =>
		Effect.gen(function* () {
			// Given: a stale non-family entry beside the effect family (and an up-to-date one)
			const file = writeTmpConfig(SOURCE.replace('"^5.9.3"', '"^5.9.0"'));
			const scoped = makeStubResolver({
				versions: {
					effect: ["4.1.7", "4.1.9"],
					"@effect/platform-node": ["4.1.5", "4.1.8"],
					typescript: ["5.9.0", "5.9.3"],
					vitest: ["4.2.3"],
				},
			});

			// When: the projection names the effect family
			const text = plainText(
				(yield* runUpgradePreview({ file, resolver: scoped, full: false, families: ["effect"] })).doc,
			);

			// Then: only the family members show; typescript and the rest are not mentioned
			expect(text).toContain("effect");
			expect(text).toContain("@effect/platform-node");
			expect(text).not.toContain("typescript");
			expect(text).not.toContain("hidden");
		}).pipe(provideNodeFs),
	);
});
